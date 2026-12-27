/* ==========================================================================
 * 3D 团队死斗 (Dust2) 客户端引擎
 * 含：开局阵营/配装部署、单枪独立皮肤、光影阴影、精修枪模/手臂绑定、
 *     冲锋枪/霰弹枪/手雷/烟雾/闪光弹、开源/离线音频加载、CS原版检视、瓦式击杀反馈
 * ========================================================================== */

(() => {
  "use strict";

  const SHARED = window.FPS3D_SHARED;
  const THREE = window.THREE;
  const stage = document.getElementById("fps3d-game-stage");
  const playfield = document.getElementById("fps3d-playfield");
  const canvas = document.getElementById("fps3d-canvas");

  if (!stage || !playfield || !canvas) return;

  const FPS3D_ROOM_ID = "fps3d_lobby";
  const FPS3D_INFERNO_ROOM_ID = "fps3d_inferno";
  const FPS3D_DUST2_DEMOLITION_ROOM_ID = "fps3d_dust2_demolition";
  const FPS3D_INFERNO_DEMOLITION_ROOM_ID = "fps3d_inferno_demolition";
  const PVE_ROOM_ID = "fps3d_pve_lobby";

  function resolveClientRoomId(mode, mapId) {
    if (mode === "pve_boss" || mapId === "reactor_core") return PVE_ROOM_ID;
    if (mode === "demolition") {
      return mapId === "inferno" ? FPS3D_INFERNO_DEMOLITION_ROOM_ID : FPS3D_DUST2_DEMOLITION_ROOM_ID;
    }
    return mapId === "inferno" ? FPS3D_INFERNO_ROOM_ID : FPS3D_ROOM_ID;
  }
  const TOKEN_KEY = "chat_fps3d_control_token";
  const SKINS_MAP_KEY = "chat_fps3d_skins_map";
  const LOADOUT_KEY = "chat_fps3d_loadout";
  const SETTINGS_KEY = "chat_fps3d_settings_v1";
  const INPUT_INTERVAL_MS = 50;
  const FPS3D_INTERP_HISTORY_LIMIT = 12;
  const FPS3D_CLOCK_SAMPLE_LIMIT = 12;
  const FPS3D_MAX_PRED_HISTORY = 48;

  const DEFAULT_KEYBINDS = Object.freeze({
    forward: "KeyW",
    back: "KeyS",
    left: "KeyA",
    right: "KeyD",
    jump: "Space",
    crouch: "ShiftLeft",
    shoot: "KeyJ",
    reload: "KeyR",
    inspect: "KeyF",
    interact: "KeyE",
    buy: "KeyB",
    scoreboard: "Tab",
    slot1: "Digit1",
    slot2: "Digit2",
    slot3: "Digit3",
    slot4: "Digit4",
    stim: "KeyH"
  });

  const KEYBIND_DEFS = [
    { action: "forward", label: "前进" },
    { action: "back", label: "后退" },
    { action: "left", label: "左移" },
    { action: "right", label: "右移" },
    { action: "jump", label: "跳跃" },
    { action: "crouch", label: "下蹲" },
    { action: "shoot", label: "键盘开火" },
    { action: "reload", label: "换弹" },
    { action: "inspect", label: "检视武器" },
    { action: "interact", label: "交互 / 救援 / 炮台" },
    { action: "buy", label: "阵营配装" },
    { action: "scoreboard", label: "战绩面板" },
    { action: "slot1", label: "主武器" },
    { action: "slot2", label: "副武器" },
    { action: "slot3", label: "近战刀具" },
    { action: "slot4", label: "投掷物" },
    { action: "stim", label: "战地急救针 (5/H)" }
  ];

  function loadStoredJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
    } catch (_) {
      return { ...fallback };
    }
  }

  const QUALITY_PROFILES = Object.freeze({
    low: {
      id: "low",
      label: "极速流畅",
      pixelRatioCap: 0.8,
      previewPixelCap: 0.85,
      bumpEnabled: false,
      anisotropy: 1,
      tunnelLights: false,
      explosionLights: 0,
      muzzleLightEnabled: false,
      maxParticles: 48,
      particleMult: 0.35,
      maxCasings: 8,
      liteSmoke: true
    },
    balanced: {
      id: "balanced",
      label: "均衡（默认）",
      pixelRatioCap: 1.0,
      previewPixelCap: 1.0,
      bumpEnabled: false,
      anisotropy: 1,
      tunnelLights: false,
      explosionLights: 1,
      muzzleLightEnabled: false,
      maxParticles: 96,
      particleMult: 0.65,
      maxCasings: 16,
      liteSmoke: false
    },
    high: {
      id: "high",
      label: "高画质",
      pixelRatioCap: 1.35,
      previewPixelCap: 1.35,
      bumpEnabled: true,
      anisotropy: 4,
      tunnelLights: true,
      explosionLights: 2,
      muzzleLightEnabled: true,
      maxParticles: 160,
      particleMult: 1.0,
      maxCasings: 24,
      liteSmoke: false
    }
  });

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const sens = Number(src.sensitivity);
    const adsSens = Number(src.adsSensitivity);
    const quality = src.quality === "low" || src.quality === "high" ? src.quality : "balanced";
    const keybinds = { ...DEFAULT_KEYBINDS };
    if (src.keybinds && typeof src.keybinds === "object") {
      for (const { action } of KEYBIND_DEFS) {
        const code = String(src.keybinds[action] || "").trim();
        if (code && code.length <= 24) {
          keybinds[action] = code;
        }
      }
    }
    return {
      sensitivity: Number.isFinite(sens) ? Math.max(0.2, Math.min(3.0, Math.round(sens * 100) / 100)) : 1.0,
      adsSensitivity: Number.isFinite(adsSens) ? Math.max(0.2, Math.min(1.5, Math.round(adsSens * 100) / 100)) : 0.65,
      adsMode: src.adsMode === "hold" ? "hold" : "toggle",
      quality,
      keybinds
    };
  }

  function getQualityProfile(q) {
    const key = q || state?.settings?.quality || "balanced";
    return QUALITY_PROFILES[key] || QUALITY_PROFILES.balanced;
  }

  function computeTargetPixelRatio(cap) {
    const dpr = window.devicePixelRatio || 1;
    return cap < 1 ? cap : Math.min(dpr, cap);
  }

  function loadStoredSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return sanitizeSettings(raw ? JSON.parse(raw) : null);
    } catch (_) {
      return sanitizeSettings(null);
    }
  }

  function saveStoredSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  function formatKeyCodeLabel(code) {
    if (!code) return "未绑定";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Numpad")) return `Num${code.slice(6)}`;
    const map = {
      Space: "Space",
      ShiftLeft: "Shift",
      ShiftRight: "RShift",
      ControlLeft: "Ctrl",
      ControlRight: "RCtrl",
      AltLeft: "Alt",
      AltRight: "RAlt",
      Tab: "Tab",
      CapsLock: "Caps",
      Backquote: "`",
      Minus: "-",
      Equal: "=",
      BracketLeft: "[",
      BracketRight: "]",
      Backslash: "\\",
      Semicolon: ";",
      Quote: "'",
      Comma: ",",
      Period: ".",
      Slash: "/",
      ArrowUp: "↑",
      ArrowDown: "↓",
      ArrowLeft: "←",
      ArrowRight: "→",
      Enter: "Enter"
    };
    return map[code] || code;
  }

  const ui = {
    railBtn: document.getElementById("rail-fps3d-btn"),
    headerBtn: document.getElementById("header-toggle-fps3d-btn"),
    toolbarBtn: document.getElementById("btn-toggle-fps3d"),
    channelCard: document.getElementById("channel-card-fps3d"),
    modeBadge: document.getElementById("fps3d-mode-badge"),
    backDmBtn: document.getElementById("fps3d-back-dm-btn"),
    joinBtn: document.getElementById("fps3d-join-btn"),
    settingsBtn: document.getElementById("fps3d-settings-btn"),
    weaponBtn: document.getElementById("fps3d-weapon-btn"),
    closeBtn: document.getElementById("fps3d-close-stage-btn"),
    timePill: document.getElementById("fps3d-time-pill"),
    scorePill: document.getElementById("fps3d-score-pill"),
    promptRole: document.getElementById("fps3d-prompt-role"),
    promptTip: document.getElementById("fps3d-prompt-tip"),
    teamBadge: document.getElementById("fps3d-my-team-badge"),
    kdPill: document.getElementById("fps3d-kd-pill"),
    killFeed: document.getElementById("fps3d-kill-feed"),
    killBanner: document.getElementById("fps3d-kill-banner"),
    bannerSkull: document.getElementById("val-banner-skull"),
    bannerPips: document.getElementById("val-banner-pips"),
    bannerTitle: document.getElementById("val-banner-title"),
    bannerSub: document.getElementById("val-banner-sub"),
    hpVal: document.getElementById("fps3d-hp-val"),
    hpDelta: document.getElementById("fps3d-hp-delta"),
    vitalsHud: document.getElementById("fps3d-vitals-hud"),
    armorVal: document.getElementById("fps3d-armor-val"),
    weaponName: document.getElementById("fps3d-weapon-name"),
    weaponSilhouette: document.getElementById("fps3d-weapon-silhouette"),
    ammoVal: document.getElementById("fps3d-ammo-val"),
    magVal: document.getElementById("fps3d-mag-val"),
    adsTag: document.getElementById("fps3d-ads-tag"),
    reloadBar: document.getElementById("fps3d-reload-bar"),
    reloadFill: document.getElementById("fps3d-reload-fill"),
    utilHe: document.getElementById("util-he"),
    utilSmoke: document.getElementById("util-smoke"),
    utilFlash: document.getElementById("util-flash"),
    utilMolotov: document.getElementById("util-molotov"),
    utilStim: document.getElementById("util-stim"),
    crosshair: document.getElementById("fps3d-crosshair"),
    hitmarker: document.getElementById("fps3d-hitmarker"),
    hurtVignette: document.getElementById("fps3d-hurt-vignette"),
    stimVignette: document.getElementById("fps3d-stim-vignette"),
    damageIndicators: document.getElementById("fps3d-damage-indicators"),
    damageFloats: document.getElementById("fps3d-damage-floats"),
    vitalsHud: document.getElementById("fps3d-vitals-hud"),
    weaponHud: document.getElementById("fps3d-weapon-hud"),
    topHud: playfield?.querySelector(".fps3d-top-hud") || null,
    minimapWrap: document.getElementById("fps3d-minimap-wrap"),
    minimapCanvas: document.getElementById("fps3d-minimap"),
    minimapLabel: document.getElementById("fps3d-minimap-label"),
    scopeOverlay: document.getElementById("fps3d-scope-overlay"),
    scopeZoom: document.getElementById("fps3d-scope-zoom"),
    fireOverlay: document.getElementById("fps3d-fire-overlay"),
    smokeOverlay: document.getElementById("fps3d-smoke-overlay"),
    flashOverlay: document.getElementById("fps3d-flash-overlay"),
    lockPrompt: document.getElementById("fps3d-lock-prompt"),
    settingsOverlay: document.getElementById("fps3d-settings-overlay"),
    settingsClose: document.getElementById("fps3d-settings-close"),
    settingsResetBtn: document.getElementById("fps3d-settings-reset-btn"),
    settingsDoneBtn: document.getElementById("fps3d-settings-done-btn"),
    sensRange: document.getElementById("fps3d-sens-range"),
    sensVal: document.getElementById("fps3d-sens-val"),
    adsSensRange: document.getElementById("fps3d-ads-sens-range"),
    adsSensVal: document.getElementById("fps3d-ads-sens-val"),
    adsModeToggleBtn: document.getElementById("fps3d-ads-mode-toggle"),
    adsModeHoldBtn: document.getElementById("fps3d-ads-mode-hold"),
    qualityLowBtn: document.getElementById("fps3d-quality-low"),
    qualityBalancedBtn: document.getElementById("fps3d-quality-balanced"),
    qualityHighBtn: document.getElementById("fps3d-quality-high"),
    keybindsGrid: document.getElementById("fps3d-keybinds-grid"),
    keybindTip: document.getElementById("fps3d-keybind-tip"),
    controlsHint: document.getElementById("fps3d-controls-hint"),
    buyOverlay: document.getElementById("fps3d-buy-overlay"),
    buyTitle: document.getElementById("fps3d-buy-title"),
    buyClose: document.getElementById("fps3d-buy-close"),
    pickRed: document.getElementById("fps3d-pick-red"),
    pickBlue: document.getElementById("fps3d-pick-blue"),
    redCountTip: document.getElementById("fps3d-red-count-tip"),
    blueCountTip: document.getElementById("fps3d-blue-count-tip"),
    previewStage: document.getElementById("fps3d-preview-stage"),
    previewCanvas: document.getElementById("fps3d-preview-canvas"),
    skinTargetName: document.getElementById("fps3d-skin-target-name"),
    deployConfirmBtn: document.getElementById("fps3d-deploy-confirm-btn"),
    sbOverlay: document.getElementById("fps3d-scoreboard-overlay"),
    sbHeader: document.getElementById("fps3d-sb-header"),
    sbRedScore: document.getElementById("fps3d-sb-red-score"),
    sbBlueScore: document.getElementById("fps3d-sb-blue-score"),
    sbRedList: document.getElementById("fps3d-sb-red-list"),
    sbBlueList: document.getElementById("fps3d-sb-blue-list"),
    respawnOverlay: document.getElementById("fps3d-respawn-overlay"),
    respawnKiller: document.getElementById("fps3d-respawn-killer"),
    respawnCountdown: document.getElementById("fps3d-respawn-countdown"),
    roundOverlay: document.getElementById("fps3d-round-overlay"),
    roundKicker: document.getElementById("fps3d-round-kicker"),
    roundTitle: document.getElementById("fps3d-round-title"),
    roundRedScore: document.getElementById("fps3d-round-red-score"),
    roundBlueScore: document.getElementById("fps3d-round-blue-score"),
    roundDuration: document.getElementById("fps3d-round-duration"),
    roundHighlights: document.getElementById("fps3d-round-highlights"),
    roundScoreboard: document.getElementById("fps3d-round-scoreboard"),
    roundLeaveBtn: document.getElementById("fps3d-round-leave-btn"),
    roundBackBtn: document.getElementById("fps3d-round-back-btn"),
    restartTip: document.getElementById("fps3d-restart-tip"),
    cs2EndHud: document.getElementById("fps3d-cs2-end-hud"),
    cs2Kicker: document.getElementById("fps3d-cs2-kicker"),
    cs2Title: document.getElementById("fps3d-cs2-title"),
    cs2RedScore: document.getElementById("fps3d-cs2-red-score"),
    cs2BlueScore: document.getElementById("fps3d-cs2-blue-score"),
    cs2Duration: document.getElementById("fps3d-cs2-duration"),
    cs2RestartTip: document.getElementById("fps3d-cs2-restart-tip"),
    cs2TabBoth: document.getElementById("fps3d-cs2-tab-both"),
    cs2TabRed: document.getElementById("fps3d-cs2-tab-red"),
    cs2TabBlue: document.getElementById("fps3d-cs2-tab-blue"),
    cs2DetailBtn: document.getElementById("fps3d-cs2-detail-btn"),
    cs2LeaveBtn: document.getElementById("fps3d-cs2-leave-btn"),
    cs2Cards: document.getElementById("fps3d-cs2-cards"),
    pveDefeatHud: document.getElementById("fps3d-pve-defeat-hud"),
    pveDefeatKicker: document.getElementById("fps3d-pve-defeat-kicker"),
    pveDefeatTitle: document.getElementById("fps3d-pve-defeat-title"),
    pveDefeatReason: document.getElementById("fps3d-pve-defeat-reason"),
    pveDefeatPhase: document.getElementById("fps3d-pve-defeat-phase"),
    pveDefeatDuration: document.getElementById("fps3d-pve-defeat-duration"),
    pveDefeatReward: document.getElementById("fps3d-pve-defeat-reward"),
    pveDefeatBossHpText: document.getElementById("fps3d-pve-defeat-boss-hp-text"),
    pveDefeatBossFill: document.getElementById("fps3d-pve-defeat-boss-fill"),
    pveDefeatRoster: document.getElementById("fps3d-pve-defeat-roster"),
    pveDefeatAdvice: document.getElementById("fps3d-pve-defeat-advice-text"),
    pveDefeatRestartTip: document.getElementById("fps3d-pve-defeat-restart-tip"),
    pveDefeatDetailBtn: document.getElementById("fps3d-pve-defeat-detail-btn"),
    pveDefeatLeaveBtn: document.getElementById("fps3d-pve-defeat-leave-btn"),
    archiveModal: document.getElementById("fps3d-archive-modal"),
    archiveKicker: document.getElementById("fps3d-archive-kicker"),
    archiveTitle: document.getElementById("fps3d-archive-title"),
    archiveRedScore: document.getElementById("fps3d-archive-red-score"),
    archiveBlueScore: document.getElementById("fps3d-archive-blue-score"),
    archiveDuration: document.getElementById("fps3d-archive-duration"),
    archiveHighlights: document.getElementById("fps3d-archive-highlights"),
    archiveScoreboard: document.getElementById("fps3d-archive-scoreboard"),
    archiveCloseBtn: document.getElementById("fps3d-archive-close-btn"),
    modePvpBtn: document.getElementById("fps3d-mode-pvp-btn"),
    modeInfernoBtn: document.getElementById("fps3d-mode-inferno-btn"),
    modePveBtn: document.getElementById("fps3d-mode-pve-btn"),
    deployModeRow: document.getElementById("fps3d-deploy-mode-row"),
    deployModePvp: document.getElementById("fps3d-deploy-mode-pvp"),
    deployModeInferno: document.getElementById("fps3d-deploy-mode-inferno"),
    deployModePve: document.getElementById("fps3d-deploy-mode-pve"),
    deployTeamRow: document.getElementById("fps3d-deploy-team-row"),
    reserveVal: document.getElementById("fps3d-reserve-val"),
    pveBossHud: document.getElementById("fps3d-pve-boss-hud"),
    pvePhase: document.getElementById("fps3d-pve-phase"),
    pveBossHpText: document.getElementById("fps3d-pve-boss-hp-text"),
    pveBossHpFill: document.getElementById("fps3d-pve-boss-hp-fill"),
    pveBossShieldRow: document.getElementById("fps3d-pve-boss-shield-row"),
    pveBossShieldFill: document.getElementById("fps3d-pve-boss-shield-fill"),
    pveBossShieldText: document.getElementById("fps3d-pve-boss-shield-text"),
    pveSkillWarn: document.getElementById("fps3d-pve-skill-warn"),
    pveWaveAlert: document.getElementById("fps3d-pve-wave-alert"),
    pveMarkers: document.getElementById("fps3d-pve-markers"),
    pveTurretReticle: document.getElementById("fps3d-pve-turret-reticle"),
    pveTurretRing: document.getElementById("fps3d-pve-turret-ring"),
    pveTurretYawLim: document.getElementById("fps3d-pve-turret-yaw-lim"),
    pveTurretYawThumb: document.getElementById("fps3d-pve-turret-yaw-thumb"),
    pveTurretPitch: document.getElementById("fps3d-pve-turret-pitch"),
    pveTurretHud: document.getElementById("fps3d-pve-turret-hud"),
    pveTurretTitle: document.getElementById("fps3d-pve-turret-title"),
    pveTurretText: document.getElementById("fps3d-pve-turret-text"),
    pveTurretFill: document.getElementById("fps3d-pve-turret-fill"),
    pveTurretFireHint: document.getElementById("fps3d-pve-turret-fire-hint"),
    pveInteractPrompt: document.getElementById("fps3d-pve-interact-prompt"),
    pveInteractKey: document.getElementById("fps3d-pve-interact-key"),
    pveInteractText: document.getElementById("fps3d-pve-interact-text"),
    pveChannelBar: document.getElementById("fps3d-pve-channel-bar"),
    pveChannelFill: document.getElementById("fps3d-pve-channel-fill"),
    pveLowAmmo: document.getElementById("fps3d-pve-low-ammo"),
    pveSupplyArrow: document.getElementById("fps3d-pve-supply-arrow"),
    pveDownedHud: document.getElementById("fps3d-pve-downed-hud"),
    pveDownedTimer: document.getElementById("fps3d-pve-downed-timer"),
    openMenuBtn: document.getElementById("fps3d-open-menu-btn"),
    menuOverlay: document.getElementById("fps3d-menu-overlay"),
    menuClose: document.getElementById("fps3d-menu-close"),
    menuSummary: document.getElementById("fps3d-menu-summary"),
    menuConfirmBtn: document.getElementById("fps3d-menu-confirm-btn"),
    menuCountDust2: document.getElementById("fps3d-menu-count-dust2"),
    menuCountInferno: document.getElementById("fps3d-menu-count-inferno"),
    menuCountPve: document.getElementById("fps3d-menu-count-pve"),
    deployModeSummary: document.getElementById("fps3d-deploy-mode-summary"),
    deployModeText: document.getElementById("fps3d-deploy-mode-text"),
    deployChangeModeBtn: document.getElementById("fps3d-deploy-change-mode-btn"),
    pickRedLabel: document.getElementById("fps3d-pick-red-label"),
    pickBlueLabel: document.getElementById("fps3d-pick-blue-label"),
    demoHud: document.getElementById("fps3d-demo-hud"),
    demoRedAlive: document.getElementById("fps3d-demo-red-alive"),
    demoRedScore: document.getElementById("fps3d-demo-red-score"),
    demoRoundBadge: document.getElementById("fps3d-demo-round-badge"),
    demoTimer: document.getElementById("fps3d-demo-timer"),
    demoBombStatus: document.getElementById("fps3d-demo-bomb-status"),
    demoBlueAlive: document.getElementById("fps3d-demo-blue-alive"),
    demoBlueScore: document.getElementById("fps3d-demo-blue-score"),
    demoSpectateBar: document.getElementById("fps3d-demo-spectate-bar"),
    demoSpectateName: document.getElementById("fps3d-demo-spectate-name"),
    utilC4: document.getElementById("util-c4")
  };

  const state = {
    isOpen: false,
    joined: false,
    wantsJoin: false,
    joining: false,
    activeRoomId: FPS3D_ROOM_ID,
    activeMode: "deathmatch",
    activeMapId: "dust2",
    renderedMapId: "",
    duelMeta: null,
    selfUserId: "",
    controlToken: sessionStorage.getItem(TOKEN_KEY) || "",
    snapshot: null,
    prevSnapshot: null,
    snapshotAt: 0,
    snapshotHistory: [],
    serverClockOffsetSamples: [],
    serverClockOffsetMs: 0,
    snapshotIntervalMs: 50,
    interpDelayMs: 85,
    inputSeq: 0,
    predHistory: [],
    prevLocalJump: false,
    perfOverloadFrames: 0,
    pixelRatioScale: 1.0,
    buyBgFrozen: false,
    endViewMode: "both",
    endShowDetail: false,
    endCamSnapNext: true,
    endCamOrbitYaw: 0,
    endDragging: false,
    endLastX: 0,
    endLineupAnimSec: 0,
    endLineupEntries: [],
    yaw: 0,
    pitch: 0,
    localPos: { x: 0, y: 1.25, z: 31 },
    localVelY: 0,
    localGrounded: true,
    adsLevel: 0,
    lastAdsChangedAt: 0,
    adsBlend: 0,
    recoilVisual: 0,
    recoilPitchKick: 0,
    recoilYawKick: 0,
    recoilRollKick: 0,
    recoilLatKick: 0,
    boltKick: 0,
    boltCycleAnim: 0,
    pumpAnim: 0,
    mglDrumRot: 0,
    mglDrumTarget: 0,
    equipAnim: 0,
    nextClientShotAt: 0,
    walkPhase: 0,
    muzzleFlashUntil: 0,
    grenadeHoldBtn: "",
    grenadeHoldWeaponId: "",
    grenadeHoldStartedAt: 0,
    grenadeHoldLit: false,
    grenadeHoldSparked: false,
    grenadeThrowAt: 0,
    grenadeThrowIsLob: false,
    grenadeThrowDuration: 360,
    molotovPostLitUntil: 0,
    debugHoldElapsed: -1,
    activeWeaponId: "ak47",
    lastRenderedWeaponId: "",
    selectedTeam: "red",
    loadout: loadStoredJson(LOADOUT_KEY, { primary: "ak47", secondary: "deagle", melee: "knife" }),
    skinsMap: loadStoredJson(SKINS_MAP_KEY, {}),
    economy: null,
    configWeaponId: "ak47",
    appliedSkinKey: "",
    appliedHandsTeam: "",
    lastHudSilId: "",
    previewYaw: Math.PI + 0.45,
    previewDragging: false,
    previewLastX: 0,
    localReloadStartedAt: 0,
    localReloadUntil: 0,
    localReloadDuration: 1600,
    reloadAudioStage: 0,
    reloadShellCount: 0,
    meleeSwingAt: 0,
    meleeSwingDuration: 340,
    meleeSwingHeavy: false,
    meleeAltStage: 0,
    meleeHitstopUntil: 0,
    meleeFsm: {
      state: "HIDDEN",
      weaponId: "",
      clipKey: "draw",
      elapsed: 0,
      duration: 0,
      firedEvents: new Set(),
      trailActive: false,
      holdInspect: false,
      blendElapsed: 0,
      blendDuration: 0.06,
      blendFrom: null
    },
    inspectActive: false,
    inspectElapsed: 0,
    inspectDuration: 2.8,
    inspectFlipStage: 0,
    flashStartedAt: 0,
    flashUntil: 0,
    flashIntensity: 0,
    lastSpawnedTracerId: 0,
    pendingDemoSpawnSnap: false,
    pointerLocked: false,
    draggingLook: false,
    lastMouseX: 0,
    lastMouseY: 0,
    buyOpen: false,
    buyMode: "deploy", // "deploy" | "loadout"
    menuOpen: false,
    menuDraftMode: "demolition",
    menuDraftMap: "dust2",
    lastPvpMode: "demolition",
    spectateTargetId: "",
    holdingInteractAction: "",
    bombBeepLastAt: 0,
    bombPlantAudioLastAt: 0,
    lastDemoRoundKey: "",
    settings: loadStoredSettings(),
    settingsOpen: false,
    listeningAction: "",
    hurtFlashStartedAt: 0,
    hurtFlashUntil: 0,
    hurtFlashIntensity: 0,
    lastDamageEventAt: 0,
    hpDeltaTimer: null,
    damageIndicators: [],
    radarGunfirePings: [],
    renderFrameId: null,
    inputTimer: null,
    lastFrameTime: 0,
    bannerTimer: null,
    hitmarkerTimer: null,
    lastKillFeedSig: "",
    lastRoundEnded: false,
    input: {
      forward: false,
      back: false,
      left: false,
      right: false,
      jump: false,
      crouch: false,
      shoot: false,
      heavyMelee: false,
      lookLeft: false,
      lookRight: false,
      lookUp: false,
      lookDown: false
    },
    pendingReload: false,
    pendingSlot: 0,
    holdingAds: false,
    lastWheelSwitchAt: 0,
    localStimUntil: 0
  };

  // ========================================================================
  // Audio System (Open-source / Local WAV Bank + Procedural Synth Fallback)
  // ========================================================================
  const fpsAudio = {
    getCtx() {
      if (typeof sound !== "undefined" && sound) {
        if (sound.isMuted) return null;
        sound.ensureAudioContext();
        return sound.ctx && sound.ctx.state === "running" ? sound.ctx : null;
      }
      return null;
    },
    playShot(weaponId) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      if (bank) {
        const vol = weaponId === "awp" || weaponId === "nova" || weaponId === "turret_railgun"
          ? 0.48
          : (weaponId === "mgl_pve" || weaponId === "aa12_pve" ? 0.44
            : (weaponId === "m249_pve" || weaponId === "turret_gatling" ? 0.38
              : (weaponId === "m4a1" || weaponId === "usp" || weaponId === "medgun_pve" ? 0.28 : 0.36)));
        if (bank.play(ctx, weaponId, vol, 0.045)) return;
      }
      // Fallback
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.exponentialRampToValueAtTime(50, t + 0.08);
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.095);
      } catch (_) {}
    },
    playGrenadeEvent(kind) {
      const ctx = this.getCtx();
      if (!ctx) return;
      if (kind === "molotov" || kind === "molotov_extinguished") {
        try {
          const isExt = kind === "molotov_extinguished";
          const t = ctx.currentTime;
          const dur = isExt ? 0.55 : 0.68;
          const bufLen = Math.max(1, Math.floor(ctx.sampleRate * dur));
          const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < bufLen; i++) {
            const env = Math.pow(1 - i / bufLen, isExt ? 1.5 : 1.1);
            ch[i] = (Math.random() * 2 - 1) * env;
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const filter = ctx.createBiquadFilter();
          filter.type = isExt ? "highpass" : "bandpass";
          filter.frequency.setValueAtTime(isExt ? 1900 : 720, t);
          if (!isExt) filter.frequency.exponentialRampToValueAtTime(280, t + dur);
          filter.Q.setValueAtTime(isExt ? 1.2 : 0.9, t);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(isExt ? 0.24 : 0.36, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
          src.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          src.start(t);
          if (!isExt) {
            // Crisp glass clink on shatter
            const osc = ctx.createOscillator();
            const cg = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(2150, t);
            osc.frequency.exponentialRampToValueAtTime(680, t + 0.08);
            cg.gain.setValueAtTime(0.14, t);
            cg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
            osc.connect(cg);
            cg.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.1);
          }
        } catch (_) {}
        return;
      }
      const bank = window.FPS3D_AUDIO_BANK;
      const isHe = kind === "he" || kind === "hegrenade";
      const isFlash = kind === "flash" || kind === "flashbang";
      const key = isHe ? "explosion" : (isFlash ? "flashbang" : "smoke");
      if (bank) {
        bank.play(ctx, key, isHe ? 0.58 : 0.42, 0.03);
      }
    },
    playFlashRinging(intensity) {
      const ctx = this.getCtx();
      if (!ctx || intensity < 0.5) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(3400, t);
        gain.gain.setValueAtTime(0.06 * intensity, t);
        gain.gain.exponentialRampToValueAtTime(0.0005, t + 1.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.45);
      } catch (_) {}
    },
    playMeleeEvent(weaponId, eventName, pitchJitter = 0.05, opts = {}) {
      const ctx = this.getCtx();
      const bank = window.FPS3D_AUDIO_BANK;
      const isHeavyWhoosh = eventName.includes("heavy") || eventName.includes("snap") || eventName.includes("backstab");
      const vol = opts.volume !== undefined ? opts.volume : (isHeavyWhoosh ? 0.38 : 0.28);
      if (ctx && bank) {
        bank.play(ctx, eventName, vol, pitchJitter, opts);
      }
      return { weaponId, eventName, pitchJitter };
    },
    fadeOutKnifeAudio(fadeSec = 0.05) {
      const ctx = this.getCtx();
      const bank = window.FPS3D_AUDIO_BANK;
      if (!ctx || !bank || typeof bank.fadeOutTag !== "function") return;
      bank.fadeOutTag(ctx, "knife_draw", fadeSec);
      bank.fadeOutTag(ctx, "knife_inspect", fadeSec);
      bank.fadeOutTag(ctx, "knife_loop", fadeSec);
    },
    playGrenadePrime(kind) {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        if (kind === "molotov") {
          const bufLen = Math.max(1, Math.floor(ctx.sampleRate * 0.09));
          const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < bufLen; i++) {
            ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 2.2);
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const hp = ctx.createBiquadFilter();
          hp.type = "bandpass";
          hp.frequency.setValueAtTime(3600, t);
          hp.Q.setValueAtTime(1.8, t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.24, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
          src.connect(hp);
          hp.connect(g);
          g.connect(ctx.destination);
          src.start(t);

          const click = ctx.createOscillator();
          const cg = ctx.createGain();
          click.type = "triangle";
          click.frequency.setValueAtTime(2400, t);
          click.frequency.exponentialRampToValueAtTime(1100, t + 0.025);
          cg.gain.setValueAtTime(0.11, t);
          cg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
          click.connect(cg);
          cg.connect(ctx.destination);
          click.start(t);
          click.stop(t + 0.035);
        } else {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(1950, t);
          osc.frequency.exponentialRampToValueAtTime(3250, t + 0.06);
          g.gain.setValueAtTime(0.1, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.12);
        }
      } catch (_) {}
    },
    playMolotovIgnite() {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        const dur = 0.28;
        const bufLen = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
          const p = i / bufLen;
          ch[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI) * (1 - p * 0.45);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(460, t);
        bp.frequency.exponentialRampToValueAtTime(1180, t + dur * 0.6);
        bp.Q.setValueAtTime(1.1, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.26, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        src.start(t);
      } catch (_) {}
    },
    playMeleeSlash(heavy) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      const key = heavy ? "knife_heavy" : "knife_slash";
      if (bank && bank.play(ctx, key, heavy ? 0.34 : 0.24, 0.06)) return;
      try {
        const t = ctx.currentTime;
        const dur = heavy ? 0.22 : 0.13;
        const bufSize = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufSize) * Math.PI);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = 2.4;
        filter.frequency.setValueAtTime(heavy ? 620 : 1100, t);
        filter.frequency.exponentialRampToValueAtTime(heavy ? 240 : 420, t + dur);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(heavy ? 0.26 : 0.17, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noise.start(t);
      } catch (_) {}
    },
    playKnifeFlip(high = false) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      if (bank && bank.play(ctx, "knife_flip", 0.22, high ? 0.08 : 0.04)) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(high ? 1320 : 880, t);
        osc.frequency.exponentialRampToValueAtTime(high ? 1760 : 620, t + 0.045);
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.055);
      } catch (_) {}
    },
    playEquip(weaponId) {
      const def = SHARED?.WEAPONS?.[weaponId];
      if (def?.type === "melee") return;
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      if (bank) bank.play(ctx, "draw", 0.24, 0.04);
    },
    playBombCue(cueKey, vol = 0.44) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      if (bank) bank.play(ctx, cueKey, vol, 0.015);
    },
    playReloadStage(stageName) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      const bankKey = stageName === "out"
        ? "reload_out"
        : (stageName === "in" ? "reload_in" : (stageName === "shell" ? "shell_in" : "reload_rack"));
      if (bank && bank.play(ctx, bankKey, 0.28, 0.04)) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        if (stageName === "out") {
          osc.frequency.setValueAtTime(340, t);
          osc.frequency.exponentialRampToValueAtTime(170, t + 0.06);
        } else if (stageName === "in" || stageName === "shell") {
          osc.frequency.setValueAtTime(220, t);
          osc.frequency.exponentialRampToValueAtTime(520, t + 0.055);
        } else {
          osc.frequency.setValueAtTime(580, t);
          osc.frequency.exponentialRampToValueAtTime(860, t + 0.045);
        }
        gain.gain.setValueAtTime(0.09, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.075);
      } catch (_) {}
    },
    playPveCue(key, volume = 0.45) {
      const ctx = this.getCtx();
      if (!ctx) return false;
      const bank = window.FPS3D_AUDIO_BANK;
      if (bank) return bank.play(ctx, key, volume, 0.03);
      return false;
    },
    playHit(headshot, melee, hitMeta = null) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      if (melee && bank) {
        const hitKey = hitMeta?.backstab
          ? "melee_hit_backstab"
          : (hitMeta?.surface === "wall"
            ? "melee_hit_wall"
            : (hitMeta?.surface === "armor" ? "melee_hit_armor" : "melee_hit_flesh"));
        const vol = hitMeta?.backstab ? 0.56 : (hitMeta?.surface === "wall" ? 0.36 : 0.46);
        if (bank.play(ctx, hitKey, vol, 0.05)) return;
      }
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = headshot ? "triangle" : (melee ? "sawtooth" : "sine");
        osc.frequency.setValueAtTime(headshot ? 1480 : (melee ? 210 : 480), t);
        osc.frequency.exponentialRampToValueAtTime(headshot ? 2100 : 120, t + 0.08);
        gain.gain.setValueAtTime(headshot ? 0.2 : 0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.095);
      } catch (_) {}
    },
    playValorantKill(streak, headshot) {
      const ctx = this.getCtx();
      if (!ctx) return;
      const idx = Math.min(5, Math.max(1, Number(streak) || 1));
      const wavKey = `valorant_kill_${idx}`;
      const bank = window.FPS3D_AUDIO_BANK;
      if (bank) {
        if (bank.buffers && bank.buffers.has(wavKey)) {
          if (bank.play(ctx, wavKey, headshot ? 0.68 : 0.62, 0)) {
            return;
          }
        } else if (typeof bank.tryLoadExternal === "function") {
          bank.tryLoadExternal(ctx, wavKey);
        }
      }
      try {
        const t = ctx.currentTime;
        const scale = [523.25, 622.25, 698.46, 783.99, 1046.5];
        const baseFreq = scale[idx - 1];

        const playTone = (freq, type, startOffset, dur, vol) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, t + startOffset);
          gain.gain.setValueAtTime(vol, t + startOffset);
          gain.gain.exponentialRampToValueAtTime(0.001, t + startOffset + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t + startOffset);
          osc.stop(t + startOffset + dur + 0.01);
        };

        playTone(baseFreq * 2, "triangle", 0, 0.07, 0.16);
        playTone(baseFreq, "sine", 0.01, 0.36, 0.24);
        playTone(baseFreq * 1.498, "triangle", 0.03, 0.42, 0.15);
        playTone(110, "sine", 0, 0.16, 0.2);

        if (headshot) playTone(baseFreq * 2.5, "sine", 0.02, 0.25, 0.14);
        if (streak >= 5) playTone(1318.5, "sine", 0.09, 0.55, 0.16);
      } catch (_) {}
    },
    playScope() {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(760, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.05);
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.06);
      } catch (_) {}
    }
  };

  // ========================================================================
  // Three.js World, Shadows, Skins, Kinematic Arms & High-Poly Weapons/Chars
  // ========================================================================
  let renderer = null;
  let scene = null;
  let camera = null;
  let viewmodelScene = null;
  let viewmodelCamera = null;
  let debugVmCam = null;
  let vmHemiLight = null;
  let vmSunLight = null;
  let bladeTrailMesh = null;
  const BLADE_TRAIL_POINTS = 12;
  const bladeTrailHistory = [];
  let hemiLight = null;
  let bTunnelLamp = null;
  let aDoorsLamp = null;
  let mapGeometryGroup = null;
  let cachedMapMaterials = null;
  let weaponAnchor = null;
  let inspectGroup = null; // Holds weapon + rightHand + leftHand together
  let stimSyringeGroup = null;
  let handsRig = null;
  let muzzleLight = null;
  let muzzleMesh = null;
  const weaponRigs = new Map();
  const remoteWeaponCache = new Map();
  const skinMaterialCache = new Map();
  const SKIN_ASSET_VERSION = "skin8";
  const SKIN_TEXTURE_ASSETS = {
    fade: "/assets/skins/fade.webp",
    emerald: "/assets/skins/emerald.webp",
    tiger_tooth: "/assets/skins/tiger_tooth.webp",
    marble_fade: "/assets/skins/marble_fade.webp",
    crimson_web: "/assets/skins/crimson_web.webp",
    doppler_ruby: "/assets/skins/doppler_ruby.webp",
    doppler_sapphire: "/assets/skins/doppler_sapphire.webp",
    doppler_black_pearl: "/assets/skins/doppler_black_pearl.webp",
    lore: "/assets/skins/lore.webp",
    gamma_doppler: "/assets/skins/gamma_doppler.webp",
    dragon: "/assets/skins/dragon.webp",
    neo_noir: "/assets/skins/neo_noir.webp",
    case_hardened: "/assets/skins/case_hardened.webp",
    howl: "/assets/skins/howl.webp",
    medusa: "/assets/skins/medusa.webp",
    bloodsport: "/assets/skins/bloodsport.webp",
    emperor: "/assets/skins/emperor.webp",
    wild_lotus: "/assets/skins/wild_lotus.webp",
    oni_taiji: "/assets/skins/oni_taiji.webp",
    asiimov: "/assets/skins/asiimov.webp",
    printstream: "/assets/skins/printstream.webp",
    hyper_beast: "/assets/skins/hyper_beast.webp",
    vulcan: "/assets/skins/vulcan.webp",
    fuel_injector: "/assets/skins/fuel_injector.webp",
    neon_revolution: "/assets/skins/neon_revolution.webp",
    kill_confirmed: "/assets/skins/kill_confirmed.webp",
    the_traitor: "/assets/skins/the_traitor.webp",
    decimator: "/assets/skins/decimator.webp",
    redline: "/assets/skins/redline.webp",
    cortex: "/assets/skins/cortex.webp",
    blue_steel: "/assets/skins/blue_steel.webp",
    neon_rider: "/assets/skins/neon_rider.webp",
    carbon_gold: "/assets/skins/carbon_gold.webp",
    aurora_pulse: "/assets/skins/aurora_pulse.webp",
    mecha_industries: "/assets/skins/mecha_industries.webp",
    crimson_bloom: "/assets/skins/crimson_bloom.webp",
    kumicho_dragon: "/assets/skins/kumicho_dragon.webp",
    cobalt_disruption: "/assets/skins/cobalt_disruption.webp",
    toxic_biohazard: "/assets/skins/toxic_biohazard.webp",
    sand_dune: "/assets/skins/sand_dune.webp",
    urban_ddpat: "/assets/skins/urban_ddpat.webp",
    safari_mesh: "/assets/skins/safari_mesh.webp",
    cobalt: "/assets/skins/cobalt.webp",
    glacier_ddpat: "/assets/skins/glacier_ddpat.webp",
    desert_viper: "/assets/skins/desert_viper.webp",
    graphite_slate: "/assets/skins/graphite_slate.webp",
    copper_oxide: "/assets/skins/copper_oxide.webp",
    night_ops: "/assets/skins/night_ops.webp",
    citrus_strike: "/assets/skins/citrus_strike.webp",
    rust_coat: "/assets/skins/rust_coat.webp",
    sandstorm_mosaic: "/assets/skins/sandstorm_mosaic.webp",
    pharaoh_gilded: "/assets/skins/pharaoh_gilded.webp",
    cyber_circuit: "/assets/skins/cyber_circuit.webp",
    obsidian_magma: "/assets/skins/obsidian_magma.webp",
    jade_emperor: "/assets/skins/jade_emperor.webp",
    whiteout_arctic: "/assets/skins/whiteout_arctic.webp",
    astral_nebula: "/assets/skins/astral_nebula.webp",
    damascus_steel: "/assets/skins/damascus_steel.webp",
    ultraviolet_prism: "/assets/skins/ultraviolet_prism.webp"
  };
  const SKIN_TEXTURE_OPTIONS = {
    fade: { clampU: true, clampV: true },
    marble_fade: { clampU: true, clampV: true },
    lore: { repeatX: 3, repeatY: 1, clampU: false, clampV: true },
    crimson_web: { repeatX: 3, repeatY: 0.85, clampU: false, clampV: false },
    dragon: { repeatX: 1.65, repeatY: 1.25, offsetX: -0.26, offsetY: -0.12, clampU: true, clampV: true },
    neo_noir: { repeatX: 1.45, repeatY: 1.15, offsetX: -0.14, offsetY: -0.07, clampU: true, clampV: true },
    case_hardened: { repeatX: 1.25, repeatY: 1.0, clampU: false, clampV: false },
    howl: { repeatX: 1.20, repeatY: 1.25, offsetX: -0.05, offsetY: -0.12, clampU: true, clampV: true },
    medusa: { repeatX: 1.45, repeatY: 1.35, offsetX: 0, offsetY: -0.10, clampU: true, clampV: true },
    bloodsport: { repeatX: 1.50, repeatY: 1.30, offsetX: -0.22, offsetY: -0.15, clampU: true, clampV: true },
    emperor: { repeatX: 1.80, repeatY: 1.10, offsetX: -0.18, offsetY: -0.05, clampU: false, clampV: true },
    wild_lotus: { repeatX: 1.55, repeatY: 1.15, offsetX: -0.24, offsetY: -0.08, clampU: true, clampV: true },
    oni_taiji: { repeatX: 1.50, repeatY: 1.30, offsetX: -0.06, offsetY: -0.15, clampU: true, clampV: true },
    asiimov: { repeatX: 1.45, repeatY: 1.30, offsetX: -0.05, offsetY: -0.14, clampU: true, clampV: true },
    printstream: { repeatX: 1.50, repeatY: 1.50, offsetX: -0.14, offsetY: -0.30, clampU: true, clampV: true },
    hyper_beast: { repeatX: 1.35, repeatY: 1.35, offsetX: -0.04, offsetY: -0.16, clampU: true, clampV: true },
    vulcan: { repeatX: 1.45, repeatY: 1.35, offsetX: -0.12, offsetY: -0.17, clampU: false, clampV: true },
    fuel_injector: { repeatX: 1.85, repeatY: 1.45, offsetX: -0.24, offsetY: -0.34, clampU: false, clampV: true },
    neon_revolution: { repeatX: 1.50, repeatY: 1.35, offsetX: -0.05, offsetY: -0.16, clampU: false, clampV: true },
    kill_confirmed: { repeatX: 2.30, repeatY: 2.00, offsetX: -0.41, offsetY: -0.68, clampU: true, clampV: true },
    the_traitor: { repeatX: 1.80, repeatY: 1.45, offsetX: -0.34, offsetY: -0.28, clampU: true, clampV: true },
    decimator: { repeatX: 2.20, repeatY: 1.50, clampU: false, clampV: false },
    redline: { repeatX: 2.20, repeatY: 1.45, offsetY: -0.22, clampU: false, clampV: true },
    cortex: { repeatX: 1.80, repeatY: 1.85, offsetY: -0.58, clampU: false, clampV: true },
    blue_steel: { repeatX: 1.80, repeatY: 1.30, clampU: false, clampV: false },
    neon_rider: { repeatX: 1.90, repeatY: 1.50, offsetX: -0.22, offsetY: -0.25, clampU: true, clampV: true },
    carbon_gold: { repeatX: 2.20, repeatY: 1.45, offsetY: -0.22, clampU: false, clampV: true },
    aurora_pulse: { repeatX: 1.80, repeatY: 1.50, offsetY: -0.20, clampU: false, clampV: true },
    mecha_industries: { repeatX: 1.90, repeatY: 1.70, offsetX: -0.10, offsetY: -0.35, clampU: false, clampV: true },
    crimson_bloom: { repeatX: 1.80, repeatY: 1.60, offsetX: -0.22, offsetY: -0.38, clampU: true, clampV: true },
    kumicho_dragon: { repeatX: 2.45, repeatY: 1.75, offsetX: -0.52, offsetY: -0.52, clampU: true, clampV: true },
    cobalt_disruption: { repeatX: 2.20, repeatY: 1.50, clampU: false, clampV: false },
    toxic_biohazard: { repeatX: 2.20, repeatY: 1.75, offsetX: -0.32, offsetY: -0.38, clampU: true, clampV: true },
    sand_dune: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    urban_ddpat: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    safari_mesh: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    cobalt: { repeatX: 1.65, repeatY: 1.35, clampU: false, clampV: false },
    glacier_ddpat: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    desert_viper: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    graphite_slate: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    copper_oxide: { repeatX: 2.00, repeatY: 1.40, clampU: false, clampV: false },
    night_ops: { repeatX: 2.40, repeatY: 1.60, clampU: false, clampV: false },
    citrus_strike: { repeatX: 1.65, repeatY: 1.35, clampU: false, clampV: false },
    rust_coat: { repeatX: 1.85, repeatY: 1.45, clampU: false, clampV: false },
    sandstorm_mosaic: { repeatX: 2.00, repeatY: 1.50, clampU: false, clampV: false },
    pharaoh_gilded: { repeatX: 1.65, repeatY: 1.35, clampU: false, clampV: false },
    cyber_circuit: { repeatX: 1.50, repeatY: 1.35, clampU: false, clampV: false },
    obsidian_magma: { repeatX: 1.80, repeatY: 1.45, clampU: false, clampV: false },
    jade_emperor: { repeatX: 1.65, repeatY: 1.35, clampU: false, clampV: false },
    whiteout_arctic: { repeatX: 1.60, repeatY: 1.40, clampU: false, clampV: false },
    astral_nebula: { repeatX: 1.40, repeatY: 1.25, clampU: false, clampV: false },
    damascus_steel: { repeatX: 1.90, repeatY: 1.50, clampU: false, clampV: false },
    ultraviolet_prism: { clampU: true, clampV: true }
  };
  const decodedSkinImageCache = new Map();
  const remotePlayerMeshes = new Map();
  const activeTracers = [];
  const activeCasings = [];
  let pveWorldGroup = null;
  let pveDynamicGroup = null;
  let pveBossRig = null;
  let pveTelegraphGroup = null;
  const pveTurretNodes = new Map();
  const pveGateLights = new Map();
  const pveSupplyFloaters = [];
  let pveCenterCore = null;
  let pveCenterElevator = null;
  let prevPvePhase = "";
  let prevRailgunCd = 0;
  let prevBossSoundSeq = 0;
  const bossCueLastPlayedAt = new Map();
  const pveMobMeshes = new Map();
  const pveOrbMeshes = new Map();
  const pveProjMeshes = new Map();
  const pveMarkerEls = new Map();
  const activeParticles = [];
  const grenadeMeshes = new Map();
  const smokeCloudMeshes = new Map();
  const firePatchMeshes = new Map();
  const explosionEffects = [];
  let resizeObserver = null;
  let previewRenderer = null;
  let previewScene = null;
  let previewCamera = null;
  let previewRimLight = null;
  let previewOperatorMesh = null;
  let previewOperatorTeam = "";
  let previewShadowMesh = null;
  let lastPreviewW = 0;
  let lastPreviewH = 0;
  let endLineupGroup = null;
  const _projVec = THREE ? new THREE.Vector3() : null;
  const _endCamGoal = THREE ? new THREE.Vector3() : null;
  const _endLookGoal = THREE ? new THREE.Vector3() : null;
  const _endLookCur = THREE ? new THREE.Vector3() : null;
  let silhouettesPopulated = false;

  // Shared Caches & Object Pools (Zero-Leak / Low-GC GPU Architecture)
  const sharedBoxGeoCache = new Map();
  const baseWeaponMatCache = { ready: false };
  const remoteFactionMatCache = new Map();
  const particleMatCache = new Map();
  const explosionLightPool = [];
  let explosionLightCursor = 0;
  const shockBoxPool = [];
  const particlePool = [];
  const casingPool = [];
  const tracerPool = [];
  const remoteWeaponTemplateCache = new Map();
  let sharedMergedSmokeGeo = null;
  let sharedLiteSmokeGeo = null;
  let sharedMergedSmokeOuterGeo = null;
  let sharedLiteSmokeOuterGeo = null;
  const unitParticleGeo = THREE ? new THREE.BoxGeometry(1, 1, 1) : null;
  const unitShockGeo = THREE ? new THREE.BoxGeometry(1, 1, 1) : null;
  const unitTracerGeo = THREE ? new THREE.BoxGeometry(0.022, 0.022, 1) : null;
  const unitSmokeGeo = THREE ? new THREE.BoxGeometry(1, 0.92, 1) : null;
  const bulletCasingGeo = THREE ? new THREE.BoxGeometry(0.009, 0.009, 0.024) : null;
  const shotgunShellGeo = THREE ? new THREE.BoxGeometry(0.015, 0.015, 0.042) : null;
  const brassCasingMat = THREE ? new THREE.MeshLambertMaterial({ color: 0xfbbf24 }) : null;
  const redShellMat = THREE ? new THREE.MeshLambertMaterial({ color: 0xdc2626 }) : null;
  let sharedGrenadeGeo = null;
  let sharedGrenadeCapGeo = null;
  let sharedGrenadeCapMat = null;
  const grenadeMatByKind = new Map();
  let blobShadowGeo = null;
  let blobShadowMat = null;
  const framePrevPlayerMap = new Map();
  const frameSeenIds = new Set();
  const frameSeenGrenades = new Set();
  const frameSeenSmokes = new Set();
  const frameSeenFires = new Set();
  const hudCache = Object.create(null);

  function getSharedBoxGeo(w, h, d) {
    const key = `${w}|${h}|${d}`;
    let geo = sharedBoxGeoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      sharedBoxGeoCache.set(key, geo);
    }
    return geo;
  }

  function getParticleMat(color) {
    let mat = particleMatCache.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      particleMatCache.set(color, mat);
    }
    return mat;
  }

  function ensureBlobShadowAssets() {
    if (!THREE || (blobShadowGeo && blobShadowMat)) return;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgba(0,0,0,0.48)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.24)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    blobShadowGeo = new THREE.PlaneGeometry(1, 1);
    blobShadowGeo.rotateX(-Math.PI / 2);
    blobShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
  }

  function createBlobShadowMesh(size = 0.95) {
    ensureBlobShadowAssets();
    const m = new THREE.Mesh(blobShadowGeo, blobShadowMat);
    m.scale.set(size, 1, size);
    m.renderOrder = 1;
    return m;
  }

  // Blocky Pixel Vector Weapon Silhouettes (viewBox 0 0 120 36) shared by HUD & Armory Cards
  const WEAPON_SILHOUETTES = {
    ak47: [
      "M8 15 L26 14 L28 21 L22 25 L8 25 Z",
      "M28 12 L62 12 L64 18 L54 18 L52 29 L45 29 L46 21 L40 21 L40 28 L35 28 L35 19 L28 19 Z",
      "M62 12 L94 12 L94 15 L62 15 Z",
      "M62 16 L84 16 L84 19 L62 19 Z",
      "M94 12 L112 12 L114 14 L112 16 L94 15 Z",
      "M103 8 L106 8 L106 12 L103 12 Z"
    ],
    m4a1: [
      "M6 13 L24 13 L24 23 L16 24 L6 24 Z",
      "M24 14 L58 14 L58 20 L52 20 L52 31 L46 31 L46 21 L38 21 L38 28 L33 28 L33 20 L24 20 Z",
      "M31 10 L48 10 L48 14 L31 14 Z",
      "M58 13 L82 13 L82 19 L58 19 Z",
      "M82 14 L115 14 L115 18 L82 18 Z"
    ],
    awp: [
      "M6 16 L28 14 L31 24 L23 26 L19 21 L12 21 L10 26 L6 26 Z",
      "M28 14 L64 14 L64 20 L54 20 L54 27 L46 27 L46 20 L38 20 L38 26 L31 26 Z",
      "M34 8 L58 8 L61 6 L63 6 L63 13 L59 13 L57 11 L36 11 L33 13 L31 13 Z",
      "M64 14 L106 14 L106 17 L64 17 Z",
      "M106 13 L115 13 L115 18 L106 18 Z"
    ],
    mp9: [
      "M20 15 L36 15 L36 19 L20 22 Z",
      "M36 11 L78 11 L78 20 L69 20 L69 30 L64 30 L64 20 L51 20 L48 33 L42 33 L44 20 L36 20 Z",
      "M78 13 L89 13 L89 17 L78 17 Z"
    ],
    nova: [
      "M7 18 L27 14 L30 20 L18 28 L7 28 Z",
      "M27 13 L60 13 L60 19 L42 19 L34 26 L29 24 L27 19 Z",
      "M60 13 L112 13 L112 16 L60 16 Z",
      "M60 17 L96 17 L96 20 L60 20 Z",
      "M63 16 L84 16 L84 22 L63 22 Z"
    ],
    deagle: [
      "M30 8 L88 8 L88 15 L70 15 L68 18 L46 18 L42 31 L30 31 L36 17 Z",
      "M50 18 L58 18 L58 23 L50 23 Z"
    ],
    usp: [
      "M22 10 L66 10 L66 17 L50 17 L44 30 L34 30 L39 18 L24 18 Z",
      "M66 11 L100 11 L100 16 L66 16 Z"
    ],
    knife: [
      "M28 19 C28 12 39 12 39 19 C39 26 28 26 28 19 M31 19 C31 22 36 22 36 19 C36 16 31 16 31 19 Z",
      "M38 16 L60 13 L78 16 L94 23 L84 26 L68 22 L54 22 L38 22 Z"
    ],
    butterfly: [
      "M20 12 L52 12 L52 16 L20 16 Z",
      "M20 19 L52 19 L52 23 L20 23 Z",
      "M52 14 L98 15 L106 18 L98 21 L52 21 Z"
    ],
    m9: [
      "M18 15 L44 15 L44 21 L18 21 Z",
      "M44 10 L49 10 L49 26 L44 26 Z",
      "M49 14 L54 12 L58 14 L62 12 L66 14 L70 12 L74 14 L78 12 L84 14 L103 18 L94 23 L49 23 Z"
    ],
    skeleton: [
      "M18 14 L34 14 L34 22 L18 22 Z",
      "M34 13 L50 13 L50 23 L34 23 Z M38 15 V21 H46 V15 Z",
      "M50 12 L82 12 L102 18 L82 24 L50 24 Z M57 16 V20 H73 V16 Z"
    ],
    stiletto: [
      "M18 16 L48 15 L48 21 L18 20 Z",
      "M48 10 L52 10 L52 26 L48 26 Z",
      "M52 15 L96 17 L108 18 L96 19 L52 21 Z"
    ],
    hegrenade: [
      "M50 11 L70 11 L74 16 L74 26 L69 31 L51 31 L46 26 L46 16 Z",
      "M55 6 L65 6 L65 11 L55 11 Z",
      "M65 8 L76 11 L78 24 L75 24 L73 13 L65 11 Z",
      "M45 6 L55 6 L55 11 L45 11 Z"
    ],
    smokegrenade: [
      "M50 10 L70 10 L70 32 L50 32 Z",
      "M54 5 L66 5 L66 10 L54 10 Z",
      "M66 7 L75 10 L76 23 L73 23 L72 12 L66 10 Z"
    ],
    flashbang: [
      "M51 9 L69 9 L69 14 L67 14 L67 27 L69 27 L69 32 L51 32 L51 27 L53 27 L53 14 L51 14 Z",
      "M55 5 L65 5 L65 9 L55 9 Z",
      "M65 7 L74 10 L75 22 L72 22 L71 12 L65 10 Z"
    ],
    molotov: [
      "M52 16 L68 16 L70 32 L50 32 Z",
      "M56 9 L64 9 L66 16 L54 16 Z",
      "M58 2 L64 5 L61 9 L56 6 Z"
    ],
    m249_pve: [
      "M6 14 L24 14 L24 23 L14 25 L6 25 Z",
      "M24 11 L66 11 L66 19 L55 19 L55 31 L36 31 L36 19 L24 19 Z",
      "M66 12 L108 12 L108 16 L66 16 Z",
      "M40 20 L48 20 L48 29 L40 29 Z"
    ],
    aa12_pve: [
      "M8 14 L30 13 L30 23 L18 25 L8 25 Z",
      "M30 11 L78 11 L78 19 L30 19 Z",
      "M48 19 C48 29 63 29 63 19 Z",
      "M78 12 L104 12 L104 17 L78 17 Z"
    ],
    mgl_pve: [
      "M8 15 L28 14 L28 24 L18 26 L8 26 Z",
      "M28 11 L46 11 L46 21 L28 21 Z",
      "M46 10 L68 10 L68 25 L46 25 Z",
      "M68 12 L98 12 L98 18 L68 18 Z"
    ],
    arc_rifle_pve: [
      "M8 15 L26 14 L26 23 L14 24 L8 24 Z",
      "M26 11 L70 11 L70 19 L52 19 L50 28 L44 28 L44 19 L26 19 Z",
      "M70 10 L106 10 L106 14 L70 14 Z",
      "M70 16 L102 16 L102 19 L70 19 Z"
    ],
    medgun_pve: [
      "M22 14 L64 11 L64 20 L46 20 L42 30 L33 30 L37 20 L22 20 Z",
      "M38 7 L58 7 L58 11 L38 11 Z",
      "M64 13 L94 13 L94 17 L64 17 Z"
    ],
    c4: [
      "M32 8 H88 V28 H32 Z M37 11 V18 H56 V11 Z M61 11 V15 H67 V11 Z M70 11 V15 H76 V11 Z M79 11 V15 H84 V11 Z M61 18 V22 H67 V18 Z M70 18 V22 H76 V18 Z M79 18 V22 H84 V18 Z M37 21 V24 H56 V21 Z"
    ]
  };

  function setSilhouetteSvg(el, wId) {
    if (!el) return;
    const paths = WEAPON_SILHOUETTES[wId] || WEAPON_SILHOUETTES.ak47;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 120 36");
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    paths.forEach((d) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      if (d.includes(" C") || (d.match(/M/g) || []).length > 1) path.setAttribute("fill-rule", "evenodd");
      svg.appendChild(path);
    });
    el.textContent = "";
    el.appendChild(svg);
  }

  function populateBuyCardSilhouettes() {
    if (silhouettesPopulated) return;
    silhouettesPopulated = true;
    document.querySelectorAll(".fps3d-card-sil[data-sil]").forEach((el) => {
      setSilhouetteSvg(el, el.getAttribute("data-sil"));
    });
  }

  const HIP_POSE = {
    ak47: { pos: [0.22, -0.21, -0.43], rot: [0.02, -0.04, 0] },
    m4a1: { pos: [0.21, -0.20, -0.43], rot: [0.02, -0.04, 0] },
    awp: { pos: [0.23, -0.22, -0.46], rot: [0.02, -0.03, 0] },
    mp9: { pos: [0.20, -0.20, -0.38], rot: [0.02, -0.04, 0] },
    nova: { pos: [0.22, -0.21, -0.44], rot: [0.02, -0.04, 0] },
    deagle: { pos: [0.20, -0.20, -0.38], rot: [0.02, -0.03, 0] },
    usp: { pos: [0.20, -0.20, -0.38], rot: [0.02, -0.03, 0] },
    knife: { pos: [0.118, -0.095, -0.335], rot: [0.14, 0.04, 0.02] },
    butterfly: { pos: [0.165, -0.114, -0.310], rot: [0.04, 0.56, 0.58] },
    m9: { pos: [0.195, -0.146, -0.325], rot: [-0.04, 0.44, 0.36] },
    skeleton: { pos: [0.172, -0.122, -0.328], rot: [0.04, 0.34, 0.32] },
    stiletto: { pos: [0.186, -0.128, -0.312], rot: [0.12, 0.50, 0.40] },
    hegrenade: { pos: [0.21, -0.17, -0.32], rot: [0.05, -0.1, 0] },
    smokegrenade: { pos: [0.21, -0.17, -0.32], rot: [0.05, -0.1, 0] },
    flashbang: { pos: [0.21, -0.17, -0.32], rot: [0.05, -0.1, 0] },
    molotov: { pos: [0.165, -0.140, -0.34], rot: [0.06, -0.14, -0.04] },
    m249_pve: { pos: [0.23, -0.22, -0.45], rot: [0.02, -0.04, 0] },
    aa12_pve: { pos: [0.22, -0.21, -0.44], rot: [0.02, -0.04, 0] },
    mgl_pve: { pos: [0.22, -0.22, -0.42], rot: [0.02, -0.04, 0] },
    arc_rifle_pve: { pos: [0.21, -0.20, -0.43], rot: [0.02, -0.04, 0] },
    medgun_pve: { pos: [0.20, -0.19, -0.38], rot: [0.02, -0.03, 0] },
    c4: { pos: [0.16, -0.17, -0.34], rot: [0.12, -0.18, 0.04] }
  };

  const ADS_POSE = {
    ak47: { pos: [0, -0.141, -0.39], rot: [0, 0, 0] },
    m4a1: { pos: [0, -0.137, -0.39], rot: [0, 0, 0] },
    awp: { pos: [0, -0.14, -0.31], rot: [0, 0, 0] },
    mp9: { pos: [0, -0.141, -0.37], rot: [0, 0, 0] },
    nova: { pos: [0, -0.138, -0.38], rot: [0, 0, 0] },
    deagle: { pos: [0, -0.147, -0.39], rot: [0, 0, 0] },
    usp: { pos: [0, -0.134, -0.39], rot: [0, 0, 0] },
    m249_pve: { pos: [0, -0.144, -0.37], rot: [0, 0, 0] },
    aa12_pve: { pos: [0, -0.148, -0.38], rot: [0, 0, 0] },
    mgl_pve: { pos: [0, -0.156, -0.34], rot: [0, 0, 0] },
    arc_rifle_pve: { pos: [0, -0.128, -0.36], rot: [0, 0, 0] },
    medgun_pve: { pos: [0, -0.112, -0.36], rot: [0, 0, 0] }
  };

  // Exact grip, forend & mag coordinates in weapon local space (IK arm solver connects wrists to shoulders seamlessly)
  const HAND_ANCHORS = {
    ak47: { right: [0, 0.014, 0.068], rightRotX: -0.32, left: [0, 0.022, -0.30], leftPose: "cradle", magGrip: [0, -0.055, -0.115], rackGrip: [0.025, 0.095, -0.05] },
    m4a1: { right: [0, 0.014, 0.068], rightRotX: -0.30, left: [0, 0.026, -0.31], leftPose: "cradle", magGrip: [0, -0.052, -0.10], rackGrip: [-0.02, 0.092, -0.06] },
    awp: { right: [0, 0.032, 0.102], rightRotX: -0.22, left: [0, 0.024, -0.29], leftPose: "cradle", magGrip: [0, -0.015, -0.12], rackGrip: [0.045, 0.1, 0.02] },
    mp9: { right: [0, 0.012, 0.045], rightRotX: -0.22, left: [0, 0.002, -0.15], leftPose: "foregrip", magGrip: [0, -0.085, 0.048], rackGrip: [-0.028, 0.095, -0.02] },
    nova: { right: [0, 0.018, 0.088], rightRotX: -0.24, left: [0, 0.016, -0.30], leftPose: "cradle", magGrip: [0, 0.02, -0.06], rackGrip: [0, 0.024, -0.26] },
    deagle: { right: [0, 0.016, 0.025], rightRotX: -0.22, left: [-0.022, -0.022, 0.032], leftPose: "cup", magGrip: [0, -0.03, 0.025], rackGrip: [0, 0.115, -0.04] },
    usp: { right: [0, 0.016, 0.025], rightRotX: -0.22, left: [-0.022, -0.022, 0.032], leftPose: "cup", magGrip: [0, -0.03, 0.025], rackGrip: [0, 0.11, -0.04] },
    knife: { right: [0.006, -0.011, 0.026], rightRotX: 0, rightRotY: 0, rightRotZ: 1.28, rightShoulder: [0.27, -0.205, 0.295], rightPole: [0.46, -0.58, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    butterfly: { right: [-0.016, -0.020, 0.036], rightRotX: -0.14, rightRotZ: 0.24, rightShoulder: [0.27, -0.215, 0.21], rightPole: [0.56, -0.56, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    m9: { right: [-0.014, -0.016, 0.024], rightRotX: -0.18, rightRotZ: 0.14, rightShoulder: [0.28, -0.23, 0.23], rightPole: [0.58, -0.58, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    skeleton: { right: [-0.012, -0.010, 0.040], rightRotX: -0.10, rightRotZ: 0.34, rightShoulder: [0.27, -0.21, 0.22], rightPole: [0.54, -0.55, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    stiletto: { right: [-0.016, -0.012, 0.042], rightRotX: -0.08, rightRotZ: 0.08, rightShoulder: [0.265, -0.21, 0.20], rightPole: [0.52, -0.54, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    hegrenade: { right: [0, -0.004, 0.012], rightRotX: 0.0, left: [-0.42, -0.24, 0.04], leftPose: "ready" },
    smokegrenade: { right: [0, -0.004, 0.012], rightRotX: 0.0, left: [-0.42, -0.24, 0.04], leftPose: "ready" },
    flashbang: { right: [0, -0.004, 0.012], rightRotX: 0.0, left: [-0.42, -0.24, 0.04], leftPose: "ready" },
    molotov: { right: [0.006, -0.026, 0.012], rightRotX: 0.0, left: [-0.42, -0.24, 0.04], leftPose: "ready" },
    m249_pve: { right: [0, 0.014, 0.068], rightRotX: -0.30, left: [0, 0.022, -0.31], leftPose: "cradle", magGrip: [0, -0.030, -0.10], rackGrip: [0.036, 0.092, -0.04] },
    aa12_pve: { right: [0, 0.014, 0.064], rightRotX: -0.28, left: [0, 0.014, -0.25], leftPose: "foregrip", magGrip: [0, -0.030, -0.11], rackGrip: [0.032, 0.095, -0.02] },
    mgl_pve: { right: [0, 0.012, 0.062], rightRotX: -0.28, left: [0, 0.004, -0.26], leftPose: "foregrip", magGrip: [0, 0.040, -0.09], rackGrip: [0, 0.088, -0.09] },
    arc_rifle_pve: { right: [0, 0.014, 0.065], rightRotX: -0.30, left: [0, 0.018, -0.29], leftPose: "cradle", magGrip: [0, -0.058, -0.085], rackGrip: [-0.028, 0.092, -0.04] },
    medgun_pve: { right: [0, 0.015, 0.034], rightRotX: -0.22, left: [-0.022, -0.022, 0.036], leftPose: "cup", magGrip: [0, 0.112, -0.025], rackGrip: [0, 0.084, -0.12] },
    c4: { right: [0.055, -0.015, 0.02], rightRotX: -0.22, left: [-0.055, -0.005, -0.015], leftPose: "cup" }
  };

  function makeCanvasTexture(drawFn, repeatX = 1, repeatY = 1, size = 32) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    drawFn(g, size);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.encoding = THREE.sRGBEncoding || tex.encoding;
    return tex;
  }

  const sharedSurfaceTexCache = { ready: false };

  function makeSkinTexture(drawFn, repeatX = 1, repeatY = 1, size = 512, isLinear = false) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true;
    drawFn(g, size);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    if (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === "function") {
      const targetAniso = getQualityProfile().anisotropy || 1;
      tex.anisotropy = Math.min(targetAniso, renderer.capabilities.getMaxAnisotropy() || 1);
    }
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (!isLinear && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    return tex;
  }

  function loadDecodedSkinImage(skinId, onReady) {
    const assetPath = SKIN_TEXTURE_ASSETS[skinId];
    if (!assetPath || typeof Image === "undefined" || typeof onReady !== "function") return;
    let entry = decodedSkinImageCache.get(skinId);
    if (entry && entry.loaded) {
      onReady(entry.img);
      return;
    }
    if (!entry) {
      const img = new Image();
      img.decoding = "async";
      entry = { loaded: false, img, listeners: [onReady] };
      decodedSkinImageCache.set(skinId, entry);
      img.onload = () => {
        entry.loaded = true;
        if (typeof state === "object" && state) state.buyBgFrozen = false;
        const cbs = entry.listeners.splice(0, entry.listeners.length);
        for (let i = 0; i < cbs.length; i++) {
          try { cbs[i](img); } catch (_) {}
        }
      };
      img.onerror = () => {
        entry.listeners.length = 0;
      };
      img.src = `${assetPath}?v=${SKIN_ASSET_VERSION}`;
    } else {
      entry.listeners.push(onReady);
    }
  }

  function makeExternalAwareSkinTexture(skinId, drawFallbackFn, finishOverlayFn) {
    const texOpt = SKIN_TEXTURE_OPTIONS[skinId] || {};
    const repX = texOpt.repeatX || 1;
    const repY = texOpt.repeatY || 1;
    const tex = makeSkinTexture((g, s) => {
      drawFallbackFn(g, s);
      if (finishOverlayFn) finishOverlayFn(g, s, false);
    }, repX, repY, 512, false);
    if (texOpt.offsetX || texOpt.offsetY) {
      tex.offset.set(texOpt.offsetX || 0, texOpt.offsetY || 0);
    }
    if (THREE.ClampToEdgeWrapping !== undefined) {
      if (texOpt.clampU) tex.wrapS = THREE.ClampToEdgeWrapping;
      if (texOpt.clampV) tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    if (SKIN_TEXTURE_ASSETS[skinId]) {
      const canvas = tex.image;
      const g = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
      if (g) {
        loadDecodedSkinImage(skinId, (img) => {
          g.clearRect(0, 0, canvas.width, canvas.height);
          g.drawImage(img, 0, 0, canvas.width, canvas.height);
          if (finishOverlayFn) finishOverlayFn(g, canvas.width, true);
          tex.needsUpdate = true;
        });
      }
    }
    return tex;
  }

  function drawBrushedMetalGrain(g, s, alpha = 0.06) {
    g.save();
    for (let y = 0; y < s; y += 2) {
      const seed = (y * 2654435761) >>> 0;
      const lum = (seed & 1) ? 255 : 0;
      const a = alpha * (0.35 + ((seed >>> 4) % 100) / 130);
      g.fillStyle = `rgba(${lum},${lum},${lum},${a})`;
      g.fillRect(0, y, s, 1);
    }
    for (let i = 0; i < Math.round(s * 0.7); i++) {
      const seed = (i * 1597334677) >>> 0;
      const px = seed % s;
      const py = (seed >>> 9) % s;
      const len = 18 + ((seed >>> 18) % 64);
      g.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha * 0.65})` : `rgba(0,0,0,${alpha * 0.55})`;
      g.fillRect(px, py, len, 1);
    }
    g.restore();
  }

  function drawAnodizedSpeckle(g, s, alpha = 0.045) {
    g.save();
    const count = Math.round(s * 3.5);
    for (let i = 0; i < count; i++) {
      const seed = (i * 2246822519) >>> 0;
      const px = seed % s;
      const py = (seed >>> 10) % s;
      const lum = (seed & 2) ? 255 : 10;
      g.fillStyle = `rgba(${lum},${lum},${lum},${alpha})`;
      g.fillRect(px, py, 1.5, 1.5);
    }
    g.restore();
  }

  function getSharedSurfaceTextures() {
    if (sharedSurfaceTexCache.ready) return sharedSurfaceTexCache;

    sharedSurfaceTexCache.metalBumpTex = makeSkinTexture((g, s) => {
      g.fillStyle = "#808080";
      g.fillRect(0, 0, s, s);
      drawBrushedMetalGrain(g, s, 0.16);
      drawAnodizedSpeckle(g, s, 0.06);
    }, 2, 2, 256, true);

    sharedSurfaceTexCache.polymerBumpTex = makeSkinTexture((g, s) => {
      g.fillStyle = "#7a7a7a";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 4200; i++) {
        const seed = (i * 2654435761) >>> 0;
        const px = seed % s;
        const py = (seed >>> 9) % s;
        const r = 1.0 + ((seed >>> 18) % 3) * 0.45;
        g.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.26)";
        g.fillRect(px, py, r, r);
      }
    }, 3, 3, 256, true);

    sharedSurfaceTexCache.polymerColorTex = makeSkinTexture((g, s) => {
      g.fillStyle = "#e4e7ec";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 3600; i++) {
        const seed = (i * 2654435761) >>> 0;
        const px = seed % s;
        const py = (seed >>> 9) % s;
        g.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.12)";
        g.fillRect(px, py, 2, 2);
      }
    }, 3, 3, 256, false);

    sharedSurfaceTexCache.accentMetalTex = makeSkinTexture((g, s) => {
      g.fillStyle = "#f1f5f9";
      g.fillRect(0, 0, s, s);
      drawBrushedMetalGrain(g, s, 0.085);
      drawAnodizedSpeckle(g, s, 0.035);
    }, 2, 1, 256, false);

    sharedSurfaceTexCache.woodBumpTex = makeSkinTexture((g, s) => {
      g.fillStyle = "#808080";
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 3) {
        g.fillStyle = (y % 6 === 0) ? "rgba(35,35,35,0.35)" : "rgba(215,215,215,0.22)";
        g.fillRect(0, y, s, 1.5);
      }
      g.strokeStyle = "rgba(30,30,30,0.4)";
      g.lineWidth = 1.4;
      for (let i = 0; i < 16; i++) {
        const y0 = i * 16;
        g.beginPath();
        g.moveTo(0, y0);
        g.bezierCurveTo(s * 0.35, y0 - 8, s * 0.7, y0 + 8, s, y0);
        g.stroke();
      }
    }, 2, 1, 256, true);

    sharedSurfaceTexCache.carbonBumpTex = makeSkinTexture((g, s) => {
      g.fillStyle = "#707070";
      g.fillRect(0, 0, s, s);
      const cell = 6;
      for (let y = 0; y < s; y += cell * 2) {
        for (let x = 0; x < s; x += cell * 2) {
          g.fillStyle = "#c8c8c8";
          g.fillRect(x, y, cell, cell);
          g.fillRect(x + cell, y + cell, cell, cell);
          g.fillStyle = "#484848";
          g.fillRect(x + cell, y, cell, cell);
          g.fillRect(x, y + cell, cell, cell);
        }
      }
    }, 4, 4, 256, true);

    sharedSurfaceTexCache.ready = true;
    return sharedSurfaceTexCache;
  }

  function applyWearOverlay(g, s, wearId) {
    if (!wearId || wearId === "FN") return;
    const scratchCount = wearId === "BS" ? 320 : (wearId === "WW" ? 190 : (wearId === "FT" ? 90 : 32));
    g.save();
    for (let i = 0; i < scratchCount; i++) {
      const seed = (i * 2654435761) >>> 0;
      const px = seed % s;
      const py = (seed >>> 8) % s;
      const len = (6 + ((seed >>> 16) % (wearId === "BS" ? 38 : 24))) * (s / 256);
      const ang = (((seed >>> 20) % 100) / 100 - 0.5) * 0.65;
      const ex = px + Math.cos(ang) * len;
      const ey = py + Math.sin(ang) * len;
      // Dark scratch trench + subtle exposed metallic highlight edge
      g.strokeStyle = i % 3 === 0 ? "rgba(15, 23, 42, 0.36)" : "rgba(51, 65, 85, 0.28)";
      g.lineWidth = (wearId === "BS" && i % 4 === 0 ? 2.0 : 1.1) * (s / 256);
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(ex, ey);
      g.stroke();

      g.strokeStyle = "rgba(226, 232, 240, 0.26)";
      g.lineWidth = 0.8 * (s / 256);
      g.beginPath();
      g.moveTo(px, py + 1.2);
      g.lineTo(ex, ey + 1.2);
      g.stroke();
    }
    if (wearId === "BS" || wearId === "WW") {
      g.fillStyle = wearId === "BS" ? "rgba(15, 23, 42, 0.22)" : "rgba(15, 23, 42, 0.10)";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "rgba(203, 213, 225, 0.24)";
      const step = Math.round(12 * (s / 256));
      for (let x = 0; x < s; x += step) {
        const chipH = (((x * 13) % (wearId === "BS" ? 16 : 8)) + 3) * (s / 256);
        g.fillRect(x, 0, Math.round(6 * (s / 256)), chipH);
        g.fillRect(x + 3, s - chipH, Math.round(5 * (s / 256)), chipH);
      }
    }
    g.restore();
  }

  function makeKnifeEdgeMaterial(accentColorHex, wearShininessMult, surf, mixRatio = 0.42) {
    const baseCol = new THREE.Color(0x94a3b8);
    if (accentColorHex !== undefined && accentColorHex !== null) {
      baseCol.lerp(new THREE.Color(accentColorHex), mixRatio);
    }
    if (wearShininessMult < 0.5) {
      baseCol.multiplyScalar(0.76 + wearShininessMult * 0.48);
    }
    return new THREE.MeshPhongMaterial({
      color: baseCol,
      map: surf.accentMetalTex,
      bumpMap: surf.metalBumpTex,
      bumpScale: 0.0007,
      shininess: Math.max(18, Math.round(78 * wearShininessMult)),
      specular: wearShininessMult < 0.4 ? 0x64748b : 0xcbd5e1
    });
  }

  function getSkinMaterials(skinId = "default", wearId = "FN") {
    const safeWear = wearId || "FN";
    const cacheKey = `${skinId}:${safeWear}`;
    if (skinMaterialCache.has(cacheKey)) return skinMaterialCache.get(cacheKey);

    const wearShininessMult = safeWear === "BS" ? 0.28 : (safeWear === "WW" ? 0.45 : (safeWear === "FT" ? 0.65 : (safeWear === "MW" ? 0.85 : 1.0)));
    const surf = getSharedSurfaceTextures();
    let set = null;

    if (skinId === "default") {
      set = null;
    } else if (skinId === "asiimov") {
      const tex = makeExternalAwareSkinTexture("asiimov", (g, s) => {
        const bgGrad = g.createLinearGradient(0, 0, 0, s);
        bgGrad.addColorStop(0, "#ffffff");
        bgGrad.addColorStop(0.65, "#f1f5f9");
        bgGrad.addColorStop(1, "#cbd5e1");
        g.fillStyle = bgGrad;
        g.fillRect(0, 0, s, s);

        // Subtle technical blueprint micro-grid
        g.strokeStyle = "rgba(148, 163, 184, 0.18)";
        g.lineWidth = 1;
        for (let k = 0; k < s; k += 32) {
          g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.stroke();
          g.beginPath(); g.moveTo(0, k); g.lineTo(s, k); g.stroke();
        }

        // Bold orange angular CS Asiimov geometric bands with crisp bevel edge
        g.fillStyle = "#f97316";
        g.beginPath();
        g.moveTo(0, s * 0.16);
        g.lineTo(s * 0.44, 0);
        g.lineTo(s * 0.60, 0);
        g.lineTo(s * 0.18, s * 0.46);
        g.lineTo(0, s * 0.46);
        g.closePath();
        g.fill();

        g.beginPath();
        g.moveTo(s * 0.56, s);
        g.lineTo(s, s * 0.36);
        g.lineTo(s, s * 0.60);
        g.lineTo(s * 0.76, s);
        g.closePath();
        g.fill();

        // Crisp charcoal structural inlays + bright chamfer highlights
        g.fillStyle = "#18181b";
        g.fillRect(0, s * 0.82, s, s * 0.18);
        g.beginPath();
        g.moveTo(s * 0.28, s * 0.55);
        g.lineTo(s * 0.66, s * 0.12);
        g.lineTo(s * 0.72, s * 0.12);
        g.lineTo(s * 0.34, s * 0.55);
        g.closePath();
        g.fill();

        g.strokeStyle = "#ea580c";
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(0, s * 0.62);
        g.lineTo(s * 0.52, s * 0.62);
        g.lineTo(s * 0.68, s * 0.42);
        g.lineTo(s, s * 0.42);
        g.stroke();

        // Fine sci-fi panel seam & telemetry notches
        g.strokeStyle = "rgba(15, 23, 42, 0.35)";
        g.lineWidth = 2;
        g.strokeRect(s * 0.04, s * 0.50, s * 0.44, s * 0.24);
        g.fillStyle = "#334155";
        for (let i = 0; i < 8; i++) g.fillRect(s * 0.10 + i * 22, s * 0.69, 13, 5);
        g.fillStyle = "#f97316";
        g.fillRect(s * 0.76, s * 0.18, 22, 6);
        g.fillRect(s * 0.82, s * 0.18, 8, 6);
      }, (g, s, isExternal) => {
        drawBrushedMetalGrain(g, s, isExternal ? 0.012 : 0.035);
        if (!isExternal) drawAnodizedSpeckle(g, s, 0.02);
        applyWearOverlay(g, s, safeWear);
      });
      set = {
        primary: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: Math.round(32 * wearShininessMult), specular: 0x555555 }),
        secondary: new THREE.MeshPhongMaterial({ color: 0x1e293b, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.0022, shininess: 18 }),
        accent: new THREE.MeshPhongMaterial({ color: 0xf97316, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: 42 }),
        blade: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.001, shininess: Math.round(52 * wearShininessMult), specular: 0x777777 }),
        edge: makeKnifeEdgeMaterial(0xf97316, wearShininessMult, surf, 0.24)
      };
    } else if (skinId === "fade") {
      const tex = makeExternalAwareSkinTexture("fade", (g, s) => {
        const grad = g.createLinearGradient(0, 0, s, s * 0.35);
        grad.addColorStop(0.0, "#3b0764");
        grad.addColorStop(0.18, "#6d28d9");
        grad.addColorStop(0.42, "#db2777");
        grad.addColorStop(0.65, "#f43f5e");
        grad.addColorStop(0.84, "#f97316");
        grad.addColorStop(1.0, "#fde047");
        g.fillStyle = grad;
        g.fillRect(0, 0, s, s);
        const sheen = g.createLinearGradient(0, s * 0.2, s, s * 0.8);
        sheen.addColorStop(0, "rgba(255,255,255,0.02)");
        sheen.addColorStop(0.5, "rgba(255,255,255,0.16)");
        sheen.addColorStop(1, "rgba(255,255,255,0.02)");
        g.fillStyle = sheen;
        g.fillRect(0, 0, s, s);
      }, (g, s, isExternal) => {
        drawBrushedMetalGrain(g, s, isExternal ? 0.015 : 0.075);
        if (!isExternal) drawAnodizedSpeckle(g, s, 0.04);
        applyWearOverlay(g, s, safeWear);
      });
      set = {
        primary: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: Math.round(78 * wearShininessMult), specular: 0xffffff }),
        secondary: new THREE.MeshPhongMaterial({ color: 0x181c24, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.002, shininess: 22 }),
        accent: new THREE.MeshPhongMaterial({ color: 0xf472b6, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.001, shininess: 72, specular: 0xffffff }),
        blade: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.001, shininess: Math.round(98 * wearShininessMult), specular: 0xffffff }),
        edge: makeKnifeEdgeMaterial(0xfde047, wearShininessMult, surf, 0.20)
      };
    } else if (skinId === "dragon") {
      const tex = makeExternalAwareSkinTexture("dragon", (g, s) => {
        const bg = g.createLinearGradient(0, 0, s, s);
        bg.addColorStop(0, "#3b0707");
        bg.addColorStop(0.5, "#7f1d1d");
        bg.addColorStop(1, "#1c1917");
        g.fillStyle = bg;
        g.fillRect(0, 0, s, s);

        // Embossed golden dragon scale lattice with inner shadow & rim highlight
        const rScale = 22;
        for (let row = -1; row < 18; row++) {
          for (let col = -1; col < 14; col++) {
            const cx = col * 42 + (row % 2 ? 21 : 0);
            const cy = row * 30;
            g.fillStyle = "rgba(24, 10, 10, 0.32)";
            g.beginPath();
            g.arc(cx, cy + 2, rScale, 0.1 * Math.PI, 0.9 * Math.PI);
            g.fill();
            g.strokeStyle = "rgba(251, 191, 36, 0.34)";
            g.lineWidth = 2.2;
            g.beginPath();
            g.arc(cx, cy, rScale, 0.12 * Math.PI, 0.88 * Math.PI);
            g.stroke();
          }
        }

        // Sweeping gold-leaf dragon flame ribbons with bright inner core
        for (let i = 0; i < 4; i++) {
          const yBase = s * (0.15 + i * 0.21);
          const fGrad = g.createLinearGradient(0, yBase - 32, s, yBase + 32);
          fGrad.addColorStop(0, "rgba(254, 240, 138, 0.92)");
          fGrad.addColorStop(0.45, "rgba(245, 158, 11, 0.82)");
          fGrad.addColorStop(1, "rgba(180, 83, 9, 0.25)");
          g.strokeStyle = fGrad;
          g.lineWidth = 18 - i * 2.5;
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(0, yBase);
          g.bezierCurveTo(s * 0.28, yBase - 54, s * 0.66, yBase + 54, s, yBase - 14);
          g.stroke();

          g.strokeStyle = "rgba(255, 251, 235, 0.45)";
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(0, yBase - 2);
          g.bezierCurveTo(s * 0.28, yBase - 56, s * 0.66, yBase + 52, s, yBase - 16);
          g.stroke();
        }
      }, (g, s, isExternal) => {
        drawBrushedMetalGrain(g, s, isExternal ? 0.014 : 0.045);
        applyWearOverlay(g, s, safeWear);
      });
      set = {
        primary: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.0014, shininess: Math.round(58 * wearShininessMult), specular: 0xfde68a }),
        secondary: new THREE.MeshPhongMaterial({ color: 0x292524, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.002, shininess: 22 }),
        accent: new THREE.MeshPhongMaterial({ color: 0xfbbf24, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: 76, specular: 0xffffff }),
        blade: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: Math.round(84 * wearShininessMult), specular: 0xfef08a }),
        edge: makeKnifeEdgeMaterial(0xfbbf24, wearShininessMult, surf, 0.28)
      };
    } else if (skinId === "emerald") {
      const tex = makeExternalAwareSkinTexture("emerald", (g, s) => {
        const bg = g.createLinearGradient(0, 0, s, s);
        bg.addColorStop(0, "#022c22");
        bg.addColorStop(0.42, "#047857");
        bg.addColorStop(0.74, "#10b981");
        bg.addColorStop(1, "#064e3b");
        g.fillStyle = bg;
        g.fillRect(0, 0, s, s);

        for (let i = 0; i < 14; i++) {
          const cx = ((i * 113) % s);
          const cy = ((i * 167) % s);
          const rad = g.createRadialGradient(cx, cy, 8, cx, cy, 145);
          rad.addColorStop(0, i % 2 === 0 ? "rgba(167, 243, 208, 0.36)" : "rgba(6, 78, 59, 0.48)");
          rad.addColorStop(1, "rgba(16, 185, 129, 0)");
          g.fillStyle = rad;
          g.fillRect(0, 0, s, s);
        }
      }, (g, s, isExternal) => {
        drawBrushedMetalGrain(g, s, isExternal ? 0.015 : 0.065);
        if (!isExternal) drawAnodizedSpeckle(g, s, 0.04);
        applyWearOverlay(g, s, safeWear);
      });
      set = {
        primary: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: Math.round(82 * wearShininessMult), specular: 0xa7f3d0 }),
        secondary: new THREE.MeshPhongMaterial({ color: 0x0f172a, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.002, shininess: 24 }),
        accent: new THREE.MeshPhongMaterial({ color: 0x34d399, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.001, shininess: 76, specular: 0xffffff }),
        blade: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.001, shininess: Math.round(100 * wearShininessMult), specular: 0xffffff }),
        edge: makeKnifeEdgeMaterial(0x6ee7b7, wearShininessMult, surf, 0.26)
      };
    } else {
      const specs = {
        sand_dune: { bg: "#d6bc8b", p1: "#b99a64", p2: "#7c653e", sec: 0x44403c, acc: 0xd6bc8b, shiny: 16, spec: 0x333333, pattern: "camo", bump: "polymer" },
        urban_ddpat: { bg: "#64748b", p1: "#334155", p2: "#cbd5e1", sec: 0x1e293b, acc: 0x94a3b8, shiny: 20, spec: 0x444444, pattern: "ddpat", bump: "polymer" },
        safari_mesh: { bg: "#787a4e", p1: "#4d5135", p2: "#a8a97c", sec: 0x292524, acc: 0xa3a375, shiny: 16, spec: 0x333333, pattern: "mesh", bump: "polymer" },
        cobalt: { bg: "#172554", p1: "#2563eb", p2: "#38bdf8", sec: 0x0f172a, acc: 0x60a5fa, shiny: 64, spec: 0x93c5fd, pattern: "diag", bump: "metal" },
        redline: { bg: "#141417", p1: "#232329", p2: "#ef4444", sec: 0x09090b, acc: 0xef4444, shiny: 48, spec: 0x666666, pattern: "carbon_stripe", bump: "carbon" },
        cortex: { bg: "#18181b", p1: "#f472b6", p2: "#38bdf8", sec: 0x27272a, acc: 0xf472b6, shiny: 48, spec: 0xfbcfe8, pattern: "waves", bump: "metal" },
        blue_steel: { bg: "#273447", p1: "#475569", p2: "#93c5fd", sec: 0x1e293b, acc: 0x60a5fa, shiny: 78, spec: 0xbfdbfe, pattern: "patina", bump: "metal" },
        neon_rider: { bg: "#3b0764", p1: "#ec4899", p2: "#06b6d4", sec: 0x09090b, acc: 0x22d3ee, shiny: 66, spec: 0xf0abfc, pattern: "diag", bump: "metal" },
        printstream: { bg: "#f8fafc", p1: "#0f172a", p2: "#cbd5e1", sec: 0x0f172a, acc: 0xe2e8f0, shiny: 44, spec: 0xcbd5e1, pattern: "printstream", bump: "metal" },
        hyper_beast: { bg: "#0f172a", p1: "#f43f5e", p2: "#f59e0b", p3: "#06b6d4", sec: 0x0f172a, acc: 0x0891b2, shiny: 58, spec: 0xfef08a, pattern: "waves", bump: "metal" },
        neo_noir: { bg: "#09090b", p1: "#db2777", p2: "#38bdf8", sec: 0x18181b, acc: 0xdb2777, shiny: 58, spec: 0xf9a8d4, pattern: "diag", bump: "metal" },
        case_hardened: { bg: "#94a3b8", p1: "#2563eb", p2: "#eab308", p3: "#7c3aed", sec: 0x334155, acc: 0x2563eb, shiny: 84, spec: 0xffffff, pattern: "case_hardened", bump: "metal" },
        tiger_tooth: { bg: "#f59e0b", p1: "#fef08a", p2: "#78350f", sec: 0x1c1917, acc: 0xfbbf24, shiny: 88, spec: 0xfef08a, pattern: "tiger", bump: "metal" },
        marble_fade: { bg: "#dc2626", p1: "#eab308", p2: "#2563eb", sec: 0x1e293b, acc: 0xfacc15, shiny: 92, spec: 0xffffff, pattern: "marble", bump: "metal" },
        crimson_web: { bg: "#7f1d1d", p1: "#dc2626", p2: "#111827", sec: 0x111827, acc: 0xef4444, shiny: 70, spec: 0xfca5a5, pattern: "web", bump: "metal" },
        // --- Expanded Collection (+30 Skins) ---
        glacier_ddpat: { bg: "#cbd5e1", p1: "#7dd3fc", p2: "#334155", sec: 0x1e293b, acc: 0x38bdf8, shiny: 24, spec: 0x93c5fd, pattern: "ddpat", bump: "polymer" },
        desert_viper: { bg: "#ca8a04", p1: "#92400e", p2: "#fde047", sec: 0x422006, acc: 0xd97706, shiny: 22, spec: 0x78350f, pattern: "camo", bump: "polymer" },
        graphite_slate: { bg: "#1e293b", p1: "#334155", p2: "#64748b", sec: 0x0f172a, acc: 0x94a3b8, shiny: 62, spec: 0xcbd5e1, pattern: "hex_matrix", bump: "metal" },
        copper_oxide: { bg: "#78350f", p1: "#b45309", p2: "#2dd4bf", p3: "#451a03", sec: 0x292524, acc: 0x5eead4, shiny: 48, spec: 0xfdba74, pattern: "patina", bump: "metal" },
        night_ops: { bg: "#0f172a", p1: "#1e3a8a", p2: "#020617", sec: 0x020617, acc: 0x3b82f6, shiny: 20, spec: 0x334155, pattern: "camo", bump: "polymer" },
        citrus_strike: { bg: "#18181b", p1: "#a3e635", p2: "#3f6212", sec: 0x09090b, acc: 0xbef264, shiny: 54, spec: 0xd9f99d, pattern: "diag", bump: "metal" },
        carbon_gold: { bg: "#141417", p1: "#232329", p2: "#f59e0b", sec: 0x09090b, acc: 0xfbbf24, shiny: 58, spec: 0xfde68a, pattern: "carbon_stripe", bump: "carbon" },
        aurora_pulse: { bg: "#0f172a", p1: "#2dd4bf", p2: "#a855f7", p3: "#38bdf8", sec: 0x1e1b4b, acc: 0x5eead4, shiny: 68, spec: 0xc084fc, pattern: "waves", bump: "metal" },
        mecha_industries: { bg: "#f8fafc", p1: "#0f172a", p2: "#ef4444", sec: 0x0f172a, acc: 0xdc2626, shiny: 42, spec: 0xcbd5e1, pattern: "mecha_panel", bump: "metal" },
        crimson_bloom: { bg: "#18181b", p1: "#e11d48", p2: "#fb923c", sec: 0x27272a, acc: 0xe11d48, shiny: 60, spec: 0xfda4af, pattern: "diag", bump: "metal" },
        kumicho_dragon: { bg: "#e2e8f0", p1: "#6d28d9", p2: "#94a3b8", sec: 0x312e81, acc: 0x8b5cf6, shiny: 50, spec: 0xdbe2ea, pattern: "hex_matrix", bump: "metal" },
        cobalt_disruption: { bg: "#1e3a8a", p1: "#3b82f6", p2: "#93c5fd", sec: 0x0f172a, acc: 0x60a5fa, shiny: 78, spec: 0xbfdbfe, pattern: "hex_matrix", bump: "metal" },
        toxic_biohazard: { bg: "#09090b", p1: "#22c55e", p2: "#bef264", p3: "#15803d", sec: 0x14532d, acc: 0x4ade80, shiny: 54, spec: 0xbef264, pattern: "graffiti_splash", bump: "metal" },
        vulcan: { bg: "#f8fafc", p1: "#0f172a", p2: "#38bdf8", p3: "#64748b", sec: 0x0f172a, acc: 0x0284c7, shiny: 68, spec: 0xe0f2fe, pattern: "vulcan_sport", bump: "metal" },
        fuel_injector: { bg: "#facc15", p1: "#334155", p2: "#f59e0b", sec: 0x1e293b, acc: 0xeab308, shiny: 66, spec: 0xfef08a, pattern: "mecha_panel", bump: "metal" },
        neon_revolution: { bg: "#18181b", p1: "#ec4899", p2: "#22d3ee", p3: "#84cc16", sec: 0x09090b, acc: 0xdb2777, shiny: 62, spec: 0xf9a8d4, pattern: "graffiti_splash", bump: "metal" },
        kill_confirmed: { bg: "#7f1d1d", p1: "#ef4444", p2: "#cbd5e1", p3: "#18181b", sec: 0x18181b, acc: 0xb91c1c, shiny: 64, spec: 0xfee2e2, pattern: "waves", bump: "metal" },
        the_traitor: { bg: "#7f1d1d", p1: "#f59e0b", p2: "#1e1b4b", sec: 0x3b0d14, acc: 0xd4af37, shiny: 74, spec: 0xfde68a, pattern: "imperial_filigree", bump: "metal" },
        decimator: { bg: "#09090b", p1: "#06b6d4", p2: "#e879f9", sec: 0x18181b, acc: 0x0891b2, shiny: 72, spec: 0xf5d0fe, pattern: "hex_matrix", bump: "metal" },
        howl: { bg: "#18181b", p1: "#dc2626", p2: "#f97316", p3: "#fde047", sec: 0x09090b, acc: 0xb91c1c, shiny: 72, spec: 0xfdba74, pattern: "howl_flame", bump: "metal" },
        medusa: { bg: "#0c4a6e", p1: "#0284c7", p2: "#5eead4", p3: "#164e63", sec: 0x082f49, acc: 0x2dd4bf, shiny: 76, spec: 0x99f6e4, pattern: "medusa_coil", bump: "metal" },
        bloodsport: { bg: "#dc2626", p1: "#f8fafc", p2: "#18181b", p3: "#facc15", sec: 0x09090b, acc: 0xdc2626, shiny: 70, spec: 0xffffff, pattern: "vulcan_sport", bump: "metal" },
        emperor: { bg: "#1e3a8a", p1: "#facc15", p2: "#3b82f6", sec: 0x172554, acc: 0xd4af37, shiny: 82, spec: 0xfef08a, pattern: "imperial_filigree", bump: "metal" },
        wild_lotus: { bg: "#064e3b", p1: "#f43f5e", p2: "#fb923c", sec: 0x022c22, acc: 0xd94664, shiny: 72, spec: 0xfecdd3, pattern: "imperial_filigree", bump: "metal" },
        oni_taiji: { bg: "#4c1d95", p1: "#dc2626", p2: "#facc15", sec: 0x1e1b4b, acc: 0xb91c1c, shiny: 78, spec: 0xfde047, pattern: "imperial_filigree", bump: "metal" },
        doppler_ruby: { bg: "#450a0a", p1: "#dc2626", p2: "#fda4af", p3: "#7f1d1d", sec: 0x18181b, acc: 0xef4444, shiny: 98, spec: 0xffffff, pattern: "doppler_gem", bump: "metal" },
        doppler_sapphire: { bg: "#172554", p1: "#2563eb", p2: "#38bdf8", p3: "#1e3a8a", sec: 0x0f172a, acc: 0x60a5fa, shiny: 98, spec: 0xffffff, pattern: "doppler_gem", bump: "metal" },
        doppler_black_pearl: { bg: "#09090b", p1: "#581c87", p2: "#0f766e", p3: "#312e81", sec: 0x09090b, acc: 0xa855f7, shiny: 96, spec: 0xe9d5ff, pattern: "doppler_gem", bump: "metal" },
        lore: { bg: "#b45309", p1: "#facc15", p2: "#fef08a", sec: 0x163d2b, acc: 0xd4af37, shiny: 88, spec: 0xfef3c7, pattern: "celtic_lore", bump: "metal" },
        gamma_doppler: { bg: "#022c22", p1: "#10b981", p2: "#22d3ee", p3: "#064e3b", sec: 0x0f172a, acc: 0x34d399, shiny: 98, spec: 0xa7f3d0, pattern: "doppler_gem", bump: "metal" },
        // --- AI-Generated Skin Fallbacks ---
        rust_coat: { bg: "#6c3015", p1: "#9a3412", p2: "#b45309", p3: "#44403c", sec: 0x292524, acc: 0xc2410c, shiny: 26, spec: 0x78716c, pattern: "patina", bump: "metal" },
        sandstorm_mosaic: { bg: "#c8a978", p1: "#9a5d3d", p2: "#334155", sec: 0x334155, acc: 0xd6b681, shiny: 20, spec: 0x64748b, pattern: "ddpat", bump: "polymer" },
        pharaoh_gilded: { bg: "#172554", p1: "#eab308", p2: "#14b8a6", sec: 0x1e3a8a, acc: 0xfacc15, shiny: 80, spec: 0xfef08a, pattern: "imperial_filigree", bump: "metal" },
        cyber_circuit: { bg: "#09090b", p1: "#06b6d4", p2: "#ec4899", sec: 0x0f172a, acc: 0x22d3ee, shiny: 70, spec: 0x67e8f9, pattern: "hex_matrix", bump: "metal" },
        obsidian_magma: { bg: "#111827", p1: "#dc2626", p2: "#fb923c", p3: "#7f1d1d", sec: 0x09090b, acc: 0xf97316, shiny: 66, spec: 0xfdba74, pattern: "howl_flame", bump: "metal" },
        jade_emperor: { bg: "#064e3b", p1: "#34d399", p2: "#eab308", sec: 0x022c22, acc: 0xd4af37, shiny: 78, spec: 0xfef08a, pattern: "imperial_filigree", bump: "metal" },
        whiteout_arctic: { bg: "#f8fafc", p1: "#bae6fd", p2: "#0284c7", sec: 0xcbd5e1, acc: 0x38bdf8, shiny: 58, spec: 0xe0f2fe, pattern: "waves", bump: "metal" },
        astral_nebula: { bg: "#1e1b4b", p1: "#7c3aed", p2: "#f472b6", p3: "#38bdf8", sec: 0x0f172a, acc: 0xc084fc, shiny: 74, spec: 0xf5d0fe, pattern: "waves", bump: "metal" },
        damascus_steel: { bg: "#374151", p1: "#9ca3af", p2: "#111827", sec: 0x1f2937, acc: 0xd1d5db, shiny: 88, spec: 0xf9fafb, pattern: "patina", bump: "metal" },
        ultraviolet_prism: { bg: "#3b0764", p1: "#8b5cf6", p2: "#ec4899", p3: "#38bdf8", sec: 0x1e1b4b, acc: 0xe879f9, shiny: 96, spec: 0xffffff, pattern: "doppler_gem", bump: "metal" }
      };
      const sp = specs[skinId];
      if (sp) {
        const tex = makeExternalAwareSkinTexture(skinId, (g, s) => {
          g.fillStyle = sp.bg;
          g.fillRect(0, 0, s, s);
          if (sp.pattern === "carbon_stripe") {
            // Crisp 512px 2x2 diagonal carbon fiber twill + razor crimson pinstripes
            const cell = 8;
            for (let y = 0; y < s; y += cell * 2) {
              for (let x = 0; x < s; x += cell * 2) {
                g.fillStyle = "#22242c";
                g.fillRect(x, y, cell, cell);
                g.fillRect(x + cell, y + cell, cell, cell);
                g.fillStyle = "#111217";
                g.fillRect(x + cell, y, cell, cell);
                g.fillRect(x, y + cell, cell, cell);
                g.fillStyle = "rgba(255,255,255,0.06)";
                g.fillRect(x, y, cell, 2);
                g.fillRect(x + cell, y + cell, cell, 2);
              }
            }
            g.fillStyle = sp.p2;
            g.fillRect(0, s * 0.34, s, 11);
            g.fillRect(0, s * 0.43, s, 5);
            g.fillStyle = "rgba(255,255,255,0.30)";
            g.fillRect(0, s * 0.34, s, 2);
          } else if (sp.pattern === "printstream") {
            const pGrad = g.createLinearGradient(0, 0, s, s);
            pGrad.addColorStop(0, "#ffffff");
            pGrad.addColorStop(0.45, "#f1f5f9");
            pGrad.addColorStop(0.72, "#e0f2fe");
            pGrad.addColorStop(1, "#f5d0fe");
            g.fillStyle = pGrad;
            g.fillRect(0, 0, s, s);
            g.fillStyle = "#0f172a";
            g.fillRect(0, s * 0.74, s, s * 0.26);
            g.beginPath();
            g.moveTo(s * 0.12, 0);
            g.lineTo(s * 0.34, 0);
            g.lineTo(s * 0.16, s * 0.38);
            g.lineTo(0, s * 0.38);
            g.closePath();
            g.fill();
            g.strokeStyle = "#38bdf8";
            g.lineWidth = 4;
            g.beginPath();
            g.moveTo(0, s * 0.74);
            g.lineTo(s, s * 0.74);
            g.stroke();
            // Crisp minimal Printstream geometric icons & micro-ticks
            g.strokeStyle = "#0f172a";
            g.lineWidth = 5;
            [0.50, 0.65].forEach((xr) => {
              const cx = s * xr;
              const cy = s * 0.42;
              g.beginPath();
              g.moveTo(cx - 13, cy - 13); g.lineTo(cx + 13, cy + 13);
              g.moveTo(cx + 13, cy - 13); g.lineTo(cx - 13, cy + 13);
              g.stroke();
            });
            g.fillStyle = "#64748b";
            for (let i = 0; i < 12; i++) g.fillRect(s * 0.08 + i * 18, s * 0.66, 8, 3);
          } else if (sp.pattern === "tiger") {
            const tGrad = g.createLinearGradient(0, 0, s, 0);
            tGrad.addColorStop(0, "#d97706");
            tGrad.addColorStop(0.5, "#fde047");
            tGrad.addColorStop(1, "#f59e0b");
            g.fillStyle = tGrad;
            g.fillRect(0, 0, s, s);
            for (let i = 0; i < 9; i++) {
              const x = i * 62;
              g.fillStyle = "#3f1703";
              g.beginPath();
              g.moveTo(x, 0);
              g.quadraticCurveTo(x + 34, s * 0.34, x + 8, s * 0.64);
              g.quadraticCurveTo(x - 12, s * 0.85, x + 22, s);
              g.lineTo(x + 42, s);
              g.quadraticCurveTo(x + 16, s * 0.82, x + 34, s * 0.60);
              g.quadraticCurveTo(x + 54, s * 0.32, x + 22, 0);
              g.closePath();
              g.fill();
              g.strokeStyle = "rgba(254, 240, 138, 0.35)";
              g.lineWidth = 2;
              g.stroke();
            }
          } else if (sp.pattern === "marble") {
            const mGrad = g.createLinearGradient(0, 0, s, s);
            mGrad.addColorStop(0.0, "#dc2626");
            mGrad.addColorStop(0.32, "#f97316");
            mGrad.addColorStop(0.54, "#facc15");
            mGrad.addColorStop(0.76, "#2563eb");
            mGrad.addColorStop(1.0, "#1e3a8a");
            g.fillStyle = mGrad;
            g.fillRect(0, 0, s, s);
            g.fillStyle = "rgba(255,255,255,0.14)";
            for (let i = 0; i < 6; i++) {
              g.beginPath();
              g.moveTo(0, i * 90);
              g.bezierCurveTo(s * 0.33, i * 90 - 52, s * 0.66, i * 90 + 52, s, i * 90);
              g.lineTo(s, i * 90 + 20);
              g.bezierCurveTo(s * 0.66, i * 90 + 72, s * 0.33, i * 90 - 32, 0, i * 90 + 20);
              g.closePath();
              g.fill();
            }
          } else if (sp.pattern === "web") {
            const rGrad = g.createRadialGradient(s * 0.45, s * 0.45, 16, s * 0.45, s * 0.45, s * 0.85);
            rGrad.addColorStop(0, "#ef4444");
            rGrad.addColorStop(0.55, "#991b1b");
            rGrad.addColorStop(1, "#450a0a");
            g.fillStyle = rGrad;
            g.fillRect(0, 0, s, s);
            const cx = s * 0.45;
            const cy = s * 0.45;
            g.lineCap = "round";
            for (const pass of [{ off: 2, col: "rgba(255,255,255,0.12)", w: 2 }, { off: 0, col: "#09090b", w: 3.4 }]) {
              g.strokeStyle = pass.col;
              g.lineWidth = pass.w;
              for (let a = 0; a < 12; a++) {
                const ang = (a / 12) * Math.PI * 2;
                g.beginPath();
                g.moveTo(cx, cy + pass.off);
                g.lineTo(cx + Math.cos(ang) * s, cy + Math.sin(ang) * s + pass.off);
                g.stroke();
              }
              for (let r = 36; r < s; r += 42) {
                g.beginPath();
                for (let a = 0; a <= 12; a++) {
                  const ang = (a / 12) * Math.PI * 2;
                  const px = cx + Math.cos(ang) * r;
                  const py = cy + Math.sin(ang) * r + pass.off;
                  if (a === 0) g.moveTo(px, py);
                  else {
                    const prevAng = ((a - 0.5) / 12) * Math.PI * 2;
                    const mx = cx + Math.cos(prevAng) * (r * 0.90);
                    const my = cy + Math.sin(prevAng) * (r * 0.90) + pass.off;
                    g.quadraticCurveTo(mx, my, px, py);
                  }
                }
                g.stroke();
              }
            }
          } else if (sp.pattern === "waves") {
            g.lineCap = "round";
            for (let i = -1; i < 7; i++) {
              const col = i % 3 === 0 ? sp.p1 : (i % 3 === 1 ? sp.p2 : (sp.p3 || sp.p1));
              g.strokeStyle = col;
              g.lineWidth = 28;
              g.beginPath();
              g.moveTo(0, i * 86);
              g.bezierCurveTo(s * 0.32, i * 86 - 78, s * 0.68, i * 86 + 78, s, i * 86);
              g.stroke();
              g.strokeStyle = "rgba(255,255,255,0.22)";
              g.lineWidth = 3;
              g.beginPath();
              g.moveTo(0, i * 86 - 8);
              g.bezierCurveTo(s * 0.32, i * 86 - 86, s * 0.68, i * 86 + 70, s, i * 86 - 8);
              g.stroke();
            }
          } else if (sp.pattern === "case_hardened") {
            const pGrad = g.createLinearGradient(0, 0, s, s);
            pGrad.addColorStop(0, "#cbd5e1");
            pGrad.addColorStop(0.5, "#94a3b8");
            pGrad.addColorStop(1, "#64748b");
            g.fillStyle = pGrad;
            g.fillRect(0, 0, s, s);
            const blots = [
              [0.18, 0.25, 130, "rgba(234,179,8,0.78)", "rgba(124,58,237,0.45)"],
              [0.52, 0.48, 150, "rgba(37,99,235,0.85)", "rgba(168,85,247,0.45)"],
              [0.82, 0.24, 120, "rgba(245,158,11,0.75)", "rgba(37,99,235,0.4)"],
              [0.30, 0.78, 135, "rgba(29,78,216,0.82)", "rgba(234,179,8,0.4)"],
              [0.78, 0.78, 140, "rgba(124,58,237,0.72)", "rgba(245,158,11,0.4)"]
            ];
            blots.forEach(([xr, yr, rr, c1, c2]) => {
              const rg = g.createRadialGradient(s * xr, s * yr, 10, s * xr, s * yr, rr);
              rg.addColorStop(0, c1);
              rg.addColorStop(0.6, c2);
              rg.addColorStop(1, "rgba(0,0,0,0)");
              g.fillStyle = rg;
              g.fillRect(0, 0, s, s);
            });
          } else if (sp.pattern === "patina") {
            const pGrad = g.createLinearGradient(0, 0, s, s);
            pGrad.addColorStop(0, sp.bg);
            pGrad.addColorStop(1, sp.p1);
            g.fillStyle = pGrad;
            g.fillRect(0, 0, s, s);
            const blobs = [
              [0.2, 0.3, 136, sp.p1],
              [0.5, 0.55, 168, sp.p2],
              [0.82, 0.28, 124, sp.p3 || sp.p2],
              [0.75, 0.78, 148, sp.p1]
            ];
            blobs.forEach(([xr, yr, rr, col]) => {
              const rg = g.createRadialGradient(s * xr, s * yr, 8, s * xr, s * yr, rr);
              rg.addColorStop(0, col);
              rg.addColorStop(1, "rgba(0,0,0,0)");
              g.fillStyle = rg;
              g.fillRect(0, 0, s, s);
            });
          } else if (sp.pattern === "diag") {
            const dGrad = g.createLinearGradient(0, 0, s, s);
            dGrad.addColorStop(0, sp.bg);
            dGrad.addColorStop(1, "#09090b");
            g.fillStyle = dGrad;
            g.fillRect(0, 0, s, s);
            for (let i = -2; i < 9; i++) {
              g.fillStyle = i % 2 === 0 ? sp.p1 : sp.p2;
              g.beginPath();
              g.moveTo(i * 84, 0);
              g.lineTo(i * 84 + 42, 0);
              g.lineTo(i * 84 - 170, s);
              g.lineTo(i * 84 - 212, s);
              g.closePath();
              g.fill();
              g.strokeStyle = "rgba(255,255,255,0.20)";
              g.lineWidth = 2;
              g.stroke();
            }
          } else if (sp.pattern === "mesh") {
            g.strokeStyle = sp.p1;
            g.lineWidth = 5;
            for (let i = -s; i < s * 2; i += 24) {
              g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke();
              g.beginPath(); g.moveTo(i + s, 0); g.lineTo(i, s); g.stroke();
            }
            g.fillStyle = sp.p2;
            g.globalAlpha = 0.25;
            g.fillRect(0, s * 0.2, s, s * 0.25);
            g.globalAlpha = 1.0;
          } else if (sp.pattern === "ddpat") {
            const tile = 16;
            for (let y = 0; y < s; y += tile) {
              for (let x = 0; x < s; x += tile) {
                const h = ((x / tile) * 7 + (y / tile) * 13) % 7;
                if (h < 2) { g.fillStyle = sp.p1; g.fillRect(x, y, tile, tile); }
                else if (h === 4 || h === 5) { g.fillStyle = sp.p2; g.fillRect(x, y, tile, tile); }
              }
            }
          } else if (sp.pattern === "doppler_gem") {
            const dGrad = g.createLinearGradient(0, 0, s, s);
            dGrad.addColorStop(0, sp.bg);
            dGrad.addColorStop(0.5, sp.p1);
            dGrad.addColorStop(1, sp.p3 || sp.bg);
            g.fillStyle = dGrad;
            g.fillRect(0, 0, s, s);
            for (let i = 0; i < 14; i++) {
              const cx = (i * 107) % s;
              const cy = (i * 151) % s;
              const rg = g.createRadialGradient(cx, cy, 8, cx, cy, 155);
              rg.addColorStop(0, sp.p2);
              rg.addColorStop(0.45, sp.p1);
              rg.addColorStop(1, "rgba(0,0,0,0)");
              g.globalAlpha = i % 2 === 0 ? 0.45 : 0.28;
              g.fillStyle = rg;
              g.fillRect(0, 0, s, s);
            }
            g.globalAlpha = 0.22;
            g.strokeStyle = "#ffffff";
            g.lineWidth = 6;
            for (let i = 0; i < 5; i++) {
              g.beginPath();
              g.moveTo(0, i * 110);
              g.bezierCurveTo(s * 0.35, i * 110 - 65, s * 0.65, i * 110 + 65, s, i * 110);
              g.stroke();
            }
            g.globalAlpha = 1.0;
          } else if (sp.pattern === "celtic_lore") {
            const lGrad = g.createLinearGradient(0, 0, s, 0);
            lGrad.addColorStop(0, sp.bg);
            lGrad.addColorStop(0.5, sp.p1);
            lGrad.addColorStop(1, sp.bg);
            g.fillStyle = lGrad;
            g.fillRect(0, 0, s, s);
            g.strokeStyle = sp.p2;
            g.lineWidth = 4;
            for (let y = 32; y < s; y += 64) {
              for (let x = 32; x < s; x += 64) {
                g.strokeRect(x - 18, y - 18, 36, 36);
                g.beginPath();
                g.arc(x, y, 16, 0, Math.PI * 2);
                g.stroke();
              }
            }
            g.fillStyle = "#14532d";
            g.fillRect(0, 0, s, Math.round(s * 0.04));
          } else if (sp.pattern === "howl_flame") {
            const hGrad = g.createLinearGradient(0, 0, s, s * 0.6);
            hGrad.addColorStop(0, "#18181b");
            hGrad.addColorStop(0.45, sp.p1);
            hGrad.addColorStop(1, sp.p2);
            g.fillStyle = hGrad;
            g.fillRect(0, 0, s, s);
            g.lineCap = "round";
            for (let i = 0; i < 6; i++) {
              const yb = s * (0.14 + i * 0.14);
              g.strokeStyle = i % 2 === 0 ? sp.p3 : sp.p2;
              g.lineWidth = 14 - i;
              g.beginPath();
              g.moveTo(s * 0.08, yb);
              g.bezierCurveTo(s * 0.35, yb - 42, s * 0.70, yb + 34, s, yb - 24);
              g.stroke();
            }
          } else if (sp.pattern === "medusa_coil") {
            const mGrad = g.createLinearGradient(0, 0, s, s);
            mGrad.addColorStop(0, sp.bg);
            mGrad.addColorStop(0.55, sp.p1);
            mGrad.addColorStop(1, sp.p3 || sp.bg);
            g.fillStyle = mGrad;
            g.fillRect(0, 0, s, s);
            g.lineCap = "round";
            for (let i = 0; i < 8; i++) {
              g.strokeStyle = i % 2 === 0 ? sp.p2 : "rgba(14, 165, 233, 0.55)";
              g.lineWidth = 10;
              g.beginPath();
              g.arc(s * 0.5, s * 0.5, 36 + i * 28, i * 0.6, i * 0.6 + Math.PI * 1.35);
              g.stroke();
            }
          } else if (sp.pattern === "vulcan_sport") {
            g.fillStyle = sp.bg;
            g.fillRect(0, 0, s, s);
            g.fillStyle = sp.p1;
            g.beginPath();
            g.moveTo(0, s * 0.25); g.lineTo(s * 0.55, 0); g.lineTo(s, 0);
            g.lineTo(s, s * 0.45); g.lineTo(s * 0.32, s); g.lineTo(0, s);
            g.closePath();
            g.fill();
            g.fillStyle = sp.p2;
            for (let i = 0; i < 5; i++) {
              const offset = i * 44;
              g.fillRect(s * 0.06 + offset, s * 0.14 + offset * 0.5, 110, 10);
            }
            if (sp.p3) {
              g.fillStyle = sp.p3;
              g.fillRect(0, s * 0.72, s, 12);
            }
          } else if (sp.pattern === "mecha_panel") {
            g.fillStyle = sp.bg;
            g.fillRect(0, 0, s, s);
            g.fillStyle = sp.p1;
            g.fillRect(0, s * 0.76, s, s * 0.24);
            g.strokeStyle = sp.p2;
            g.lineWidth = 6;
            g.strokeRect(s * 0.06, s * 0.10, s * 0.44, s * 0.54);
            g.fillStyle = sp.p2;
            g.fillRect(s * 0.56, s * 0.18, s * 0.36, 16);
            g.fillRect(s * 0.56, s * 0.28, s * 0.24, 8);
            for (let i = 0; i < 6; i++) {
              g.beginPath();
              g.arc(s * 0.14 + i * 64, s * 0.88, 9, 0, Math.PI * 2);
              g.fill();
            }
          } else if (sp.pattern === "graffiti_splash") {
            g.fillStyle = sp.bg;
            g.fillRect(0, 0, s, s);
            const cols = [sp.p1, sp.p2, sp.p3 || sp.p1];
            for (let i = 0; i < 16; i++) {
              g.fillStyle = cols[i % cols.length];
              g.beginPath();
              g.arc(((i * 97) % s), ((i * 131) % s), 22 + (i % 4) * 14, 0, Math.PI * 2);
              g.fill();
              g.fillRect(((i * 97) % s) - 6, ((i * 131) % s), 12, 48 + (i % 3) * 26);
            }
          } else if (sp.pattern === "imperial_filigree") {
            g.fillStyle = sp.bg;
            g.fillRect(0, 0, s, s);
            g.strokeStyle = sp.p1;
            g.lineWidth = 3.5;
            const cx = s * 0.5, cy = s * 0.48;
            for (let r = 34; r < s * 0.48; r += 38) {
              g.beginPath();
              g.arc(cx, cy, r, 0, Math.PI * 2);
              g.stroke();
            }
            for (let a = 0; a < 12; a++) {
              const ang = (a / 12) * Math.PI * 2;
              g.beginPath();
              g.moveTo(cx, cy);
              g.lineTo(cx + Math.cos(ang) * s * 0.48, cy + Math.sin(ang) * s * 0.48);
              g.stroke();
            }
            g.strokeStyle = sp.p2;
            g.lineWidth = 8;
            g.strokeRect(18, 18, s - 36, s - 36);
          } else if (sp.pattern === "hex_matrix") {
            g.fillStyle = sp.bg;
            g.fillRect(0, 0, s, s);
            const step = 36;
            for (let row = 0; row < s / step + 1; row++) {
              for (let col = 0; col < s / step + 1; col++) {
                const hx = col * step + (row % 2 ? step * 0.5 : 0);
                const hy = row * step;
                g.strokeStyle = (row + col) % 3 === 0 ? sp.p1 : sp.p2;
                g.lineWidth = 2.4;
                g.strokeRect(hx - 12, hy - 12, 24, 24);
              }
            }
          } else {
            for (let i = 0; i < 18; i++) {
              g.fillStyle = i % 2 === 0 ? sp.p1 : sp.p2;
              g.beginPath();
              g.ellipse(((i * 97) % s), ((i * 139) % s), 78, 40, (i * 0.7), 0, Math.PI * 2);
              g.fill();
            }
          }
        }, (g, s, isExternal) => {
          drawBrushedMetalGrain(g, s, isExternal ? 0.014 : 0.05);
          if (!isExternal) drawAnodizedSpeckle(g, s, 0.028);
          applyWearOverlay(g, s, safeWear);
        });
        const effShiny = Math.max(8, Math.round(sp.shiny * wearShininessMult));
        const primaryBump = sp.bump === "carbon" ? surf.carbonBumpTex : (sp.bump === "polymer" ? surf.polymerBumpTex : surf.metalBumpTex);
        const primaryBumpScale = sp.bump === "carbon" ? 0.0024 : (sp.bump === "polymer" ? 0.002 : 0.0012);
        set = {
          primary: new THREE.MeshPhongMaterial({ map: tex, bumpMap: primaryBump, bumpScale: primaryBumpScale, shininess: effShiny, specular: sp.spec || 0x777777 }),
          secondary: new THREE.MeshPhongMaterial({ color: sp.sec, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.002, shininess: 18 }),
          accent: new THREE.MeshPhongMaterial({ color: sp.acc, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: 54, specular: 0xaaaaaa }),
          blade: new THREE.MeshPhongMaterial({ map: tex, bumpMap: surf.metalBumpTex, bumpScale: 0.001, shininess: Math.min(100, effShiny + 14), specular: 0xffffff }),
          edge: makeKnifeEdgeMaterial(sp.acc, wearShininessMult, surf, 0.22)
        };
      }
    }

    const bumpEnabled = getQualityProfile().bumpEnabled;
    if (set) Object.values(set).forEach((m) => applyBumpModeToMaterial(m, bumpEnabled));
    skinMaterialCache.set(cacheKey, set);
    return set;
  }

  const origBumpMapCache = new WeakMap();

  function applyBumpModeToMaterial(mat, bumpEnabled) {
    if (!mat || !mat.isMaterial) return mat;
    if (mat.bumpMap && !origBumpMapCache.has(mat)) {
      origBumpMapCache.set(mat, mat.bumpMap);
    }
    const target = bumpEnabled ? (origBumpMapCache.get(mat) || null) : null;
    if (mat.bumpMap !== target) {
      mat.bumpMap = target;
      mat.needsUpdate = true;
    }
    return mat;
  }

  function applyQualitySettings() {
    const prof = getQualityProfile();
    state.pixelRatioScale = computeTargetPixelRatio(prof.pixelRatioCap);
    state.perfOverloadFrames = 0;
    state.buyBgFrozen = false;

    if (renderer) {
      renderer.setPixelRatio(state.pixelRatioScale);
      resizeRenderer();
    }
    if (previewRenderer) {
      previewRenderer.setPixelRatio(computeTargetPixelRatio(prof.previewPixelCap));
      lastPreviewW = 0;
      lastPreviewH = 0;
    }

    if (hemiLight) {
      hemiLight.intensity = prof.tunnelLights ? 0.62 : 0.76;
    }
    if (vmHemiLight) {
      vmHemiLight.intensity = prof.tunnelLights ? 0.72 : 0.86;
    }
    if (scene && bTunnelLamp) {
      if (prof.tunnelLights && !bTunnelLamp.parent) scene.add(bTunnelLamp);
      else if (!prof.tunnelLights && bTunnelLamp.parent) scene.remove(bTunnelLamp);
    }
    if (scene && aDoorsLamp) {
      if (prof.tunnelLights && !aDoorsLamp.parent) scene.add(aDoorsLamp);
      else if (!prof.tunnelLights && aDoorsLamp.parent) scene.remove(aDoorsLamp);
    }
    if (scene) {
      for (let i = 0; i < explosionLightPool.length; i++) {
        const expLight = explosionLightPool[i];
        const want = i < prof.explosionLights;
        if (want && !expLight.parent) scene.add(expLight);
        else if (!want && expLight.parent) {
          expLight.intensity = 0;
          scene.remove(expLight);
        }
      }
    }
    if (inspectGroup && muzzleLight) {
      if (prof.muzzleLightEnabled && !muzzleLight.parent) inspectGroup.add(muzzleLight);
      else if (!prof.muzzleLightEnabled && muzzleLight.parent) {
        muzzleLight.intensity = 0;
        inspectGroup.remove(muzzleLight);
      }
    }

    Object.values(baseWeaponMatCache).forEach((m) => applyBumpModeToMaterial(m, prof.bumpEnabled));
    skinMaterialCache.forEach((set) => {
      if (set) Object.values(set).forEach((m) => applyBumpModeToMaterial(m, prof.bumpEnabled));
    });
  }

  function applySkinToRig(rig, skinId, wearId = "FN") {
    if (!rig || !rig.root) return;
    const matSet = getSkinMaterials(skinId, wearId);
    rig.root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (!obj.userData.defaultMat) obj.userData.defaultMat = obj.material;
      const role = obj.userData.skinRole;
      if (!role) return;
      if (!matSet) obj.material = obj.userData.defaultMat;
      else if (matSet[role]) obj.material = matSet[role];
    });
  }

  function createDust2Materials() {
    const sandWallTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#d4b78c";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#c5a578";
      for (let y = 0; y < s; y += 8) {
        g.fillRect(0, y, s, 1);
        const offset = (y / 8) % 2 ? 8 : 0;
        for (let x = offset; x < s; x += 16) g.fillRect(x, y, 1, 8);
      }
      g.fillStyle = "rgba(95, 70, 40, 0.10)";
      for (let i = 0; i < 40; i++) g.fillRect((i * 7) % s, (i * 11) % s, 1, 1);
    }, 1, 1, 32);

    const sandFloorTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#e0c79c";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#d2b483";
      for (let i = 0; i < 28; i++) g.fillRect((i * 5) % s, (i * 9) % s, 1, 1);
      g.fillStyle = "rgba(165, 130, 88, 0.25)";
      g.fillRect(0, 0, s, 1);
      g.fillRect(0, 0, 1, s);
    }, 28, 28, 16);

    const crateTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#b07c45";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#6e4722";
      g.fillRect(0, 0, s, 2); g.fillRect(0, s - 2, s, 2);
      g.fillRect(0, 0, 2, s); g.fillRect(s - 2, 0, 2, s);
      for (let i = 2; i < s - 2; i++) {
        g.fillRect(i, i, 2, 2);
        g.fillRect(s - 2 - i, i, 2, 2);
      }
    }, 1, 1, 16);

    const blueCrateTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#2b5b84";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#193a57";
      g.fillRect(0, 0, s, 2); g.fillRect(0, s - 2, s, 2);
      g.fillRect(0, 0, 2, s); g.fillRect(s - 2, 0, 2, s);
      g.fillStyle = "rgba(255,255,255,0.1)";
      for (let y = 4; y < s - 3; y += 4) g.fillRect(2, y, s - 4, 1);
    }, 1, 1, 16);

    const doorTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#5c646d";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#333940";
      g.fillRect(0, 0, s, 2); g.fillRect(0, s - 2, s, 2);
      g.fillRect(0, 0, 2, s); g.fillRect(s - 2, 0, 2, s);
      g.fillStyle = "#7a848f";
      g.fillRect(3, 3, s - 6, 4);
      g.fillRect(3, 9, s - 6, 4);
    }, 1, 1, 16);

    return {
      sandstone: new THREE.MeshLambertMaterial({ map: sandWallTex }),
      sandstone_floor: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#d8be92";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "rgba(120, 90, 55, 0.25)";
        g.fillRect(0, 0, s, 1); g.fillRect(0, 0, 1, s);
      }, 3, 3, 16) }),
      sandstone_dark: new THREE.MeshLambertMaterial({ color: 0xa68961 }),
      crate: new THREE.MeshLambertMaterial({ map: crateTex }),
      blue_crate: new THREE.MeshLambertMaterial({ map: blueCrateTex }),
      metal_door: new THREE.MeshLambertMaterial({ map: doorTex }),
      ground: new THREE.MeshLambertMaterial({ map: sandFloorTex }),
      // Reactor Core (PvE) 6 static materials (high-detail 64x64 procedural industrial textures)
      concrete_floor: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#48515f";
        g.fillRect(0, 0, s, s);
        // Subtle epoxy panel seams and anti-slip plate ticks
        g.fillStyle = "#3a4250";
        g.fillRect(0, 0, s, 2);
        g.fillRect(0, 0, 2, s);
        g.fillRect(s / 2, 0, 1, s);
        g.fillRect(0, s / 2, s, 1);
        g.fillStyle = "rgba(148, 163, 184, 0.24)";
        g.fillRect(2, 2, s - 4, 1);
        g.fillRect(2, 2, 1, s - 4);
        // Corner bolts & industrial wear speckles
        g.fillStyle = "#64748b";
        for (const [bx, by] of [[4, 4], [s - 6, 4], [4, s - 6], [s - 6, s - 6], [36, 36]]) {
          g.fillRect(bx, by, 2, 2);
        }
        g.fillStyle = "rgba(15, 23, 42, 0.16)";
        for (let i = 0; i < 48; i++) g.fillRect((i * 13 + 7) % s, (i * 23 + 3) % s, 2, 1);
      }, 6, 6, 64) }),
      dark_wall: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#222a38";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#161d29";
        for (let y = 0; y < s; y += 16) g.fillRect(0, y, s, 2);
        for (let x = 0; x < s; x += 32) g.fillRect(x, 0, 2, s);
        // Recessed blast plate ribs
        g.fillStyle = "#2d3748";
        for (let y = 4; y < s; y += 16) g.fillRect(4, y, s - 8, 2);
        g.fillStyle = "rgba(56, 189, 248, 0.12)";
        g.fillRect(2, 30, s - 4, 1);
      }, 2, 2, 64) }),
      pillar_steel: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#1d3557";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#0f223d";
        g.fillRect(0, 0, s, 4);
        g.fillRect(0, s - 4, s, 4);
        g.fillRect(0, 0, 3, s);
        g.fillRect(s - 3, 0, 3, s);
        g.fillStyle = "#2b4c7e";
        g.fillRect(4, 6, s - 8, 3);
        g.fillRect(4, s - 9, s - 8, 3);
        g.fillStyle = "#94a3b8";
        for (let rx = 8; rx < s - 6; rx += 12) {
          g.fillRect(rx, 11, 2, 2);
          g.fillRect(rx, s - 13, 2, 2);
        }
      }, 1, 1, 64) }),
      trim_hazard: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#f59e0b";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#18181b";
        for (let i = -s; i < s * 2; i += 16) {
          g.beginPath();
          g.moveTo(i, 0); g.lineTo(i + 8, 0); g.lineTo(i - 8, s); g.lineTo(i - 16, s);
          g.fill();
        }
        g.fillStyle = "#27272a";
        g.fillRect(0, 0, s, 3);
        g.fillRect(0, s - 3, s, 3);
      }, 2, 1, 64) }),
      emissive_cyan: new THREE.MeshBasicMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#06b6d4";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#67e8f9";
        g.fillRect(2, 2, s - 4, s - 4);
        g.fillStyle = "rgba(8, 51, 68, 0.35)";
        for (let i = 0; i < s; i += 8) {
          g.fillRect(0, i, s, 1);
          g.fillRect(i, 0, 1, s);
        }
      }, 2, 2, 32) }),
      emissive_green: new THREE.MeshBasicMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#16a34a";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#4ade80";
        g.fillRect(3, 3, s - 6, s - 6);
        g.fillStyle = "rgba(5, 46, 22, 0.36)";
        for (let i = 0; i < s; i += 8) {
          g.fillRect(0, i, s, 1);
          g.fillRect(i, 0, 1, s);
        }
      }, 1, 1, 32) }),
      // Inferno (Tuscan Village) procedural Mediterranean architectural textures
      inferno_cobble: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#8a7f74";
        g.fillRect(0, 0, s, s);
        const stones = ["#9e9182", "#8f8375", "#b0a190", "#7d7267"];
        for (let row = 0; row < 4; row++) {
          const y = row * 16;
          const off = (row % 2) * 16;
          for (let col = -1; col < 3; col++) {
            const x = col * 32 + off;
            g.fillStyle = stones[(row * 3 + col + 4) % stones.length];
            g.fillRect(x + 1, y + 1, 30, 14);
            g.fillStyle = "rgba(255, 248, 236, 0.14)";
            g.fillRect(x + 2, y + 2, 28, 2);
            g.fillStyle = "rgba(41, 37, 36, 0.28)";
            g.fillRect(x, y + 15, 32, 1);
          }
        }
      }, 1, 1, 64) }),
      inferno_cobble_ground: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#8a7f74";
        g.fillRect(0, 0, s, s);
        const stones = ["#9e9182", "#8f8375", "#b0a190", "#7d7267"];
        for (let row = 0; row < 4; row++) {
          const y = row * 16;
          const off = (row % 2) * 16;
          for (let col = -1; col < 3; col++) {
            const x = col * 32 + off;
            g.fillStyle = stones[(row * 3 + col + 4) % stones.length];
            g.fillRect(x + 1, y + 1, 30, 14);
            g.fillStyle = "rgba(255, 248, 236, 0.14)";
            g.fillRect(x + 2, y + 2, 28, 2);
            g.fillStyle = "rgba(41, 37, 36, 0.28)";
            g.fillRect(x, y + 15, 32, 1);
          }
        }
      }, 34, 28, 64) }),
      inferno_stucco: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#ead9bc";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "rgba(196, 165, 118, 0.22)";
        for (let i = 0; i < 84; i++) g.fillRect((i * 19 + 5) % s, (i * 29 + 7) % s, 3, 2);
        g.fillStyle = "rgba(255, 248, 235, 0.18)";
        for (let i = 0; i < 40; i++) g.fillRect((i * 31 + 11) % s, (i * 17 + 3) % s, 4, 2);
      }, 1, 1, 64) }),
      inferno_ochre: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#ddb15e";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "rgba(161, 98, 27, 0.20)";
        for (let i = 0; i < 72; i++) g.fillRect((i * 17 + 7) % s, (i * 23 + 11) % s, 4, 2);
        g.fillStyle = "rgba(254, 243, 199, 0.18)";
        for (let i = 0; i < 36; i++) g.fillRect((i * 29 + 3) % s, (i * 13 + 5) % s, 5, 2);
      }, 1, 1, 64) }),
      inferno_red_wall: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#b94a39";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "rgba(127, 29, 29, 0.22)";
        for (let i = 0; i < 64; i++) g.fillRect((i * 21 + 3) % s, (i * 19 + 9) % s, 4, 2);
        g.fillStyle = "rgba(254, 226, 226, 0.14)";
        for (let i = 0; i < 32; i++) g.fillRect((i * 13 + 5) % s, (i * 31 + 7) % s, 3, 2);
      }, 1, 1, 64) }),
      inferno_terracotta_tile: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#b9563b";
        g.fillRect(0, 0, s, s);
        const tiles = ["#c96447", "#aa4c33", "#be5b3f", "#d27051"];
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < 4; col++) {
            g.fillStyle = tiles[(row * 3 + col) % tiles.length];
            g.fillRect(col * 16 + 1, row * 16 + 1, 14, 14);
          }
        }
        g.fillStyle = "rgba(67, 20, 7, 0.25)";
        for (let i = 0; i < s; i += 16) {
          g.fillRect(0, i, s, 1);
          g.fillRect(i, 0, 1, s);
        }
      }, 1, 1, 64) }),
      inferno_paving: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#c7b194";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#af9678";
        g.fillRect(0, 0, s, 2);
        g.fillRect(0, 0, 2, s);
        g.fillRect(s / 2, 0, 1, s);
        g.fillRect(0, s / 2, s, 1);
        g.fillStyle = "rgba(255, 248, 236, 0.18)";
        g.fillRect(2, 2, s - 4, 2);
      }, 1, 1, 64) }),
      inferno_terracotta: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#a8442a";
        g.fillRect(0, 0, s, s);
        for (let x = 0; x < s; x += 8) {
          g.fillStyle = x % 16 === 0 ? "#c25436" : "#8c3420";
          g.fillRect(x, 0, 6, s);
          g.fillStyle = "rgba(255, 237, 213, 0.16)";
          g.fillRect(x + 1, 0, 2, s);
        }
        g.fillStyle = "rgba(67, 20, 7, 0.28)";
        for (let y = 0; y < s; y += 16) g.fillRect(0, y, s, 2);
      }, 1, 1, 64) }),
      inferno_wood: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#7c4a26";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#623718";
        for (let y = 0; y < s; y += 12) g.fillRect(0, y, s, 2);
        g.fillStyle = "#915931";
        for (let i = 0; i < 14; i++) g.fillRect((i * 17) % s, (i * 13) % s, 18, 2);
        g.fillStyle = "#3f2e21";
        g.fillRect(0, 0, s, 3);
        g.fillRect(0, s - 3, s, 3);
        g.fillRect(0, 0, 3, s);
        g.fillRect(s - 3, 0, 3, s);
      }, 1, 1, 64) }),
      inferno_brick: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#b8a99a";
        g.fillRect(0, 0, s, s);
        const bricks = ["#9d4e38", "#b15c43", "#8c422e", "#a4533c"];
        for (let r = 0; r < 8; r++) {
          const y = r * 8;
          const off = (r % 2) * 8;
          for (let c = -1; c < 5; c++) {
            g.fillStyle = bricks[(r * 3 + c + 5) % bricks.length];
            g.fillRect(c * 16 + off + 1, y + 1, 14, 6);
          }
        }
      }, 1, 1, 64) }),
      inferno_foliage: new THREE.MeshLambertMaterial({ color: 0x2d5a27 }),
      inferno_flower: new THREE.MeshLambertMaterial({ color: 0xdc2626 }),
      inferno_blue_tarp: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#2563eb";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#1d4ed8";
        for (let y = 0; y < s; y += 16) g.fillRect(0, y, s, 3);
        g.fillStyle = "rgba(147, 197, 253, 0.26)";
        for (let i = 0; i < 8; i++) g.fillRect(2, i * 8 + 2, s - 4, 2);
      }, 1, 1, 64) }),
      inferno_green_shutter: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#2e7d47";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#1e5630";
        g.fillRect(0, 0, s, 2);
        g.fillRect(0, s - 2, s, 2);
        g.fillRect(0, 0, 2, s);
        g.fillRect(s - 2, 0, 2, s);
        for (let y = 4; y < s - 3; y += 4) g.fillRect(3, y, s - 6, 1);
      }, 1, 1, 32) }),
      inferno_stained_glass: new THREE.MeshBasicMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#1e293b";
        g.fillRect(0, 0, s, s);
        const panes = ["#38bdf8", "#facc15", "#ef4444", "#a855f7", "#34d399", "#fb923c"];
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            g.fillStyle = panes[(r * 3 + c) % panes.length];
            g.fillRect(c * 16 + 2, r * 16 + 2, 12, 12);
          }
        }
      }, 1, 1, 64) }),
      inferno_slate: new THREE.MeshLambertMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#3b4252";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#2e3440";
        g.fillRect(0, 0, s, 4);
        g.fillRect(0, s / 2, s, 3);
        g.fillStyle = "#64748b";
        g.fillRect(3, 6, s - 6, 2);
      }, 1, 1, 32) }),
      inferno_fountain: new THREE.MeshBasicMaterial({ map: makeCanvasTexture((g, s) => {
        g.fillStyle = "#0ea5e9";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#38bdf8";
        g.fillRect(2, 2, s - 4, s - 4);
        g.fillStyle = "rgba(224, 242, 254, 0.45)";
        for (let i = 0; i < 6; i++) g.fillRect((i * 11 + 3) % (s - 8), (i * 7 + 4) % (s - 4), 8, 2);
      }, 2, 2, 32) })
    };
  }

  function createRampGeometry(b, tileMeters = 0) {
    const x0 = 0, x1 = b.w;
    const y0 = 0, y1 = b.h;
    const z0 = 0, z1 = b.d;
    const uW = tileMeters > 0 ? b.w / tileMeters : 1;
    const vH = tileMeters > 0 ? b.h / tileMeters : 1;
    const uZ = tileMeters > 0 ? b.d / tileMeters : 1;
    const slopeZ = tileMeters > 0 ? Math.hypot(b.d, b.h) / tileMeters : 1;
    const slopeX = tileMeters > 0 ? Math.hypot(b.w, b.h) / tileMeters : 1;
    let vertices;
    let uvs;
    if (b.rampAxis === "z") {
      const yNorth = b.rampDir < 0 ? y1 : y0;
      const ySouth = b.rampDir < 0 ? y0 : y1;
      const vNorth = b.rampDir < 0 ? vH : 0;
      const vSouth = b.rampDir < 0 ? 0 : vH;
      const zBack = b.rampDir < 0 ? z0 : z1;
      vertices = new Float32Array([
        x0, yNorth, z0,  x0, ySouth, z1,  x1, ySouth, z1,
        x0, yNorth, z0,  x1, ySouth, z1,  x1, yNorth, z0,
        x0, y0, z0,  x0, y0, z1,  x0, ySouth, z1,
        x0, y0, z0,  x0, ySouth, z1,  x0, yNorth, z0,
        x1, y0, z0,  x1, yNorth, z0,  x1, ySouth, z1,
        x1, y0, z0,  x1, ySouth, z1,  x1, y0, z1,
        x0, y0, zBack,
        x1, y0, zBack,
        x1, y1, zBack,
        x0, y0, zBack,
        x1, y1, zBack,
        x0, y1, zBack
      ]);
      uvs = new Float32Array([
        0, 0,  0, slopeZ,  uW, slopeZ,
        0, 0,  uW, slopeZ,  uW, 0,
        0, 0,  uZ, 0,  uZ, vSouth,
        0, 0,  uZ, vSouth,  0, vNorth,
        0, 0,  0, vNorth,  uZ, vSouth,
        0, 0,  uZ, vSouth,  uZ, 0,
        0, 0,  uW, 0,  uW, vH,
        0, 0,  uW, vH,  0, vH
      ]);
    } else {
      const yWest = b.rampDir < 0 ? y1 : y0;
      const yEast = b.rampDir < 0 ? y0 : y1;
      const vWest = b.rampDir < 0 ? vH : 0;
      const vEast = b.rampDir < 0 ? 0 : vH;
      const xBack = b.rampDir < 0 ? x0 : x1;
      vertices = new Float32Array([
        x0, yWest, z0,  x0, yWest, z1,  x1, yEast, z1,
        x0, yWest, z0,  x1, yEast, z1,  x1, yEast, z0,
        x0, y0, z0,  x0, yWest, z0,  x1, yEast, z0,
        x0, y0, z0,  x1, yEast, z0,  x1, y0, z0,
        x0, y0, z1,  x1, y0, z1,  x1, yEast, z1,
        x0, y0, z1,  x1, yEast, z1,  x0, yWest, z1,
        xBack, y0, z0,
        xBack, y1, z0,
        xBack, y1, z1,
        xBack, y0, z0,
        xBack, y1, z1,
        xBack, y0, z1
      ]);
      uvs = new Float32Array([
        0, 0,  0, uZ,  slopeX, uZ,
        0, 0,  slopeX, uZ,  slopeX, 0,
        0, 0,  0, vWest,  uW, vEast,
        0, 0,  uW, vEast,  uW, 0,
        0, 0,  uW, 0,  uW, vEast,
        0, 0,  uW, vEast,  0, vWest,
        0, 0,  0, vH,  uZ, vH,
        0, 0,  uZ, vH,  uZ, 0
      ]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

  function addSiteDecal(targetScene, label, x, y, z, rotY) {
    const tex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#7f1d1d";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#b91c1c";
      g.fillRect(8, 8, s - 16, s - 16);
      g.strokeStyle = "#fef08a";
      g.lineWidth = 6;
      g.strokeRect(12, 12, s - 24, s - 24);
      g.fillStyle = "#ffffff";
      g.font = "bold 76px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, s / 2, s / 2 + 4);
    }, 1, 1, 128);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    sign.position.set(x, y, z);
    sign.rotation.y = rotY;
    targetScene.add(sign);
  }

  // ------------------------------------------------------------------------
  // Crisp Voxel Pixel Helpers & Two-Bone Kinematic Voxel Arms + Pixel Hands
  // ------------------------------------------------------------------------
  const _armVecA = new THREE.Vector3();
  const _armVecB = new THREE.Vector3();
  const _armVecC = new THREE.Vector3();
  const _armVecD = new THREE.Vector3();
  const _armVecE = new THREE.Vector3();
  const _armUp = new THREE.Vector3(0, 1, 0);
  const _armBasisMat = new THREE.Matrix4();
  const _armBaseQuat = new THREE.Quaternion();
  const _armTargetQuat = new THREE.Quaternion();
  const _armHandBack = new THREE.Vector3();
  const _armHandUp = new THREE.Vector3();
  const _armXAxis = new THREE.Vector3();
  const _armZAxis = new THREE.Vector3();
  const _tmpHandMat = new THREE.Matrix4();
  const _tmpHandQuat = new THREE.Quaternion();
  const _tmpVmPos = new THREE.Vector3();
  const _tmpVmQuat = new THREE.Quaternion();
  const _tmpLeftPos = new THREE.Vector3();
  const _tmpLeftQuat = new THREE.Quaternion();
  const _tmpLeftScale = new THREE.Vector3(1, 1, 1);
  const _tmpLeftEuler = new THREE.Euler(0, 0, 0, "XYZ");
  const _tmpLeftCamMat = new THREE.Matrix4();
  const _tmpLeftParentMat = new THREE.Matrix4();
  const _tmpLeftLocalMat = new THREE.Matrix4();
  const _armInvMat = new THREE.Matrix4();
  const _mergePos = new THREE.Vector3();
  const _mergeNorm = new THREE.Vector3();
  const _mergeNormalMat = new THREE.Matrix3();
  const _mergeRootInv = new THREE.Matrix4();
  const _mergeRelMat = new THREE.Matrix4();
  const _muzzleWorldVec = new THREE.Vector3();
  const _muzzleFwdVec = new THREE.Vector3();

  function mergeMeshEntriesToGeometry(entries) {
    if (!entries || entries.length === 0) return null;
    let totalVerts = 0;
    let totalIndices = 0;
    for (let i = 0; i < entries.length; i++) {
      const geo = entries[i].mesh.geometry;
      const posAttr = geo.attributes.position;
      if (!posAttr) continue;
      totalVerts += posAttr.count;
      totalIndices += geo.index ? geo.index.count : posAttr.count;
    }
    if (totalVerts === 0 || totalIndices === 0) return null;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(totalIndices);

    let vOff = 0;
    let iOff = 0;
    for (let eIdx = 0; eIdx < entries.length; eIdx++) {
      const { mesh, matrix } = entries[eIdx];
      const geo = mesh.geometry;
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      const uvAttr = geo.attributes.uv;
      if (!posAttr) continue;

      _mergeNormalMat.getNormalMatrix(matrix);
      const vCount = posAttr.count;
      for (let vi = 0; vi < vCount; vi++) {
        _mergePos.fromBufferAttribute(posAttr, vi).applyMatrix4(matrix);
        const pIdx = (vOff + vi) * 3;
        positions[pIdx] = _mergePos.x;
        positions[pIdx + 1] = _mergePos.y;
        positions[pIdx + 2] = _mergePos.z;

        if (normAttr) {
          _mergeNorm.fromBufferAttribute(normAttr, vi).applyMatrix3(_mergeNormalMat).normalize();
          normals[pIdx] = _mergeNorm.x;
          normals[pIdx + 1] = _mergeNorm.y;
          normals[pIdx + 2] = _mergeNorm.z;
        }
        if (uvAttr) {
          const uIdx = (vOff + vi) * 2;
          uvs[uIdx] = uvAttr.getX(vi);
          uvs[uIdx + 1] = uvAttr.getY(vi);
        }
      }

      if (geo.index) {
        const idxAttr = geo.index;
        for (let ii = 0; ii < idxAttr.count; ii++) {
          indices[iOff++] = vOff + idxAttr.getX(ii);
        }
      } else {
        for (let ii = 0; ii < vCount; ii++) {
          indices[iOff++] = vOff + ii;
        }
      }
      vOff += vCount;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
    merged.computeBoundingSphere();
    return merged;
  }

  function applyWeaponPlanarUVsToGeometry(geo, uvConfig = null) {
    const pos = geo?.attributes?.position;
    const norm = geo?.attributes?.normal;
    const uv = geo?.attributes?.uv;
    if (!pos || !uv) return;
    if (uvConfig && uvConfig.mode === "knife_linear") {
      const zSpan = Math.max(0.02, uvConfig.zMax - uvConfig.zMin);
      const ySpan = Math.max(0.01, uvConfig.yMax - uvConfig.yMin);
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const u = clamp((uvConfig.zMax - pz) / zSpan, 0.005, 0.995);
        const ny = norm ? Math.abs(norm.getY(i)) : 0;
        const nz = norm ? Math.abs(norm.getZ(i)) : 0;
        const vBase = (py - uvConfig.yMin) / ySpan;
        const v = clamp(ny > 0.6 || nz > 0.6 ? vBase + px * 10 : vBase, 0.005, 0.995);
        uv.setXY(i, u, v);
      }
      uv.needsUpdate = true;
      return;
    }
    if (uvConfig && uvConfig.mode === "knife_arc") {
      const perpY = uvConfig.dirZ;
      const perpZ = -uvConfig.dirY;
      const uSpan = Math.max(0.02, uvConfig.uSpan);
      const vSpan = Math.max(0.01, uvConfig.vSpan);
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const dy = py - uvConfig.originY;
        const dz = pz - uvConfig.originZ;
        const projU = dy * uvConfig.dirY + dz * uvConfig.dirZ;
        const projV = dy * perpY + dz * perpZ;
        const u = clamp(projU / uSpan, 0.005, 0.995);
        const nx = norm ? Math.abs(norm.getX(i)) : 1;
        const vBase = (projV - uvConfig.vMin) / vSpan;
        const v = clamp(nx < 0.6 ? vBase + px * 10 : vBase, 0.005, 0.995);
        uv.setXY(i, u, v);
      }
      uv.needsUpdate = true;
      return;
    }
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const nx = norm ? Math.abs(norm.getX(i)) : 1;
      const ny = norm ? Math.abs(norm.getY(i)) : 0;
      const nz = norm ? Math.abs(norm.getZ(i)) : 0;
      let u;
      let v;
      if (nx >= ny && nx >= nz) {
        u = (0.36 - pz) * 0.92;
        v = (py + 0.08) * 3.2;
      } else if (ny >= nx && ny >= nz) {
        u = (0.36 - pz) * 0.92;
        v = (px + 0.08) * 3.6;
      } else {
        u = (px + 0.08) * 3.6;
        v = (py + 0.08) * 3.2;
      }
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  }

  function mergeGroupChildrenByMaterial(group, opts = {}) {
    if (!group || !group.children || group.children.length === 0) return group;
    const weaponUVs = !!opts.weaponUVs;
    if (!weaponUVs && group.children.length < 2) return group;
    const buckets = new Map();
    for (let i = 0; i < group.children.length; i++) {
      const child = group.children[i];
      if (!child || !child.isMesh || Array.isArray(child.material) || !child.geometry?.attributes?.position) {
        continue;
      }
      child.updateMatrix();
      const role = child.userData.skinRole || "";
      const key = `${child.material.uuid}|${role}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: child.material, skinRole: role, entries: [] };
        buckets.set(key, bucket);
      }
      bucket.entries.push({ mesh: child, matrix: child.matrix });
    }
    buckets.forEach((bucket) => {
      const shouldProcess = bucket.entries.length >= 2 || (weaponUVs && bucket.skinRole);
      if (!shouldProcess) return;
      const mergedGeo = mergeMeshEntriesToGeometry(bucket.entries);
      if (!mergedGeo) return;
      if (weaponUVs && bucket.skinRole) {
        applyWeaponPlanarUVsToGeometry(mergedGeo);
      }
      for (let i = 0; i < bucket.entries.length; i++) {
        group.remove(bucket.entries[i].mesh);
      }
      const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
      if (bucket.skinRole) mergedMesh.userData.skinRole = bucket.skinRole;
      group.add(mergedMesh);
    });
    return group;
  }

  function addVox(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0, skinRole = "") {
    const m = new THREE.Mesh(getSharedBoxGeo(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    if (skinRole) m.userData.skinRole = skinRole;
    parent.add(m);
    return m;
  }

  // Micro-voxel sculpting grid with hidden-face culling and 2D greedy meshing
  const VOX_OFFSET = 1024;
  const VOX_STRIDE_Y = 2048;
  const VOX_STRIDE_X = 4194304;
  const VOX_DIR_DELTA = [VOX_STRIDE_X, -VOX_STRIDE_X, VOX_STRIDE_Y, -VOX_STRIDE_Y, 1, -1];
  const VOX_NORMALS = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1]
  ];

  function createVoxelGrid(step = 0.003) {
    const cells = new Map();
    const buckets = [null];
    const bucketLookup = new Map();
    const invStep = 1 / step;

    function encodeKey(ix, iy, iz) {
      return (ix + VOX_OFFSET) * VOX_STRIDE_X + (iy + VOX_OFFSET) * VOX_STRIDE_Y + (iz + VOX_OFFSET);
    }

    function getBucketId(mat, skinRole = "") {
      if (!mat) return 0;
      const role = skinRole || "";
      const bKey = `${mat.uuid}|${role}`;
      let id = bucketLookup.get(bKey);
      if (!id) {
        id = buckets.length;
        buckets.push({ id, material: mat, skinRole: role });
        bucketLookup.set(bKey, id);
      }
      return id;
    }

    function setCell(ix, iy, iz, mat, skinRole = "") {
      if (
        ix < -VOX_OFFSET + 1 || ix >= VOX_OFFSET - 1 ||
        iy < -VOX_OFFSET + 1 || iy >= VOX_OFFSET - 1 ||
        iz < -VOX_OFFSET + 1 || iz >= VOX_OFFSET - 1
      ) return;
      const key = encodeKey(ix, iy, iz);
      if (!mat) {
        cells.delete(key);
        return;
      }
      cells.set(key, getBucketId(mat, skinRole));
    }

    function rangeFromCenter(center, size) {
      const half = Math.max(size * 0.5, step * 0.45);
      let i0 = Math.round((center - half) * invStep);
      let i1 = Math.round((center + half) * invStep) - 1;
      if (i1 < i0) i1 = i0;
      return [i0, i1];
    }

    function fillBox(cx, cy, cz, w, h, d, mat, skinRole = "") {
      const bId = mat ? getBucketId(mat, skinRole) : 0;
      const [x0, x1] = rangeFromCenter(cx, w);
      const [y0, y1] = rangeFromCenter(cy, h);
      const [z0, z1] = rangeFromCenter(cz, d);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) {
          for (let iz = z0; iz <= z1; iz++) {
            const key = encodeKey(ix, iy, iz);
            if (bId) cells.set(key, bId);
            else cells.delete(key);
          }
        }
      }
    }

    function carveBox(cx, cy, cz, w, h, d) {
      fillBox(cx, cy, cz, w, h, d, null, "");
    }

    function fillBounds(x0m, y0m, z0m, x1m, y1m, z1m, mat, skinRole = "") {
      const bId = mat ? getBucketId(mat, skinRole) : 0;
      const x0 = Math.round(Math.min(x0m, x1m) * invStep);
      const x1 = Math.max(x0, Math.round(Math.max(x0m, x1m) * invStep) - 1);
      const y0 = Math.round(Math.min(y0m, y1m) * invStep);
      const y1 = Math.max(y0, Math.round(Math.max(y0m, y1m) * invStep) - 1);
      const z0 = Math.round(Math.min(z0m, z1m) * invStep);
      const z1 = Math.max(z0, Math.round(Math.max(z0m, z1m) * invStep) - 1);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) {
          for (let iz = z0; iz <= z1; iz++) {
            const key = encodeKey(ix, iy, iz);
            if (bId) cells.set(key, bId);
            else cells.delete(key);
          }
        }
      }
    }

    function fillRotatedBox(cx, cy, cz, w, h, d, rx = 0, ry = 0, rz = 0, mat, skinRole = "") {
      if (!rx && !ry && !rz) {
        fillBox(cx, cy, cz, w, h, d, mat, skinRole);
        return;
      }
      const bId = mat ? getBucketId(mat, skinRole) : 0;
      const hw = Math.max(w * 0.5, step * 0.45);
      const hh = Math.max(h * 0.5, step * 0.45);
      const hd = Math.max(d * 0.5, step * 0.45);
      const qInv = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "XYZ")).invert();
      const m = new THREE.Matrix4().makeRotationFromQuaternion(qInv);
      const e = m.elements;
      const boundR = Math.hypot(hw, hh, hd) + step;
      const x0 = Math.floor((cx - boundR) * invStep);
      const x1 = Math.ceil((cx + boundR) * invStep);
      const y0 = Math.floor((cy - boundR) * invStep);
      const y1 = Math.ceil((cy + boundR) * invStep);
      const z0 = Math.floor((cz - boundR) * invStep);
      const z1 = Math.ceil((cz + boundR) * invStep);
      for (let ix = x0; ix <= x1; ix++) {
        const vx = (ix + 0.5) * step - cx;
        for (let iy = y0; iy <= y1; iy++) {
          const vy = (iy + 0.5) * step - cy;
          for (let iz = z0; iz <= z1; iz++) {
            const vz = (iz + 0.5) * step - cz;
            const lx = e[0] * vx + e[4] * vy + e[8] * vz;
            const ly = e[1] * vx + e[5] * vy + e[9] * vz;
            const lz = e[2] * vx + e[6] * vy + e[10] * vz;
            if (Math.abs(lx) <= hw && Math.abs(ly) <= hh && Math.abs(lz) <= hd) {
              const key = encodeKey(ix, iy, iz);
              if (bId) cells.set(key, bId);
              else cells.delete(key);
            }
          }
        }
      }
    }

    function fillCylinder(axis, c1, c2, startM, endM, radius, mat, skinRole = "", opts = {}) {
      const bId = mat ? getBucketId(mat, skinRole) : 0;
      const sMin = Math.min(startM, endM);
      const sMax = Math.max(startM, endM);
      const len = Math.max(1e-6, sMax - sMin);
      const endR = opts.endRadius !== undefined ? opts.endRadius : radius;
      const maxR = Math.max(radius, endR);
      const hollowR = opts.hollowRadius || 0;
      const hollowSq = hollowR * hollowR;
      const a0 = Math.round(sMin * invStep);
      const a1 = Math.max(a0, Math.round(sMax * invStep) - 1);
      const rSpan = Math.ceil(maxR * invStep) + 1;
      const p0 = Math.round(c1 * invStep) - rSpan;
      const p1 = Math.round(c1 * invStep) + rSpan;
      const q0 = Math.round(c2 * invStep) - rSpan;
      const q1 = Math.round(c2 * invStep) + rSpan;

      for (let ia = a0; ia <= a1; ia++) {
        const am = (ia + 0.5) * step;
        const t = Math.max(0, Math.min(1, (am - startM) / (endM - startM || 1)));
        const r = radius + (endR - radius) * t;
        const rSq = r * r;
        for (let ip = p0; ip <= p1; ip++) {
          const dp = (ip + 0.5) * step - c1;
          for (let iq = q0; iq <= q1; iq++) {
            const dq = (iq + 0.5) * step - c2;
            const dSq = dp * dp + dq * dq;
            if (dSq > rSq || (hollowR > 0 && dSq < hollowSq)) continue;
            let key;
            if (axis === "z") key = encodeKey(ip, iq, ia);
            else if (axis === "x") key = encodeKey(ia, ip, iq);
            else key = encodeKey(ip, ia, iq);
            if (bId) cells.set(key, bId);
            else cells.delete(key);
          }
        }
      }
    }

    function carveCylinder(axis, c1, c2, startM, endM, radius) {
      fillCylinder(axis, c1, c2, startM, endM, radius, null, "");
    }

    function fillTorus(axis, cx, cy, cz, majorR, tubeR, mat, skinRole = "") {
      const bId = mat ? getBucketId(mat, skinRole) : 0;
      const outer = majorR + tubeR + step;
      const tubeSq = tubeR * tubeR;
      const x0 = Math.floor((cx - outer) * invStep);
      const x1 = Math.ceil((cx + outer) * invStep);
      const y0 = Math.floor((cy - outer) * invStep);
      const y1 = Math.ceil((cy + outer) * invStep);
      const z0 = Math.floor((cz - outer) * invStep);
      const z1 = Math.ceil((cz + outer) * invStep);
      for (let ix = x0; ix <= x1; ix++) {
        const dx = (ix + 0.5) * step - cx;
        for (let iy = y0; iy <= y1; iy++) {
          const dy = (iy + 0.5) * step - cy;
          for (let iz = z0; iz <= z1; iz++) {
            const dz = (iz + 0.5) * step - cz;
            let rho;
            let axial;
            if (axis === "x") {
              rho = Math.hypot(dy, dz);
              axial = dx;
            } else if (axis === "y") {
              rho = Math.hypot(dx, dz);
              axial = dy;
            } else {
              rho = Math.hypot(dx, dy);
              axial = dz;
            }
            const dr = rho - majorR;
            if (dr * dr + axial * axial <= tubeSq) {
              const key = encodeKey(ix, iy, iz);
              if (bId) cells.set(key, bId);
              else cells.delete(key);
            }
          }
        }
      }
    }

    function fillSweptCurve(samples, mat, skinRole = "") {
      if (!samples || samples.length < 2) return;
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const steps = Math.max(2, Math.ceil(dist / (step * 0.4)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const cx = a.x + (b.x - a.x) * t;
          const cy = a.y + (b.y - a.y) * t;
          const cz = a.z + (b.z - a.z) * t;
          const w = a.w + (b.w - a.w) * t;
          const h = a.h + (b.h - a.h) * t;
          const d = (a.d !== undefined && b.d !== undefined) ? (a.d + (b.d - a.d) * t) : step * 1.4;
          const rx = (a.rx || 0) + ((b.rx || 0) - (a.rx || 0)) * t;
          const ry = (a.ry || 0) + ((b.ry || 0) - (a.ry || 0)) * t;
          const rz = (a.rz || 0) + ((b.rz || 0) - (a.rz || 0)) * t;
          if (a.chamfer || b.chamfer) {
            fillRotatedBox(cx, cy, cz, w * 0.72, h, d, rx, ry, rz, mat, skinRole);
            fillRotatedBox(cx, cy, cz, w, h * 0.72, d, rx, ry, rz, mat, skinRole);
          } else {
            fillRotatedBox(cx, cy, cz, w, h, d, rx, ry, rz, mat, skinRole);
          }
        }
      }
    }

    function fillBladeArc(spinePts, edgePts, bladeMat, bladeRole, edgeMat, edgeRole, opts = {}) {
      const n = Math.min(spinePts.length, edgePts.length);
      if (n < 2) return;
      const maxThick = opts.maxThickness || 0.008;
      const tipThick = opts.tipThickness || 0.003;
      const segSamples = opts.segSamples || 26;
      const edgeBand = opts.edgeBand !== undefined ? opts.edgeBand : 0.84;

      function samplePoly(pts, tNorm) {
        const f = Math.max(0, Math.min(1, tNorm)) * (pts.length - 1);
        const idx = Math.min(pts.length - 2, Math.floor(f));
        const lt = f - idx;
        return [
          pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * lt,
          pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * lt
        ];
      }

      let maxPolyLen = 0;
      for (let i = 0; i < n - 1; i++) {
        maxPolyLen += Math.max(
          Math.hypot(spinePts[i + 1][0] - spinePts[i][0], spinePts[i + 1][1] - spinePts[i][1]),
          Math.hypot(edgePts[i + 1][0] - edgePts[i][0], edgePts[i + 1][1] - edgePts[i][1])
        );
      }
      const totalT = Math.max((n - 1) * segSamples, Math.ceil(maxPolyLen / (step * 0.35)));
      const stampCrossSection = (iy, iz, halfX, thick, mat, role) => {
        for (let ix = -halfX - 1; ix <= halfX + 1; ix++) {
          const xDist = Math.abs((ix + 0.5) * step);
          if (xDist <= thick * 0.5 + step * 0.15) {
            setCell(ix, iy, iz, mat, role);
          }
        }
      };

      for (let ti = 0; ti <= totalT; ti++) {
        const t = ti / totalT;
        const [sy, sz] = samplePoly(spinePts, t);
        const [ey, ez] = samplePoly(edgePts, t);
        const chord = Math.hypot(ey - sy, ez - sz);
        const sSteps = Math.max(6, Math.ceil(chord / (step * 0.35)));
        const baseThick = maxThick + (tipThick - maxThick) * Math.pow(t, 1.35);
        let prevIy = null;
        let prevIz = null;
        for (let si = 0; si <= sSteps; si++) {
          const s = si / sSteps;
          const py = sy + (ey - sy) * s;
          const pz = sz + (ez - sz) * s;
          let profile = 1.0 - Math.pow(s, 1.6) * 0.55;
          if (opts.fuller && t > 0.06 && t < 0.72 && s > 0.18 && s < 0.40) {
            profile *= 0.52;
          }
          const thick = Math.max(step * 0.9, baseThick * profile);
          const halfX = Math.max(0, Math.round((thick * 0.5) * invStep) - 1);
          const iy = Math.floor(py * invStep);
          const iz = Math.floor(pz * invStep);
          const isEdge = s >= edgeBand && (chord >= step * 1.5 || s >= 0.92);
          const mat = isEdge ? edgeMat : bladeMat;
          const role = isEdge ? edgeRole : bladeRole;
          if (prevIy !== null && iy !== prevIy && iz !== prevIz) {
            stampCrossSection(prevIy, iz, halfX, thick, mat, role);
          }
          stampCrossSection(iy, iz, halfX, thick, mat, role);
          prevIy = iy;
          prevIz = iz;
        }
      }
    }

    function buildIntoGroup(group, uvConfig = null) {
      const dirSlices = [new Map(), new Map(), new Map(), new Map(), new Map(), new Map()];
      cells.forEach((bId, key) => {
        const ox = Math.floor(key / VOX_STRIDE_X);
        const rem = key - ox * VOX_STRIDE_X;
        const oy = Math.floor(rem / VOX_STRIDE_Y);
        const oz = rem - oy * VOX_STRIDE_Y;
        const ix = ox - VOX_OFFSET;
        const iy = oy - VOX_OFFSET;
        const iz = oz - VOX_OFFSET;
        for (let d = 0; d < 6; d++) {
          if (cells.has(key + VOX_DIR_DELTA[d])) continue;
          let sVal;
          let uVal;
          let vVal;
          if (d < 2) { sVal = ix; uVal = iz; vVal = iy; }
          else if (d < 4) { sVal = iy; uVal = ix; vVal = iz; }
          else { sVal = iz; uVal = ix; vVal = iy; }
          let list = dirSlices[d].get(sVal);
          if (!list) {
            list = [];
            dirSlices[d].set(sVal, list);
          }
          list.push(uVal, vVal, bId);
        }
      });

      const bucketBuffers = buckets.map((b) => (b ? { pos: [], norm: [], uv: [], idx: [] } : null));

      function emitQuad(bId, d, sliceVal, u, v, w, h) {
        const buf = bucketBuffers[bId];
        if (!buf) return;
        const base = buf.pos.length / 3;
        const u0 = u * step;
        const u1 = (u + w) * step;
        const v0 = v * step;
        const v1 = (v + h) * step;
        const s = (d % 2 === 0 ? sliceVal + 1 : sliceVal) * step;
        const [nx, ny, nz] = VOX_NORMALS[d];

        if (d === 0) {
          buf.pos.push(s, v0, u1, s, v0, u0, s, v1, u0, s, v1, u1);
        } else if (d === 1) {
          buf.pos.push(s, v0, u0, s, v0, u1, s, v1, u1, s, v1, u0);
        } else if (d === 2) {
          buf.pos.push(u0, s, v1, u1, s, v1, u1, s, v0, u0, s, v0);
        } else if (d === 3) {
          buf.pos.push(u0, s, v0, u1, s, v0, u1, s, v1, u0, s, v1);
        } else if (d === 4) {
          buf.pos.push(u0, v0, s, u1, v0, s, u1, v1, s, u0, v1, s);
        } else {
          buf.pos.push(u1, v0, s, u0, v0, s, u0, v1, s, u1, v1, s);
        }
        buf.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
        buf.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }

      for (let d = 0; d < 6; d++) {
        dirSlices[d].forEach((list, sliceVal) => {
          let minU = Infinity;
          let maxU = -Infinity;
          let minV = Infinity;
          let maxV = -Infinity;
          for (let i = 0; i < list.length; i += 3) {
            const u = list[i];
            const v = list[i + 1];
            if (u < minU) minU = u;
            if (u > maxU) maxU = u;
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
          const width = maxU - minU + 1;
          const height = maxV - minV + 1;
          const mask = new Int32Array(width * height);
          for (let i = 0; i < list.length; i += 3) {
            mask[(list[i + 1] - minV) * width + (list[i] - minU)] = list[i + 2];
          }
          for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
              const idx = row * width + col;
              const bId = mask[idx];
              if (!bId) continue;
              let w = 1;
              while (col + w < width && mask[idx + w] === bId) w++;
              let h = 1;
              outer: while (row + h < height) {
                const rOff = (row + h) * width + col;
                for (let k = 0; k < w; k++) {
                  if (mask[rOff + k] !== bId) break outer;
                }
                h++;
              }
              for (let dy = 0; dy < h; dy++) {
                const rOff = (row + dy) * width + col;
                for (let dx = 0; dx < w; dx++) mask[rOff + dx] = 0;
              }
              emitQuad(bId, d, sliceVal, minU + col, minV + row, w, h);
            }
          }
        });
      }

      for (let i = 1; i < buckets.length; i++) {
        const b = buckets[i];
        const buf = bucketBuffers[i];
        if (!b || !buf || buf.pos.length === 0) continue;
        const geo = new THREE.BufferGeometry();
        const vCount = buf.pos.length / 3;
        const IndexArr = vCount > 65535 ? Uint32Array : Uint16Array;
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(buf.norm), 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
        geo.setIndex(new THREE.BufferAttribute(new IndexArr(buf.idx), 1));
        const useUvCfg = (b.skinRole === "blade" || b.skinRole === "edge") ? uvConfig : null;
        applyWeaponPlanarUVsToGeometry(geo, useUvCfg);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, b.material);
        if (b.skinRole) mesh.userData.skinRole = b.skinRole;
        group.add(mesh);
      }
      return group;
    }

    return {
      step,
      setCell,
      fillBox,
      carveBox,
      fillBounds,
      fillRotatedBox,
      fillCylinder,
      carveCylinder,
      fillTorus,
      fillSweptCurve,
      fillBladeArc,
      buildIntoGroup
    };
  }

  function buildArticulatedVoxelFinger(size, len1, len2, bend1, bend2, mat, tipMat, len3 = null, bend3 = null, isThumb = false) {
    // Full human anatomical 4-bone skeletal chain:
    // root -> cmc (3-DOF palm arch / opposable thumb saddle) -> mcp (2-DOF flex + splay + twist) -> pip (flex + micro-z) -> dip (flex) -> tip
    const segLen1 = len1 * 0.72;
    const segLen2 = len2 * 0.68;
    const segLen3 = len3 !== null ? len3 : Math.max(0.011, len2 * 0.56);
    const b3 = bend3 !== null ? bend3 : bend2 * 0.75;

    const root = new THREE.Group();
    const cmc = new THREE.Group();
    if (isThumb) {
      const meta = new THREE.Mesh(new THREE.BoxGeometry(size * 1.15, size * 1.05, size * 1.15), mat);
      meta.position.set(0, 0, size * 0.25);
      cmc.add(meta);
    }

    const mcp = new THREE.Group();
    mcp.rotation.x = bend1;
    const k1 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.12, size * 1.12, size * 1.12), mat);
    mcp.add(k1);
    const seg1 = new THREE.Mesh(new THREE.BoxGeometry(size, size, segLen1), mat);
    seg1.position.set(0, 0, -segLen1 / 2);
    mcp.add(seg1);

    const pip = new THREE.Group();
    pip.position.set(0, 0, -segLen1);
    pip.rotation.x = bend2;
    const k2 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 1.02, size * 1.02), mat);
    pip.add(k2);
    const seg2 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.94, size * 0.94, segLen2), mat);
    seg2.position.set(0, 0, -segLen2 / 2);
    pip.add(seg2);

    const dip = new THREE.Group();
    dip.position.set(0, 0, -segLen2);
    dip.rotation.x = b3;
    const k3 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.92, size * 0.92, size * 0.92), tipMat || mat);
    dip.add(k3);
    const seg3 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.84, size * 0.84, segLen3), tipMat || mat);
    seg3.position.set(0, 0, -segLen3 / 2);
    dip.add(seg3);

    const tip = new THREE.Group();
    tip.position.set(0, 0, -segLen3);
    dip.add(tip);

    pip.add(dip);
    mcp.add(pip);
    cmc.add(mcp);
    root.add(cmc);

    return {
      root,
      cmc,
      mcp,
      pip,
      dip,
      tip,
      isThumb,
      restPos: [0, 0, 0],
      restRot: [0, 0, 0],
      restBends: [bend1, bend2, b3]
    };
  }

  function snapshotFingerRest(finger) {
    finger.restPos = [finger.root.position.x, finger.root.position.y, finger.root.position.z];
    finger.restRot = [finger.root.rotation.x, finger.root.rotation.y, finger.root.rotation.z];
    return finger;
  }

  function buildFirstPersonHands() {
    const root = new THREE.Group();
    const fabricTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "rgba(0,0,0,0.12)";
      g.fillRect(0, 0, 6, 4);
      g.fillRect(8, 4, 8, 4);
      g.fillRect(2, 10, 6, 5);
      g.fillRect(10, 12, 6, 4);
      g.fillStyle = "rgba(255,255,255,0.10)";
      g.fillRect(6, 0, 4, 4);
      g.fillRect(0, 6, 4, 4);
      g.fillRect(8, 8, 4, 4);
      g.fillRect(12, 2, 4, 4);
      g.fillStyle = "rgba(0,0,0,0.22)";
      g.fillRect(0, s - 2, s, 2);
    }, 1, 2, 16);

    const gloveTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#22272f";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#171a20";
      for (let y = 0; y < s; y += 4) g.fillRect(0, y, s, 1);
      g.fillStyle = "#323946";
      g.fillRect(2, 2, 12, 3);
    }, 1, 1, 16);

    const skinMat = new THREE.MeshLambertMaterial({ color: 0xc28966 });
    const sleeveMat = new THREE.MeshLambertMaterial({ color: 0x1e3a5f, map: fabricTex });
    const gloveMat = new THREE.MeshLambertMaterial({ color: 0x282f38, map: gloveTex });
    const armorMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const cuffMat = new THREE.MeshLambertMaterial({ color: 0x13171d });
    const watchFaceMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // ------------------------------------------------------------------
    // RIGHT HAND (Static merged palm + 5 live 3-joint skeletal fingers)
    // ------------------------------------------------------------------
    const rightHand = new THREE.Group();
    const rightPalmGroup = new THREE.Group();
    addVox(rightPalmGroup, 0.026, 0.052, 0.068, 0.018, 0.001, 0.004, gloveMat); // Main palm
    addVox(rightPalmGroup, 0.018, 0.044, 0.048, 0.027, 0.002, 0.0, armorMat); // Hard dorsal knuckle armor plate
    addVox(rightPalmGroup, 0.022, 0.040, 0.036, 0.018, -0.006, 0.022, gloveMat); // Sleek wrist heel cap (cuff now lives on rolling forearm collar!)
    mergeGroupChildrenByMaterial(rightPalmGroup);
    rightHand.add(rightPalmGroup);

    const rIdx = buildArticulatedVoxelFinger(0.015, 0.032, 0.024, -0.06, -0.34, gloveMat, skinMat, 0.018, -0.24, false);
    rIdx.root.position.set(0.016, 0.015, -0.024);
    rIdx.root.rotation.y = 0.28;
    rightHand.add(snapshotFingerRest(rIdx).root);

    const rGripNames = ["middle", "ring", "pinky"];
    const rightFingers = { index: rIdx };
    [0, 1, 2].forEach((i) => {
      const lenScale = 1 - i * 0.08;
      const f = buildArticulatedVoxelFinger(0.0145 - i * 0.0006, 0.031 * lenScale, 0.024 * lenScale, 0.05, 0.24, gloveMat, skinMat, 0.016 * lenScale, 0.18, false);
      f.root.position.set(0.017, 0.002 - i * 0.013, -0.022 + i * 0.004);
      f.root.rotation.y = Math.PI * 0.42;
      f.root.rotation.z = -0.15;
      rightHand.add(snapshotFingerRest(f).root);
      rightFingers[rGripNames[i]] = f;
    });

    const rThumb = buildArticulatedVoxelFinger(0.016, 0.028, 0.022, -0.25, -0.45, gloveMat, skinMat, 0.016, -0.22, true);
    rThumb.root.position.set(0.013, 0.022, 0.01);
    rThumb.root.rotation.y = 0.72;
    rThumb.root.rotation.z = 0.25;
    rightHand.add(snapshotFingerRest(rThumb).root);
    rightFingers.thumb = rThumb;

    // ------------------------------------------------------------------
    // LEFT HAND (Static merged palm + 5 live 3-joint skeletal fingers + Watch Cuff)
    // ------------------------------------------------------------------
    const leftHand = new THREE.Group();
    const leftSupportGroup = new THREE.Group();
    leftHand.add(leftSupportGroup);

    const leftPalmGroup = new THREE.Group();
    addVox(leftPalmGroup, 0.058, 0.026, 0.066, 0, -0.018, 0.004, gloveMat);
    addVox(leftPalmGroup, 0.048, 0.014, 0.046, 0, -0.031, 0.005, armorMat);
    addVox(leftPalmGroup, 0.046, 0.022, 0.036, 0, -0.018, 0.024, gloveMat); // Sleek wrist heel cap (cuff lives on rolling forearm collar!)
    mergeGroupChildrenByMaterial(leftPalmGroup);
    leftSupportGroup.add(leftPalmGroup);

    const lNames = ["index", "middle", "ring", "pinky"];
    const leftFingers = {};
    for (let i = 0; i < 4; i++) {
      const lenScale = i === 0 ? 0.96 : (i === 1 ? 1.04 : (i === 2 ? 0.95 : 0.80));
      const f = buildArticulatedVoxelFinger(0.014 - i * 0.0004, 0.032 * lenScale, 0.024 * lenScale, 0.35, 0.55, gloveMat, skinMat, 0.016 * lenScale, 0.35);
      f.root.position.set(-0.026, -0.012, -0.024 + i * 0.014);
      f.root.rotation.y = -Math.PI * 0.45;
      f.root.rotation.x = 0.9;
      leftSupportGroup.add(snapshotFingerRest(f).root);
      leftFingers[lNames[i]] = f;
    }
    const lThumb = buildArticulatedVoxelFinger(0.0155, 0.028, 0.022, 0.25, 0.45, gloveMat, skinMat, 0.016, 0.28, true);
    lThumb.root.position.set(0.024, -0.010, 0.012);
    lThumb.root.rotation.y = -0.75;
    lThumb.root.rotation.x = 0.65;
    leftSupportGroup.add(snapshotFingerRest(lThumb).root);
    leftFingers.thumb = lThumb;

    // Flip-open voxel lighter attached to left hand (visible only during Molotov ignition!)
    const lighterGroup = new THREE.Group();
    const lighterBodyMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
    const lighterSteelMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
    const lighterFlameOuterMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.92, depthWrite: false });
    const lighterFlameInnerMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.96, depthWrite: false });
    const lBody = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.044, 0.014), lighterBodyMat);
    const lLid = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.022, 0.014), lighterSteelMat);
    lLid.position.set(-0.013, 0.028, 0);
    lLid.rotation.z = 0.85;
    const lWheel = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.009), lighterSteelMat);
    lWheel.position.set(0.006, 0.025, 0);
    const lChimney = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.011, 0.010), lighterSteelMat);
    lChimney.position.set(-0.001, 0.026, 0);
    const lighterFlame = new THREE.Group();
    lighterFlame.position.set(-0.001, 0.038, 0);
    const lfOuter = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.018, 0.009), lighterFlameOuterMat);
    const lfTip = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.008, 0.005), lighterFlameOuterMat);
    lfTip.position.y = 0.011;
    const lfInner = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.010, 0.005), lighterFlameInnerMat);
    lfInner.position.y = -0.003;
    lighterFlame.add(lfOuter, lfTip, lfInner);
    lighterFlame.visible = false;
    lighterGroup.add(lBody, lLid, lWheel, lChimney, lighterFlame);
    lighterGroup.position.set(-0.028, 0.022, -0.030);
    lighterGroup.rotation.set(0, 0, Math.PI * 0.5);
    lighterGroup.visible = false;
    leftSupportGroup.add(lighterGroup);

    // ------------------------------------------------------------------
    // Continuous Two-Bone Voxel Arm Chains (Chunky Pixel Forearm + Elbow + Sleeve)
    // ------------------------------------------------------------------
    const armLimbsGroup = new THREE.Group();
    const foreGeo = new THREE.BoxGeometry(0.072, 1.0, 0.072);
    foreGeo.translate(0, 0.5, 0);
    const wristCollarGeo = new THREE.BoxGeometry(0.075, 0.018, 0.075);
    wristCollarGeo.translate(0, 0.009, 0);
    const wristCapGeo = new THREE.BoxGeometry(0.052, 0.022, 0.056);
    wristCapGeo.translate(0, -0.002, 0);
    const upGeo = new THREE.BoxGeometry(0.090, 1.0, 0.090);
    upGeo.translate(0, 0.5, 0);
    const jointGeo = new THREE.BoxGeometry(0.064, 0.064, 0.064);

    const makeArmChain = () => {
      const wristCollar = new THREE.Mesh(wristCollarGeo, cuffMat);
      const wristCap = new THREE.Mesh(wristCapGeo, gloveMat);
      const forearm = new THREE.Mesh(foreGeo, sleeveMat);
      const elbow = new THREE.Mesh(jointGeo, sleeveMat);
      const upperArm = new THREE.Mesh(upGeo, sleeveMat);
      armLimbsGroup.add(wristCollar, wristCap, forearm, elbow, upperArm);
      return { wristCollar, wristCap, forearm, elbow, upperArm };
    };

    const rightChain = makeArmChain();
    const leftChain = makeArmChain();

    root.userData = {
      rightHand,
      leftHand,
      leftSupportGroup,
      rightFingers,
      leftFingers,
      armLimbsGroup,
      rightChain,
      leftChain,
      rightWristSocket: new THREE.Vector3(0.017, -0.005, 0.038),
      leftWristSocket: new THREE.Vector3(0, -0.018, 0.038),
      sleeveMat,
      gloveMat,
      armorMat,
      lighterGroup,
      lighterFlame
    };
    return root;
  }

  function solveTwoBoneArm(chain, wristPos, shoulderPos, poleHint, handWorldQuat = null) {
    const L1 = 0.275;
    const L2 = 0.305;
    _armVecA.subVectors(shoulderPos, wristPos);
    let dist = _armVecA.length();
    const maxReach = L1 + L2 - 0.008;
    const minReach = 0.08;
    let stretchUpper = 1.0;
    if (dist > maxReach) {
      stretchUpper = dist / maxReach;
      dist = maxReach;
    } else if (dist < minReach) {
      dist = minReach;
    }
    const dir = _armVecB.copy(_armVecA).normalize();
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0.0001, L1 * L1 - a * a));

    _armVecC.copy(poleHint).addScaledVector(dir, -poleHint.dot(dir));
    if (_armVecC.lengthSq() < 1e-5) _armVecC.set(0, -1, 0);
    else _armVecC.normalize();

    const elbowPos = _armVecD.copy(wristPos).addScaledVector(dir, a).addScaledVector(_armVecC, h);

    _armVecE.subVectors(elbowPos, wristPos);
    const foreLen = Math.max(0.02, _armVecE.length());
    _armVecE.multiplyScalar(1 / foreLen);
    _armBaseQuat.setFromUnitVectors(_armUp, _armVecE);

    // Swing-twist pronation/supination roll alignment: forearm twists smoothly 72% along bone axis toward hand,
    // wrist collar matches 92% — eliminating broken/twisted cuff seams completely.
    if (handWorldQuat) {
      _armHandBack.set(1, 0, 0).applyQuaternion(handWorldQuat);
      _armXAxis.copy(_armHandBack).addScaledVector(_armVecE, -_armHandBack.dot(_armVecE));
      if (_armXAxis.lengthSq() < 1e-4) {
        _armHandUp.set(0, 1, 0).applyQuaternion(handWorldQuat);
        _armXAxis.copy(_armHandUp).addScaledVector(_armVecE, -_armHandUp.dot(_armVecE));
      }
      if (_armXAxis.lengthSq() >= 1e-4) {
        _armXAxis.normalize();
        _armZAxis.crossVectors(_armXAxis, _armVecE).normalize();
        _armBasisMat.makeBasis(_armXAxis, _armVecE, _armZAxis);
        _armTargetQuat.setFromRotationMatrix(_armBasisMat);
        chain.forearm.quaternion.slerpQuaternions(_armBaseQuat, _armTargetQuat, 0.72);
        if (chain.wristCollar) chain.wristCollar.quaternion.copy(chain.forearm.quaternion);
        if (chain.wristCap) chain.wristCap.quaternion.copy(chain.forearm.quaternion);
      } else {
        chain.forearm.quaternion.copy(_armBaseQuat);
        if (chain.wristCollar) chain.wristCollar.quaternion.copy(_armBaseQuat);
        if (chain.wristCap) chain.wristCap.quaternion.copy(_armBaseQuat);
      }
    } else {
      chain.forearm.quaternion.copy(_armBaseQuat);
      if (chain.wristCollar) chain.wristCollar.quaternion.copy(_armBaseQuat);
      if (chain.wristCap) chain.wristCap.quaternion.copy(_armBaseQuat);
    }

    chain.forearm.position.copy(wristPos);
    chain.forearm.scale.set(1, foreLen, 1);
    if (chain.wristCollar) {
      chain.wristCollar.position.copy(wristPos);
      chain.wristCollar.visible = chain.forearm.visible;
    }
    if (chain.wristCap) {
      chain.wristCap.position.copy(wristPos);
      chain.wristCap.visible = chain.forearm.visible;
    }

    chain.elbow.position.copy(elbowPos);
    chain.elbow.quaternion.copy(chain.forearm.quaternion);

    _armVecE.subVectors(shoulderPos, elbowPos);
    const upLen = Math.max(0.02, _armVecE.length()) * stretchUpper;
    _armVecE.normalize();
    chain.upperArm.position.copy(elbowPos);
    chain.upperArm.quaternion.setFromUnitVectors(_armUp, _armVecE);
    chain.upperArm.scale.set(1, upLen / stretchUpper, 1);
  }

  function updateHandsTeamStyle(team) {
    if (!handsRig || state.appliedHandsTeam === team) return;
    state.appliedHandsTeam = team;
    const { sleeveMat, gloveMat, armorMat } = handsRig.userData;
    if (team === "red") {
      sleeveMat.color.setHex(0x9a6442);
      gloveMat.color.setHex(0x3a2419);
      armorMat.color.setHex(0xc2410c);
    } else {
      sleeveMat.color.setHex(0x1e3a5f);
      gloveMat.color.setHex(0x282f38);
      armorMat.color.setHex(0x3b82f6);
    }
  }

  // ------------------------------------------------------------------------
  // High-Detail Multi-Voxel Weapon Models (Pure Pixel-Block Craftsmanship!)
  // ------------------------------------------------------------------------
  function getBaseWeaponMaterials() {
    if (baseWeaponMatCache.ready) return baseWeaponMatCache;
    const surf = getSharedSurfaceTextures();
    const metalTex = makeSkinTexture((g, s) => {
      const grad = g.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, "#47515e");
      grad.addColorStop(0.5, "#3a424e");
      grad.addColorStop(1, "#2f3640");
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      drawBrushedMetalGrain(g, s, 0.09);
      drawAnodizedSpeckle(g, s, 0.04);
    }, 2, 1, 256);

    function makeWoodGrainTex(baseHex, midHex, darkHex) {
      return makeSkinTexture((g, s) => {
        g.fillStyle = baseHex;
        g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 3) {
          const seed = (y * 1597334677) >>> 0;
          g.fillStyle = (seed % 3 === 0) ? darkHex : midHex;
          g.globalAlpha = 0.25 + ((seed >>> 4) % 40) / 100;
          g.fillRect(0, y, s, 2);
        }
        g.globalAlpha = 1.0;
        g.strokeStyle = "rgba(52, 24, 8, 0.36)";
        g.lineWidth = 1.8;
        for (let i = 0; i < 16; i++) {
          const y0 = i * 16;
          g.beginPath();
          g.moveTo(0, y0);
          g.bezierCurveTo(s * 0.32, y0 - 9, s * 0.68, y0 + 9, s, y0);
          g.stroke();
        }
        drawAnodizedSpeckle(g, s, 0.03);
      }, 2, 1, 256);
    }

    const woodTex = makeWoodGrainTex("#935629", "#a66230", "#6e3c18");
    const woodLightTex = makeWoodGrainTex("#b26d38", "#c27b44", "#8a4e22");

    baseWeaponMatCache.gunMetal = new THREE.MeshPhongMaterial({ color: 0xffffff, map: metalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: 30, specular: 0x64748b });
    baseWeaponMatCache.mattePolymer = new THREE.MeshPhongMaterial({ color: 0x3a414d, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.0022, shininess: 14, specular: 0x2b3340 });
    baseWeaponMatCache.steelMat = new THREE.MeshPhongMaterial({ color: 0xa8b2bf, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: 44, specular: 0x94a3b8 });
    baseWeaponMatCache.chromeMat = new THREE.MeshPhongMaterial({ color: 0xe2eaf2, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0008, shininess: 76, specular: 0xffffff });
    baseWeaponMatCache.knifeBladeMat = new THREE.MeshPhongMaterial({ color: 0x8e9bab, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0008, shininess: 62, specular: 0xcbd5e1 });
    baseWeaponMatCache.knifeEdgeMat = new THREE.MeshPhongMaterial({ color: 0xdbe4ef, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0005, shininess: 88, specular: 0xffffff });
    baseWeaponMatCache.walnutMat = new THREE.MeshPhongMaterial({ color: 0xffffff, map: woodTex, bumpMap: surf.woodBumpTex, bumpScale: 0.0016, shininess: 15, specular: 0x452b18 });
    baseWeaponMatCache.walnutLightMat = new THREE.MeshPhongMaterial({ color: 0xffffff, map: woodLightTex, bumpMap: surf.woodBumpTex, bumpScale: 0.0015, shininess: 18, specular: 0x4e311c });
    baseWeaponMatCache.oliveMat = new THREE.MeshPhongMaterial({ color: 0x465e41, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.0020, shininess: 14, specular: 0x263423 });
    baseWeaponMatCache.lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    baseWeaponMatCache.glowGreen = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    baseWeaponMatCache.glowOrange = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    baseWeaponMatCache.glowCyan = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });
    baseWeaponMatCache.heGreenMat = new THREE.MeshPhongMaterial({ color: 0x466b17, map: surf.polymerColorTex, bumpMap: surf.polymerBumpTex, bumpScale: 0.0020, shininess: 14, specular: 0x2c3e14 });
    baseWeaponMatCache.smokeGreyMat = new THREE.MeshPhongMaterial({ color: 0x64748b, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0012, shininess: 22, specular: 0x475569 });
    baseWeaponMatCache.flashSilverMat = new THREE.MeshPhongMaterial({ color: 0xcbd5e1, map: surf.accentMetalTex, bumpMap: surf.metalBumpTex, bumpScale: 0.0010, shininess: 56, specular: 0xffffff });
    baseWeaponMatCache.shellRedMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    baseWeaponMatCache.yellowPinMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    baseWeaponMatCache.smokeBandMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    baseWeaponMatCache.flashRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    baseWeaponMatCache.flashCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const bumpEnabled = getQualityProfile().bumpEnabled;
    Object.values(baseWeaponMatCache).forEach((m) => applyBumpModeToMaterial(m, bumpEnabled));
    baseWeaponMatCache.ready = true;
    return baseWeaponMatCache;
  }

  function buildWeaponModel(id) {
    const root = new THREE.Group();
    const {
      gunMetal, mattePolymer, steelMat, chromeMat, knifeBladeMat, knifeEdgeMat, walnutMat, walnutLightMat,
      oliveMat, lensMat, glowGreen, glowOrange, glowCyan, heGreenMat,
      smokeGreyMat, flashSilverMat, shellRedMat, yellowPinMat, smokeBandMat,
      flashRedMat, flashCyanMat
    } = getBaseWeaponMaterials();

    const addBox = addVox;
    let magGroup = new THREE.Group();
    let boltPart = null;
    let slidePart = null;
    let pumpPart = null;
    let handleA = null;
    let handleB = null;
    let bladePivot = null;
    let spinPivot = null;
    let drumPivot = null;
    let arcSpinPart = null;
    let extraStaticGroups = [];
    let usesVoxelGrid = false;
    let muzzlePos = [0, 0.1, -0.78];
    let ejectPos = [0.026, 0.095, -0.04];

    if (id === "ak47") {
      // High-Density 3mm Micro-Voxel AK-47 (sculpted dust cover, vented handguard, cylindrical barrel/gas tube, curved banana mag)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Lower stamped receiver + chamfered belly + magwell lip
      g.fillBox(0, 0.068, -0.04, 0.048, 0.046, 0.34, gunMetal, "primary");
      g.fillBox(0, 0.072, -0.04, 0.052, 0.036, 0.334, gunMetal, "primary");
      g.fillBox(0, 0.046, -0.095, 0.048, 0.016, 0.088, gunMetal, "primary");
      g.carveBox(0, 0.044, -0.095, 0.032, 0.018, 0.068);
      // Stepped/rounded stamped dust cover with 5 stamped ribs + takedown button
      g.fillBox(0, 0.101, -0.025, 0.046, 0.022, 0.295, mattePolymer, "primary");
      g.fillBox(0, 0.114, -0.025, 0.040, 0.012, 0.285, gunMetal, "primary");
      g.fillBox(0, 0.121, -0.025, 0.032, 0.008, 0.270, gunMetal, "primary");
      for (let i = 0; i < 5; i++) {
        g.fillBox(0, 0.125, -0.105 + i * 0.042, 0.034, 0.004, 0.012, gunMetal, "accent");
      }
      g.fillBox(0, 0.105, 0.132, 0.014, 0.012, 0.012, steelMat);
      // Ejection port recess, receiver rivets & fire selector lever
      g.carveBox(0.020, 0.095, -0.042, 0.016, 0.022, 0.092);
      g.fillBox(0.012, 0.094, -0.042, 0.006, 0.018, 0.088, steelMat);
      g.fillBox(0.027, 0.072, -0.010, 0.005, 0.012, 0.054, mattePolymer);
      g.fillBox(0.027, 0.075, 0.016, 0.007, 0.014, 0.012, steelMat);
      g.fillBox(0, 0.072, -0.18, 0.054, 0.006, 0.006, gunMetal);
      g.fillBox(0, 0.064, 0.105, 0.054, 0.006, 0.006, gunMetal);

      // Ergonomic Swept Wooden Buttstock + Steel Buttplate + Sling Swivel
      g.fillSweptCurve([
        { x: 0, y: 0.072, z: 0.128, w: 0.040, h: 0.048, d: 0.012, chamfer: true },
        { x: 0, y: 0.062, z: 0.195, w: 0.040, h: 0.058, d: 0.012, chamfer: true },
        { x: 0, y: 0.048, z: 0.275, w: 0.042, h: 0.072, d: 0.012, chamfer: true },
        { x: 0, y: 0.036, z: 0.352, w: 0.044, h: 0.086, d: 0.012, chamfer: true }
      ], walnutMat, "secondary");
      g.fillBox(0, 0.036, 0.360, 0.044, 0.086, 0.012, gunMetal);
      g.fillBox(0, -0.009, 0.315, 0.012, 0.014, 0.020, gunMetal);
      g.carveBox(0, -0.011, 0.315, 0.016, 0.006, 0.010);

      // Contoured Slanted Wooden Pistol Grip + Trigger Guard + Curved Trigger + Mag Catch
      g.fillSweptCurve([
        { x: 0, y: 0.044, z: 0.048, w: 0.028, h: 0.012, d: 0.038, rx: -0.34, chamfer: true },
        { x: 0, y: 0.008, z: 0.062, w: 0.032, h: 0.012, d: 0.042, rx: -0.34, chamfer: true },
        { x: 0, y: -0.030, z: 0.076, w: 0.030, h: 0.012, d: 0.042, rx: -0.34, chamfer: true }
      ], walnutLightMat, "secondary");
      g.fillBox(0, 0.045, 0.048, 0.032, 0.008, 0.040, gunMetal);
      g.fillRotatedBox(0, -0.034, 0.077, 0.031, 0.007, 0.042, -0.34, 0, 0, gunMetal);
      g.fillBox(0, 0.020, 0.006, 0.014, 0.006, 0.078, gunMetal);
      g.fillBox(0, 0.033, -0.032, 0.012, 0.028, 0.009, gunMetal);
      g.fillRotatedBox(0, 0.035, 0.005, 0.006, 0.022, 0.008, 0.25, 0, 0, steelMat);
      g.fillRotatedBox(0, 0.034, -0.046, 0.012, 0.018, 0.008, -0.25, 0, 0, steelMat);

      // Sculpted Wooden Handguard with Recessed Cooling Slots + Barrel Retainers
      g.fillBox(0, 0.066, -0.31, 0.048, 0.036, 0.20, walnutMat, "primary");
      g.fillBox(0, 0.056, -0.31, 0.038, 0.022, 0.194, walnutMat, "primary");
      g.fillCylinder("z", 0, 0.098, -0.40, -0.215, 0.021, walnutLightMat, "accent");
      g.carveBox(0, 0.080, -0.31, 0.032, 0.020, 0.205);
      for (let i = 0; i < 3; i++) {
        const vz = -0.255 - i * 0.052;
        g.carveBox(-0.022, 0.070, vz, 0.009, 0.009, 0.028);
        g.carveBox(0.022, 0.070, vz, 0.009, 0.009, 0.028);
      }
      g.fillBox(0, 0.076, -0.215, 0.050, 0.042, 0.014, gunMetal);
      g.fillBox(0, 0.078, -0.412, 0.048, 0.040, 0.014, gunMetal);

      // Cylindrical Gas Tube + Angled Gas Block + Cylindrical Barrel + Cleaning Rod + Slant Brake
      g.fillCylinder("z", 0, 0.112, -0.435, -0.195, 0.011, gunMetal);
      g.fillRotatedBox(0, 0.099, -0.428, 0.026, 0.040, 0.026, 0.42, 0, 0, gunMetal);
      g.fillCylinder("z", 0, 0.088, -0.755, -0.405, 0.011, gunMetal);
      g.fillCylinder("z", 0, 0.068, -0.680, -0.415, 0.0038, steelMat);
      g.fillCylinder("z", 0, 0.088, -0.796, -0.752, 0.014, gunMetal, "accent");
      g.carveCylinder("z", 0, 0.088, -0.805, -0.768, 0.006);
      g.fillRotatedBox(0, 0.102, -0.795, 0.034, 0.022, 0.020, -0.65, 0, 0, null);
      g.buildIntoGroup(root);

      // Reciprocating Charging Handle & Cylindrical Bolt Carrier
      boltPart = new THREE.Group();
      const boltGrid = createVoxelGrid(0.003);
      boltGrid.fillCylinder("z", 0.024, 0.096, -0.088, 0.002, 0.0085, chromeMat);
      boltGrid.fillBox(0.034, 0.097, -0.024, 0.022, 0.010, 0.012, chromeMat);
      boltGrid.fillBox(0.044, 0.098, -0.024, 0.010, 0.014, 0.015, chromeMat);
      boltGrid.buildIntoGroup(boltPart);
      root.add(boltPart);

      // Smooth Curved Banana Magazine with Full Chord & Stamped Side Ribs + Steel Baseplate
      const magGrid = createVoxelGrid(0.003);
      magGrid.fillSweptCurve([
        { x: 0, y: 0.050, z: -0.092, w: 0.030, h: 0.012, d: 0.054, rx: 0.04, chamfer: true },
        { x: 0, y: 0.010, z: -0.097, w: 0.031, h: 0.012, d: 0.055, rx: 0.14, chamfer: true },
        { x: 0, y: -0.032, z: -0.108, w: 0.031, h: 0.012, d: 0.055, rx: 0.25, chamfer: true },
        { x: 0, y: -0.072, z: -0.126, w: 0.031, h: 0.012, d: 0.055, rx: 0.36, chamfer: true },
        { x: 0, y: -0.108, z: -0.150, w: 0.031, h: 0.012, d: 0.055, rx: 0.46, chamfer: true }
      ], walnutMat, "secondary");
      magGrid.fillSweptCurve([
        { x: 0, y: 0.044, z: -0.092, w: 0.034, h: 0.010, d: 0.012, rx: 0.05 },
        { x: 0, y: 0.004, z: -0.098, w: 0.034, h: 0.010, d: 0.012, rx: 0.15 },
        { x: 0, y: -0.042, z: -0.112, w: 0.034, h: 0.010, d: 0.012, rx: 0.27 },
        { x: 0, y: -0.098, z: -0.144, w: 0.034, h: 0.010, d: 0.012, rx: 0.44 }
      ], walnutLightMat, "secondary");
      magGrid.fillRotatedBox(0, -0.113, -0.153, 0.034, 0.010, 0.058, 0.46, 0, 0, gunMetal, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);

      // Open-Notch Low-Profile AK-47 Rear Sight & Slim Hooded Front Sight (exact ADS sight picture)
      const sightGrid = createVoxelGrid(0.0025);
      sightGrid.fillBox(0, 0.124, -0.165, 0.028, 0.010, 0.032, gunMetal);
      sightGrid.fillBox(0, 0.129, -0.162, 0.020, 0.006, 0.022, steelMat);
      sightGrid.fillBox(0, 0.123, 0.030, 0.040, 0.008, 0.022, gunMetal);
      sightGrid.fillBox(-0.0175, 0.131, 0.030, 0.0045, 0.013, 0.018, gunMetal);
      sightGrid.fillBox(0.0175, 0.131, 0.030, 0.0045, 0.013, 0.018, gunMetal);
      sightGrid.fillCylinder("z", 0, 0.094, -0.694, -0.666, 0.014, gunMetal);
      sightGrid.fillBox(0, 0.106, -0.680, 0.024, 0.014, 0.024, gunMetal);
      sightGrid.fillBox(-0.0145, 0.119, -0.680, 0.004, 0.019, 0.014, gunMetal);
      sightGrid.fillBox(0.0145, 0.119, -0.680, 0.004, 0.019, 0.014, gunMetal);
      sightGrid.fillBox(0, 0.120, -0.680, 0.0035, 0.015, 0.006, gunMetal);
      sightGrid.fillBox(0, 0.130, -0.680, 0.004, 0.006, 0.006, glowGreen);
      sightGrid.buildIntoGroup(root);
      muzzlePos = [0, 0.09, -0.82];
      ejectPos = [0.032, 0.098, -0.05];
    } else if (id === "m4a1") {
      // High-Density 3mm Micro-Voxel M4A1-S (chamfered AR-15 receiver, vented quad-rail, cylindrical suppressor, Crane stock)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Flat-top upper & lower receiver + flared hollow magwell + brass deflector + forward assist
      g.fillBox(0, 0.078, -0.05, 0.048, 0.054, 0.34, gunMetal, "primary");
      g.fillBox(0, 0.080, -0.05, 0.052, 0.042, 0.33, gunMetal, "primary");
      g.fillBox(0, 0.046, -0.100, 0.044, 0.024, 0.078, gunMetal, "primary");
      g.carveBox(0, 0.042, -0.100, 0.032, 0.026, 0.060);
      g.carveBox(0.021, 0.084, -0.04, 0.014, 0.022, 0.074);
      g.fillBox(0.028, 0.082, 0.025, 0.010, 0.018, 0.016, gunMetal);
      g.fillCylinder("z", 0.024, 0.078, 0.045, 0.095, 0.008, steelMat);
      g.fillBox(-0.026, 0.068, 0.045, 0.006, 0.014, 0.024, steelMat);
      // T-Latch charging handle
      g.fillBox(0, 0.104, 0.116, 0.038, 0.011, 0.026, mattePolymer);
      // Buffer tube + 3-Tier Crane Stock + ribbed buttpad
      g.fillCylinder("z", 0, 0.078, 0.11, 0.31, 0.017, gunMetal);
      g.fillSweptCurve([
        { x: 0, y: 0.074, z: 0.195, w: 0.036, h: 0.050, d: 0.012, chamfer: true },
        { x: 0, y: 0.058, z: 0.265, w: 0.044, h: 0.074, d: 0.012, chamfer: true },
        { x: 0, y: 0.050, z: 0.336, w: 0.046, h: 0.090, d: 0.012, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.050, 0.348, 0.046, 0.092, 0.016, gunMetal);
      g.carveBox(0, 0.030, 0.275, 0.050, 0.012, 0.055);
      // Contoured pistol grip + trigger guard + trigger
      g.fillSweptCurve([
        { x: 0, y: 0.046, z: 0.050, w: 0.028, h: 0.012, d: 0.038, rx: -0.30, chamfer: true },
        { x: 0, y: 0.008, z: 0.062, w: 0.032, h: 0.012, d: 0.042, rx: -0.30, chamfer: true },
        { x: 0, y: -0.030, z: 0.074, w: 0.030, h: 0.012, d: 0.042, rx: -0.30, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.020, 0.006, 0.014, 0.006, 0.078, gunMetal);
      g.fillBox(0, 0.034, -0.030, 0.012, 0.028, 0.010, gunMetal);
      g.fillRotatedBox(0, 0.036, 0.005, 0.006, 0.022, 0.008, 0.25, 0, 0, steelMat);
      // Top Picatinny Rail + Quad-Rail Handguard with cooling slots + Cylindrical Silencer
      g.fillBox(0, 0.107, -0.15, 0.030, 0.012, 0.44, mattePolymer);
      for (let i = 0; i < 11; i++) {
        g.fillBox(0, 0.114, 0.03 - i * 0.038, 0.032, 0.005, 0.014, steelMat, "accent");
      }
      g.fillCylinder("z", 0, 0.084, -0.43, -0.21, 0.026, mattePolymer, "primary");
      g.fillBox(0, 0.084, -0.32, 0.054, 0.020, 0.21, mattePolymer, "primary");
      g.fillBox(0, 0.084, -0.32, 0.020, 0.054, 0.21, mattePolymer, "primary");
      for (let i = 0; i < 6; i++) {
        const rz = -0.23 - i * 0.034;
        g.fillBox(0, 0.084, rz, 0.058, 0.012, 0.014, steelMat, "accent");
        g.carveBox(-0.022, 0.096, rz, 0.012, 0.008, 0.014);
        g.carveBox(0.022, 0.096, rz, 0.012, 0.008, 0.014);
      }
      g.fillCylinder("z", 0, 0.084, -0.745, -0.425, 0.022, gunMetal, "primary");
      g.fillCylinder("z", 0, 0.084, -0.455, -0.425, 0.024, steelMat, "accent");
      g.fillCylinder("z", 0, 0.084, -0.720, -0.695, 0.024, steelMat, "accent");
      g.fillCylinder("z", 0, 0.084, -0.758, -0.742, 0.016, mattePolymer);
      g.carveCylinder("z", 0, 0.084, -0.764, -0.725, 0.008);
      g.buildIntoGroup(root);

      boltPart = new THREE.Group();
      const boltGrid = createVoxelGrid(0.003);
      boltGrid.fillCylinder("z", 0.021, 0.084, -0.074, -0.006, 0.009, chromeMat);
      boltGrid.buildIntoGroup(boltPart);
      root.add(boltPart);

      const magGrid = createVoxelGrid(0.003);
      magGrid.fillSweptCurve([
        { x: 0, y: 0.048, z: -0.100, w: 0.030, h: 0.012, d: 0.058, rx: 0.0, chamfer: true },
        { x: 0, y: -0.005, z: -0.101, w: 0.031, h: 0.012, d: 0.058, rx: 0.05, chamfer: true },
        { x: 0, y: -0.068, z: -0.110, w: 0.031, h: 0.012, d: 0.058, rx: 0.11, chamfer: true }
      ], steelMat, "secondary");
      magGrid.fillRotatedBox(0, -0.075, -0.112, 0.036, 0.014, 0.062, 0.11, 0, 0, mattePolymer, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);

      const sightGrid = createVoxelGrid(0.0025);
      sightGrid.fillBox(0, 0.119, 0.030, 0.038, 0.008, 0.022, gunMetal);
      sightGrid.fillBox(-0.0175, 0.127, 0.030, 0.0045, 0.013, 0.018, gunMetal);
      sightGrid.fillBox(0.0175, 0.127, 0.030, 0.0045, 0.013, 0.018, gunMetal);
      sightGrid.fillBox(0, 0.114, -0.380, 0.032, 0.009, 0.020, gunMetal);
      sightGrid.fillBox(-0.015, 0.124, -0.380, 0.004, 0.014, 0.012, gunMetal);
      sightGrid.fillBox(0.015, 0.124, -0.380, 0.004, 0.014, 0.012, gunMetal);
      sightGrid.fillBox(0, 0.123, -0.380, 0.0035, 0.012, 0.006, gunMetal);
      sightGrid.fillBox(0, 0.132, -0.380, 0.004, 0.006, 0.006, glowGreen);
      sightGrid.buildIntoGroup(root);
      muzzlePos = [0, 0.085, -0.78];
      ejectPos = [0.03, 0.09, -0.04];
    } else if (id === "awp") {
      // High-Density 3mm Micro-Voxel AWP (sculpted AI thumbhole chassis, cylindrical fluted barrel, tank brake, 10x optical scope)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // AI Chassis body + contoured forend + true sculpted thumbhole frame
      g.fillBox(0, 0.072, -0.13, 0.050, 0.058, 0.44, oliveMat, "primary");
      g.fillBox(0, 0.072, -0.13, 0.054, 0.044, 0.43, oliveMat, "primary");
      g.carveBox(0.022, 0.098, -0.03, 0.016, 0.018, 0.090);
      g.fillBox(0, 0.088, 0.21, 0.044, 0.028, 0.25, oliveMat, "primary");
      g.fillBox(0, 0.014, 0.20, 0.044, 0.022, 0.24, oliveMat, "primary");
      g.fillSweptCurve([
        { x: 0, y: 0.076, z: 0.092, w: 0.034, h: 0.014, d: 0.040, rx: -0.22, chamfer: true },
        { x: 0, y: 0.044, z: 0.100, w: 0.036, h: 0.014, d: 0.042, rx: -0.22, chamfer: true },
        { x: 0, y: 0.014, z: 0.108, w: 0.036, h: 0.014, d: 0.044, rx: -0.22, chamfer: true }
      ], oliveMat, "primary");
      g.fillBox(0, 0.054, 0.325, 0.046, 0.092, 0.032, oliveMat, "primary");
      g.fillBox(0, 0.112, 0.21, 0.044, 0.022, 0.125, mattePolymer, "accent");
      g.fillBox(0, 0.054, 0.346, 0.048, 0.096, 0.020, gunMetal);
      // Trigger guard & trigger
      g.fillBox(0, 0.020, 0.040, 0.016, 0.006, 0.074, oliveMat);
      g.fillBox(0, 0.032, 0.006, 0.014, 0.024, 0.010, oliveMat);
      g.fillRotatedBox(0, 0.032, 0.038, 0.006, 0.020, 0.008, 0.2, 0, 0, steelMat);
      // Heavy Stepped Cylindrical Sniper Barrel + Ported Tank Muzzle Brake + Bipod
      g.fillCylinder("z", 0, 0.104, -0.52, -0.33, 0.017, gunMetal);
      g.fillCylinder("z", 0, 0.104, -0.845, -0.515, 0.0135, gunMetal);
      g.fillBox(0, 0.104, -0.872, 0.046, 0.030, 0.066, steelMat, "accent");
      g.carveBox(0, 0.104, -0.858, 0.052, 0.016, 0.014);
      g.carveBox(0, 0.104, -0.884, 0.052, 0.016, 0.014);
      g.carveCylinder("z", 0, 0.104, -0.910, -0.845, 0.007);
      // Front bipod mount spigot + cylindrical legs + rubber feet
      g.fillBox(0, 0.068, -0.355, 0.052, 0.042, 0.044, gunMetal);
      g.fillBox(0, 0.054, -0.365, 0.064, 0.016, 0.022, steelMat);
      g.fillCylinder("z", -0.028, 0.054, -0.56, -0.36, 0.007, gunMetal);
      g.fillCylinder("z", 0.028, 0.054, -0.56, -0.36, 0.007, gunMetal);
      g.fillCylinder("z", -0.028, 0.054, -0.575, -0.555, 0.010, mattePolymer);
      g.fillCylinder("z", 0.028, 0.054, -0.575, -0.555, 0.010, mattePolymer);
      // Scope Rail + Dual Scope Rings + Stepped Cylindrical 10x Scope + Turrets + Blue Lens
      g.fillBox(0, 0.107, -0.105, 0.032, 0.012, 0.20, gunMetal);
      g.fillCylinder("z", 0, 0.148, -0.055, -0.025, 0.022, gunMetal);
      g.fillCylinder("z", 0, 0.148, -0.185, -0.155, 0.022, gunMetal);
      g.fillBox(0, 0.124, -0.04, 0.026, 0.026, 0.024, gunMetal);
      g.fillBox(0, 0.124, -0.17, 0.026, 0.026, 0.024, gunMetal);
      g.fillCylinder("z", 0, 0.148, -0.22, 0.02, 0.018, gunMetal, "secondary");
      g.fillCylinder("z", 0, 0.148, -0.295, -0.215, 0.025, gunMetal, "accent", { endRadius: 0.019 });
      g.carveCylinder("z", 0, 0.148, -0.300, -0.280, 0.021);
      g.fillCylinder("z", 0, 0.148, 0.015, 0.082, 0.022, mattePolymer);
      g.fillCylinder("z", 0, 0.148, 0.078, 0.086, 0.018, lensMat);
      g.fillCylinder("y", 0, -0.10, 0.164, 0.180, 0.010, steelMat);
      g.fillCylinder("x", 0.148, -0.10, 0.016, 0.030, 0.009, steelMat);
      g.buildIntoGroup(root);

      // Cylindrical Bolt Action Handle & Spherical Knob (aligned dead-center with receiver channel cutout)
      boltPart = new THREE.Group();
      boltPart.position.set(0.020, 0.098, -0.015);
      const boltGrid = createVoxelGrid(0.0025);
      boltGrid.fillCylinder("z", 0, 0, -0.065, 0.045, 0.009, chromeMat);
      boltGrid.fillCylinder("x", -0.003, 0.030, 0.006, 0.038, 0.0055, chromeMat);
      boltGrid.fillCylinder("z", 0.042, -0.006, 0.021, 0.039, 0.0105, gunMetal);
      boltGrid.buildIntoGroup(boltPart);
      root.add(boltPart);

      const magGrid = createVoxelGrid(0.003);
      magGrid.fillBox(0, 0.012, -0.12, 0.034, 0.082, 0.086, mattePolymer, "secondary");
      magGrid.fillBox(0, -0.033, -0.12, 0.038, 0.012, 0.092, steelMat, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);
      muzzlePos = [0, 0.105, -0.92];
      ejectPos = [0.032, 0.11, -0.04];
    } else if (id === "mp9") {
      // High-Density 3mm Micro-Voxel MP9 SMG (chamfered polymer shell, cylindrical suppressor/shroud, dual-wire stock, slanted stick mag)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      g.fillBox(0, 0.078, -0.05, 0.048, 0.062, 0.28, mattePolymer, "primary");
      g.fillBox(0, 0.078, -0.05, 0.052, 0.048, 0.272, mattePolymer, "primary");
      g.fillBox(0, 0.117, -0.05, 0.044, 0.020, 0.24, gunMetal, "accent");
      for (let i = 0; i < 6; i++) {
        g.fillBox(0, 0.127, 0.025 - i * 0.032, 0.026, 0.004, 0.012, steelMat, "accent");
      }
      g.carveBox(0.020, 0.094, -0.04, 0.014, 0.018, 0.056);
      // Angled grip & integrated vertical foregrip
      g.fillSweptCurve([
        { x: 0, y: 0.046, z: 0.036, w: 0.030, h: 0.012, d: 0.038, rx: -0.22, chamfer: true },
        { x: 0, y: 0.006, z: 0.045, w: 0.034, h: 0.012, d: 0.042, rx: -0.22, chamfer: true },
        { x: 0, y: -0.036, z: 0.055, w: 0.032, h: 0.012, d: 0.042, rx: -0.22, chamfer: true }
      ], gunMetal, "secondary");
      g.fillBox(0, 0.024, -0.012, 0.014, 0.006, 0.058, mattePolymer);
      g.fillBox(0, 0.036, -0.038, 0.012, 0.024, 0.008, mattePolymer);
      g.fillRotatedBox(0, 0.036, -0.005, 0.006, 0.020, 0.007, 0.2, 0, 0, steelMat);
      g.fillSweptCurve([
        { x: 0, y: 0.048, z: -0.145, w: 0.026, h: 0.012, d: 0.030, rx: 0.15, chamfer: true },
        { x: 0, y: -0.018, z: -0.155, w: 0.026, h: 0.012, d: 0.030, rx: 0.15, chamfer: true }
      ], gunMetal, "secondary");
      // Folding dual-bar cylindrical wire stock
      g.fillBox(0.022, 0.081, 0.085, 0.018, 0.048, 0.026, mattePolymer);
      g.fillCylinder("z", 0.026, 0.096, 0.085, 0.245, 0.005, steelMat);
      g.fillCylinder("z", 0.026, 0.066, 0.085, 0.245, 0.005, steelMat);
      g.fillBox(0.020, 0.080, 0.250, 0.024, 0.066, 0.020, mattePolymer);
      // Cylindrical ribbed muzzle shroud / flash hider with hollow bore
      g.fillCylinder("z", 0, 0.088, -0.305, -0.185, 0.016, steelMat, "accent");
      g.carveCylinder("z", 0, 0.088, -0.310, -0.265, 0.008);
      g.buildIntoGroup(root);

      boltPart = new THREE.Group();
      const boltGrid = createVoxelGrid(0.003);
      boltGrid.fillBox(-0.027, 0.096, -0.02, 0.016, 0.015, 0.056, chromeMat);
      boltGrid.fillBox(-0.036, 0.096, 0.002, 0.010, 0.014, 0.014, chromeMat);
      boltGrid.buildIntoGroup(boltPart);
      root.add(boltPart);

      const magGrid = createVoxelGrid(0.003);
      magGrid.fillSweptCurve([
        { x: 0, y: 0.034, z: 0.038, w: 0.025, h: 0.012, d: 0.038, rx: -0.22, chamfer: true },
        { x: 0, y: -0.096, z: 0.068, w: 0.026, h: 0.012, d: 0.038, rx: -0.22, chamfer: true }
      ], steelMat, "secondary");
      magGrid.fillRotatedBox(0, -0.102, 0.069, 0.030, 0.014, 0.044, -0.22, 0, 0, mattePolymer, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);

      const sightGrid = createVoxelGrid(0.0025);
      sightGrid.fillBox(0, 0.128, 0.040, 0.036, 0.008, 0.022, gunMetal);
      sightGrid.fillBox(-0.0165, 0.135, 0.040, 0.004, 0.012, 0.018, gunMetal);
      sightGrid.fillBox(0.0165, 0.135, 0.040, 0.004, 0.012, 0.018, gunMetal);
      sightGrid.fillBox(0, 0.129, -0.160, 0.0035, 0.012, 0.008, gunMetal);
      sightGrid.fillBox(0, 0.137, -0.160, 0.004, 0.006, 0.006, glowGreen);
      sightGrid.buildIntoGroup(root);
      muzzlePos = [0, 0.088, -0.32];
      ejectPos = [0.028, 0.095, -0.04];
    } else if (id === "nova") {
      // High-Density 3mm Micro-Voxel Nova Pump Shotgun (vented rib cylindrical barrel, mag tube, ribbed cylindrical pump, swept stock)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      g.fillBox(0, 0.076, -0.04, 0.050, 0.064, 0.28, gunMetal, "primary");
      g.fillBox(0, 0.076, -0.04, 0.054, 0.048, 0.272, gunMetal, "primary");
      g.carveBox(0.022, 0.090, -0.05, 0.016, 0.020, 0.076);
      g.fillBox(0.014, 0.090, -0.05, 0.006, 0.016, 0.070, chromeMat);
      g.carveBox(0, 0.040, -0.055, 0.026, 0.012, 0.072);
      // Swept walnut stock + recoil buttpad
      g.fillSweptCurve([
        { x: 0, y: 0.062, z: 0.10, w: 0.038, h: 0.052, d: 0.012, chamfer: true },
        { x: 0, y: 0.044, z: 0.18, w: 0.040, h: 0.062, d: 0.012, chamfer: true },
        { x: 0, y: 0.024, z: 0.26, w: 0.042, h: 0.072, d: 0.012, chamfer: true },
        { x: 0, y: 0.016, z: 0.33, w: 0.044, h: 0.080, d: 0.012, chamfer: true }
      ], walnutMat, "secondary");
      g.fillBox(0, 0.016, 0.340, 0.046, 0.082, 0.016, mattePolymer);
      g.fillBox(0, 0.024, 0.015, 0.014, 0.006, 0.062, gunMetal);
      g.fillBox(0, 0.036, -0.014, 0.012, 0.024, 0.008, gunMetal);
      g.fillRotatedBox(0, 0.036, 0.020, 0.006, 0.020, 0.007, 0.2, 0, 0, steelMat);
      // Cylindrical Barrel + Vent Rib + Pillars + Cylindrical Mag Tube + Front Clamp
      g.fillCylinder("z", 0, 0.104, -0.73, -0.17, 0.0145, steelMat, "primary");
      g.carveCylinder("z", 0, 0.104, -0.735, -0.70, 0.009);
      g.fillBox(0, 0.124, -0.45, 0.012, 0.007, 0.54, gunMetal);
      for (let i = 0; i < 6; i++) {
        g.fillBox(0, 0.119, -0.22 - i * 0.09, 0.009, 0.012, 0.018, gunMetal);
      }
      g.fillCylinder("z", 0, 0.068, -0.65, -0.17, 0.0125, gunMetal, "accent");
      g.fillBox(0, 0.086, -0.62, 0.032, 0.056, 0.026, gunMetal);
      g.buildIntoGroup(root);

      pumpPart = new THREE.Group();
      const pumpGrid = createVoxelGrid(0.003);
      pumpGrid.fillCylinder("z", 0, 0.065, -0.40, -0.22, 0.024, mattePolymer, "secondary");
      for (let i = 0; i < 6; i++) {
        pumpGrid.fillCylinder("z", 0, 0.065, -0.238 - i * 0.03, -0.226 - i * 0.03, 0.027, gunMetal);
      }
      pumpGrid.buildIntoGroup(pumpPart);
      root.add(pumpPart);

      const magGrid = createVoxelGrid(0.0025);
      magGrid.fillCylinder("z", 0, 0.038, -0.087, -0.033, 0.010, shellRedMat);
      magGrid.fillCylinder("z", 0, 0.038, -0.036, -0.020, 0.011, steelMat, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);

      const sightGrid = createVoxelGrid(0.0025);
      sightGrid.fillBox(0, 0.114, 0.040, 0.036, 0.008, 0.022, gunMetal);
      sightGrid.fillBox(-0.016, 0.121, 0.040, 0.0045, 0.012, 0.018, gunMetal);
      sightGrid.fillBox(0.016, 0.121, 0.040, 0.0045, 0.012, 0.018, gunMetal);
      sightGrid.fillBox(0, 0.132, -0.710, 0.0045, 0.008, 0.010, glowOrange);
      sightGrid.buildIntoGroup(root);
      muzzlePos = [0, 0.104, -0.75];
      ejectPos = [0.032, 0.095, -0.05];
    } else if (id === "deagle") {
      // High-Density 2.5mm Micro-Voxel Desert Eagle (contoured frame, Picatinny under-rail, finger-grooved grip, chamfered heavy slide)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.0025);
      g.fillBox(0, 0.074, -0.08, 0.034, 0.028, 0.24, gunMetal, "secondary");
      g.fillBox(0, 0.062, -0.14, 0.030, 0.010, 0.11, gunMetal, "secondary");
      for (let i = 0; i < 4; i++) g.carveBox(0, 0.059, -0.10 - i * 0.024, 0.034, 0.005, 0.008);
      g.fillBox(0, 0.084, 0.042, 0.030, 0.010, 0.024, gunMetal, "secondary"); // Beavertail
      g.fillSweptCurve([
        { x: 0, y: 0.058, z: 0.012, w: 0.031, h: 0.010, d: 0.048, rx: -0.22, chamfer: true },
        { x: 0, y: 0.016, z: 0.022, w: 0.034, h: 0.010, d: 0.052, rx: -0.22, chamfer: true },
        { x: 0, y: -0.028, z: 0.032, w: 0.033, h: 0.010, d: 0.052, rx: -0.22, chamfer: true }
      ], mattePolymer);
      g.carveCylinder("x", 0.034, -0.004, -0.020, 0.020, 0.0045);
      g.carveCylinder("x", 0.014, 0.000, -0.020, 0.020, 0.0045);
      g.fillBox(0, 0.036, -0.028, 0.014, 0.006, 0.064, gunMetal);
      g.fillBox(0, 0.048, -0.056, 0.014, 0.028, 0.010, gunMetal);
      g.fillRotatedBox(0, 0.050, -0.022, 0.006, 0.022, 0.008, 0.25, 0, 0, steelMat);
      g.buildIntoGroup(root);

      slidePart = new THREE.Group();
      const slideGrid = createVoxelGrid(0.0025);
      // Heavy triangular-chamfered Desert Eagle slide + top rib + carved serrations + hollow muzzle bore
      slideGrid.fillBox(0, 0.104, -0.09, 0.042, 0.036, 0.265, chromeMat, "primary");
      slideGrid.fillBox(0, 0.122, -0.09, 0.034, 0.010, 0.262, chromeMat, "primary");
      slideGrid.fillBox(0, 0.129, -0.09, 0.026, 0.006, 0.256, chromeMat, "primary");
      slideGrid.fillBox(0, 0.133, -0.13, 0.028, 0.007, 0.155, steelMat, "accent");
      slideGrid.carveBox(0.016, 0.114, -0.055, 0.016, 0.018, 0.056);
      slideGrid.fillBox(0.008, 0.112, -0.055, 0.005, 0.014, 0.052, steelMat);
      slideGrid.carveCylinder("z", 0, 0.106, -0.228, -0.205, 0.007);
      for (let i = 0; i < 5; i++) {
        const sz = -0.008 + i * 0.011;
        slideGrid.carveBox(-0.020, 0.104, sz, 0.005, 0.026, 0.005);
        slideGrid.carveBox(0.020, 0.104, sz, 0.005, 0.026, 0.005);
      }
      // Low-profile rear ears & front blade sight
      slideGrid.fillBox(-0.0165, 0.135, 0.020, 0.0045, 0.011, 0.016, gunMetal);
      slideGrid.fillBox(0.0165, 0.135, 0.020, 0.0045, 0.011, 0.016, gunMetal);
      slideGrid.fillBox(0, 0.134, -0.210, 0.0035, 0.010, 0.008, gunMetal);
      slideGrid.fillBox(0, 0.141, -0.210, 0.004, 0.006, 0.007, glowOrange);
      slideGrid.buildIntoGroup(slidePart);
      root.add(slidePart);

      const magGrid = createVoxelGrid(0.0025);
      magGrid.fillSweptCurve([
        { x: 0, y: 0.048, z: 0.013, w: 0.024, h: 0.010, d: 0.040, rx: -0.22, chamfer: true },
        { x: 0, y: -0.032, z: 0.031, w: 0.025, h: 0.010, d: 0.040, rx: -0.22, chamfer: true }
      ], steelMat);
      magGrid.fillRotatedBox(0, -0.040, 0.034, 0.032, 0.014, 0.048, -0.22, 0, 0, gunMetal, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);
      muzzlePos = [0, 0.11, -0.24];
      ejectPos = [0.024, 0.115, -0.04];
    } else if (id === "usp") {
      // High-Density 2.5mm Micro-Voxel USP-S (HK rail frame, cylindrical outer barrel & booster collar, cylindrical suppressor, chamfered slide)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.0025);
      g.fillBox(0, 0.072, -0.06, 0.032, 0.024, 0.21, mattePolymer, "secondary");
      g.carveBox(0, 0.061, -0.125, 0.036, 0.006, 0.042);
      g.fillSweptCurve([
        { x: 0, y: 0.058, z: 0.012, w: 0.030, h: 0.010, d: 0.044, rx: -0.22, chamfer: true },
        { x: 0, y: 0.016, z: 0.022, w: 0.032, h: 0.010, d: 0.046, rx: -0.22, chamfer: true },
        { x: 0, y: -0.026, z: 0.032, w: 0.031, h: 0.010, d: 0.046, rx: -0.22, chamfer: true }
      ], mattePolymer);
      g.fillBox(0, 0.036, -0.024, 0.014, 0.006, 0.060, mattePolymer);
      g.fillBox(0, 0.048, -0.050, 0.014, 0.028, 0.010, mattePolymer);
      g.fillRotatedBox(0, 0.049, -0.018, 0.006, 0.020, 0.008, 0.25, 0, 0, steelMat);
      // Cylindrical outer barrel, knurled booster collar & cylindrical suppressor with hollow bore
      g.fillCylinder("z", 0, 0.102, -0.195, -0.105, 0.0095, steelMat);
      g.fillCylinder("z", 0, 0.102, -0.200, -0.172, 0.014, gunMetal);
      g.fillCylinder("z", 0, 0.102, -0.370, -0.195, 0.0175, gunMetal, "primary");
      g.fillCylinder("z", 0, 0.102, -0.215, -0.195, 0.019, steelMat, "accent");
      g.fillCylinder("z", 0, 0.102, -0.368, -0.352, 0.019, steelMat, "accent");
      g.carveCylinder("z", 0, 0.102, -0.376, -0.348, 0.007);
      g.buildIntoGroup(root);

      slidePart = new THREE.Group();
      const slideGrid = createVoxelGrid(0.0025);
      slideGrid.fillBox(0, 0.102, -0.07, 0.036, 0.032, 0.21, gunMetal, "primary");
      slideGrid.fillBox(0, 0.119, -0.07, 0.028, 0.008, 0.206, gunMetal, "primary");
      slideGrid.carveBox(0.013, 0.110, -0.048, 0.014, 0.016, 0.046);
      slideGrid.fillBox(0.006, 0.108, -0.048, 0.005, 0.012, 0.042, steelMat);
      for (let i = 0; i < 5; i++) {
        const sz = -0.006 + i * 0.010;
        slideGrid.carveBox(-0.017, 0.102, sz, 0.004, 0.022, 0.005);
        slideGrid.carveBox(0.017, 0.102, sz, 0.004, 0.022, 0.005);
      }
      slideGrid.fillBox(-0.0155, 0.125, 0.020, 0.0045, 0.011, 0.014, gunMetal);
      slideGrid.fillBox(0.0155, 0.125, 0.020, 0.0045, 0.011, 0.014, gunMetal);
      slideGrid.fillBox(0, 0.124, -0.160, 0.0035, 0.010, 0.008, gunMetal);
      slideGrid.fillBox(0, 0.130, -0.160, 0.004, 0.006, 0.007, glowGreen);
      slideGrid.buildIntoGroup(slidePart);
      root.add(slidePart);

      const magGrid = createVoxelGrid(0.0025);
      magGrid.fillSweptCurve([
        { x: 0, y: 0.046, z: 0.013, w: 0.022, h: 0.010, d: 0.038, rx: -0.22, chamfer: true },
        { x: 0, y: -0.032, z: 0.031, w: 0.023, h: 0.010, d: 0.038, rx: -0.22, chamfer: true }
      ], steelMat);
      magGrid.fillRotatedBox(0, -0.038, 0.032, 0.030, 0.014, 0.046, -0.22, 0, 0, gunMetal, "accent");
      magGrid.buildIntoGroup(magGroup);
      root.add(magGroup);
      muzzlePos = [0, 0.1, -0.40];
      ejectPos = [0.022, 0.112, -0.03];
    } else if (id === "butterfly") {
      // High-Density 2mm Micro-Voxel Balisong (hinged side-cheek channel handles, rounded pivot bolsters, kukri-curved fuller blade, tail latch)
      usesVoxelGrid = true;
      const baliPoseGroup = new THREE.Group();
      baliPoseGroup.rotation.set(0.80, 0, -0.24);
      root.add(baliPoseGroup);
      extraStaticGroups.push(baliPoseGroup);

      spinPivot = new THREE.Group();
      spinPivot.position.set(0, 0.0095, 0.036);
      const baliSpinInner = new THREE.Group();
      baliSpinInner.position.set(0, -0.0095, -0.036);
      spinPivot.add(baliSpinInner);
      baliPoseGroup.add(spinPivot);

      handleA = new THREE.Group();
      handleA.position.set(0, 0.0095, 0);
      const hAGrid = createVoxelGrid(0.002);
      hAGrid.fillBox(-0.0065, 0, 0.052, 0.004, 0.016, 0.116, mattePolymer, "secondary");
      hAGrid.fillBox(0.0065, 0, 0.052, 0.004, 0.016, 0.116, mattePolymer, "secondary");
      hAGrid.fillBox(0, 0.0065, 0.056, 0.015, 0.003, 0.108, gunMetal, "secondary");
      hAGrid.fillBox(0, 0, 0.106, 0.016, 0.015, 0.008, steelMat, "accent");
      hAGrid.fillCylinder("x", 0, 0, -0.009, 0.009, 0.0082, steelMat, "secondary");
      hAGrid.fillCylinder("x", 0, 0, -0.0095, 0.0095, 0.0036, chromeMat, "accent");
      for (let i = 0; i < 4; i++) {
        hAGrid.carveCylinder("x", 0, 0.020 + i * 0.022, -0.012, 0.012, 0.0032);
      }
      for (let i = 0; i < 3; i++) {
        hAGrid.fillBox(0, 0.006, 0.012 + i * 0.034, 0.017, 0.005, 0.006, gunMetal, "secondary");
      }
      hAGrid.buildIntoGroup(handleA);
      baliSpinInner.add(handleA);

      bladePivot = new THREE.Group();
      bladePivot.position.set(0, 0.0095, 0);
      const bpGrid = createVoxelGrid(0.002);
      bpGrid.fillBox(0, -0.0095, -0.006, 0.006, 0.032, 0.024, steelMat, "blade");
      bpGrid.fillCylinder("x", 0, 0, -0.004, 0.004, 0.007, steelMat, "blade");
      bpGrid.fillCylinder("x", 0, -0.019, -0.004, 0.004, 0.007, steelMat, "blade");
      const baliSpine = [
        [0.003, -0.014],
        [0.006, -0.062],
        [0.012, -0.116],
        [0.007, -0.162],
        [-0.005, -0.194]
      ];
      const baliEdge = [
        [-0.021, -0.014],
        [-0.017, -0.058],
        [-0.011, -0.112],
        [-0.013, -0.158],
        [-0.005, -0.194]
      ];
      bpGrid.fillBladeArc(baliSpine, baliEdge, knifeBladeMat, "blade", knifeEdgeMat, "edge", {
        maxThickness: 0.0065,
        tipThickness: 0.0028,
        fuller: true,
        edgeBand: 0.88
      });
      bpGrid.buildIntoGroup(bladePivot, {
        mode: "knife_linear",
        zMin: -0.194,
        zMax: -0.014,
        yMin: -0.021,
        yMax: 0.012
      });

      handleB = new THREE.Group();
      handleB.position.set(0, -0.019, 0);
      const hBGrid = createVoxelGrid(0.002);
      hBGrid.fillBox(-0.0065, 0, 0.052, 0.004, 0.016, 0.114, mattePolymer, "secondary");
      hBGrid.fillBox(0.0065, 0, 0.052, 0.004, 0.016, 0.114, mattePolymer, "secondary");
      hBGrid.fillBox(0, -0.0065, 0.056, 0.015, 0.003, 0.106, gunMetal, "secondary");
      hBGrid.fillCylinder("x", 0, 0, -0.009, 0.009, 0.0082, steelMat, "secondary");
      hBGrid.fillCylinder("x", 0, 0, -0.0095, 0.0095, 0.0036, chromeMat, "accent");
      for (let i = 0; i < 4; i++) {
        hBGrid.carveCylinder("x", 0, 0.020 + i * 0.022, -0.012, 0.012, 0.0032);
      }
      for (let i = 0; i < 3; i++) {
        hBGrid.fillBox(0, -0.006, 0.012 + i * 0.034, 0.017, 0.005, 0.006, gunMetal, "secondary");
      }
      hBGrid.fillBox(0, 0.002, 0.108, 0.015, 0.020, 0.010, steelMat, "accent");
      hBGrid.buildIntoGroup(handleB);
      bladePivot.add(handleB);
      const bTipAnchor = new THREE.Group();
      bTipAnchor.position.set(0, -0.005, -0.194);
      bladePivot.add(bTipAnchor);
      root.userData = root.userData || {};
      root.userData.bladeTipAnchor = bTipAnchor;
      root.userData.baliPoseGroup = baliPoseGroup;
      root.userData.baliSpinInner = baliSpinInner;
      baliSpinInner.add(bladePivot);
      muzzlePos = [0, 0.14, -0.16];
    } else if (id === "m9") {
      // High-Density 2mm Micro-Voxel M9 Bayonet (solid full-tang grip-to-crossguard union, torus muzzle ring, clip-point fuller blade, sawback)
      usesVoxelGrid = true;
      const m9GripGroup = new THREE.Group();
      m9GripGroup.rotation.set(0.86, 0, -0.14);
      root.add(m9GripGroup);
      extraStaticGroups.push(m9GripGroup);

      // Handle-axis flip pivot so M9 rolls cleanly 180° inside palm (Face A <-> Face B) without twisting the human wrist!
      spinPivot = new THREE.Group();
      m9GripGroup.add(spinPivot);

      const m9Grid = createVoxelGrid(0.002);
      // Continuous internal full-tang bar + ribbed cylindrical handle + steel pommel cap + crossguard + muzzle ring
      m9Grid.fillBox(0, 0, 0.032, 0.010, 0.018, 0.130, gunMetal, "secondary");
      m9Grid.fillCylinder("z", 0, 0, -0.018, 0.092, 0.0165, oliveMat, "secondary");
      for (let i = 0; i < 4; i++) {
        m9Grid.fillCylinder("z", 0, 0, 0.002 + i * 0.020, 0.010 + i * 0.020, 0.0135, gunMetal, "secondary");
      }
      m9Grid.fillCylinder("z", 0, 0, 0.088, 0.102, 0.0185, gunMetal, "secondary");
      m9Grid.fillCylinder("z", 0, 0, 0.096, 0.104, 0.012, steelMat, "accent");
      m9Grid.fillBox(0, 0.008, -0.022, 0.024, 0.056, 0.016, gunMetal, "secondary");
      m9Grid.fillTorus("z", 0, 0.038, -0.022, 0.011, 0.0045, gunMetal, "secondary");
      // Clip-Point M9 Blade + Fuller + 10 Spine Saw Teeth (all blade-finished) + Honed Metallic Edge
      const m9Spine = [
        [0.024, -0.024],
        [0.024, -0.205],
        [0.008, -0.246],
        [-0.008, -0.284]
      ];
      const m9Edge = [
        [-0.020, -0.024],
        [-0.020, -0.195],
        [-0.017, -0.242],
        [-0.008, -0.284]
      ];
      m9Grid.fillBladeArc(m9Spine, m9Edge, knifeBladeMat, "blade", knifeEdgeMat, "edge", {
        maxThickness: 0.0085,
        tipThickness: 0.003,
        fuller: true,
        edgeBand: 0.88
      });
      for (let i = 0; i < 10; i++) {
        m9Grid.fillRotatedBox(0, 0.025, -0.042 - i * 0.0165, 0.006, 0.009, 0.009, 0.78, 0, 0, knifeBladeMat, "blade");
      }
      m9Grid.buildIntoGroup(spinPivot, {
        mode: "knife_linear",
        zMin: -0.284,
        zMax: -0.024,
        yMin: -0.020,
        yMax: 0.027
      });
      const m9TipAnchor = new THREE.Group();
      m9TipAnchor.position.set(0, -0.008, -0.284);
      spinPivot.add(m9TipAnchor);
      root.userData = root.userData || {};
      root.userData.bladeTipAnchor = m9TipAnchor;
      muzzlePos = [0, 0.19, -0.20];
    } else if (id === "knife") {
      // High-Density 2mm Micro-Voxel Karambit (seamless ring-to-tang bridge, contoured polymer handle, crescent fuller blade)
      usesVoxelGrid = true;
      const karambitYawGroup = new THREE.Group();
      karambitYawGroup.position.set(0.004, 0.012, -0.014);
      karambitYawGroup.rotation.y = -1.16;
      const karambitRollGroup = new THREE.Group();
      karambitRollGroup.rotation.z = 1.40;
      karambitYawGroup.add(karambitRollGroup);
      spinPivot = new THREE.Group();
      karambitRollGroup.add(spinPivot);
      const bladeTiltGroup = new THREE.Group();
      bladeTiltGroup.rotation.x = 0.04;
      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(0, -0.005, -0.006);
      bladeTiltGroup.add(bladeGroup);
      extraStaticGroups.push(bladeGroup);
      spinPivot.add(bladeTiltGroup);
      root.add(karambitYawGroup);

      const kg = createVoxelGrid(0.002);
      const rcY = 0.005;
      const rcZ = 0.006;
      // Smooth machined finger ring (16mm thick flat-sided torus) + solid tang neck bridge
      kg.fillTorus("x", 0, rcY, rcZ, 0.020, 0.0065, gunMetal, "secondary");
      kg.carveBox(-0.013, rcY, rcZ, 0.010, 0.060, 0.060);
      kg.carveBox(0.013, rcY, rcZ, 0.010, 0.060, 0.060);
      kg.fillRotatedBox(0, -0.014, 0.000, 0.010, 0.018, 0.016, 0.28, 0, 0, gunMetal, "secondary");

      // Contoured tactical polymer grip scales + full inner tang + bolster
      kg.fillSweptCurve([
        { x: 0, y: -0.014, z: -0.002, w: 0.016, h: 0.024, d: 0.014, rx: 0.32, chamfer: true },
        { x: 0, y: -0.034, z: -0.017, w: 0.019, h: 0.026, d: 0.014, rx: 0.42, chamfer: true },
        { x: 0, y: -0.050, z: -0.037, w: 0.020, h: 0.026, d: 0.014, rx: 0.48, chamfer: true },
        { x: 0, y: -0.058, z: -0.058, w: 0.021, h: 0.030, d: 0.014, rx: 0.16, chamfer: true }
      ], mattePolymer, "secondary");
      kg.fillSweptCurve([
        { x: 0, y: -0.015, z: -0.001, w: 0.008, h: 0.026, d: 0.014, rx: 0.32 },
        { x: 0, y: -0.035, z: -0.016, w: 0.008, h: 0.028, d: 0.014, rx: 0.42 },
        { x: 0, y: -0.051, z: -0.036, w: 0.008, h: 0.028, d: 0.014, rx: 0.48 },
        { x: 0, y: -0.058, z: -0.057, w: 0.010, h: 0.032, d: 0.014, rx: 0.16 }
      ], gunMetal, "secondary");
      // Ergonomic outer finger grooves (clear of tang spine & ring neck) + rivets + steel bolster
      kg.carveCylinder("x", -0.044, -0.008, -0.016, 0.016, 0.0038);
      kg.carveCylinder("x", -0.059, -0.026, -0.016, 0.016, 0.0038);
      kg.carveCylinder("x", -0.068, -0.046, -0.016, 0.016, 0.0038);
      kg.fillBox(0, -0.028, -0.012, 0.021, 0.004, 0.004, steelMat, "accent");
      kg.fillBox(0, -0.048, -0.035, 0.021, 0.004, 0.004, steelMat, "accent");
      kg.fillRotatedBox(0, -0.058, -0.060, 0.020, 0.034, 0.016, 0.12, 0, 0, gunMetal, "secondary");

      // Swept Crescent Claw Blade embedded cleanly inside bolster + honed metallic edge
      const spinePts = [
        [-0.073, -0.060],
        [-0.069, -0.098],
        [-0.053, -0.134],
        [-0.028, -0.164],
        [0.003, -0.186],
        [0.032, -0.195],
        [0.056, -0.198]
      ];
      const edgePts = [
        [-0.043, -0.062],
        [-0.038, -0.096],
        [-0.024, -0.124],
        [-0.004, -0.148],
        [0.018, -0.168],
        [0.037, -0.184],
        [0.056, -0.198]
      ];
      kg.fillBladeArc(spinePts, edgePts, knifeBladeMat, "blade", knifeEdgeMat, "edge", {
        maxThickness: 0.0085,
        tipThickness: 0.003,
        fuller: true,
        edgeBand: 0.88
      });
      kg.buildIntoGroup(bladeGroup, {
        mode: "knife_arc",
        originY: -0.058,
        originZ: -0.060,
        dirY: 0.6369,
        dirZ: -0.7709,
        uSpan: 0.179,
        vMin: -0.012,
        vSpan: 0.060
      });
      const kTipAnchor = new THREE.Group();
      kTipAnchor.position.set(0, 0.056, -0.198);
      bladeGroup.add(kTipAnchor);
      root.userData = root.userData || {};
      root.userData.bladeTipAnchor = kTipAnchor;
      muzzlePos = [0, 0.02, -0.20];
    } else if (id === "skeleton") {
      // High-Density 2mm Micro-Voxel Skeleton Knife (paracord rear grip, widened central open finger ring for clean index-axle spin, full-tang bridges, slotted spear-point blade)
      usesVoxelGrid = true;
      const skelPoseGroup = new THREE.Group();
      skelPoseGroup.rotation.set(0.76, 0, -0.18);
      root.add(skelPoseGroup);
      extraStaticGroups.push(skelPoseGroup);

      spinPivot = new THREE.Group();
      spinPivot.position.set(0, 0, 0.034);
      const skelSpinInner = new THREE.Group();
      skelSpinInner.position.set(0, 0, -0.034);
      spinPivot.add(skelSpinInner);
      skelPoseGroup.add(spinPivot);

      const sg = createVoxelGrid(0.002);
      // Rear paracord grip + wraps + pommel tab (solidly bridges into ring & tang rails)
      sg.fillBox(0, 0, 0.094, 0.012, 0.034, 0.076, mattePolymer, "secondary");
      for (let i = 0; i < 3; i++) {
        sg.fillBox(0, 0, 0.076 + i * 0.020, 0.014, 0.038, 0.008, gunMetal, "secondary");
      }
      sg.fillBox(0, 0, 0.135, 0.008, 0.022, 0.014, steelMat, "secondary");
      // Widened central open finger ring (~35mm inner diameter) + full-tang rail bridges
      sg.fillTorus("x", 0, 0, 0.034, 0.023, 0.0052, gunMetal, "secondary");
      sg.carveBox(-0.013, 0, 0.034, 0.012, 0.068, 0.068);
      sg.carveBox(0.013, 0, 0.034, 0.012, 0.068, 0.068);
      sg.fillBox(0, 0.021, 0.034, 0.007, 0.009, 0.074, steelMat, "blade");
      sg.fillBox(0, -0.021, 0.034, 0.007, 0.009, 0.074, steelMat, "blade");
      sg.carveCylinder("x", 0, 0.034, -0.020, 0.020, 0.0165);
      // Front choil/ricasso + symmetrical leaf spear-point blade with elongated central cutout slot
      sg.fillBox(0, 0, -0.008, 0.008, 0.036, 0.028, steelMat, "blade");
      const skelSpine = [
        [0.019, -0.020],
        [0.022, -0.068],
        [0.021, -0.134],
        [0.014, -0.188],
        [0.000, -0.236]
      ];
      const skelEdge = [
        [-0.019, -0.020],
        [-0.022, -0.068],
        [-0.021, -0.134],
        [-0.014, -0.188],
        [0.000, -0.236]
      ];
      sg.fillBladeArc(skelSpine, skelEdge, knifeBladeMat, "blade", knifeEdgeMat, "edge", {
        maxThickness: 0.0075,
        tipThickness: 0.0025,
        fuller: true,
        edgeBand: 0.88
      });
      sg.carveBox(0, 0, -0.072, 0.024, 0.010, 0.056);
      sg.buildIntoGroup(skelSpinInner, {
        mode: "knife_linear",
        zMin: -0.236,
        zMax: -0.020,
        yMin: -0.022,
        yMax: 0.022
      });
      const skTipAnchor = new THREE.Group();
      skTipAnchor.position.set(0, 0, -0.236);
      skelSpinInner.add(skTipAnchor);
      root.userData = root.userData || {};
      root.userData.bladeTipAnchor = skTipAnchor;
      root.userData.skelPoseGroup = skelPoseGroup;
      muzzlePos = [0, 0.12, -0.22];
    } else if (id === "stiletto") {
      // High-Density 2mm Micro-Voxel Folding Italian Stiletto (hollow U-channel scales, backspacer, side firing button, bolster hinge bladePivot)
      usesVoxelGrid = true;
      const stilPoseGroup = new THREE.Group();
      stilPoseGroup.rotation.set(0.82, 0, -0.16);
      root.add(stilPoseGroup);
      extraStaticGroups.push(stilPoseGroup);

      spinPivot = new THREE.Group();
      spinPivot.position.set(0, 0, 0.010);
      const stilSpinInner = new THREE.Group();
      stilSpinInner.position.set(0, 0, -0.010);
      spinPivot.add(stilSpinInner);
      stilPoseGroup.add(spinPivot);

      // Part 1: Hollow U-channel handle (inner channel x in [-0.0055, +0.0055], y >= -0.0095, z in [-0.006, +0.146])
      const tg = createVoxelGrid(0.002);
      // Left & right contoured scales (open spine +Y slot for folding blade)
      tg.fillBox(-0.0075, 0.000, 0.070, 0.004, 0.022, 0.152, mattePolymer, "secondary");
      tg.fillBox(0.0075, 0.000, 0.070, 0.004, 0.022, 0.152, mattePolymer, "secondary");
      // Outer metallic liner trims
      tg.fillBox(-0.0085, -0.003, 0.070, 0.002, 0.012, 0.148, gunMetal, "secondary");
      tg.fillBox(0.0085, -0.003, 0.070, 0.002, 0.012, 0.148, gunMetal, "secondary");
      // Solid bottom backspacer spine uniting left & right scales (single 6-connected island)
      tg.fillBox(0, -0.0115, 0.070, 0.018, 0.005, 0.152, gunMetal, "secondary");
      // Enclosed pommel cap sealing the rear tip slot when blade is folded inside
      tg.fillBox(0, -0.001, 0.143, 0.018, 0.024, 0.008, steelMat, "accent");
      // Front slotted twin bolsters & crossguard ears (center slot x in [-0.005, +0.005] stays open!)
      tg.fillBox(-0.0075, 0.000, -0.005, 0.005, 0.026, 0.018, steelMat, "secondary");
      tg.fillBox(0.0075, 0.000, -0.005, 0.005, 0.026, 0.018, steelMat, "secondary");
      tg.fillBox(-0.0075, 0.000, -0.011, 0.005, 0.044, 0.007, steelMat, "secondary");
      tg.fillBox(0.0075, 0.000, -0.011, 0.005, 0.044, 0.007, steelMat, "secondary");
      tg.fillCylinder("x", 0.022, -0.011, -0.010, -0.005, 0.0046, chromeMat, "accent");
      tg.fillCylinder("x", 0.022, -0.011, 0.005, 0.010, 0.0046, chromeMat, "accent");
      tg.fillCylinder("x", -0.022, -0.011, -0.010, -0.005, 0.0046, chromeMat, "accent");
      tg.fillCylinder("x", -0.022, -0.011, 0.005, 0.010, 0.0046, chromeMat, "accent");
      // Chrome side firing button (+X scale face where right thumb presses!) & rivets
      tg.fillCylinder("x", 0.002, 0.026, 0.009, 0.0125, 0.0045, chromeMat, "accent");
      for (let i = 0; i < 3; i++) {
        tg.fillCylinder("x", -0.002, 0.056 + i * 0.026, -0.010, -0.008, 0.0024, chromeMat, "accent");
        tg.fillCylinder("x", -0.002, 0.056 + i * 0.026, 0.008, 0.010, 0.0024, chromeMat, "accent");
      }
      // Guarantee open inner blade channel (carved cleanly along x in [-0.0045, +0.0045])
      tg.carveBox(0, 0.003, 0.064, 0.009, 0.025, 0.146);
      // Bolster pivot pin uniting blade hinge visually (sits at z=-0.006, y=0)
      tg.fillCylinder("x", 0, -0.006, -0.0105, 0.0105, 0.0032, chromeMat, "accent");
      tg.buildIntoGroup(stilSpinInner);

      // Part 2: Folding needle-point stiletto blade hinged at bolster pivot (0, 0, -0.006), X-only rotation: 0° open -> +178° folded in channel
      bladePivot = new THREE.Group();
      bladePivot.position.set(0, 0, -0.006);
      const tbg = createVoxelGrid(0.002);
      tbg.fillCylinder("x", 0, 0, -0.0025, 0.0025, 0.005, steelMat, "blade");
      tbg.fillBox(0, 0, -0.006, 0.005, 0.016, 0.012, steelMat, "blade");
      const stilSpine = [
        [0.0085, -0.010],
        [0.0080, -0.056],
        [0.0068, -0.100],
        [0.0040, -0.126],
        [0.0000, -0.142]
      ];
      const stilEdge = [
        [-0.0085, -0.010],
        [-0.0080, -0.056],
        [-0.0068, -0.100],
        [-0.0040, -0.126],
        [0.0000, -0.142]
      ];
      tbg.fillBladeArc(stilSpine, stilEdge, knifeBladeMat, "blade", knifeEdgeMat, "edge", {
        maxThickness: 0.0050,
        tipThickness: 0.0020,
        fuller: true,
        edgeBand: 0.85
      });
      tbg.buildIntoGroup(bladePivot, {
        mode: "knife_linear",
        zMin: -0.142,
        zMax: -0.010,
        yMin: -0.0085,
        yMax: 0.0085
      });
      const stTipAnchor = new THREE.Group();
      stTipAnchor.position.set(0, 0, -0.142);
      bladePivot.add(stTipAnchor);
      stilSpinInner.add(bladePivot);
      root.userData = root.userData || {};
      root.userData.bladeTipAnchor = stTipAnchor;
      muzzlePos = [0, 0.12, -0.16];
    } else if (id === "hegrenade") {
      // High-Density 2.5mm Micro-Voxel M67 Pineapple Grenade (sculpted ovoid shell, waffle grooves, fuse neck, spoon & pull ring)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.0025);
      for (let iy = -15; iy <= 15; iy++) {
        const y = iy * 0.0025;
        const normY = y / 0.041;
        const r = 0.041 * Math.sqrt(Math.max(0.08, 1 - normY * normY));
        g.fillCylinder("y", 0, 0, y, y + 0.0025, r, heGreenMat);
      }
      g.fillCylinder("y", 0, 0, 0.001, 0.011, 0.0425, mattePolymer);
      g.carveBox(0, -0.016, 0, 0.088, 0.004, 0.088);
      g.carveBox(0, 0.020, 0, 0.088, 0.004, 0.088);
      g.fillCylinder("y", 0, 0, 0.036, 0.064, 0.016, steelMat);
      g.fillBox(0.015, 0.061, 0, 0.046, 0.009, 0.022, steelMat);
      g.fillSweptCurve([
        { x: 0.032, y: 0.058, z: 0, w: 0.010, h: 0.008, d: 0.014 },
        { x: 0.042, y: 0.032, z: 0, w: 0.010, h: 0.008, d: 0.014 },
        { x: 0.046, y: -0.002, z: 0, w: 0.010, h: 0.008, d: 0.014 }
      ], steelMat);
      g.fillTorus("z", -0.022, 0.056, 0, 0.011, 0.0028, yellowPinMat);
      g.buildIntoGroup(root);
      muzzlePos = [0, 0, -0.1];
    } else if (id === "smokegrenade") {
      // High-Density 2.5mm Micro-Voxel M18 Smoke Grenade (cylindrical canister, chamfered rims, white band, spoon & ring)
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.0025);
      g.fillCylinder("y", 0, 0, -0.054, 0.054, 0.032, smokeGreyMat);
      g.fillCylinder("y", 0, 0, 0.050, 0.058, 0.029, smokeGreyMat);
      g.fillCylinder("y", 0, 0, -0.058, -0.050, 0.029, smokeGreyMat);
      g.fillCylinder("y", 0, 0, 0.006, 0.030, 0.0335, smokeBandMat);
      g.fillCylinder("y", 0, 0, 0.054, 0.076, 0.015, steelMat);
      g.fillBox(0.015, 0.073, 0, 0.046, 0.009, 0.022, steelMat);
      g.fillSweptCurve([
        { x: 0.033, y: 0.070, z: 0, w: 0.010, h: 0.008, d: 0.014 },
        { x: 0.040, y: 0.040, z: 0, w: 0.010, h: 0.008, d: 0.014 },
        { x: 0.042, y: 0.006, z: 0, w: 0.010, h: 0.008, d: 0.014 }
      ], steelMat);
      g.fillTorus("z", -0.021, 0.066, 0, 0.0105, 0.0028, chromeMat);
      g.buildIntoGroup(root);
      muzzlePos = [0, 0, -0.1];
    } else if (id === "flashbang") {
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.0025);
      g.fillCylinder("y", 0, 0, -0.052, 0.052, 0.029, flashSilverMat);
      g.fillCylinder("y", 0, 0, 0.036, 0.054, 0.032, gunMetal);
      g.fillCylinder("y", 0, 0, -0.054, -0.036, 0.032, gunMetal);
      g.carveBox(0, 0.045, 0, 0.068, 0.006, 0.012);
      g.carveBox(0, 0.045, 0, 0.012, 0.006, 0.068);
      g.fillCylinder("y", 0, 0, 0.005, 0.019, 0.0305, flashRedMat);
      g.fillCylinder("y", 0, 0, 0.052, 0.074, 0.015, steelMat);
      g.fillBox(0.014, 0.071, 0, 0.044, 0.009, 0.020, steelMat);
      g.fillSweptCurve([
        { x: 0.031, y: 0.068, z: 0, w: 0.010, h: 0.008, d: 0.014 },
        { x: 0.038, y: 0.038, z: 0, w: 0.010, h: 0.008, d: 0.014 },
        { x: 0.040, y: 0.006, z: 0, w: 0.010, h: 0.008, d: 0.014 }
      ], steelMat);
      g.fillTorus("z", -0.020, 0.064, 0, 0.0105, 0.0028, flashCyanMat);
      g.buildIntoGroup(root);
      muzzlePos = [0, 0, -0.1];
    } else if (id === "molotov") {
      // High-Density 2.5mm Micro-Voxel Molotov Cocktail (matches HE / Smoke / Flashbang voxel style):
      // Hollow translucent voxel glass bottle shell, visible sloshing voxel amber fuel,
      // cream/crimson label band, unlit stuffed rag wick, and stepped voxel flame group.
      usesVoxelGrid = true;
      const molotovGlassMat = new THREE.MeshLambertMaterial({
        color: 0xbce3d2,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const molotovHighlightMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false
      });
      const molotovLiquidMat = new THREE.MeshLambertMaterial({
        color: 0xea580c,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.28,
        transparent: true,
        opacity: 0.90
      });
      const molotovMeniscusMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.94
      });
      const labelMat = new THREE.MeshLambertMaterial({ color: 0xe7dec8 });
      const stripeMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
      const ragMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const charMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

      // 1. Hollow stepped 2.5mm micro-voxel translucent glass bottle shell
      const glassGrid = createVoxelGrid(0.0025);
      glassGrid.fillCylinder("y", 0, 0, -0.072, -0.064, 0.0285, molotovGlassMat);
      glassGrid.fillCylinder("y", 0, 0, -0.064, 0.016, 0.0305, molotovGlassMat);
      glassGrid.fillCylinder("y", 0, 0, 0.016, 0.030, 0.0285, molotovGlassMat);
      glassGrid.fillCylinder("y", 0, 0, 0.030, 0.044, 0.0225, molotovGlassMat);
      glassGrid.fillCylinder("y", 0, 0, 0.044, 0.056, 0.0160, molotovGlassMat);
      glassGrid.fillCylinder("y", 0, 0, 0.056, 0.088, 0.0125, molotovGlassMat);
      glassGrid.fillCylinder("y", 0, 0, 0.088, 0.095, 0.0150, molotovGlassMat);
      // Carve hollow interior cavity so internal amber fuel shines cleanly through translucent voxel walls
      glassGrid.carveCylinder("y", 0, 0, -0.064, 0.018, 0.0265);
      glassGrid.carveCylinder("y", 0, 0, 0.018, 0.032, 0.0235);
      glassGrid.carveCylinder("y", 0, 0, 0.032, 0.046, 0.0175);
      glassGrid.carveCylinder("y", 0, 0, 0.046, 0.096, 0.0085);
      // Crisp vertical voxel glass specular highlight strips
      glassGrid.fillBox(-0.020, -0.024, 0.024, 0.005, 0.066, 0.003, molotovHighlightMat);
      glassGrid.fillBox(-0.015, 0.030, 0.020, 0.005, 0.016, 0.003, molotovHighlightMat);
      const glassGroup = new THREE.Group();
      glassGrid.buildIntoGroup(glassGroup);
      glassGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
      root.add(glassGroup);

      // 2. Internal sloshing 2.5mm micro-voxel amber fuel liquid + golden meniscus top
      const liquidGroup = new THREE.Group();
      liquidGroup.position.set(0, -0.032, 0);
      const liqGrid = createVoxelGrid(0.0025);
      liqGrid.fillCylinder("y", 0, 0, -0.031, 0.025, 0.0250, molotovLiquidMat);
      liqGrid.fillCylinder("y", 0, 0, 0.025, 0.030, 0.0250, molotovMeniscusMat);
      liqGrid.buildIntoGroup(liquidGroup);
      liquidGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 1; });
      root.add(liquidGroup);

      // 3. Opaque micro-voxel label wrap, crimson stripe & stuffed unlit cloth rag wick
      const g = createVoxelGrid(0.0025);
      g.fillCylinder("y", 0, 0, -0.044, -0.018, 0.0325, labelMat);
      g.fillCylinder("y", 0, 0, -0.028, -0.022, 0.0332, stripeMat);
      g.fillCylinder("y", 0, 0, 0.064, 0.092, 0.0082, ragMat);
      g.fillSweptCurve([
        { x: 0.004, y: 0.092, z: -0.002, w: 0.013, h: 0.010, d: 0.011 },
        { x: 0.012, y: 0.104, z: -0.006, w: 0.012, h: 0.010, d: 0.010 },
        { x: 0.020, y: 0.115, z: -0.009, w: 0.011, h: 0.010, d: 0.010 }
      ], ragMat);
      g.fillBox(0.024, 0.120, -0.011, 0.011, 0.008, 0.010, charMat);
      g.buildIntoGroup(root);

      // 4. Stepped micro-voxel dynamic flame group (unlit at rest; ignited by lighter!)
      // Use separate voxel layers so inner yellow core & outer halo never overwrite outer orange voxels.
      const flameGroup = new THREE.Group();
      flameGroup.position.set(0.024, 0.120, -0.011);
      const fHaloMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.22, depthWrite: false });
      const fOuterMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.94, depthWrite: false });
      const fInnerMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.98, depthWrite: false });
      const flameGrid = createVoxelGrid(0.0025);
      flameGrid.fillBox(0, 0.012, 0, 0.022, 0.024, 0.022, fOuterMat);
      flameGrid.fillBox(0, 0.028, 0, 0.016, 0.016, 0.016, fOuterMat);
      flameGrid.fillBox(0, 0.041, 0, 0.010, 0.012, 0.010, fOuterMat);
      flameGrid.fillBox(0, 0.050, 0, 0.005, 0.008, 0.005, fOuterMat);
      flameGrid.buildIntoGroup(flameGroup);
      flameGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 5; });
      const fInnerA = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.020, 0.012), fInnerMat);
      fInnerA.position.y = 0.012;
      fInnerA.renderOrder = 6;
      const fInnerB = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.008), fInnerMat);
      fInnerB.position.y = 0.026;
      fInnerB.renderOrder = 6;
      const fHalo = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.044, 0.032), fHaloMat);
      fHalo.position.y = 0.022;
      fHalo.renderOrder = 4;
      flameGroup.add(fInnerA, fInnerB, fHalo);
      const flameLight = new THREE.PointLight(0xf97316, 0, 1.4);
      flameLight.position.set(0, 0.03, 0);
      flameGroup.add(flameLight);
      flameGroup.visible = false;
      root.add(flameGroup);

      root.userData.molotovFlame = flameGroup;
      root.userData.molotovFlameLight = flameLight;
      root.userData.molotovLiquid = liquidGroup;
      muzzlePos = [0.024, 0.125, -0.01];
    } else if (id === "m249_pve") {
      // Authentic M249 SAW / Para LMG (3mm Micro-Voxel):
      // Long stamped receiver + hinged top feed cover w/ picatinny & rear aperture (y=0.144) + offset side wire carry handle + folded tubular bipod + Para twin-rod sliding stock + 200-rd SAW box & linked brass belt
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Rectangular stamped steel lower receiver + feed tray lip + right ejection port recess
      g.fillBox(0, 0.068, -0.035, 0.052, 0.048, 0.35, gunMetal, "primary");
      g.fillBox(0, 0.072, -0.035, 0.056, 0.032, 0.34, gunMetal, "primary");
      g.fillBox(0, 0.104, -0.040, 0.046, 0.018, 0.25, steelMat, "primary");
      g.carveBox(0.024, 0.070, -0.055, 0.016, 0.018, 0.068);
      g.fillBox(0.016, 0.070, -0.055, 0.006, 0.014, 0.062, chromeMat);
      // Hinged feed cover rail + crisp rear sight base (notch centered at y=0.144)
      for (let i = 0; i < 6; i++) {
        g.fillBox(0, 0.116, 0.045 - i * 0.024, 0.022, 0.005, 0.012, mattePolymer, "accent");
      }
      g.fillBox(-0.012, 0.132, 0.088, 0.006, 0.022, 0.016, steelMat);
      g.fillBox(0.012, 0.132, 0.088, 0.006, 0.022, 0.016, steelMat);
      g.fillBox(0, 0.123, 0.088, 0.030, 0.008, 0.018, gunMetal);
      // Signature M249 Para offset wire carry handle on upper right forward edge (keeps center sight clear)
      g.fillBox(0.026, 0.112, -0.22, 0.007, 0.036, 0.008, steelMat);
      g.fillCylinder("z", 0.026, 0.130, -0.22, -0.11, 0.0065, mattePolymer);
      g.fillBox(0.026, 0.112, -0.11, 0.007, 0.036, 0.008, steelMat);
      // Lower polymer handguard w/ heat vents + exposed gas cylinder below barrel + folded steel bipod legs
      g.fillBox(0, 0.054, -0.33, 0.046, 0.030, 0.25, mattePolymer, "primary");
      g.fillBox(0, 0.078, -0.33, 0.044, 0.016, 0.23, steelMat, "secondary");
      for (let i = 0; i < 6; i++) {
        g.carveBox(0, 0.082, -0.24 - i * 0.032, 0.052, 0.008, 0.014);
      }
      g.fillCylinder("z", 0, 0.068, -0.57, -0.20, 0.010, gunMetal, "secondary");
      // Folded wire bipod legs + serrated feet tucked cleanly under handguard
      g.fillBox(0, 0.042, -0.50, 0.038, 0.014, 0.024, gunMetal);
      g.fillCylinder("z", -0.021, 0.038, -0.49, -0.24, 0.0045, steelMat, "accent");
      g.fillCylinder("z", 0.021, 0.038, -0.49, -0.24, 0.0045, steelMat, "accent");
      g.fillBox(-0.021, 0.038, -0.23, 0.014, 0.012, 0.024, gunMetal);
      g.fillBox(0.021, 0.038, -0.23, 0.014, 0.012, 0.024, gunMetal);
      // Slender heavy barrel + classic front gas block + winged front sight post (dot at y=0.144) + birdcage flash hider
      g.fillCylinder("z", 0, 0.094, -0.78, -0.19, 0.012, steelMat, "primary");
      g.fillCylinder("z", 0, 0.094, -0.42, -0.38, 0.016, gunMetal, "secondary");
      g.fillBox(0, 0.118, -0.57, 0.018, 0.042, 0.022, gunMetal);
      g.fillBox(-0.008, 0.144, -0.57, 0.004, 0.018, 0.014, gunMetal);
      g.fillBox(0.008, 0.144, -0.57, 0.004, 0.018, 0.014, gunMetal);
      g.fillBox(0, 0.144, -0.57, 0.004, 0.010, 0.006, glowGreen);
      g.fillCylinder("z", 0, 0.094, -0.83, -0.77, 0.0155, gunMetal, "accent");
      g.carveCylinder("z", 0, 0.094, -0.835, -0.79, 0.009);
      // M249 SAW Pistol Grip, Trigger Guard & Trigger
      g.fillSweptCurve([
        { x: 0, y: 0.042, z: 0.048, w: 0.028, h: 0.012, d: 0.038, rx: -0.32, chamfer: true },
        { x: 0, y: 0.004, z: 0.061, w: 0.032, h: 0.012, d: 0.042, rx: -0.32, chamfer: true },
        { x: 0, y: -0.034, z: 0.074, w: 0.030, h: 0.012, d: 0.042, rx: -0.32, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.018, 0.006, 0.012, 0.006, 0.068, gunMetal);
      g.fillBox(0, 0.032, -0.026, 0.010, 0.024, 0.008, gunMetal);
      g.fillRotatedBox(0, 0.033, 0.006, 0.006, 0.020, 0.007, 0.25, 0, 0, steelMat);
      // Authentic M249 Para dual-rail retractable tubular buttstock + pivoting shoulder rest
      g.fillBox(0, 0.068, 0.146, 0.048, 0.056, 0.026, gunMetal, "secondary");
      g.fillCylinder("z", -0.018, 0.076, 0.155, 0.340, 0.006, steelMat, "secondary");
      g.fillCylinder("z", 0.018, 0.076, 0.155, 0.340, 0.006, steelMat, "secondary");
      g.fillBox(0, 0.056, 0.346, 0.044, 0.088, 0.022, mattePolymer, "secondary");
      g.fillBox(0, 0.096, 0.324, 0.038, 0.008, 0.042, steelMat);
      g.buildIntoGroup(root);

      boltPart = new THREE.Group();
      const m249Bolt = createVoxelGrid(0.003);
      m249Bolt.fillBox(0.030, 0.072, -0.05, 0.014, 0.012, 0.038, steelMat);
      m249Bolt.fillBox(0.040, 0.072, -0.05, 0.009, 0.018, 0.014, mattePolymer);
      m249Bolt.buildIntoGroup(boltPart);
      root.add(boltPart);

      // Authentic 200-round olive drab polymer M249 SAW box + sloped brass cartridge belt entering feedway
      const m249Mag = createVoxelGrid(0.003);
      m249Mag.fillBox(0, -0.010, -0.110, 0.078, 0.092, 0.114, oliveMat, "secondary");
      m249Mag.fillBox(0, -0.056, -0.110, 0.082, 0.010, 0.118, gunMetal);
      m249Mag.fillBox(0, 0.038, -0.110, 0.064, 0.014, 0.104, gunMetal);
      for (let i = 0; i < 5; i++) {
        const bx = 0.036 - i * 0.004;
        const by = 0.040 + i * 0.011;
        m249Mag.fillCylinder("z", bx, by, -0.145, -0.078, 0.005, yellowPinMat, "accent");
        m249Mag.fillBox(bx + 0.003, by, -0.112, 0.005, 0.007, 0.068, mattePolymer);
      }
      m249Mag.buildIntoGroup(magGroup);
      root.add(magGroup);

      muzzlePos = [0, 0.094, -0.84];
      ejectPos = [0.036, 0.088, -0.05];
    } else if (id === "aa12_pve") {
      // Authentic Atchisson AA-12 Full-Auto Shotgun (3mm Micro-Voxel):
      // Smooth monolithic stainless/polymer full-length clamshell body + continuous top carry-handle rib (y=0.148) + vertical drum magwell
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Full-length straight monolithic clamshell body extending all the way back to buttpad
      g.fillBox(0, 0.080, 0.04, 0.048, 0.072, 0.56, mattePolymer, "primary");
      g.fillBox(0, 0.082, 0.04, 0.052, 0.044, 0.54, mattePolymer, "primary");
      g.fillBox(0, 0.072, 0.34, 0.048, 0.094, 0.04, gunMetal, "secondary");
      g.carveBox(0.022, 0.088, -0.04, 0.014, 0.020, 0.068);
      g.fillBox(0.014, 0.088, -0.04, 0.006, 0.016, 0.064, chromeMat);
      // Iconic straight full-top iron sight rib & protective front/rear wings (y=0.148)
      g.fillBox(0, 0.126, 0.06, 0.024, 0.020, 0.036, mattePolymer, "primary");
      g.fillBox(0, 0.126, -0.19, 0.024, 0.020, 0.036, mattePolymer, "primary");
      g.fillBox(0, 0.139, -0.065, 0.026, 0.010, 0.28, gunMetal, "accent");
      g.fillBox(-0.010, 0.148, 0.06, 0.005, 0.012, 0.014, steelMat);
      g.fillBox(0.010, 0.148, 0.06, 0.005, 0.012, 0.014, steelMat);
      g.fillBox(0, 0.148, -0.19, 0.004, 0.010, 0.008, glowOrange);
      // Contoured grip + forward flared handguard skirt
      g.fillSweptCurve([
        { x: 0, y: 0.040, z: 0.055, w: 0.028, h: 0.012, d: 0.038, rx: -0.26, chamfer: true },
        { x: 0, y: 0.002, z: 0.066, w: 0.032, h: 0.012, d: 0.042, rx: -0.26, chamfer: true },
        { x: 0, y: -0.034, z: 0.077, w: 0.030, h: 0.012, d: 0.042, rx: -0.26, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.018, 0.014, 0.012, 0.006, 0.062, gunMetal);
      g.fillRotatedBox(0, 0.032, 0.014, 0.006, 0.018, 0.007, 0.22, 0, 0, steelMat);
      // Thick cylindrical stainless barrel + perforated forend shroud
      g.fillBox(0, 0.064, -0.30, 0.046, 0.044, 0.16, mattePolymer, "primary");
      g.fillCylinder("z", 0, 0.088, -0.58, -0.22, 0.0175, chromeMat, "secondary");
      g.carveCylinder("z", 0, 0.088, -0.585, -0.52, 0.0115);
      g.buildIntoGroup(root);

      boltPart = new THREE.Group();
      const aaBolt = createVoxelGrid(0.003);
      aaBolt.fillBox(0.028, 0.092, -0.03, 0.014, 0.012, 0.044, chromeMat);
      aaBolt.fillBox(0.038, 0.092, -0.02, 0.010, 0.012, 0.014, steelMat);
      aaBolt.buildIntoGroup(boltPart);
      root.add(boltPart);

      // Authentic 32-rd drum magazine
      const aaMag = createVoxelGrid(0.003);
      aaMag.fillBox(0, 0.042, -0.105, 0.030, 0.022, 0.064, gunMetal, "secondary");
      aaMag.fillCylinder("z", 0, -0.022, -0.152, -0.058, 0.062, mattePolymer, "secondary");
      aaMag.fillCylinder("z", 0, -0.022, -0.155, -0.055, 0.018, steelMat, "accent");
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        aaMag.fillBox(Math.cos(ang) * 0.060, -0.022 + Math.sin(ang) * 0.060, -0.105, 0.008, 0.008, 0.090, gunMetal, "accent");
      }
      aaMag.buildIntoGroup(magGroup);
      root.add(magGroup);

      muzzlePos = [0, 0.088, -0.60];
      ejectPos = [0.032, 0.092, -0.04];
    } else if (id === "mgl_pve") {
      // Authentic Milkor MGL-140 6-Shot 40mm Rotary Grenade Launcher (3mm Micro-Voxel):
      // Exposed large 6-chamber revolving cylinder w/ 6 real 40mm brass/olive/orange rounds, sleek upper/lower frame struts, quad-rail 40mm short barrel, angled foregrip, M2A1 reflex optic (dot at y=0.156) & twin-rail Vltor collapsible stock
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Slim rear & front drum yoke rings + sleek top/bottom tie bars so the giant 6-shot cylinder stands out cleanly!
      g.fillBox(0, 0.128, -0.085, 0.030, 0.014, 0.25, gunMetal, "primary");
      g.fillBox(0, 0.004, -0.085, 0.028, 0.014, 0.24, gunMetal, "primary");
      g.fillBox(0, 0.066, 0.042, 0.044, 0.084, 0.024, gunMetal, "primary");
      g.fillBox(0, 0.066, -0.205, 0.046, 0.088, 0.028, gunMetal, "primary");
      // Authentic M2A1-style compact reflex sight perched above cylinder (dot at y=0.156)
      g.fillBox(0, 0.138, -0.04, 0.028, 0.010, 0.066, steelMat, "accent");
      g.fillBox(-0.014, 0.156, -0.04, 0.005, 0.028, 0.040, mattePolymer);
      g.fillBox(0.014, 0.156, -0.04, 0.005, 0.028, 0.040, mattePolymer);
      g.fillBox(0, 0.171, -0.04, 0.033, 0.005, 0.040, mattePolymer);
      g.fillBox(0, 0.156, -0.04, 0.004, 0.004, 0.004, glowOrange);
      // Short 40mm heavy cylinder barrel + quad Picatinny rails + hollow 40mm bore
      g.fillCylinder("z", 0, 0.082, -0.45, -0.205, 0.0265, gunMetal, "primary");
      g.carveCylinder("z", 0, 0.082, -0.455, -0.37, 0.020);
      g.fillBox(0, 0.082, -0.32, 0.060, 0.014, 0.18, steelMat, "secondary");
      g.fillBox(0, 0.112, -0.32, 0.024, 0.010, 0.18, steelMat, "secondary");
      g.fillBox(0, 0.052, -0.32, 0.024, 0.010, 0.18, steelMat, "secondary");
      // Angled 45° tactical vertical foregrip & AR pistol grip
      g.fillSweptCurve([
        { x: 0, y: 0.038, z: -0.29, w: 0.024, h: 0.012, d: 0.028, rx: 0.24, chamfer: true },
        { x: 0, y: -0.024, z: -0.31, w: 0.026, h: 0.012, d: 0.030, rx: 0.24, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillSweptCurve([
        { x: 0, y: 0.036, z: 0.062, w: 0.028, h: 0.012, d: 0.036, rx: -0.30, chamfer: true },
        { x: 0, y: -0.002, z: 0.074, w: 0.032, h: 0.012, d: 0.040, rx: -0.30, chamfer: true },
        { x: 0, y: -0.040, z: 0.086, w: 0.030, h: 0.012, d: 0.040, rx: -0.30, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.016, 0.024, 0.012, 0.006, 0.056, gunMetal);
      g.fillRotatedBox(0, 0.032, 0.026, 0.006, 0.018, 0.007, 0.22, 0, 0, steelMat);
      // Twin-bar sliding Vltor-style buttstock + sloped cheekrest & curved buttpad
      g.fillBox(0, 0.072, 0.065, 0.042, 0.046, 0.034, gunMetal, "secondary");
      g.fillCylinder("z", -0.016, 0.084, 0.065, 0.275, 0.0065, steelMat, "secondary");
      g.fillCylinder("z", 0.016, 0.084, 0.065, 0.275, 0.0065, steelMat, "secondary");
      g.fillBox(0, 0.092, 0.23, 0.038, 0.016, 0.085, mattePolymer, "secondary");
      g.fillBox(0, 0.064, 0.285, 0.044, 0.084, 0.022, mattePolymer, "secondary");
      g.buildIntoGroup(root);

      // Prominent Exposed 6-Chamber Revolving Drum (each chamber fluted w/ visible 40mm HE grenade nose & brass base)
      drumPivot = new THREE.Group();
      drumPivot.position.set(0, 0.066, -0.085);
      const drumGrid = createVoxelGrid(0.003);
      drumGrid.fillCylinder("z", 0, 0, -0.105, 0.105, 0.018, chromeMat, "accent");
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const cx = Math.cos(ang) * 0.042;
        const cy = Math.sin(ang) * 0.042;
        // Distinct cylindrical fluted chamber outer jacket + hollow front mouth + visible 40mm cartridge inside
        drumGrid.fillCylinder("z", cx, cy, -0.100, 0.098, 0.024, gunMetal, "primary");
        drumGrid.carveCylinder("z", cx, cy, -0.104, -0.055, 0.0185);
        drumGrid.fillCylinder("z", cx, cy, 0.015, 0.102, 0.019, yellowPinMat, "accent");
        drumGrid.fillCylinder("z", cx, cy, -0.055, 0.015, 0.018, heGreenMat, "secondary");
        drumGrid.fillCylinder("z", cx, cy, -0.082, -0.055, 0.016, glowOrange, "accent");
      }
      drumGrid.buildIntoGroup(drumPivot);
      magGroup.add(drumPivot);
      root.add(magGroup);

      muzzlePos = [0, 0.082, -0.46];
      ejectPos = [0.044, 0.072, -0.04];
    } else if (id === "arc_rifle_pve") {
      // High-Density 3mm Micro-Voxel Arc Pulse Rifle: twin cyan induction rails + exposed rotating plasma core + angled battery mag + holo sight frame
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Sleek sci-fi white/chrome upper shroud & dark gunmetal lower frame
      g.fillBox(0, 0.074, -0.04, 0.050, 0.048, 0.40, gunMetal, "primary");
      g.fillBox(0, 0.104, 0.01, 0.046, 0.020, 0.28, chromeMat, "secondary");
      g.carveBox(0, 0.082, -0.34, 0.026, 0.024, 0.26);
      // Twin glowing cyan upper/lower induction rails with cooling fins
      g.fillBox(0, 0.108, -0.36, 0.034, 0.014, 0.42, chromeMat, "secondary");
      g.fillBox(0, 0.102, -0.37, 0.018, 0.008, 0.40, glowCyan, "accent");
      g.fillBox(0, 0.056, -0.35, 0.036, 0.014, 0.38, gunMetal, "primary");
      g.fillBox(0, 0.062, -0.36, 0.018, 0.008, 0.36, glowCyan, "accent");
      for (let i = 0; i < 6; i++) {
        g.fillBox(0, 0.082, -0.24 - i * 0.048, 0.044, 0.034, 0.010, steelMat, "secondary");
      }
      // Three-prong magnetic muzzle accelerator
      g.fillBox(-0.016, 0.082, -0.60, 0.008, 0.014, 0.08, chromeMat, "accent");
      g.fillBox(0.016, 0.082, -0.60, 0.008, 0.014, 0.08, chromeMat, "accent");
      g.fillBox(0, 0.102, -0.60, 0.012, 0.008, 0.08, glowCyan, "accent");
      // Futuristic reflex holo frame on rail
      g.fillBox(-0.016, 0.128, -0.04, 0.006, 0.028, 0.065, mattePolymer);
      g.fillBox(0.016, 0.128, -0.04, 0.006, 0.028, 0.065, mattePolymer);
      g.fillBox(0, 0.142, -0.04, 0.038, 0.006, 0.065, chromeMat);
      g.fillBox(0, 0.128, -0.04, 0.005, 0.005, 0.005, glowCyan);
      // Angled grip, trigger & streamlined thumbhole buttstock
      g.fillSweptCurve([
        { x: 0, y: 0.046, z: 0.050, w: 0.028, h: 0.012, d: 0.038, rx: -0.32, chamfer: true },
        { x: 0, y: 0.006, z: 0.064, w: 0.032, h: 0.012, d: 0.042, rx: -0.32, chamfer: true },
        { x: 0, y: -0.030, z: 0.078, w: 0.030, h: 0.012, d: 0.042, rx: -0.32, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.020, 0.010, 0.012, 0.006, 0.064, gunMetal);
      g.fillSweptCurve([
        { x: 0, y: 0.076, z: 0.16, w: 0.038, h: 0.052, d: 0.016, chamfer: true },
        { x: 0, y: 0.062, z: 0.25, w: 0.040, h: 0.068, d: 0.016, chamfer: true },
        { x: 0, y: 0.044, z: 0.34, w: 0.042, h: 0.088, d: 0.016, chamfer: true }
      ], chromeMat, "secondary");
      g.fillBox(0, 0.044, 0.352, 0.044, 0.090, 0.018, mattePolymer);
      g.buildIntoGroup(root);

      // Spinning inner plasma conductor rod inside barrel channel
      arcSpinPart = new THREE.Group();
      arcSpinPart.position.set(0, 0.082, -0.36);
      const arcCore = createVoxelGrid(0.003);
      arcCore.fillCylinder("z", 0, 0, -0.22, 0.18, 0.010, glowCyan, "accent");
      arcCore.fillBox(0, 0, -0.04, 0.028, 0.008, 0.28, chromeMat);
      arcCore.fillBox(0, 0, -0.04, 0.008, 0.028, 0.28, chromeMat);
      arcCore.buildIntoGroup(arcSpinPart);
      root.add(arcSpinPart);

      boltPart = new THREE.Group();
      const arcBolt = createVoxelGrid(0.003);
      arcBolt.fillBox(-0.028, 0.088, -0.04, 0.014, 0.014, 0.052, chromeMat);
      arcBolt.fillBox(-0.036, 0.088, -0.03, 0.010, 0.012, 0.016, glowCyan);
      arcBolt.buildIntoGroup(boltPart);
      root.add(boltPart);

      const arcMag = createVoxelGrid(0.003);
      arcMag.fillSweptCurve([
        { x: 0, y: 0.038, z: -0.085, w: 0.028, h: 0.014, d: 0.048, rx: 0.18, chamfer: true },
        { x: 0, y: -0.072, z: -0.105, w: 0.030, h: 0.014, d: 0.048, rx: 0.18, chamfer: true }
      ], mattePolymer, "secondary");
      arcMag.fillRotatedBox(0, -0.030, -0.098, 0.032, 0.052, 0.014, 0.18, 0, 0, glowCyan, "accent");
      arcMag.buildIntoGroup(magGroup);
      root.add(magGroup);

      muzzlePos = [0, 0.082, -0.65];
      ejectPos = [0.028, 0.086, -0.04];
    } else if (id === "medgun_pve") {
      // High-Density 3mm Micro-Voxel Nano Medgun: sleek clinical chrome chassis + emerald status strip + tri-prong emitter + detachable glowing bio-canister
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      // Streamlined white/chrome upper receiver & dark gunmetal cradle
      g.fillBox(0, 0.072, -0.03, 0.044, 0.042, 0.26, chromeMat, "primary");
      g.fillBox(0, 0.088, -0.03, 0.038, 0.018, 0.25, chromeMat, "primary");
      g.fillBox(0, 0.054, -0.06, 0.034, 0.014, 0.18, gunMetal, "secondary");
      // Carve top bay for detachable nano-fluid bio canister
      g.carveBox(0, 0.098, -0.02, 0.028, 0.026, 0.13);
      // Clinical glowing cyan/emerald side status bar & micro reflex dot
      g.fillBox(-0.023, 0.076, -0.04, 0.005, 0.010, 0.12, glowGreen, "accent");
      g.fillBox(0.023, 0.076, -0.04, 0.005, 0.010, 0.12, glowGreen, "accent");
      g.fillBox(0, 0.102, 0.075, 0.022, 0.014, 0.022, gunMetal);
      g.fillBox(0, 0.112, 0.075, 0.006, 0.006, 0.006, glowCyan);
      // Tri-prong magnetic nano emitter nozzle with recessed glowing core
      g.fillCylinder("z", 0, 0.078, -0.25, -0.15, 0.016, gunMetal, "secondary");
      g.fillCylinder("z", 0, 0.078, -0.27, -0.18, 0.009, glowCyan, "accent");
      g.fillBox(0, 0.098, -0.23, 0.010, 0.008, 0.08, chromeMat, "secondary");
      g.fillBox(-0.018, 0.068, -0.23, 0.008, 0.010, 0.08, chromeMat, "secondary");
      g.fillBox(0.018, 0.068, -0.23, 0.008, 0.010, 0.08, chromeMat, "secondary");
      // Ergonomic grip, trigger guard & trigger
      g.fillSweptCurve([
        { x: 0, y: 0.042, z: 0.036, w: 0.028, h: 0.012, d: 0.036, rx: -0.26, chamfer: true },
        { x: 0, y: 0.006, z: 0.046, w: 0.032, h: 0.012, d: 0.040, rx: -0.26, chamfer: true },
        { x: 0, y: -0.028, z: 0.056, w: 0.030, h: 0.012, d: 0.040, rx: -0.26, chamfer: true }
      ], mattePolymer, "secondary");
      g.fillBox(0, 0.018, -0.002, 0.012, 0.006, 0.056, gunMetal);
      g.fillBox(0, 0.032, -0.028, 0.010, 0.024, 0.008, gunMetal);
      g.fillRotatedBox(0, 0.034, 0.002, 0.006, 0.018, 0.007, 0.22, 0, 0, chromeMat);
      g.buildIntoGroup(root);

      const medCan = createVoxelGrid(0.003);
      medCan.fillCylinder("z", 0, 0.112, -0.085, 0.045, 0.018, glowCyan, "accent");
      medCan.fillCylinder("z", 0, 0.112, -0.092, -0.072, 0.021, steelMat, "secondary");
      medCan.fillCylinder("z", 0, 0.112, 0.032, 0.052, 0.021, steelMat, "secondary");
      medCan.buildIntoGroup(magGroup);
      root.add(magGroup);

      muzzlePos = [0, 0.078, -0.28];
      ejectPos = [0.024, 0.082, -0.02];
    } else if (id === "c4") {
      // Tactical CS-style C4 Explosive Satchel (3mm Micro-Voxel): olive/tan block + black harness straps + LCD readout + glowing LED + 3x4 keypad + wires
      usesVoxelGrid = true;
      const g = createVoxelGrid(0.003);
      const oliveBlock = new THREE.MeshLambertMaterial({ color: 0x4b5338 });
      const c4LedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const lcdMat = new THREE.MeshBasicMaterial({ color: 0x86efac });
      const redWireMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const yellowWireMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });
      // Twin stacked C4 compound bricks bound with matte black tactical straps
      g.fillBox(0, 0.010, -0.01, 0.145, 0.046, 0.096, oliveBlock, "primary");
      g.fillBox(-0.042, 0.010, -0.01, 0.018, 0.052, 0.102, mattePolymer, "secondary");
      g.fillBox(0.042, 0.010, -0.01, 0.018, 0.052, 0.102, mattePolymer, "secondary");
      // Top digital module housing, LCD screen, LED & 3x4 keypad buttons
      g.fillBox(0, 0.038, -0.01, 0.105, 0.016, 0.074, gunMetal, "secondary");
      g.fillBox(-0.022, 0.047, -0.024, 0.044, 0.004, 0.022, lcdMat);
      g.fillBox(0.028, 0.048, -0.026, 0.009, 0.005, 0.009, c4LedMat);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          g.fillBox(-0.030 + c * 0.018, 0.047, 0.002 + r * 0.011, 0.011, 0.004, 0.008, steelMat);
        }
      }
      // Red & yellow blasting-cap wires
      g.fillBox(-0.058, 0.038, -0.015, 0.010, 0.006, 0.042, redWireMat);
      g.fillBox(0.058, 0.038, -0.015, 0.010, 0.006, 0.042, yellowWireMat);
      g.buildIntoGroup(root);
      root.userData.c4LedMat = c4LedMat;
      muzzlePos = [0, 0.04, -0.05];
    }

    if (!usesVoxelGrid) {
      const uvOpt = { weaponUVs: true };
      mergeGroupChildrenByMaterial(root, uvOpt);
      mergeGroupChildrenByMaterial(magGroup, uvOpt);
      if (boltPart) mergeGroupChildrenByMaterial(boltPart, uvOpt);
      if (slidePart) mergeGroupChildrenByMaterial(slidePart, uvOpt);
      if (pumpPart) mergeGroupChildrenByMaterial(pumpPart, uvOpt);
      if (handleA) mergeGroupChildrenByMaterial(handleA, uvOpt);
      if (handleB) mergeGroupChildrenByMaterial(handleB, uvOpt);
      if (bladePivot) mergeGroupChildrenByMaterial(bladePivot, uvOpt);
      for (let i = 0; i < extraStaticGroups.length; i++) {
        mergeGroupChildrenByMaterial(extraStaticGroups[i], uvOpt);
      }
    }

    const boltRestPos = boltPart ? [boltPart.position.x, boltPart.position.y, boltPart.position.z] : [0, 0, 0];
    const boltRestRot = boltPart ? [boltPart.rotation.x, boltPart.rotation.y, boltPart.rotation.z] : [0, 0, 0];
    return { root, magGroup, boltPart, boltRestPos, boltRestRot, slidePart, pumpPart, handleA, handleB, bladePivot, spinPivot, drumPivot, arcSpinPart, muzzlePos, ejectPos, bladeTipAnchor: root.userData?.bladeTipAnchor || null, baliPoseGroup: root.userData?.baliPoseGroup || null, baliSpinInner: root.userData?.baliSpinInner || null, skelPoseGroup: root.userData?.skelPoseGroup || null, molotovFlame: root.userData?.molotovFlame || null, molotovFlameLight: root.userData?.molotovFlameLight || null, molotovLiquid: root.userData?.molotovLiquid || null };
  }

  function getRemoteWeaponTemplate(wId) {
    if (remoteWeaponTemplateCache.has(wId)) return remoteWeaponTemplateCache.get(wId);
    const rig = buildWeaponModel(wId);
    rig.root.updateMatrixWorld(true);
    _mergeRootInv.copy(rig.root.matrixWorld).invert();

    const buckets = new Map();
    rig.root.traverse((obj) => {
      if (!obj.isMesh || Array.isArray(obj.material) || !obj.geometry?.attributes?.position) return;
      const role = obj.userData.skinRole || "";
      const key = `${obj.material.uuid}|${role}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: obj.material, skinRole: role, entries: [] };
        buckets.set(key, bucket);
      }
      const relMat = new THREE.Matrix4().multiplyMatrices(_mergeRootInv, obj.matrixWorld);
      bucket.entries.push({ mesh: obj, matrix: relMat });
    });

    const isKnife = Boolean(SHARED?.isKnifeWeapon?.(wId));
    const parts = [];
    buckets.forEach((bucket) => {
      const mergedGeo = mergeMeshEntriesToGeometry(bucket.entries);
      if (mergedGeo) {
        if (bucket.skinRole && !isKnife) applyWeaponPlanarUVsToGeometry(mergedGeo);
        parts.push({ geometry: mergedGeo, material: bucket.material, skinRole: bucket.skinRole });
      }
    });
    const muzzlePos = Array.isArray(rig.muzzlePos) ? rig.muzzlePos.slice() : [0, 0.1, -0.78];
    const tpl = { parts, muzzlePos };
    remoteWeaponTemplateCache.set(wId, tpl);
    return tpl;
  }

  function instantiateRemoteWeaponRig(wId) {
    const root = new THREE.Group();
    const tpl = getRemoteWeaponTemplate(wId);
    const parts = tpl.parts;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const m = new THREE.Mesh(part.geometry, part.material);
      if (part.skinRole) m.userData.skinRole = part.skinRole;
      root.add(m);
    }
    return { root, muzzlePos: tpl.muzzlePos };
  }

  function disposeGroupChildren(grp) {
    if (!grp) return;
    while (grp.children.length > 0) {
      const child = grp.children.pop();
      grp.remove(child);
      child.traverse?.((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === "function") {
          obj.geometry.dispose();
        }
      });
    }
  }

  function buildPveWorldProps() {
    if (!scene || !THREE || !SHARED) return;
    if (!pveWorldGroup) {
      pveWorldGroup = new THREE.Group();
      scene.add(pveWorldGroup);
    }
    disposeGroupChildren(pveWorldGroup);
    pveTurretNodes.clear();
    pveGateLights.clear();
    pveSupplyFloaters.length = 0;
    pveCenterCore = null;
    pveCenterElevator = null;

    const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const gunMetalMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const hazardMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
    const copperMat = new THREE.MeshLambertMaterial({ color: 0xd97706 });
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const shieldFrameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const shieldMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
    const supplyBeamMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
    const supplyHoloMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.82 });
    const crateMat = new THREE.MeshLambertMaterial({ color: 0x166534 });

    // 3 High-Detail Fortress Turrets on 2F Balconies
    const turrets = SHARED.MAPS.reactor_core?.turrets || [];
    for (const t of turrets) {
      const root = new THREE.Group();
      root.position.set(t.x, t.y, t.z);

      // Tri-stabilizer outriggers + octagonal armor plinth + servo turntable
      for (let oi = 0; oi < 3; oi++) {
        const ang = (oi / 3) * Math.PI * 2 + Math.PI / 6;
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.72), darkMat);
        strut.position.set(Math.sin(ang) * 0.62, 0.09, Math.cos(ang) * 0.62);
        strut.rotation.y = ang;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.28), hazardMat);
        pad.position.set(Math.sin(ang) * 0.92, 0.05, Math.cos(ang) * 0.92);
        pad.rotation.y = ang;
        root.add(strut, pad);
      }
      const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.20, 8), hazardMat);
      baseFoot.position.y = 0.12;
      const basePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.64, 0.82, 10), darkMat);
      basePedestal.position.y = 0.62;
      const ringCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 16), steelMat);
      ringCollar.position.y = 1.06;
      root.add(baseFoot, basePedestal, ringCollar);

      const yawHead = new THREE.Group();
      yawHead.position.y = 1.24;
      yawHead.rotation.y = t.baseYaw;
      root.add(yawHead);

      // Swivel armor plate, hydraulic lift arms, rear gunner grip handles & console bar
      const swivelPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.60, 0.12, 12), gunMetalMat);
      swivelPlate.position.y = -0.10;
      const yokeL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.30), steelMat);
      yokeL.position.set(-0.40, 0.10, 0.02);
      const yokeR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.30), steelMat);
      yokeR.position.set(0.40, 0.10, 0.02);
      yawHead.add(swivelPlate, yokeL, yokeR);

      const pitchBarrel = new THREE.Group();
      pitchBarrel.position.y = 0.18;
      yawHead.add(pitchBarrel);

      // Rear gunner twin spade grips + thumb triggers & status display visible in shoulder cam
      const gripBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.08), darkMat);
      gripBar.position.set(0, 0.02, 0.56);
      const handleL = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.24, 8), steelMat);
      handleL.position.set(-0.21, 0.10, 0.56);
      const handleR = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.24, 8), steelMat);
      handleR.position.set(0.21, 0.10, 0.56);
      const btnRed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.04), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      btnRed.position.set(0.21, 0.23, 0.56);
      pitchBarrel.add(gripBar, handleL, handleR, btnRed);

      let statusMat = null;
      let spinCluster = null;
      let shieldPanel = null;
      let coilMats = null;
      let barrelMat = null;

      if (t.kind === "gatling") {
        // Armored receiver + top optics housing + rear heat LED bar + side 1000-rd drum + curved brass ammo chute
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.92), gunMetalMat);
        const topShroud = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.72), darkMat);
        topShroud.position.set(0, 0.25, -0.06);
        const rearLedMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
        statusMat = rearLedMat;
        const rearMonitor = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.04), rearLedMat);
        rearMonitor.position.set(0, 0.22, 0.44);
        rearMonitor.rotation.x = -0.35;
        const ammoDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.36, 12), crateMat);
        ammoDrum.rotation.z = Math.PI / 2;
        ammoDrum.position.set(0.50, -0.06, 0.04);
        const drumBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.54), hazardMat);
        drumBand.position.set(0.50, -0.06, 0.04);
        const beltFeed = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.26), copperMat);
        beltFeed.position.set(0.32, 0.02, 0.04);
        pitchBarrel.add(housing, topShroud, rearMonitor, ammoDrum, drumBand, beltFeed);

        // True 6-barrel rotating Gatling cluster + 3 barrel clamp collars + flash hider crown
        spinCluster = new THREE.Group();
        spinCluster.position.set(0, 0.0, -0.46);
        barrelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
        for (let bi = 0; bi < 6; bi++) {
          const ang = (bi / 6) * Math.PI * 2;
          const bx = Math.cos(ang) * 0.12;
          const by = Math.sin(ang) * 0.12;
          const bTube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 1.48, 8), barrelMat);
          bTube.rotation.x = Math.PI / 2;
          bTube.position.set(bx, by, -0.72);
          spinCluster.add(bTube);
        }
        const clampBack = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.10, 14), darkMat);
        clampBack.rotation.x = Math.PI / 2;
        clampBack.position.z = -0.18;
        const clampMid = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.10, 14), steelMat);
        clampMid.rotation.x = Math.PI / 2;
        clampMid.position.z = -0.74;
        const clampTip = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.178, 0.12, 14), hazardMat);
        clampTip.rotation.x = Math.PI / 2;
        clampTip.position.z = -1.32;
        spinCluster.add(clampBack, clampMid, clampTip);
        pitchBarrel.add(spinCluster);

        // Curved armored frame energy blast shield (transparent center glass window so shoulder view stays crystal clear)
        const shieldGrp = new THREE.Group();
        shieldGrp.position.set(0, 0.16, -0.68);
        const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.24, 0.10), shieldFrameMat);
        frameL.position.set(-0.78, 0, 0.14);
        frameL.rotation.y = 0.28;
        const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.24, 0.10), shieldFrameMat);
        frameR.position.set(0.78, 0, 0.14);
        frameR.rotation.y = -0.28;
        const wingL = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 1.18), shieldMat);
        wingL.position.set(-0.56, 0, 0.07);
        wingL.rotation.y = 0.28;
        const wingR = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 1.18), shieldMat);
        wingR.position.set(0.56, 0, 0.07);
        wingR.rotation.y = -0.28;
        shieldPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 1.12), shieldMat.clone());
        shieldPanel.position.set(0, -0.02, 0);
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.05, 0.06), shieldFrameMat);
        topBar.position.set(0, 0.60, 0.02);
        const botBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.08), darkMat);
        botBar.position.set(0, -0.58, 0.02);
        shieldGrp.add(frameL, frameR, wingL, wingR, shieldPanel, topBar, botBar);
        yawHead.add(shieldGrp);
      } else {
        // Electromagnetic Railgun Fortress Cannon: armored capacitor breech + dual cyan coolant tubes + twin magnetic rails + 6 induction coils + tri-prong muzzle + holo frame sight
        const breech = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.56, 1.18), darkMat);
        const sidePodL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.92, 8), cyanMat);
        sidePodL.rotation.x = Math.PI / 2;
        sidePodL.position.set(-0.48, 0.06, -0.05);
        const sidePodR = sidePodL.clone();
        sidePodR.position.x = 0.48;
        const holoTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.16), gunMetalMat);
        holoTop.position.set(0, 0.40, 0.24);
        const holoDot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), cyanMat);
        holoDot.position.set(0, 0.40, 0.24);
        const railL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 2.24), steelMat);
        railL.position.set(-0.24, 0.02, -1.32);
        const railR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 2.24), steelMat);
        railR.position.set(0.24, 0.02, -1.32);
        const innerCore = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.08), cyanMat);
        innerCore.position.set(0, 0.02, -1.26);
        pitchBarrel.add(breech, sidePodL, sidePodR, holoTop, holoDot, railL, railR, innerCore);

        coilMats = [];
        for (let ci = 0; ci < 6; ci++) {
          const cMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
          const coil = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.34, 0.10), cMat);
          coil.position.set(0, 0.02, -0.58 - ci * 0.34);
          pitchBarrel.add(coil);
          coilMats.push(cMat);
        }
        statusMat = coilMats[0];
        const prongT = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.07, 0.38), hazardMat);
        prongT.position.set(0, 0.24, -2.42);
        const prongB = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.07, 0.38), hazardMat);
        prongB.position.set(0, -0.20, -2.42);
        pitchBarrel.add(prongT, prongB);
      }

      pveWorldGroup.add(root);
      pveTurretNodes.set(t.id, {
        root,
        yawHead,
        pitchBarrel,
        statusMat,
        spinCluster,
        barrelMat,
        shieldPanel,
        coilMats,
        spinAngle: 0,
        kind: t.kind
      });
    }

    // 3 1F Holographic Tactical Supply Terminals
    const stations = SHARED.MAPS.reactor_core?.supplyStations || [];
    for (const s of stations) {
      const grp = new THREE.Group();
      grp.position.set(s.x, s.y, s.z);

      const crateA = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.56, 0.66), crateMat);
      crateA.position.set(0, 0.40, 0);
      const latchA = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.10, 0.68), hazardMat);
      latchA.position.set(0, 0.46, 0);
      const crateB = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.38, 0.50), gunMetalMat);
      crateB.position.set(-0.18, 0.87, 0);

      // Side tactical console & glowing holographic ammo/grenade screen
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.35, 0.28), darkMat);
      stand.position.set(0.68, 0.72, 0);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.06), supplyHoloMat);
      screen.position.set(0.68, 1.48, 0);
      screen.rotation.x = -0.35;

      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.94, 3.6, 12, 1, true), supplyBeamMat);
      beam.position.y = 1.92;

      const floater = new THREE.Group();
      floater.position.y = 2.45;
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.30, 0), supplyHoloMat);
      const ringH = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 6, 16), supplyHoloMat);
      ringH.rotation.x = Math.PI / 2;
      floater.add(diamond, ringH);

      grp.add(crateA, latchA, crateB, stand, screen, beam, floater);
      pveWorldGroup.add(grp);
      pveSupplyFloaters.push(floater);
    }

    // 4 Spawn Gate Alert Beacons + Semi-Transparent Energy Gate Curtains
    const gates = SHARED.MAPS.reactor_core?.spawnGates || [];
    for (const g of gates) {
      const gBeaconMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
      const gCurtainMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
      const isWest = g.x < 0;
      const signX = isWest ? -27.55 : 27.55;
      const curbX = isWest ? -27.72 : 27.72;

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 4.4), gBeaconMat);
      topBar.position.set(signX, 3.62, g.z);
      const beaconL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.42, 8), gBeaconMat);
      beaconL.position.set(signX, 4.04, g.z - 2.1);
      const beaconR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.42, 8), gBeaconMat);
      beaconR.position.set(signX, 4.04, g.z + 2.1);
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.35), gCurtainMat);
      curtain.rotation.y = isWest ? Math.PI / 2 : -Math.PI / 2;
      curtain.position.set(curbX, 1.70, g.z);

      pveWorldGroup.add(topBar, beaconL, beaconR, curtain);
      pveGateLights.set(g.id, { beaconMat: gBeaconMat, curtainMat: gCurtainMat });
    }

    // Central High-Altitude Suspended Reactor Core & Circular Boss Elevator Platform (rises from shaft on spawn_intro)
    const corePedRing = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.09, 8, 28), cyanMat);
    corePedRing.rotation.x = Math.PI / 2;
    corePedRing.position.set(0, 0.48, 0);
    pveWorldGroup.add(corePedRing);

    const elevGroup = new THREE.Group();
    const elevDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.52, 0.34, 24), gunMetalMat);
    elevDeck.position.y = -0.17;
    const elevTopRim = new THREE.Mesh(new THREE.TorusGeometry(2.36, 0.08, 8, 28), cyanMat);
    elevTopRim.rotation.x = Math.PI / 2;
    elevTopRim.position.y = 0.02;
    const elevHazBand = new THREE.Mesh(new THREE.CylinderGeometry(2.40, 2.48, 0.14, 24), hazardMat);
    elevHazBand.position.y = -0.12;
    const elevShaftPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.15, 4.4, 14), darkMat);
    elevShaftPillar.position.y = -2.50;
    for (let ci = 0; ci < 4; ci++) {
      const a = (ci / 4) * Math.PI * 2 + Math.PI / 4;
      const lug = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.48), steelMat);
      lug.position.set(Math.sin(a) * 2.15, 0.04, Math.cos(a) * 2.15);
      lug.rotation.y = a;
      elevGroup.add(lug);
    }
    elevGroup.add(elevDeck, elevTopRim, elevHazBand, elevShaftPillar);
    elevGroup.position.set(0, 0.44, 0);

    const shaftGlowMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const shaftAperture = new THREE.Mesh(new THREE.RingGeometry(2.42, 2.85, 28), shaftGlowMat);
    shaftAperture.rotation.x = -Math.PI / 2;
    shaftAperture.position.set(0, 0.46, 0);
    shaftAperture.visible = false;
    const shaftDarkPit = new THREE.Mesh(
      new THREE.CircleGeometry(2.42, 24),
      new THREE.MeshBasicMaterial({ color: 0x020617 })
    );
    shaftDarkPit.rotation.x = -Math.PI / 2;
    shaftDarkPit.position.set(0, 0.435, 0);
    shaftDarkPit.visible = false;
    pveWorldGroup.add(elevGroup, shaftAperture, shaftDarkPit);
    pveCenterElevator = { group: elevGroup, aperture: shaftAperture, pit: shaftDarkPit, apertureMat: shaftGlowMat, lastBurstAt: 0 };

    const coreGrp = new THREE.Group();
    coreGrp.position.set(0, 6.75, 0);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), coreMat);
    const capT = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.65, 0.65, 8), gunMetalMat);
    capT.position.y = 1.25;
    const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.15, 0.55, 8), gunMetalMat);
    capB.position.y = -1.15;
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.08, 8, 24), ringMat);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.07, 8, 24), ringMat);
    ringB.rotation.x = Math.PI / 3;
    coreGrp.add(crystal, capT, capB, ringA, ringB);
    pveWorldGroup.add(coreGrp);
    pveCenterCore = { group: coreGrp, crystal, ringA, ringB, coreMat, ringMat };
  }

  function buildInfernoDecorativeProps(targetGroup, mats) {
    if (!targetGroup || !mats || !SHARED?.buildMergedBoxGeometryData) return;
    const beamBoxes = [];
    // Mid Avenue overhead timber pergola beams (running along Mid x: -12..+12, z: 2..10)
    for (let mx = -10.5; mx <= 10.5; mx += 3.5) {
      beamBoxes.push({ x: mx, y: 5.0, z: 2.0, w: 0.28, h: 0.24, d: 8.0 });
    }
    beamBoxes.push({ x: -11.0, y: 4.85, z: 2.0, w: 22.0, h: 0.2, d: 0.24 });
    beamBoxes.push({ x: -11.0, y: 4.85, z: 9.76, w: 22.0, h: 0.2, d: 0.24 });
    // Banana mid pergola beam + balcony shuttered beams
    beamBoxes.push({ x: -18.0, y: 4.6, z: -6.0, w: 10.0, h: 0.26, d: 0.28 });
    beamBoxes.push({ x: -18.0, y: 4.6, z: -3.2, w: 10.0, h: 0.26, d: 0.28 });
    // Church interior timber ceiling ribs & nave pews
    for (let cx = 3.5; cx <= 16.5; cx += 4.2) {
      beamBoxes.push({ x: cx, y: 6.55, z: -40.5, w: 0.45, h: 0.35, d: 8.0 });
    }
    beamBoxes.push({ x: 5.2, y: 1.4, z: -39.6, w: 5.0, h: 0.52, d: 0.55 });
    beamBoxes.push({ x: 5.2, y: 1.4, z: -34.0, w: 5.0, h: 0.52, d: 0.55 });

    // Metal lattice gate grille bars on Banana East wall (x ~ -8.8, z: -11.2..-8.6) + Church chandeliers
    const slateBoxes = [];
    for (let gz = -11.0; gz <= -8.8; gz += 0.55) {
      slateBoxes.push({ x: -8.8, y: 2.05, z: gz, w: 0.08, h: 2.1, d: 0.08 });
    }
    slateBoxes.push({ x: -8.85, y: 4.1, z: -11.2, w: 0.14, h: 0.12, d: 2.6 });
    for (const cx of [4.8, 10.0, 15.2]) {
      slateBoxes.push({ x: cx - 0.06, y: 4.85, z: -36.86, w: 0.12, h: 1.75, d: 0.12 });
      slateBoxes.push({ x: cx - 0.48, y: 4.75, z: -36.86, w: 0.96, h: 0.12, d: 0.12 });
      slateBoxes.push({ x: cx - 0.06, y: 4.75, z: -37.28, w: 0.12, h: 0.12, d: 0.96 });
    }

    // Church high stained-glass clerestory windows along North & South interior nave walls
    const stainedGlassBoxes = [];
    for (const wx of [3.0, 7.5, 12.0, 15.5]) {
      stainedGlassBoxes.push({ x: wx, y: 4.8, z: -40.6, w: 1.8, h: 1.5, d: 0.18 });
      stainedGlassBoxes.push({ x: wx, y: 4.8, z: -32.65, w: 1.8, h: 1.5, d: 0.18 });
    }

    // Tuscan Green Window Shutters (Banana bridge, A Ochre house, Vino Arcade, Moto, Mid)
    const shutterBoxes = [
      { x: -13.6, y: 5.0, z: -13.18, w: 1.6, h: 1.4, d: 0.16 },
      { x: -13.6, y: 5.0, z: -10.38, w: 1.6, h: 1.4, d: 0.16 },
      { x: 39.2, y: 3.8, z: 6.82, w: 1.8, h: 1.45, d: 0.16 },
      { x: 26.2, y: 5.1, z: 8.42, w: 1.5, h: 1.25, d: 0.16 },
      { x: 31.2, y: 5.1, z: 8.42, w: 1.5, h: 1.25, d: 0.16 },
      { x: 19.52, y: 4.1, z: 16.5, w: 0.16, h: 1.5, d: 1.6 },
      { x: 26.8, y: 3.6, z: -1.98, w: 1.7, h: 1.45, d: 0.16 },
      { x: -1.5, y: 3.4, z: 1.98, w: 1.8, h: 1.4, d: 0.16 },
      { x: 7.5, y: 3.4, z: 9.82, w: 1.8, h: 1.4, d: 0.16 }
    ];

    // Potted Cypress Trees + A Balcony Terracotta Flowerpots & Red Geranium Blooms
    const foliageBoxes = [];
    const planterBoxes = [];
    const flowerBoxes = [];
    const cypressSpots = [
      { x: -45.5, y: 0, z: 22.0 },
      { x: 21.0, y: 0.8, z: -31.5 },
      { x: -19.2, y: 1.4, z: -26.2 },
      { x: 46.2, y: 1.8, z: 10.5 },
      { x: 34.0, y: 0.8, z: -31.2 }
    ];
    cypressSpots.forEach((pt) => {
      planterBoxes.push({ x: pt.x - 0.75, y: pt.y, z: pt.z - 0.75, w: 1.5, h: 0.65, d: 1.5 });
      foliageBoxes.push({ x: pt.x - 0.55, y: pt.y + 0.65, z: pt.z - 0.55, w: 1.1, h: 2.2, d: 1.1 });
      foliageBoxes.push({ x: pt.x - 0.4, y: pt.y + 2.85, z: pt.z - 0.4, w: 0.8, h: 1.7, d: 0.8 });
      foliageBoxes.push({ x: pt.x - 0.22, y: pt.y + 4.55, z: pt.z - 0.22, w: 0.44, h: 1.1, d: 0.44 });
    });
    // Balcony flowerpots overlooking A Site & Pit (Image 2 top-left foreground)
    [30.3, 32.2, 34.1].forEach((fx) => {
      planterBoxes.push({ x: fx - 0.28, y: 4.05, z: 21.02, w: 0.56, h: 0.36, d: 0.42 });
      foliageBoxes.push({ x: fx - 0.24, y: 4.41, z: 21.04, w: 0.48, h: 0.22, d: 0.38 });
      flowerBoxes.push({ x: fx - 0.2, y: 4.63, z: 21.06, w: 0.4, h: 0.16, d: 0.34 });
    });

    const addBatched = (boxes, mat, tileMeters = 2.4) => {
      if (!boxes.length || !mat) return;
      const raw = SHARED.buildMergedBoxGeometryData(boxes, { tileMeters });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(raw.positions, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(raw.normals, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(raw.uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(raw.indices, 1));
      targetGroup.add(new THREE.Mesh(geo, mat));
    };
    addBatched(beamBoxes, mats.inferno_wood);
    addBatched(slateBoxes, mats.inferno_slate);
    addBatched(stainedGlassBoxes, mats.inferno_stained_glass, 1.8);
    addBatched(shutterBoxes, mats.inferno_green_shutter, 1.6);
    addBatched(planterBoxes, mats.inferno_brick);
    addBatched(foliageBoxes, mats.inferno_foliage);
    addBatched(flowerBoxes, mats.inferno_flower);
  }

  function rebuildMapWorld(mapId = "dust2") {
    if (!scene || !THREE || !SHARED) return;
    const targetMapId = SHARED.MAPS?.[mapId] ? mapId : "dust2";
    if (state.renderedMapId === targetMapId && mapGeometryGroup) return;

    if (!mapGeometryGroup) {
      mapGeometryGroup = new THREE.Group();
      scene.add(mapGeometryGroup);
    }
    disposeGroupChildren(mapGeometryGroup);

    const mapCfg = SHARED.getMapConfig(targetMapId);
    const mats = cachedMapMaterials || (cachedMapMaterials = createDust2Materials());
    const floorSize = mapCfg.floorSize || 80;
    const isReactor = targetMapId === "reactor_core";
    const isInferno = targetMapId === "inferno";
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(floorSize, floorSize),
      isReactor ? mats.concrete_floor : (isInferno ? mats.inferno_cobble_ground : mats.ground)
    );
    floor.rotation.x = -Math.PI / 2;
    mapGeometryGroup.add(floor);

    if (scene) {
      if (isReactor) {
        scene.background = new THREE.Color(0x0f172a);
        scene.fog = new THREE.FogExp2(0x0f172a, 0.0085);
      } else if (isInferno) {
        scene.background = new THREE.Color(0x9bc4e8);
        scene.fog = new THREE.FogExp2(0xd9d2c5, 0.0052);
      } else {
        scene.background = new THREE.Color(0xdcc9a3);
        scene.fog = new THREE.FogExp2(0xe3d2af, 0.0076);
      }
    }

    if (bTunnelLamp) {
      if (isInferno) {
        bTunnelLamp.position.set(9.5, 5.2, -36.8);
        bTunnelLamp.intensity = 1.05;
      } else if (targetMapId === "dust2") {
        bTunnelLamp.position.set(-24, 3.7, 2);
        bTunnelLamp.intensity = 0.85;
      } else {
        bTunnelLamp.intensity = 0;
      }
    }
    if (aDoorsLamp) {
      if (isInferno) {
        aDoorsLamp.position.set(-8.0, 2.5, 16.0);
        aDoorsLamp.intensity = 0.95;
      } else if (targetMapId === "dust2") {
        aDoorsLamp.position.set(24, 3.4, 13);
        aDoorsLamp.intensity = 0.5;
      } else {
        aDoorsLamp.intensity = 0;
      }
    }

    const rampTileMeters = isInferno ? 2.6 : 0;
    const groupedBoxes = new Map();
    for (const b of mapCfg.blocks) {
      if (b.kind === "ramp") {
        const rampMesh = new THREE.Mesh(createRampGeometry(b, rampTileMeters), mats[b.mat] || mats.sandstone);
        rampMesh.position.set(b.x, b.y, b.z);
        mapGeometryGroup.add(rampMesh);
      } else {
        const key = b.mat || "sandstone";
        if (!groupedBoxes.has(key)) groupedBoxes.set(key, []);
        groupedBoxes.get(key).push(b);
      }
    }
    groupedBoxes.forEach((boxes, matKey) => {
      const raw = SHARED.buildMergedBoxGeometryData(boxes, isInferno ? { tileMeters: 2.6 } : undefined);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(raw.positions, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(raw.normals, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(raw.uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(raw.indices, 1));
      mapGeometryGroup.add(new THREE.Mesh(geo, mats[matKey] || mats.sandstone));
    });

    if (targetMapId === "dust2") {
      addSiteDecal(mapGeometryGroup, "A", 35.4, 3.2, -25, -Math.PI / 2);
      addSiteDecal(mapGeometryGroup, "B", -35.4, 3.0, -21, Math.PI / 2);
      if (pveWorldGroup) pveWorldGroup.visible = false;
      if (pveDynamicGroup) pveDynamicGroup.visible = false;
    } else if (isInferno) {
      buildInfernoDecorativeProps(mapGeometryGroup, mats);
      addSiteDecal(mapGeometryGroup, "A", 36.8, 3.2, 8.45, 0);
      addSiteDecal(mapGeometryGroup, "A", 26.7, 4.6, 23.95, Math.PI);
      addSiteDecal(mapGeometryGroup, "B", -14.2, 4.0, -41.95, 0);
      addSiteDecal(mapGeometryGroup, "B", -20.95, 4.0, -31.0, Math.PI / 2);
      if (pveWorldGroup) pveWorldGroup.visible = false;
      if (pveDynamicGroup) pveDynamicGroup.visible = false;
    } else if (isReactor) {
      buildPveWorldProps();
      if (pveWorldGroup) pveWorldGroup.visible = true;
      if (pveDynamicGroup) pveDynamicGroup.visible = true;
    } else {
      addSiteDecal(mapGeometryGroup, "1V1", 17.65, 3.2, 0, -Math.PI / 2);
      addSiteDecal(mapGeometryGroup, "1V1", -17.65, 3.2, 0, Math.PI / 2);
      if (pveWorldGroup) pveWorldGroup.visible = false;
      if (pveDynamicGroup) pveDynamicGroup.visible = false;
    }
    if (!isReactor && pveBossRig) {
      if (typeof pveBossRig.dispose === "function") pveBossRig.dispose();
      if (pveBossRig.root?.parent) pveBossRig.root.parent.remove(pveBossRig.root);
      pveBossRig = null;
    }
    state.renderedMapId = targetMapId;
    state.buyBgFrozen = false;
    rebuildDemoProps(targetMapId);
  }

  let demoSiteZonesGroup = null;
  let worldC4Group = null;
  let worldC4LedMat = null;
  let worldC4BeaconMat = null;

  function ensureWorldC4Group() {
    if (worldC4Group || !scene || !THREE) return;
    worldC4Group = new THREE.Group();
    const brickMat = new THREE.MeshLambertMaterial({ color: 0x4b5338 });
    const strapMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    worldC4LedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    worldC4BeaconMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.26), brickMat);
    body.position.y = 0.07;
    const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.155, 0.27), strapMat);
    strapL.position.set(-0.1, 0.072, 0);
    const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.155, 0.27), strapMat);
    strapR.position.set(0.1, 0.072, 0);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.07), worldC4LedMat);
    led.position.set(0.05, 0.15, -0.04);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8), worldC4BeaconMat);
    beacon.position.y = 1.25;
    beacon.name = "c4Beacon";
    worldC4Group.add(body, strapL, strapR, led, beacon);
    worldC4Group.visible = false;
    scene.add(worldC4Group);
  }

  function rebuildDemoProps(targetMapId) {
    if (!scene || !THREE) return;
    if (demoSiteZonesGroup) {
      disposeGroupChildren(demoSiteZonesGroup);
      scene.remove(demoSiteZonesGroup);
      demoSiteZonesGroup = null;
    }
    const sites = SHARED?.MAPS?.[targetMapId]?.bombsites;
    if (!Array.isArray(sites) || sites.length === 0) return;

    demoSiteZonesGroup = new THREE.Group();
    const borderMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    const postMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const stripH = 0.04;
    const stripT = 0.16;

    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const y = Number(s.center?.y || 0) + 0.03;
      const w = Math.max(0.5, s.maxX - s.minX);
      const d = Math.max(0.5, s.maxZ - s.minZ);
      const cx = (s.minX + s.maxX) * 0.5;
      const cz = (s.minZ + s.maxZ) * 0.5;

      const north = new THREE.Mesh(new THREE.BoxGeometry(w, stripH, stripT), borderMat);
      north.position.set(cx, y, s.minZ);
      const south = new THREE.Mesh(new THREE.BoxGeometry(w, stripH, stripT), borderMat);
      south.position.set(cx, y, s.maxZ);
      const west = new THREE.Mesh(new THREE.BoxGeometry(stripT, stripH, d), borderMat);
      west.position.set(s.minX, y, cz);
      const east = new THREE.Mesh(new THREE.BoxGeometry(stripT, stripH, d), borderMat);
      east.position.set(s.maxX, y, cz);
      demoSiteZonesGroup.add(north, south, west, east);

      const corners = [
        [s.minX, s.minZ],
        [s.maxX, s.minZ],
        [s.minX, s.maxZ],
        [s.maxX, s.maxZ]
      ];
      for (const [px, pz] of corners) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.14), postMat);
        post.position.set(px, y + 0.27, pz);
        demoSiteZonesGroup.add(post);
      }
    }

    demoSiteZonesGroup.visible = state.activeMode === "demolition";
    scene.add(demoSiteZonesGroup);
    ensureWorldC4Group();
  }

  function syncDemoWorldProps(snap, nowMs) {
    const isDemo = Boolean(snap?.mode === "demolition" || state.activeMode === "demolition");
    if (demoSiteZonesGroup) {
      demoSiteZonesGroup.visible = isDemo;
    }
    if (!worldC4Group) return;
    const bomb = snap?.demolition?.bomb;
    if (!isDemo || !bomb || (bomb.state !== "dropped" && bomb.state !== "planted")) {
      worldC4Group.visible = false;
      return;
    }

    worldC4Group.visible = true;
    worldC4Group.position.set(bomb.x || 0, bomb.y || 0, bomb.z || 0);
    const beacon = worldC4Group.getObjectByName("c4Beacon");
    if (bomb.state === "dropped") {
      worldC4Group.rotation.y = (nowMs * 0.0016) % (Math.PI * 2);
      if (beacon) beacon.visible = true;
      if (worldC4BeaconMat) {
        worldC4BeaconMat.color.setHex(0xf59e0b);
        worldC4BeaconMat.opacity = 0.28 + 0.16 * Math.sin(nowMs * 0.006);
      }
      if (worldC4LedMat) worldC4LedMat.color.setHex(0xfbbf24);
      return;
    }

    // Planted C4: stationary, red pulsing LED + escalating beep audio
    worldC4Group.rotation.y = 0;
    if (beacon) beacon.visible = false;
    const remMs = Math.max(0, Number(bomb.explodeRemainingMs || 0));
    const intervalMs = remMs > 20000 ? 1000 : (remMs > 10000 ? 520 : (remMs > 5000 ? 260 : 135));
    if (nowMs - state.bombBeepLastAt >= intervalMs) {
      state.bombBeepLastAt = nowMs;
      if (worldC4LedMat) worldC4LedMat.color.setHex(0xffffff);
      fpsAudio.playBombCue("c4_beep", remMs < 8000 ? 0.48 : 0.36);
    } else if (worldC4LedMat) {
      const lit = (nowMs - state.bombBeepLastAt) < Math.min(110, intervalMs * 0.42);
      worldC4LedMat.color.setHex(lit ? 0xff2222 : 0x450a0a);
    }
  }

  function ensureWeaponRig(wId) {
    const safeId = SHARED?.WEAPONS?.[wId] ? wId : "";
    if (!safeId || !inspectGroup || !THREE) return null;
    let rig = weaponRigs.get(safeId);
    if (!rig) {
      rig = buildWeaponModel(safeId);
      rig.root.visible = false;
      applySkinToRig(rig, state.skinsMap[safeId] || "default", getEquippedWearForWeapon(safeId));
      inspectGroup.add(rig.root);
      weaponRigs.set(safeId, rig);
    }
    return rig;
  }

  function initThreeWorld() {
    if (renderer || !THREE || !SHARED) return true;
    try {
      const prof = getQualityProfile();
      state.pixelRatioScale = computeTargetPixelRatio(prof.pixelRatioCap);
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: state.settings.quality === "high",
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(state.pixelRatioScale);
      renderer.outputEncoding = THREE.sRGBEncoding || renderer.outputEncoding;
      renderer.shadowMap.enabled = false;
      renderer.autoClear = false;
      if (renderer.info) renderer.info.autoReset = false;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xdcc9a3);
      scene.fog = new THREE.FogExp2(0xe3d2af, 0.0076);

      camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.04, 200);
      camera.rotation.order = "YXZ";
      scene.add(camera);

      // Desert Hemisphere Bounce + Sun Directional Light (tunnel/explosion lights gated by quality preset)
      hemiLight = new THREE.HemisphereLight(0xfff5e0, 0x6e553b, prof.tunnelLights ? 0.62 : 0.76);
      scene.add(hemiLight);

      const sun = new THREE.DirectionalLight(0xfff0cc, 0.84);
      sun.position.set(34, 52, 26);
      scene.add(sun);

      // Gentle rim light on camera for crisp weapon bevels without overexposing arms
      const viewRimLight = new THREE.DirectionalLight(0xffffff, 0.14);
      viewRimLight.position.set(-2, 3, 2);
      camera.add(viewRimLight);

      bTunnelLamp = new THREE.PointLight(0xffd699, 0.85, 24);
      bTunnelLamp.position.set(-24, 3.7, 2);

      aDoorsLamp = new THREE.PointLight(0xffdfb0, 0.5, 18);
      aDoorsLamp.position.set(24, 3.4, 13);

      // Pre-allocate pooled explosion flash lights so detonations never trigger shader recompilation
      for (let i = 0; i < 2; i++) {
        explosionLightPool.push(new THREE.PointLight(0xffedd5, 0, 20));
      }

      cachedMapMaterials || (cachedMapMaterials = createDust2Materials());
      rebuildMapWorld(state.activeMapId || "dust2");

      viewmodelScene = new THREE.Scene();
      viewmodelCamera = new THREE.PerspectiveCamera(75, 16 / 9, 0.01, 10);
      viewmodelCamera.rotation.order = "YXZ";
      viewmodelScene.add(viewmodelCamera);

      vmHemiLight = new THREE.HemisphereLight(0xfff5e0, 0x6e553b, prof.tunnelLights ? 0.72 : 0.86);
      viewmodelScene.add(vmHemiLight);
      vmSunLight = new THREE.DirectionalLight(0xfff7e6, 0.92);
      vmSunLight.position.set(1.8, 3.2, 2.2);
      viewmodelScene.add(vmSunLight);
      const vmRimLight = new THREE.DirectionalLight(0xbfd8ff, 0.34);
      vmRimLight.position.set(-2.0, 1.4, -1.8);
      viewmodelScene.add(vmRimLight);

      const trailGeo = new THREE.BufferGeometry();
      const trailPositions = new Float32Array(BLADE_TRAIL_POINTS * 2 * 3);
      const trailColors = new Float32Array(BLADE_TRAIL_POINTS * 2 * 3);
      const trailIndices = [];
      for (let i = 0; i < BLADE_TRAIL_POINTS - 1; i++) {
        const v0 = i * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        trailIndices.push(v0, v1, v2, v1, v3, v2);
      }
      trailGeo.setIndex(trailIndices);
      trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
      trailGeo.setAttribute("color", new THREE.BufferAttribute(trailColors, 3));
      const trailMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      bladeTrailMesh = new THREE.Mesh(trailGeo, trailMat);
      bladeTrailMesh.frustumCulled = false;
      bladeTrailMesh.visible = false;
      bladeTrailHistory.length = 0;
      viewmodelScene.add(bladeTrailMesh);

      weaponAnchor = new THREE.Group();
      viewmodelScene.add(weaponAnchor);

      inspectGroup = new THREE.Group();
      weaponAnchor.add(inspectGroup);

      handsRig = buildFirstPersonHands();
      inspectGroup.add(handsRig.userData.rightHand);
      inspectGroup.add(handsRig.userData.leftHand);
      weaponAnchor.add(handsRig.userData.armLimbsGroup);

      stimSyringeGroup = buildStimSyringeRig();
      if (stimSyringeGroup) {
        stimSyringeGroup.visible = false;
        weaponAnchor.add(stimSyringeGroup);
      }

      // Lazy-build initial primary weapon only to avoid multi-second startup freeze on entry
      ensureWeaponRig(state.loadout?.primary || "ak47");
      syncActiveViewmodelWeapon("");

      muzzleMesh = new THREE.Group();
      const flashMatA = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const flashMatB = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      muzzleMesh.add(
        new THREE.Mesh(getSharedBoxGeo(0.11, 0.022, 0.022), flashMatA),
        new THREE.Mesh(getSharedBoxGeo(0.022, 0.11, 0.022), flashMatA),
        new THREE.Mesh(getSharedBoxGeo(0.045, 0.045, 0.075), flashMatB)
      );
      muzzleMesh.visible = false;
      inspectGroup.add(muzzleMesh);

      muzzleLight = new THREE.PointLight(0xfbbf24, 0, 7);
      applyQualitySettings();

      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(() => resizeRenderer());
        resizeObserver.observe(playfield);
      }
      window.addEventListener("resize", resizeRenderer, { passive: true });
      resizeRenderer();
      populateBuyCardSilhouettes();
      return true;
    } catch (err) {
      console.error("[FPS3D Init Error]", err);
      return false;
    }
  }

  function initPreviewWorld() {
    if (previewRenderer || !THREE || !ui.previewCanvas) return !!previewRenderer;
    try {
      const stageEl = ui.previewStage;
      const w = Math.max(220, stageEl?.clientWidth || 280);
      const h = Math.max(220, stageEl?.clientHeight || 280);
      const prof = getQualityProfile();
      previewRenderer = new THREE.WebGLRenderer({
        canvas: ui.previewCanvas,
        antialias: state.settings.quality === "high",
        alpha: true
      });
      previewRenderer.setPixelRatio(computeTargetPixelRatio(prof.previewPixelCap));
      previewRenderer.outputEncoding = THREE.sRGBEncoding || previewRenderer.outputEncoding;
      previewRenderer.shadowMap.enabled = false;
      previewRenderer.setSize(w, h, false);
      lastPreviewW = w;
      lastPreviewH = h;

      previewScene = new THREE.Scene();
      previewCamera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
      previewCamera.position.set(0, 1.15, 3.45);
      previewCamera.lookAt(0, 0.88, 0);

      previewScene.add(new THREE.HemisphereLight(0xfffbeb, 0x334155, 1.05));
      const key = new THREE.DirectionalLight(0xffffff, 1.1);
      key.position.set(2.4, 4.2, 3.0);
      previewScene.add(key);

      previewRimLight = new THREE.PointLight(0xef4444, 1.4, 8);
      previewRimLight.position.set(-1.6, 1.7, -1.2);
      previewScene.add(previewRimLight);

      const pedMat = new THREE.MeshLambertMaterial({ color: 0xc8aa7a });
      const ped = new THREE.Mesh(getSharedBoxGeo(1.15, 0.12, 1.15), pedMat);
      ped.position.set(0, -0.06, 0);
      previewScene.add(ped);
      const trim = new THREE.Mesh(getSharedBoxGeo(1.25, 0.04, 1.25), new THREE.MeshLambertMaterial({ color: 0x334155 }));
      trim.position.set(0, -0.13, 0);
      previewScene.add(trim);

      previewShadowMesh = createBlobShadowMesh(0.95);
      previewShadowMesh.position.set(0, 0.008, 0);
      previewScene.add(previewShadowMesh);
      return true;
    } catch (_) {
      return false;
    }
  }

  function syncPreviewCharacter() {
    if (!ui.previewCanvas || !THREE) return;
    if (!previewRenderer && !initPreviewWorld()) return;

    const stageEl = ui.previewStage;
    if (stageEl && previewCamera) {
      const w = Math.max(220, stageEl.clientWidth || 280);
      const h = Math.max(220, stageEl.clientHeight || 280);
      if (w !== lastPreviewW || h !== lastPreviewH) {
        lastPreviewW = w;
        lastPreviewH = h;
        previewRenderer.setSize(w, h, false);
        previewCamera.aspect = w / h;
        previewCamera.updateProjectionMatrix();
      }
    }

    const team = state.selectedTeam === "blue" ? "blue" : "red";
    const wId = state.configWeaponId || state.loadout.primary || "ak47";
    const sId = state.skinsMap[wId] || "default";
    const wearId = getEquippedWearForWeapon(wId);

    if (!previewOperatorMesh || previewOperatorTeam !== team) {
      if (previewOperatorMesh) previewScene.remove(previewOperatorMesh);
      previewOperatorMesh = createRemotePlayerMesh(
        {
          userId: "__preview__",
          username: "",
          team,
          x: 0,
          y: 0,
          z: 0,
          weaponId: wId,
          skinId: sId
        },
        { skipAdd: true, skipTag: true, skipShadow: true }
      );
      previewOperatorMesh.position.set(0, 0, 0);
      previewOperatorMesh.rotation.y = state.previewYaw;
      previewScene.add(previewOperatorMesh);
      previewOperatorTeam = team;
    } else {
      syncRemoteWeaponVisual(previewOperatorMesh, wId, sId, wearId);
    }
    syncRemoteWeaponVisual(previewOperatorMesh, wId, sId, wearId);

    if (previewRimLight) {
      previewRimLight.color.setHex(team === "red" ? 0xef4444 : 0x3b82f6);
    }
    previewRenderer.render(previewScene, previewCamera);
  }

  function applyPodiumPose(mesh, poseId, phaseSec = 0) {
    const ud = mesh?.userData;
    const poses = SHARED?.PODIUM_POSES;
    if (!ud || !poses) return;
    const pose = poses[poseId] || poses.champion;
    const sway = Math.sin(phaseSec * 2.2) * 0.025;
    const pulse = Math.sin(phaseSec * 3.1) * 0.05;

    if (ud.leftLeg) {
      ud.leftLeg.rotation.set(pose.leftLegX, 0, pose.leftLegZ);
    }
    if (ud.rightLeg) {
      ud.rightLeg.rotation.set(pose.rightLegX, 0, pose.rightLegZ);
    }
    if (ud.upperBody) {
      ud.upperBody.position.y = pose.upperY + sway * 0.4;
      ud.upperBody.rotation.set(pose.upperPitch + sway * 0.35, pose.upperYaw, 0);
    }
    if (ud.headGroup) {
      ud.headGroup.rotation.set(pose.headPitch + sway * 0.5, pose.headYaw, pose.headRoll);
    }
    if (ud.leftArmGroup) {
      const armPulse = pose.id === "champion" ? pulse * 1.4 : sway * 0.6;
      ud.leftArmGroup.rotation.set(pose.leftArmX + armPulse, 0, pose.leftArmZ);
    }
    if (ud.rightArmGroup) {
      ud.rightArmGroup.rotation.set(pose.rightArmX - sway * 0.4, 0, pose.rightArmZ);
    }
    if (ud.gunAnchor) {
      ud.gunAnchor.position.set(pose.gunPos[0], pose.gunPos[1], pose.gunPos[2]);
      ud.gunAnchor.rotation.set(pose.gunRot[0], pose.gunRot[1], pose.gunRot[2]);
    }
  }

  function clearEndLineup() {
    if (ui.cs2Cards) ui.cs2Cards.textContent = "";
    while (state.endLineupEntries.length > 0) {
      const entry = state.endLineupEntries.pop();
      if (endLineupGroup && entry?.mesh) endLineupGroup.remove(entry.mesh);
      if (endLineupGroup && entry?.shadowMesh) endLineupGroup.remove(entry.shadowMesh);
      if (entry?.mvpFx) {
        if (endLineupGroup && entry.mvpFx.group) endLineupGroup.remove(entry.mvpFx.group);
        entry.mvpFx.disposables.forEach((d) => { try { d.dispose(); } catch (_) {} });
      }
      if (entry?.mesh?.userData?.weaponRigCache) entry.mesh.userData.weaponRigCache.clear();
    }
    if (endLineupGroup) endLineupGroup.visible = false;
  }

  function createMvpGoldenFx(px, py, pz) {
    if (!THREE || !endLineupGroup) return null;
    const fxGroup = new THREE.Group();
    fxGroup.position.set(px, py, pz);
    const disposables = [];

    // 1. Floor golden rings (additive glow)
    const innerRingGeo = new THREE.RingGeometry(0.42, 0.72, 28);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.032;
    fxGroup.add(innerRing);
    disposables.push(innerRingGeo, innerRingMat);

    const outerRingGeo = new THREE.RingGeometry(0.78, 1.06, 28);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.034;
    fxGroup.add(outerRing);
    disposables.push(outerRingGeo, outerRingMat);

    // 2. Rotating segmented golden rune orbit at feet
    const runeOrbit = new THREE.Group();
    runeOrbit.position.y = 0.05;
    const runeMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });
    disposables.push(runeMat);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const bar = new THREE.Mesh(getSharedBoxGeo(0.24, 0.03, 0.06), runeMat);
      bar.position.set(Math.cos(ang) * 0.88, 0, Math.sin(ang) * 0.88);
      bar.rotation.y = -ang + Math.PI / 2;
      runeOrbit.add(bar);
    }
    fxGroup.add(runeOrbit);

    // 3. Soft open-ended golden aura column & light beams
    const auraGeo = new THREE.CylinderGeometry(0.68, 0.92, 2.5, 24, 1, true);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.position.y = 1.26;
    fxGroup.add(auraMesh);
    disposables.push(auraGeo, auraMat);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    disposables.push(beamMat);
    const beams = [];
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const beam = new THREE.Mesh(getSharedBoxGeo(0.08, 2.55, 0.08), beamMat);
      beam.position.set(Math.cos(ang) * 0.72, 1.28, Math.sin(ang) * 0.72);
      fxGroup.add(beam);
      beams.push(beam);
    }

    // 4. Floating golden diamond-crown emblem above MVP's head
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 2.18, 0);
    const crownMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    disposables.push(crownMat, coreMat);
    const crownBase = new THREE.Mesh(getSharedBoxGeo(0.32, 0.06, 0.32), crownMat);
    crownGroup.add(crownBase);
    [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12], [0, 0]].forEach(([cx, cz], idx) => {
      const spike = new THREE.Mesh(
        getSharedBoxGeo(idx === 4 ? 0.10 : 0.07, idx === 4 ? 0.16 : 0.11, idx === 4 ? 0.10 : 0.07),
        idx === 4 ? coreMat : crownMat
      );
      spike.position.set(cx, idx === 4 ? 0.10 : 0.07, cz);
      crownGroup.add(spike);
    });
    fxGroup.add(crownGroup);

    // 5. Rising golden voxel sparkles
    const sparkleMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });
    disposables.push(sparkleMat);
    const sparkles = [];
    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Mesh(getSharedBoxGeo(0.055, 0.055, 0.055), sparkleMat);
      const radius = 0.52 + (i % 3) * 0.18;
      const angle = (i / 12) * Math.PI * 2;
      sp.userData = { radius, angle, speed: 0.55 + (i % 4) * 0.16, offset: i / 12 };
      fxGroup.add(sp);
      sparkles.push(sp);
    }

    // 6. Warm golden highlight light on MVP operator
    const light = new THREE.PointLight(0xfbbf24, 1.9, 4.6);
    light.position.set(0, 1.95, 0.85);
    fxGroup.add(light);

    endLineupGroup.add(fxGroup);
    return { group: fxGroup, runeOrbit, auraMesh, auraMat, innerRingMat, outerRingMat, crownGroup, sparkles, light, disposables };
  }

  function animateMvpGoldenFx(fx, sec) {
    if (!fx) return;
    const pulse = 0.5 + 0.5 * Math.sin(sec * 3.4);
    if (fx.runeOrbit) fx.runeOrbit.rotation.y = sec * 0.85;
    if (fx.auraMesh) fx.auraMesh.rotation.y = -sec * 0.4;
    if (fx.auraMat) fx.auraMat.opacity = 0.10 + pulse * 0.08;
    if (fx.innerRingMat) fx.innerRingMat.opacity = 0.62 + pulse * 0.28;
    if (fx.outerRingMat) fx.outerRingMat.opacity = 0.24 + pulse * 0.20;
    if (fx.crownGroup) {
      fx.crownGroup.rotation.y = sec * 1.45;
      fx.crownGroup.position.y = 2.16 + Math.sin(sec * 2.8) * 0.055;
    }
    if (fx.light) fx.light.intensity = 1.65 + pulse * 0.6;
    for (let i = 0; i < fx.sparkles.length; i++) {
      const sp = fx.sparkles[i];
      const u = sp.userData;
      const cycle = (sec * u.speed + u.offset) % 1;
      const ang = u.angle + sec * 1.1;
      sp.position.set(
        Math.cos(ang) * u.radius,
        0.12 + cycle * 2.25,
        Math.sin(ang) * u.radius
      );
      const sc = Math.sin(cycle * Math.PI) * 1.15;
      sp.scale.setScalar(Math.max(0.05, sc));
      sp.rotation.y = sec * 3.0 + i;
    }
  }

  function setEndLineupView(viewMode) {
    const hasRed = state.endLineupEntries.some((e) => e.player.team === "red");
    const hasBlue = state.endLineupEntries.some((e) => e.player.team === "blue");
    let next = viewMode === "red" || viewMode === "blue" ? viewMode : "both";
    if (next === "red" && !hasRed) next = hasBlue ? "blue" : "both";
    if (next === "blue" && !hasBlue) next = hasRed ? "red" : "both";
    state.endViewMode = next;
    state.endCamOrbitYaw = 0;
    [
      [ui.cs2TabBoth, "both"],
      [ui.cs2TabRed, "red"],
      [ui.cs2TabBlue, "blue"]
    ].forEach(([btn, key]) => {
      if (btn) btn.classList.toggle("active", next === key);
    });
    updateEndLineupCardVisibility();
  }

  function updateEndLineupCardVisibility() {
    const view = state.endViewMode;
    for (let i = 0; i < state.endLineupEntries.length; i++) {
      const entry = state.endLineupEntries[i];
      if (!entry.cardEl) continue;
      const show = view === "both" || entry.player.team === view;
      entry.cardEl.style.display = show ? "flex" : "none";
    }
  }

  function cycleEndLineupPose(entryIdx) {
    const entry = state.endLineupEntries[entryIdx];
    const poseOrder = Object.keys(SHARED?.PODIUM_POSES || {});
    if (!entry || !poseOrder.length) return;
    const curIdx = poseOrder.indexOf(entry.player.poseId);
    const nextPoseId = poseOrder[(curIdx + 1) % poseOrder.length];
    entry.player.poseId = nextPoseId;
    if (entry.mesh) applyPodiumPose(entry.mesh, nextPoseId, state.endLineupAnimSec);
    if (entry.poseBtn) {
      const poseDef = SHARED.PODIUM_POSES[nextPoseId];
      entry.poseBtn.textContent = `Pose: ${poseDef ? poseDef.label : nextPoseId}`;
    }
  }

  function buildCs2PlayerCard(entry, entryIdx, selfId, isCompact) {
    const p = entry.player;
    const card = document.createElement("div");
    card.className = `fps3d-cs2-card team-${p.team}${p.isMvp ? " is-mvp" : ""}${isCompact ? " is-compact" : ""}`;

    const head = document.createElement("div");
    head.className = "fps3d-cs2-head";
    const nm = document.createElement("span");
    nm.className = "fps3d-cs2-name";
    nm.textContent = p.username;
    const badges = document.createElement("div");
    badges.className = "fps3d-cs2-badges";
    if (p.isMvp) {
      const mvp = document.createElement("span");
      mvp.className = "fps3d-tag-mini mvp";
      mvp.textContent = "MVP";
      badges.appendChild(mvp);
    }
    if (selfId && p.userId === selfId) {
      const me = document.createElement("span");
      me.className = "fps3d-tag-mini me";
      me.textContent = "我";
      badges.appendChild(me);
    }
    head.append(nm, badges);

    const evalBox = document.createElement("div");
    evalBox.className = "fps3d-cs2-eval";
    const titlePill = document.createElement("span");
    titlePill.className = `fps3d-cs2-title-pill tone-${p.tone || "cyan"}`;
    titlePill.textContent = `「${p.title}」`;
    const comment = document.createElement("div");
    comment.className = "fps3d-cs2-comment";
    comment.textContent = p.comment || "稳健发挥";
    evalBox.append(titlePill, comment);

    const stats = document.createElement("div");
    stats.className = "fps3d-cs2-stats";
    const kdVal = p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : Number(p.kills).toFixed(2);
    const statItems = [
      ["击杀 / 死亡", `${p.kills}/${p.deaths} (${kdVal})`],
      ["总伤害", String(p.damage)],
      ["爆头", `${p.headshots} (${p.hsRate}%)`],
      [p.accuracy !== null ? "命中率" : "最高连杀", p.accuracy !== null ? `${p.accuracy}%` : `${p.bestStreak} 连杀`]
    ];
    statItems.forEach(([label, val]) => {
      const cell = document.createElement("div");
      cell.className = "fps3d-cs2-stat";
      const sp = document.createElement("span");
      sp.textContent = label;
      const st = document.createElement("strong");
      st.textContent = val;
      cell.append(sp, st);
      stats.appendChild(cell);
    });

    const foot = document.createElement("div");
    foot.className = "fps3d-cs2-foot";
    const wDef = SHARED?.WEAPONS?.[p.weaponId];
    const sDef = SHARED?.SKINS?.[p.skinId];
    const wLabel = wDef ? wDef.shortName : p.weaponId;
    const sLabel = sDef && p.skinId !== "default" ? `·${sDef.name}` : "";
    const wpn = document.createElement("span");
    wpn.className = "fps3d-cs2-weapon";
    wpn.textContent = `${wLabel}${sLabel}`;

    const poseBtn = document.createElement("button");
    poseBtn.type = "button";
    poseBtn.className = "fps3d-cs2-pose-btn";
    poseBtn.setAttribute("data-cs2-pose-idx", String(entryIdx));
    const poseLabel = SHARED?.PODIUM_POSES?.[p.poseId]?.label || p.poseId;
    poseBtn.textContent = `Pose: ${poseLabel}`;
    poseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      cycleEndLineupPose(entryIdx);
    });
    foot.append(wpn, poseBtn);

    card.append(head, evalBox, stats, foot);
    entry.cardEl = card;
    entry.poseBtn = poseBtn;
    return card;
  }

  function syncEndLineupStage(snap) {
    clearEndLineup();
    if (!snap || !THREE || !scene || !SHARED?.computeMatchAwardsAndPodium) return;

    if (!endLineupGroup) {
      endLineupGroup = new THREE.Group();
      scene.add(endLineupGroup);
    }
    endLineupGroup.visible = true;

    const awardsData = SHARED.computeMatchAwardsAndPodium(snap.players, { mode: snap.mode });
    const allRanked = awardsData.allRanked || [];
    const redList = allRanked.filter((p) => p.team === "red");
    const blueList = allRanked.filter((p) => p.team === "blue");
    const curMapId = snap.mapId || state.activeMapId;
    const mapCfg = SHARED?.getMapConfig?.(curMapId);
    const isDuel = curMapId === "duel";
    const zBase = Number.isFinite(mapCfg?.podiumZ) ? mapCfg.podiumZ : (isDuel ? 5.6 : 14.0);
    const bothTeamsPresent = redList.length > 0 && blueList.length > 0;
    const totalCount = allRanked.length;
    const selfId = getActiveSelfUserId();

    const layoutRow = (teamList, centerX, maxSpan, yawAngle) => {
      const n = teamList.length;
      if (n === 0) return;
      const step = n <= 1 ? 0 : Math.min(2.15, maxSpan / (n - 1));
      const startX = centerX - (step * (n - 1)) * 0.5;
      teamList.forEach((player, i) => {
        const px = startX + i * step;
        const py = SHARED.getSupportingGroundY(px, 0.5, zBase, SHARED.PLAYER_RADIUS, state.activeMapId);
        const mesh = createRemotePlayerMesh(
          {
            userId: player.userId,
            username: player.username,
            team: player.team,
            x: px,
            y: py,
            z: zBase,
            weaponId: player.weaponId,
            skinId: player.skinId
          },
          { skipAdd: true, skipTag: true, skipShadow: true, articulated: true }
        );
        mesh.position.set(px, py, zBase);
        mesh.rotation.y = yawAngle;
        syncRemoteWeaponVisual(mesh, player.weaponId, player.skinId, player.skinWear || "FN");
        applyPodiumPose(mesh, player.poseId, 0);
        endLineupGroup.add(mesh);

        const shadowMesh = createBlobShadowMesh(0.96);
        shadowMesh.position.set(px, py + 0.025, zBase);
        endLineupGroup.add(shadowMesh);

        const mvpFx = player.isMvp ? createMvpGoldenFx(px, py, zBase) : null;
        if (mvpFx) animateMvpGoldenFx(mvpFx, 0);

        const entry = {
          player: { ...player },
          mesh,
          shadowMesh,
          mvpFx,
          x: px,
          y: py,
          z: zBase,
          lastSx: -9999,
          lastSy: -9999,
          cardEl: null,
          poseBtn: null
        };
        const idx = state.endLineupEntries.length;
        state.endLineupEntries.push(entry);
        if (ui.cs2Cards) {
          const card = buildCs2PlayerCard(entry, idx, selfId, totalCount > 5);
          ui.cs2Cards.appendChild(card);
        }
      });
    };

    if (bothTeamsPresent) {
      const halfSpan = isDuel ? 3.2 : 6.4;
      const offset = isDuel ? 2.4 : 4.25;
      layoutRow(redList, -offset, halfSpan, Math.PI + 0.08);
      layoutRow(blueList, offset, halfSpan, Math.PI - 0.08);
    } else if (redList.length > 0) {
      layoutRow(redList, 0, isDuel ? 6.0 : 12.0, Math.PI);
    } else if (blueList.length > 0) {
      layoutRow(blueList, 0, isDuel ? 6.0 : 12.0, Math.PI);
    }

    if (ui.cs2TabBoth) ui.cs2TabBoth.style.display = bothTeamsPresent ? "inline-flex" : "none";
    if (ui.cs2TabRed) ui.cs2TabRed.style.display = redList.length > 0 ? "inline-flex" : "none";
    if (ui.cs2TabBlue) ui.cs2TabBlue.style.display = blueList.length > 0 ? "inline-flex" : "none";

    const winnerTeam = snap.winnerTeam || "red";
    const defaultView = !bothTeamsPresent
      ? (redList.length > 0 ? "red" : "blue")
      : (totalCount <= 6 ? "both" : (winnerTeam === "blue" ? "blue" : "red"));
    state.endCamSnapNext = true;
    state.endLineupAnimSec = 0;
    setEndLineupView(defaultView);
  }

  function updateEndLineupFrame(dt) {
    if (!camera || !playfield || state.endLineupEntries.length === 0) return;
    state.endLineupAnimSec += dt;

    for (let i = 0; i < state.endLineupEntries.length; i++) {
      const entry = state.endLineupEntries[i];
      if (entry.mesh) applyPodiumPose(entry.mesh, entry.player.poseId, state.endLineupAnimSec + i * 0.95);
      if (entry.mvpFx) animateMvpGoldenFx(entry.mvpFx, state.endLineupAnimSec);
    }

    const view = state.endViewMode;
    const activeEntries = state.endLineupEntries.filter((e) => view === "both" || e.player.team === view);
    const list = activeEntries.length > 0 ? activeEntries : state.endLineupEntries;
    let minX = Infinity;
    let maxX = -Infinity;
    let sumY = 0;
    let zBase = 14.0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.x < minX) minX = e.x;
      if (e.x > maxX) maxX = e.x;
      sumY += e.y;
      zBase = e.z;
    }
    const centerX = (minX + maxX) * 0.5;
    const avgY = sumY / list.length;
    const spanX = Math.max(2.2, maxX - minX);
    const aspect = Math.max(1.1, (playfield.clientWidth || 1280) / Math.max(360, playfield.clientHeight || 720));
    const fovRad = (44 * Math.PI) / 180;
    const distForWidth = (spanX * 0.5 + 1.55) / (Math.tan(fovRad * 0.5) * aspect);
    const dist = clamp(Math.max(5.5, distForWidth), 5.5, 11.4);

    const autoDrift = state.endDragging ? 0 : Math.sin(state.endLineupAnimSec * 0.35) * 0.045;
    const orbit = clamp(state.endCamOrbitYaw + autoDrift, -0.45, 0.45);
    _endCamGoal.set(
      centerX + Math.sin(orbit) * dist,
      avgY + 1.56,
      zBase + Math.cos(orbit) * dist
    );
    _endLookGoal.set(centerX, avgY + 0.66, zBase);

    if (state.endCamSnapNext) {
      camera.position.copy(_endCamGoal);
      _endLookCur.copy(_endLookGoal);
      state.endCamSnapNext = false;
    } else {
      const lerpAmt = Math.min(1, dt * 6.5);
      camera.position.lerp(_endCamGoal, lerpAmt);
      _endLookCur.lerp(_endLookGoal, lerpAmt);
    }
    camera.lookAt(_endLookCur);
    camera.rotation.z = 0;
    camera.updateMatrixWorld();

    const pw = playfield.clientWidth || 1280;
    const ph = playfield.clientHeight || 720;
    for (let i = 0; i < state.endLineupEntries.length; i++) {
      const entry = state.endLineupEntries[i];
      if (!entry.cardEl || entry.cardEl.style.display === "none") continue;
      _projVec.set(entry.x, entry.y + 0.06, entry.z + 0.54);
      _projVec.project(camera);
      const rawSx = (_projVec.x * 0.5 + 0.5) * pw;
      const rawSy = (-_projVec.y * 0.5 + 0.5) * ph;
      const cardW = entry.cardEl.offsetWidth || 172;
      const cardH = entry.cardEl.offsetHeight || 168;
      const sx = clamp(rawSx - cardW * 0.5, 8, Math.max(8, pw - cardW - 8));
      const sy = clamp(rawSy, 74, Math.max(74, ph - cardH - 26));
      if (Math.abs(sx - entry.lastSx) >= 0.5 || Math.abs(sy - entry.lastSy) >= 0.5) {
        entry.lastSx = sx;
        entry.lastSy = sy;
        entry.cardEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      }
    }
  }

  function resizeRenderer() {
    if (!renderer || !camera || !playfield) return;
    const w = Math.max(320, playfield.clientWidth || 1280);
    const h = Math.max(180, playfield.clientHeight || 720);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (viewmodelCamera) {
      viewmodelCamera.aspect = w / h;
      viewmodelCamera.updateProjectionMatrix();
    }
    state.buyBgFrozen = false;
  }

  // ========================================================================
  // Sculpted, Articulated Faction Character Models (Red T vs Blue CT)
  // ========================================================================
  function createNameTagSprite(text, team) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 56;
    const g = c.getContext("2d");
    g.fillStyle = team === "red" ? "rgba(185,28,28,0.88)" : "rgba(29,78,216,0.88)";
    g.fillRect(16, 8, 224, 40);
    g.fillStyle = "#ffffff";
    g.font = "bold 24px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(text || "玩家").slice(0, 12), 128, 29);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(1.4, 0.32, 1);
    sp.position.set(0, 2.18, 0);
    return sp;
  }

  function getRemoteFactionMaterials(team) {
    const key = team === "red" ? "red" : "blue";
    if (remoteFactionMatCache.has(key)) return remoteFactionMatCache.get(key);
    const isRed = key === "red";
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xc28966 });
    const bootMat = new THREE.MeshLambertMaterial({ color: 0x1b1e23 });

    const camoTex = makeCanvasTexture((g, s) => {
      g.fillStyle = isRed ? "#c2a478" : "#182d4a";
      g.fillRect(0, 0, s, s);
      g.fillStyle = isRed ? "#a7895e" : "#122238";
      for (let i = 0; i < 20; i++) g.fillRect((i * 5) % s, (i * 7) % s, 3, 2);
    }, 1, 2, 16);

    const pantsMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: camoTex });
    const vestMat = new THREE.MeshLambertMaterial({ color: isRed ? 0xb91c1c : 0x2563eb });
    const armorMat = new THREE.MeshLambertMaterial({ color: isRed ? 0x3b1812 : 0x1e293b });
    const accentMat = new THREE.MeshLambertMaterial({ color: isRed ? 0xf97316 : 0x38bdf8 });
    const beaconMat = isRed ? null : new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const faceTex = makeCanvasTexture((g, s) => {
      g.fillStyle = isRed ? "#c28966" : "#1f252e";
      g.fillRect(0, 0, s, s);
      if (isRed) {
        g.fillStyle = "#b91c1c";
        g.fillRect(0, 0, s, 4);
        g.fillStyle = "#111827";
        g.fillRect(2, 5, 5, 3); g.fillRect(9, 5, 5, 3); g.fillRect(7, 6, 2, 1);
        g.fillStyle = "#7f1d1d";
        g.fillRect(1, 10, s - 2, 6);
      } else {
        g.fillStyle = "#38bdf8";
        g.fillRect(2, 5, 12, 4);
        g.fillStyle = "#bae6fd";
        g.fillRect(3, 6, 3, 1); g.fillRect(10, 6, 3, 1);
        g.fillStyle = "#0f172a";
        g.fillRect(5, 11, 6, 4);
      }
    }, 1, 1, 16);
    const faceMat = new THREE.MeshLambertMaterial({ map: faceTex });

    const bundle = {
      isRed,
      skinMat,
      bootMat,
      pantsMat,
      vestMat,
      armorMat,
      accentMat,
      beaconMat,
      faceMat,
      headMats: [
        isRed ? skinMat : armorMat,
        isRed ? skinMat : armorMat,
        isRed ? skinMat : armorMat,
        isRed ? skinMat : armorMat,
        isRed ? skinMat : armorMat,
        faceMat
      ]
    };
    remoteFactionMatCache.set(key, bundle);
    return bundle;
  }

  function disposeRemotePlayerMesh(mesh) {
    if (!mesh) return;
    if (scene) scene.remove(mesh);
    const ud = mesh.userData;
    if (ud?.shadowMesh && scene) {
      scene.remove(ud.shadowMesh);
      ud.shadowMesh = null;
    }
    if (ud?.nameTag) {
      if (ud.nameTag.material?.map) ud.nameTag.material.map.dispose();
      if (ud.nameTag.material) ud.nameTag.material.dispose();
      ud.nameTag = null;
    }
    if (ud?.weaponRigCache) ud.weaponRigCache.clear();
  }

  function createRemotePlayerMesh(player, opts = {}) {
    const group = new THREE.Group();
    const fm = getRemoteFactionMaterials(player.team);
    const { isRed, skinMat, bootMat, pantsMat, vestMat, armorMat, accentMat, beaconMat, headMats } = fm;

    const addBox = (p, w, h, d, x, y, z, mat, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(getSharedBoxGeo(w, h, d), mat);
      m.position.set(x, y, z);
      if (rx) m.rotation.x = rx;
      if (rz) m.rotation.z = rz;
      p.add(m);
      return m;
    };

    // High-Detail Voxel Legs + Projecting 3D Knee-Pads + Stepped Combat Boots (hip pivot at y = 0.78)
    const makeLeg = (sideX) => {
      const leg = new THREE.Group();
      leg.position.set(sideX, 0.78, 0);
      addBox(leg, 0.21, 0.36, 0.22, 0, -0.18, 0, pantsMat); // Thigh
      addBox(leg, 0.19, 0.12, 0.25, 0, -0.37, -0.02, armorMat); // Knee pad armor voxel
      addBox(leg, 0.17, 0.28, 0.18, 0, -0.52, 0, pantsMat); // Calf
      // Stepped Voxel Combat Boot
      addBox(leg, 0.18, 0.04, 0.28, 0, -0.755, -0.045, armorMat);
      addBox(leg, 0.16, 0.11, 0.24, 0, -0.69, -0.03, bootMat);
      addBox(leg, 0.14, 0.07, 0.08, 0, -0.71, -0.16, bootMat);
      if (!isRed && sideX > 0) addBox(leg, 0.07, 0.21, 0.14, 0.12, -0.18, 0, armorMat); // CT drop holster
      mergeGroupChildrenByMaterial(leg);
      group.add(leg);
      return leg;
    };
    const leftLeg = makeLeg(-0.14);
    const rightLeg = makeLeg(0.14);

    // Pelvis + Pouched Tactical Utility Belt
    addBox(group, 0.44, 0.15, 0.26, 0, 0.79, 0, pantsMat);
    addBox(group, 0.48, 0.07, 0.30, 0, 0.85, 0, armorMat);
    [-0.17, 0, 0.17].forEach((px) => addBox(group, 0.10, 0.11, 0.07, px, 0.84, -0.17, armorMat));

    // Upper Body Group (pivots cleanly with aim pitch)
    const upperBody = new THREE.Group();
    upperBody.position.set(0, 0.88, 0);
    group.add(upperBody);

    // Stepped Voxel Chest Rig, Plate Carrier, Front Mag Pouches & Tactical Backpack
    addBox(upperBody, 0.45, 0.54, 0.28, 0, 0.27, 0, isRed ? pantsMat : vestMat);
    addBox(upperBody, 0.50, 0.42, 0.34, 0, 0.29, 0, vestMat);
    [-0.13, 0, 0.13].forEach((mx) => addBox(upperBody, 0.09, 0.14, 0.06, mx, 0.21, -0.19, armorMat));
    addBox(upperBody, 0.34, 0.38, 0.14, 0, 0.30, 0.22, armorMat); // Backpack

    if (isRed) {
      // T-Side: Stepped Desert Scarf Collar + Diagonal Bandolier
      addBox(upperBody, 0.38, 0.09, 0.34, 0, 0.54, 0, accentMat);
      addBox(upperBody, 0.09, 0.50, 0.37, 0, 0.29, 0, armorMat, 0, 0.52);
    } else {
      // CT-Side: Armored Voxel Shoulder Pauldrons & Team Beacon Block
      [-0.31, 0.31].forEach((sx) => addBox(upperBody, 0.16, 0.18, 0.24, sx, 0.46, 0, armorMat));
      addBox(upperBody, 0.08, 0.045, 0.08, 0.32, 0.57, 0, beaconMat);
    }

    // Voxel Neck + Pixel-Art Textured Head + Stepped T/CT Headgear
    const headParent = opts.articulated ? new THREE.Group() : upperBody;
    const headOffsetY = opts.articulated ? -0.56 : 0;
    if (opts.articulated) {
      headParent.position.set(0, 0.56, 0);
      upperBody.add(headParent);
    }
    addBox(headParent, 0.16, 0.10, 0.16, 0, 0.55 + headOffsetY, 0, skinMat);
    const head = new THREE.Mesh(getSharedBoxGeo(0.36, 0.36, 0.36), headMats);
    head.position.set(0, 0.74 + headOffsetY, 0);
    headParent.add(head);

    if (isRed) {
      // T-Side: Stepped Crimson Bandana Crown + Trailing Tie Voxels
      addBox(headParent, 0.38, 0.09, 0.38, 0, 0.88 + headOffsetY, 0, vestMat);
      addBox(headParent, 0.08, 0.15, 0.05, 0.11, 0.78 + headOffsetY, 0.21, vestMat, 0.35);
      addBox(headParent, 0.08, 0.12, 0.05, -0.02, 0.79 + headOffsetY, 0.21, vestMat, 0.22);
    } else {
      // CT-Side: Multi-Tier Voxel FAST Kevlar Helmet + Side Rails + NVG Shroud + Mic Boom
      addBox(headParent, 0.42, 0.13, 0.42, 0, 0.89 + headOffsetY, 0.01, armorMat);
      addBox(headParent, 0.34, 0.07, 0.34, 0, 0.96 + headOffsetY, 0.01, armorMat);
      addBox(headParent, 0.06, 0.14, 0.24, -0.22, 0.80 + headOffsetY, 0.04, armorMat);
      addBox(headParent, 0.06, 0.14, 0.24, 0.22, 0.80 + headOffsetY, 0.04, armorMat);
      addBox(headParent, 0.10, 0.07, 0.05, 0, 0.89 + headOffsetY, -0.22, steelMatSafe(vestMat, armorMat));
      addBox(headParent, 0.02, 0.02, 0.18, -0.21, 0.72 + headOffsetY, -0.08, armorMat, 0.22);
    }

    // Crisp Voxel Articulated Arms reaching forward to Held Weapon Rig
    const sleeveMat = isRed ? skinMat : vestMat;
    let rightArmGroup = null;
    let leftArmGroup = null;
    if (opts.articulated) {
      rightArmGroup = new THREE.Group();
      rightArmGroup.position.set(0.29, 0.46, 0);
      addBox(rightArmGroup, 0.13, 0.28, 0.13, 0, -0.13, 0, sleeveMat);
      addBox(rightArmGroup, 0.11, 0.26, 0.11, -0.02, -0.34, -0.05, skinMat, 0.34);
      upperBody.add(rightArmGroup);

      leftArmGroup = new THREE.Group();
      leftArmGroup.position.set(-0.28, 0.46, 0);
      addBox(leftArmGroup, 0.13, 0.28, 0.13, 0, -0.13, 0, sleeveMat);
      addBox(leftArmGroup, 0.11, 0.27, 0.11, 0.03, -0.34, -0.05, skinMat, 0.34);
      upperBody.add(leftArmGroup);
    } else {
      addBox(upperBody, 0.13, 0.28, 0.13, 0.29, 0.39, -0.10, sleeveMat, 0.65);
      addBox(upperBody, 0.11, 0.26, 0.11, 0.24, 0.28, -0.28, skinMat, 1.25);
      addBox(upperBody, 0.13, 0.28, 0.13, -0.28, 0.39, -0.12, sleeveMat, 0.65);
      addBox(upperBody, 0.11, 0.27, 0.11, -0.12, 0.28, -0.32, skinMat, 1.35, -0.35);
    }

    const gunAnchor = new THREE.Group();
    gunAnchor.position.set(0.14, 0.26, -0.36);
    upperBody.add(gunAnchor);

    if (!opts.articulated) {
      mergeGroupChildrenByMaterial(upperBody);
      mergeGroupChildrenByMaterial(group);
    }

    let nameTag = null;
    if (!opts.skipTag) {
      nameTag = createNameTagSprite(player.username, player.team);
      group.add(nameTag);
    }

    let shadowMesh = null;
    if (!opts.skipShadow) {
      shadowMesh = createBlobShadowMesh(0.94);
      if (!opts.skipAdd && scene) scene.add(shadowMesh);
    }

    group.userData = {
      team: player.team,
      username: player.username,
      leftLeg,
      rightLeg,
      upperBody,
      headGroup: opts.articulated ? headParent : null,
      rightArmGroup,
      leftArmGroup,
      gunAnchor,
      nameTag,
      shadowMesh,
      weaponRigCache: new Map(),
      heldWeaponId: "",
      heldSkinId: "",
      heldRig: null,
      lastX: player.x,
      lastZ: player.z,
      stridePhase: 0,
      shadowLastX: NaN,
      shadowLastY: NaN,
      shadowLastZ: NaN,
      cachedGroundY: 0
    };
    syncRemoteWeaponVisual(group, player.weaponId || "ak47", player.skinId || "default");
    if (!opts.skipAdd && scene) scene.add(group);
    return group;
  }

  function steelMatSafe(a, b) { return b || a; }

  function syncRemoteWeaponVisual(mesh, weaponId, skinId, wearId = "FN") {
    const ud = mesh?.userData;
    if (!ud || !ud.gunAnchor) return;
    const wId = SHARED?.WEAPONS?.[weaponId] ? weaponId : "ak47";
    const sId = skinId || "default";
    const wWear = wearId || "FN";
    const fullKey = `${sId}:${wWear}`;
    if (ud.heldWeaponId === wId && ud.heldSkinId === fullKey) return;

    if (ud.heldWeaponId !== wId) {
      if (ud.weaponRigCache) {
        ud.weaponRigCache.forEach((cachedRig, cachedId) => {
          if (cachedRig?.root) cachedRig.root.visible = cachedId === wId;
        });
      } else if (ud.heldRig?.root) {
        ud.heldRig.root.visible = false;
      }
      let rig = ud.weaponRigCache?.get(wId);
      if (!rig) {
        rig = instantiateRemoteWeaponRig(wId);
        rig.root.scale.setScalar(1.05);
        ud.gunAnchor.add(rig.root);
        if (ud.weaponRigCache) ud.weaponRigCache.set(wId, rig);
      }
      rig.root.visible = true;
      ud.heldRig = rig;
      ud.heldWeaponId = wId;
    }
    if (ud.heldRig) {
      applySkinToRig(ud.heldRig, sId, wWear);
    }
    ud.heldSkinId = fullKey;
  }

  // ========================================================================
  // Voxel Pixel Particles, Tracers, Casings, Grenades, Blasts & Voxel Smoke
  // ========================================================================
  function recycleParticle(pt) {
    pt.mesh.visible = false;
    particlePool.push(pt);
  }

  function spawnVoxelParticles(x, y, z, count, opts = {}) {
    if (!scene || !THREE) return;
    const prof = getQualityProfile();
    const scaledCount = Math.max(2, Math.round(count * prof.particleMult));
    const maxParticles = prof.maxParticles || 96;
    const now = performance.now();
    const colors = opts.colors || [0xd4b78c, 0xa68961, 0xfbbf24];
    const sizeMin = opts.sizeMin || 0.04;
    const sizeMax = opts.sizeMax || 0.09;
    const speed = opts.speed || 2.8;
    const gravity = opts.gravity !== undefined ? opts.gravity : 11.0;
    const ttl = opts.ttl || 460;
    const baseDir = opts.dir || null;

    for (let i = 0; i < scaledCount; i++) {
      if (activeParticles.length >= maxParticles) {
        recycleParticle(activeParticles.shift());
      }
      const s = sizeMin + Math.random() * (sizeMax - sizeMin);
      const col = colors[i % colors.length];
      const mat = getParticleMat(col);
      let pt = particlePool.pop();
      if (!pt) {
        const mesh = new THREE.Mesh(unitParticleGeo, mat);
        scene.add(mesh);
        pt = { mesh, vel: new THREE.Vector3(), gravity, baseSize: s, startedAt: now, expiresAt: 0 };
      } else {
        pt.mesh.material = mat;
        pt.mesh.visible = true;
      }
      pt.baseSize = s;
      pt.gravity = gravity;
      pt.startedAt = now;
      pt.expiresAt = now + ttl * (0.75 + Math.random() * 0.4);
      pt.mesh.scale.setScalar(s);
      pt.mesh.position.set(x, y, z);
      pt.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      pt.vel.set(
        (baseDir ? baseDir.x * 0.5 : 0) + (Math.random() - 0.5) * speed * 1.4,
        (baseDir ? Math.max(0.2, baseDir.y) * 0.5 : 0.3) + Math.random() * speed,
        (baseDir ? baseDir.z * 0.5 : 0) + (Math.random() - 0.5) * speed * 1.4
      );
      activeParticles.push(pt);
    }
  }

  function recycleCasing(cs) {
    cs.mesh.visible = false;
    casingPool.push(cs);
  }

  const _casingStart = new THREE.Vector3();
  const _casingRight = new THREE.Vector3();
  const _casingUp = new THREE.Vector3();
  const _casingFwd = new THREE.Vector3();

  function inspectLocalToWorld(vec) {
    if (!vec || !inspectGroup || !camera) return vec;
    if (weaponAnchor) weaponAnchor.updateMatrixWorld(true);
    else inspectGroup.updateMatrixWorld(true);
    inspectGroup.localToWorld(vec);
    camera.updateMatrixWorld(true);
    vec.applyMatrix4(camera.matrixWorld);
    return vec;
  }

  const _tracerTmpDir = THREE ? new THREE.Vector3() : null;
  const _tracerSrvDir = THREE ? new THREE.Vector3() : null;
  const _tracerCamFwd = THREE ? new THREE.Vector3() : null;

  function resolveTracerStart(tr, outStart, endVec) {
    outStart.set(tr.sx, tr.sy, tr.sz);
    if (!tr.ownerId) return;

    if (tr.ownerId === state.selfUserId) {
      const rig = weaponRigs.get(state.activeWeaponId);
      if (
        rig?.root &&
        Array.isArray(rig.muzzlePos) &&
        state.activeWeaponId === tr.weaponId &&
        weaponAnchor &&
        weaponAnchor.visible &&
        camera &&
        _tracerTmpDir &&
        _tracerCamFwd
      ) {
        _muzzleWorldVec.set(rig.muzzlePos[0], rig.muzzlePos[1], rig.muzzlePos[2]);
        weaponAnchor.updateMatrixWorld(true);
        rig.root.localToWorld(_muzzleWorldVec);
        camera.updateMatrixWorld(true);
        _muzzleWorldVec.applyMatrix4(camera.matrixWorld);
        _tracerCamFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
        _tracerTmpDir.subVectors(endVec, _muzzleWorldVec);
        if (_tracerTmpDir.dot(_tracerCamFwd) > 0.08) {
          outStart.copy(_muzzleWorldVec);
        }
      }
      return;
    }

    const remoteMesh = remotePlayerMeshes.get(tr.ownerId);
    const heldRig = remoteMesh?.userData?.heldRig;
    if (
      remoteMesh &&
      remoteMesh.visible &&
      heldRig?.root &&
      Array.isArray(heldRig.muzzlePos) &&
      remoteMesh.userData.heldWeaponId === tr.weaponId &&
      _tracerTmpDir &&
      _tracerSrvDir
    ) {
      remoteMesh.updateMatrixWorld(true);
      _muzzleWorldVec.set(heldRig.muzzlePos[0], heldRig.muzzlePos[1], heldRig.muzzlePos[2]);
      heldRig.root.localToWorld(_muzzleWorldVec);
      _tracerTmpDir.subVectors(endVec, _muzzleWorldVec);
      _tracerSrvDir.subVectors(endVec, outStart);
      if (_tracerTmpDir.lengthSq() >= 0.015 && _tracerTmpDir.dot(_tracerSrvDir) > 0) {
        outStart.copy(_muzzleWorldVec);
      }
    }
  }

  function spawnShellCasing(wDef, rig) {
    if (!scene || !THREE || !wDef || !rig || wDef.type === "melee" || wDef.type === "grenade") return;
    if (!camera || !inspectGroup) return;
    const maxCasings = getQualityProfile().maxCasings || 16;
    if (activeCasings.length >= maxCasings) {
      recycleCasing(activeCasings.shift());
    }
    const isShell = wDef.type === "shotgun";
    const ep = rig.ejectPos || [0.028, 0.095, -0.04];
    _casingStart.set(ep[0], ep[1], ep[2]);
    inspectLocalToWorld(_casingStart);

    const geo = isShell ? shotgunShellGeo : bulletCasingGeo;
    const mat = isShell ? redShellMat : brassCasingMat;
    let cs = casingPool.pop();
    if (!cs) {
      const mesh = new THREE.Mesh(geo, mat);
      scene.add(mesh);
      cs = { mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), expiresAt: 0 };
    } else {
      cs.mesh.geometry = geo;
      cs.mesh.material = mat;
      cs.mesh.visible = true;
    }
    cs.mesh.position.copy(_casingStart);
    cs.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);

    _casingRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    _casingUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _casingFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    cs.vel.set(0, 0, 0)
      .addScaledVector(_casingRight, 1.55 + Math.random() * 0.7)
      .addScaledVector(_casingUp, 1.15 + Math.random() * 0.55)
      .addScaledVector(_casingFwd, (Math.random() - 0.35) * 0.5);
    cs.spin.set(14 + Math.random() * 10, 11 + Math.random() * 9, 16 + Math.random() * 10);
    cs.expiresAt = performance.now() + 750;
    activeCasings.push(cs);
  }

  function recycleTracer(trObj) {
    trObj.mesh.visible = false;
    tracerPool.push(trObj);
  }

  const _tracerStart = new THREE.Vector3();
  const _tracerEnd = new THREE.Vector3();
  const _tracerDir = new THREE.Vector3();

  function spawnTracerMesh(tr) {
    if (!scene || !THREE) return;
    _tracerEnd.set(tr.ex, tr.ey, tr.ez);
    resolveTracerStart(tr, _tracerStart, _tracerEnd);
    const len = Math.max(0.08, _tracerStart.distanceTo(_tracerEnd));
    const color = tr.headshot ? 0xfbbf24 : (tr.team === "red" ? 0xfca5a5 : 0x93c5fd);

    if (activeTracers.length >= 24) {
      recycleTracer(activeTracers.shift());
    }
    let obj = tracerPool.pop();
    if (!obj) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
      const mesh = new THREE.Mesh(unitTracerGeo, mat);
      scene.add(mesh);
      obj = { id: tr.id, mesh, expiresAt: 0, totalMs: 75 };
    } else {
      obj.mesh.material.color.setHex(color);
      obj.mesh.material.opacity = 0.92;
      obj.mesh.visible = true;
    }
    obj.id = tr.id;
    obj.expiresAt = performance.now() + 75;
    obj.totalMs = 75;
    obj.mesh.scale.set(1, 1, len);
    obj.mesh.position.copy(_tracerStart).lerp(_tracerEnd, 0.5);
    obj.mesh.lookAt(_tracerEnd);
    activeTracers.push(obj);
    recordRadarGunfire(tr);

    // Voxel Impact Pixel Cube Burst at Hit Endpoint
    _tracerDir.copy(_tracerStart).sub(_tracerEnd).normalize();
    if (tr.hitPlayer) {
      spawnVoxelParticles(tr.ex, tr.ey, tr.ez, tr.headshot ? 10 : 7, {
        colors: tr.headshot ? [0xfde047, 0xf97316, 0xef4444] : [0xef4444, 0xb91c1c, 0xfca5a5],
        sizeMin: 0.045,
        sizeMax: 0.095,
        speed: 3.4,
        ttl: 380,
        dir: _tracerDir
      });
    } else {
      spawnVoxelParticles(tr.ex, tr.ey, tr.ez, 5, {
        colors: [0xe0c79c, 0xc5a578, 0xfbbf24],
        sizeMin: 0.04,
        sizeMax: 0.08,
        speed: 2.4,
        ttl: 360,
        dir: _tracerDir
      });
    }
  }

  function claimExplosionLight(x, y, z, colorHex, peakIntensity, distance) {
    const activeCount = Math.min(explosionLightPool.length, getQualityProfile().explosionLights);
    if (activeCount <= 0) return null;
    const light = explosionLightPool[explosionLightCursor % activeCount];
    explosionLightCursor = (explosionLightCursor + 1) % activeCount;
    light.color.setHex(colorHex);
    light.position.set(x, y, z);
    light.distance = distance;
    light.intensity = peakIntensity;
    return light;
  }

  function obtainShockBoxMesh(colorHex, initialOpacity) {
    let mesh = shockBoxPool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(
        unitShockGeo,
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: initialOpacity })
      );
      scene.add(mesh);
    } else {
      mesh.material.color.setHex(colorHex);
      mesh.material.opacity = initialOpacity;
      mesh.visible = true;
    }
    return mesh;
  }

  function spawnExplosionFx(x, y, z, kind) {
    if (!scene || !THREE) return;
    const now = performance.now();
    if (kind === "he" || kind === "hegrenade") {
      const shockBox = obtainShockBoxMesh(0xf97316, 0.86);
      shockBox.scale.setScalar(0.85);
      shockBox.position.set(x, y + 0.4, z);
      shockBox.rotation.set(0.3, 0.6, 0.2);
      const flashLight = claimExplosionLight(x, y + 0.6, z, 0xffedd5, 3.8, 16);
      explosionEffects.push({ mesh: shockBox, light: flashLight, peakIntensity: 3.8, baseScale: 0.85, startedAt: now, duration: 360, maxScale: 7.5 });

      spawnVoxelParticles(x, y + 0.35, z, 28, {
        colors: [0xfef08a, 0xf97316, 0xdc2626, 0x475569, 0x1e293b],
        sizeMin: 0.14,
        sizeMax: 0.36,
        speed: 7.5,
        gravity: 12.0,
        ttl: 680
      });
    } else if (kind === "flash" || kind === "flashbang") {
      const shockBox = obtainShockBoxMesh(0xffffff, 0.92);
      shockBox.scale.setScalar(0.75);
      shockBox.position.set(x, y + 0.35, z);
      shockBox.rotation.set(0.4, 0.8, 0.4);
      const flashLight = claimExplosionLight(x, y + 0.5, z, 0xffffff, 5.0, 22);
      explosionEffects.push({ mesh: shockBox, light: flashLight, peakIntensity: 5.0, baseScale: 0.75, startedAt: now, duration: 220, maxScale: 5.5 });

      spawnVoxelParticles(x, y + 0.35, z, 18, {
        colors: [0xffffff, 0xbae6fd, 0x38bdf8],
        sizeMin: 0.09,
        sizeMax: 0.22,
        speed: 6.2,
        gravity: 4.0,
        ttl: 420
      });
    } else if (kind === "smoke" || kind === "smokegrenade") {
      const shockBox = obtainShockBoxMesh(0xdce2e8, 0.88);
      shockBox.scale.setScalar(0.95);
      shockBox.position.set(x, y + 0.45, z);
      shockBox.rotation.set(0.25, 0.55, 0.15);
      explosionEffects.push({ mesh: shockBox, light: null, peakIntensity: 0, baseScale: 0.95, startedAt: now, duration: 420, maxScale: 4.8 });

      spawnVoxelParticles(x, y + 0.35, z, 26, {
        colors: [0xf1f5f9, 0xe2e8f0, 0xcbd5e1, 0x94a3b8],
        sizeMin: 0.22,
        sizeMax: 0.54,
        speed: 5.8,
        gravity: -1.4,
        ttl: 950
      });
    } else if (kind === "molotov") {
      const shockBox = obtainShockBoxMesh(0xf97316, 0.84);
      shockBox.scale.setScalar(0.8);
      shockBox.position.set(x, y + 0.28, z);
      const flashLight = claimExplosionLight(x, y + 0.65, z, 0xfb923c, 3.2, 14);
      explosionEffects.push({ mesh: shockBox, light: flashLight, peakIntensity: 3.2, baseScale: 0.8, startedAt: now, duration: 360, maxScale: 4.5 });

      spawnVoxelParticles(x, y + 0.28, z, 24, {
        colors: [0xfef08a, 0xf97316, 0xdc2626, 0x92400e],
        sizeMin: 0.12,
        sizeMax: 0.28,
        speed: 6.4,
        gravity: 8.5,
        ttl: 650
      });
    } else if (kind === "molotov_extinguished") {
      spawnVoxelParticles(x, y + 0.35, z, 18, {
        colors: [0xf8fafc, 0xcbd5e1, 0x94a3b8],
        sizeMin: 0.18,
        sizeMax: 0.42,
        speed: 3.8,
        gravity: -2.6,
        ttl: 780
      });
    }
  }

  let sharedFireScorchGeo = null;
  let sharedFireOuterGeo = null;
  let sharedFireInnerGeo = null;

  function createFirePatchMesh(f) {
    if (!sharedFireScorchGeo) {
      sharedFireScorchGeo = new THREE.CircleGeometry(1, 20);
      sharedFireScorchGeo.rotateX(-Math.PI / 2);

      const outerEntries = [];
      const innerEntries = [];
      const dummyMat = new THREE.MeshBasicMaterial();
      const unitFlame = new THREE.BoxGeometry(1, 1, 1);
      const outerOffsets = [
        [0, 0.22, 0, 0.42, 0.44, 0.42],
        [-0.45, 0.16, 0.26, 0.32, 0.34, 0.32], [0.46, 0.17, -0.24, 0.32, 0.36, 0.32],
        [-0.24, 0.15, -0.46, 0.30, 0.30, 0.30], [0.28, 0.16, 0.45, 0.30, 0.32, 0.30],
        [-0.72, 0.12, -0.10, 0.26, 0.24, 0.26], [0.72, 0.12, 0.14, 0.26, 0.24, 0.26],
        [0.04, 0.12, -0.74, 0.26, 0.24, 0.26], [-0.08, 0.12, 0.74, 0.26, 0.24, 0.26],
        [-0.58, 0.11, -0.56, 0.24, 0.22, 0.24], [0.58, 0.11, 0.56, 0.24, 0.22, 0.24],
        [-0.56, 0.11, 0.58, 0.24, 0.22, 0.24], [0.56, 0.11, -0.58, 0.24, 0.22, 0.24]
      ];
      const innerOffsets = [
        [0, 0.14, 0, 0.30, 0.32, 0.30],
        [-0.36, 0.11, 0.18, 0.24, 0.24, 0.24], [0.36, 0.11, -0.18, 0.24, 0.24, 0.24],
        [-0.16, 0.10, -0.36, 0.22, 0.22, 0.22], [0.20, 0.10, 0.36, 0.22, 0.22, 0.22],
        [-0.60, 0.08, -0.02, 0.18, 0.18, 0.18], [0.60, 0.08, 0.08, 0.18, 0.18, 0.18]
      ];
      outerOffsets.forEach(([ox, oy, oz, sx, sy, sz], i) => {
        const m = new THREE.Mesh(unitFlame, dummyMat);
        m.scale.set(sx, sy, sz);
        m.position.set(ox, oy, oz);
        m.rotation.y = i * 0.5;
        m.updateMatrix();
        outerEntries.push({ mesh: m, matrix: m.matrix });
      });
      innerOffsets.forEach(([ox, oy, oz, sx, sy, sz], i) => {
        const m = new THREE.Mesh(unitFlame, dummyMat);
        m.scale.set(sx, sy, sz);
        m.position.set(ox, oy, oz);
        m.rotation.y = i * 0.7;
        m.updateMatrix();
        innerEntries.push({ mesh: m, matrix: m.matrix });
      });
      sharedFireOuterGeo = mergeMeshEntriesToGeometry(outerEntries) || unitFlame;
      sharedFireInnerGeo = mergeMeshEntriesToGeometry(innerEntries) || unitFlame;
      dummyMat.dispose();
    }

    const group = new THREE.Group();
    const scorchMat = new THREE.MeshBasicMaterial({
      color: 0x7c2d12,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const scorchMesh = new THREE.Mesh(sharedFireScorchGeo, scorchMat);
    scorchMesh.position.y = 0.035;
    const outerMesh = new THREE.Mesh(sharedFireOuterGeo, outerMat);
    const innerMesh = new THREE.Mesh(sharedFireInnerGeo, innerMat);
    group.add(scorchMesh, outerMesh, innerMesh);
    group.position.set(f.x, f.y, f.z);
    group.userData = {
      scorchMat,
      outerMat,
      innerMat,
      outerMesh,
      innerMesh,
      radius: Math.max(1.5, Number(f.radius) || 3.6),
      createdAt: performance.now() - Math.max(0, Number(f.ageMs) || 0)
    };
    scene.add(group);
    return group;
  }

  function buildSmokeLayerGeometry(offsets) {
    const entries = [];
    const dummyMat = new THREE.MeshBasicMaterial();
    for (let idx = 0; idx < offsets.length; idx++) {
      const [ox, oy, oz, size] = offsets[idx];
      const m = new THREE.Mesh(unitSmokeGeo, dummyMat);
      m.scale.setScalar(size);
      m.position.set(ox, oy, oz);
      m.rotation.y = idx * 0.42;
      m.updateMatrix();
      entries.push({ mesh: m, matrix: m.matrix });
    }
    const built = mergeMeshEntriesToGeometry(entries) || unitSmokeGeo;
    dummyMat.dispose();
    return built;
  }

  function getSharedSmokeGeometry(lite = false, layer = "core") {
    if (layer === "outer") {
      if (lite && sharedLiteSmokeOuterGeo) return sharedLiteSmokeOuterGeo;
      if (!lite && sharedMergedSmokeOuterGeo) return sharedMergedSmokeOuterGeo;
      // Normalized unit-radius (=1.0) billowing outer plumes, floor skirt, and upper crown
      const outerOffsets = lite
        ? [
          [0, 0.28, 0, 0.88], [-0.56, 0.20, 0.32, 0.68], [0.58, 0.22, -0.28, 0.68],
          [-0.28, 0.24, -0.56, 0.66], [0.34, 0.24, 0.54, 0.66], [0.02, 0.54, 0.02, 0.66],
          [-0.42, 0.42, -0.22, 0.54], [0.44, 0.40, 0.24, 0.54]
        ]
        : [
          [0, 0.24, 0, 0.92], [0.0, 0.56, 0.0, 0.68],
          [-0.58, 0.18, 0.24, 0.68], [0.58, 0.18, -0.24, 0.68],
          [-0.24, 0.18, -0.58, 0.68], [0.24, 0.18, 0.58, 0.68],
          [-0.46, 0.22, -0.46, 0.62], [0.46, 0.22, 0.46, 0.62],
          [-0.46, 0.22, 0.46, 0.60], [0.46, 0.22, -0.46, 0.60],
          [-0.38, 0.46, 0.16, 0.54], [0.38, 0.44, -0.18, 0.54],
          [-0.16, 0.46, -0.38, 0.52], [0.18, 0.44, 0.38, 0.52],
          [-0.68, 0.14, 0.0, 0.50], [0.68, 0.14, 0.0, 0.50],
          [0.0, 0.14, -0.68, 0.50], [0.0, 0.14, 0.68, 0.50]
        ];
      const built = buildSmokeLayerGeometry(outerOffsets);
      if (lite) sharedLiteSmokeOuterGeo = built;
      else sharedMergedSmokeOuterGeo = built;
      return built;
    }

    if (lite && sharedLiteSmokeGeo) return sharedLiteSmokeGeo;
    if (!lite && sharedMergedSmokeGeo) return sharedMergedSmokeGeo;
    // Normalized dense opaque inner core to prevent player silhouettes bleeding through smoke
    const coreOffsets = lite
      ? [
        [0, 0.24, 0, 0.78], [-0.36, 0.18, 0.22, 0.58], [0.36, 0.18, -0.22, 0.58],
        [-0.18, 0.20, -0.36, 0.56], [0.22, 0.20, 0.36, 0.56], [0, 0.44, 0, 0.52]
      ]
      : [
        [0, 0.24, 0, 0.84], [0, 0.46, 0, 0.58],
        [-0.42, 0.18, 0.16, 0.60], [0.42, 0.18, -0.16, 0.60],
        [-0.16, 0.18, -0.42, 0.60], [0.16, 0.18, 0.42, 0.60],
        [-0.32, 0.34, -0.28, 0.50], [0.32, 0.34, 0.28, 0.50],
        [-0.28, 0.34, 0.32, 0.48], [0.28, 0.34, -0.32, 0.48]
      ];
    const built = buildSmokeLayerGeometry(coreOffsets);
    if (lite) sharedLiteSmokeGeo = built;
    else sharedMergedSmokeGeo = built;
    return built;
  }

  function createSmokeCloudMesh(s) {
    const lite = !!getQualityProfile().liteSmoke;
    const group = new THREE.Group();
    const coreMat = new THREE.MeshLambertMaterial({
      color: 0xd0d7df,
      transparent: true,
      opacity: 0.99,
      depthWrite: true,
      side: THREE.DoubleSide
    });
    const outerMat = new THREE.MeshLambertMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const coreMesh = new THREE.Mesh(getSharedSmokeGeometry(lite, "core"), coreMat);
    const outerMesh = new THREE.Mesh(getSharedSmokeGeometry(lite, "outer"), outerMat);
    outerMesh.rotation.y = 0.55;
    group.add(coreMesh);
    group.add(outerMesh);
    const radius = Math.max(2.0, Number(s.radius) || 6.4);
    const ageMs = Math.max(0, Number(s.ageMs) || 0);
    group.position.set(s.x, s.y + 0.05, s.z);
    group.userData = {
      coreMat,
      outerMat,
      outerMesh,
      radius,
      createdAt: performance.now() - ageMs
    };
    scene.add(group);
    return group;
  }

  // ========================================================================
  // Local Physics Prediction & Timed Snapshot Interpolation
  // ========================================================================
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function lerpAngle(a, b, t) {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  function recordFps3dServerClock(payload, receivedAt) {
    const serverNowMs = Number(payload?.serverNowMs);
    if (!Number.isFinite(serverNowMs)) return;
    state.serverClockOffsetSamples.push(serverNowMs - receivedAt);
    if (state.serverClockOffsetSamples.length > FPS3D_CLOCK_SAMPLE_LIMIT) {
      state.serverClockOffsetSamples.splice(0, state.serverClockOffsetSamples.length - FPS3D_CLOCK_SAMPLE_LIMIT);
    }
    const sorted = state.serverClockOffsetSamples.slice().sort((a, b) => a - b);
    state.serverClockOffsetMs = sorted[Math.floor((sorted.length - 1) / 2)] || 0;
  }

  function getFps3dInterpolationWindow(nowMs) {
    const history = state.snapshotHistory;
    if (history.length === 0) return null;
    const latest = history[history.length - 1];
    if (latest.status === "ended" || history.length === 1) {
      return { from: latest, to: latest, alpha: 1 };
    }

    const targetServerNowMs = nowMs + state.serverClockOffsetMs - state.interpDelayMs;
    let nextIdx = -1;
    for (let i = 1; i < history.length; i++) {
      if (Number(history[i].serverNowMs) >= targetServerNowMs) {
        nextIdx = i;
        break;
      }
    }

    if (nextIdx < 0) {
      // Smoothly clamp to latest snapshot when render clock slightly outruns buffer
      const prev = history[history.length - 2];
      return { from: prev, to: latest, alpha: 1 };
    }

    const to = history[nextIdx];
    const from = history[nextIdx - 1];
    const fromMs = Number(from.serverNowMs) || 0;
    const toMs = Number(to.serverNowMs) || fromMs;
    const span = Math.max(1, toMs - fromMs);
    return {
      from,
      to,
      alpha: clamp((targetServerNowMs - fromMs) / span, 0, 1)
    };
  }

  function reconcileLocalPrediction(me, forceSnap) {
    if (!me || !me.alive) return;
    const isFrozenDemo = Boolean(
      state.activeMode === "demolition" &&
      state.snapshot?.demolition?.phase === "freeze"
    );
    const frozenDrift = isFrozenDemo && (
      Math.hypot(state.localPos.x - me.x, state.localPos.z - me.z) > 0.08 ||
      Math.abs(state.localPos.y - me.y) > 0.2
    );
    if (forceSnap || frozenDrift) {
      state.localPos.x = me.x;
      state.localPos.y = me.y;
      state.localPos.z = me.z;
      state.localVelY = 0;
      state.localGrounded = true;
      if (forceSnap) {
        state.yaw = me.yaw;
        state.pitch = me.pitch;
      }
      state.predHistory.length = 0;
      return;
    }

    const ackSeq = Number(me.inputSeq || 0);
    if (ackSeq <= 0 || state.predHistory.length === 0) return;

    let matchIdx = -1;
    for (let i = 0; i < state.predHistory.length; i++) {
      if (state.predHistory[i].seq === ackSeq) {
        matchIdx = i;
        break;
      }
    }
    if (matchIdx < 0) {
      // Prune entries older than ackSeq
      while (state.predHistory.length > 0 && state.predHistory[0].seq < ackSeq) {
        state.predHistory.shift();
      }
      return;
    }

    const pred = state.predHistory[matchIdx];
    state.predHistory.splice(0, matchIdx + 1);

    const errX = me.x - pred.x;
    const errY = me.y - pred.y;
    const errZ = me.z - pred.z;
    const err = Math.hypot(errX, errY, errZ);

    if (err > 2.0) {
      state.localPos.x = me.x;
      state.localPos.y = me.y;
      state.localPos.z = me.z;
      state.localVelY = 0;
      state.predHistory.length = 0;
    } else if (err > 0.06) {
      const blend = 0.45;
      const dx = errX * blend;
      const dy = errY * blend;
      const dz = errZ * blend;
      state.localPos.x += dx;
      state.localPos.y += dy;
      state.localPos.z += dz;
      for (let i = 0; i < state.predHistory.length; i++) {
        state.predHistory[i].x += dx;
        state.predHistory[i].y += dy;
        state.predHistory[i].z += dz;
      }
    }
  }

  function stepLocalPrediction(dt) {
    const me = getSelfPlayer();
    if (!me || !me.alive || !SHARED) return;

    if (me.operatingTurretId && state.activeMode === "pve_boss") {
      const tDef = (SHARED.MAPS.reactor_core?.turrets || []).find((t) => t.id === me.operatingTurretId);
      if (tDef) {
        state.localPos.x = tDef.x;
        state.localPos.y = tDef.y;
        state.localPos.z = tDef.z;
        state.localVelY = 0;
        let relYaw = state.yaw - tDef.baseYaw;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        state.yaw = tDef.baseYaw + clamp(relYaw, -tDef.maxYawOffset, tDef.maxYawOffset);
        state.pitch = clamp(state.pitch, tDef.minPitch, tDef.maxPitch);
      }
      return;
    }

    const downed = !!me.downed;
    const crouch = downed || !!state.input.crouch;
    const h = crouch ? SHARED.PLAYER_CROUCH_HEIGHT : SHARED.PLAYER_HEIGHT;
    const r = SHARED.PLAYER_RADIUS;
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];

    const isFrozenDemo = Boolean(
      state.activeMode === "demolition" &&
      state.snapshot?.demolition?.phase === "freeze"
    );
    const moveF = isFrozenDemo ? 0 : (state.input.forward ? 1 : 0) - (state.input.back ? 1 : 0);
    const moveR = isFrozenDemo ? 0 : (state.input.right ? 1 : 0) - (state.input.left ? 1 : 0);
    let speed = downed ? 1.2 : (crouch ? 3.6 : 6.4);
    if (!downed && wDef?.speedMult) speed *= wDef.speedMult;
    if (!downed && state.adsLevel > 0) speed *= 0.72;
    const isStimSlowed = Boolean(
      !downed && state.activeMode === "pve_boss" &&
      ((me.stimChannelPct || 0) > 0 || performance.now() < (state.localStimUntil || 0))
    );
    if (isStimSlowed) speed *= 0.75;

    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    let wx = -sinY * moveF + cosY * moveR;
    let wz = -cosY * moveF - sinY * moveR;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-5) { wx /= wl; wz /= wl; }

    if (!isFrozenDemo && !downed && state.input.jump && !state.prevLocalJump && state.localGrounded) {
      state.localVelY = 7.4;
      state.localGrounded = false;
    }
    state.prevLocalJump = isFrozenDemo ? false : !!state.input.jump;

    state.localVelY -= 21.0 * dt;
    const rawNx = state.localPos.x + wx * speed * dt;
    const rawNz = state.localPos.z + wz * speed * dt;
    const ny = state.localPos.y + state.localVelY * dt;

    const resolved = SHARED.resolveHorizontalCollisions(rawNx, state.localPos.y, rawNz, r, h, state.activeMapId);
    const nx = resolved.x;
    const nz = resolved.z;
    const groundY = SHARED.getSupportingGroundY(nx, state.localPos.y, nz, r, state.activeMapId);

    if (ny <= groundY) {
      state.localPos.y = groundY;
      state.localVelY = 0;
      state.localGrounded = true;
    } else {
      state.localPos.y = ny;
      state.localGrounded = Math.abs(ny - groundY) < 0.03 && state.localVelY <= 0;
    }
    state.localPos.x = nx;
    state.localPos.z = nz;

    if (wl > 0.1 && state.localGrounded) {
      state.walkPhase += dt * (crouch ? 6 : 10);
    }
  }

  // ========================================================================
  // Animations: Calibrated Hands, Reload, Equip, Recoil, Shotgun Pump & CS Inspect
  // ========================================================================
  const KNIFE_EASE = {
    linear: (t) => t,
    quadIn: (t) => t * t,
    quadOut: (t) => 1 - (1 - t) * (1 - t),
    quadInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    cubicIn: (t) => t * t * t,
    cubicOut: (t) => 1 - Math.pow(1 - t, 3),
    cubicInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    expoOut: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    smooth: (t) => t * t * (3 - 2 * t),
    backOut: (t) => {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
  };

  const KNIFE_STATE_PRIORITY = {
    HIDDEN: -1,
    IDLE: 0,
    INSPECT: 0,
    DRAW: 1,
    LIGHT_ATTACK: 3,
    HEAVY_ATTACK: 4,
    HEAVY_BACKSTAB: 4
  };

  const ZERO_POSE = {
    anchor: [0, 0, 0, 0, 0, 0],
    inspect: [0, 0, 0],
    spin: [0, 0, 0],
    root: [0, 0, 0, 0, 0, 0],
    hinges: [180, -180],
    hand: [0, 0, 0, 0, 0, 0],
    flatten: 0
  };

  const KNIFE_ANIM_TRACKS = {
    m9: {
      draw: {
        state: "DRAW",
        duration: 0.78,
        trailWindows: [[0.14, 0.62]],
        events: [
          { at: 0.02, event: "m9_draw_out", pitchJitter: 0.04, opts: { tag: "knife_draw" } },
          { at: 0.22, event: "m9_roll_whoosh", pitchJitter: 0.06, opts: { tag: "knife_draw" } },
          { at: 0.68, event: "m9_grip_snap", pitchJitter: 0.05, opts: { tag: "knife_draw" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=87.6->89.0s): cross-body heavy sweep from far bottom-left rolling cleanly into right-hand idle
        keys: [
          { t: 0.00, anchor: [-0.28, -0.14, 0.04, -0.12, -0.84, -0.42], root: [0, -0.02, 0, -Math.PI * 0.65, 0, 0], ease: "quadOut" },
          { t: 0.30, anchor: [-0.14, 0.02, -0.02, 0.08, -0.22, -0.18], root: [0, 0.01, 0, -Math.PI * 1.45, 0.14, 0.08], ease: "cubicInOut" },
          { t: 0.68, anchor: [-0.01, 0.014, -0.006, 0.04, 0.06, 0.04], root: [0, 0, 0, -Math.PI * 2.04, 0, 0], ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], root: [0, 0, 0, -Math.PI * 2, 0, 0], ease: "smooth" }
        ]
      },
      inspect: {
        state: "INSPECT",
        duration: 3.20,
        trailWindows: [],
        events: [
          { at: 0.04, event: "m9_inspect_lift", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.42, event: "m9_inspect_turn", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.72, event: "m9_inspect_turn", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.88, event: "m9_grip_snap", pitchJitter: 0.03, opts: { tag: "knife_inspect" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=90.4->91.8->93.2->94.6s) with natural human wrist roll (|inspect.y| <= 0.92):
        // Beat 1: upright fist Face A -> Beat 2: forearm pronates back while handle rolls 180° inside palm (spin.z = PI -> Face B) -> return Face A
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], hand: [0, 0, 0, 0, 0, 0], ease: "smooth" },
          { t: 0.22, anchor: [-0.098, 0.062, -0.026, 0.06, 0.20, -0.14], inspect: [0.06, 0.86, -0.26], spin: [0, 0, 0], hand: [0, 0.004, 0, 0.04, 0.06, 0], ease: "cubicOut" },
          { t: 0.38, anchor: [-0.098, 0.064, -0.026, 0.06, 0.18, -0.14], inspect: [0.06, 0.84, -0.26], spin: [0, 0, 0], hand: [0, 0.005, 0, 0.06, 0.06, 0], ease: "smooth" },
          { t: 0.56, anchor: [-0.098, 0.060, -0.028, 0.04, -0.04, -0.12], inspect: [0.04, -0.22, -0.12], spin: [0, 0, Math.PI], hand: [0, 0.002, 0, -0.04, -0.04, 0], ease: "cubicInOut" },
          { t: 0.72, anchor: [-0.096, 0.058, -0.026, 0.04, -0.02, -0.10], inspect: [0.04, -0.18, -0.10], spin: [0, 0, Math.PI], hand: [0, 0.002, 0, -0.04, -0.04, 0], ease: "smooth" },
          { t: 0.86, anchor: [-0.086, 0.052, -0.020, 0.04, 0.16, -0.10], inspect: [0.06, 0.76, -0.22], spin: [0, 0, Math.PI * 2], hand: [0, 0.003, 0, 0.04, 0.04, 0], ease: "cubicInOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, Math.PI * 2], hand: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      light_0: {
        state: "LIGHT_ATTACK",
        duration: 0.38,
        trailWindows: [[0.14, 0.56]],
        events: [{ at: 0.14, event: "m9_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.16, anchor: [0.04, 0.04, 0.03, 0.18, -0.24, -0.18], ease: "quadOut" },
          { t: 0.42, anchor: [-0.24, -0.06, -0.16, -0.48, 0.86, 0.66], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      light_1: {
        state: "LIGHT_ATTACK",
        duration: 0.38,
        trailWindows: [[0.14, 0.56]],
        events: [{ at: 0.14, event: "m9_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.16, anchor: [-0.15, -0.06, 0.02, -0.24, 0.58, 0.44], ease: "quadOut" },
          { t: 0.44, anchor: [0.06, 0.05, -0.15, 0.24, -0.52, -0.62], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      heavy: {
        state: "HEAVY_ATTACK",
        duration: 0.82,
        trailWindows: [[0.22, 0.55]],
        events: [
          { at: 0.02, event: "m9_heavy_windup", pitchJitter: 0.04 },
          { at: 0.22, event: "m9_heavy_thrust", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], root: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.24, anchor: [0.06, 0.05, 0.08, 0.34, -0.28, -0.16], root: [0, 0, 0.02, 0.12, 0, 0], ease: "quadIn" },
          { t: 0.42, anchor: [-0.18, -0.03, -0.28, -0.68, 0.22, 0.24], root: [0, 0, -0.04, 0, 0, 0], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], root: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      backstab: {
        state: "HEAVY_BACKSTAB",
        duration: 0.86,
        trailWindows: [[0.22, 0.56]],
        events: [
          { at: 0.02, event: "m9_heavy_windup", pitchJitter: 0.04 },
          { at: 0.22, event: "m9_heavy_thrust", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], root: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.24, anchor: [0.05, 0.09, 0.06, 0.52, -0.18, 0.35], root: [0, 0.02, 0, -0.45, 0, 0], ease: "quadIn" },
          { t: 0.44, anchor: [-0.15, -0.08, -0.26, -0.92, 0.16, 0.12], root: [0, 0, -0.03, -0.25, 0, 0], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], root: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      }
    },
    knife: {
      draw: {
        state: "DRAW",
        duration: 0.68,
        trailWindows: [[0.12, 0.62]],
        events: [
          { at: 0.03, event: "karambit_draw_ring", pitchJitter: 0.05, opts: { tag: "knife_draw" } },
          { at: 0.18, event: "karambit_whip_whoosh", pitchJitter: 0.06, opts: { tag: "knife_draw" } },
          { at: 0.66, event: "karambit_palm_catch", pitchJitter: 0.04, opts: { tag: "knife_draw" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=63.2->64.0s): whips around finger ring into upright-right tiger-fang reverse grip
        keys: [
          { t: 0.00, anchor: [0.08, -0.15, 0.04, -0.18, -0.14, 0.12], spin: [0, 0, 0], ease: "quadOut" },
          { t: 0.52, anchor: [0.015, -0.015, 0, -0.04, -0.04, 0.16], spin: [-Math.PI * 1.92, 0, 0], ease: "cubicOut" },
          { t: 0.78, anchor: [-0.008, 0.008, 0, 0.02, 0, 0.04], spin: [-Math.PI * 2.10, 0, 0], ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [-Math.PI * 2, 0, 0], ease: "smooth" }
        ]
      },
      inspect: {
        state: "INSPECT",
        duration: 2.95,
        trailWindows: [[0.22, 0.68], [0.72, 0.90]],
        events: [
          { at: 0.04, event: "karambit_spin_start", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.28, event: "karambit_whip_whoosh", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.44, event: "karambit_spin_loop", pitchJitter: 0.02, opts: { tag: "knife_inspect", volume: 0.22 } },
          { at: 0.74, event: "karambit_palm_catch", pitchJitter: 0.04, opts: { tag: "knife_inspect" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=66.8->69.6->71.0->72.4->75.2s) matched to floor-horizontal idle:
        // Beat 1: hand rolls vertical palm-to-camera, crescent hangs DOWN-LEFT below ring (t=66.8s)
        // Beat 2: mid-right ring spin (hold-F loopable) -> Beat 3: palm-to-camera catch (t=75.2s) -> horizontal idle
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], hand: [0, 0, 0, 0, 0, 0], ease: "smooth" },
          { t: 0.20, anchor: [-0.056, 0.056, 0.014, 0, 0, 0], inspect: [0.40, 0.85, -1.48], spin: [-0.45, 0, 0], hand: [0.006, 0.004, -0.004, 0, 0, 0], ease: "cubicOut" },
          { t: 0.40, anchor: [-0.062, 0.060, 0.016, 0, 0, 0], inspect: [0.40, 0.85, -1.48], spin: [-Math.PI * 2, 0, 0], hand: [0.006, 0.004, -0.004, 0, 0, 0], ease: "cubicInOut" },
          { t: 0.68, anchor: [-0.064, 0.062, 0.018, 0, 0, 0], inspect: [0.40, 0.85, -1.48], spin: [-Math.PI * 2 - 0.42, 0, 0], hand: [0.006, 0.004, -0.004, 0, 0, 0], ease: "smooth" },
          { t: 0.84, anchor: [-0.056, 0.056, 0.014, 0, 0, 0], inspect: [0.40, 0.85, -1.48], spin: [-Math.PI * 4, 0, 0], hand: [0.006, 0.004, -0.004, 0, 0, 0], ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [-Math.PI * 4, 0, 0], hand: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      light_0: {
        state: "LIGHT_ATTACK",
        duration: 0.35,
        trailWindows: [[0.12, 0.56]],
        events: [{ at: 0.12, event: "karambit_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "quadOut" },
          { t: 0.16, anchor: [0.03, 0.02, 0.03, 0.14, -0.22, -0.18], spin: [0.18, 0, 0], ease: "quadOut" },
          { t: 0.40, anchor: [-0.24, -0.02, -0.15, -0.38, 1.08, 0.86], spin: [-0.24, 0, 0], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "cubicInOut" }
        ]
      },
      light_1: {
        state: "LIGHT_ATTACK",
        duration: 0.35,
        trailWindows: [[0.12, 0.56]],
        events: [{ at: 0.12, event: "karambit_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "quadOut" },
          { t: 0.16, anchor: [-0.16, -0.04, 0.02, -0.26, 0.64, 0.52], spin: [-0.36, 0, 0], ease: "quadOut" },
          { t: 0.42, anchor: [0.05, 0.03, -0.14, 0.18, -0.62, -0.76], spin: [0, 0, 0], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "cubicInOut" }
        ]
      },
      heavy: {
        state: "HEAVY_ATTACK",
        duration: 0.78,
        trailWindows: [[0.20, 0.58]],
        events: [
          { at: 0.02, event: "karambit_heavy_windup", pitchJitter: 0.04 },
          { at: 0.20, event: "karambit_heavy_slash", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "quadOut" },
          { t: 0.22, anchor: [0.06, 0.04, 0.06, 0.28, -0.30, -0.24], spin: [-0.42, 0, 0], ease: "quadIn" },
          { t: 0.42, anchor: [-0.22, 0.02, -0.22, -0.95, 0.72, 0.82], spin: [0.22, 0, 0], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "cubicInOut" }
        ]
      },
      backstab: {
        state: "HEAVY_BACKSTAB",
        duration: 0.84,
        trailWindows: [[0.20, 0.58]],
        events: [
          { at: 0.02, event: "karambit_heavy_windup", pitchJitter: 0.04 },
          { at: 0.20, event: "karambit_heavy_slash", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "quadOut" },
          { t: 0.22, anchor: [0.05, 0.08, 0.06, 0.46, -0.18, 0.22], spin: [-0.55, 0, 0], ease: "quadIn" },
          { t: 0.44, anchor: [-0.14, -0.06, -0.25, -1.18, 0.35, 0.92], spin: [0.18, 0, 0], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], ease: "cubicInOut" }
        ]
      }
    },
    butterfly: {
      draw: {
        state: "DRAW",
        duration: 0.88,
        trailWindows: [[0.14, 0.76]],
        events: [
          { at: 0.02, event: "bfly_draw_start", pitchJitter: 0.04, opts: { tag: "knife_draw" } },
          { at: 0.24, event: "bfly_open_clack", pitchJitter: 0.05, opts: { tag: "knife_draw" } },
          { at: 0.56, event: "bfly_palm_spin", pitchJitter: 0.04, opts: { tag: "knife_draw" } },
          { at: 0.80, event: "bfly_close_snap", pitchJitter: 0.04, opts: { tag: "knife_draw" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=127.0->130.5s): closed twin handles throw wide open, double scissor roll, snap locked shut!
        keys: [
          { t: 0.00, anchor: [0.06, -0.15, 0.04, 0, -0.14, -0.10], inspect: [0.04, 0.18, 0], spin: [0, 0, -0.18], hinges: [0, 0], ease: "quadOut" },
          { t: 0.24, anchor: [-0.04, -0.02, 0.01, 0.08, 0.22, -0.08], inspect: [0.06, 0.56, -0.08], spin: [0, 0, 0.72], hinges: [130, -90], ease: "cubicOut" },
          { t: 0.52, anchor: [-0.06, 0.025, 0.004, 0.10, 0.16, -0.06], inspect: [0.04, 0.42, -0.06], spin: [0, 0, Math.PI * 1.45], hinges: [164, -128], ease: "cubicInOut" },
          { t: 0.78, anchor: [-0.008, 0.010, 0, 0.02, 0.02, 0], inspect: [0, 0.06, 0], spin: [0, 0, Math.PI * 2.04], hinges: [180, -180], ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, Math.PI * 2], hinges: [180, -180], ease: "smooth" }
        ]
      },
      inspect: {
        state: "INSPECT",
        duration: 3.15,
        trailWindows: [[0.14, 0.80]],
        events: [
          { at: 0.04, event: "bfly_inspect_rub", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.22, event: "bfly_open_clack", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.46, event: "bfly_palm_spin", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.72, event: "bfly_open_clack", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.88, event: "bfly_close_snap", pitchJitter: 0.04, opts: { tag: "knife_inspect" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=131.4->149.0s): Signature Open-Palm V-Split Scissor Dance!
        // Inner palm faces camera with natural wrist/forearm line down-right -> handleB fans dead LEFT across open fingers
        // while blade shoots diagonally UP-RIGHT & handleA points DOWN-LEFT -> parallel tuck flip -> broadside pinwheel -> V-split catch -> idle!
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], root: [0, 0, 0, 0, 0, 0], hinges: [180, -180], hand: [0, 0, 0, 0, 0, 0], ease: "smooth" },
          { t: 0.20, anchor: [-0.072, 0.042, 0.016, 0, 0, 0], inspect: [0.788, -0.381, -1.146], spin: [0, 0, -0.20], root: [-0.014, 0.006, -0.010, 0, 0, 0], hinges: [180, -110], hand: [0.008, 0.004, -0.006, 0, 0, 0], ease: "cubicOut" },
          { t: 0.34, anchor: [-0.074, 0.045, 0.016, 0, 0, 0], inspect: [0.788, -0.381, -1.146], spin: [0, 0, -0.20], root: [-0.014, 0.006, -0.010, 0, 0, 0], hinges: [180, -104], hand: [0.008, 0.004, -0.006, 0, 0, 0], ease: "smooth" },
          { t: 0.46, anchor: [-0.072, 0.040, 0.014, 0, 0, 0], inspect: [0.738, -0.333, -1.035], spin: [0.42, 0, -0.10], root: [-0.016, 0.010, -0.010, 0, 0, 0], hinges: [22, -22], hand: [0.010, 0.004, -0.006, 0, 0, 0], ease: "cubicInOut" },
          { t: 0.62, anchor: [-0.072, 0.044, 0.014, 0, 0, 0], inspect: [0.680, -0.380, -1.060], spin: [Math.PI * 0.52, 0, -0.30], root: [-0.018, 0.012, -0.012, 0, 0, 0], hinges: [118, -108], hand: [0.010, 0.004, -0.006, 0, 0, 0], ease: "cubicInOut" },
          { t: 0.78, anchor: [-0.072, 0.042, 0.016, 0, 0, 0], inspect: [0.788, -0.381, -1.146], spin: [0, 0, -0.20], root: [-0.014, 0.006, -0.010, 0, 0, 0], hinges: [180, -108], hand: [0.008, 0.004, -0.006, 0, 0, 0], ease: "backOut" },
          { t: 0.90, anchor: [-0.032, 0.018, 0.006, 0, 0, 0], inspect: [0.28, -0.14, -0.40], spin: [0, 0, 0], root: [-0.004, 0, 0, 0, 0, 0], hinges: [180, -176], hand: [0.002, 0, 0, 0, 0, 0], ease: "cubicInOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], root: [0, 0, 0, 0, 0, 0], hinges: [180, -180], hand: [0, 0, 0, 0, 0, 0], ease: "smooth" }
        ]
      },
      inspect_rare: {
        state: "INSPECT",
        duration: 3.25,
        trailWindows: [[0.18, 0.72]],
        events: [
          { at: 0.04, event: "bfly_inspect_rub", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.18, event: "bfly_palm_spin", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.45, event: "bfly_palm_spin", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.73, event: "bfly_toss_rattle", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.85, event: "bfly_close_snap", pitchJitter: 0.04, opts: { tag: "knife_inspect" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=159.2->164.3s): Rare Upright Open-Palm Balance Spin!
        // Inner palm faces camera while blade stands tall straight UP & handles drop straight DOWN, spinning 720° cleanly above open fingers!
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], root: [0, 0, 0, 0, 0, 0], hinges: [180, -180], hand: [0, 0, 0, 0, 0, 0], flatten: 0, ease: "smooth" },
          { t: 0.16, anchor: [-0.072, 0.024, 0.014, 0, 0, 0], inspect: [0.944, -0.162, -1.408], spin: [0, 0, 0], root: [-0.024, 0.012, -0.010, 0, 0, 0], hinges: [180, -180], hand: [0.012, 0.004, -0.006, 0, 0, 0], flatten: 0, ease: "cubicInOut" },
          { t: 0.42, anchor: [-0.072, 0.026, 0.014, 0, 0, 0], inspect: [0.944, -0.162, -1.408], spin: [0, 0, Math.PI * 2.22], root: [-0.024, 0.016, -0.010, 0, 0, 0], hinges: [180, -180], hand: [0.012, 0.004, -0.006, 0, 0, 0], flatten: 0, ease: "linear" },
          { t: 0.72, anchor: [-0.072, 0.028, 0.014, 0, 0, 0], inspect: [0.944, -0.162, -1.408], spin: [0, 0, Math.PI * 4], root: [-0.024, 0.020, -0.010, 0, 0, 0], hinges: [180, -180], hand: [0.012, 0.004, -0.006, 0, 0, 0], flatten: 0, ease: "cubicOut" },
          { t: 0.81, anchor: [-0.060, 0.036, 0.012, 0, 0, 0], inspect: [0.76, -0.12, -1.12], spin: [0, 0, Math.PI * 4], root: [-0.022, 0.088, -0.012, -Math.PI, 0, 0], hinges: [180, -180], hand: [0.008, 0.002, -0.004, 0, 0, 0], flatten: 0, ease: "quadOut" },
          { t: 0.90, anchor: [-0.026, 0.012, 0.004, 0, 0, 0], inspect: [0.24, -0.05, -0.34], spin: [0, 0, Math.PI * 4], root: [-0.006, 0.010, -0.002, -Math.PI * 2, 0, 0], hinges: [180, -180], hand: [0, 0, 0, 0, 0, 0], flatten: 0, ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, Math.PI * 4], root: [0, 0, 0, -Math.PI * 2, 0, 0], hinges: [180, -180], hand: [0, 0, 0, 0, 0, 0], flatten: 0, ease: "smooth" }
        ]
      },
      light_0: {
        state: "LIGHT_ATTACK",
        duration: 0.36,
        trailWindows: [[0.12, 0.56]],
        events: [{ at: 0.12, event: "bfly_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], hinges: [180, -180], ease: "quadOut" },
          { t: 0.15, anchor: [0.03, 0.03, 0.03, 0.15, -0.20, -0.15], hinges: [168, -160], ease: "quadOut" },
          { t: 0.40, anchor: [-0.22, -0.05, -0.15, -0.46, 0.74, 0.58], hinges: [176, -172], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], hinges: [180, -180], ease: "cubicInOut" }
        ]
      },
      light_1: {
        state: "LIGHT_ATTACK",
        duration: 0.36,
        trailWindows: [[0.12, 0.56]],
        events: [{ at: 0.12, event: "bfly_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], hinges: [180, -180], ease: "quadOut" },
          { t: 0.15, anchor: [-0.14, -0.04, 0.02, -0.22, 0.52, 0.42], hinges: [160, -148], ease: "quadOut" },
          { t: 0.42, anchor: [0.05, 0.04, -0.14, 0.22, -0.58, -0.62], hinges: [178, -176], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], hinges: [180, -180], ease: "cubicInOut" }
        ]
      },
      heavy: {
        state: "HEAVY_ATTACK",
        duration: 0.80,
        trailWindows: [[0.20, 0.56]],
        events: [
          { at: 0.02, event: "bfly_heavy_windup", pitchJitter: 0.04 },
          { at: 0.20, event: "bfly_heavy_stab", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], hinges: [180, -180], ease: "quadOut" },
          { t: 0.22, anchor: [0.05, 0.04, 0.06, 0.26, -0.22, -0.14], hinges: [164, -156], ease: "quadIn" },
          { t: 0.42, anchor: [-0.16, -0.03, -0.25, -0.72, 0.24, 0.28], hinges: [180, -180], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], hinges: [180, -180], ease: "cubicInOut" }
        ]
      },
      backstab: {
        state: "HEAVY_BACKSTAB",
        duration: 0.84,
        trailWindows: [[0.20, 0.56]],
        events: [
          { at: 0.02, event: "bfly_heavy_windup", pitchJitter: 0.04 },
          { at: 0.20, event: "bfly_heavy_stab", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], hinges: [180, -180], ease: "quadOut" },
          { t: 0.22, anchor: [0.04, 0.08, 0.05, 0.44, -0.16, 0.26], spin: [0, 0, -0.35], hinges: [158, -142], ease: "quadIn" },
          { t: 0.44, anchor: [-0.14, -0.06, -0.26, -1.04, 0.20, 0.42], spin: [0, 0, 0], hinges: [180, -180], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [0, 0, 0], hinges: [180, -180], ease: "cubicInOut" }
        ]
      }
    },
    skeleton: {
      draw: {
        state: "DRAW",
        duration: 0.68,
        trailWindows: [[0.14, 0.56]],
        events: [
          { at: 0.03, event: "karambit_draw_ring", pitchJitter: 0.05, opts: { tag: "knife_draw" } },
          { at: 0.18, event: "karambit_whip_whoosh", pitchJitter: 0.06, opts: { tag: "knife_draw" } },
          { at: 0.62, event: "karambit_palm_catch", pitchJitter: 0.04, opts: { tag: "knife_draw" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=408.6->410.1s): lifts high showing cutout ring, quick catch spin, drops straight diagonally down-right into idle
        keys: [
          { t: 0.00, anchor: [-0.04, -0.10, 0.04, -0.22, 0.08, 0.14], spin: [0, 0, 0], ease: "quadOut" },
          { t: 0.28, anchor: [-0.055, 0.055, 0.012, 0.04, 0.06, -0.06], spin: [Math.PI * 1.15, 0, 0], ease: "cubicOut" },
          { t: 0.64, anchor: [-0.018, 0.018, 0.004, 0.02, 0.02, 0], spin: [Math.PI * 2.08, 0, 0], ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], spin: [Math.PI * 2, 0, 0], ease: "smooth" }
        ]
      },
      inspect: {
        state: "INSPECT",
        duration: 3.05,
        trailWindows: [[0.08, 0.24], [0.76, 0.94]],
        events: [
          { at: 0.04, event: "karambit_spin_start", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.30, event: "karambit_palm_catch", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.56, event: "karambit_whip_whoosh", pitchJitter: 0.05, opts: { tag: "knife_inspect" } },
          { at: 0.88, event: "karambit_palm_catch", pitchJitter: 0.04, opts: { tag: "knife_inspect" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=400.5->403.0->405.5s) with natural wrist range (|inspect.y| <= 0.88):
        // Handle spins 180° inside the grip (spin.z = PI -> Face B) while forearm smoothly pronates back!
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], ease: "smooth" },
          { t: 0.22, anchor: [-0.112, 0.062, -0.014, 0.04, 0.14, -0.08], inspect: [0.06, 0.84, -0.26], spin: [Math.PI * 2, 0, 0], ease: "cubicOut" },
          { t: 0.44, anchor: [-0.114, 0.064, -0.014, 0.06, 0.12, -0.08], inspect: [0.08, 0.86, -0.24], spin: [Math.PI * 2, 0, 0], ease: "smooth" },
          { t: 0.62, anchor: [-0.106, 0.056, -0.018, 0.04, -0.04, -0.06], inspect: [0.04, -0.20, -0.10], spin: [Math.PI * 2, 0, Math.PI], ease: "cubicInOut" },
          { t: 0.78, anchor: [-0.102, 0.052, -0.016, 0.04, -0.02, -0.06], inspect: [0.04, -0.16, -0.08], spin: [Math.PI * 2, 0, Math.PI], ease: "smooth" },
          { t: 0.92, anchor: [-0.02, 0.010, 0.004, 0, 0, 0], inspect: [0, 0.08, 0], spin: [0, 0, Math.PI * 2], ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, Math.PI * 2], ease: "smooth" }
        ]
      },
      inspect_rare: {
        state: "INSPECT",
        duration: 3.15,
        trailWindows: [[0.18, 0.78]],
        events: [
          { at: 0.06, event: "karambit_spin_start", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.28, event: "karambit_whip_whoosh", pitchJitter: 0.06, opts: { tag: "knife_inspect" } },
          { at: 0.56, event: "karambit_whip_whoosh", pitchJitter: 0.04, opts: { tag: "knife_inspect" } },
          { at: 0.84, event: "karambit_palm_catch", pitchJitter: 0.04, opts: { tag: "knife_inspect" } }
        ],
        // CS2 Skeleton Rare Inspect: right index finger passes dead-center through the central cutout hole (x=0, y=-0.0042, z=0.0281 when flatten=1);
        // palm/cuff/other 4 fingers clear cleanly to +X >= +0.012 while the knife spins 720° around the index axle in the YZ plane.
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], root: [0, 0, 0, 0, 0, 0], hand: [0, 0, 0, 0, 0, 0], flatten: 0, ease: "smooth" },
          { t: 0.16, anchor: [-0.118, 0.046, 0.022, 0, 0, 0], inspect: [0.06, 0.92, -0.14], spin: [0, 0, 0], root: [0, 0.015, 0, 0, 0, 0], hand: [0.041, -0.0092, 0.0121, 0.10, 0, -0.34], flatten: 1, ease: "cubicOut" },
          { t: 0.78, anchor: [-0.118, 0.048, 0.022, 0, 0, 0], inspect: [0.06, 0.92, -0.14], spin: [Math.PI * 4, 0, 0], root: [0, 0.015, 0, 0, 0, 0], hand: [0.041, -0.0092, 0.0121, 0.10, 0, -0.34], flatten: 1, ease: "cubicInOut" },
          { t: 0.90, anchor: [-0.032, 0.016, 0.006, 0, 0, 0], inspect: [0.02, 0.18, -0.04], spin: [Math.PI * 4, 0, 0], root: [0, 0.004, 0, 0, 0, 0], hand: [0.008, -0.002, 0.002, 0.02, 0, -0.06], flatten: 0.2, ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [Math.PI * 4, 0, 0], root: [0, 0, 0, 0, 0, 0], hand: [0, 0, 0, 0, 0, 0], flatten: 0, ease: "smooth" }
        ]
      },
      light_0: {
        state: "LIGHT_ATTACK",
        duration: 0.36,
        trailWindows: [[0.12, 0.56]],
        events: [{ at: 0.12, event: "karambit_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.15, anchor: [0.03, 0.03, 0.03, 0.16, -0.22, -0.16], ease: "quadOut" },
          { t: 0.40, anchor: [-0.24, -0.04, -0.15, -0.44, 0.88, 0.68], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      light_1: {
        state: "LIGHT_ATTACK",
        duration: 0.36,
        trailWindows: [[0.12, 0.56]],
        events: [{ at: 0.12, event: "karambit_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.15, anchor: [-0.15, -0.05, 0.02, -0.24, 0.60, 0.46], ease: "quadOut" },
          { t: 0.42, anchor: [0.05, 0.04, -0.14, 0.22, -0.58, -0.66], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      heavy: {
        state: "HEAVY_ATTACK",
        duration: 0.78,
        trailWindows: [[0.20, 0.56]],
        events: [
          { at: 0.02, event: "karambit_heavy_windup", pitchJitter: 0.04 },
          { at: 0.20, event: "karambit_heavy_slash", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.22, anchor: [0.05, 0.05, 0.07, 0.32, -0.24, -0.16], ease: "quadIn" },
          { t: 0.42, anchor: [-0.19, -0.02, -0.26, -0.78, 0.34, 0.38], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      backstab: {
        state: "HEAVY_BACKSTAB",
        duration: 0.84,
        trailWindows: [[0.20, 0.56]],
        events: [
          { at: 0.02, event: "karambit_heavy_windup", pitchJitter: 0.04 },
          { at: 0.20, event: "karambit_heavy_slash", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.22, anchor: [0.05, 0.08, 0.06, 0.48, -0.16, 0.28], ease: "quadIn" },
          { t: 0.44, anchor: [-0.14, -0.07, -0.26, -1.08, 0.20, 0.52], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      }
    },
    stiletto: {
      draw: {
        state: "DRAW",
        duration: 0.78,
        trailWindows: [[0.22, 0.46]],
        events: [
          { at: 0.02, event: "bfly_draw_start", pitchJitter: 0.04, opts: { tag: "knife_draw" } },
          { at: 0.22, event: "bfly_open_clack", pitchJitter: 0.04, opts: { tag: "knife_draw" } },
          { at: 0.42, event: "m9_grip_snap", pitchJitter: 0.05, opts: { tag: "knife_draw" } }
        ],
        // Folding Italian Switchblade draw: starts closed inside hollow handle U-channel (bladeFold: 178°),
        // thumb presses chrome side firing button (+X side, clear of blade plane x=0), blade snaps open over +Y spine slot to 0°!
        keys: [
          { t: 0.00, anchor: [0.06, -0.16, 0.04, -0.28, -0.16, -0.12], inspect: [0, 0.14, 0], spin: [0, 0, 0], hand: [0.022, -0.004, 0.004, 0, 0, -0.06], bladeFold: 178, ease: "quadOut" },
          { t: 0.14, anchor: [-0.04, 0.005, 0.015, 0.06, 0.16, -0.04], inspect: [0.04, 0.34, -0.08], spin: [0, 0, 0], hand: [0.024, -0.004, 0.004, 0, 0, -0.06], bladeFold: 178, ease: "cubicOut" },
          { t: 0.22, anchor: [-0.044, 0.008, 0.016, 0.04, 0.18, -0.04], inspect: [0.05, 0.36, -0.08], spin: [0, 0, 0], hand: [0.024, -0.004, 0.004, 0, 0, -0.06], bladeFold: 178, ease: "smooth" },
          { t: 0.38, anchor: [-0.036, 0.022, 0.010, 0.12, 0.10, -0.02], inspect: [0.02, 0.28, -0.06], spin: [0, 0, 0], hand: [0.022, -0.004, 0.004, 0, 0, -0.06], bladeFold: -3, ease: "expoOut" },
          { t: 0.54, anchor: [-0.018, 0.012, 0.002, 0.05, 0.04, 0], inspect: [0, 0.08, 0], spin: [0, 0, 0], hand: [0.010, -0.002, 0.002, 0, 0, -0.02], bladeFold: 0, ease: "backOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], hand: [0, 0, 0, 0, 0, 0], bladeFold: 0, ease: "smooth" }
        ]
      },
      inspect: {
        state: "INSPECT",
        duration: 3.35,
        trailWindows: [[0.14, 0.30]],
        events: [
          { at: 0.04, event: "m9_inspect_lift", pitchJitter: 0.06, opts: { tag: "knife_inspect" } },
          { at: 0.24, event: "bfly_light_whoosh", pitchJitter: 0.08, opts: { tag: "knife_inspect" } },
          { at: 0.56, event: "m9_inspect_turn", pitchJitter: 0.06, opts: { tag: "knife_inspect" } },
          { at: 0.86, event: "m9_grip_snap", pitchJitter: 0.06, opts: { tag: "knife_inspect" } }
        ],
        // CS:GO ref BV1Wi4y1874S (t=277.0->282.8s) with natural wrist range (|inspect.y| <= 0.34):
        // Beat 1: palm-in up-right showcase Face A -> Beat 2: handle rolls 180° inside grip (spin.z = PI -> Face B) -> idle
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, 0], ease: "smooth" },
          { t: 0.22, anchor: [-0.095, 0.056, 0.022, 0.06, -0.10, 0], inspect: [0.10, 0.28, -0.82], spin: [0, 0, 0], ease: "cubicOut" },
          { t: 0.36, anchor: [-0.098, 0.060, 0.020, 0.06, -0.08, 0], inspect: [0.10, 0.32, -0.78], spin: [0, 0, 0], ease: "smooth" },
          { t: 0.54, anchor: [-0.098, 0.058, 0.014, 0.04, 0.02, -0.04], inspect: [0.06, -0.18, -0.22], spin: [0, 0, Math.PI], ease: "cubicInOut" },
          { t: 0.70, anchor: [-0.094, 0.054, 0.012, 0.04, 0.02, -0.04], inspect: [0.04, -0.14, -0.20], spin: [0, 0, Math.PI], ease: "smooth" },
          { t: 0.86, anchor: [-0.046, 0.026, 0.008, 0.02, -0.02, 0], inspect: [0.04, 0.14, -0.22], spin: [0, 0, Math.PI * 2], ease: "cubicInOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], inspect: [0, 0, 0], spin: [0, 0, Math.PI * 2], ease: "smooth" }
        ]
      },
      light_0: {
        state: "LIGHT_ATTACK",
        duration: 0.34,
        trailWindows: [[0.12, 0.52]],
        events: [{ at: 0.12, event: "bfly_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.14, anchor: [0.03, 0.03, 0.02, 0.14, -0.18, -0.14], ease: "quadOut" },
          { t: 0.38, anchor: [-0.22, -0.04, -0.17, -0.46, 0.76, 0.58], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      light_1: {
        state: "LIGHT_ATTACK",
        duration: 0.34,
        trailWindows: [[0.12, 0.52]],
        events: [{ at: 0.12, event: "bfly_light_whoosh", pitchJitter: 0.08 }],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.14, anchor: [-0.14, -0.04, 0.02, -0.20, 0.54, 0.40], ease: "quadOut" },
          { t: 0.40, anchor: [0.05, 0.04, -0.16, 0.22, -0.56, -0.60], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      heavy: {
        state: "HEAVY_ATTACK",
        duration: 0.76,
        trailWindows: [[0.18, 0.52]],
        events: [
          { at: 0.02, event: "bfly_heavy_windup", pitchJitter: 0.04 },
          { at: 0.18, event: "bfly_heavy_stab", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.22, anchor: [0.05, 0.03, 0.08, 0.24, -0.18, -0.10], ease: "quadIn" },
          { t: 0.40, anchor: [-0.16, -0.02, -0.30, -0.68, 0.16, 0.18], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      },
      backstab: {
        state: "HEAVY_BACKSTAB",
        duration: 0.80,
        trailWindows: [[0.18, 0.54]],
        events: [
          { at: 0.02, event: "bfly_heavy_windup", pitchJitter: 0.04 },
          { at: 0.18, event: "bfly_heavy_stab", pitchJitter: 0.05 }
        ],
        keys: [
          { t: 0.00, anchor: [0, 0, 0, 0, 0, 0], ease: "quadOut" },
          { t: 0.22, anchor: [0.04, 0.08, 0.06, 0.44, -0.14, 0.24], ease: "quadIn" },
          { t: 0.42, anchor: [-0.13, -0.06, -0.29, -1.04, 0.14, 0.34], ease: "expoOut" },
          { t: 1.00, anchor: [0, 0, 0, 0, 0, 0], ease: "cubicInOut" }
        ]
      }
    }
  };

  function lerpArr(a, b, t) {
    const out = new Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * t;
    return out;
  }

  function evalKnifeClipPose(clip, pct) {
    const keys = clip?.keys;
    if (!keys || keys.length === 0) return ZERO_POSE;
    const p = clamp(pct, 0, 1);
    let k0 = keys[0];
    let k1 = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (p >= keys[i].t && p <= keys[i + 1].t) {
        k0 = keys[i];
        k1 = keys[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.t - k0.t);
    const localT = clamp((p - k0.t) / span, 0, 1);
    const easeFn = KNIFE_EASE[k1.ease] || KNIFE_EASE.smooth;
    const w = easeFn(localT);
    const f0 = k0.flatten || 0;
    const f1 = k1.flatten || 0;
    const bf0 = k0.bladeFold || 0;
    const bf1 = k1.bladeFold || 0;
    return {
      anchor: lerpArr(k0.anchor || ZERO_POSE.anchor, k1.anchor || ZERO_POSE.anchor, w),
      inspect: lerpArr(k0.inspect || ZERO_POSE.inspect, k1.inspect || ZERO_POSE.inspect, w),
      spin: lerpArr(k0.spin || ZERO_POSE.spin, k1.spin || ZERO_POSE.spin, w),
      root: lerpArr(k0.root || ZERO_POSE.root, k1.root || ZERO_POSE.root, w),
      hinges: lerpArr(k0.hinges || ZERO_POSE.hinges, k1.hinges || ZERO_POSE.hinges, w),
      hand: lerpArr(k0.hand || ZERO_POSE.hand, k1.hand || ZERO_POSE.hand, w),
      flatten: f0 + (f1 - f0) * w,
      bladeFold: bf0 + (bf1 - bf0) * w
    };
  }

  function setButterflyHinges(rig, degA, degB) {
    if (!rig) return;
    const radA = (degA * Math.PI) / 180;
    const radB = (Math.abs(degB) * Math.PI) / 180;
    if (rig.bladePivot) rig.bladePivot.rotation.x = -(Math.PI - radA);
    if (rig.handleB) rig.handleB.rotation.x = Math.PI - radB;
  }

  function setStilettoFold(rig, degFold) {
    if (!rig || !rig.bladePivot) return;
    rig.bladePivot.rotation.x = (degFold * Math.PI) / 180;
  }

  function onWeaponAudioEvent(weaponId, eventName, pitchJitter = 0.05, opts = {}) {
    fpsAudio.playMeleeEvent(weaponId, eventName, pitchJitter, opts);
  }

  const _trailTipVec = new THREE.Vector3();
  const _trailBaseVec = new THREE.Vector3();
  const _trailRootVec = new THREE.Vector3();
  const _trailDirVec = new THREE.Vector3();
  let bladeTrailFade = 0;

  function updateBladeTrail(rig, active, dt = 0) {
    if (!bladeTrailMesh || !bladeTrailMesh.geometry) return;
    if (active && rig && rig.bladeTipAnchor && weaponAnchor && weaponAnchor.visible) {
      bladeTrailMesh.visible = true;
      bladeTrailFade = 1;
      rig.bladeTipAnchor.updateMatrixWorld(true);
      rig.bladeTipAnchor.getWorldPosition(_trailTipVec);
      const isAttack = state.meleeFsm.state === "LIGHT_ATTACK" || state.meleeFsm.state === "HEAVY_ATTACK" || state.meleeFsm.state === "HEAVY_BACKSTAB";
      const maxWidth = isAttack ? 0.068 : 0.036;
      const fracWidth = isAttack ? 0.40 : 0.24;
      const rootNode = rig.bladePivot || rig.root;
      if (rootNode) {
        rootNode.updateMatrixWorld(true);
        rootNode.getWorldPosition(_trailRootVec);
        _trailDirVec.subVectors(_trailRootVec, _trailTipVec);
        const len = _trailDirVec.length();
        if (len > 0.01) {
          _trailDirVec.multiplyScalar(Math.min(maxWidth, len * fracWidth) / len);
          _trailBaseVec.copy(_trailTipVec).add(_trailDirVec);
        } else {
          _trailBaseVec.copy(_trailTipVec).addScaledVector(_trailRootVec.set(0, -0.01, 0.04), 1);
        }
      } else {
        _trailBaseVec.copy(_trailTipVec);
        _trailBaseVec.z += maxWidth;
      }
      if (bladeTrailHistory.length === 0 || _trailTipVec.distanceToSquared(bladeTrailHistory[0].tip) > 0.00001 || dt === 0) {
        if (dt > 0 || bladeTrailHistory.length === 0) {
          bladeTrailHistory.unshift({ tip: _trailTipVec.clone(), base: _trailBaseVec.clone() });
          if (bladeTrailHistory.length > BLADE_TRAIL_POINTS) bladeTrailHistory.length = BLADE_TRAIL_POINTS;
        }
      }
    } else if (bladeTrailHistory.length > 0) {
      bladeTrailFade = Math.max(0, bladeTrailFade - Math.max(0.01, dt) * 11);
      if (bladeTrailFade <= 0.01) {
        bladeTrailHistory.length = 0;
        bladeTrailMesh.visible = false;
        return;
      }
    } else {
      bladeTrailMesh.visible = false;
      return;
    }

    if (bladeTrailHistory.length < 2) {
      bladeTrailMesh.visible = false;
      return;
    }
    const posAttr = bladeTrailMesh.geometry.getAttribute("position");
    const colAttr = bladeTrailMesh.geometry.getAttribute("color");
    const count = bladeTrailHistory.length;
    for (let i = 0; i < BLADE_TRAIL_POINTS; i++) {
      const sample = bladeTrailHistory[Math.min(i, count - 1)];
      const normT = 1 - i / Math.max(1, count - 1);
      const alpha = Math.pow(normT, 1.55) * bladeTrailFade;
      const vi = i * 2;
      posAttr.setXYZ(vi, sample.tip.x, sample.tip.y, sample.tip.z);
      posAttr.setXYZ(vi + 1, sample.base.x, sample.base.y, sample.base.z);
      colAttr.setXYZ(vi, 0.72 * alpha, 0.84 * alpha, 0.96 * alpha);
      colAttr.setXYZ(vi + 1, 0.18 * alpha, 0.34 * alpha, 0.62 * alpha);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    bladeTrailMesh.geometry.setDrawRange(0, Math.max(0, (count - 1) * 6));
  }

  function resetMeleeFsmToHidden() {
    const fsm = state.meleeFsm;
    fpsAudio.fadeOutKnifeAudio(0.05);
    fsm.state = "HIDDEN";
    fsm.weaponId = "";
    fsm.clipKey = "draw";
    fsm.elapsed = 0;
    fsm.duration = 0;
    fsm.firedEvents.clear();
    fsm.trailActive = false;
    fsm.holdInspect = false;
    fsm.karambitLoopActive = false;
    fsm.karambitLoopSpin = 0;
    fsm.blendElapsed = 0;
    fsm.blendFrom = null;
    bladeTrailHistory.length = 0;
    if (bladeTrailMesh) bladeTrailMesh.visible = false;
  }

  function triggerKnifeState(weaponId, clipKey, opts = {}) {
    const tracks = KNIFE_ANIM_TRACKS[weaponId];
    const clip = tracks?.[clipKey];
    if (!clip) return false;
    const fsm = state.meleeFsm;
    const curPri = KNIFE_STATE_PRIORITY[fsm.state] ?? -1;
    const nextPri = KNIFE_STATE_PRIORITY[clip.state] ?? 0;

    if (!opts.force && fsm.weaponId === weaponId && fsm.state !== "HIDDEN" && fsm.state !== "IDLE") {
      if (fsm.state === "DRAW" && clip.state === "INSPECT") {
        const pct = fsm.duration > 0 ? fsm.elapsed / fsm.duration : 0;
        if (pct < 0.5) return false;
      } else if (nextPri < curPri) {
        return false;
      }
    }

    let prevPose = null;
    if (fsm.weaponId === weaponId && fsm.state !== "HIDDEN" && fsm.state !== "IDLE") {
      const curClip = tracks[fsm.clipKey];
      const curPct = fsm.duration > 0 ? clamp(fsm.elapsed / fsm.duration, 0, 1) : 0;
      prevPose = curClip ? evalKnifeClipPose(curClip, curPct) : { ...ZERO_POSE };
      if (fsm.karambitLoopActive && weaponId === "knife") {
        prevPose = { ...prevPose, spin: [fsm.karambitLoopSpin, 0, 0] };
      }
    } else if (fsm.state === "IDLE") {
      prevPose = { ...ZERO_POSE };
    }

    fpsAudio.fadeOutKnifeAudio(0.05);
    fsm.state = clip.state;
    fsm.weaponId = weaponId;
    fsm.clipKey = clipKey;
    fsm.elapsed = 0;
    fsm.duration = clip.duration;
    fsm.firedEvents.clear();
    fsm.trailActive = false;
    fsm.holdInspect = Boolean(opts.holdInspect);
    fsm.karambitLoopActive = false;
    fsm.karambitLoopSpin = 0;
    fsm.blendFrom = prevPose;
    fsm.blendElapsed = 0;
    fsm.blendDuration = prevPose ? (opts.blendSec ?? (nextPri >= 3 ? 0.035 : 0.065)) : 0;
    if (!prevPose) bladeTrailHistory.length = 0;
    return true;
  }

  function isClientLookingAtEnemyBack(me, wDef) {
    const snap = state.snapshot;
    if (!me || !snap) return false;
    const maxDist = (wDef?.range || 2.1) + 0.65;
    const fwdX = -Math.sin(state.yaw);
    const fwdZ = -Math.cos(state.yaw);
    const attackerPose = { x: state.localPos.x, y: state.localPos.y, z: state.localPos.z, team: me.team };
    if (Array.isArray(snap.players)) {
      for (const pl of snap.players) {
        if (!pl || pl.userId === me.userId || !pl.alive || pl.downed) continue;
        if (snap.mode !== "pve_boss" && pl.team === me.team) continue;
        const dx = pl.x - state.localPos.x;
        const dz = pl.z - state.localPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > maxDist || dist < 0.05) continue;
        const aimDot = (dx * fwdX + dz * fwdZ) / dist;
        if (aimDot < 0.45) continue;
        if (SHARED?.isMeleeBackstabPose?.(attackerPose, pl)) return true;
      }
    }
    return false;
  }

  function stepMeleeFsm(rig, weaponId, effDt) {
    const fsm = state.meleeFsm;
    const tracks = KNIFE_ANIM_TRACKS[weaponId];
    if (!tracks) return ZERO_POSE;
    if (fsm.weaponId !== weaponId || fsm.state === "HIDDEN") {
      triggerKnifeState(weaponId, "draw", { force: true });
    }
    const clip = tracks[fsm.clipKey];
    if (fsm.state === "IDLE" || !clip) {
      fsm.trailActive = false;
      return ZERO_POSE;
    }

    const prevPct = fsm.duration > 0 ? clamp(fsm.elapsed / fsm.duration, 0, 1) : 1;
    if (fsm.blendFrom && fsm.blendDuration > 0 && effDt > 0) {
      fsm.blendElapsed = Math.min(fsm.blendDuration, fsm.blendElapsed + effDt);
      if (fsm.blendElapsed >= fsm.blendDuration) fsm.blendFrom = null;
    }

    // Karambit & Skeleton rare hold-F continuous finger-ring loop
    if (
      (weaponId === "knife" || (weaponId === "skeleton" && fsm.clipKey === "inspect_rare")) &&
      fsm.state === "INSPECT" && fsm.holdInspect && prevPct >= 0.40
    ) {
      const spinSign = weaponId === "skeleton" ? 1 : -1;
      if (!fsm.karambitLoopActive) {
        fsm.karambitLoopActive = true;
        fsm.karambitLoopSpin = spinSign * Math.PI * 2;
        onWeaponAudioEvent(weaponId, "karambit_spin_loop", 0.02, { loop: true, tag: "knife_loop", replaceTag: "knife_loop", volume: 0.24 });
      }
      fsm.elapsed = fsm.duration * (weaponId === "skeleton" ? 0.46 : 0.40);
      fsm.karambitLoopSpin += spinSign * effDt * 13.4;
      fsm.trailActive = true;
      const basePose = evalKnifeClipPose(clip, weaponId === "skeleton" ? 0.46 : 0.40);
      basePose.spin = [fsm.karambitLoopSpin, basePose.spin[1], basePose.spin[2]];
      return basePose;
    }

    if (fsm.karambitLoopActive && !fsm.holdInspect) {
      fsm.karambitLoopActive = false;
      fpsAudio.fadeOutKnifeAudio(0.05);
      const spinSign = weaponId === "skeleton" ? 1 : -1;
      const curPose = evalKnifeClipPose(clip, weaponId === "skeleton" ? 0.46 : 0.40);
      const modSpin = spinSign * Math.PI * 2 + (fsm.karambitLoopSpin % (spinSign * Math.PI * 2));
      curPose.spin = [modSpin, curPose.spin[1], curPose.spin[2]];
      fsm.blendFrom = curPose;
      fsm.blendElapsed = 0;
      fsm.blendDuration = 0.07;
      fsm.elapsed = fsm.duration * (weaponId === "skeleton" ? 0.78 : 0.72);
      fsm.firedEvents.add(1);
    }

    fsm.elapsed += effDt;
    const nextPct = fsm.duration > 0 ? clamp(fsm.elapsed / fsm.duration, 0, 1) : 1;

    if (Array.isArray(clip.events)) {
      for (let i = 0; i < clip.events.length; i++) {
        if (fsm.firedEvents.has(i)) continue;
        const ev = clip.events[i];
        if (nextPct >= ev.at) {
          fsm.firedEvents.add(i);
          onWeaponAudioEvent(weaponId, ev.event, ev.pitchJitter ?? 0.05, ev.opts || {});
        }
      }
    }

    let inTrail = false;
    if (Array.isArray(clip.trailWindows)) {
      for (const win of clip.trailWindows) {
        if (nextPct >= win[0] && nextPct <= win[1]) {
          inTrail = true;
          break;
        }
      }
    }
    fsm.trailActive = inTrail;

    let pose = evalKnifeClipPose(clip, nextPct);
    if (fsm.blendFrom && fsm.blendDuration > 0 && fsm.blendElapsed < fsm.blendDuration) {
      const bw = KNIFE_EASE.smooth(clamp(fsm.blendElapsed / fsm.blendDuration, 0, 1));
      const bFlat = pose.flatten || 0;
      pose = {
        anchor: lerpArr(fsm.blendFrom.anchor, pose.anchor, bw),
        inspect: lerpArr(fsm.blendFrom.inspect, pose.inspect, bw),
        spin: lerpArr(fsm.blendFrom.spin, pose.spin, bw),
        root: lerpArr(fsm.blendFrom.root, pose.root, bw),
        hinges: lerpArr(fsm.blendFrom.hinges, pose.hinges, bw),
        hand: lerpArr(fsm.blendFrom.hand, pose.hand, bw),
        flatten: (fsm.blendFrom.flatten || 0) + (bFlat - (fsm.blendFrom.flatten || 0)) * bw
      };
    }

    if (fsm.elapsed >= fsm.duration) {
      fsm.state = "IDLE";
      fsm.trailActive = false;
      fsm.blendFrom = null;
    }
    return pose;
  }

  function cancelInspect() {
    state.inspectActive = false;
    state.inspectElapsed = 0;
    state.inspectFlipStage = 0;
    if (state.meleeFsm.state === "INSPECT") {
      fpsAudio.fadeOutKnifeAudio(0.05);
      state.meleeFsm.state = "IDLE";
      state.meleeFsm.holdInspect = false;
      state.meleeFsm.karambitLoopActive = false;
      state.meleeFsm.trailActive = false;
    }
  }

  function startInspect(opts = {}) {
    const me = getSelfPlayer();
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    if (!state.joined || !me || !me.alive || state.buyOpen) return;
    if (state.adsLevel > 0 || isCurrentlyReloading(me)) return;
    if (wDef?.type === "melee") {
      let clipKey = "inspect";
      if (wDef.id === "butterfly") {
        clipKey = (opts.rare || (!opts.normal && Math.random() < 0.2)) ? "inspect_rare" : "inspect";
      } else if (wDef.id === "skeleton") {
        clipKey = (opts.rare || (!opts.normal && Math.random() < 0.25)) ? "inspect_rare" : "inspect";
      }
      triggerKnifeState(wDef.id, clipKey, {
        holdInspect: Boolean(opts.holdInspect && (wDef.id === "knife" || (wDef.id === "skeleton" && clipKey === "inspect_rare")))
      });
      return;
    }
    state.inspectActive = true;
    state.inspectElapsed = 0;
    state.inspectFlipStage = 0;
    state.inspectDuration = 2.8;
  }

  function isCurrentlyReloading(me) {
    return Boolean(me?.reloading || performance.now() < state.localReloadUntil);
  }

  function getReloadProgress(me, nowMs) {
    if (me?.reloading) return clamp(me.reloadProgress || 0, 0, 1);
    if (nowMs < state.localReloadUntil && state.localReloadDuration > 0) {
      return clamp(1 - (state.localReloadUntil - nowMs) / state.localReloadDuration, 0, 1);
    }
    return 0;
  }

  function smoothStep(t) {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  const _rShoulderCam = new THREE.Vector3(0.27, -0.30, 0.08);
  const _lShoulderCam = new THREE.Vector3(-0.28, -0.30, 0.08);
  const _rPoleCam = new THREE.Vector3(0.62, -0.78, 0.16);
  const _lPoleCam = new THREE.Vector3(-0.62, -0.78, 0.16);
  const _tmpWristR = new THREE.Vector3();
  const _tmpWristL = new THREE.Vector3();
  const _tmpShoulder = new THREE.Vector3();
  const _tmpPole = new THREE.Vector3();

  function resetFingerBoneToRest(f) {
    if (!f) return;
    f.root.position.set(f.restPos[0], f.restPos[1], f.restPos[2]);
    f.root.rotation.set(f.restRot[0], f.restRot[1], f.restRot[2]);
    if (f.cmc) f.cmc.rotation.set(0, 0, 0);
    f.mcp.rotation.set(f.restBends[0], 0, 0);
    f.pip.rotation.set(f.restBends[1], 0, 0);
    f.dip.rotation.set(f.restBends[2], 0, 0);
  }

  function addFingerJointDelta(f, dCmc = null, dMcp = null, dPip = 0, dDip = 0, dPos = null) {
    if (!f) return;
    if (dCmc && f.cmc) {
      f.cmc.rotation.x += dCmc[0] || 0;
      f.cmc.rotation.y += dCmc[1] || 0;
      f.cmc.rotation.z += dCmc[2] || 0;
    }
    if (dMcp) {
      f.mcp.rotation.x += dMcp[0] || 0;
      f.mcp.rotation.y += dMcp[1] || 0;
      f.mcp.rotation.z += dMcp[2] || 0;
    }
    f.pip.rotation.x += dPip || 0;
    f.dip.rotation.x += dDip || 0;
    if (dPos) {
      f.root.position.x += dPos[0] || 0;
      f.root.position.y += dPos[1] || 0;
      f.root.position.z += dPos[2] || 0;
    }
  }

  function poseFingerDelta(f, dMcp, dPip, dDip, dSpreadY = 0, dRollZ = 0, dpx = 0, dpy = 0, dpz = 0) {
    if (!f) return;
    f.root.position.set(f.restPos[0] + dpx, f.restPos[1] + dpy, f.restPos[2] + dpz);
    f.root.rotation.set(f.restRot[0], f.restRot[1] + dSpreadY, f.restRot[2] + dRollZ);
    f.mcp.rotation.x = f.restBends[0] + dMcp;
    f.pip.rotation.x = f.restBends[1] + dPip;
    f.dip.rotation.x = f.restBends[2] + dDip;
  }

  function addFingerDelta(f, dMcp, dPip, dDip, dSpreadY = 0, dRollZ = 0, dpx = 0, dpy = 0, dpz = 0) {
    if (!f) return;
    f.root.position.x += dpx;
    f.root.position.y += dpy;
    f.root.position.z += dpz;
    f.root.rotation.y += dSpreadY;
    f.root.rotation.z += dRollZ;
    f.mcp.rotation.x += dMcp;
    f.pip.rotation.x += dPip;
    f.dip.rotation.x += dDip;
  }

  // Distinct CS2-inspired idle finger grips per knife: [dMcp, dPip, dDip, dSpreadY, dRollZ, dpx, dpy, dpz]
  const KNIFE_IDLE_FINGERS = {
    knife: {
      // Reverse ice-pick Karambit grip: index hooked inside ring, middle/ring tight on handle grooves, pinky tucked
      index: [-0.28, -0.44, -0.28, -0.08, 0, -0.003, 0.002, -0.004],
      middle: [-0.22, -0.34, -0.22, 0, 0],
      ring: [-0.28, -0.40, -0.24, 0, 0],
      pinky: [-0.34, -0.46, -0.28, 0.04, 0],
      thumb: [-0.24, -0.28, -0.16, -0.12, 0]
    },
    butterfly: {
      // Compact forward pinch-hold: thumb high along safe spine, index & middle pinch bolsters, pinky poised at latch
      index: [-0.14, -0.22, -0.14, -0.06, 0],
      middle: [-0.08, -0.12, -0.08, 0, 0],
      ring: [-0.14, -0.18, -0.12, 0, 0],
      pinky: [0.16, -0.14, -0.08, -0.10, 0.10],
      thumb: [0.10, -0.12, -0.06, -0.14, 0, 0, 0.004, -0.004]
    },
    m9: {
      // Heavy full-fist military saber grip: all 4 fingers clenched evenly, thumb upright bracing crossguard flat
      index: [-0.32, -0.42, -0.28, 0, 0],
      middle: [-0.34, -0.44, -0.30, 0, 0],
      ring: [-0.36, -0.46, -0.32, 0, 0],
      pinky: [-0.38, -0.48, -0.32, 0.04, 0],
      thumb: [-0.46, -0.18, -0.10, -0.22, 0, 0, 0.006, -0.006]
    },
    skeleton: {
      // Diagonal ring-pinch grip: index poised in central open hole, middle/ring hug paracord, pinky lightly flared
      index: [-0.22, -0.34, -0.22, -0.10, 0, -0.003, 0.002, -0.006],
      middle: [-0.16, -0.26, -0.18, 0, 0],
      ring: [-0.18, -0.28, -0.20, 0, 0],
      pinky: [0.22, -0.12, -0.08, -0.16, 0.16],
      thumb: [-0.10, -0.16, -0.10, -0.10, 0]
    },
    stiletto: {
      // Refined light-touch Italian grip: thumb poised over firing button, index behind oval guard wing, ring/pinky relaxed
      index: [-0.10, -0.28, -0.16, -0.06, 0],
      middle: [-0.04, -0.12, -0.08, 0, 0],
      ring: [0.18, -0.10, -0.06, -0.12, 0.12],
      pinky: [0.34, -0.16, -0.10, -0.22, 0.22],
      thumb: [-0.36, -0.28, -0.18, -0.20, 0, 0, -0.002, -0.005]
    }
  };

  function applyFingerPoseTable(fingerMap, table, weight = 1) {
    if (!fingerMap || !table) return;
    for (const [k, d] of Object.entries(table)) {
      const f = fingerMap[k];
      if (!f || !d) continue;
      poseFingerDelta(
        f,
        (d[0] || 0) * weight,
        (d[1] || 0) * weight,
        (d[2] || 0) * weight,
        (d[3] || 0) * weight,
        (d[4] || 0) * weight,
        (d[5] || 0) * weight,
        (d[6] || 0) * weight,
        (d[7] || 0) * weight
      );
    }
  }

  // CS:GO ref BV1Wi4y1874S: independent camera-space left guard hand per knife (visible at idle, tucked down during inspect!)
  // Remember viewmodelCamera fov=75°, aspect=16/9: at z=-0.34, halfH=0.261, halfW=0.464.
  const MELEE_LEFT_HAND = {
    knife: {
      // t=64.0s: open relaxed guard hand lower-left, 4 fingers straight reaching right toward karambit
      pos: [-0.205, -0.172, -0.34],
      rot: [0.06, -0.34, Math.PI - 0.18],
      curl: [0.16, 0.22, 0.16],
      splay: 0.08,
      thumb: [0.18, 0.16, 0.10]
    },
    butterfly: {
      // t=134.6s / 152.4s: slightly lower cupped ready hand
      pos: [-0.192, -0.184, -0.34],
      rot: [0.10, -0.38, Math.PI - 0.26],
      curl: [0.42, 0.56, 0.38],
      splay: 0.05,
      thumb: [0.34, 0.38, 0.22]
    },
    m9: {
      // t=89.0s / 94.6s: closer inward heavy half-fist guard curl mirroring M9 stance
      pos: [-0.165, -0.176, -0.33],
      rot: [0.12, -0.42, Math.PI - 0.22],
      curl: [0.68, 0.86, 0.58],
      splay: 0.02,
      thumb: [0.48, 0.54, 0.32]
    },
    skeleton: {
      // t=425.5s: relaxed half-open guard hand
      pos: [-0.182, -0.180, -0.34],
      rot: [0.08, -0.38, Math.PI - 0.24],
      curl: [0.48, 0.62, 0.42],
      splay: 0.06,
      thumb: [0.38, 0.40, 0.24]
    },
    stiletto: {
      // t=274.8s: refined loosely-curled Italian guard hand
      pos: [-0.190, -0.178, -0.34],
      rot: [0.08, -0.36, Math.PI - 0.20],
      curl: [0.36, 0.48, 0.34],
      splay: 0.06,
      thumb: [0.30, 0.34, 0.20]
    }
  };

  function computeMeleeLeftHandDip(weaponId, fsm) {
    if (!fsm || fsm.state === "IDLE" || fsm.state === "HIDDEN") return 0;
    const pct = fsm.duration > 0 ? clamp(fsm.elapsed / fsm.duration, 0, 1) : 0;
    if (fsm.state === "INSPECT") {
      if (pct < 0.14) return smoothStep(pct / 0.14);
      if (pct > 0.84) return 1 - smoothStep((pct - 0.84) / 0.16);
      return 1;
    }
    if (fsm.state === "DRAW") {
      if (weaponId === "m9") {
        // Keep left hand clear while M9 sweeps cross-body from far bottom-left (t=87.6s -> 89.0s)
        if (pct < 0.50) return 1;
        return 1 - smoothStep(clamp((pct - 0.50) / 0.42, 0, 1));
      }
      return 1 - smoothStep(clamp(pct / 0.58, 0, 1));
    }
    if (fsm.state === "LIGHT_ATTACK" || fsm.state === "HEAVY_ATTACK" || fsm.state === "HEAVY_BACKSTAB") {
      return 0.52 * smoothStep(Math.sin(pct * Math.PI));
    }
    return 0;
  }

  function applyAnatomicalLeftHandFingers(lf, curl, splay, thumb, breath = 0) {
    if (!lf) return;
    const lNames = ["index", "middle", "ring", "pinky"];
    const lX = [-0.019, -0.006, 0.007, 0.020];
    for (let i = 0; i < 4; i++) {
      const f = lf[lNames[i]];
      if (!f) continue;
      f.root.position.set(lX[i], -0.014, -0.028);
      f.root.rotation.set(0, (1.5 - i) * splay, 0);
      if (f.cmc) f.cmc.rotation.set(0, 0, 0);
      f.mcp.rotation.set(curl[0] + i * 0.03 + breath, 0, 0);
      f.pip.rotation.set(curl[1] + i * 0.03, 0, 0);
      f.dip.rotation.set(curl[2] + i * 0.02, 0, 0);
    }
    if (lf.thumb) {
      lf.thumb.root.position.set(-0.025, -0.015, 0.004);
      lf.thumb.root.rotation.set(0, 0.56, 0);
      if (lf.thumb.cmc) lf.thumb.cmc.rotation.set(0, 0.14, 0);
      lf.thumb.mcp.rotation.set(thumb[0], 0, 0);
      lf.thumb.pip.rotation.set(thumb[1], 0, 0);
      lf.thumb.dip.rotation.set(thumb[2], 0, 0);
    }
  }

  function applySkeletalFingerAnimations(ud, wDef, nowMs, isMelee) {
    const rf = ud.rightFingers;
    const lf = ud.leftFingers;
    for (const k of Object.keys(rf)) resetFingerBoneToRest(rf[k]);
    for (const k of Object.keys(lf)) resetFingerBoneToRest(lf[k]);

    // Apply per-knife authentic CS2 idle grip posture first
    const idleTable = isMelee && wDef?.id ? KNIFE_IDLE_FINGERS[wDef.id] : null;
    if (idleTable) applyFingerPoseTable(rf, idleTable, 1);

    // CS:GO Left Guard Hand fingers (anatomical dorsal-UP layout when leftHand.rotation.z ≈ PI):
    // local -X flips to +X (right/knife side: index & thumb!), local +X flips to -X (left/outer side: pinky!)
    const leftGuard = isMelee && wDef?.id ? MELEE_LEFT_HAND[wDef.id] : null;
    const lBreath = Math.sin(nowMs * 0.0024 + 0.8) * 0.022;
    if (wDef?.type === "grenade" && state.grenadeHoldBtn && state.grenadeHoldWeaponId === wDef.id) {
      const holdSec = state.debugHoldElapsed >= 0
        ? state.debugHoldElapsed
        : Math.max(0, (nowMs - state.grenadeHoldStartedAt) / 1000);
      const isMol = wDef.id === "molotov";
      // Right hand squeezes firmly around bottle/canister while priming
      if (rf.index) poseFingerDelta(rf.index, 0.42, 0.56, 0.34, -0.04, 0);
      if (rf.middle) poseFingerDelta(rf.middle, 0.46, 0.62, 0.38, 0, 0);
      if (rf.ring) poseFingerDelta(rf.ring, 0.48, 0.64, 0.40, 0, 0);
      if (rf.pinky) poseFingerDelta(rf.pinky, 0.46, 0.60, 0.36, 0, 0);
      if (rf.thumb) poseFingerDelta(rf.thumb, 0.34, 0.28, 0.22, -0.14, 0);
      if (isMol && holdSec < 0.50) {
        // Left hand grips flip-lighter in upright anatomical fist; thumb flicks spark wheel down!
        const flick = holdSec > 0.16 && holdSec < 0.32 ? Math.sin(((holdSec - 0.16) / 0.16) * Math.PI) : 0;
        applyAnatomicalLeftHandFingers(lf, [0.92, 1.15, 0.82], 0.01, [0.36 + flick * 0.42, 0.42 + flick * 0.35, 0.28], 0);
      } else if (!isMol && holdSec < 0.34) {
        // Left hand hooks index finger through safety pin ring in dorsal-UP orientation
        applyAnatomicalLeftHandFingers(lf, [0.76, 0.94, 0.66], 0.02, [0.44, 0.48, 0.28], 0);
        if (lf.index) {
          lf.index.mcp.rotation.set(0.42, 0, 0);
          lf.index.pip.rotation.set(0.82, 0, 0);
          lf.index.dip.rotation.set(0.62, 0, 0);
        }
      } else {
        // Relaxed CS left balance hand (dorsal-UP, matching MELEE_LEFT_HAND anatomy!)
        applyAnatomicalLeftHandFingers(lf, [0.36, 0.48, 0.34], 0.06, [0.28, 0.30, 0.18], lBreath);
      }
    } else if (leftGuard && lf) {
      applyAnatomicalLeftHandFingers(lf, leftGuard.curl, leftGuard.splay, leftGuard.thumb, lBreath);
    }

    // Subtle idle breathing micro-motion so skeletal fingers never look frozen
    const breath = Math.sin(nowMs * 0.0028) * 0.024;
    if (rf.index) rf.index.mcp.rotation.x += breath * 0.6;
    if (rf.pinky) rf.pinky.mcp.rotation.x += breath;

    if (isMelee && wDef?.id) {
      const fsm = state.meleeFsm;
      const pct = fsm.duration > 0 ? clamp(fsm.elapsed / fsm.duration, 0, 1) : 0;
      const clip = fsm.clipKey || "";

      if (wDef.id === "knife" && (fsm.state === "DRAW" || fsm.state === "INSPECT")) {
        // Karambit finger-ring spin: index locks tightly as ring axle; middle/ring/pinky fan clear & ripple-catch pinky->ring->middle
        const spinAmt = fsm.karambitLoopActive
          ? 1
          : (fsm.state === "DRAW"
            ? smoothStep(clamp(pct < 0.14 ? pct / 0.14 : (pct < 0.66 ? 1 : 1 - (pct - 0.66) / 0.24), 0, 1))
            : smoothStep(clamp(pct < 0.12 ? pct / 0.12 : (pct < 0.78 ? 1 : 1 - (pct - 0.78) / 0.20), 0, 1)));
        addFingerDelta(rf.index, -0.18 * spinAmt, -0.14 * spinAmt, -0.10 * spinAmt, -0.06 * spinAmt, 0, -0.002 * spinAmt, 0.002 * spinAmt, -0.002 * spinAmt);
        const catchWave = (delay) => smoothStep(clamp((pct - (0.74 + delay)) / 0.16, 0, 1));
        const pOpen = fsm.karambitLoopActive ? 1 : (fsm.state === "DRAW" ? spinAmt : spinAmt * (1 - catchWave(0)));
        const rOpen = fsm.karambitLoopActive ? 1 : (fsm.state === "DRAW" ? spinAmt : spinAmt * (1 - catchWave(0.05)));
        const mOpen = fsm.karambitLoopActive ? 1 : (fsm.state === "DRAW" ? spinAmt : spinAmt * (1 - catchWave(0.10)));
        addFingerDelta(rf.middle, 0.72 * mOpen, 0.22 * mOpen, 0.14 * mOpen, -0.22 * mOpen, 0.22 * mOpen);
        addFingerDelta(rf.ring, 0.86 * rOpen, 0.26 * rOpen, 0.14 * rOpen, -0.30 * rOpen, 0.30 * rOpen);
        addFingerDelta(rf.pinky, 1.00 * pOpen, 0.30 * pOpen, 0.16 * pOpen, -0.42 * pOpen, 0.38 * pOpen);
        addFingerJointDelta(rf.thumb, [0.18 * spinAmt, 0.24 * spinAmt, 0], [0.54 * spinAmt, 0.32 * spinAmt, -0.22 * spinAmt], 0.60 * spinAmt, 0.34 * spinAmt);
      } else if (wDef.id === "skeleton" && (fsm.state === "DRAW" || fsm.state === "INSPECT")) {
        if (clip === "inspect_rare") {
          // Exact CS2 hole-axle rare inspect (ref BV1Wi4y1874S t=415..423s):
          // index straightens horizontally (-X) dead-center through the central cutout hole; thumb stands proud straight UP on +X side;
          // middle/ring/pinky peel cleanly back to +X (minX > +0.039) so the spinning blade plane (x in [-0.008,+0.008]) never clips the hand.
          const axleEnv = fsm.karambitLoopActive
            ? 1
            : smoothStep(clamp(pct < 0.16 ? pct / 0.16 : (pct < 0.78 ? 1 : 1 - (pct - 0.78) / 0.14), 0, 1));
          const catchPulse = (!fsm.karambitLoopActive && pct > 0.78) ? Math.sin(clamp((pct - 0.78) / 0.16, 0, 1) * Math.PI) : 0;
          addFingerDelta(
            rf.index,
            0.28 * axleEnv,
            0.68 * axleEnv,
            0.46 * axleEnv,
            (Math.PI * 0.5 - 0.18) * axleEnv,
            0,
            0.003 * axleEnv,
            -0.002 * axleEnv,
            0.006 * axleEnv
          );
          addFingerDelta(rf.middle, 0.26 * axleEnv - 0.18 * catchPulse, 0.27 * axleEnv, 0.20 * axleEnv, -1.97 * axleEnv, 0.15 * axleEnv);
          addFingerDelta(rf.ring, 0.28 * axleEnv - 0.20 * catchPulse, 0.29 * axleEnv, 0.22 * axleEnv, -1.97 * axleEnv, 0.15 * axleEnv);
          addFingerDelta(rf.pinky, -0.12 * axleEnv - 0.20 * catchPulse, 0.13 * axleEnv, 0.10 * axleEnv, -1.81 * axleEnv, -0.01 * axleEnv);
          // Thumbs-up posture matching CS:GO video (stays well on +X safe side)
          addFingerDelta(rf.thumb, 1.35 * axleEnv - 0.22 * catchPulse, 0.58 * axleEnv, 0.30 * axleEnv, -1.02 * axleEnv, -0.10 * axleEnv);
        } else {
          // Normal Skeleton: starfish splay on forward spin -> tight paracord regrip during flat cutout showcase -> re-splay on reverse flip back
          const forwardSpin = fsm.state === "DRAW"
            ? smoothStep(clamp(pct < 0.14 ? pct / 0.14 : (pct < 0.64 ? 1 : 1 - (pct - 0.64) / 0.24), 0, 1))
            : smoothStep(clamp(pct < 0.10 ? pct / 0.10 : (pct < 0.28 ? 1 : 1 - (pct - 0.28) / 0.12), 0, 1));
          const reverseSpin = fsm.state === "INSPECT"
            ? smoothStep(clamp(pct < 0.62 ? 0 : (pct < 0.72 ? (pct - 0.62) / 0.10 : (pct < 0.88 ? 1 : 1 - (pct - 0.88) / 0.12)), 0, 1))
            : 0;
          const s = Math.max(forwardSpin, reverseSpin);
          addFingerDelta(rf.index, -0.22 * s, -0.18 * s, -0.12 * s, -0.04 * s, 0, -0.002 * s, 0, -0.004 * s);
          addFingerDelta(rf.middle, 0.66 * s, 0.16 * s, 0.10 * s, -0.24 * s, 0.24 * s);
          addFingerDelta(rf.ring, 0.76 * s, 0.14 * s, 0.10 * s, -0.32 * s, 0.32 * s);
          addFingerDelta(rf.pinky, 0.50 * s, -0.04 * s, -0.04 * s, -0.26 * s, 0.24 * s);
          addFingerDelta(rf.thumb, 0.50 * s, 0.42 * s, 0.24 * s, 0.32 * s, -0.16 * s);
          if (fsm.state === "INSPECT" && pct >= 0.34 && pct <= 0.64) {
            const showcase = Math.sin(((pct - 0.34) / 0.30) * Math.PI);
            addFingerDelta(rf.thumb, -0.26 * showcase, -0.18 * showcase, -0.12 * showcase, -0.14 * showcase);
            addFingerDelta(rf.middle, -0.18 * showcase, -0.24 * showcase, -0.16 * showcase);
            addFingerDelta(rf.ring, -0.20 * showcase, -0.26 * showcase, -0.18 * showcase);
          }
        }
      } else if (wDef.id === "butterfly" && (fsm.state === "DRAW" || fsm.state === "INSPECT")) {
        if (clip === "inspect_rare") {
          // Rare palm helicopter spin: CMC palm flattens, MCP splays wide, PIP/DIP open into platter shelf, then snap-catch!
          const shelf = smoothStep(clamp(pct < 0.16 ? pct / 0.16 : (pct < 0.74 ? 1 : 1 - (pct - 0.74) / 0.16), 0, 1));
          const snap = smoothStep(clamp((pct - 0.80) / 0.14, 0, 1));
          addFingerJointDelta(rf.index, [0, -0.06 * shelf, 0.08 * shelf], [0.52 * shelf - 0.34 * snap, -0.14 * shelf, 0], 0.44 * shelf - 0.22 * snap, 0.32 * shelf - 0.16 * snap);
          addFingerJointDelta(rf.middle, [0.06 * shelf, 0, 0.06 * shelf], [0.52 * shelf - 0.30 * snap, -0.16 * shelf, 0.16 * shelf], -0.26 * shelf, -0.18 * shelf);
          addFingerJointDelta(rf.ring, [0.08 * shelf, 0, 0.08 * shelf], [0.62 * shelf - 0.30 * snap, -0.22 * shelf, 0.22 * shelf], -0.24 * shelf, -0.18 * shelf);
          addFingerJointDelta(rf.pinky, [0.10 * shelf, 0, 0.10 * shelf], [0.40 * shelf - 0.30 * snap, -0.24 * shelf, 0.24 * shelf], -0.32 * shelf, -0.24 * shelf);
          addFingerJointDelta(rf.thumb, [0.18 * shelf, -0.22 * shelf, -0.12 * shelf], [0.32 * shelf - 0.34 * snap, 0.28 * shelf, -0.16 * shelf], 0.44 * shelf - 0.20 * snap, 0.26 * shelf);
        } else {
          // CS:GO Open-Palm Scissor Dance (ref BV1Wi4y1874S t=131..149s):
          // Thumb CMC opposes onto safe bolster while index/middle/ring/pinky extend straight across palm during V-split & wide wing fan spin!
          const openEnv = fsm.state === "DRAW"
            ? smoothStep(Math.sin(clamp(pct, 0, 1) * Math.PI))
            : smoothStep(clamp(pct < 0.16 ? pct / 0.16 : (pct < 0.84 ? 1 : 1 - (pct - 0.84) / 0.16), 0, 1));
          const fanPeak = fsm.state === "INSPECT"
            ? smoothStep(clamp(pct < 0.44 ? 0 : (pct < 0.56 ? (pct - 0.44) / 0.12 : (pct < 0.72 ? 1 : 1 - (pct - 0.72) / 0.12)), 0, 1))
            : smoothStep(Math.sin(clamp((pct - 0.18) / 0.52, 0, 1) * Math.PI));
          addFingerJointDelta(rf.thumb, [-0.14 * openEnv, -0.24 * openEnv + 0.32 * fanPeak, 0.10 * fanPeak], [-0.12 * openEnv + 0.18 * fanPeak, 0.08 * fanPeak, 0], -0.10 * openEnv, -0.06 * openEnv, [0, 0.004 * fanPeak, -0.004 * openEnv]);
          addFingerJointDelta(rf.index, [0, 0.08 * fanPeak, 0.06 * openEnv], [-0.10 * openEnv + 0.36 * fanPeak, -0.10 * fanPeak, 0], -0.08 * openEnv + 0.22 * fanPeak, -0.04 * openEnv + 0.14 * fanPeak);
          addFingerJointDelta(rf.middle, [0.06 * openEnv, 0, 0.08 * openEnv], [0.46 * openEnv + 0.28 * fanPeak, -0.16 * openEnv, 0.14 * openEnv], -0.20 * openEnv, -0.14 * openEnv);
          addFingerJointDelta(rf.ring, [0.08 * openEnv, 0, 0.10 * openEnv], [0.58 * openEnv + 0.24 * fanPeak, -0.24 * openEnv, 0.20 * openEnv], -0.18 * openEnv, -0.12 * openEnv);
          addFingerJointDelta(rf.pinky, [0.10 * openEnv, 0, 0.12 * openEnv], [0.42 * openEnv + 0.28 * fanPeak, -0.28 * openEnv, 0.24 * openEnv], -0.24 * openEnv, -0.16 * openEnv);
        }
      } else if (wDef.id === "m9" && fsm.state === "INSPECT") {
        // Weighted military bayonet inspect: index/middle stay rock-solid clamped, thumb glides up crossguard, ring/pinky squeeze mid-roll
        const env = smoothStep(Math.sin(pct * Math.PI));
        const rollPhase = smoothStep(clamp((pct - 0.44) / 0.28, 0, 1));
        const squeeze = Math.sin(rollPhase * Math.PI);
        addFingerJointDelta(rf.thumb, [-0.12 * env, -0.16 * env, 0], [-0.06 * env, -0.06 * env, 0], -0.06 * env, -0.04 * env, [0, 0.004 * env, -0.006 * env]);
        addFingerDelta(rf.index, -0.08 * squeeze, 0, 0);
        addFingerDelta(rf.middle, -0.06 * squeeze, 0, 0);
        addFingerDelta(rf.ring, 0.30 * squeeze, 0.16 * squeeze, 0.08 * squeeze);
        addFingerDelta(rf.pinky, 0.40 * squeeze, 0.22 * squeeze, 0.10 * squeeze, -0.10 * squeeze, 0.10 * squeeze);
      } else if (wDef.id === "stiletto" && (fsm.state === "DRAW" || fsm.state === "INSPECT")) {
        if (fsm.state === "DRAW") {
          // Folding switchblade draw: thumb reaches & presses chrome firing button on +X scale side while fingers clear back/down off the +Y spine swing slot
          const env = smoothStep(clamp(pct < 0.14 ? pct / 0.14 : (pct < 0.52 ? 1 : 1 - (pct - 0.52) / 0.38), 0, 1));
          const press = Math.sin(clamp((pct - 0.10) / 0.18, 0, 1) * Math.PI);
          addFingerJointDelta(rf.thumb, [-0.18 * press, -0.32 * env, -0.10 * press], [0.22 * env - 0.22 * press, -0.14 * env, 0], 0.14 * env - 0.22 * press, 0.08 * env - 0.10 * press, [0.006 * env, -0.004 * press, -0.004 * press]);
          addFingerDelta(rf.index, 0.18 * env, 0.08 * env, 0.04 * env, -0.48 * env, 0);
          addFingerDelta(rf.middle, 0.12 * env, 0.08 * env, 0.04 * env, -0.36 * env, 0.12 * env);
          addFingerDelta(rf.ring, 0.18 * env, 0.04 * env, 0.02 * env, -0.30 * env, 0.14 * env);
          addFingerDelta(rf.pinky, 0.22 * env, 0.02 * env, 0.02 * env, -0.26 * env, 0.14 * env);
        } else {
          // Aristocratic Italian switchblade showcase: thumb double-taps button, index cradles bolster, ring & pinky float out gracefully
          const env = smoothStep(Math.sin(pct * Math.PI));
          const tap = Math.max(0, Math.sin(pct * Math.PI * 4)) * env;
          addFingerDelta(rf.thumb, -0.10 * env - 0.18 * tap, -0.06 * env - 0.12 * tap, -0.04 * env, -0.06 * env, 0, 0, -0.003 * tap, -0.004 * env);
          addFingerDelta(rf.index, -0.10 * env, -0.06 * env, -0.04 * env, -0.04 * env);
          addFingerDelta(rf.middle, 0.18 * env, -0.06 * env, -0.04 * env, -0.06 * env);
          addFingerDelta(rf.ring, 0.34 * env, -0.14 * env, -0.10 * env, -0.18 * env, 0.18 * env);
          addFingerDelta(rf.pinky, 0.42 * env, -0.20 * env, -0.14 * env, -0.24 * env, 0.24 * env);
        }
      } else if (fsm.state === "LIGHT_ATTACK" || fsm.state === "HEAVY_ATTACK" || fsm.state === "HEAVY_BACKSTAB") {
        // Clench grip firmly during slash/thrust
        const clench = smoothStep(Math.sin(clamp(pct, 0, 1) * Math.PI));
        addFingerDelta(rf.index, -0.22 * clench, -0.20 * clench, -0.14 * clench);
        addFingerDelta(rf.middle, -0.20 * clench, -0.18 * clench, -0.12 * clench);
        addFingerDelta(rf.ring, -0.22 * clench, -0.20 * clench, -0.14 * clench);
        addFingerDelta(rf.pinky, -0.24 * clench, -0.22 * clench, -0.14 * clench);
        addFingerDelta(rf.thumb, -0.20 * clench, -0.18 * clench, -0.12 * clench);
      }
      return;
    }

    // AWP Bolt Cycle: right-hand fingers curl tightly around the spherical bolt knob as it lifts & pulls back
    if (wDef?.id === "awp" && state.boltCycleAnim > 0) {
      const bt = 1 - state.boltCycleAnim;
      const grip = smoothStep(Math.sin(bt * Math.PI));
      poseFingerDelta(rf.index, -0.44 * grip, -0.48 * grip, -0.36 * grip, -0.10 * grip);
      poseFingerDelta(rf.middle, -0.38 * grip, -0.44 * grip, -0.32 * grip);
      poseFingerDelta(rf.ring, -0.36 * grip, -0.42 * grip, -0.30 * grip);
      poseFingerDelta(rf.pinky, -0.32 * grip, -0.36 * grip, -0.26 * grip);
      poseFingerDelta(rf.thumb, -0.42 * grip, -0.38 * grip, -0.24 * grip, -0.20 * grip);
      return;
    }

    // Firearm & Grenade F-Inspect: right-hand grip flex + left-hand cascading finger wave off the forend
    if (state.inspectActive && state.inspectDuration > 0) {
      const it = clamp(state.inspectElapsed / state.inspectDuration, 0, 1);
      const env = smoothStep(Math.sin(it * Math.PI));
      poseFingerDelta(rf.index, 0.22 * env, 0.28 * env, 0.18 * env, -0.06 * env);
      poseFingerDelta(rf.thumb, -0.22 * env + Math.sin(it * Math.PI * 3) * 0.14 * env, -0.18 * env, -0.10 * env);
      poseFingerDelta(rf.middle, 0.10 * env, -0.12 * env, -0.08 * env);
      poseFingerDelta(rf.ring, 0.14 * env, -0.16 * env, -0.10 * env);
      poseFingerDelta(rf.pinky, 0.22 * env, -0.22 * env, -0.14 * env);

      const wave = (phase) => Math.max(0, Math.sin(clamp(it * 1.15 - phase, 0, 1) * Math.PI));
      poseFingerDelta(lf.index, -0.42 * wave(0.02), -0.48 * wave(0.02), -0.32 * wave(0.02));
      poseFingerDelta(lf.middle, -0.48 * wave(0.08), -0.52 * wave(0.08), -0.36 * wave(0.08));
      poseFingerDelta(lf.ring, -0.52 * wave(0.14), -0.56 * wave(0.14), -0.38 * wave(0.14));
      poseFingerDelta(lf.pinky, -0.56 * wave(0.20), -0.58 * wave(0.20), -0.40 * wave(0.20));
      poseFingerDelta(lf.thumb, -0.36 * env, -0.34 * env, -0.24 * env);
    }
  }

  function animateViewmodel(rig, wDef, me, nowMs, dt) {
    if (!rig || !weaponAnchor || !inspectGroup) return;

    // Reset sub-parts & inspectGroup
    if (rig.magGroup) {
      rig.magGroup.visible = wDef?.id !== "nova";
      rig.magGroup.position.set(0, 0, 0);
      rig.magGroup.rotation.set(0, 0, 0);
    }
    const bRest = rig.boltRestPos || [0, 0, 0];
    const bRot = rig.boltRestRot || [0, 0, 0];
    if (rig.boltPart) {
      rig.boltPart.position.set(bRest[0], bRest[1], bRest[2]);
      rig.boltPart.rotation.set(bRot[0], bRot[1], bRot[2]);
    }
    if (rig.slidePart) rig.slidePart.position.set(0, 0, 0);
    if (rig.pumpPart) rig.pumpPart.position.set(0, 0, 0);
    if (rig.handleA) rig.handleA.rotation.set(0, 0, 0);
    if (rig.handleB) rig.handleB.rotation.set(0, 0, 0);
    if (rig.bladePivot) rig.bladePivot.rotation.set(0, 0, 0);
    if (rig.spinPivot) rig.spinPivot.rotation.set(0, 0, 0);
    if (rig.baliPoseGroup) rig.baliPoseGroup.rotation.set(0.80, 0, -0.24);
    if (rig.baliSpinInner) rig.baliSpinInner.rotation.set(0, 0, 0);
    if (rig.skelPoseGroup) rig.skelPoseGroup.rotation.set(0.76, 0, -0.18);
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    inspectGroup.position.set(0, 0, 0);
    inspectGroup.rotation.set(0, 0, 0);
    if (rig.root.userData?.c4LedMat) {
      const plantingSelf = Boolean(state.snapshot?.demolition?.bomb?.planting?.userId === me?.userId);
      const blinkOn = plantingSelf ? Math.sin(nowMs * 0.025) > 0 : Math.sin(nowMs * 0.005) > 0.35;
      rig.root.userData.c4LedMat.color.setHex(blinkOn ? 0xff2222 : 0x551111);
    }

    // Calibrated Hand Anchors & Weapon-Specific Grip Poses
    const anchorCfg = HAND_ANCHORS[state.activeWeaponId] || HAND_ANCHORS.ak47;
    const isMelee = wDef?.type === "melee";
    const isGrenade = wDef?.type === "grenade";
    const rightHand = handsRig?.userData.rightHand;
    const leftHand = handsRig?.userData.leftHand;
    const leftSupportGroup = handsRig?.userData.leftSupportGroup;
    const lighterGroup = handsRig?.userData.lighterGroup;
    const lighterFlame = handsRig?.userData.lighterFlame;
    if (lighterGroup) lighterGroup.visible = false;
    if (lighterFlame) lighterFlame.visible = false;
    if (rig.molotovFlame) {
      rig.molotovFlame.visible = false;
      if (rig.molotovFlameLight) rig.molotovFlameLight.intensity = 0;
    }

    if (rightHand && leftHand && leftSupportGroup) {
      rightHand.position.set(anchorCfg.right[0], anchorCfg.right[1], anchorCfg.right[2]);
      rightHand.rotation.set(anchorCfg.rightRotX || 0, anchorCfg.rightRotY || 0, anchorCfg.rightRotZ || 0);
      const showLeft = !(isGrenade && state.inspectActive);
      leftHand.visible = showLeft;
      leftHand.position.set(anchorCfg.left[0], anchorCfg.left[1], anchorCfg.left[2]);
      leftHand.rotation.set(0, 0, 0);
      if (isMelee) {
        leftSupportGroup.rotation.set(0, 0, 0);
      } else if (anchorCfg.leftPose === "foregrip") {
        leftSupportGroup.rotation.set(0.1, 0, Math.PI * 0.48);
      } else if (anchorCfg.leftPose === "cup") {
        leftSupportGroup.rotation.set(0.18, 0.25, 0.55);
      } else if (anchorCfg.leftPose === "ready") {
        leftSupportGroup.rotation.set(0.3, -0.35, -0.25);
      } else {
        leftSupportGroup.rotation.set(0, 0, 0);
      }
    }

    const hip = HIP_POSE[state.activeWeaponId] || HIP_POSE.ak47;
    const ads = ADS_POSE[state.activeWeaponId] || hip;
    const bobX = Math.cos(state.walkPhase) * 0.0065 * (1 - state.adsBlend * 0.78);
    const bobY = Math.abs(Math.sin(state.walkPhase)) * 0.0085 * (1 - state.adsBlend * 0.78);

    let grenadeLeftCamOverride = null;
    let px = hip.pos[0] + (ads.pos[0] - hip.pos[0]) * state.adsBlend + bobX;
    let py = hip.pos[1] + (ads.pos[1] - hip.pos[1]) * state.adsBlend - bobY;
    let pz = hip.pos[2] + (ads.pos[2] - hip.pos[2]) * state.adsBlend;
    let rx = hip.rot[0] + (ads.rot[0] - hip.rot[0]) * state.adsBlend;
    let ry = hip.rot[1] + (ads.rot[1] - hip.rot[1]) * state.adsBlend;
    let rz = hip.rot[2] || 0;

    // 0. CS:GO Authentic Equip / Draw Raise Curves (melee driven by KNIFE_ANIM_TRACKS FSM)
    if (!isMelee && state.equipAnim > 0) {
      const equipSpeed = 3.1;
      state.equipAnim = Math.max(0, state.equipAnim - dt * equipSpeed);
      const eq = smoothStep(state.equipAnim);
      py -= eq * 0.14;
      if (wDef?.type === "pistol") {
        rx -= eq * 0.65;
        rz += eq * 0.28;
      } else {
        rx -= eq * 0.36;
        rz += eq * 0.18;
        if (rig.boltPart && state.equipAnim < 0.6 && state.equipAnim > 0.08) {
          const pull = Math.sin(((state.equipAnim - 0.08) / 0.52) * Math.PI);
          rig.boltPart.position.z = bRest[2] + pull * 0.065;
        }
      }
    }

    // 1. CS Recoil Kickback, Chatter, Bolt Blowback, AWP Bolt Cycle & Shotgun Pump
    const adsDamp = state.adsBlend > 0.5 ? 0.52 : 1.0;
    const adsSightDamp = 1 - state.adsBlend * 0.68;
    pz += state.recoilVisual * 0.062 * adsDamp;
    py += state.recoilVisual * 0.014 * adsSightDamp;
    px += state.recoilLatKick * 0.25 * adsDamp;
    rx += state.recoilVisual * 0.15 * adsSightDamp;
    rz += state.recoilLatKick * 1.4 * adsDamp;

    if (rig.slidePart && state.boltKick > 0.01) rig.slidePart.position.z = state.boltKick * 0.055;
    if (rig.boltPart && state.boltKick > 0.01) rig.boltPart.position.z = bRest[2] + state.boltKick * 0.068;
    if (rig.drumPivot) {
      state.mglDrumRot += (state.mglDrumTarget - state.mglDrumRot) * Math.min(1, dt * 16);
      rig.drumPivot.rotation.z = state.mglDrumRot;
    }
    if (rig.arcSpinPart) {
      rig.arcSpinPart.rotation.z += dt * (2.6 + state.recoilVisual * 12.0);
    }

    if (wDef?.id === "nova" && state.pumpAnim > 0 && rig.pumpPart) {
      state.pumpAnim = Math.max(0, state.pumpAnim - dt * 1.9);
      const pt = 1 - state.pumpAnim;
      const slideBack = Math.sin(pt * Math.PI) * 0.088;
      rig.pumpPart.position.z = slideBack;
      rx += Math.sin(pt * Math.PI) * 0.055;
      if (leftHand) leftHand.position.z = anchorCfg.left[2] + slideBack;
    }

    if (wDef?.id === "awp" && state.boltCycleAnim > 0 && rig.boltPart && rightHand) {
      const bt = 1 - state.boltCycleAnim;
      // 4-phase CS AWP bolt cycle: lift handle -> pull back -> push forward -> lock down (anchored at boltRestPos!)
      let liftRot = 0;
      let pullZ = 0;
      if (bt < 0.25) {
        liftRot = smoothStep(bt / 0.25) * 0.68;
      } else if (bt < 0.62) {
        liftRot = 0.68;
        pullZ = smoothStep((bt - 0.25) / 0.37) * 0.082;
      } else if (bt < 0.85) {
        liftRot = 0.68;
        pullZ = (1 - smoothStep((bt - 0.62) / 0.23)) * 0.082;
      } else {
        liftRot = (1 - smoothStep((bt - 0.85) / 0.15)) * 0.68;
      }
      rig.boltPart.position.set(bRest[0], bRest[1], bRest[2] + pullZ);
      rig.boltPart.rotation.set(bRot[0], bRot[1], bRot[2] + liftRot);
      const handCycle = smoothStep(Math.sin(bt * Math.PI));
      const knobTargetX = bRest[0] + Math.cos(liftRot) * 0.042 + 0.010;
      const knobTargetY = bRest[1] + Math.sin(liftRot) * 0.042 - 0.008;
      const knobTargetZ = bRest[2] + 0.030 + pullZ;
      rightHand.position.x = anchorCfg.right[0] + (knobTargetX - anchorCfg.right[0]) * handCycle;
      rightHand.position.y = anchorCfg.right[1] + (knobTargetY - anchorCfg.right[1]) * handCycle;
      rightHand.position.z = anchorCfg.right[2] + (knobTargetZ - anchorCfg.right[2]) * handCycle;
      rightHand.rotation.z = (anchorCfg.rightRotZ || 0) - liftRot * 0.38 * handCycle;
      rx += handCycle * 0.055;
      rz -= handCycle * 0.12;
    }

    // 2. CS Authentic Weapon-Specific Reload Animations
    if (isCurrentlyReloading(me)) {
      const rp = getReloadProgress(me, nowMs);
      const isNova = wDef?.id === "nova";

      if (!isNova) {
        if (rp > 0.04 && state.reloadAudioStage < 1) {
          state.reloadAudioStage = 1;
          fpsAudio.playReloadStage("out");
        } else if (rp > 0.54 && state.reloadAudioStage < 2) {
          state.reloadAudioStage = 2;
          fpsAudio.playReloadStage("in");
        } else if (rp > 0.82 && state.reloadAudioStage < 3) {
          state.reloadAudioStage = 3;
          fpsAudio.playReloadStage("rack");
        }
      }

      const tilt = smoothStep(Math.sin(Math.min(1, rp * 1.08) * Math.PI));
      const magG = anchorCfg.magGrip || [0, -0.06, -0.1];
      const rackG = anchorCfg.rackGrip || [0, 0.09, -0.05];

      if (isNova && rig.magGroup && leftHand) {
        // Nova Shell-by-Shell progressive CS load + final pump rack
        px -= tilt * 0.05;
        py += tilt * 0.02;
        rx += tilt * 0.26;
        ry += tilt * 0.30;
        rz += tilt * 0.56;
        if (rp < 0.78) {
          const shellPhase = (rp / 0.78) * 3;
          const idxShell = Math.floor(shellPhase);
          if (idxShell > state.reloadShellCount && state.reloadShellCount < 3) {
            state.reloadShellCount = idxShell;
            fpsAudio.playReloadStage("shell");
          }
          const sp = shellPhase % 1;
          const ins = Math.sin(sp * Math.PI);
          const sy = (1 - smoothStep(sp)) * -0.18;
          rig.magGroup.visible = sp < 0.88;
          rig.magGroup.position.set(0, sy, 0.01 * (1 - sp));
          rig.magGroup.rotation.x = 0.28 * (1 - sp);
          leftHand.position.set(magG[0], magG[1] + sy - 0.02, magG[2] + 0.02);
          py += ins * 0.008;
        } else {
          rig.magGroup.visible = false;
          if (state.reloadAudioStage < 3) {
            state.reloadAudioStage = 3;
            fpsAudio.playReloadStage("rack");
          }
          const pumpP = Math.sin(clamp((rp - 0.8) / 0.18, 0, 1) * Math.PI);
          if (rig.pumpPart) rig.pumpPart.position.z = pumpP * 0.088;
          leftHand.position.set(rackG[0], rackG[1], rackG[2] + pumpP * 0.088);
        }
      } else {
        // Standard Rifles / SMG / Pistols / AWP
        const isPistol = wDef?.type === "pistol";
        const isAk = wDef?.id === "ak47";
        const isMp9 = wDef?.id === "mp9";
        px -= tilt * (isPistol ? 0.04 : 0.055);
        py += tilt * 0.024;
        rx += tilt * (isPistol ? 0.36 : 0.20);
        ry += tilt * (isPistol ? 0.34 : 0.24);
        rz += tilt * (isPistol ? 0.42 : 0.36);

        if (rig.magGroup) {
          let magX = 0;
          let magY = 0;
          let magZ = 0;
          if (rp < 0.28) {
            const pOut = smoothStep(rp / 0.28);
            magY = -pOut * (isPistol ? 0.14 : 0.145);
            magZ = pOut * (isMp9 || isPistol ? 0.04 : (isAk ? -0.045 : 0.018));
            rig.magGroup.position.set(magX, magY, magZ);
            rig.magGroup.rotation.x = isAk ? -pOut * 0.38 : pOut * 0.20;
          } else if (rp < 0.48) {
            rig.magGroup.visible = false;
            magY = -0.16;
          } else if (rp < 0.74) {
            const pIn = smoothStep((rp - 0.48) / 0.26);
            magY = (1 - pIn) * (isPistol ? -0.14 : -0.145);
            magZ = (1 - pIn) * (isMp9 || isPistol ? 0.04 : (isAk ? -0.038 : 0.018));
            rig.magGroup.position.set(magX, magY, magZ);
            rig.magGroup.rotation.x = isAk ? -(1 - pIn) * 0.32 : (1 - pIn) * 0.16;
          } else if (rp < 0.80) {
            // Crisp magwell seat thump
            py += Math.sin(((rp - 0.74) / 0.06) * Math.PI) * 0.016;
          } else {
            const pull = Math.sin(clamp((rp - 0.80) / 0.18, 0, 1) * Math.PI);
            if (rig.boltPart) rig.boltPart.position.z = bRest[2] + pull * 0.075;
            if (rig.slidePart) rig.slidePart.position.z = pull * 0.055;
            rx += pull * 0.04;
          }

          if (leftHand) {
            if (rp < 0.74) {
              leftHand.position.set(magG[0] + magX, magG[1] + magY, magG[2] + magZ);
            } else if (rp < 0.80) {
              const blend = (rp - 0.74) / 0.06;
              leftHand.position.set(
                magG[0] + (rackG[0] - magG[0]) * blend,
                magG[1] + (rackG[1] - magG[1]) * blend,
                magG[2] + (rackG[2] - magG[2]) * blend
              );
            } else {
              const rackP = Math.sin(clamp((rp - 0.80) / 0.18, 0, 1) * Math.PI);
              leftHand.position.set(rackG[0], rackG[1], rackG[2] + rackP * 0.075);
            }
          }
        }
      }
    } else {
      state.reloadAudioStage = 0;
      state.reloadShellCount = 0;
    }

    // 3. Melee Data-Driven FSM (Draw / Inspect / Light / Heavy / Backstab / Trail / Hitstop) & Grenade Throw
    if (isMelee && wDef?.id) {
      const hitstopped = nowMs < state.meleeHitstopUntil;
      const effDt = hitstopped ? 0 : dt;
      const pose = stepMeleeFsm(rig, wDef.id, effDt);
      px += pose.anchor[0];
      py += pose.anchor[1];
      pz += pose.anchor[2];
      rx += pose.anchor[3];
      ry += pose.anchor[4];
      rz += pose.anchor[5];
      inspectGroup.rotation.set(pose.inspect[0], pose.inspect[1], pose.inspect[2]);
      if (rig.spinPivot) rig.spinPivot.rotation.set(pose.spin[0], pose.spin[1], pose.spin[2]);
      rig.root.position.set(pose.root[0], pose.root[1], pose.root[2]);
      rig.root.rotation.set(pose.root[3], pose.root[4], pose.root[5]);
      if (wDef.id === "butterfly") {
        setButterflyHinges(rig, pose.hinges[0], pose.hinges[1]);
        const flat = clamp(pose.flatten || 0, 0, 1);
        if (rig.baliPoseGroup) {
          rig.baliPoseGroup.rotation.set(0.80 * (1 - flat), 0, -0.24 * (1 - flat));
        }
        if (rig.baliSpinInner) {
          rig.baliSpinInner.rotation.set(0, 0, -Math.PI * 0.44 * flat);
        }
      } else if (wDef.id === "skeleton") {
        const flat = clamp(pose.flatten || 0, 0, 1);
        if (rig.skelPoseGroup) {
          rig.skelPoseGroup.rotation.set(0.76 - 0.16 * flat, 0, -0.18 * (1 - flat));
        }
      } else if (wDef.id === "stiletto") {
        setStilettoFold(rig, pose.bladeFold || 0);
      }
      if (rightHand && pose.hand) {
        rightHand.position.set(
          anchorCfg.right[0] + pose.hand[0],
          anchorCfg.right[1] + pose.hand[1],
          anchorCfg.right[2] + pose.hand[2]
        );
        rightHand.rotation.set(
          (anchorCfg.rightRotX || 0) + pose.hand[3],
          (anchorCfg.rightRotY || 0) + pose.hand[4],
          (anchorCfg.rightRotZ || 0) + pose.hand[5]
        );
      }
      updateBladeTrail(rig, state.meleeFsm.trailActive && !hitstopped, effDt);
    } else {
      updateBladeTrail(null, false, dt);
      if (isGrenade) {
        const isHolding = Boolean(state.grenadeHoldBtn && state.grenadeHoldWeaponId === wDef?.id);
        const isMol = wDef?.id === "molotov";
        const holdElapsed = isHolding
          ? (state.debugHoldElapsed >= 0 ? state.debugHoldElapsed : Math.max(0, (nowMs - state.grenadeHoldStartedAt) / 1000))
          : 0;

        if (isMol && rig.molotovLiquid) {
          const sloshZ = clamp(-rz * 0.65 - bobX * 5.0 + Math.sin(nowMs * 0.004) * 0.035, -0.36, 0.36);
          const sloshX = clamp(-rx * 0.55 + Math.cos(nowMs * 0.003) * 0.025, -0.32, 0.32);
          rig.molotovLiquid.rotation.set(sloshX, 0, sloshZ);
        }

        if (isHolding) {
          const isLobHold = state.grenadeHoldBtn === "right";
          const tension = Math.sin(nowMs * 0.0085) * 0.0045;
          if (isMol) {
            if (holdElapsed >= 0.20 && !state.grenadeHoldSparked) {
              state.grenadeHoldSparked = true;
              fpsAudio.playGrenadePrime("molotov");
              if (camera && rig.root) {
                _muzzleWorldVec.set(0.024, 0.125, -0.01);
                weaponAnchor.updateMatrixWorld(true);
                rig.root.localToWorld(_muzzleWorldVec);
                camera.updateMatrixWorld(true);
                _muzzleWorldVec.applyMatrix4(camera.matrixWorld);
                spawnVoxelParticles(_muzzleWorldVec.x, _muzzleWorldVec.y, _muzzleWorldVec.z, 5, {
                  colors: [0xfef08a, 0xf97316, 0xffffff],
                  sizeMin: 0.012, sizeMax: 0.028, speed: 1.8, gravity: 4.5, ttl: 190
                });
              }
            }
            if (holdElapsed >= 0.30 && !state.grenadeHoldLit) {
              state.grenadeHoldLit = true;
              fpsAudio.playMolotovIgnite();
            }

            if (holdElapsed < 0.50 && leftHand && leftSupportGroup && lighterGroup) {
              const bringIn = holdElapsed < 0.14
                ? smoothStep(holdElapsed / 0.14)
                : (holdElapsed > 0.36 ? 1 - smoothStep((holdElapsed - 0.36) / 0.14) : 1);
              // Hold bottle upright and centered-right so player watches the lighter touch the rag wick!
              px -= bringIn * 0.095;
              py -= bringIn * 0.010;
              ry += bringIn * 0.24;
              rz += bringIn * 0.18;
              // Place upright anatomical left fist (knuckles LEFT, thumb UP, palm RIGHT) carrying flip-lighter in camera space!
              leftSupportGroup.rotation.set(0, 0, 0);
              const strikeBob = holdElapsed >= 0.18 && holdElapsed <= 0.32 ? Math.sin(((holdElapsed - 0.18) / 0.14) * Math.PI) * 0.008 : 0;
              grenadeLeftCamOverride = {
                pos: [
                  -0.21 + bringIn * 0.208,
                  -0.22 + bringIn * 0.148 - strikeBob,
                  -0.28 - bringIn * 0.052
                ],
                rot: [0.06, -0.22, -Math.PI * 0.52],
                vis: true
              };
              lighterGroup.visible = bringIn > 0.12;
              if (lighterFlame) {
                const lOn = holdElapsed >= 0.18 && holdElapsed <= 0.44;
                lighterFlame.visible = lOn;
                if (lOn) {
                  const lf = 0.85 + 0.32 * Math.sin(nowMs * 0.055);
                  lighterFlame.scale.set(lf, 0.9 + 0.4 * Math.cos(nowMs * 0.07), lf);
                }
              }
            }

            // Transition cleanly into well-framed cocked overhand / underhand throw hold after ignition
            const cockT = holdElapsed < 0.34 ? 0 : smoothStep(Math.min(1, (holdElapsed - 0.34) / 0.20));
            if (isLobHold) {
              px -= cockT * 0.035;
              py += cockT * 0.012 + tension * 0.5;
              pz += cockT * 0.015;
              rx -= cockT * 0.12;
              rz += cockT * 0.10;
            } else {
              px -= cockT * 0.015;
              py += cockT * 0.032 + tension;
              pz += cockT * 0.025;
              rx += cockT * 0.20;
              ry += cockT * 0.14;
              rz += cockT * 0.16;
            }
            if (holdElapsed >= 0.50 && leftHand && leftSupportGroup) {
              leftSupportGroup.rotation.set(0, 0, 0);
              grenadeLeftCamOverride = {
                pos: [-0.195, isLobHold ? -0.188 : -0.172, -0.33],
                rot: [0.08, -0.34, Math.PI - 0.22],
                vis: true
              };
            }
          } else {
            if (holdElapsed >= 0.12 && !state.grenadeHoldSparked) {
              state.grenadeHoldSparked = true;
              state.grenadeHoldLit = true;
              fpsAudio.playGrenadePrime(wDef.id);
            }
            if (holdElapsed < 0.34 && leftHand && leftSupportGroup) {
              const reach = holdElapsed < 0.14
                ? smoothStep(holdElapsed / 0.14)
                : 1;
              const pullOut = holdElapsed >= 0.14 ? smoothStep(Math.min(1, (holdElapsed - 0.14) / 0.18)) : 0;
              const inv = 1 - pullOut * 0.55;
              px -= reach * 0.075 * inv;
              py += reach * 0.024 * inv;
              ry += reach * 0.18 * inv;
              rz += reach * 0.16 * inv;
              leftSupportGroup.rotation.set(0, 0, 0);
              grenadeLeftCamOverride = {
                pos: [
                  -0.19 + reach * 0.245 - pullOut * 0.16,
                  -0.22 + reach * 0.105 - pullOut * 0.04,
                  -0.31 - reach * 0.025 + pullOut * 0.02
                ],
                rot: [0.06, -0.32, Math.PI - 0.32],
                vis: true
              };
            }
            const cockT = holdElapsed < 0.20 ? 0 : smoothStep(Math.min(1, (holdElapsed - 0.20) / 0.18));
            if (isLobHold) {
              px -= cockT * 0.032;
              py += cockT * 0.015 + tension * 0.5;
              pz += cockT * 0.020;
              rx -= cockT * 0.16;
              rz += cockT * 0.08;
            } else {
              px -= cockT * 0.012;
              py += cockT * 0.042 + tension;
              pz += cockT * 0.028;
              rx += cockT * 0.24;
              ry += cockT * 0.12;
              rz += cockT * 0.14;
            }
            if (holdElapsed >= 0.34 && leftHand && leftSupportGroup) {
              leftSupportGroup.rotation.set(0, 0, 0);
              grenadeLeftCamOverride = {
                pos: [-0.195, isLobHold ? -0.188 : -0.172, -0.33],
                rot: [0.08, -0.34, Math.PI - 0.22],
                vis: true
              };
            }
          }
        } else if (state.grenadeThrowAt > 0) {
          const elapsed = nowMs - state.grenadeThrowAt;
          if (elapsed < state.grenadeThrowDuration) {
            const p = elapsed / state.grenadeThrowDuration;
            const swing = Math.sin(p * Math.PI);
            if (state.grenadeThrowIsLob) {
              pz -= swing * 0.18;
              py += swing * 0.13;
              rx += swing * 0.58;
            } else {
              pz -= swing * 0.24;
              py -= swing * 0.10;
              rx -= swing * 0.88;
              rz -= swing * 0.14;
            }
          } else {
            state.grenadeThrowAt = 0;
          }
        } else if (state.meleeSwingAt > 0) {
          const elapsed = nowMs - state.meleeSwingAt;
          if (elapsed < state.meleeSwingDuration) {
            const swing = Math.sin((elapsed / state.meleeSwingDuration) * Math.PI);
            pz += swing * 0.18;
            py -= swing * 0.08;
            rx += swing * 0.82;
          } else {
            state.meleeSwingAt = 0;
          }
        }

        if (isMol && rig.molotovFlame) {
          const showMolFlame = Boolean((isHolding && state.grenadeHoldLit) || nowMs < (state.molotovPostLitUntil || 0));
          rig.molotovFlame.visible = showMolFlame;
          if (showMolFlame) {
            const f1 = 0.82 + 0.30 * Math.sin(nowMs * 0.036);
            const f2 = 0.88 + 0.28 * Math.cos(nowMs * 0.049);
            rig.molotovFlame.scale.set(f1, f2 * 1.12, f1);
            rig.molotovFlame.rotation.z = Math.sin(nowMs * 0.028) * 0.18;
            if (rig.molotovFlameLight) rig.molotovFlameLight.intensity = 1.6 + 0.65 * Math.sin(nowMs * 0.041);
          } else if (rig.molotovFlameLight) {
            rig.molotovFlameLight.intensity = 0;
          }
        }
      }

      // 4. CS:GO Authentic F-Inspect Animations (Firearms & Grenades)
      if (state.inspectActive) {
        state.inspectElapsed += dt;
        if (state.inspectElapsed >= state.inspectDuration) {
          cancelInspect();
        } else {
          const it = state.inspectElapsed / state.inspectDuration;
          const lift = smoothStep(Math.sin(it * Math.PI));
          px -= lift * 0.125;
          py += lift * 0.04;
          if (it < 0.28) {
            const p1 = smoothStep(it / 0.28);
            inspectGroup.rotation.set(p1 * 0.12, p1 * 0.85, -p1 * 0.3);
          } else if (it < 0.54) {
            inspectGroup.rotation.set(0.12 + Math.sin((it - 0.28) * 7) * 0.02, 0.85, -0.3);
          } else if (it < 0.82) {
            const p2 = smoothStep((it - 0.54) / 0.28);
            inspectGroup.rotation.set(0.12 + Math.sin(p2 * Math.PI) * 0.14, 0.85 - p2 * 1.24, -0.3 + p2 * 0.74);
          } else {
            const p3 = smoothStep((it - 0.82) / 0.18);
            inspectGroup.rotation.set(0.12 * (1 - p3), -0.39 * (1 - p3), 0.44 * (1 - p3));
          }
        }
      }
    }

    weaponAnchor.position.set(px, py, pz);
    weaponAnchor.rotation.set(rx, ry, rz);

    // Apply grenade left balance hand in viewmodel-camera space so cocking right hand never sweeps left arm across crosshair!
    if (isGrenade && grenadeLeftCamOverride && leftHand) {
      weaponAnchor.updateMatrix();
      inspectGroup.updateMatrix();
      _tmpLeftPos.set(grenadeLeftCamOverride.pos[0], grenadeLeftCamOverride.pos[1], grenadeLeftCamOverride.pos[2]);
      _tmpLeftEuler.set(grenadeLeftCamOverride.rot[0], grenadeLeftCamOverride.rot[1], grenadeLeftCamOverride.rot[2]);
      _tmpLeftQuat.setFromEuler(_tmpLeftEuler);
      _tmpLeftScale.set(1, 1, 1);
      _tmpLeftCamMat.compose(_tmpLeftPos, _tmpLeftQuat, _tmpLeftScale);
      _tmpLeftParentMat.multiplyMatrices(weaponAnchor.matrix, inspectGroup.matrix).invert();
      _tmpLeftLocalMat.multiplyMatrices(_tmpLeftParentMat, _tmpLeftCamMat);
      _tmpLeftLocalMat.decompose(leftHand.position, leftHand.quaternion, _tmpLeftScale);
      leftHand.visible = grenadeLeftCamOverride.vis;
    }

    // Position melee left guard hand in viewmodel-camera space (independent of right-hand knife spin!),
    // dipping smoothly below screen edge during inspect/draw sweeps just like CS:GO ref BV1Wi4y1874S.
    if (isMelee && wDef?.id && leftHand) {
      const lg = MELEE_LEFT_HAND[wDef.id];
      if (lg) {
        weaponAnchor.updateMatrix();
        inspectGroup.updateMatrix();
        const dip = computeMeleeLeftHandDip(wDef.id, state.meleeFsm);
        const lbX = Math.cos(state.walkPhase + 0.6) * 0.004;
        const lbY = Math.abs(Math.sin(state.walkPhase + 0.6)) * 0.0055;
        _tmpLeftPos.set(
          lg.pos[0] + lbX - dip * 0.06,
          lg.pos[1] - lbY - dip * 0.16,
          lg.pos[2] + dip * 0.04
        );
        _tmpLeftEuler.set(lg.rot[0] - dip * 0.35, lg.rot[1] + dip * 0.14, lg.rot[2]);
        _tmpLeftQuat.setFromEuler(_tmpLeftEuler);
        _tmpLeftScale.set(1, 1, 1);
        _tmpLeftCamMat.compose(_tmpLeftPos, _tmpLeftQuat, _tmpLeftScale);
        _tmpLeftParentMat.multiplyMatrices(weaponAnchor.matrix, inspectGroup.matrix).invert();
        _tmpLeftLocalMat.multiplyMatrices(_tmpLeftParentMat, _tmpLeftCamMat);
        _tmpLeftLocalMat.decompose(leftHand.position, leftHand.quaternion, _tmpLeftScale);
        leftHand.visible = dip < 0.99;
      }
    }

    // 4.5. Articulated 3-Joint Skeletal Finger Choreography (Ring Spins, Palm Fans, Firing-Button Flick, Bolt Knob Grip)
    if (handsRig?.userData?.rightFingers && handsRig?.userData?.leftFingers) {
      applySkeletalFingerAnimations(handsRig.userData, wDef, nowMs, isMelee, rig);
    }

    // 5. Solve Two-Bone Kinematic Arm Chains (Wrist -> Elbow -> Shoulder, zero gaps!)
    if (handsRig && rightHand && leftHand) {
      weaponAnchor.updateMatrix();
      inspectGroup.updateMatrix();
      rightHand.updateMatrix();
      leftHand.updateMatrix();
      _armInvMat.copy(weaponAnchor.matrix).invert();
      _tmpHandMat.multiplyMatrices(inspectGroup.matrix, rightHand.matrix);
      _tmpHandQuat.setFromRotationMatrix(_tmpHandMat);

      const ud = handsRig.userData;
      _tmpWristR.copy(ud.rightWristSocket).applyMatrix4(_tmpHandMat);
      if (anchorCfg.rightShoulder) {
        _tmpShoulder.set(anchorCfg.rightShoulder[0], anchorCfg.rightShoulder[1], anchorCfg.rightShoulder[2]).applyMatrix4(_armInvMat);
      } else {
        _tmpShoulder.copy(_rShoulderCam).applyMatrix4(_armInvMat);
      }
      if (anchorCfg.rightPole) {
        _tmpPole.set(anchorCfg.rightPole[0], anchorCfg.rightPole[1], anchorCfg.rightPole[2]).transformDirection(_armInvMat);
      } else {
        _tmpPole.copy(_rPoleCam).transformDirection(_armInvMat);
      }
      solveTwoBoneArm(ud.rightChain, _tmpWristR, _tmpShoulder, _tmpPole, _tmpHandQuat);

      const leftVis = leftHand.visible;
      if (ud.leftChain.wristCollar) ud.leftChain.wristCollar.visible = leftVis;
      if (ud.leftChain.wristCap) ud.leftChain.wristCap.visible = leftVis;
      ud.leftChain.forearm.visible = leftVis;
      ud.leftChain.elbow.visible = leftVis;
      ud.leftChain.upperArm.visible = leftVis;
      if (leftVis) {
        _tmpHandMat.multiplyMatrices(inspectGroup.matrix, leftHand.matrix);
        _tmpHandQuat.setFromRotationMatrix(_tmpHandMat);
        _tmpWristL.copy(ud.leftWristSocket).applyMatrix4(_tmpHandMat);
        _tmpShoulder.copy(_lShoulderCam).applyMatrix4(_armInvMat);
        _tmpPole.copy(_lPoleCam).transformDirection(_armInvMat);
        solveTwoBoneArm(ud.leftChain, _tmpWristL, _tmpShoulder, _tmpPole, _tmpHandQuat);
      }
    }

    if (muzzleMesh && muzzleLight && rig.muzzlePos) {
      muzzleMesh.position.set(rig.muzzlePos[0], rig.muzzlePos[1], rig.muzzlePos[2]);
      muzzleLight.position.set(rig.muzzlePos[0], rig.muzzlePos[1], rig.muzzlePos[2] + 0.06);
      const showFlash = !isMelee && !isGrenade && nowMs < state.muzzleFlashUntil;
      muzzleMesh.visible = showFlash;
      if (showFlash) muzzleMesh.rotation.z = nowMs * 0.05;
      muzzleLight.intensity = (showFlash && getQualityProfile().muzzleLightEnabled) ? 2.6 : 0;
    }
  }

  function buildStimSyringeRig() {
    if (!THREE) return null;
    const grp = new THREE.Group();
    const tubeMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85 });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 10), glassMat);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.032, 10), tubeMat);
    cap.position.y = 0.072;
    const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.026, 10), tubeMat);
    baseCap.position.y = -0.072;
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.05, 6), metalMat);
    needle.position.y = 0.105;
    const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8), metalMat);
    plunger.position.y = -0.105;
    grp.add(body, cap, baseCap, needle, plunger);
    grp.userData.plunger = plunger;
    return grp;
  }

  function handleBossSoundCue(cue, nowMs = performance.now()) {
    if (!cue || !cue.key || !Number.isFinite(Number(cue.seq))) return false;
    const seqNum = Number(cue.seq);
    if (seqNum <= prevBossSoundSeq) return false;
    prevBossSoundSeq = seqNum;
    const lastPlayed = bossCueLastPlayedAt.get(cue.key) || 0;
    if (nowMs - lastPlayed < 300) return false;
    bossCueLastPlayedAt.set(cue.key, nowMs);
    const vol = cue.key === "boss_overload" || cue.key === "boss_death" ? 0.62 : 0.52;
    fpsAudio.playPveCue(cue.key, vol);
    return true;
  }

  function createPveMobMesh(kind) {
    const root = new THREE.Group();

    const hpGroup = new THREE.Group();
    hpGroup.visible = false;
    const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.12), new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }));
    const hpFillMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.075), hpFillMat);
    hpFill.position.z = 0.01;
    hpGroup.add(hpBg, hpFill);
    root.userData.hpGroup = hpGroup;
    root.userData.hpFill = hpFill;

    if (kind === "mob_drone") {
      // Swept-wing stealth Hunter-Killer Drone w/ twin turbine pods & glowing laser eye
      const hullMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const wingMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
      const bodyGrp = new THREE.Group();
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.88, 6), hullMat);
      nose.rotation.x = -Math.PI / 2;
      const wingMain = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.42), wingMat);
      wingMain.position.set(0, 0.02, 0.12);
      const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.36), hullMat);
      tailL.position.set(-0.28, 0.14, 0.30);
      tailL.rotation.z = 0.35;
      const tailR = tailL.clone();
      tailR.position.x = 0.28;
      tailR.rotation.z = -0.35;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), eyeMat);
      eye.position.set(0, -0.06, -0.38);
      bodyGrp.add(nose, wingMain, tailL, tailR, eye);

      const rotors = [];
      for (const sx of [-0.62, 0.62]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 10), hullMat);
        pod.position.set(sx, 0.06, 0.12);
        const turboRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 12), ringMat);
        turboRing.rotation.x = Math.PI / 2;
        turboRing.position.set(sx, 0.06, 0.12);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.06), ringMat);
        blade.position.set(sx, 0.12, 0.12);
        bodyGrp.add(pod, turboRing, blade);
        rotors.push(blade);
      }
      hpGroup.position.set(0, 0.78, 0);
      root.add(bodyGrp, hpGroup);
      root.userData.bodyGrp = bodyGrp;
      root.userData.rotors = rotors;
      return root;
    }

    const sc = kind === "mob_heavy" ? 1.44 : (kind === "mob_bomber" ? 0.96 : 0.92);
    const fleshCol = kind === "mob_heavy" ? 0x3b2f4a : (kind === "mob_bomber" ? 0x292524 : 0x7f1d1d);
    const trimCol = kind === "mob_heavy" ? 0xf59e0b : (kind === "mob_bomber" ? 0xf97316 : 0xef4444);
    const bioMat = new THREE.MeshLambertMaterial({ color: fleshCol });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const boneMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const slateMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const trimMat = new THREE.MeshLambertMaterial({ color: trimCol });
    const glowMat = new THREE.MeshBasicMaterial({ color: trimCol });

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22 * sc, 0.72 * sc, 0.24 * sc), darkMat);
    legL.position.set(-0.18 * sc, 0.36 * sc, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.22 * sc, 0.72 * sc, 0.24 * sc), darkMat);
    legR.position.set(0.18 * sc, 0.36 * sc, 0);

    const torso = new THREE.Group();
    torso.position.set(0, 0.72 * sc, 0);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.68 * sc, 0.74 * sc, 0.44 * sc), bioMat);
    chest.position.y = 0.38 * sc;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36 * sc, 0.36 * sc, 0.38 * sc), kind === "mob_heavy" ? slateMat : bioMat);
    head.position.set(0, 0.94 * sc, -0.04 * sc);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08 * sc, 0.06 * sc, 0.06 * sc), glowMat);
    eyeL.position.set(-0.08 * sc, 0.96 * sc, -0.22 * sc);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08 * sc;
    torso.add(chest, head, eyeL, eyeR);

    const armL = new THREE.Group();
    armL.position.set(-0.46 * sc, 0.62 * sc, 0);
    const armLM = new THREE.Mesh(new THREE.BoxGeometry(0.20 * sc, 0.60 * sc, 0.22 * sc), bioMat);
    armLM.position.y = -0.28 * sc;
    armL.add(armLM);

    const armR = new THREE.Group();
    armR.position.set(0.46 * sc, 0.62 * sc, 0);
    const armRM = new THREE.Mesh(new THREE.BoxGeometry(0.20 * sc, 0.60 * sc, 0.22 * sc), bioMat);
    armRM.position.y = -0.28 * sc;
    armR.add(armRM);

    if (kind === "mob_rusher") {
      // Bio-Mutant Ripper: hunched hunting posture, dorsal spine spikes, elongated plasma-bone wrist scythes
      torso.rotation.x = 0.26;
      for (let si = 0; si < 3; si++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.07 * sc, 0.26 * sc, 4), boneMat);
        sp.position.set(0, (0.24 + si * 0.20) * sc, 0.26 * sc);
        sp.rotation.x = -0.85;
        torso.add(sp);
      }
      const bladeMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });
      const clawL = new THREE.Mesh(new THREE.ConeGeometry(0.09 * sc, 0.66 * sc, 4), bladeMat);
      clawL.position.set(0, -0.68 * sc, -0.20 * sc);
      clawL.rotation.x = Math.PI + 0.65;
      const clawR = clawL.clone();
      armL.add(clawL);
      armR.add(clawR);
    } else if (kind === "mob_heavy") {
      // Cyber-armored Shield Juggernaut: welded blast-door riot shield on left arm + spiked power mace on right arm
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.96 * sc, 0.26 * sc, 0.48 * sc), darkMat);
      shoulder.position.set(0, 0.68 * sc, 0);
      const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * sc, 0.14 * sc, 0.18 * sc, 8), trimMat);
      mask.rotation.x = Math.PI / 2;
      mask.position.set(0, 0.86 * sc, -0.24 * sc);
      torso.add(shoulder, mask);

      const shieldGrp = new THREE.Group();
      shieldGrp.position.set(0.14 * sc, -0.14 * sc, -0.46 * sc);
      const sPlate = new THREE.Mesh(new THREE.BoxGeometry(0.96 * sc, 1.32 * sc, 0.14 * sc), slateMat);
      const sRimT = new THREE.Mesh(new THREE.BoxGeometry(1.00 * sc, 0.14 * sc, 0.17 * sc), trimMat);
      sRimT.position.y = 0.56 * sc;
      const sRimB = sRimT.clone();
      sRimB.position.y = -0.56 * sc;
      const sWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.58 * sc, 0.30 * sc, 0.18 * sc),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 })
      );
      sWindow.position.y = 0.24 * sc;
      shieldGrp.add(sPlate, sRimT, sRimB, sWindow);
      armL.add(shieldGrp);

      const mace = new THREE.Mesh(new THREE.CylinderGeometry(0.20 * sc, 0.18 * sc, 0.42 * sc, 8), darkMat);
      mace.position.set(0, -0.62 * sc, -0.10 * sc);
      armR.add(mace);
    } else if (kind === "mob_bomber") {
      // Volatile Volatile Reactor Suicide Mutant: twin glowing volatile fuel cells + head hazard strobe + blast radius telegraph
      torso.rotation.x = 0.30;
      const cellMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      const cellCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const kegA = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * sc, 0.18 * sc, 0.60 * sc, 8), cellMat);
      kegA.position.set(-0.18 * sc, 0.46 * sc, 0.28 * sc);
      const kegB = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * sc, 0.18 * sc, 0.60 * sc, 8), cellMat);
      kegB.position.set(0.18 * sc, 0.46 * sc, 0.28 * sc);
      const chestBomb = new THREE.Mesh(new THREE.SphereGeometry(0.24 * sc, 8, 6), cellCoreMat);
      chestBomb.position.set(0, 0.44 * sc, -0.22 * sc);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.20 * sc, 8, 6), cellCoreMat);
      beacon.position.set(0, 1.24 * sc, 0);
      const warnRing = new THREE.Mesh(
        new THREE.RingGeometry(3.3, 3.7, 24),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.58, side: THREE.DoubleSide })
      );
      warnRing.rotation.x = -Math.PI / 2;
      warnRing.position.y = 0.05;
      warnRing.visible = false;
      torso.add(kegA, kegB, chestBomb, beacon);
      root.add(warnRing);
      root.userData.bombMesh = beacon;
      root.userData.warnRing = warnRing;
    }

    torso.add(armL, armR);
    hpGroup.position.set(0, 2.08 * sc, 0);
    const sh = createBlobShadowMesh(0.88 * sc);
    sh.position.y = 0.025;
    root.add(legL, legR, torso, hpGroup, sh);
    root.userData.legL = legL;
    root.userData.legR = legR;
    root.userData.armL = armL;
    root.userData.armR = armR;
    root.userData.torso = torso;
    root.userData.walkPhase = Math.random() * Math.PI * 2;
    return root;
  }

  function syncPveWorldEntities(snap, dt, nowMs) {
    if (!scene || !THREE) return;
    const pve = snap.pve;
    if (!pve) return;
    if (!pveDynamicGroup) {
      pveDynamicGroup = new THREE.Group();
      scene.add(pveDynamicGroup);
    }
    pveDynamicGroup.visible = true;

    // P3 red/orange emergency lighting tint
    if (scene && state.activeMapId === "reactor_core") {
      const targetBg = pve.phase === "p3" || pve.phase === "ending" ? 0x2a0f12 : (pve.phase === "transition" ? 0x102138 : 0x0f172a);
      if (scene.background?.getHex?.() !== targetBg) {
        scene.background.setHex(targetBg);
        if (scene.fog) scene.fog.color.setHex(targetBg);
      }
    }

    // Server-authoritative Boss sound cues with seq deduplication + 300ms per-key debounce
    if (pve.phase === "prep") {
      prevBossSoundSeq = 0;
    }
    if (pve.boss?.soundCue) {
      handleBossSoundCue(pve.boss.soundCue, nowMs);
    } else if (pve.phase !== prevPvePhase) {
      if (pve.phase === "spawn_intro") fpsAudio.playPveCue("boss_spawn", 0.55);
      else if (pve.phase === "ending") fpsAudio.playPveCue("boss_death", 0.62);
    }
    prevPvePhase = pve.phase;
    const curRailCd = (pve.turrets || []).find((t) => t.kind === "railgun")?.cooldownMs || 0;
    if (prevRailgunCd <= 100 && curRailCd > 10000) {
      fpsAudio.playShot("turret_railgun");
    }
    prevRailgunCd = curRailCd;

    // Center high-altitude holographic core & supply station beacons rotation
    if (pveCenterCore) {
      const rotSpd = pve.phase === "p3" ? 2.6 : (pve.phase === "transition" ? 1.8 : 0.9);
      pveCenterCore.crystal.rotation.y += dt * rotSpd;
      pveCenterCore.ringA.rotation.y += dt * rotSpd * 1.3;
      pveCenterCore.ringA.rotation.x += dt * rotSpd * 0.6;
      pveCenterCore.ringB.rotation.z -= dt * rotSpd * 1.1;
      const coreHex = pve.phase === "p3" || pve.phase === "ending" ? 0xef4444 : (pve.phase === "p2" ? 0xf59e0b : (pve.phase === "transition" ? 0xe0f2fe : 0x22d3ee));
      pveCenterCore.coreMat.color.setHex(coreHex);
      pveCenterCore.ringMat.color.setHex(pve.phase === "p3" ? 0xfca5a5 : coreHex);
    }
    for (let i = 0; i < pveSupplyFloaters.length; i++) {
      const f = pveSupplyFloaters[i];
      f.rotation.y += dt * 1.4;
      f.position.y = 2.45 + Math.sin(nowMs * 0.003 + i) * 0.14;
    }

    // Update 3 Turrets yaw/pitch, 6-barrel Gatling spin/heat glow, Railgun sequential coils, and zero-lag self aim tracking
    const me = getSelfPlayer();
    const myTurretId = me?.operatingTurretId || "";
    if (Array.isArray(pve.turrets)) {
      for (const ts of pve.turrets) {
        const node = pveTurretNodes.get(ts.id);
        if (!node) continue;
        const isMine = ts.id === myTurretId;
        node.yawHead.rotation.y = isMine ? state.yaw : (ts.yaw || 0);
        node.pitchBarrel.rotation.x = isMine ? state.pitch : (ts.pitch || 0);
        if (node.shieldPanel?.material) {
          node.shieldPanel.material.opacity = isMine ? 0.05 : 0.22;
        }
        if (node.spinCluster) {
          const isFiring = isMine ? (state.input.shoot && !ts.overheated) : (ts.heat > 5 && !ts.overheated && ts.operatorId);
          node.spinAngle += dt * (isFiring ? 24.0 : (ts.heat > 10 ? 5.0 : 0.35));
          node.spinCluster.rotation.z = node.spinAngle;
        }
        if (node.barrelMat) {
          const hPct = clamp((ts.heat || 0) / 100, 0, 1);
          const hotHex = ts.overheated
            ? (Math.sin(nowMs * 0.02) > 0 ? 0xef4444 : 0x7f1d1d)
            : (hPct > 0.65 ? 0xb45309 : 0x475569);
          node.barrelMat.color.setHex(hotHex);
        }
        if (Array.isArray(node.coilMats)) {
          const litCount = ts.charging ? Math.max(1, Math.ceil((ts.chargePct || 0) * node.coilMats.length)) : 0;
          for (let ci = 0; ci < node.coilMats.length; ci++) {
            if (ts.cooldownMs > 0) {
              node.coilMats[ci].color.setHex(0xef4444);
            } else if (ts.charging) {
              node.coilMats[ci].color.setHex(ci < litCount ? 0xfacc15 : 0x164e63);
            } else {
              node.coilMats[ci].color.setHex(0x22d3ee);
            }
          }
        } else if (node.statusMat) {
          node.statusMat.color.setHex(ts.cooldownMs > 0 ? 0xef4444 : (ts.charging ? 0xfacc15 : 0x22d3ee));
        }
      }
    }

    // Spawn Gate flashing alert lights + barrier curtain
    const alertSet = new Set(Array.isArray(pve.gateAlerts) ? pve.gateAlerts : []);
    pveGateLights.forEach((gateObj, gId) => {
      if (alertSet.has(gId)) {
        const pulse = Math.sin(nowMs * 0.018) > 0;
        gateObj.beaconMat.color.setHex(pulse ? 0xef4444 : 0x991b1b);
        gateObj.curtainMat.color.setHex(pulse ? 0xf97316 : 0xdc2626);
        gateObj.curtainMat.opacity = pulse ? 0.52 : 0.28;
      } else {
        gateObj.beaconMat.color.setHex(0x334155);
        gateObj.curtainMat.color.setHex(0x1e293b);
        gateObj.curtainMat.opacity = 0.16;
      }
    });

    // Circular Boss Elevator Platform & Reactor Shaft Pit Animation
    if (pveCenterElevator) {
      if (pve.phase === "prep") {
        pveCenterElevator.group.position.y = 0.44;
        pveCenterElevator.group.rotation.y = 0;
        pveCenterElevator.aperture.visible = true;
        pveCenterElevator.apertureMat.color.setHex(0x22d3ee);
        pveCenterElevator.apertureMat.opacity = 0.35 + Math.sin(nowMs * 0.004) * 0.15;
        pveCenterElevator.pit.visible = false;
      } else if (pve.phase === "spawn_intro") {
        const introProg = clamp(1 - (pve.boss?.introRemainMs || 0) / 3200, 0, 1);
        const liftT = smoothStep(clamp(introProg / 0.72, 0, 1));
        const elevY = -4.2 + liftT * (0.44 + 4.2);
        pveCenterElevator.group.position.y = elevY;
        pveCenterElevator.group.rotation.y = (1 - liftT) * Math.PI * 0.5;
        pveCenterElevator.aperture.visible = true;
        pveCenterElevator.apertureMat.color.setHex(Math.sin(nowMs * 0.02) > 0 ? 0xf59e0b : 0x22d3ee);
        pveCenterElevator.apertureMat.opacity = 0.85;
        pveCenterElevator.pit.visible = liftT < 0.98;
        if (liftT < 0.95 && nowMs - (pveCenterElevator.lastBurstAt || 0) > 140) {
          pveCenterElevator.lastBurstAt = nowMs;
          spawnVoxelParticles(
            (Math.random() - 0.5) * 3.4,
            0.65,
            (Math.random() - 0.5) * 3.4,
            6,
            { colors: [0x22d3ee, 0xe0f2fe, 0x38bdf8], speed: 3.4, gravity: -1.2, ttl: 480 }
          );
        }
      } else {
        pveCenterElevator.group.position.y = 0.44;
        pveCenterElevator.group.rotation.y = 0;
        pveCenterElevator.aperture.visible = false;
        pveCenterElevator.pit.visible = false;
      }
    }

    // Titan Boss Rig (strictly absent from arena during prep; high-voxel 16-joint 60Hz animator)
    const b = pve.boss;
    const hideBossForPrep = pve.phase === "prep";
    if (b && !hideBossForPrep && (b.hp > 0 || pve.phase === "ending")) {
      if (!pveBossRig && window.Fps3dBossModel?.createFps3dBossRig) {
        pveBossRig = window.Fps3dBossModel.createFps3dBossRig(THREE, {
          onFootstep: (pos) => {
            spawnVoxelParticles(
              pos.x,
              pos.y + 0.12,
              pos.z,
              6,
              { colors: [0x94a3b8, 0x64748b, 0x475569], speed: 2.4, gravity: 4.5, ttl: 380 }
            );
          },
          onDeathBurst: (pos, shardCount = 20) => {
            spawnVoxelParticles(
              pos.x,
              pos.y,
              pos.z,
              shardCount,
              { colors: [0x22d3ee, 0xf97316, 0xfef08a, 0xef4444], speed: 7.5, gravity: 7.5, ttl: 780 }
            );
          }
        });
        pveDynamicGroup.add(pveBossRig.root);
      }
      if (pveBossRig) {
        pveBossRig.update(dt, { ...b, phase: pve.phase });
      }

      if (!pveTelegraphGroup) {
        pveTelegraphGroup = new THREE.Group();
        pveDynamicGroup.add(pveTelegraphGroup);
      }
      disposeGroupChildren(pveTelegraphGroup);
      if (b.skill === "charge_prep") {
        const pulseOp = 0.28 + Math.sin(nowMs * 0.015) * 0.14;
        const path = new THREE.Mesh(
          new THREE.PlaneGeometry(3.4, 24),
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: pulseOp, side: THREE.DoubleSide })
        );
        path.rotation.x = -Math.PI / 2;
        path.rotation.z = b.yaw || 0;
        path.position.set(b.x - Math.sin(b.yaw) * 12, 0.08, b.z - Math.cos(b.yaw) * 12);
        const railEdge = new THREE.Mesh(
          new THREE.PlaneGeometry(3.6, 24),
          new THREE.MeshBasicMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.45, wireframe: true })
        );
        railEdge.rotation.x = -Math.PI / 2;
        railEdge.rotation.z = b.yaw || 0;
        railEdge.position.set(b.x - Math.sin(b.yaw) * 12, 0.10, b.z - Math.cos(b.yaw) * 12);
        pveTelegraphGroup.add(path, railEdge);
      } else if (b.skill === "laser_prep" || b.skill === "laser_fire") {
        const beamLen = 40;
        const isFiring = b.skill === "laser_fire";
        const beamOuter = new THREE.Mesh(
          new THREE.CylinderGeometry(isFiring ? 0.42 : 0.12, isFiring ? 0.42 : 0.12, beamLen, 8),
          new THREE.MeshBasicMaterial({ color: isFiring ? 0xf97316 : 0xef4444, transparent: true, opacity: isFiring ? 0.55 : 0.35 })
        );
        beamOuter.rotation.x = Math.PI / 2;
        beamOuter.rotation.z = -(b.yaw || 0);
        beamOuter.position.set(b.x - Math.sin(b.yaw) * (beamLen * 0.5), b.y + 2.25, b.z - Math.cos(b.yaw) * (beamLen * 0.5));
        pveTelegraphGroup.add(beamOuter);
        if (isFiring) {
          const beamCore = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.16, beamLen, 8),
            new THREE.MeshBasicMaterial({ color: 0xfef08a })
          );
          beamCore.rotation.x = Math.PI / 2;
          beamCore.rotation.z = -(b.yaw || 0);
          beamCore.position.copy(beamOuter.position);
          pveTelegraphGroup.add(beamCore);
        }
      } else if (b.skill === "leap_prep" && b.warnTarget) {
        const outerRing = new THREE.Mesh(
          new THREE.RingGeometry(4.4, 5.0, 28),
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        outerRing.rotation.x = -Math.PI / 2;
        outerRing.position.set(b.warnTarget.x, (b.warnTarget.y || 4.0) + 0.06, b.warnTarget.z);
        const pulseScale = ((nowMs % 900) / 900);
        const innerDisk = new THREE.Mesh(
          new THREE.CircleGeometry(Math.max(0.2, 4.6 * pulseScale), 24),
          new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
        );
        innerDisk.rotation.x = -Math.PI / 2;
        innerDisk.position.set(b.warnTarget.x, (b.warnTarget.y || 4.0) + 0.05, b.warnTarget.z);
        pveTelegraphGroup.add(outerRing, innerDisk);
      } else if (b.skill === "overload_pulse") {
        const pulseR = 2.0 + ((nowMs % 1200) / 1200) * 18.0;
        const pulseRing = new THREE.Mesh(
          new THREE.RingGeometry(pulseR - 0.45, pulseR, 32),
          new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
        );
        pulseRing.rotation.x = -Math.PI / 2;
        pulseRing.position.set(b.x, b.y + 0.12, b.z);
        pveTelegraphGroup.add(pulseRing);
      }
    } else if (pveBossRig) {
      pveBossRig.root.visible = false;
      if (pveTelegraphGroup) disposeGroupChildren(pveTelegraphGroup);
    }

    // Mobs sync + articulated stride, rotor spin, bomber detonation warning & overhead HP bars
    const seenMobs = new Set();
    if (Array.isArray(pve.mobs)) {
      for (const m of pve.mobs) {
        const [id, kind, mx, my, mz, myaw, mhp, mmaxHp, priming] = m;
        seenMobs.add(id);
        let mesh = pveMobMeshes.get(id);
        if (!mesh || mesh.userData.kind !== kind) {
          if (mesh) pveDynamicGroup.remove(mesh);
          mesh = createPveMobMesh(kind);
          mesh.userData.kind = kind;
          pveDynamicGroup.add(mesh);
          pveMobMeshes.set(id, mesh);
        }
        const prev = mesh.userData.lastPos;
        const moveStep = prev ? Math.hypot(mx - prev.x, mz - prev.z) : 0;
        mesh.userData.lastPos = { x: mx, z: mz };
        mesh.position.set(mx, my, mz);
        mesh.rotation.y = myaw || 0;

        if (kind === "mob_drone") {
          if (mesh.userData.bodyGrp) {
            mesh.userData.bodyGrp.position.y = Math.sin(nowMs * 0.005 + id) * 0.14;
          }
          if (Array.isArray(mesh.userData.rotors)) {
            for (const r of mesh.userData.rotors) r.rotation.y += dt * 22.0;
          }
        } else {
          if (moveStep > 0.005 && mesh.userData.legL && mesh.userData.legR) {
            mesh.userData.walkPhase += moveStep * (kind === "mob_heavy" ? 2.4 : 4.0);
            const ws = Math.sin(mesh.userData.walkPhase);
            mesh.userData.legL.rotation.x = ws * 0.55;
            mesh.userData.legR.rotation.x = -ws * 0.55;
            if (mesh.userData.armR) mesh.userData.armR.rotation.x = -ws * 0.45;
            if (mesh.userData.armL && kind !== "mob_heavy") mesh.userData.armL.rotation.x = ws * 0.45;
          }
          if (mesh.userData.bombMesh) {
            const pulse = priming ? 1 + Math.sin(nowMs * 0.035) * 0.42 : 1;
            mesh.userData.bombMesh.scale.setScalar(pulse);
            mesh.userData.bombMesh.material.color.setHex(priming && Math.sin(nowMs * 0.035) > 0 ? 0xef4444 : 0xfacc15);
            if (mesh.userData.warnRing) mesh.userData.warnRing.visible = Boolean(priming);
          }
        }

        if (mesh.userData.hpGroup && mesh.userData.hpFill && mmaxHp > 0) {
          const pct = clamp(mhp / mmaxHp, 0, 1);
          mesh.userData.hpGroup.visible = pct < 0.999 && pct > 0;
          if (mesh.userData.hpGroup.visible) {
            mesh.userData.hpFill.scale.x = Math.max(0.05, pct);
            mesh.userData.hpFill.position.x = -0.43 * (1 - pct);
            if (camera) mesh.userData.hpGroup.lookAt(camera.position);
          }
        }
      }
    }
    for (const [id, mesh] of pveMobMeshes.entries()) {
      if (!seenMobs.has(id)) {
        pveDynamicGroup.remove(mesh);
        pveMobMeshes.delete(id);
      }
    }

    // Drone Orbs & MGL Projectiles
    const seenOrbs = new Set();
    for (const o of pve.orbs || []) {
      const [id, ox, oy, oz] = o;
      seenOrbs.add(id);
      let om = pveOrbMeshes.get(id);
      if (!om) {
        om = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf87171 }));
        pveDynamicGroup.add(om);
        pveOrbMeshes.set(id, om);
      }
      om.position.set(ox, oy, oz);
    }
    for (const [id, om] of pveOrbMeshes.entries()) {
      if (!seenOrbs.has(id)) {
        pveDynamicGroup.remove(om);
        pveOrbMeshes.delete(id);
      }
    }

    const seenProjs = new Set();
    for (const pr of pve.projectiles || []) {
      const [id, px, py, pz] = pr;
      seenProjs.add(id);
      let pm = pveProjMeshes.get(id);
      if (!pm) {
        pm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
        pveDynamicGroup.add(pm);
        pveProjMeshes.set(id, pm);
      }
      pm.position.set(px, py, pz);
    }
    for (const [id, pm] of pveProjMeshes.entries()) {
      if (!seenProjs.has(id)) {
        pveDynamicGroup.remove(pm);
        pveProjMeshes.delete(id);
      }
    }

    // Project 3D downed teammate rescue markers onto HUD
    if (ui.pveMarkers && playfield && camera) {
      const w = playfield.clientWidth || 1;
      const h = playfield.clientHeight || 1;
      const downedMap = new Map((pve.downed || []).map((d) => [d.userId, d]));
      const activeIds = new Set();
      for (const pl of snap.players || []) {
        if (!pl.downed || pl.userId === state.selfUserId) continue;
        activeIds.add(pl.userId);
        let el = pveMarkerEls.get(pl.userId);
        if (!el) {
          el = document.createElement("div");
          el.className = "fps3d-pve-revive-marker";
          ui.pveMarkers.appendChild(el);
          pveMarkerEls.set(pl.userId, el);
        }
        const v = new THREE.Vector3(pl.x, pl.y + 1.45, pl.z).project(camera);
        if (v.z > 1 || v.z < -1) {
          el.style.display = "none";
        } else {
          const sx = clamp((v.x * 0.5 + 0.5) * w, 28, w - 28);
          const sy = clamp((-v.y * 0.5 + 0.5) * h, 28, h - 28);
          const dInfo = downedMap.get(pl.userId);
          const sec = dInfo ? (dInfo.remainMs / 1000).toFixed(1) : "18.0";
          el.style.display = "flex";
          el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
          el.textContent = `+ 救援 ${pl.username} (${sec}s)`;
        }
      }
      for (const [uid, el] of pveMarkerEls.entries()) {
        if (!activeIds.has(uid)) {
          el.remove();
          pveMarkerEls.delete(uid);
        }
      }
    }
  }

  function renderFrame(nowMs) {
    state.renderFrameId = requestAnimationFrame(renderFrame);
    if (!state.isOpen || !renderer || !scene || !camera) return;

    const dt = state.lastFrameTime ? Math.min(0.05, (nowMs - state.lastFrameTime) / 1000) : 0.016;
    state.lastFrameTime = nowMs;

    if (state.joined && !state.buyOpen && state.pixelRatioScale > 0.74) {
      if (dt > 0.026) {
        state.perfOverloadFrames += 2;
        if (state.perfOverloadFrames >= 40) {
          state.perfOverloadFrames = 0;
          state.pixelRatioScale = state.pixelRatioScale > 1.05 ? 1.0 : (state.pixelRatioScale > 0.86 ? 0.85 : 0.72);
          renderer.setPixelRatio(state.pixelRatioScale);
          resizeRenderer();
        }
      } else if (dt < 0.020 && state.perfOverloadFrames > 0) {
        state.perfOverloadFrames = Math.max(0, state.perfOverloadFrames - 1);
      }
    }

    const lookSpeed = state.adsLevel > 0 ? 1.15 : 2.1;
    if (state.input.lookLeft) state.yaw += lookSpeed * dt;
    if (state.input.lookRight) state.yaw -= lookSpeed * dt;
    if (state.input.lookUp) state.pitch = clamp(state.pitch + lookSpeed * 0.7 * dt, -1.45, 1.45);
    if (state.input.lookDown) state.pitch = clamp(state.pitch - lookSpeed * 0.7 * dt, -1.45, 1.45);

    stepLocalPrediction(dt);

    const me = getSelfPlayer();
    const wDef = SHARED?.WEAPONS[state.activeWeaponId] || SHARED?.WEAPONS.ak47;
    if (me) updateHandsTeamStyle(me.team);

    // Full-auto client shot cadence (strictly separate turret vs handheld firearm feedback; uses state.snapshot safely)
    if (state.joined && me && me.alive && !me.downed && state.input.shoot) {
      if (me.operatingTurretId) {
        const ts = state.snapshot?.pve?.turrets?.find((t) => t.id === me.operatingTurretId);
        if (ts?.kind === "gatling" && !ts.overheated && nowMs >= state.nextClientShotAt) {
          state.nextClientShotAt = nowMs + 75;
          fpsAudio.playShot("turret_gatling");
        }
      } else if (wDef?.auto && !isCurrentlyReloading(me) && me.ammo > 0 && nowMs >= state.nextClientShotAt) {
        triggerClientShotFeedback(nowMs);
      }
    }

    // Flashbang whiteout fade (>= 2.0s full blind hold then smooth recovery)
    if (ui.flashOverlay) {
      if (nowMs < state.flashUntil) {
        const total = Math.max(100, state.flashUntil - state.flashStartedAt);
        const rem = (state.flashUntil - nowMs) / total;
        const holdFactor = rem > 0.38 ? 1.0 : smoothStep(rem / 0.38);
        const alpha = clamp(holdFactor * state.flashIntensity, 0, 1);
        ui.flashOverlay.style.opacity = alpha.toFixed(3);
      } else if (ui.flashOverlay.style.opacity !== "0") {
        ui.flashOverlay.style.opacity = "0";
      }
    }

    // Hurt vignette fade & live-rotating directional damage indicators
    if (ui.hurtVignette) {
      if (nowMs < state.hurtFlashUntil) {
        const total = Math.max(120, state.hurtFlashUntil - state.hurtFlashStartedAt);
        const rem = clamp((state.hurtFlashUntil - nowMs) / total, 0, 1);
        ui.hurtVignette.style.opacity = (rem * state.hurtFlashIntensity).toFixed(3);
      } else if (ui.hurtVignette.style.opacity !== "0") {
        ui.hurtVignette.style.opacity = "0";
      }
    }
    if (state.damageIndicators.length > 0) {
      for (let i = state.damageIndicators.length - 1; i >= 0; i--) {
        const ind = state.damageIndicators[i];
        if (nowMs >= ind.expiresAt) {
          ind.el.remove();
          state.damageIndicators.splice(i, 1);
          continue;
        }
        const rem = clamp((ind.expiresAt - nowMs) / Math.max(1, ind.expiresAt - ind.createdAt), 0, 1);
        ind.el.style.opacity = rem.toFixed(3);
        if (ind.hasDirection) {
          const dx = ind.sourceX - state.localPos.x;
          const dz = ind.sourceZ - state.localPos.z;
          const fwd = dx * (-Math.sin(state.yaw)) + dz * (-Math.cos(state.yaw));
          const right = dx * Math.cos(state.yaw) + dz * (-Math.sin(state.yaw));
          const deg = Math.atan2(right, fwd) * (180 / Math.PI);
          ind.el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        }
      }
    }

    const decay = Math.exp(-dt * 12);
    state.recoilVisual = Math.max(0, state.recoilVisual - dt * 5.8);
    state.boltKick = Math.max(0, state.boltKick - dt * 10);
    state.boltCycleAnim = Math.max(0, state.boltCycleAnim - dt * 1.1);
    state.recoilPitchKick *= decay;
    state.recoilYawKick *= decay;
    state.recoilRollKick *= decay;
    state.recoilLatKick *= decay;

    const isRoundEnded = Boolean(state.snapshot && state.snapshot.status === "ended");
    const isPveDefeatCam = Boolean(isRoundEnded && state.snapshot?.mode === "pve_boss" && !state.snapshot?.pve?.victory);
    let targetFov = 75;
    if (isPveDefeatCam) {
      targetFov = 52;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
        if (viewmodelCamera) {
          viewmodelCamera.fov = targetFov;
          viewmodelCamera.updateProjectionMatrix();
        }
      }
      state.endLineupAnimSec += dt;
      const bossSnap = state.snapshot?.pve?.boss;
      const bx = Number(bossSnap?.x || 0);
      const by = Number(bossSnap?.y || 0.44);
      const bz = Number(bossSnap?.z || 0);
      const orbitAng = state.endLineupAnimSec * 0.22;
      camera.position.set(
        clamp(bx + Math.sin(orbitAng) * 12.5, -24, 24),
        by + 3.4,
        clamp(bz + Math.cos(orbitAng) * 12.5, -24, 24)
      );
      camera.lookAt(bx, by + 2.1, bz);
      camera.rotation.z = 0;
      camera.updateMatrixWorld();
    } else if (isRoundEnded && state.endLineupEntries.length > 0) {
      targetFov = 44;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
        if (viewmodelCamera) {
          viewmodelCamera.fov = targetFov;
          viewmodelCamera.updateProjectionMatrix();
        }
      }
      updateEndLineupFrame(dt);
    } else {
      if (state.joined && me && me.alive) {
        if (me.operatingTurretId && state.activeMode === "pve_boss") {
          // Over-the-gunner-shoulder view behind turret controls so operator sees the entire turret & battlefield clearly (never inside barrel!)
          const behind = 1.05;
          const camX = state.localPos.x + Math.sin(state.yaw) * behind;
          const camZ = state.localPos.z + Math.cos(state.yaw) * behind;
          camera.position.set(camX, state.localPos.y + 1.90, camZ);
          camera.rotation.y = state.yaw + state.recoilYawKick * 0.4;
          camera.rotation.x = clamp(state.pitch + state.recoilPitchKick * 0.4, -1.48, 1.48);
          camera.rotation.z = 0;
        } else {
          const eyeH = me.downed ? 0.72 : (state.input.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT);
          camera.position.set(state.localPos.x, state.localPos.y + eyeH, state.localPos.z);
          camera.rotation.y = state.yaw + state.recoilYawKick;
          camera.rotation.x = clamp(state.pitch + state.recoilPitchKick, -1.48, 1.48);
          camera.rotation.z = state.recoilRollKick;
        }
      } else if (state.joined && me && !me.alive && state.activeMode === "demolition" && !isRoundEnded) {
        const spec = getSpectateTeammate(state.snapshot, me);
        if (spec) {
          const sy = Number(spec.yaw || 0);
          const sp = Number(spec.pitch || 0);
          const back = 1.65;
          const right = 0.38;
          const camH = (spec.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT) + 0.28;
          const rawX = spec.x + Math.sin(sy) * back + Math.cos(sy) * right;
          const rawZ = spec.z + Math.cos(sy) * back - Math.sin(sy) * right;
          const safeCam = SHARED.resolveHorizontalCollisions(rawX, spec.y, rawZ, 0.25, 1.5, state.activeMapId);
          camera.position.set(safeCam.x, spec.y + camH, safeCam.z);
          camera.rotation.y = sy;
          camera.rotation.x = clamp(sp * 0.85 - 0.08, -1.42, 1.42);
          camera.rotation.z = 0;
        } else {
          const angle = nowMs * 0.00022;
          camera.position.set(Math.sin(angle) * 24, 15, Math.cos(angle) * 24);
          camera.lookAt(0, 1.5, -6);
          camera.rotation.z = 0;
        }
      } else {
        const angle = nowMs * 0.00018;
        if (state.activeMapId === "inferno") {
          camera.position.set(8 + Math.sin(angle) * 34, 22, -2 + Math.cos(angle) * 34);
          camera.lookAt(6, 2.0, -4);
        } else {
          camera.position.set(Math.sin(angle) * 26, 15, Math.cos(angle) * 26);
          camera.lookAt(0, 1.5, -5);
        }
        camera.rotation.z = 0;
      }

      const adsTarget = state.adsLevel > 0 ? 1 : 0;
      state.adsBlend += (adsTarget - state.adsBlend) * Math.min(1, dt * 14);

      if (me && me.alive && state.adsLevel > 0 && wDef && wDef.adsFovs) {
        targetFov = wDef.adsFovs[Math.min(state.adsLevel - 1, wDef.adsFovs.length - 1)] || 56;
      }
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 15);
        camera.updateProjectionMatrix();
        if (viewmodelCamera) {
          viewmodelCamera.fov = camera.fov;
          viewmodelCamera.updateProjectionMatrix();
        }
      }
    }

    if (weaponAnchor) {
      const isScoped = Boolean(wDef?.adsType === "scope" && state.adsLevel > 0);
      const stimPct = state.activeMode === "pve_boss"
        ? (me?.stimChannelPct || (nowMs < (state.localStimUntil || 0) ? clamp(1 - (state.localStimUntil - nowMs) / 1200, 0.01, 1) : 0))
        : 0;
      const isStimInjecting = Boolean(!isRoundEnded && state.joined && me && me.alive && !me.downed && !me.operatingTurretId && stimPct > 0);
      if (inspectGroup) inspectGroup.visible = !isStimInjecting;
      if (handsRig?.userData?.armLimbsGroup) handsRig.userData.armLimbsGroup.visible = !isStimInjecting;
      if (stimSyringeGroup) {
        stimSyringeGroup.visible = isStimInjecting;
        if (isStimInjecting) {
          const raiseT = smoothStep(Math.min(1, stimPct / 0.28));
          const plungeT = clamp((stimPct - 0.28) / 0.72, 0, 1);
          stimSyringeGroup.position.set(
            0.22 - raiseT * 0.05,
            -0.34 + raiseT * 0.16,
            -0.36 + raiseT * 0.06
          );
          stimSyringeGroup.rotation.set(0.32 - raiseT * 0.55, 0.22, 0.42);
          if (stimSyringeGroup.userData.plunger) {
            stimSyringeGroup.userData.plunger.position.y = -0.105 + plungeT * 0.036;
          }
        }
      }
      weaponAnchor.visible = Boolean(
        !isRoundEnded && state.joined && me && me.alive && (!isScoped || isStimInjecting) && !me.operatingTurretId && !me.downed
      );
      if (weaponAnchor.visible && !isStimInjecting) {
        const rig = hudCache.visibleWeaponId === state.activeWeaponId
          ? weaponRigs.get(state.activeWeaponId)
          : syncActiveViewmodelWeapon(state.activeWeaponId);
        animateViewmodel(rig, wDef, me, nowMs, dt);
      } else {
        updateBladeTrail(null, false, dt);
      }
    }

    // Remote Players (Timed snapshot interpolation buffer, yaw/pitch lerp, cached ground Y)
    const snap = state.snapshot;
    const interpWindow = getFps3dInterpolationWindow(nowMs);
    const renderSnap = interpWindow ? interpWindow.to : snap;
    const fromMap = interpWindow?.from?._playersById || null;
    const alpha = interpWindow ? interpWindow.alpha : 1;

    frameSeenIds.clear();
    if (renderSnap && Array.isArray(renderSnap.players)) {
      for (let i = 0; i < renderSnap.players.length; i++) {
        const p = renderSnap.players[i];
        if (p.userId === state.selfUserId) continue;
        frameSeenIds.add(p.userId);
        let mesh = remotePlayerMeshes.get(p.userId);
        if (!mesh || mesh.userData.team !== p.team) {
          if (mesh) disposeRemotePlayerMesh(mesh);
          mesh = createRemotePlayerMesh(p);
          remotePlayerMeshes.set(p.userId, mesh);
        }
        if (!p.alive) {
          mesh.visible = false;
          if (mesh.userData.shadowMesh) mesh.userData.shadowMesh.visible = false;
          continue;
        }
        mesh.visible = true;

        const prev = fromMap ? fromMap.get(p.userId) : null;
        const canInterp = prev && prev.alive && Math.abs(p.x - prev.x) < 6 && Math.abs(p.z - prev.z) < 6;
        const ix = canInterp ? prev.x + (p.x - prev.x) * alpha : p.x;
        const iy = canInterp ? prev.y + (p.y - prev.y) * alpha : p.y;
        const iz = canInterp ? prev.z + (p.z - prev.z) * alpha : p.z;
        const iyaw = canInterp ? lerpAngle(prev.yaw || 0, p.yaw || 0, alpha) : p.yaw;
        const ipitch = canInterp ? (prev.pitch || 0) + ((p.pitch || 0) - (prev.pitch || 0)) * alpha : (p.pitch || 0);

        const moveDist = Math.hypot(ix - mesh.userData.lastX, iz - mesh.userData.lastZ);
        mesh.userData.lastX = ix;
        mesh.userData.lastZ = iz;
        if (moveDist > 0.004) {
          mesh.userData.stridePhase += moveDist * 3.6;
        } else {
          mesh.userData.stridePhase *= 0.85;
        }
        const legSwing = Math.sin(mesh.userData.stridePhase) * 0.55;
        mesh.userData.leftLeg.rotation.x = legSwing;
        mesh.userData.rightLeg.rotation.x = -legSwing;
        mesh.userData.upperBody.rotation.x = clamp(ipitch * 0.45, -0.5, 0.5);

        mesh.position.set(ix, iy, iz);
        mesh.rotation.y = iyaw;
        const targetScaleY = p.crouch ? 0.72 : 1.0;
        mesh.scale.y += (targetScaleY - mesh.scale.y) * Math.min(1, dt * 16);

        const sm = mesh.userData.shadowMesh;
        if (sm && SHARED) {
          const ud = mesh.userData;
          if (
            !Number.isFinite(ud.shadowLastX) ||
            Math.abs(ix - ud.shadowLastX) > 0.025 ||
            Math.abs(iy - ud.shadowLastY) > 0.025 ||
            Math.abs(iz - ud.shadowLastZ) > 0.025
          ) {
            ud.shadowLastX = ix;
            ud.shadowLastY = iy;
            ud.shadowLastZ = iz;
            ud.cachedGroundY = SHARED.getSupportingGroundY(ix, iy + 0.25, iz, SHARED.PLAYER_RADIUS, state.activeMapId);
          }
          const groundY = ud.cachedGroundY;
          const heightAbove = Math.max(0, iy - groundY);
          const sScale = clamp(1 - heightAbove * 0.16, 0.48, 1.0) * (p.crouch ? 1.06 : 0.94);
          sm.position.set(ix, groundY + 0.025, iz);
          sm.scale.set(sScale, 1, sScale);
          sm.visible = true;
        }

        syncRemoteWeaponVisual(mesh, p.weaponId || "ak47", p.skinId || "default", p.skinWear || "FN");
      }
    }
    for (const [uid, mesh] of remotePlayerMeshes.entries()) {
      if (!frameSeenIds.has(uid)) {
        disposeRemotePlayerMesh(mesh);
        remotePlayerMeshes.delete(uid);
      }
    }

    // Active Thrown Voxel Grenade Projectiles (shared geometry/materials + underfoot blob shadow)
    frameSeenGrenades.clear();
    if (snap && Array.isArray(snap.grenades)) {
      if (!sharedGrenadeGeo) {
        sharedGrenadeGeo = new THREE.BoxGeometry(0.18, 0.22, 0.18);
        sharedGrenadeCapGeo = new THREE.BoxGeometry(0.1, 0.08, 0.1);
        sharedGrenadeCapMat = new THREE.MeshLambertMaterial({ color: 0x9aa3af });
      }
      for (let i = 0; i < snap.grenades.length; i++) {
        const g = snap.grenades[i];
        frameSeenGrenades.add(g.id);
        let gm = grenadeMeshes.get(g.id);
        if (!gm) {
          let bodyMat = grenadeMatByKind.get(g.kind);
          if (!bodyMat) {
            if (g.kind === "molotov") {
              bodyMat = new THREE.MeshPhongMaterial({ color: 0xd97706, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.78 });
            } else {
              const color = g.kind === "hegrenade" ? 0x4d7c0f : (g.kind === "flashbang" ? 0xe2e8f0 : 0x64748b);
              bodyMat = new THREE.MeshLambertMaterial({ color });
            }
            grenadeMatByKind.set(g.kind, bodyMat);
          }
          gm = new THREE.Mesh(sharedGrenadeGeo, bodyMat);
          const cap = new THREE.Mesh(sharedGrenadeCapGeo, sharedGrenadeCapMat);
          cap.position.y = 0.14;
          gm.add(cap);
          if (g.kind === "molotov") {
            const pFlame = new THREE.Mesh(
              new THREE.BoxGeometry(0.11, 0.16, 0.11),
              new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.92 })
            );
            pFlame.position.y = 0.24;
            gm.add(pFlame);
          }
          const gShadow = createBlobShadowMesh(0.36);
          gm.userData.shadowMesh = gShadow;
          scene.add(gm);
          scene.add(gShadow);
          grenadeMeshes.set(g.id, gm);
        }
        gm.position.set(g.x, g.y, g.z);
        gm.rotation.x += dt * 9;
        gm.rotation.z += dt * 7;
        if (gm.userData.shadowMesh && SHARED) {
          const gGround = SHARED.getSupportingGroundY(g.x, g.y + 0.25, g.z, 0.16, state.activeMapId);
          const gScale = clamp(0.42 - Math.max(0, g.y - gGround) * 0.06, 0.18, 0.42);
          gm.userData.shadowMesh.position.set(g.x, gGround + 0.025, g.z);
          gm.userData.shadowMesh.scale.set(gScale, 1, gScale);
        }
      }
    }
    for (const [gid, gm] of grenadeMeshes.entries()) {
      if (!frameSeenGrenades.has(gid)) {
        scene.remove(gm);
        if (gm.userData?.shadowMesh) scene.remove(gm.userData.shadowMesh);
        grenadeMeshes.delete(gid);
      }
    }

    // Active Volumetric 3D Voxel Smoke Clouds (CS-style dense core + billowing plumes)
    frameSeenSmokes.clear();
    let maxSmokeBlind = 0;
    const camX = camera ? camera.position.x : state.localPos.x;
    const camY = camera ? camera.position.y : (state.localPos.y + (SHARED?.EYE_HEIGHT || 1.6));
    const camZ = camera ? camera.position.z : state.localPos.z;
    if (snap && Array.isArray(snap.smokes)) {
      for (let i = 0; i < snap.smokes.length; i++) {
        const s = snap.smokes[i];
        frameSeenSmokes.add(s.id);
        let sm = smokeCloudMeshes.get(s.id);
        if (!sm) {
          sm = createSmokeCloudMesh(s);
          smokeCloudMeshes.set(s.id, sm);
        }
        const radius = Math.max(2.0, Number(s.radius) || sm.userData.radius || 6.4);
        sm.userData.radius = radius;
        const ageSec = Math.max(0, (nowMs - sm.userData.createdAt) / 1000);
        const bloomT = clamp(ageSec / 0.55, 0, 1);
        const grow = 0.22 + 0.78 * (1 - Math.pow(1 - bloomT, 3));
        const fadeOut = s.remainingMs < 2600 ? clamp(s.remainingMs / 2600, 0, 1) : 1;
        const activeRadius = radius * grow;
        sm.scale.setScalar(activeRadius);
        sm.rotation.y += dt * 0.055;
        if (sm.userData.outerMesh) {
          sm.userData.outerMesh.rotation.y -= dt * 0.08;
        }
        const coreMat = sm.userData.coreMat;
        const outerMat = sm.userData.outerMat;
        if (coreMat) {
          const wantDepth = fadeOut >= 0.92;
          if (coreMat.depthWrite !== wantDepth) coreMat.depthWrite = wantDepth;
          coreMat.opacity = 0.99 * fadeOut;
        }
        if (outerMat) {
          outerMat.opacity = 0.94 * fadeOut;
        }

        const dx = camX - s.x;
        const dz = camZ - s.z;
        const horizDist = Math.hypot(dx, dz);
        if (
          horizDist <= activeRadius * 0.96 &&
          camY >= s.y - 0.6 &&
          camY <= s.y + activeRadius * 0.82
        ) {
          const dNorm = horizDist / Math.max(0.5, activeRadius);
          const edgeFactor = dNorm <= 0.55 ? 1.0 : smoothStep(clamp(1 - (dNorm - 0.55) / 0.41, 0, 1));
          const blind = clamp(0.97 * edgeFactor * fadeOut, 0, 0.97);
          if (blind > maxSmokeBlind) maxSmokeBlind = blind;
        }
      }
    }
    if (ui.smokeOverlay) {
      const targetStr = maxSmokeBlind > 0.005 ? maxSmokeBlind.toFixed(3) : "0";
      if (ui.smokeOverlay.style.opacity !== targetStr) {
        ui.smokeOverlay.style.opacity = targetStr;
      }
    }
    for (const [sid, sm] of smokeCloudMeshes.entries()) {
      if (!frameSeenSmokes.has(sid)) {
        scene.remove(sm);
        if (sm.userData?.coreMat) sm.userData.coreMat.dispose();
        if (sm.userData?.outerMat) sm.userData.outerMat.dispose();
        smokeCloudMeshes.delete(sid);
      }
    }

    // Active Ground Molotov Fire Patches + Heat Vignette
    frameSeenFires.clear();
    let maxFireHeat = 0;
    if (snap && Array.isArray(snap.fires)) {
      for (let i = 0; i < snap.fires.length; i++) {
        const f = snap.fires[i];
        frameSeenFires.add(f.id);
        let fm = firePatchMeshes.get(f.id);
        if (!fm) {
          fm = createFirePatchMesh(f);
          firePatchMeshes.set(f.id, fm);
        }
        const radius = Math.max(1.5, Number(f.radius) || fm.userData.radius || 3.6);
        const ageSec = Math.max(0, (nowMs - fm.userData.createdAt) / 1000);
        const grow = clamp(ageSec / 0.3, 0.25, 1);
        const fade = f.remainingMs < 700 ? clamp(f.remainingMs / 700, 0, 1) : 1;
        const flicker = 0.85 + 0.28 * Math.sin(nowMs * 0.022 + i * 2.1);
        fm.scale.set(radius * grow, radius * grow * 0.65 * (0.9 + 0.2 * flicker), radius * grow);
        if (fm.userData.outerMesh) fm.userData.outerMesh.rotation.y += dt * 1.4;
        if (fm.userData.innerMesh) fm.userData.innerMesh.rotation.y -= dt * 2.1;
        if (fm.userData.scorchMat) fm.userData.scorchMat.opacity = 0.72 * fade;
        if (fm.userData.outerMat) fm.userData.outerMat.opacity = (0.78 + 0.14 * flicker) * fade;
        if (fm.userData.innerMat) fm.userData.innerMat.opacity = (0.85 + 0.12 * flicker) * fade;

        if (
          Math.hypot(camX - f.x, camZ - f.z) <= radius * 1.05 &&
          camY >= f.y - 0.5 &&
          camY <= f.y + 2.8
        ) {
          const heat = clamp((0.68 + 0.18 * Math.sin(nowMs * 0.018)) * fade, 0, 0.9);
          if (heat > maxFireHeat) maxFireHeat = heat;
        }
      }
    }
    if (ui.fireOverlay) {
      const fStr = maxFireHeat > 0.005 ? maxFireHeat.toFixed(3) : "0";
      if (ui.fireOverlay.style.opacity !== fStr) {
        ui.fireOverlay.style.opacity = fStr;
      }
    }
    for (const [fid, fm] of firePatchMeshes.entries()) {
      if (!frameSeenFires.has(fid)) {
        scene.remove(fm);
        if (fm.userData?.scorchMat) fm.userData.scorchMat.dispose();
        if (fm.userData?.outerMat) fm.userData.outerMat.dispose();
        if (fm.userData?.innerMat) fm.userData.innerMat.dispose();
        firePatchMeshes.delete(fid);
      }
    }

    syncDemoWorldProps(snap, nowMs);

    // Voxel Explosion & Flash Shock-Cubes (pooled meshes & materials)
    for (let i = explosionEffects.length - 1; i >= 0; i--) {
      const fx = explosionEffects[i];
      const t = (nowMs - fx.startedAt) / fx.duration;
      if (t >= 1) {
        fx.mesh.visible = false;
        shockBoxPool.push(fx.mesh);
        if (fx.light) fx.light.intensity = 0;
        explosionEffects.splice(i, 1);
      } else {
        const sc = fx.baseScale * (1 + t * fx.maxScale);
        fx.mesh.scale.setScalar(sc);
        fx.mesh.material.opacity = 1 - t;
        if (fx.light) fx.light.intensity = (1 - t) * fx.peakIntensity;
      }
    }

    // Pooled Voxel Pixel Particle Cubes
    for (let i = activeParticles.length - 1; i >= 0; i--) {
      const pt = activeParticles[i];
      if (nowMs >= pt.expiresAt) {
        recycleParticle(pt);
        activeParticles.splice(i, 1);
      } else {
        pt.vel.y -= pt.gravity * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        if (pt.mesh.position.y < 0.03) {
          pt.mesh.position.y = 0.03;
          pt.vel.y = Math.abs(pt.vel.y) * 0.32;
          pt.vel.x *= 0.72;
          pt.vel.z *= 0.72;
        }
        pt.mesh.rotation.x += dt * 10;
        pt.mesh.rotation.y += dt * 8;
        const life = clamp((pt.expiresAt - nowMs) / Math.max(1, pt.expiresAt - pt.startedAt), 0.08, 1);
        pt.mesh.scale.setScalar(pt.baseSize * life);
      }
    }

    // Pooled Spinning Voxel Shell Casings & Short-Lived Tracer Bolts
    for (let i = activeCasings.length - 1; i >= 0; i--) {
      const cs = activeCasings[i];
      if (nowMs >= cs.expiresAt) {
        recycleCasing(cs);
        activeCasings.splice(i, 1);
      } else {
        cs.vel.y -= 9.8 * dt;
        cs.mesh.position.addScaledVector(cs.vel, dt);
        if (cs.mesh.position.y < 0.02) {
          cs.mesh.position.y = 0.02;
          cs.vel.y = Math.abs(cs.vel.y) * 0.35;
          cs.vel.x *= 0.7;
          cs.vel.z *= 0.7;
        }
        cs.mesh.rotation.x += cs.spin.x * dt;
        cs.mesh.rotation.y += cs.spin.y * dt;
        cs.mesh.rotation.z += cs.spin.z * dt;
      }
    }
    for (let i = activeTracers.length - 1; i >= 0; i--) {
      const tr = activeTracers[i];
      if (nowMs >= tr.expiresAt) {
        recycleTracer(tr);
        activeTracers.splice(i, 1);
      } else {
        tr.mesh.material.opacity = clamp((tr.expiresAt - nowMs) / tr.totalMs, 0, 1);
      }
    }

    if (snap && snap.mode === "pve_boss" && snap.pve) {
      syncPveWorldEntities(snap, dt, nowMs);
    } else if (pveDynamicGroup) {
      pveDynamicGroup.visible = false;
      if (ui.pveMarkers) {
        pveMarkerEls.forEach((el) => el.remove());
        pveMarkerEls.clear();
      }
    }

    if (!state.buyOpen || !state.buyBgFrozen) {
      if (renderer.info) renderer.info.reset();
      renderer.clear();
      renderer.render(scene, camera);
      if (viewmodelScene && viewmodelCamera && weaponAnchor && weaponAnchor.visible) {
        renderer.clearDepth();
        if (debugVmCam) {
          _tmpVmPos.copy(viewmodelCamera.position);
          _tmpVmQuat.copy(viewmodelCamera.quaternion);
          viewmodelCamera.position.set(debugVmCam.pos[0], debugVmCam.pos[1], debugVmCam.pos[2]);
          viewmodelCamera.lookAt(debugVmCam.target[0], debugVmCam.target[1], debugVmCam.target[2]);
          viewmodelCamera.updateMatrixWorld(true);
          renderer.render(viewmodelScene, viewmodelCamera);
          viewmodelCamera.position.copy(_tmpVmPos);
          viewmodelCamera.quaternion.copy(_tmpVmQuat);
          viewmodelCamera.updateMatrixWorld(true);
        } else {
          renderer.render(viewmodelScene, viewmodelCamera);
        }
      }
      if (state.buyOpen) state.buyBgFrozen = true;
    }
    if (state.buyOpen && previewRenderer && previewScene && previewCamera) {
      if (!state.previewDragging && previewOperatorMesh) {
        state.previewYaw += dt * 0.42;
        previewOperatorMesh.rotation.y = state.previewYaw;
      }
      previewRenderer.render(previewScene, previewCamera);
    }
    drawMinimap(nowMs);
  }

  // ========================================================================
  // Tactical Top-Left Minimap (Radar) — Cached Base Geometry + Live Entities
  // ========================================================================
  const minimapCache = {
    key: "",
    canvas: null,
    pxSize: 0,
    scale: 1,
    offsetX: 0,
    offsetZ: 0,
    mapId: "dust2",
    lastSelfPos: null
  };

  function getMinimapShortLabel(mapId) {
    if (mapId === "inferno") return "INFERNO";
    if (mapId === "duel") return "1V1 DUEL";
    if (mapId === "reactor_core") return "REACTOR";
    return "DUST II";
  }

  function recordRadarGunfire(tr) {
    if (!tr || !tr.ownerId) return;
    if (tr.ownerId === getActiveSelfUserId()) return;
    let gx = Number(tr.sx);
    let gz = Number(tr.sz);
    const snapPlayers = state.snapshot?.players;
    if (Array.isArray(snapPlayers)) {
      const shooter = snapPlayers.find((p) => p.userId === tr.ownerId);
      if (shooter && Number.isFinite(shooter.x) && Number.isFinite(shooter.z)) {
        gx = shooter.x;
        gz = shooter.z;
      }
    }
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return;
    const nowMs = performance.now();
    const durationMs = 1800;
    const existing = state.radarGunfirePings.find((p) => p.ownerId === tr.ownerId);
    if (existing) {
      existing.x = gx;
      existing.z = gz;
      existing.team = tr.team || existing.team;
      existing.durationMs = durationMs;
      existing.expiresAt = nowMs + durationMs;
    } else {
      if (state.radarGunfirePings.length >= 24) state.radarGunfirePings.shift();
      state.radarGunfirePings.push({
        ownerId: tr.ownerId,
        team: tr.team || "",
        x: gx,
        z: gz,
        durationMs,
        expiresAt: nowMs + durationMs
      });
    }
  }

  function segmentIntersectsRectXZ(ax, az, bx, bz, minX, maxX, minZ, maxZ) {
    const dx = bx - ax;
    const dz = bz - az;
    let t0 = 0;
    let t1 = 1;
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-8) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    return (
      clip(-dx, ax - minX) &&
      clip(dx, maxX - ax) &&
      clip(-dz, az - minZ) &&
      clip(dz, maxZ - az) &&
      t0 <= t1
    );
  }

  function hasRadarLineOfSight(ax, az, bx, bz, mapId, smokes) {
    const cfg = SHARED?.getMapConfig?.(mapId) || SHARED?.MAPS?.dust2;
    const solids = cfg?.solidBlocks || [];
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (b.kind === "ramp") continue;
      if (b.y > 1.7 || b.y + b.h < 1.38) continue;
      if (segmentIntersectsRectXZ(ax, az, bx, bz, b.x, b.x + b.w, b.z, b.z + b.d)) {
        return false;
      }
    }
    if (Array.isArray(smokes) && smokes.length > 0) {
      const abx = bx - ax;
      const abz = bz - az;
      const abLenSq = abx * abx + abz * abz;
      if (abLenSq > 0.001) {
        for (let i = 0; i < smokes.length; i++) {
          const s = smokes[i];
          const r = Math.max(1.5, Number(s.radius) || 6.4) * 0.78;
          const t = clamp(((s.x - ax) * abx + (s.z - az) * abz) / abLenSq, 0, 1);
          const cx = ax + abx * t;
          const cz = az + abz * t;
          if ((cx - s.x) * (cx - s.x) + (cz - s.z) * (cz - s.z) <= r * r) {
            return false;
          }
        }
      }
    }
    return true;
  }

  function getMinimapPalette(mapId) {
    if (mapId === "inferno") {
      return {
        bg: "#0b1119",
        floor: "#2d323b",
        grid: "rgba(255, 255, 255, 0.045)",
        plat: "#4d525e",
        platEdge: "rgba(226, 200, 170, 0.28)",
        crate: "#8d6b4e",
        blueCrate: "#4b79a1",
        wall: "#151a22",
        wallRim: "rgba(224, 172, 132, 0.42)",
        roofHint: "rgba(186, 178, 166, 0.14)"
      };
    }
    if (mapId === "reactor_core") {
      return {
        bg: "#061019",
        floor: "#172533",
        grid: "rgba(56, 189, 248, 0.08)",
        plat: "#243b4f",
        platEdge: "rgba(56, 189, 248, 0.26)",
        crate: "#596a7a",
        blueCrate: "#0e7490",
        wall: "#0c141d",
        wallRim: "rgba(56, 189, 248, 0.45)",
        roofHint: "rgba(56, 189, 248, 0.1)"
      };
    }
    return {
      bg: "#0c1219",
      floor: "#2e353d",
      grid: "rgba(232, 206, 152, 0.055)",
      plat: "#4b535c",
      platEdge: "rgba(232, 206, 152, 0.26)",
      crate: "#8c7252",
      blueCrate: "#46759c",
      wall: "#141a21",
      wallRim: "rgba(232, 206, 152, 0.46)",
      roofHint: "rgba(214, 198, 165, 0.14)"
    };
  }

  function ensureMinimapBaseCanvas(mapId, pxSize, isDemoMode) {
    const key = `${mapId}:${pxSize}:${isDemoMode ? 1 : 0}`;
    if (minimapCache.key === key && minimapCache.canvas) return minimapCache;
    const cfg = SHARED?.getMapConfig?.(mapId) || SHARED?.MAPS?.dust2;
    if (!cfg || !cfg.bounds) return null;

    const bounds = cfg.bounds;
    const off = minimapCache.canvas || document.createElement("canvas");
    off.width = pxSize;
    off.height = pxSize;
    const ctx = off.getContext("2d");
    if (!ctx) return null;

    const pal = getMinimapPalette(mapId);
    const pad = Math.round(pxSize * 0.088);
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
    const scale = Math.min((pxSize - pad * 2) / spanX, (pxSize - pad * 2) / spanZ);
    const offsetX = (pxSize - spanX * scale) * 0.5 - bounds.minX * scale;
    const offsetZ = (pxSize - spanZ * scale) * 0.5 - bounds.minZ * scale;
    const toX = (wx) => wx * scale + offsetX;
    const toY = (wz) => wz * scale + offsetZ;

    // Background + vignette
    const bgGrad = ctx.createRadialGradient(pxSize * 0.5, pxSize * 0.5, pxSize * 0.12, pxSize * 0.5, pxSize * 0.5, pxSize * 0.72);
    bgGrad.addColorStop(0, "#15202b");
    bgGrad.addColorStop(1, pal.bg);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, pxSize, pxSize);

    // Playable floor
    const fx = toX(bounds.minX);
    const fy = toY(bounds.minZ);
    const fw = spanX * scale;
    const fh = spanZ * scale;
    ctx.fillStyle = pal.floor;
    ctx.fillRect(fx, fy, fw, fh);

    // Tactical 10m grid
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx, fy, fw, fh);
    ctx.clip();
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = Math.max(1, pxSize / 352);
    for (let gx = Math.ceil(bounds.minX / 10) * 10; gx <= bounds.maxX; gx += 10) {
      ctx.beginPath();
      ctx.moveTo(toX(gx), fy);
      ctx.lineTo(toX(gx), fy + fh);
      ctx.stroke();
    }
    for (let gz = Math.ceil(bounds.minZ / 10) * 10; gz <= bounds.maxZ; gz += 10) {
      ctx.beginPath();
      ctx.moveTo(fx, toY(gz));
      ctx.lineTo(fx + fw, toY(gz));
      ctx.stroke();
    }

    // Soft T / CT spawn washes on PvP maps
    if (mapId !== "reactor_core") {
      const sp = (isDemoMode && cfg.demolitionSpawns) ? cfg.demolitionSpawns : cfg.spawns;
      const drawSpawnWash = (list, fill) => {
        if (!Array.isArray(list) || !list.length) return;
        let sx = 0;
        let sz = 0;
        for (let i = 0; i < list.length; i++) {
          sx += list[i].x || 0;
          sz += list[i].z || 0;
        }
        const cx = toX(sx / list.length);
        const cy = toY(sz / list.length);
        const r = Math.max(pxSize * 0.06, 5.2 * scale);
        const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
        g.addColorStop(0, fill);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      };
      drawSpawnWash(sp?.red, "rgba(239, 68, 68, 0.24)");
      drawSpawnWash(sp?.blue, "rgba(59, 130, 246, 0.24)");
    }

    const blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
    const lw = Math.max(1, pxSize / 320);

    // Pass 1: Walkable platforms & ramps
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const isFloorMat =
        b.kind === "ramp" ||
        b.mat === "sandstone_floor" ||
        b.mat === "inferno_paving" ||
        b.mat === "inferno_cobble" ||
        b.mat === "inferno_terracotta_tile" ||
        b.mat === "concrete_floor";
      if (!isFloorMat || b.y >= 2.8) continue;
      const x = toX(b.x);
      const y = toY(b.z);
      const w = Math.max(1, b.w * scale);
      const d = Math.max(1, b.d * scale);
      ctx.fillStyle = b.kind === "ramp" ? "rgba(116, 128, 142, 0.65)" : pal.plat;
      ctx.fillRect(x, y, w, d);
      ctx.strokeStyle = pal.platEdge;
      ctx.lineWidth = lw;
      ctx.strokeRect(x, y, w, d);
      if (b.kind === "ramp") {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
        ctx.lineWidth = Math.max(1, lw * 0.9);
        const step = Math.max(4, pxSize * 0.02);
        const horiz = b.rampAxis === "x";
        ctx.beginPath();
        if (horiz) {
          for (let rx = x + step; rx < x + w - 1; rx += step) {
            ctx.moveTo(rx, y + 1);
            ctx.lineTo(rx, y + d - 1);
          }
        } else {
          for (let ry = y + step; ry < y + d - 1; ry += step) {
            ctx.moveTo(x + 1, ry);
            ctx.lineTo(x + w - 1, ry);
          }
        }
        ctx.stroke();
      }
    }

    // Pass 2: Crates & low cover
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.kind === "ramp" || b.y >= 2.8) continue;
      const isCrate =
        b.mat === "crate" ||
        b.mat === "blue_crate" ||
        b.mat === "inferno_wood" ||
        b.mat === "inferno_fountain" ||
        b.mat === "inferno_blue_tarp" ||
        b.mat === "inferno_red_wall" ||
        b.mat === "trim_hazard" ||
        (b.h < 2.1 && b.mat !== "sandstone_floor" && b.mat !== "inferno_paving" && b.mat !== "inferno_cobble" && b.mat !== "inferno_terracotta_tile" && b.mat !== "concrete_floor");
      if (!isCrate) continue;
      const x = toX(b.x);
      const y = toY(b.z);
      const w = Math.max(1.5, b.w * scale);
      const d = Math.max(1.5, b.d * scale);
      ctx.fillStyle = (b.mat === "blue_crate" || b.mat === "inferno_blue_tarp") ? pal.blueCrate : pal.crate;
      if (b.mat === "inferno_fountain") ctx.fillStyle = "#38bdf8";
      ctx.fillRect(x, y, w, d);
      ctx.strokeStyle = "rgba(10, 15, 22, 0.72)";
      ctx.lineWidth = lw;
      ctx.strokeRect(x, y, w, d);
    }

    // Pass 3: Solid walls & doors
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.kind === "ramp" || b.y >= 2.8 || b.h < 2.1) continue;
      if (
        b.mat === "sandstone_floor" ||
        b.mat === "inferno_paving" ||
        b.mat === "inferno_cobble" ||
        b.mat === "inferno_terracotta_tile" ||
        b.mat === "concrete_floor" ||
        b.mat === "crate" ||
        b.mat === "blue_crate" ||
        b.mat === "inferno_wood" ||
        b.mat === "inferno_fountain" ||
        b.mat === "inferno_blue_tarp" ||
        b.mat === "inferno_red_wall" ||
        b.mat === "trim_hazard"
      ) continue;
      const x = toX(b.x);
      const y = toY(b.z);
      const w = Math.max(1.5, b.w * scale);
      const d = Math.max(1.5, b.d * scale);
      ctx.fillStyle = b.mat === "metal_door" ? "#52606d" : pal.wall;
      ctx.fillRect(x, y, w, d);
      ctx.strokeStyle = b.mat === "metal_door" ? "rgba(203, 213, 225, 0.55)" : pal.wallRim;
      ctx.lineWidth = lw;
      ctx.strokeRect(x, y, w, d);
    }

    // Pass 4: Subtle overhead roof / tunnel outlines so arches stay legible
    ctx.save();
    ctx.setLineDash([Math.max(2, pxSize * 0.012), Math.max(2, pxSize * 0.012)]);
    ctx.strokeStyle = pal.roofHint;
    ctx.lineWidth = lw;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.y < 3.2 || b.y > 6.5 || b.w * b.d < 12) continue;
      ctx.strokeRect(toX(b.x), toY(b.z), b.w * scale, b.d * scale);
    }
    ctx.restore();

    // Bombsites A / B
    if (Array.isArray(cfg.bombsites)) {
      for (let i = 0; i < cfg.bombsites.length; i++) {
        const s = cfg.bombsites[i];
        const sx = toX(s.minX);
        const sy = toY(s.minZ);
        const sw = (s.maxX - s.minX) * scale;
        const sh = (s.maxZ - s.minZ) * scale;
        ctx.fillStyle = isDemoMode ? "rgba(239, 68, 68, 0.22)" : "rgba(251, 191, 36, 0.12)";
        ctx.fillRect(sx, sy, sw, sh);
        ctx.save();
        ctx.setLineDash([Math.max(3, pxSize * 0.016), Math.max(2, pxSize * 0.01)]);
        ctx.strokeStyle = isDemoMode ? "rgba(248, 113, 113, 0.85)" : "rgba(252, 211, 77, 0.45)";
        ctx.lineWidth = Math.max(1.2, pxSize / 230);
        ctx.strokeRect(sx, sy, sw, sh);
        ctx.restore();

        const cx = s.center ? toX(s.center.x) : sx + sw * 0.5;
        const cy = s.center ? toY(s.center.z) : sy + sh * 0.5;
        const fontPx = Math.max(14, Math.round(pxSize * 0.072));
        ctx.font = `900 ${fontPx}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = Math.max(2.5, fontPx * 0.22);
        ctx.strokeStyle = "rgba(15, 23, 42, 0.88)";
        ctx.strokeText(s.id, cx, cy);
        ctx.fillStyle = isDemoMode ? "#fca5a5" : "#fde68a";
        ctx.fillText(s.id, cx, cy);
      }
    }

    // Reactor Core PvE landmarks (supply stations + turrets)
    if (mapId === "reactor_core") {
      if (Array.isArray(cfg.supplyStations)) {
        for (const st of cfg.supplyStations) {
          const sx = toX(st.x);
          const sy = toY(st.z);
          const r = Math.max(3.5, pxSize * 0.016);
          ctx.fillStyle = "#22c55e";
          ctx.fillRect(sx - r, sy - r * 0.35, r * 2, r * 0.7);
          ctx.fillRect(sx - r * 0.35, sy - r, r * 0.7, r * 2);
        }
      }
      if (Array.isArray(cfg.turrets)) {
        for (const tr of cfg.turrets) {
          const tx = toX(tr.x);
          const ty = toY(tr.z);
          const r = Math.max(3.5, pxSize * 0.016);
          ctx.fillStyle = "#38bdf8";
          ctx.beginPath();
          ctx.moveTo(tx, ty - r);
          ctx.lineTo(tx + r, ty);
          ctx.lineTo(tx, ty + r);
          ctx.lineTo(tx - r, ty);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    ctx.restore();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = lw;
    ctx.strokeRect(fx, fy, fw, fh);

    minimapCache.key = key;
    minimapCache.canvas = off;
    minimapCache.pxSize = pxSize;
    minimapCache.scale = scale;
    minimapCache.offsetX = offsetX;
    minimapCache.offsetZ = offsetZ;
    minimapCache.mapId = mapId;
    return minimapCache;
  }

  function drawMinimap(nowMs) {
    const cvs = ui.minimapCanvas;
    const wrap = ui.minimapWrap;
    if (!cvs || !wrap || wrap.style.display === "none") return;

    const rect = wrap.getBoundingClientRect();
    const cssSize = Math.round(rect.width || 176);
    if (cssSize < 40) return;
    const dpr = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1));
    const pxSize = clamp(Math.round(cssSize * dpr), 264, 440);
    if (cvs.width !== pxSize || cvs.height !== pxSize) {
      cvs.width = pxSize;
      cvs.height = pxSize;
    }
    const ctx = cvs.getContext("2d");
    if (!ctx) return;

    const snap = state.snapshot;
    const mapId = snap?.mapId || state.activeMapId || "dust2";
    const isDemoMode = Boolean((snap?.mode || state.activeMode) === "demolition");
    const isPveMode = Boolean((snap?.mode || state.activeMode) === "pve_boss");
    if (ui.minimapLabel) {
      setTextCached(ui.minimapLabel, "minimapLabelText", getMinimapShortLabel(mapId));
    }

    const base = ensureMinimapBaseCanvas(mapId, pxSize, isDemoMode);
    if (!base) return;
    ctx.clearRect(0, 0, pxSize, pxSize);
    ctx.drawImage(base.canvas, 0, 0, pxSize, pxSize);

    const { scale, offsetX, offsetZ } = base;
    const toX = (wx) => wx * scale + offsetX;
    const toY = (wz) => wz * scale + offsetZ;
    const sPx = pxSize / 176;

    // 1. Active Smoke Clouds
    if (snap && Array.isArray(snap.smokes)) {
      for (let i = 0; i < snap.smokes.length; i++) {
        const s = snap.smokes[i];
        const ageSec = Math.max(0, Number(s.ageMs || 0) / 1000);
        const bloom = 0.28 + 0.72 * (1 - Math.pow(1 - clamp(ageSec / 0.55, 0, 1), 3));
        const fade = Number(s.remainingMs || 0) < 2600 ? clamp(Number(s.remainingMs || 0) / 2600, 0, 1) : 1;
        const r = Math.max(3, (Number(s.radius) || 6.4) * bloom * scale);
        const sx = toX(s.x);
        const sy = toY(s.z);
        ctx.save();
        ctx.globalAlpha = 0.72 * fade;
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.setLineDash([3 * sPx, 2 * sPx]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = Math.max(1, 0.9 * sPx);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Active Molotov Fires
    if (snap && Array.isArray(snap.fires)) {
      for (let i = 0; i < snap.fires.length; i++) {
        const f = snap.fires[i];
        const fade = Number(f.remainingMs || 0) < 700 ? clamp(Number(f.remainingMs || 0) / 700, 0, 1) : 1;
        const pulse = 0.92 + 0.08 * Math.sin(nowMs * 0.02 + i * 1.7);
        const r = Math.max(3, (Number(f.radius) || 3.6) * pulse * scale);
        const fx = toX(f.x);
        const fy = toY(f.z);
        ctx.save();
        ctx.globalAlpha = 0.78 * fade;
        const fg = ctx.createRadialGradient(fx, fy, r * 0.15, fx, fy, r);
        fg.addColorStop(0, "rgba(254, 240, 138, 0.95)");
        fg.addColorStop(0.55, "rgba(249, 115, 22, 0.78)");
        fg.addColorStop(1, "rgba(185, 28, 28, 0.35)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(253, 186, 116, 0.88)";
        ctx.lineWidth = Math.max(1, 0.8 * sPx);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. Thrown Grenade Projectiles
    if (snap && Array.isArray(snap.grenades)) {
      for (let i = 0; i < snap.grenades.length; i++) {
        const g = snap.grenades[i];
        const gx = toX(g.x);
        const gy = toY(g.z);
        ctx.fillStyle = g.kind === "molotov" ? "#f97316" : (g.kind === "hegrenade" ? "#a3e635" : (g.kind === "flashbang" ? "#f8fafc" : "#94a3b8"));
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 0.9 * sPx;
        ctx.beginPath();
        ctx.arc(gx, gy, 2.2 * sPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Determine viewer anchor (self if alive, spectated teammate if dead in demolition)
    const me = getSelfPlayer();
    const specTarget = (state.joined && me && !me.alive && isDemoMode) ? getSpectateTeammate(snap, me) : null;
    const focus = (state.joined && me && me.alive)
      ? { x: state.localPos.x, z: state.localPos.z, yaw: state.yaw, team: me.team, userId: me.userId, isSelf: true }
      : (specTarget
        ? { x: specTarget.x, z: specTarget.z, yaw: Number(specTarget.yaw || 0), team: specTarget.team, userId: specTarget.userId, isSelf: false }
        : null);
    const viewerTeam = focus ? focus.team : (me?.team || "");

    // 4. Demolition C4 Marker (dropped / planted / friendly carrier halo)
    const bomb = isDemoMode ? snap?.demolition?.bomb : null;
    if (bomb) {
      if (bomb.state === "planted") {
        const bx = toX(bomb.x);
        const by = toY(bomb.z);
        const pingT = (nowMs % 900) / 900;
        ctx.save();
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - pingT) * 0.9})`;
        ctx.lineWidth = 1.6 * sPx;
        ctx.beginPath();
        ctx.arc(bx, by, (4 + pingT * 11) * sPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = pingT < 0.35 ? "#ffffff" : "#ef4444";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.2 * sPx;
        ctx.beginPath();
        ctx.rect(bx - 3.6 * sPx, by - 3.6 * sPx, 7.2 * sPx, 7.2 * sPx);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (bomb.state === "dropped") {
        const bx = toX(bomb.x);
        const by = toY(bomb.z);
        ctx.save();
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#7f1d1d";
        ctx.lineWidth = 1.2 * sPx;
        ctx.beginPath();
        ctx.moveTo(bx, by - 4.4 * sPx);
        ctx.lineTo(bx + 4.4 * sPx, by);
        ctx.lineTo(bx, by + 4.4 * sPx);
        ctx.lineTo(bx - 4.4 * sPx, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. PvE Boss & Mobs
    if (isPveMode && snap?.pve) {
      if (Array.isArray(snap.pve.mobs)) {
        for (let i = 0; i < snap.pve.mobs.length; i++) {
          const m = snap.pve.mobs[i];
          ctx.fillStyle = "#ef4444";
          ctx.beginPath();
          ctx.arc(toX(m.x), toY(m.z), 2.1 * sPx, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const boss = snap.pve.boss;
      if (boss && snap.pve.phase !== "prep" && (boss.hp || 0) > 0) {
        const bx = toX(boss.x);
        const by = toY(boss.z);
        const pulse = 1 + 0.14 * Math.sin(nowMs * 0.01);
        ctx.save();
        ctx.fillStyle = "#ef4444";
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 1.4 * sPx;
        ctx.beginPath();
        ctx.moveTo(bx, by - 5.5 * pulse * sPx);
        ctx.lineTo(bx + 5.5 * pulse * sPx, by);
        ctx.lineTo(bx, by + 5.5 * pulse * sPx);
        ctx.lineTo(bx - 5.5 * pulse * sPx, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Prune & render fading gunfire pings from enemies
    for (let i = state.radarGunfirePings.length - 1; i >= 0; i--) {
      const pg = state.radarGunfirePings[i];
      if (pg.expiresAt <= nowMs) {
        state.radarGunfirePings.splice(i, 1);
        continue;
      }
      if (viewerTeam && pg.team === viewerTeam) continue;
      const ratio = clamp((pg.expiresAt - nowMs) / Math.max(1, pg.durationMs), 0, 1);
      const px = toX(pg.x);
      const py = toY(pg.z);
      ctx.save();
      ctx.globalAlpha = ratio;
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.2 * sPx;
      ctx.beginPath();
      ctx.arc(px, py, (3 + (1 - ratio) * 5.5) * sPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#f87171";
      ctx.beginPath();
      ctx.arc(px, py, 2.7 * sPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Players (always show teammates; show enemies fairly via LOS+FOV or free-cam overview)
    if (snap && Array.isArray(snap.players)) {
      const fwdX = focus ? -Math.sin(focus.yaw) : 0;
      const fwdZ = focus ? -Math.cos(focus.yaw) : -1;
      for (let i = 0; i < snap.players.length; i++) {
        const p = snap.players[i];
        if (!p.alive) continue;
        if (focus && p.userId === focus.userId) continue;

        const sameTeam = Boolean(viewerTeam && p.team === viewerTeam);
        const isOverview = !state.joined;
        let visible = isOverview || sameTeam || isPveMode;
        if (!visible && focus) {
          const dx = p.x - focus.x;
          const dz = p.z - focus.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 34) {
            const dot = dist < 0.01 ? 1 : (dx * fwdX + dz * fwdZ) / dist;
            if (dot > 0.16 && hasRadarLineOfSight(focus.x, focus.z, p.x, p.z, mapId, snap.smokes)) {
              visible = true;
            }
          }
        }
        if (!visible) continue;

        const px = toX(p.x);
        const py = toY(p.z);

        // Friendly C4 carrier ring
        if (sameTeam && bomb && bomb.state === "carried" && bomb.carrierId === p.userId) {
          ctx.save();
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 1.4 * sPx;
          ctx.beginPath();
          ctx.arc(px, py, 5.4 * sPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (sameTeam || isPveMode) {
          const pyaw = Number(p.yaw || 0);
          const pfX = -Math.sin(pyaw);
          const pfZ = -Math.cos(pyaw);
          ctx.save();
          ctx.strokeStyle = "rgba(15, 23, 42, 0.8)";
          ctx.lineWidth = 2.6 * sPx;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + pfX * 5.6 * sPx, py + pfZ * 5.6 * sPx);
          ctx.stroke();

          const dotColor = p.team === "blue" ? "#38bdf8" : "#fb923c";
          ctx.fillStyle = p.downed ? "#f43f5e" : dotColor;
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.1 * sPx;
          ctx.beginPath();
          ctx.arc(px, py, 3.2 * sPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = isOverview ? (p.team === "blue" ? "#38bdf8" : "#f87171") : "#ef4444";
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.1 * sPx;
          ctx.beginPath();
          ctx.arc(px, py, 3.2 * sPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 8. Focus Player (Self / Spectated Teammate) FOV Vision Cone + Directional Chevron
    if (focus) {
      const fx = toX(focus.x);
      const fy = toY(focus.z);
      const fwdX = -Math.sin(focus.yaw);
      const fwdZ = -Math.cos(focus.yaw);
      const screenAng = Math.atan2(fwdZ, fwdX);
      const fovDeg = (camera ? camera.fov : 75) || 75;
      const halfCone = clamp(((fovDeg * Math.PI) / 180) * 0.56, 0.14, 0.92);
      const coneLen = 28 * sPx;

      ctx.save();
      const cg = ctx.createRadialGradient(fx, fy, 1, fx, fy, coneLen);
      cg.addColorStop(0, "rgba(255, 255, 255, 0.34)");
      cg.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.arc(fx, fy, coneLen, screenAng - halfCone, screenAng + halfCone);
      ctx.closePath();
      ctx.fill();

      // Friendly C4 carrier ring on self
      if (bomb && bomb.state === "carried" && bomb.carrierId === focus.userId) {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 1.5 * sPx;
        ctx.beginPath();
        ctx.arc(fx, fy, 6.2 * sPx, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Directional arrow
      ctx.translate(fx, fy);
      ctx.rotate(screenAng + Math.PI * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, -5.2 * sPx);
      ctx.lineTo(3.9 * sPx, 3.8 * sPx);
      ctx.lineTo(0, 1.9 * sPx);
      ctx.lineTo(-3.9 * sPx, 3.8 * sPx);
      ctx.closePath();
      ctx.fillStyle = "#fef08a";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.35 * sPx;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      minimapCache.lastSelfPos = { x: Number(fx.toFixed(1)), y: Number(fy.toFixed(1)) };
    } else {
      minimapCache.lastSelfPos = null;
    }
  }

  // ========================================================================
  // HUD, Valorant Kill Banner, Deployment & Per-Weapon Skins
  // ========================================================================
  function getSelfPlayer() {
    if (!state.snapshot || !Array.isArray(state.snapshot.players)) return null;
    return state.snapshot.players.find((p) => p.userId === state.selfUserId) || null;
  }

  function formatTime(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function showHitmarker(headshot) {
    if (!ui.hitmarker) return;
    if (state.hitmarkerTimer) clearTimeout(state.hitmarkerTimer);
    ui.hitmarker.classList.remove("is-hit", "is-headshot");
    void ui.hitmarker.offsetWidth;
    ui.hitmarker.classList.add("is-hit");
    if (headshot) ui.hitmarker.classList.add("is-headshot");
    state.hitmarkerTimer = setTimeout(() => {
      ui.hitmarker.classList.remove("is-hit", "is-headshot");
    }, 170);
  }

  function spawnDamageFloat(text, kind, headshot = false) {
    if (!ui.damageFloats || !text) return;
    while (ui.damageFloats.children.length >= 8) {
      ui.damageFloats.firstElementChild?.remove();
    }
    const el = document.createElement("div");
    el.className = `fps3d-dmg-float ${kind === "incoming" ? "is-incoming" : "is-outgoing"}${headshot ? " is-headshot" : ""}`;
    el.textContent = text;
    const jitterX = (Math.random() - 0.5) * 18;
    const jitterY = (Math.random() - 0.5) * 10;
    if (kind === "incoming") {
      el.style.left = `${-42 + jitterX}px`;
      el.style.top = `${18 + jitterY}px`;
    } else {
      el.style.left = `${36 + jitterX}px`;
      el.style.top = `${-22 + jitterY}px`;
    }
    ui.damageFloats.appendChild(el);
    window.setTimeout(() => el.remove(), 860);
  }

  function addDamageIndicator(payload) {
    if (!ui.damageIndicators) return;
    const now = performance.now();
    while (state.damageIndicators.length >= 6) {
      const oldest = state.damageIndicators.shift();
      oldest?.el?.remove();
    }
    const el = document.createElement("div");
    const hasDir = Boolean(payload?.hasDirection && Number.isFinite(Number(payload.sourceX)) && Number.isFinite(Number(payload.sourceZ)));
    el.className = `fps3d-dmg-arc${payload?.headshot ? " is-headshot" : ""}${hasDir ? "" : " is-omnidirectional"}`;
    const sourceX = hasDir ? Number(payload.sourceX) : state.localPos.x;
    const sourceZ = hasDir ? Number(payload.sourceZ) : state.localPos.z;
    if (hasDir) {
      const dx = sourceX - state.localPos.x;
      const dz = sourceZ - state.localPos.z;
      const fwd = dx * (-Math.sin(state.yaw)) + dz * (-Math.cos(state.yaw));
      const right = dx * Math.cos(state.yaw) + dz * (-Math.sin(state.yaw));
      const deg = Math.atan2(right, fwd) * (180 / Math.PI);
      el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    }
    ui.damageIndicators.appendChild(el);
    state.damageIndicators.push({
      el,
      sourceX,
      sourceZ,
      hasDirection: hasDir,
      createdAt: now,
      expiresAt: now + 1150
    });
  }

  function clearDamageIndicators() {
    for (let i = 0; i < state.damageIndicators.length; i++) {
      state.damageIndicators[i]?.el?.remove();
    }
    state.damageIndicators.length = 0;
    if (ui.damageFloats) ui.damageFloats.textContent = "";
    if (ui.hurtVignette) ui.hurtVignette.style.opacity = "0";
    if (ui.hpDelta) {
      ui.hpDelta.textContent = "";
      ui.hpDelta.classList.remove("is-visible");
    }
    if (ui.vitalsHud) ui.vitalsHud.classList.remove("is-hurt");
    state.hurtFlashUntil = 0;
  }

  function showIncomingDamage(damage, headshot = false, payload = null) {
    const dmg = Math.max(1, Math.round(Number(damage || 0)));
    const now = performance.now();
    state.lastDamageEventAt = now;
    state.hurtFlashStartedAt = now;
    state.hurtFlashUntil = now + (headshot ? 620 : 460);
    state.hurtFlashIntensity = clamp(0.45 + dmg / 110 + (headshot ? 0.25 : 0), 0.45, 0.98);

    if (payload) {
      addDamageIndicator(payload);
    }
    spawnDamageFloat(headshot ? `-${dmg} 爆头` : `-${dmg}`, "incoming", headshot);

    if (ui.hpDelta) {
      if (state.hpDeltaTimer) clearTimeout(state.hpDeltaTimer);
      ui.hpDelta.textContent = `-${dmg}`;
      ui.hpDelta.classList.add("is-visible");
      if (ui.vitalsHud) ui.vitalsHud.classList.add("is-hurt");
      state.hpDeltaTimer = setTimeout(() => {
        if (ui.hpDelta) ui.hpDelta.classList.remove("is-visible");
        if (ui.vitalsHud) ui.vitalsHud.classList.remove("is-hurt");
      }, 900);
    }
  }

  function showValorantKillBanner(killEvent) {
    if (!ui.killBanner) return;
    if (state.bannerTimer) clearTimeout(state.bannerTimer);

    const streak = Math.max(1, Number(killEvent.streak || 1));
    const titles = ["击杀", "双杀 · DOUBLE", "三杀 · TRIPLE", "四杀 · QUADRA", "五杀 · ACE!"];
    const title = streak >= 5 ? titles[4] : titles[streak - 1];

    ui.killBanner.classList.toggle("is-headshot", !!killEvent.headshot);
    if (ui.bannerSkull) ui.bannerSkull.textContent = killEvent.headshot ? "✦" : "☠";
    if (ui.bannerTitle) ui.bannerTitle.textContent = title;
    if (ui.bannerSub) {
      const hsText = killEvent.headshot ? " · 爆头暴击" : "";
      ui.bannerSub.textContent = `${killEvent.weaponName || "枪械"} 淘汰 ${killEvent.victimName}${hsText}`;
    }
    if (ui.bannerPips) {
      const pips = ui.bannerPips.querySelectorAll("span");
      pips.forEach((pip, idx) => pip.classList.toggle("active", idx < Math.min(5, streak)));
    }

    ui.killBanner.classList.remove("is-visible");
    void ui.killBanner.offsetWidth;
    ui.killBanner.classList.add("is-visible");

    state.bannerTimer = setTimeout(() => {
      ui.killBanner.classList.remove("is-visible");
    }, 2800);
  }

  function getOwnedSkinsForWeapon(weaponId) {
    const eco = state.economy;
    const owned = new Set();
    if (SHARED?.isWeaponFreeToUse?.(weaponId) ?? (weaponId !== "butterfly" && weaponId !== "m9")) {
      owned.add("default");
    }
    if (eco && Array.isArray(eco.inventory)) {
      for (const it of eco.inventory) {
        if (it.weaponId === weaponId && it.skinId) {
          owned.add(it.skinId);
        }
      }
    }
    return owned;
  }

  function isWeaponUnlockedClient(weaponId) {
    const def = SHARED?.WEAPONS?.[weaponId];
    if (def?.pveOnly) return state.activeMode === "pve_boss";
    if (SHARED?.isWeaponFreeToUse?.(weaponId) ?? (weaponId !== "butterfly" && weaponId !== "m9")) {
      return true;
    }
    const eco = state.economy;
    return Boolean(eco && Array.isArray(eco.inventory) && eco.inventory.some((it) => it.weaponId === weaponId));
  }

  function getEquippedWearForWeapon(weaponId) {
    const eco = state.economy;
    const activeSkin = state.skinsMap[weaponId] || "default";
    if (!eco || !Array.isArray(eco.inventory) || activeSkin === "default") return "FN";
    const eqId = eco.equipped?.[weaponId];
    if (eqId) {
      const eq = eco.inventory.find((it) => it.itemId === eqId && it.weaponId === weaponId);
      if (eq && eq.skinId === activeSkin) return eq.wear || "FN";
    }
    const match = eco.inventory.find((it) => it.weaponId === weaponId && it.skinId === activeSkin);
    return match?.wear || "FN";
  }

  function getSkinsCatalogForWeapon(weaponId) {
    const list = [];
    if (SHARED?.isWeaponFreeToUse?.(weaponId) ?? (weaponId !== "butterfly" && weaponId !== "m9")) {
      list.push("default");
    }
    const seen = new Set(list);
    if (SHARED?.CASES) {
      Object.values(SHARED.CASES).forEach((c) => {
        Object.values(c.pools || {}).forEach((pool) => {
          pool.forEach((entry) => {
            if (entry.weaponId === weaponId && !seen.has(entry.skinId)) {
              seen.add(entry.skinId);
              list.push(entry.skinId);
            }
          });
        });
      });
    }
    const ownedSet = getOwnedSkinsForWeapon(weaponId);
    ownedSet.forEach((sId) => {
      if (!seen.has(sId) && SHARED?.SKINS?.[sId]) {
        seen.add(sId);
        list.push(sId);
      }
    });
    return list;
  }

  function selectSkinForWeapon(targetWeapon, sId) {
    if (!sId || !targetWeapon) return;
    state.skinsMap[targetWeapon] = sId;
    localStorage.setItem(SKINS_MAP_KEY, JSON.stringify(state.skinsMap));

    const wearId = getEquippedWearForWeapon(targetWeapon);
    const rig = weaponRigs.get(targetWeapon);
    if (rig) applySkinToRig(rig, sId, wearId);
    state.appliedSkinKey = "";

    if (state.joined) {
      sendWs("fps3d_select_skin", {
        roomId: state.activeRoomId || FPS3D_ROOM_ID,
        controlToken: state.controlToken,
        weaponId: targetWeapon,
        skinId: sId
      });
    }
    syncBuyPanelSelection();
    updateHUD();
  }

  function renderSkinRowForActiveWeapon() {
    const skinRow = document.getElementById("fps3d-skin-row");
    if (!skinRow) return;
    const targetWeapon = state.configWeaponId || state.activeWeaponId || "ak47";
    const catalog = getSkinsCatalogForWeapon(targetWeapon);
    const ownedSet = getOwnedSkinsForWeapon(targetWeapon);
    let targetSkin = state.skinsMap[targetWeapon] || (ownedSet.has("default") ? "default" : Array.from(ownedSet)[0] || "default");
    if (!ownedSet.has(targetSkin)) {
      targetSkin = ownedSet.has("default") ? "default" : (Array.from(ownedSet)[0] || "default");
      state.skinsMap[targetWeapon] = targetSkin;
    }

    skinRow.textContent = "";
    catalog.forEach((sId) => {
      const def = SHARED?.SKINS?.[sId];
      if (!def) return;
      const unlocked = ownedSet.has(sId);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `fps3d-skin-chip${sId === targetSkin ? " active" : ""}${unlocked ? "" : " is-locked"}`;
      btn.dataset.skin = sId;
      btn.title = unlocked ? def.name : `${def.name}（未解锁，点击前往开箱）`;

      const dot = document.createElement("span");
      dot.className = "skin-dot";
      dot.style.background = def.swatch || "#64748b";
      btn.appendChild(dot);

      const label = document.createTextNode(unlocked ? def.name : `🔒 ${def.name}`);
      btn.appendChild(label);

      btn.addEventListener("click", () => {
        if (!unlocked) {
          if (typeof window.openCasesModal === "function") {
            closeBuyOverlay();
            window.openCasesModal("cases");
          }
          return;
        }
        selectSkinForWeapon(targetWeapon, sId);
      });
      skinRow.appendChild(btn);
    });
  }

  function syncFps3dEconomy(ecoSnap) {
    state.economy = ecoSnap || null;
    if (ecoSnap && ecoSnap.equipped) {
      for (const [wId, itemId] of Object.entries(ecoSnap.equipped)) {
        const it = ecoSnap.inventory?.find((x) => x.itemId === itemId);
        if (it && it.skinId) {
          state.skinsMap[wId] = it.skinId;
        }
      }
    }
    // Enforce locked state client-side to mirror server
    for (const wId of Object.keys(SHARED?.WEAPONS || {})) {
      const ownedSet = getOwnedSkinsForWeapon(wId);
      const cur = state.skinsMap[wId];
      if (cur && !ownedSet.has(cur)) {
        state.skinsMap[wId] = ownedSet.has("default") ? "default" : (Array.from(ownedSet)[0] || "default");
      }
    }
    if (!isWeaponUnlockedClient(state.loadout.melee)) {
      state.loadout.melee = "knife";
    }
    localStorage.setItem(SKINS_MAP_KEY, JSON.stringify(state.skinsMap));
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(state.loadout));
    state.appliedSkinKey = "";
    if (state.buyOpen) {
      const counts = state.snapshot?.teamCounts || { red: 0, blue: 0 };
      setTextCached(ui.redCountTip, "buyRedCount", counts.red);
      setTextCached(ui.blueCountTip, "buyBlueCount", counts.blue);
    }
  }

  function applyWeaponEquipToFps3d(item) {
    if (!item || !item.weaponId) return;
    const def = SHARED?.WEAPONS?.[item.weaponId];
    if (!def) return;
    state.skinsMap[item.weaponId] = item.skinId || "default";
    localStorage.setItem(SKINS_MAP_KEY, JSON.stringify(state.skinsMap));
    if (def.slot === 1) state.loadout.primary = item.weaponId;
    else if (def.slot === 2) state.loadout.secondary = item.weaponId;
    else if (def.slot === 3) state.loadout.melee = item.weaponId;
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(state.loadout));
    state.configWeaponId = item.weaponId;
    state.appliedSkinKey = "";
    const rig = weaponRigs.get(item.weaponId);
    if (rig) applySkinToRig(rig, item.skinId || "default", item.wear || "FN");
    if (state.joined) {
      sendWs("fps3d_select_weapon", {
        roomId: state.activeRoomId || FPS3D_ROOM_ID,
        controlToken: state.controlToken,
        weaponId: item.weaponId,
        skinId: item.skinId || "default"
      });
    }
    if (state.buyOpen) syncBuyPanelSelection();
  }

  function getActiveArenaMeta(modeOverride = state.activeMode, mapOverride = state.activeMapId) {
    if (modeOverride === "duel") {
      return {
        id: "duel",
        badge: "1v1 单挑 · 决斗场",
        shortLabel: "1v1 决斗场",
        sbTitle: "1v1 决斗场 · 7 杀制",
        buyTitle: "1v1 单挑 · 阵营与配装",
        badgeClass: " is-duel"
      };
    }
    if (modeOverride === "pve_boss") {
      return {
        id: "reactor_core",
        badge: "反应堆核心 · PvE",
        shortLabel: "反应堆核心 PvE",
        sbTitle: "反应堆核心 · PvE 团本",
        buyTitle: "反应堆核心 · PvE 团本配装",
        badgeClass: " is-pve"
      };
    }
    if (modeOverride === "demolition") {
      const mLabel = mapOverride === "inferno" ? "炼狱小镇" : "炙热沙城 II";
      const mShort = mapOverride === "inferno" ? "Inferno" : "Dust2";
      return {
        id: mapOverride === "inferno" ? "inferno_demo" : "dust2_demo",
        badge: `${mLabel} · 经典爆破`,
        shortLabel: `${mShort} 爆破`,
        sbTitle: `${mLabel} (${mShort}) · 经典爆破 (先胜5局)`,
        buyTitle: `${mShort} 经典爆破 · 阵营与配装`,
        badgeClass: " is-demolition"
      };
    }
    if (mapOverride === "inferno") {
      return {
        id: "inferno",
        badge: "炼狱小镇 · Inferno",
        shortLabel: "炼狱小镇 Inferno",
        sbTitle: "炼狱小镇 (Inferno) · 30 杀制",
        buyTitle: "炼狱小镇 Inferno · 阵营与配装",
        badgeClass: " is-inferno"
      };
    }
    return {
      id: "dust2",
      badge: "Dust2 死斗",
      shortLabel: "Dust2",
      sbTitle: "Dust2 · 30 杀制",
      buyTitle: "Dust2 · 阵营与配装",
      badgeClass: ""
    };
  }

  function syncBuyPanelSelection() {
    const isPve = state.activeMode === "pve_boss";
    const isDemo = state.activeMode === "demolition";
    const isInferno = !isPve && state.activeMapId === "inferno";
    const arenaMeta = getActiveArenaMeta();
    if (ui.deployModePvp) ui.deployModePvp.classList.toggle("active", !isPve && !isDemo && !isInferno);
    if (ui.deployModeInferno) ui.deployModeInferno.classList.toggle("active", !isDemo && isInferno);
    if (ui.deployModePve) ui.deployModePve.classList.toggle("active", isPve);
    if (ui.deployModeText) {
      ui.deployModeText.textContent = arenaMeta.badge;
    }
    if (ui.deployChangeModeBtn) {
      ui.deployChangeModeBtn.style.display = state.duelMeta ? "none" : "inline-flex";
    }
    if (ui.pickRedLabel) {
      ui.pickRedLabel.textContent = isDemo ? "T · 潜伏 (C4 下包)" : "T · 红队";
    }
    if (ui.pickBlueLabel) {
      ui.pickBlueLabel.textContent = isDemo ? "CT · 保卫 (拆弹守点)" : "CT · 蓝队";
    }
    if (ui.deployTeamRow) ui.deployTeamRow.style.display = isPve ? "none" : "grid";
    if (ui.buyTitle) {
      ui.buyTitle.textContent = arenaMeta.buyTitle;
    }
    if (ui.pickRed) ui.pickRed.classList.toggle("active", state.selectedTeam === "red");
    if (ui.pickBlue) ui.pickBlue.classList.toggle("active", state.selectedTeam === "blue");
    const counts = state.snapshot?.teamCounts || { red: 0, blue: 0 };
    if (ui.redCountTip) ui.redCountTip.textContent = String(counts.red);
    if (ui.blueCountTip) ui.blueCountTip.textContent = String(counts.blue);

    const equippedSet = new Set([state.loadout.primary, state.loadout.secondary, state.loadout.melee, state.activeWeaponId]);
    document.querySelectorAll(".fps3d-weapon-choice").forEach((btn) => {
      const wId = btn.dataset.weapon;
      const isPveOnly = btn.getAttribute("data-pve-only") === "true" || !!SHARED?.WEAPONS?.[wId]?.pveOnly;
      if (isPveOnly) {
        btn.style.display = isPve ? "" : "none";
      }
      const unlocked = isWeaponUnlockedClient(wId);
      btn.classList.toggle("is-locked", !unlocked);
      btn.classList.toggle("active", unlocked && (wId === state.configWeaponId || equippedSet.has(wId)));
    });

    renderSkinRowForActiveWeapon();

    const targetSkin = state.skinsMap[state.configWeaponId] || "default";
    const targetDef = SHARED?.WEAPONS[state.configWeaponId];
    const targetSkinName = SHARED?.SKINS?.[targetSkin]?.name;
    if (ui.skinTargetName) {
      ui.skinTargetName.textContent = (targetDef ? targetDef.shortName : state.configWeaponId) + (targetSkin !== "default" && targetSkinName ? ` · ${targetSkinName}` : "");
    }
    document.querySelectorAll("[data-skin-badge]").forEach((badge) => {
      const wId = badge.getAttribute("data-skin-badge");
      if (!isWeaponUnlockedClient(wId)) {
        badge.textContent = "🔒 出金解锁";
        return;
      }
      const sId = state.skinsMap[wId] || "default";
      badge.textContent = SHARED?.SKINS?.[sId]?.name || "原版";
    });
    if (ui.deployConfirmBtn) {
      ui.deployConfirmBtn.textContent = state.joined ? "应用配装" : "部署进入";
    }
    syncPreviewCharacter();
  }

  function setTextCached(el, key, value) {
    if (!el) return;
    const str = String(value);
    if (hudCache[key] !== str) {
      hudCache[key] = str;
      el.textContent = str;
    }
  }

  function setDisplayCached(el, key, value) {
    if (!el) return;
    if (hudCache[key] !== value) {
      hudCache[key] = value;
      el.style.display = value;
    }
  }

  function setClassCached(el, key, value) {
    if (!el) return;
    if (hudCache[key] !== value) {
      hudCache[key] = value;
      el.className = value;
    }
  }

  function syncActiveViewmodelWeapon(weaponId) {
    const targetId = weaponId && ensureWeaponRig(weaponId) ? weaponId : "";
    if (state.grenadeHoldBtn && targetId !== state.grenadeHoldWeaponId) {
      cancelGrenadePrime();
    }
    weaponRigs.forEach((rig, wId) => {
      if (rig && rig.root) {
        rig.root.visible = Boolean(targetId && wId === targetId);
      }
    });
    hudCache.visibleWeaponId = targetId;
    return targetId ? weaponRigs.get(targetId) || null : null;
  }

  function findNearestPveInteractable(me, snap) {
    if (!me || !snap || snap.mode !== "pve_boss" || !snap.pve || !me.alive) return null;
    if (me.operatingTurretId) {
      return { action: "turret_toggle", targetId: me.operatingTurretId, label: "[E] 离开固定炮台" };
    }
    if (me.downed) return null;

    // 1. Downed teammate rescue (<= 2.2m)
    for (const pl of snap.players || []) {
      if (pl.userId === me.userId || !pl.downed) continue;
      if (Math.hypot(pl.x - me.x, pl.y - me.y, pl.z - me.z) <= 2.2) {
        return {
          action: "revive_start",
          cancelAction: "revive_cancel",
          targetId: pl.userId,
          label: `[E] 长按 3.0s 救援 ${pl.username}`,
          channelPct: pl.revivePct || 0
        };
      }
    }

    // 2. Turret (<= 2.5m)
    const turrets = SHARED?.MAPS?.reactor_core?.turrets || [];
    const turretStateMap = new Map((snap.pve.turrets || []).map((t) => [t.id, t]));
    for (const t of turrets) {
      if (Math.hypot(t.x - me.x, t.y - me.y, t.z - me.z) <= 2.5) {
        const ts = turretStateMap.get(t.id);
        if (ts && ts.operatorId && ts.operatorId !== me.userId) {
          return { action: "", targetId: t.id, label: `${t.name} (占用中)` };
        }
        return { action: "turret_toggle", targetId: t.id, label: `[E] 操控 ${t.name}` };
      }
    }

    // 3. Supply station (<= 2.6m)
    const stations = SHARED?.MAPS?.reactor_core?.supplyStations || [];
    for (const s of stations) {
      if (Math.hypot(s.x - me.x, s.y - me.y, s.z - me.z) <= 2.6) {
        const cdSec = Math.ceil((me.ammoCooldownMs || 0) / 1000);
        if (cdSec > 0) {
          return { action: "", targetId: s.id, label: `补给冷却中 (${cdSec}s)` };
        }
        return {
          action: "ammo_start",
          cancelAction: "ammo_cancel",
          targetId: s.id,
          label: "[E] 长按 1.5s 补满弹药 + 投掷物",
          channelPct: me.supplyChannelPct || 0
        };
      }
    }
    return null;
  }

  function updateHUD() {
    const snap = state.snapshot;
    const me = getSelfPlayer();

    if (snap) {
      if (snap.mode) state.activeMode = snap.mode;
      if (snap.mapId) state.activeMapId = snap.mapId;
      if (snap.duelMeta) state.duelMeta = snap.duelMeta;
      setTextCached(ui.timePill, "timeText", formatTime(snap.roundTimeLeftMs || 0));
      if (state.activeMode === "pve_boss" && snap.pve) {
        const hpPct = snap.pve.boss?.maxHp > 0 ? Math.max(0, Math.round((snap.pve.boss.hp / snap.pve.boss.maxHp) * 100)) : 0;
        setTextCached(ui.scorePill, "scoreText", `Boss HP ${hpPct}% · 小怪 ${snap.pve.mobs?.length || 0}`);
      } else if (state.activeMode === "duel") {
        const dm = state.duelMeta || snap.duelMeta;
        const rName = dm?.challengerName || "红方";
        const bName = dm?.opponentName || "蓝方";
        const kTarget = snap.killTarget || 7;
        setTextCached(ui.scorePill, "scoreText", `${rName} ${snap.teamScores?.red || 0} : ${snap.teamScores?.blue || 0} ${bName} (先到${kTarget})`);
      } else if (state.activeMode === "demolition") {
        const kTarget = snap.killTarget || 5;
        setTextCached(ui.scorePill, "scoreText", `T ${snap.teamScores?.red || 0} : ${snap.teamScores?.blue || 0} CT (先胜${kTarget}局)`);
      } else {
        setTextCached(ui.scorePill, "scoreText", `红 ${snap.teamScores?.red || 0} : ${snap.teamScores?.blue || 0} 蓝`);
      }
      if (state.menuOpen) syncMenuUi(snap);
      if (Array.isArray(snap.killFeed)) {
        renderKillFeed(snap.killFeed);
      }
      renderScoreboard(snap);
    }

    const isDuelMode = state.activeMode === "duel";
    const isPveMode = state.activeMode === "pve_boss";
    const isInfernoMode = !isPveMode && !isDuelMode && state.activeMapId === "inferno";
    const arenaMeta = getActiveArenaMeta();
    if (ui.modePvpBtn) ui.modePvpBtn.classList.toggle("active", !isPveMode && !isDuelMode && state.activeMode !== "demolition" && !isInfernoMode);
    if (ui.modeInfernoBtn) ui.modeInfernoBtn.classList.toggle("active", state.activeMode !== "demolition" && isInfernoMode);
    if (ui.modePveBtn) ui.modePveBtn.classList.toggle("active", isPveMode);
    if (ui.openMenuBtn) {
      ui.openMenuBtn.style.display = isDuelMode ? "none" : "inline-flex";
    }
    if (ui.modeBadge) {
      setTextCached(ui.modeBadge, "modeBadgeText", arenaMeta.badge);
      setClassCached(ui.modeBadge, "modeBadgeClass", `game-badge-round${arenaMeta.badgeClass}`);
    }
    if (ui.sbHeader) {
      setTextCached(ui.sbHeader, "sbHeaderTitle", arenaMeta.sbTitle);
    }
    setDisplayCached(ui.backDmBtn, "backDmDisplay", isDuelMode ? "inline-flex" : "none");

    // PvE Boss & Turret HUD
    const showPveHud = Boolean(isPveMode && snap && snap.pve && snap.status !== "ended");
    setDisplayCached(ui.pveBossHud, "pveBossDisplay", showPveHud ? "block" : "none");
    if (showPveHud && snap.pve) {
      const pve = snap.pve;
      const boss = pve.boss || {};
      const phaseNames = {
        prep: `战前整备 ${Math.ceil((pve.prepRemainMs || 0) / 1000)}s`,
        spawn_intro: "泰坦觉醒 · 过场降临",
        p1: "P1 · 先锋试探",
        transition: `转场补给 ${Math.ceil((pve.transitionRemainMs || 0) / 1000)}s`,
        p2: "P2 · 立体攻防",
        p3: "P3 · 核心过载",
        ending: "核心击溃 · 撤离倒计时"
      };
      setTextCached(ui.pvePhase, "pvePhase", phaseNames[pve.phase] || pve.phase);
      const hpMax = Math.max(1, boss.maxHp || 1);
      const hpCur = pve.phase === "prep" ? hpMax : Math.max(0, boss.hp || 0);
      setTextCached(ui.pveBossHpText, "pveBossHpText", pve.phase === "prep" ? "等待降临..." : `${hpCur} / ${hpMax}`);
      if (ui.pveBossHpFill) {
        ui.pveBossHpFill.style.width = `${Math.round((hpCur / hpMax) * 100)}%`;
      }
      const hasShield = (boss.shield || 0) > 0;
      setDisplayCached(ui.pveBossShieldRow, "pveShieldRow", hasShield ? "flex" : "none");
      if (hasShield && ui.pveBossShieldFill) {
        const sMax = Math.max(1, boss.maxShield || 800);
        ui.pveBossShieldFill.style.width = `${Math.round((boss.shield / sMax) * 100)}%`;
        setTextCached(ui.pveBossShieldText, "pveShieldText", `过载白盾 ${boss.shield}`);
      }
      const warnLabels = {
        hidden: "",
        spawn_intro: "🔥 圆形升降梯开启，「反应堆泰坦」正升入战场！",
        dying: "🏆 反应堆泰坦核心崩解！正在完成撤离结算……",
        charge_prep: "⚠ 泰坦裂地冲锋蓄力中！引其撞向防爆巨柱可眩晕 3.5 秒！",
        laser_prep: "⚠ 左臂高能激光蓄能中！躲入巨柱后方或使用北侧轨道炮打断！",
        laser_fire: "🔥 高能激光横扫中！掩体避险或轨道炮打断！",
        leap_prep: "⚠ 泰坦跃击震荡波锁定二层！迅速跳离红圈！",
        overload_pulse: "☢ 核心过载全屏脉冲读条！集火破盾 / 轨道炮 / 闪光弹削盾！",
        stun: "⚡ 泰坦脊椎铠甲爆开眩晕！全员集火背部发光核囊（2.0x 暴击）！"
      };
      const warnMsg = warnLabels[boss.skill] || "";
      setDisplayCached(ui.pveSkillWarn, "pveSkillWarnDisp", warnMsg ? "block" : "none");
      if (warnMsg) setTextCached(ui.pveSkillWarn, "pveSkillWarnText", warnMsg);
      const waveMsg = pve.waveAlert || "";
      setDisplayCached(ui.pveWaveAlert, "pveWaveAlertDisp", waveMsg ? "block" : "none");
      if (waveMsg) setTextCached(ui.pveWaveAlert, "pveWaveAlertText", waveMsg);
    }

    if (state.joined && me) {
      state.activeWeaponId = me.weaponId || state.activeWeaponId;
      if (state.lastRenderedWeaponId !== state.activeWeaponId) {
        state.lastRenderedWeaponId = state.activeWeaponId;
        const nextDef = SHARED?.WEAPONS[state.activeWeaponId];
        if (nextDef?.type === "melee") {
          state.equipAnim = 0;
          state.meleeAltStage = 0;
          triggerKnifeState(state.activeWeaponId, "draw", { force: true });
        } else {
          resetMeleeFsmToHidden();
          state.equipAnim = 1.0;
          fpsAudio.playEquip(state.activeWeaponId);
        }
      }
      const activeSkin = me.skinId || state.skinsMap[state.activeWeaponId] || "default";
      const activeWear = me.skinWear || getEquippedWearForWeapon(state.activeWeaponId);
      const skinKey = `${state.activeWeaponId}:${activeSkin}:${activeWear}`;
      if (state.appliedSkinKey !== skinKey) {
        state.appliedSkinKey = skinKey;
        const rig = weaponRigs.get(state.activeWeaponId);
        if (rig) applySkinToRig(rig, activeSkin, activeWear);
      }
      const hideViewmodel = Boolean(me.operatingTurretId || me.downed);
      const desiredWeaponVis = hideViewmodel ? "" : state.activeWeaponId;
      if (hudCache.visibleWeaponId !== desiredWeaponVis) {
        syncActiveViewmodelWeapon(desiredWeaponVis);
      }

      const wDef = SHARED?.WEAPONS[state.activeWeaponId];
      const skinDef = SHARED?.SKINS?.[activeSkin];
      const teamText = isPveMode ? "守护小队" : (me.team === "red" ? "红队 T" : "蓝队 CT");

      setTextCached(ui.promptRole, "promptRole", teamText);
      setTextCached(ui.teamBadge, "teamBadgeText", teamText);
      setClassCached(ui.teamBadge, "teamBadgeClass", `fps3d-team-badge ${me.team}`);
      setTextCached(ui.kdPill, "kdText", isPveMode ? `击杀 ${me.kills} · 伤 ${me.damage || 0}` : `${me.kills} / ${me.deaths} · 爆${me.headshots}`);
      setTextCached(ui.hpVal, "hpText", me.hp);
      setTextCached(ui.armorVal, "armorText", me.armor);

      if (ui.weaponSilhouette && state.lastHudSilId !== state.activeWeaponId) {
        state.lastHudSilId = state.activeWeaponId;
        setSilhouetteSvg(ui.weaponSilhouette, state.activeWeaponId);
      }
      const skinSuffix = skinDef && skinDef.id !== "default" ? ` [${skinDef.name}]` : "";
      const stSuffix = me.statTrak ? ` · ST™ ${Number(me.statTrakKills || 0)}` : "";
      setTextCached(ui.weaponName, "weaponName", `${wDef?.name || me.weaponId}${skinSuffix}${stSuffix}`);

      if (wDef?.type === "melee") {
        setTextCached(ui.ammoVal, "ammoText", "∞");
        setTextCached(ui.magVal, "magText", "");
        setDisplayCached(ui.reserveVal, "reserveDisplay", "none");
      } else if (wDef?.type === "c4") {
        setTextCached(ui.ammoVal, "ammoText", "C4");
        setTextCached(ui.magVal, "magText", "");
        setDisplayCached(ui.reserveVal, "reserveDisplay", "none");
      } else if (wDef?.type === "grenade") {
        setTextCached(ui.ammoVal, "ammoText", me.ammo);
        setTextCached(ui.magVal, "magText", "");
        setDisplayCached(ui.reserveVal, "reserveDisplay", "none");
      } else {
        setTextCached(ui.ammoVal, "ammoText", me.ammo);
        setTextCached(ui.magVal, "magText", `/ ${me.magSize}`);
        if (isPveMode && Number.isFinite(me.reserveAmmo)) {
          setDisplayCached(ui.reserveVal, "reserveDisplay", "inline");
          setTextCached(ui.reserveVal, "reserveText", `备 ${me.reserveAmmo}`);
        } else {
          setDisplayCached(ui.reserveVal, "reserveDisplay", "none");
        }
      }

      // Low ammo warning & green directional arrow toward nearest supply station
      const showLowAmmo = Boolean(
        isPveMode && snap?.status === "running" && me.alive && !me.downed &&
        wDef && wDef.magSize > 0 && Number.isFinite(me.reserveAmmo) && Number(me.reserveMax) > 0 &&
        ((me.ammo + me.reserveAmmo) / (wDef.magSize + me.reserveMax)) <= 0.25
      );
      setDisplayCached(ui.pveLowAmmo, "pveLowAmmoDisp", showLowAmmo ? "flex" : "none");
      if (showLowAmmo && ui.pveSupplyArrow) {
        const stations = SHARED?.MAPS?.reactor_core?.supplyStations || [];
        let nearest = stations[0];
        let bestD = Infinity;
        for (const s of stations) {
          const d = Math.hypot(s.x - state.localPos.x, s.z - state.localPos.z);
          if (d < bestD) { bestD = d; nearest = s; }
        }
        if (nearest) {
          const dx = nearest.x - state.localPos.x;
          const dz = nearest.z - state.localPos.z;
          const fwd = dx * (-Math.sin(state.yaw)) + dz * (-Math.cos(state.yaw));
          const right = dx * Math.cos(state.yaw) + dz * (-Math.sin(state.yaw));
          const deg = Math.atan2(right, fwd) * (180 / Math.PI);
          ui.pveSupplyArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        }
      }

      // Turret HUD + Reticle Gauge & Yaw Limit Scale
      const activeTurret = isPveMode && me.operatingTurretId && snap?.pve?.turrets
        ? snap.pve.turrets.find((t) => t.id === me.operatingTurretId)
        : null;
      const tDef = activeTurret
        ? (SHARED?.MAPS?.reactor_core?.turrets || []).find((t) => t.id === activeTurret.id)
        : null;
      setDisplayCached(ui.pveTurretHud, "pveTurretDisp", activeTurret ? "block" : "none");
      setDisplayCached(ui.pveTurretReticle, "pveTurretReticleDisp", activeTurret ? "block" : "none");
      if (activeTurret) {
        let ringDeg = 0;
        let ringColor = "#22d3ee";
        if (activeTurret.kind === "gatling") {
          setTextCached(ui.pveTurretTitle, "pveTurretTitle", "火神加特林 · 正面防盾(-70%)");
          setTextCached(ui.pveTurretText, "pveTurretText", activeTurret.overheated ? `过热锁定 (${(activeTurret.cooldownMs / 1000).toFixed(1)}s)` : `热量 ${activeTurret.heat}%`);
          ringDeg = Math.round((clamp(activeTurret.heat || 0, 0, 100) / 100) * 360);
          ringColor = activeTurret.overheated ? "#ef4444" : (activeTurret.heat > 70 ? "#f59e0b" : "#22d3ee");
          if (ui.pveTurretFill) {
            ui.pveTurretFill.style.width = `${activeTurret.heat}%`;
            ui.pveTurretFill.className = activeTurret.overheated ? "is-hot" : "";
          }
          if (ui.pveTurretFireHint) {
            setTextCached(ui.pveTurretFireHint, "pveTurretFireTxt", "连续压制 (注意控温)");
          }
        } else {
          setTextCached(ui.pveTurretTitle, "pveTurretTitle", "天罚电磁轨道炮 · 破盾打断");
          if (activeTurret.cooldownMs > 0) {
            const cdFrac = clamp(1 - activeTurret.cooldownMs / 18000, 0, 1);
            setTextCached(ui.pveTurretText, "pveTurretText", `全队共享冷却 ${(activeTurret.cooldownMs / 1000).toFixed(1)}s`);
            ringDeg = Math.round(cdFrac * 360);
            ringColor = "#ef4444";
            if (ui.pveTurretFill) {
              ui.pveTurretFill.style.width = `${Math.round(cdFrac * 100)}%`;
              ui.pveTurretFill.className = "is-hot";
            }
          } else if (activeTurret.charging) {
            const pct = Math.round((activeTurret.chargePct || 0) * 100);
            setTextCached(ui.pveTurretText, "pveTurretText", `磁轨蓄力 ${pct}%`);
            ringDeg = Math.round((pct / 100) * 360);
            ringColor = "#facc15";
            if (ui.pveTurretFill) {
              ui.pveTurretFill.style.width = `${pct}%`;
              ui.pveTurretFill.className = "";
            }
          } else {
            setTextCached(ui.pveTurretText, "pveTurretText", "高能就绪 · 按住左键 1.2s");
            ringDeg = 360;
            ringColor = "#22c55e";
            if (ui.pveTurretFill) {
              ui.pveTurretFill.style.width = "100%";
              ui.pveTurretFill.className = "is-ready";
            }
          }
          if (ui.pveTurretFireHint) {
            setTextCached(ui.pveTurretFireHint, "pveTurretFireTxt", "按住 1.2s 蓄力穿透射线");
          }
        }
        if (ui.pveTurretRing) {
          ui.pveTurretRing.style.setProperty("--tret-deg", `${ringDeg}deg`);
          ui.pveTurretRing.style.setProperty("--tret-color", ringColor);
        }
        if (tDef && ui.pveTurretYawThumb) {
          let relYaw = state.yaw - tDef.baseYaw;
          while (relYaw > Math.PI) relYaw -= Math.PI * 2;
          while (relYaw < -Math.PI) relYaw += Math.PI * 2;
          const normYaw = clamp(relYaw / (tDef.maxYawOffset || 1), -1, 1);
          ui.pveTurretYawThumb.style.left = `${50 - normYaw * 46}%`;
          ui.pveTurretYawThumb.classList.toggle("at-limit", Math.abs(normYaw) > 0.94);
          if (ui.pveTurretYawLim) {
            const maxDeg = Math.round(((tDef.maxYawOffset || 1) * 180) / Math.PI);
            setTextCached(ui.pveTurretYawLim, "tretYawLim", `射界 ±${maxDeg}°`);
          }
          if (ui.pveTurretPitch) {
            setTextCached(ui.pveTurretPitch, "tretPitch", `俯仰 ${Math.round((state.pitch * 180) / Math.PI)}°`);
          }
        }
      }

      // Contextual [E] interact prompt & channel bar (PvE or Demolition plant/defuse)
      const isDemoMode = Boolean((snap?.mode || state.activeMode) === "demolition");
      let interactable = isPveMode && snap?.status === "running" ? findNearestPveInteractable(me, snap) : null;
      if (!interactable && isDemoMode && snap?.status === "running" && me.alive && snap.demolition) {
        const d = snap.demolition;
        const bomb = d.bomb || {};
        if (bomb.planting && bomb.planting.userId === me.userId) {
          interactable = {
            action: "c4_plant",
            label: `正在安放 C4 (${bomb.planting.siteLabel || bomb.planting.siteId || ""}) · ${(Math.max(0, bomb.planting.remainingMs || 0) / 1000).toFixed(1)}s`,
            channelPct: bomb.planting.progress || 0
          };
          if (performance.now() - state.bombPlantAudioLastAt >= 520) {
            state.bombPlantAudioLastAt = performance.now();
            fpsAudio.playBombCue("c4_plant_tick", 0.34);
          }
        } else if (bomb.defusing && bomb.defusing.userId === me.userId) {
          interactable = {
            action: "c4_defuse",
            label: `正在拆除 C4 · ${(Math.max(0, bomb.defusing.remainingMs || 0) / 1000).toFixed(1)}s`,
            channelPct: bomb.defusing.progress || 0
          };
        } else if (d.phase === "live" && me.team === "red" && bomb.state === "carried" && bomb.carrierId === me.userId) {
          const site = SHARED?.getBombsiteAt?.(snap.mapId || state.activeMapId, me.x, me.y, me.z);
          if (site) {
            interactable = {
              action: "c4_plant",
              label: `长按 [E] 或切 [5] 在 ${site.label} 安放 C4`,
              channelPct: 0
            };
          }
        } else if (d.phase === "planted" && me.team === "blue" && bomb.state === "planted") {
          const dist = Math.hypot((me.x || 0) - (bomb.x || 0), (me.z || 0) - (bomb.z || 0));
          if (dist <= 2.4 && Math.abs((me.y || 0) - (bomb.y || 0)) <= 1.8) {
            interactable = {
              action: "c4_defuse",
              label: `长按 [E] 拆除 ${bomb.site || ""} 包点 C4 炸弹`,
              channelPct: 0
            };
          }
        }
      }
      setDisplayCached(ui.pveInteractPrompt, "pveInteractDisp", interactable ? "flex" : "none");
      if (interactable) {
        const cleanLabel = String(interactable.label || "").replace(/^\[E\]\s*/, "");
        if (ui.pveInteractKey) {
          setDisplayCached(ui.pveInteractKey, "pveInterKeyDisp", interactable.action ? "inline-flex" : "none");
        }
        setTextCached(ui.pveInteractText, "pveInteractText", cleanLabel);
        const pct = Math.round((interactable.channelPct || 0) * 100);
        setDisplayCached(ui.pveChannelBar, "pveChanDisp", pct > 0 ? "block" : "none");
        if (ui.pveChannelFill) ui.pveChannelFill.style.width = `${pct}%`;
      }

      // Downed HUD
      const showDowned = Boolean(isPveMode && snap?.status === "running" && me.alive && me.downed);
      setDisplayCached(ui.pveDownedHud, "pveDownedDisp", showDowned ? "flex" : "none");
      if (showDowned && ui.pveDownedTimer) {
        setTextCached(ui.pveDownedTimer, "pveDownedTimer", `${(Math.max(0, me.downedRemainMs || 0) / 1000).toFixed(1)}s`);
      }

      const gr = me.grenades || {};
      setTextCached(ui.utilHe, "heText", `4×${gr.hegrenade || 0}`);
      setClassCached(ui.utilHe, "heClass", `util-chip${me.weaponId === "hegrenade" ? " active" : ""}${!gr.hegrenade ? " empty" : ""}`);
      setTextCached(ui.utilSmoke, "smokeText", `烟×${gr.smokegrenade || 0}`);
      setClassCached(ui.utilSmoke, "smokeClass", `util-chip${me.weaponId === "smokegrenade" ? " active" : ""}${!gr.smokegrenade ? " empty" : ""}`);
      setTextCached(ui.utilFlash, "flashText", `闪×${gr.flashbang || 0}`);
      setClassCached(ui.utilFlash, "flashClass", `util-chip${me.weaponId === "flashbang" ? " active" : ""}${!gr.flashbang ? " empty" : ""}`);
      if (ui.utilMolotov) {
        setTextCached(ui.utilMolotov, "molotovText", `火×${gr.molotov || 0}`);
        setClassCached(ui.utilMolotov, "molotovClass", `util-chip${me.weaponId === "molotov" ? " active" : ""}${!gr.molotov ? " empty" : ""}`);
      }
      if (ui.utilC4) {
        const isDemoMode = Boolean((snap?.mode || state.activeMode) === "demolition");
        const hasC4 = Boolean(
          isDemoMode &&
          me.alive &&
          me.team === "red" &&
          snap?.demolition?.bomb?.state === "carried" &&
          snap.demolition.bomb.carrierId === me.userId
        );
        setDisplayCached(ui.utilC4, "c4Display", hasC4 ? "inline-flex" : "none");
        if (hasC4) {
          setClassCached(ui.utilC4, "c4Class", `util-chip util-c4${me.weaponId === "c4" ? " active" : ""}`);
        }
      }
      if (ui.utilStim) {
        setDisplayCached(ui.utilStim, "stimDisplay", isPveMode ? "inline-flex" : "none");
        if (isPveMode) {
          const sCount = Number(me.stimCount ?? 0);
          const sCdMs = Math.max(0, Number(me.stimCooldownMs || 0));
          const sChanPct = Number(me.stimChannelPct || 0);
          const sHot = Boolean(me.stimHotActive);
          const sLabel = sChanPct > 0
            ? `注射 ${Math.round(sChanPct * 100)}%`
            : (sCdMs > 0 ? `5/H 针×${sCount} (${Math.ceil(sCdMs / 1000)}s)` : `5/H 针×${sCount}`);
          setTextCached(ui.utilStim, "stimText", sLabel);
          setClassCached(
            ui.utilStim,
            "stimClass",
            `util-chip util-stim${sChanPct > 0 ? " is-channeling" : (sCdMs > 0 ? " is-cooldown" : (sHot ? " active" : ""))}${sCount <= 0 && sChanPct <= 0 ? " empty" : ""}`
          );
        }
      }
      if (ui.stimVignette) {
        const showGreenVignette = Boolean(
          isPveMode && snap?.status === "running" && me.alive && !me.downed &&
          ((me.stimChannelPct || 0) > 0 || me.stimHotActive)
        );
        ui.stimVignette.classList.toggle("is-active", showGreenVignette);
      }

      const isScope = wDef?.adsType === "scope";
      const isMelee = wDef?.type === "melee";
      const isGrenade = wDef?.type === "grenade";
      const isC4 = wDef?.type === "c4";
      if (ui.adsTag) {
        if (!isMelee && !isGrenade && !isC4 && state.adsLevel > 0) {
          setTextCached(ui.adsTag, "adsText", isScope ? (state.adsLevel === 2 ? "5.0x" : "2.5x") : "ADS");
          setDisplayCached(ui.adsTag, "adsDisplay", "inline-block");
        } else {
          setDisplayCached(ui.adsTag, "adsDisplay", "none");
        }
      }

      setDisplayCached(ui.scopeOverlay, "scopeDisplay", (me.alive && isScope && state.adsLevel > 0) ? "flex" : "none");
      setTextCached(ui.scopeZoom, "scopeZoom", state.adsLevel === 2 ? "5.0x" : "2.5x");
      if (ui.crosshair) {
        setDisplayCached(ui.crosshair, "crosshairDisplay", (me.alive && !activeTurret && (!isScope || state.adsLevel === 0)) ? "block" : "none");
        const adsClass = !isScope && !isMelee && !isGrenade && !isC4 && state.adsLevel > 0;
        if (hudCache.crosshairAds !== adsClass) {
          hudCache.crosshairAds = adsClass;
          ui.crosshair.classList.toggle("is-ads", adsClass);
        }
      }

      const nowMs = performance.now();
      const reloading = isCurrentlyReloading(me);
      if (ui.reloadBar && ui.reloadFill) {
        setDisplayCached(ui.reloadBar, "reloadDisplay", reloading ? "block" : "none");
        if (reloading) {
          const wPct = `${Math.round(getReloadProgress(me, nowMs) * 100)}%`;
          if (hudCache.reloadWidth !== wPct) {
            hudCache.reloadWidth = wPct;
            ui.reloadFill.style.width = wPct;
          }
        }
      }

      if (ui.respawnOverlay) {
        const showRespawn = snap?.status === "running" && !me.alive && snap?.mode !== "demolition";
        setDisplayCached(ui.respawnOverlay, "respawnDisplay", showRespawn ? "flex" : "none");
        if (showRespawn && ui.respawnCountdown) {
          setTextCached(ui.respawnCountdown, "respawnText", `${(Math.max(0, me.respawnMs || 0) / 1000).toFixed(1)} 秒后复活`);
        }
      }
    } else {
      if (hudCache.visibleWeaponId) syncActiveViewmodelWeapon("");
      setDisplayCached(ui.scopeOverlay, "scopeDisplay", "none");
      setDisplayCached(ui.crosshair, "crosshairDisplay", "none");
      setDisplayCached(ui.respawnOverlay, "respawnDisplay", "none");
      setDisplayCached(ui.pveTurretHud, "pveTurretDisp", "none");
      setDisplayCached(ui.pveTurretReticle, "pveTurretReticleDisp", "none");
      setDisplayCached(ui.pveInteractPrompt, "pveInteractDisp", "none");
      setDisplayCached(ui.pveLowAmmo, "pveLowAmmoDisp", "none");
      setDisplayCached(ui.pveDownedHud, "pveDownedDisp", "none");
      setDisplayCached(ui.utilC4, "c4Display", "none");
    }

    // Demolition match HUD & dead spectator banner
    const isDemoHudActive = Boolean((snap?.mode || state.activeMode) === "demolition" && snap?.status === "running" && snap?.demolition);
    if (ui.demoHud) {
      setDisplayCached(ui.demoHud, "demoHudDisp", isDemoHudActive ? "flex" : "none");
      if (isDemoHudActive) {
        const d = snap.demolition;
        const bomb = d.bomb || {};
        const redAlive = d.aliveCounts?.red ?? 0;
        const blueAlive = d.aliveCounts?.blue ?? 0;
        const halfLabel = d.halftimeSwapped ? "下半场" : "上半场";
        setTextCached(ui.demoRedAlive, "demoRedAlive", redAlive);
        setTextCached(ui.demoBlueAlive, "demoBlueAlive", blueAlive);
        setTextCached(ui.demoRedScore, "demoRedScore", snap.teamScores?.red ?? 0);
        setTextCached(ui.demoBlueScore, "demoBlueScore", snap.teamScores?.blue ?? 0);
        setTextCached(ui.demoRoundBadge, "demoRoundBadge", `第 ${d.subRound} 回合 · 先胜 ${d.winTarget || 5} 局 · ${halfLabel}`);
        const remainSec = Math.ceil((d.phase === "planted" ? (bomb.explodeRemainingMs || 0) : (d.phaseRemainingMs || 0)) / 1000);
        const mm = String(Math.floor(remainSec / 60)).padStart(2, "0");
        const ss = String(remainSec % 60).padStart(2, "0");
        setTextCached(ui.demoTimer, "demoTimer", d.phase === "planted" ? `C4 ${remainSec}s` : (d.phase === "freeze" ? `准备 ${remainSec}s` : `${mm}:${ss}`));
        ui.demoHud.classList.toggle("is-freeze", d.phase === "freeze");
        ui.demoHud.classList.toggle("is-planted", d.phase === "planted");

        let bombTxt = "等待回合...";
        if (d.phase === "round_over" && d.lastRoundResult?.message) {
          bombTxt = d.lastRoundResult.message;
        } else if (bomb.state === "planted") {
          bombTxt = `⚠ C4 已安放在 ${bomb.site || ""} 包点！`;
        } else if (bomb.state === "dropped") {
          bombTxt = me?.team === "red" ? "C4 已掉落，靠近自动拾取！" : "潜伏者 C4 已掉落";
        } else if (bomb.state === "carried") {
          if (me && bomb.carrierId === me.userId) {
            bombTxt = d.phase === "freeze" ? "你携带 C4 · 冻结倒计时" : "你携带 C4！按 [5]/进包点按 [E] 下包";
          } else {
            bombTxt = `${bomb.carrierName || "潜伏者"} 携带 C4`;
          }
        } else if (d.phase === "freeze") {
          bombTxt = "冻结备战期 · 可按 B 更换武器";
        }
        setTextCached(ui.demoBombStatus, "demoBombStatus", bombTxt);
      }
    }
    if (ui.demoSpectateBar) {
      const showSpectate = Boolean(isDemoHudActive && state.joined && me && !me.alive);
      setDisplayCached(ui.demoSpectateBar, "demoSpectateDisp", showSpectate ? "flex" : "none");
      if (showSpectate && ui.demoSpectateName) {
        const target = getSpectateTeammate(snap, me);
        setTextCached(ui.demoSpectateName, "demoSpecName", target ? `${target.username} (${target.hp} HP)` : "无存活队友");
      }
    }

    if (snap && (ui.cs2EndHud || ui.pveDefeatHud || ui.roundOverlay)) {
      const ended = snap.status === "ended";
      const isPve = snap.mode === "pve_boss";
      const isPveVictory = Boolean(isPve && (snap.pve?.victory || snap.winnerTeam === "blue"));
      const isPveDefeat = Boolean(isPve && !isPveVictory);
      setDisplayCached(ui.vitalsHud, "vitalsDisplay", ended ? "none" : "flex");
      setDisplayCached(ui.weaponHud, "weaponHudDisplay", ended ? "none" : "flex");
      setDisplayCached(ui.topHud, "topHudDisplay", ended ? "none" : "flex");
      setDisplayCached(ui.minimapWrap, "minimapDisplay", ended ? "none" : "block");
      if (ended) {
        if (!state.lastRoundEnded) {
          state.lastRoundEnded = true;
          state.endShowDetail = false;
          if (document.pointerLockElement === canvas && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch (_) {}
          }
          if (state.buyOpen) closeBuyOverlay();
        }
        setDisplayCached(ui.cs2EndHud, "cs2EndDisplay", (!state.endShowDetail && !isPveDefeat) ? "block" : "none");
        setDisplayCached(ui.pveDefeatHud, "pveDefeatDisplay", (!state.endShowDetail && isPveDefeat) ? "flex" : "none");
        setDisplayCached(ui.roundOverlay, "roundDisplay", state.endShowDetail ? "flex" : "none");
        if (ui.roundOverlay) {
          const roundCardEl = ui.roundOverlay.querySelector(".fps3d-round-card");
          if (roundCardEl) roundCardEl.classList.toggle("is-defeat", isPveDefeat);
        }
        if (ui.roundBackBtn) {
          ui.roundBackBtn.textContent = isPveDefeat ? "返回战败结算" : "返回实景队列";
        }

        const redScore = snap.teamScores?.red || 0;
        const blueScore = snap.teamScores?.blue || 0;
        const roundPlayers = Array.isArray(snap.players) ? snap.players : [];
        let roundSig = `${snap.round || 0}:${snap.mode || ""}:${snap.winnerTeam || ""}:${snap.pve?.victory ? 1 : 0}:${snap.pve?.failReason || ""}:${snap.pve?.phase || ""}:${snap.pve?.boss?.hp || 0}:${redScore}:${blueScore}:${snap.roundDurationMs || 0}:${getActiveSelfUserId()}|`;
        for (let i = 0; i < roundPlayers.length; i++) {
          const p = roundPlayers[i];
          roundSig += `${p.userId}:${p.team}:${p.kills}:${p.deaths}:${p.headshots}:${p.damage || 0}:${p.bossDamage || 0}:${p.healingDone || 0}:${p.revives || 0}:${p.pveReward || 0}:${p.bestStreak || 0};`;
        }
        if (hudCache.roundSig !== roundSig) {
          hudCache.roundSig = roundSig;
          if (isPveDefeat) {
            clearEndLineup();
            state.endLineupAnimSec = 0;
            renderPveDefeatPanel(snap);
          } else {
            syncEndLineupStage(snap);
            renderSettlementPanel(snap, {
              kicker: ui.cs2Kicker,
              title: ui.cs2Title,
              redScore: ui.cs2RedScore,
              blueScore: ui.cs2BlueScore,
              duration: ui.cs2Duration
            }, {
              kickerPrefix: isPve
                ? `反应堆核心 PvE · 第 ${Math.max(1, Number(snap.round || 1))} 战守护胜利`
                : `第 ${Math.max(1, Number(snap.round || 1))} 局结束 · 赛后实景队列`
            });
          }
          renderSettlementPanel(snap, {
            kicker: ui.roundKicker,
            title: ui.roundTitle,
            redScore: ui.roundRedScore,
            blueScore: ui.roundBlueScore,
            duration: ui.roundDuration,
            highlights: ui.roundHighlights,
            scoreboard: ui.roundScoreboard
          }, {
            kickerPrefix: isPveDefeat
              ? `反应堆核心 PvE · 第 ${Math.max(1, Number(snap.round || 1))} 战战败明细`
              : `第 ${Math.max(1, Number(snap.round || 1))} 局结束 · 详细战报`
          });
        }
        const remSec = Math.max(1, Math.ceil((snap.restartInMs || 0) / 1000));
        const countdownText = `${remSec} 秒后自动开始下一局`;
        setTextCached(ui.restartTip, "restartTip", countdownText);
        setTextCached(ui.cs2RestartTip, "cs2RestartTip", `${remSec}s 后下一局`);
        setTextCached(ui.pveDefeatRestartTip, "pveDefeatRestartTip", `${remSec} 秒后自动重开反应堆核心`);
      } else {
        if (state.lastRoundEnded) {
          state.lastRoundEnded = false;
          state.endShowDetail = false;
          clearEndLineup();
        }
        setDisplayCached(ui.cs2EndHud, "cs2EndDisplay", "none");
        setDisplayCached(ui.pveDefeatHud, "pveDefeatDisplay", "none");
        setDisplayCached(ui.roundOverlay, "roundDisplay", "none");
        hudCache.roundSig = "";
      }
    }

    const isDuel = state.activeMode === "duel";
    const isPveBtn = state.activeMode === "pve_boss";
    const isDemoBtn = state.activeMode === "demolition";
    setTextCached(
      ui.joinBtn,
      "joinText",
      state.joined
        ? (isDuel ? "退出决斗" : (isPveBtn ? "退出团本" : (isDemoBtn ? "退出爆破" : "退出死斗")))
        : (isDuel ? "加入决斗" : (isPveBtn ? "加入团本" : (isDemoBtn ? "加入爆破" : "加入死斗")))
    );
    setDisplayCached(
      ui.lockPrompt,
      "lockDisplay",
      (state.isOpen && state.joined && !state.pointerLocked && !state.buyOpen) ? "block" : "none"
    );
    if (state.buyOpen) {
      const counts = state.snapshot?.teamCounts || { red: 0, blue: 0 };
      setTextCached(ui.redCountTip, "buyRedCount", counts.red);
      setTextCached(ui.blueCountTip, "buyBlueCount", counts.blue);
    }
  }

  function renderKillFeed(feed) {
    if (!ui.killFeed) return;
    const sig = feed.map((e) => e.id).join(",");
    if (sig === state.lastKillFeedSig) return;
    state.lastKillFeedSig = sig;
    ui.killFeed.textContent = "";
    feed.slice(0, 5).forEach((e) => {
      const row = document.createElement("div");
      row.className = "fps3d-kill-entry";
      const kSpan = document.createElement("span");
      kSpan.className = e.killerTeam === "red" ? "k-red" : "k-blue";
      kSpan.textContent = e.killerName;
      const wSpan = document.createElement("span");
      wSpan.className = "k-wpn";
      wSpan.textContent = `[${e.weaponName}]`;
      const vSpan = document.createElement("span");
      vSpan.className = e.victimTeam === "red" ? "k-red" : "k-blue";
      vSpan.textContent = e.victimName;
      row.append(kSpan, wSpan);
      if (e.headshot) {
        const hs = document.createElement("span");
        hs.className = "k-hs";
        hs.textContent = "爆头";
        row.appendChild(hs);
      }
      row.appendChild(vSpan);
      ui.killFeed.appendChild(row);
    });
  }

  function getActiveSelfUserId() {
    return state.selfUserId || (typeof myIdentity !== "undefined" ? myIdentity?.userId : "") || "";
  }

  function calcPlayerMetrics(p) {
    const kills = Number(p?.kills || 0);
    const deaths = Number(p?.deaths || 0);
    const headshots = Number(p?.headshots || 0);
    const damage = Math.round(Number(p?.damage || 0));
    const bestStreak = Number(p?.bestStreak || p?.streak || 0);
    const kdVal = deaths > 0 ? kills / deaths : kills;
    const hsRate = kills > 0 ? Math.round((headshots / kills) * 100) : 0;
    return {
      kills,
      deaths,
      headshots,
      damage,
      bestStreak,
      kdStr: kdVal.toFixed(2),
      hsRateStr: `${hsRate}%`
    };
  }

  function buildSettlementTeamBlock(teamKey, titleText, teamPlayers, teamScore, mvpUserId, selfId, awardsByUser = null) {
    const block = document.createElement("div");
    block.className = "fps3d-settle-team-block";

    const head = document.createElement("div");
    head.className = `fps3d-settle-team-head ${teamKey}`;
    const leftTitle = document.createElement("span");
    leftTitle.textContent = `${titleText} (${teamPlayers.length} 人)`;
    const rightScore = document.createElement("span");
    rightScore.textContent = `总击杀 ${teamScore}`;
    head.append(leftTitle, rightScore);
    block.appendChild(head);

    const headerRow = document.createElement("div");
    headerRow.className = "fps3d-settle-grid-row is-head";
    ["玩家", "杀 / 死", "K/D", "爆头", "伤害", "连杀"].forEach((col, idx) => {
      const span = document.createElement("span");
      if (idx > 0) span.className = "fps3d-settle-num";
      span.textContent = col;
      headerRow.appendChild(span);
    });
    block.appendChild(headerRow);

    teamPlayers.forEach((p) => {
      const m = calcPlayerMetrics(p);
      const row = document.createElement("div");
      const isSelf = !!selfId && p.userId === selfId;
      row.className = `fps3d-settle-grid-row${isSelf ? " is-self" : ""}`;

      const nameCell = document.createElement("div");
      nameCell.className = "fps3d-settle-player";
      const nm = document.createElement("span");
      nm.textContent = p.username || "玩家";
      nameCell.appendChild(nm);

      if (mvpUserId && p.userId === mvpUserId) {
        const mvpTag = document.createElement("span");
        mvpTag.className = "fps3d-tag-mini mvp";
        mvpTag.textContent = "MVP";
        nameCell.appendChild(mvpTag);
      }
      const awardBadge = awardsByUser?.get?.(p.userId);
      if (awardBadge) {
        const awTag = document.createElement("span");
        awTag.className = "fps3d-tag-mini award";
        awTag.textContent = awardBadge.title;
        nameCell.appendChild(awTag);
      }
      if (isSelf) {
        const meTag = document.createElement("span");
        meTag.className = "fps3d-tag-mini me";
        meTag.textContent = "我";
        nameCell.appendChild(meTag);
      }

      const kdCell = document.createElement("span");
      kdCell.className = "fps3d-settle-num";
      kdCell.textContent = `${m.kills} / ${m.deaths}`;

      const ratioCell = document.createElement("span");
      ratioCell.className = "fps3d-settle-num";
      ratioCell.textContent = m.kdStr;

      const hsCell = document.createElement("span");
      hsCell.className = "fps3d-settle-num";
      hsCell.textContent = `${m.headshots} (${m.hsRateStr})`;

      const dmgCell = document.createElement("span");
      dmgCell.className = "fps3d-settle-num";
      dmgCell.textContent = String(m.damage);

      const streakCell = document.createElement("span");
      streakCell.className = "fps3d-settle-num";
      streakCell.textContent = String(m.bestStreak);

      row.append(nameCell, kdCell, ratioCell, hsCell, dmgCell, streakCell);
      block.appendChild(row);
    });

    return block;
  }

  function makeHighlightCard(labelText, mainText, subText, isMvp = false) {
    const box = document.createElement("div");
    box.className = `fps3d-hl-box${isMvp ? " is-mvp" : ""}`;
    const lb = document.createElement("div");
    lb.className = "fps3d-hl-label";
    lb.textContent = labelText;
    const mn = document.createElement("div");
    mn.className = "fps3d-hl-main";
    mn.textContent = mainText;
    const sb = document.createElement("div");
    sb.className = "fps3d-hl-sub";
    sb.textContent = subText;
    box.append(lb, mn, sb);
    return box;
  }

  function renderPveDefeatPanel(snap) {
    if (!snap || !ui.pveDefeatHud) return;
    const pve = snap.pve || {};
    const boss = pve.boss || {};
    const bossHp = Math.max(0, Number(boss.hp || 0));
    const bossMax = Math.max(1, Number(boss.maxHp || 1));
    const bossPct = clamp((bossHp / bossMax) * 100, 0, 100);
    const phaseMap = {
      prep: "准备阶段",
      spawn_intro: "泰坦登场",
      p1: "P1 常规交战",
      transition: "P2 阶段转折",
      p2: "P2 过载狂暴",
      p3: "P3 最终核爆期"
    };
    const reasonMap = {
      team_wiped: "全队倒地无人支援，反应堆防线彻底崩盘",
      time_up: "超过 10 分钟作战时限，反应堆核心临界失控",
      timeout: "超过 10 分钟作战时限，反应堆核心临界失控",
      teacher_end: "当前行动已被教师管理员强制中止",
      wiped: "防守阵地失守，泰坦夺回反应堆核心"
    };
    const failKey = String(pve.failReason || "wiped");
    const isTimeout = failKey === "time_up" || failKey === "timeout";
    const players = (Array.isArray(snap.players) ? snap.players : [])
      .slice()
      .sort((a, b) => (b.damage || 0) - (a.damage || 0) || (b.healingDone || 0) - (a.healingDone || 0));
    const selfId = getActiveSelfUserId();
    const selfPlayer = selfId ? players.find((p) => p.userId === selfId) : null;
    const myReward = Number(selfPlayer?.pveReward || 0);

    if (ui.pveDefeatKicker) {
      ui.pveDefeatKicker.textContent = `CRITICAL FAILURE · 第 ${Math.max(1, Number(snap.round || 1))} 战失守`;
    }
    if (ui.pveDefeatTitle) {
      ui.pveDefeatTitle.textContent = isTimeout ? "任务失败 · 反应堆临界失控" : "任务失败 · 守护小队团灭";
    }
    if (ui.pveDefeatReason) {
      ui.pveDefeatReason.textContent = `失败原因：${reasonMap[failKey] || reasonMap.wiped}`;
    }
    if (ui.pveDefeatPhase) {
      ui.pveDefeatPhase.textContent = `止步：${phaseMap[pve.phase] || "攻坚阶段"}`;
    }
    if (ui.pveDefeatDuration) {
      ui.pveDefeatDuration.textContent = `耗时 ${formatTime(snap.roundDurationMs || 0)}`;
    }
    if (ui.pveDefeatReward) {
      ui.pveDefeatReward.textContent = myReward > 0
        ? `阶段保底 +${myReward} 积分`
        : ((snap.roundDurationMs || 0) < 60000 ? "作战不满 60s · 无保底积分" : "未突破 P2 (70%) · +0 积分");
    }
    if (ui.pveDefeatBossHpText) {
      ui.pveDefeatBossHpText.textContent = `剩余 ${Math.round(bossHp)} / ${Math.round(bossMax)} HP (${bossPct.toFixed(1)}%)`;
    }
    if (ui.pveDefeatBossFill) {
      ui.pveDefeatBossFill.style.width = `${bossPct.toFixed(1)}%`;
    }

    if (ui.pveDefeatRoster) {
      ui.pveDefeatRoster.textContent = "";
      const hdr = document.createElement("div");
      hdr.className = "fps3d-defeat-row hdr";
      ["干员", "总伤害 (对Boss)", "炮台 / 破盾打断", "治疗 / 救援", "阵亡", "保底积分"].forEach((col, ci) => {
        const sp = document.createElement("span");
        if (ci === 5) sp.style.textAlign = "right";
        sp.textContent = col;
        hdr.appendChild(sp);
      });
      ui.pveDefeatRoster.appendChild(hdr);

      if (players.length === 0) {
        const empty = document.createElement("div");
        empty.className = "arena-scoreboard-empty";
        empty.textContent = "本局暂无参战人员记录";
        ui.pveDefeatRoster.appendChild(empty);
      } else {
        players.forEach((p) => {
          const row = document.createElement("div");
          row.className = `fps3d-defeat-row${selfId && p.userId === selfId ? " is-me" : ""}`;

          const nameCell = document.createElement("div");
          nameCell.className = "fps3d-defeat-player";
          const nm = document.createElement("strong");
          nm.textContent = p.username || "干员";
          nameCell.appendChild(nm);
          if (selfId && p.userId === selfId) {
            const tag = document.createElement("span");
            tag.className = "fps3d-tag-mini me";
            tag.textContent = "我";
            nameCell.appendChild(tag);
          }

          const dmgCell = document.createElement("span");
          dmgCell.textContent = `${Math.round(p.damage || 0)} (${Math.round(p.bossDamage || 0)})`;

          const techCell = document.createElement("span");
          techCell.textContent = `${Math.round(p.turretDamage || 0)} / ${p.bossInterrupts || 0}次`;

          const supCell = document.createElement("span");
          supCell.textContent = `${Math.round(p.healingDone || 0)} / ${p.revives || 0}救`;

          const deathCell = document.createElement("span");
          deathCell.textContent = String(p.deaths || 0);

          const ptsCell = document.createElement("span");
          ptsCell.className = "fps3d-defeat-pts";
          ptsCell.textContent = p.pveReward > 0 ? `+${p.pveReward}` : "0";

          row.append(nameCell, dmgCell, techCell, supCell, deathCell, ptsCell);
          ui.pveDefeatRoster.appendChild(row);
        });
      }
    }

    if (ui.pveDefeatAdvice) {
      const totalInterrupts = players.reduce((s, p) => s + (p.bossInterrupts || 0), 0);
      const totalRevives = players.reduce((s, p) => s + (p.revives || 0), 0);
      const totalDeaths = players.reduce((s, p) => s + (p.deaths || 0), 0);
      if (isTimeout) {
        ui.pveDefeatAdvice.textContent = "战斗超时：建议分散绕背集火泰坦背部黄色能量核心（2.0x 暴击），配合二楼加特林清场节省正面对耗时间。";
      } else if ((pve.phase === "p2" || pve.phase === "p3" || bossPct < 70) && totalInterrupts === 0) {
        ui.pveDefeatAdvice.textContent = "未触发轨道炮打断：泰坦施放「高能激光扫射」或「P3 过载护盾」时，尽快由二楼北侧「天罚」电磁轨道炮充能轰击核心可强制眩晕 3 秒！";
      } else if (totalDeaths >= Math.max(1, players.length) && totalRevives === 0) {
        ui.pveDefeatAdvice.textContent = "缺乏倒地救援：队友倒地有 20 秒抢救窗口，靠近按住 E 或切换「生命治疗枪」急救可避免减员导致全队团灭。";
      } else if (bossPct > 70) {
        ui.pveDefeatAdvice.textContent = "破盾节奏偏慢：1F 东西南补给站可无限补充弹药，优先用 M249 / 磁暴步枪清理冲锋怪群，再拉扯 Boss 露背输出。";
      } else {
        ui.pveDefeatAdvice.textContent = `已压制泰坦至 ${bossPct.toFixed(0)}% 残血！下局注意 P3 全屏过载时躲入 4 根防爆柱后方视野盲区规避致命脉冲。`;
      }
    }
  }

  function renderSettlementPanel(data, targetEls, opts = {}) {
    if (!data || !targetEls) return;
    const isPve = data.mode === "pve_boss";
    const redScore = Number(data.teamScores?.red || 0);
    const blueScore = Number(data.teamScores?.blue || 0);
    const winnerTeam = data.winnerTeam || (redScore > blueScore ? "red" : (blueScore > redScore ? "blue" : "draw"));
    const pveVictory = Boolean(data.pve?.victory || winnerTeam === "blue");
    const titleText = isPve
      ? (pveVictory ? "反应堆泰坦已击溃！守护胜利" : "守护小队失守 · 反应堆失控")
      : (winnerTeam === "red"
        ? "红队 T 获胜！"
        : (winnerTeam === "blue" ? "蓝队 CT 获胜！" : "势均力敌 · 平局"));
    const titleClass = isPve
      ? (pveVictory ? "win-blue" : "win-red")
      : (winnerTeam === "red" ? "win-red" : (winnerTeam === "blue" ? "win-blue" : "win-draw"));

    if (targetEls.kicker) {
      const roundArena = getActiveArenaMeta(data.mode || state.activeMode, data.mapId || state.activeMapId);
      targetEls.kicker.textContent = opts.kickerPrefix || `${roundArena.shortLabel} · 第 ${Math.max(1, Number(data.round || 1))} 局结束`;
    }
    if (targetEls.title) {
      targetEls.title.textContent = titleText;
      targetEls.title.className = `fps3d-round-title ${titleClass}`;
    }
    if (targetEls.redScore) {
      if (isPve && data.pve?.boss) {
        const bHp = Math.max(0, data.pve.boss.hp || 0);
        const bMax = Math.max(1, data.pve.boss.maxHp || 1);
        targetEls.redScore.textContent = `Boss 剩余 ${Math.round((bHp / bMax) * 100)}%`;
      } else {
        targetEls.redScore.textContent = `红队 ${redScore}`;
      }
    }
    if (targetEls.blueScore) {
      targetEls.blueScore.textContent = isPve ? `参战 ${Array.isArray(data.players) ? data.players.length : 0} 人` : `${blueScore} 蓝队`;
    }
    if (targetEls.duration) {
      targetEls.duration.textContent = `耗时 ${formatTime(data.roundDurationMs || 0)}`;
    }

    const awardsData = SHARED?.computeMatchAwardsAndPodium
      ? SHARED.computeMatchAwardsAndPodium(data.players, { mode: data.mode })
      : {
        sorted: (Array.isArray(data.players) ? data.players : []).slice().sort((a, b) => (b.kills || 0) - (a.kills || 0) || (b.damage || 0) - (a.damage || 0) || (a.deaths || 0) - (b.deaths || 0)),
        podium: [],
        awardsByUser: new Map(),
        globalAwards: []
      };
    const sortedPlayers = awardsData.sorted;
    const topPlayer = sortedPlayers[0];
    const mvpUserId = data.mvpUserId || (topPlayer && ((topPlayer.kills || 0) > 0 || (topPlayer.damage || 0) > 0) ? topPlayer.userId : "");
    const mvpPlayer = mvpUserId ? sortedPlayers.find((p) => p.userId === mvpUserId) || topPlayer : null;
    const selfId = getActiveSelfUserId();
    const selfPlayer = selfId ? sortedPlayers.find((p) => p.userId === selfId) : null;

    if (targetEls.highlights) {
      targetEls.highlights.textContent = "";
      if (mvpPlayer) {
        const mm = calcPlayerMetrics(mvpPlayer);
        const mvpTeamLabel = mvpPlayer.team === "red" ? "红队" : "蓝队";
        targetEls.highlights.appendChild(makeHighlightCard(
          "全场 MVP",
          `${mvpPlayer.username} · ${mvpTeamLabel}`,
          `${mm.kills} 杀 / ${mm.deaths} 死 · 爆头 ${mm.headshots} (${mm.hsRateStr}) · 伤害 ${mm.damage} · 最高连杀 ${mm.bestStreak}`,
          true
        ));
      } else {
        targetEls.highlights.appendChild(makeHighlightCard("全场 MVP", "暂无有效击杀", "等待下局交锋开启", true));
      }

      if (awardsData.globalAwards.length > 0) {
        const summaryText = awardsData.globalAwards
          .slice(0, 4)
          .map((aw) => `${aw.title}：${aw.username}（${aw.statText}）`)
          .join(" · ");
        targetEls.highlights.appendChild(makeHighlightCard(
          "趣味战地称号榜",
          awardsData.globalAwards.slice(0, 2).map((aw) => `「${aw.title}」${aw.username}`).join("  "),
          summaryText,
          false
        ));
      } else if (selfPlayer) {
        const sm = calcPlayerMetrics(selfPlayer);
        targetEls.highlights.appendChild(makeHighlightCard(
          "我的本局战绩",
          `${sm.kills} 击杀 / ${sm.deaths} 死亡 (K/D ${sm.kdStr})`,
          `爆头 ${sm.headshots} (${sm.hsRateStr}) · 伤害 ${sm.damage} · 最高连杀 ${sm.bestStreak}`,
          false
        ));
      } else {
        const dmgLeader = sortedPlayers.slice().sort((a, b) => (b.damage || 0) - (a.damage || 0))[0];
        const totalKills = redScore + blueScore;
        targetEls.highlights.appendChild(makeHighlightCard(
          "本局数据概览",
          `参战 ${sortedPlayers.length} 人 · 总淘汰 ${totalKills} 次`,
          dmgLeader && (dmgLeader.damage || 0) > 0
            ? `最高输出：${dmgLeader.username} (${Math.round(dmgLeader.damage || 0)} 伤害)`
            : "当前席位为观战视角",
          false
        ));
      }
    }

    if (targetEls.scoreboard) {
      targetEls.scoreboard.textContent = "";
      const redPlayers = sortedPlayers.filter((p) => p.team === "red");
      const bluePlayers = sortedPlayers.filter((p) => p.team === "blue");
      if (redPlayers.length === 0 && bluePlayers.length === 0) {
        const empty = document.createElement("div");
        empty.className = "arena-scoreboard-empty";
        empty.textContent = "本局暂无参战玩家数据";
        targetEls.scoreboard.appendChild(empty);
      } else if (isPve) {
        const teamTitle = pveVictory ? "守护特遣小队 · 通关战绩明细" : "守护特遣小队 · 战败阵亡明细";
        targetEls.scoreboard.appendChild(
          buildSettlementTeamBlock(pveVictory ? "blue" : "red", teamTitle, sortedPlayers, sortedPlayers.reduce((s, p) => s + (p.kills || 0), 0), mvpUserId, selfId, awardsData.awardsByUser)
        );
      } else {
        if (redPlayers.length > 0) {
          targetEls.scoreboard.appendChild(
            buildSettlementTeamBlock("red", "红队 T 阵营", redPlayers, redScore, mvpUserId, selfId, awardsData.awardsByUser)
          );
        }
        if (bluePlayers.length > 0) {
          targetEls.scoreboard.appendChild(
            buildSettlementTeamBlock("blue", "蓝队 CT 阵营", bluePlayers, blueScore, mvpUserId, selfId, awardsData.awardsByUser)
          );
        }
      }
    }
  }

  function showFps3dArchiveModal(archive) {
    if (!ui.archiveModal || !archive) return;
    renderSettlementPanel(archive, {
      kicker: ui.archiveKicker,
      title: ui.archiveTitle,
      redScore: ui.archiveRedScore,
      blueScore: ui.archiveBlueScore,
      duration: ui.archiveDuration,
      highlights: ui.archiveHighlights,
      scoreboard: ui.archiveScoreboard
    }, {
      kickerPrefix: `Dust2 · 第 ${Math.max(1, Number(archive.round || 1))} 局管理员封盘战报`
    });
    ui.archiveModal.classList.add("active");
  }

  function closeFps3dArchiveModal() {
    if (ui.archiveModal) ui.archiveModal.classList.remove("active");
  }

  function renderScoreboard(snap, force = false) {
    if (!ui.sbRedList || !ui.sbBlueList) return;
    const sbVisible = ui.sbOverlay && ui.sbOverlay.style.display !== "none";
    if (!force && !sbVisible && snap.status !== "ended") return;

    const redScore = snap.teamScores?.red || 0;
    const blueScore = snap.teamScores?.blue || 0;
    const players = (snap.players || []).slice().sort((a, b) => (b.kills || 0) - (a.kills || 0) || (b.damage || 0) - (a.damage || 0) || (a.deaths || 0) - (b.deaths || 0));
    const selfId = getActiveSelfUserId();
    let sig = `${redScore}:${blueScore}|${selfId}|`;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      sig += `${p.userId}:${p.team}:${p.kills}:${p.deaths}:${p.headshots}:${p.damage || 0}:${p.bombsPlanted || 0}:${p.bombsDefused || 0};`;
    }
    if (!force && hudCache.sbSig === sig) return;
    hudCache.sbSig = sig;

    if (ui.sbHeader) {
      setTextCached(ui.sbHeader, "sbHeaderTitle", getActiveArenaMeta(snap.mode || state.activeMode, snap.mapId || state.activeMapId).sbTitle);
    }
    if (ui.sbRedScore) ui.sbRedScore.textContent = String(redScore);
    if (ui.sbBlueScore) ui.sbBlueScore.textContent = String(blueScore);
    ui.sbRedList.textContent = "";
    ui.sbBlueList.textContent = "";
    const isDemoSb = snap.mode === "demolition";
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const row = document.createElement("div");
      row.className = `fps3d-sb-row${p.userId === selfId ? " is-self" : ""}`;
      const nm = document.createElement("span");
      nm.textContent = `${!p.alive && isDemoSb ? "[阵亡] " : ""}${p.username}`;
      const kd = document.createElement("span");
      const bombStat = isDemoSb && ((p.bombsPlanted || 0) > 0 || (p.bombsDefused || 0) > 0)
        ? ` · 包${p.bombsPlanted || 0}/拆${p.bombsDefused || 0}`
        : "";
      kd.textContent = `${p.kills}/${p.deaths} · 爆${p.headshots} · ${Math.round(p.damage || 0)}伤${bombStat}`;
      row.append(nm, kd);
      (p.team === "red" ? ui.sbRedList : ui.sbBlueList).appendChild(row);
    }
  }

  // ========================================================================
  // Input & WebSocket Sync
  // ========================================================================
  function sendWs(type, payload = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({ type, payload }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function publishInput() {
    if (!state.isOpen || !state.joined) return;
    state.inputSeq += 1;
    state.predHistory.push({
      seq: state.inputSeq,
      x: state.localPos.x,
      y: state.localPos.y,
      z: state.localPos.z
    });
    if (state.predHistory.length > FPS3D_MAX_PRED_HISTORY) {
      state.predHistory.splice(0, state.predHistory.length - FPS3D_MAX_PRED_HISTORY);
    }
    sendWs("fps3d_input", {
      roomId: state.activeRoomId || FPS3D_ROOM_ID,
      controlToken: state.controlToken,
      inputSeq: state.inputSeq,
      forward: state.input.forward,
      back: state.input.back,
      left: state.input.left,
      right: state.input.right,
      jump: state.input.jump,
      crouch: state.input.crouch,
      shoot: state.input.shoot,
      heavyMelee: state.input.heavyMelee,
      yaw: state.yaw,
      pitch: state.pitch,
      adsLevel: state.adsLevel,
      reload: state.pendingReload,
      slot: state.pendingSlot || undefined
    });
    state.pendingReload = false;
    state.pendingSlot = 0;
  }

  function triggerReload() {
    const me = getSelfPlayer();
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    if (!state.joined || !me || !me.alive || !wDef || wDef.magSize <= 0 || wDef.reloadMs <= 0) return;
    if (isCurrentlyReloading(me) || me.ammo >= wDef.magSize) return;
    cancelInspect();
    state.adsLevel = 0;
    state.pendingReload = true;
    state.localReloadStartedAt = performance.now();
    state.localReloadDuration = wDef.reloadMs;
    state.localReloadUntil = state.localReloadStartedAt + state.localReloadDuration;
    state.reloadAudioStage = 0;
    publishInput();
    updateHUD();
  }

  function setAdsMode(mode) {
    const nextMode = mode === "hold" ? "hold" : "toggle";
    state.settings.adsMode = nextMode;
    if (nextMode === "hold" && !state.holdingAds && state.adsLevel > 0) {
      state.adsLevel = 0;
      publishInput();
      updateHUD();
    }
    saveStoredSettings(state.settings);
    if (state.settingsOpen) syncSettingsUI();
    return state.settings;
  }

  function switchToSlot(slot) {
    const num = Math.floor(Number(slot));
    if (num < 1 || num > 5) return;
    state.pendingSlot = num;
    state.adsLevel = 0;
    state.lastAdsChangedAt = performance.now();
    state.holdingAds = false;
    state.recoilPitchKick = 0;
    state.recoilYawKick = 0;
    state.localReloadUntil = 0;
    state.localStimUntil = 0;
    cancelInspect();
    publishInput();
    updateHUD();
  }

  function triggerUseStim() {
    const me = getSelfPlayer();
    if (!state.joined || state.activeMode !== "pve_boss" || !me || !me.alive || me.downed || me.operatingTurretId) return;
    if ((me.hp || 0) >= 100) {
      if (typeof showToast === "function") showToast("生命值已满，无需使用战地急救针。", "info");
      return;
    }
    if ((me.stimCount || 0) <= 0) {
      if (typeof showToast === "function") showToast("急救针已耗尽，请前往 1F 补给站补充。", "info");
      return;
    }
    if ((me.stimCooldownMs || 0) > 0 || (me.stimChannelPct || 0) > 0 || performance.now() < (state.localStimUntil || 0)) return;
    cancelInspect();
    state.adsLevel = 0;
    state.localStimUntil = performance.now() + 1200;
    fpsAudio.playPveCue("stim_use", 0.42);
    sendWs("fps3d_interact", {
      roomId: state.activeRoomId || PVE_ROOM_ID,
      controlToken: state.controlToken,
      action: "use_stim"
    });
    updateHUD();
  }

  function cycleWeaponSlot(deltaY) {
    const me = getSelfPlayer();
    if (!state.joined || !me || !me.alive || state.buyOpen || state.settingsOpen) return;
    if (!deltaY) return;
    const now = performance.now();
    if (now - state.lastWheelSwitchAt < 75) return;
    state.lastWheelSwitchAt = now;

    const slots = [1, 2, 3];
    const hasGrenade = Boolean(
      me.grenades && ((me.grenades.hegrenade || 0) + (me.grenades.smokegrenade || 0) + (me.grenades.flashbang || 0) + (me.grenades.molotov || 0) > 0)
    );
    if (hasGrenade) slots.push(4);
    if (
      state.activeMode === "demolition" &&
      me.team === "red" &&
      state.snapshot?.demolition?.bomb?.state === "carried" &&
      state.snapshot.demolition.bomb.carrierId === me.userId
    ) {
      slots.push(5);
    }

    const curSlot = me.activeSlot || SHARED?.WEAPONS?.[state.activeWeaponId]?.slot || 1;
    let idx = slots.indexOf(curSlot);
    if (idx < 0) idx = 0;
    const step = deltaY > 0 ? 1 : -1;
    const nextSlot = slots[(idx + step + slots.length) % slots.length];
    if (nextSlot && nextSlot !== curSlot) {
      switchToSlot(nextSlot);
    }
  }

  function cancelGrenadePrime() {
    state.grenadeHoldBtn = "";
    state.grenadeHoldWeaponId = "";
    state.grenadeHoldStartedAt = 0;
    state.grenadeHoldLit = false;
    state.grenadeHoldSparked = false;
    state.molotovPostLitUntil = 0;
    state.debugHoldElapsed = -1;
  }

  function startGrenadePrime(btn, wDef, now = performance.now()) {
    const me = getSelfPlayer();
    if (!state.joined || !me || !me.alive || me.downed || me.operatingTurretId) return false;
    if (!wDef || wDef.type !== "grenade" || me.ammo <= 0) return false;
    if (state.buyOpen || state.settingsOpen) return false;
    if (now < state.nextClientShotAt) return false;
    if (state.grenadeHoldBtn) return false;
    cancelInspect();
    state.grenadeHoldBtn = btn;
    state.grenadeHoldWeaponId = wDef.id;
    state.grenadeHoldStartedAt = now;
    state.grenadeHoldLit = false;
    state.grenadeHoldSparked = false;
    state.debugHoldElapsed = -1;
    return true;
  }

  function releaseGrenadeThrow(btn, now = performance.now()) {
    if (!state.grenadeHoldBtn || state.grenadeHoldBtn !== btn) return false;
    const heldId = state.grenadeHoldWeaponId;
    const wasLit = state.grenadeHoldLit;
    const wDef = SHARED?.WEAPONS[heldId];
    const me = getSelfPlayer();
    cancelGrenadePrime();
    if (!state.joined || !me || !me.alive || me.downed || !wDef || state.activeWeaponId !== heldId || me.ammo <= 0) {
      return false;
    }
    if (heldId === "molotov") {
      if (!wasLit) fpsAudio.playGrenadePrime("molotov");
      state.molotovPostLitUntil = now + 220;
    }
    const isLob = btn === "right";
    state.grenadeThrowAt = now;
    state.grenadeThrowIsLob = isLob;
    state.grenadeThrowDuration = isLob ? 320 : 380;
    state.nextClientShotAt = now + (wDef.fireIntervalMs || 600);
    fpsAudio.playMeleeSlash(!isLob);

    if (isLob) {
      state.input.heavyMelee = true;
      publishInput();
      state.input.heavyMelee = false;
      publishInput();
    } else {
      state.input.shoot = true;
      publishInput();
      state.input.shoot = false;
      publishInput();
    }
    return true;
  }

  function toggleAdsOrSecondaryAction(isPress = true) {
    const me = getSelfPlayer();
    if (!state.joined || !me || !me.alive || me.downed || me.operatingTurretId) return;
    if (state.buyOpen || state.settingsOpen) return;
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    if (!wDef) return;

    cancelInspect();
    if (wDef.type === "c4") {
      const now = performance.now();
      if (now < state.nextClientShotAt) return;
      state.nextClientShotAt = now + 280;
      if (state.activeMode === "demolition" && state.snapshot?.demolition?.phase === "live") {
        const site = SHARED?.getBombsiteAt?.(state.activeMapId, state.localPos.x, state.localPos.y, state.localPos.z);
        if (site) fpsAudio.playBombCue("c4_plant_tick", 0.34);
      }
      return;
    }
    if (wDef.type === "grenade") {
      if (isPress) startGrenadePrime("right", wDef);
      else releaseGrenadeThrow("right");
      return;
    }
    if (wDef.type === "melee") {
      if (!isPress) return;
      const now = performance.now();
      if (now < state.nextClientShotAt) return;
      state.nextClientShotAt = now + (wDef.heavyIntervalMs || wDef.fireIntervalMs || 900);
      const isBackstab = isClientLookingAtEnemyBack(me, wDef);
      triggerKnifeState(wDef.id, isBackstab ? "backstab" : "heavy", { force: true });
      state.input.heavyMelee = true;
      publishInput();
      state.input.heavyMelee = false;
      return;
    }

    if (state.settings.adsMode === "hold") {
      if (isPress) {
        state.holdingAds = true;
        if (state.adsLevel === 0) {
          state.adsLevel = 1;
          state.lastAdsChangedAt = performance.now();
          fpsAudio.playScope();
          publishInput();
          updateHUD();
        }
      } else {
        state.holdingAds = false;
        if (state.adsLevel > 0) {
          state.adsLevel = 0;
          state.lastAdsChangedAt = performance.now();
          publishInput();
          updateHUD();
        }
      }
      return;
    }

    if (!isPress) return;
    if (wDef.adsType === "scope") {
      state.adsLevel = (state.adsLevel + 1) % 3;
    } else {
      state.adsLevel = state.adsLevel > 0 ? 0 : 1;
    }
    state.lastAdsChangedAt = performance.now();
    fpsAudio.playScope();
    publishInput();
    updateHUD();
  }

  function triggerClientShotFeedback(nowMs = performance.now()) {
    const me = getSelfPlayer();
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    if (!me || !me.alive || !wDef || me.downed) return;
    if (me.operatingTurretId) {
      // Turret mode completely stows player firearm; play only turret audio cadence
      const ts = state.snapshot?.pve?.turrets?.find((t) => t.id === me.operatingTurretId);
      if (ts?.kind === "gatling" && !ts.overheated && nowMs >= state.nextClientShotAt) {
        state.nextClientShotAt = nowMs + 75;
        fpsAudio.playShot("turret_gatling");
      }
      return;
    }
    if (isCurrentlyReloading(me)) return;
    if (state.activeMode === "pve_boss" && ((me.stimChannelPct || 0) > 0 || nowMs < (state.localStimUntil || 0))) return;

    cancelInspect();
    if (wDef.type === "c4") {
      if (nowMs < state.nextClientShotAt) return;
      state.nextClientShotAt = nowMs + 280;
      if (state.activeMode === "demolition" && state.snapshot?.demolition?.phase === "live") {
        const site = SHARED?.getBombsiteAt?.(state.activeMapId, state.localPos.x, state.localPos.y, state.localPos.z);
        if (site) fpsAudio.playBombCue("c4_plant_tick", 0.34);
      }
      return;
    }
    if (wDef.type === "melee" || wDef.type === "grenade") {
      if (nowMs < state.nextClientShotAt) return;
      if (wDef.type === "grenade" && me.ammo <= 0) return;
      state.nextClientShotAt = nowMs + (wDef.fireIntervalMs || 380);
      if (wDef.type === "melee") {
        const clipKey = state.meleeAltStage === 0 ? "light_0" : "light_1";
        state.meleeAltStage = 1 - state.meleeAltStage;
        triggerKnifeState(wDef.id, clipKey, { force: true });
      } else {
        state.meleeSwingAt = nowMs;
        state.meleeSwingDuration = 340;
        state.meleeSwingHeavy = false;
        fpsAudio.playMeleeSlash(true);
      }
      return;
    }

    if (me.ammo <= 0) return;
    if (nowMs < state.nextClientShotAt) return;
    state.nextClientShotAt = nowMs + (wDef.fireIntervalMs || 105);

    const adsScale = state.adsLevel > 0 ? 0.62 : 1.0;
    const kickP = (wDef.recoilPitch || 0.022) * adsScale;
    const kickY = (Math.random() - 0.5) * 2 * (wDef.recoilYaw || 0.009) * adsScale;

    state.pitch = clamp(state.pitch + kickP * 0.42, -1.45, 1.45);
    state.yaw += kickY * 0.35;
    state.recoilPitchKick = Math.min(0.14, state.recoilPitchKick + kickP * 0.95);
    state.recoilYawKick = clamp(state.recoilYawKick + kickY, -0.06, 0.06);
    state.recoilRollKick = (Math.random() - 0.5) * 0.032 * adsScale;
    state.recoilLatKick = (Math.random() - 0.5) * 0.035 * adsScale;

    state.recoilVisual = Math.min(1.8, state.recoilVisual + (wDef.type === "sniper" || wDef.type === "shotgun" ? 1.4 : 0.65));
    state.boltKick = 1.0;
    if (wDef.id === "awp") state.boltCycleAnim = 1.0;
    if (wDef.id === "nova") state.pumpAnim = 1.0;
    if (wDef.id === "mgl_pve") state.mglDrumTarget += Math.PI / 3;
    state.muzzleFlashUntil = nowMs + 55;
    const activeRig = weaponRigs.get(state.activeWeaponId);
    spawnShellCasing(wDef, activeRig);
    if (activeRig?.muzzlePos && inspectGroup && camera) {
      _muzzleWorldVec.set(activeRig.muzzlePos[0], activeRig.muzzlePos[1], activeRig.muzzlePos[2]);
      inspectLocalToWorld(_muzzleWorldVec);
      _muzzleFwdVec.set(0, 0, -1).applyQuaternion(camera.quaternion);
      spawnVoxelParticles(_muzzleWorldVec.x, _muzzleWorldVec.y, _muzzleWorldVec.z, 4, {
        colors: [0xfef08a, 0xf97316, 0x9ca3af],
        sizeMin: 0.025,
        sizeMax: 0.055,
        speed: 2.2,
        gravity: 2.0,
        ttl: 220,
        dir: _muzzleFwdVec
      });
    }
    fpsAudio.playShot(state.activeWeaponId);
  }

  function cancelDemolitionInteract() {
    if (!state.holdingInteractAction) return;
    const prevAction = state.holdingInteractAction;
    state.holdingInteractAction = "";
    sendWs("fps3d_interact", {
      roomId: state.activeRoomId || resolveClientRoomId(state.activeMode, state.activeMapId),
      controlToken: state.controlToken,
      kind: prevAction === "c4_defuse" ? "c4_defuse_cancel" : "c4_plant_cancel"
    });
  }

  function resetInputs() {
    Object.keys(state.input).forEach((k) => { state.input[k] = false; });
    state.draggingLook = false;
    state.holdingAds = false;
    cancelGrenadePrime();
    cancelDemolitionInteract();
    if (state.settings.adsMode === "hold" && state.adsLevel > 0) {
      state.adsLevel = 0;
      publishInput();
      updateHUD();
    }
  }

  function setEntryButtonsActive(active) {
    [ui.railBtn, ui.headerBtn, ui.toolbarBtn].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle("game-stage-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (ui.channelCard) ui.channelCard.classList.toggle("active", active);
  }

  function setQualityMode(mode) {
    const nextQuality = mode === "low" || mode === "high" ? mode : "balanced";
    state.settings.quality = nextQuality;
    saveStoredSettings(state.settings);
    applyQualitySettings();
    if (state.settingsOpen) syncSettingsUI();
    return state.settings;
  }

  function openBuyOverlay(mode = "loadout") {
    if (!ui.buyOverlay) return;
    if (state.settingsOpen) closeSettingsOverlay();
    state.buyMode = mode;
    state.buyOpen = true;
    state.buyBgFrozen = false;
    ui.buyOverlay.style.display = "flex";
    if (ui.buyTitle) {
      ui.buyTitle.textContent = getActiveArenaMeta().buyTitle;
    }
    populateBuyCardSilhouettes();
    if (document.pointerLockElement === canvas) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    syncBuyPanelSelection();
    updateHUD();
  }

  function closeBuyOverlay() {
    state.buyOpen = false;
    state.buyBgFrozen = false;
    if (ui.buyOverlay) ui.buyOverlay.style.display = "none";
    updateHUD();
  }

  function updateControlsHintBar() {
    const kb = state.settings.keybinds;
    const f = formatKeyCodeLabel;
    if (ui.weaponBtn) {
      const bLabel = f(kb.buy);
      ui.weaponBtn.textContent = `配装 (${bLabel})`;
      ui.weaponBtn.title = `配装 (${bLabel})`;
    }
    if (!ui.controlsHint) return;
    ui.controlsHint.textContent = "";
    const groups = [
      [kb.forward, kb.left, kb.back, kb.right],
      [kb.jump, kb.crouch],
      ["LMB", kb.shoot],
      ["RMB"],
      [kb.reload],
      [kb.slot1, kb.slot2, kb.slot3, kb.slot4, "Wheel"],
      [kb.inspect],
      [kb.buy],
      [kb.scoreboard]
    ];
    groups.forEach((codes) => {
      const span = document.createElement("span");
      codes.forEach((c, idx) => {
        if (idx > 0 && codes.length === 2 && c === kb.shoot) {
          span.appendChild(document.createTextNode("/"));
        } else if (idx > 0 && codes.length === 2) {
          span.appendChild(document.createTextNode(" "));
        }
        const kbd = document.createElement("kbd");
        kbd.textContent = c === "LMB" || c === "RMB" || c === "Wheel" ? c : f(c);
        span.appendChild(kbd);
      });
      ui.controlsHint.appendChild(span);
    });
  }

  function syncSettingsUI() {
    if (ui.sensRange) ui.sensRange.value = String(state.settings.sensitivity);
    if (ui.sensVal) ui.sensVal.textContent = `${state.settings.sensitivity.toFixed(2)}x`;
    if (ui.adsSensRange) ui.adsSensRange.value = String(state.settings.adsSensitivity);
    if (ui.adsSensVal) ui.adsSensVal.textContent = `${state.settings.adsSensitivity.toFixed(2)}x`;
    const isHold = state.settings.adsMode === "hold";
    if (ui.adsModeToggleBtn) {
      ui.adsModeToggleBtn.classList.toggle("active", !isHold);
      ui.adsModeToggleBtn.setAttribute("aria-checked", String(!isHold));
    }
    if (ui.adsModeHoldBtn) {
      ui.adsModeHoldBtn.classList.toggle("active", isHold);
      ui.adsModeHoldBtn.setAttribute("aria-checked", String(isHold));
    }
    const curQuality = state.settings.quality || "balanced";
    [
      [ui.qualityLowBtn, "low"],
      [ui.qualityBalancedBtn, "balanced"],
      [ui.qualityHighBtn, "high"]
    ].forEach(([btn, qKey]) => {
      if (!btn) return;
      const active = curQuality === qKey;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    renderKeybindsGrid();
  }

  function renderKeybindsGrid() {
    if (!ui.keybindsGrid) return;
    ui.keybindsGrid.textContent = "";
    KEYBIND_DEFS.forEach(({ action, label }) => {
      const item = document.createElement("div");
      item.className = "fps3d-keybind-item";

      const nameSpan = document.createElement("span");
      nameSpan.textContent = label;
      item.appendChild(nameSpan);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `fps3d-keybind-btn${state.listeningAction === action ? " is-listening" : ""}`;
      btn.dataset.action = action;
      btn.textContent = state.listeningAction === action
        ? "请按键..."
        : formatKeyCodeLabel(state.settings.keybinds[action]);
      btn.addEventListener("click", () => {
        state.listeningAction = state.listeningAction === action ? "" : action;
        if (ui.keybindTip) {
          ui.keybindTip.textContent = state.listeningAction
            ? `正在设置【${label}】，请按下新键（ESC 取消）`
            : "点击右侧按键框后按下新键（按 ESC 取消）";
        }
        renderKeybindsGrid();
      });
      item.appendChild(btn);
      ui.keybindsGrid.appendChild(item);
    });
  }

  function openSettingsOverlay() {
    if (!ui.settingsOverlay) return;
    if (state.buyOpen) closeBuyOverlay();
    state.settingsOpen = true;
    state.listeningAction = "";
    resetInputs();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    syncSettingsUI();
    ui.settingsOverlay.style.display = "flex";
  }

  function closeSettingsOverlay() {
    state.settingsOpen = false;
    state.listeningAction = "";
    if (ui.settingsOverlay) ui.settingsOverlay.style.display = "none";
    if (ui.keybindTip) ui.keybindTip.textContent = "点击右侧按键框后按下新键（按 ESC 取消）";
  }

  function applyKeybindChange(action, nextCode) {
    if (!action || !nextCode) return false;
    const kb = state.settings.keybinds;
    const prevCode = kb[action];
    if (prevCode === nextCode) return true;
    // Swap if another action already uses nextCode
    let swappedLabel = "";
    for (const def of KEYBIND_DEFS) {
      if (def.action !== action && kb[def.action] === nextCode) {
        kb[def.action] = prevCode;
        swappedLabel = def.label;
        break;
      }
    }
    kb[action] = nextCode;
    saveStoredSettings(state.settings);
    updateControlsHintBar();
    renderKeybindsGrid();
    if (ui.keybindTip) {
      ui.keybindTip.textContent = swappedLabel
        ? `已更新键位，并与【${swappedLabel}】互换按键`
        : "键位已保存";
    }
    return true;
  }

  function isCodeBoundToAny(code) {
    const kb = state.settings.keybinds;
    for (const k in kb) {
      if (kb[k] === code) return true;
    }
    return false;
  }

  function matchesKeyAction(e, action) {
    const bound = state.settings.keybinds[action];
    if (!bound) return false;
    const code = e.code || "";
    if (code === bound) return true;
    if (bound === "ShiftLeft" && code === "ShiftRight" && !isCodeBoundToAny("ShiftRight")) return true;
    if (bound === "ShiftRight" && code === "ShiftLeft" && !isCodeBoundToAny("ShiftLeft")) return true;
    if (bound === "ControlLeft" && code === "ControlRight" && !isCodeBoundToAny("ControlRight")) return true;
    if (action === "crouch" && bound === "ShiftLeft" && code === "KeyC" && !isCodeBoundToAny("KeyC")) return true;
    return false;
  }

  function resetRoomVisualState() {
    state.joined = false;
    state.wantsJoin = false;
    state.joining = false;
    state.adsLevel = 0;
    state.lastRoundEnded = false;
    state.snapshot = null;
    state.prevSnapshot = null;
    state.snapshotHistory = [];
    state.serverClockOffsetSamples = [];
    state.serverClockOffsetMs = 0;
    state.predHistory = [];
    state.inputSeq = 0;
    state.localStimUntil = 0;
    prevBossSoundSeq = 0;
    bossCueLastPlayedAt.clear();
    if (ui.stimVignette) ui.stimVignette.classList.remove("is-active");
    state.prevLocalJump = false;
    state.lastSpawnedTracerId = 0;
    state.radarGunfirePings = [];
    state.lastKillFeedSig = "";
    hudCache.roundSig = "";
    syncActiveViewmodelWeapon("");
    cancelInspect();
    clearDamageIndicators();
    if (ui.sbOverlay) ui.sbOverlay.style.display = "none";
    if (ui.roundOverlay) ui.roundOverlay.style.display = "none";
    if (ui.cs2EndHud) ui.cs2EndHud.style.display = "none";
    if (ui.pveDefeatHud) ui.pveDefeatHud.style.display = "none";
    state.endShowDetail = false;
    clearEndLineup();
  }

  function syncMenuUi(snap = state.snapshot) {
    const mode = state.menuDraftMode || "demolition";
    const mapId = mode === "pve_boss" ? "reactor_core" : (state.menuDraftMap === "inferno" ? "inferno" : "dust2");
    state.menuDraftMap = mapId;

    document.querySelectorAll("[data-menu-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-menu-mode") === mode);
    });
    document.querySelectorAll("[data-menu-map]").forEach((btn) => {
      const mId = btn.getAttribute("data-menu-map");
      const active = mId === mapId;
      btn.classList.toggle("is-active", active);
      const disabled = mode === "pve_boss" ? mId !== "reactor_core" : mId === "reactor_core";
      btn.classList.toggle("is-disabled", disabled);
    });

    const rc = snap?.roomCounts || {};
    if (ui.menuCountDust2) {
      const n = mode === "demolition" ? (rc.dust2_demo || 0) : (rc.dust2_dm || 0);
      ui.menuCountDust2.textContent = mode === "demolition" ? `爆破 ${n} 人` : `死斗 ${n} 人`;
    }
    if (ui.menuCountInferno) {
      const n = mode === "demolition" ? (rc.inferno_demo || 0) : (rc.inferno_dm || 0);
      ui.menuCountInferno.textContent = mode === "demolition" ? `爆破 ${n} 人` : `死斗 ${n} 人`;
    }
    if (ui.menuCountPve) {
      ui.menuCountPve.textContent = `团本 ${rc.pve_boss || 0} 人`;
    }
    if (ui.menuSummary) {
      const meta = getActiveArenaMeta(mode, mapId);
      ui.menuSummary.textContent = `已选择：${meta.badge}`;
    }
  }

  function openMenuOverlay() {
    if (!ui.menuOverlay) return;
    if (state.buyOpen) closeBuyOverlay();
    if (state.settingsOpen) closeSettingsOverlay();
    state.menuDraftMode = state.activeMode === "duel" ? "demolition" : (state.activeMode || "demolition");
    state.menuDraftMap = state.menuDraftMode === "pve_boss" ? "reactor_core" : (state.activeMapId || "dust2");
    state.menuOpen = true;
    resetInputs();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    ui.menuOverlay.style.display = "flex";
    syncMenuUi();
  }

  function closeMenuOverlay() {
    state.menuOpen = false;
    if (ui.menuOverlay) ui.menuOverlay.style.display = "none";
  }

  function confirmMenuSelection() {
    const mode = state.menuDraftMode || "demolition";
    const mapId = mode === "pve_boss" ? "reactor_core" : (state.menuDraftMap === "inferno" ? "inferno" : "dust2");
    const targetRoomId = resolveClientRoomId(mode, mapId);
    const sameRoom = state.activeRoomId === targetRoomId && state.activeMode === mode && state.activeMapId === mapId;
    if (!sameRoom) {
      switchFps3dMode(mode, mapId);
    }
    closeMenuOverlay();
    openBuyOverlay(sameRoom && state.joined ? "loadout" : "deploy");
  }

  function deployIntoMatch() {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (typeof showToast === "function") showToast("正在连接服务器，请稍候...", "info");
      return;
    }
    if (!gameConfig.fps3dEnabled || pendingGameShutdowns.fps3d > Date.now()) {
      if (typeof showToast === "function") showToast("3D 枪战已关闭或正在封盘。", "info");
      return;
    }
    if (state.activeMode === "pve_boss" && (gameConfig.pveEnabled === false || pendingGameShutdowns.pve > Date.now())) {
      if (typeof showToast === "function") showToast("《反应堆核心》PvE 团本已关闭或正在封盘。", "info");
      return;
    }
    const isPve = state.activeMode === "pve_boss";
    if (!isPve) {
      if (SHARED?.WEAPONS?.[state.loadout.primary]?.pveOnly) state.loadout.primary = "ak47";
      if (SHARED?.WEAPONS?.[state.loadout.secondary]?.pveOnly) state.loadout.secondary = "deagle";
    }
    state.wantsJoin = true;
    state.joining = true;
    closeBuyOverlay();
    closeMenuOverlay();
    const targetRoomId = resolveClientRoomId(isPve ? "pve_boss" : state.activeMode, isPve ? "reactor_core" : state.activeMapId);
    if (!state.duelMeta) state.activeRoomId = targetRoomId;
    sendWs("fps3d_join", {
      roomId: state.activeRoomId || targetRoomId,
      mode: isPve ? "pve_boss" : state.activeMode,
      mapId: isPve ? "reactor_core" : state.activeMapId,
      controlToken: state.controlToken,
      team: isPve ? "blue" : state.selectedTeam,
      loadout: state.loadout,
      skins: state.skinsMap
    });
  }

  function switchFps3dMode(nextMode, explicitMapId = "") {
    const isPve = nextMode === "pve_boss";
    const isDemo = nextMode === "demolition";
    const isInferno = !isPve && (explicitMapId === "inferno" || nextMode === "inferno" || nextMode === "deathmatch_inferno");
    const targetMode = isPve ? "pve_boss" : (isDemo ? "demolition" : "deathmatch");
    const targetMapId = isPve ? "reactor_core" : (isInferno ? "inferno" : "dust2");
    const targetRoomId = resolveClientRoomId(targetMode, targetMapId);
    const prevRoomId = state.activeRoomId || FPS3D_ROOM_ID;
    if (state.activeMode === targetMode && state.activeMapId === targetMapId && prevRoomId === targetRoomId) {
      syncBuyPanelSelection();
      updateHUD();
      return;
    }
    if (state.isOpen && prevRoomId) {
      sendWs("fps3d_unwatch", { roomId: prevRoomId });
      if (state.joined) {
        sendWs("fps3d_leave", { roomId: prevRoomId, controlToken: state.controlToken });
      }
    }
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    if (targetMode !== "pve_boss") {
      if (SHARED?.WEAPONS?.[state.loadout.primary]?.pveOnly) state.loadout.primary = "ak47";
      if (SHARED?.WEAPONS?.[state.loadout.secondary]?.pveOnly) state.loadout.secondary = "deagle";
      if (SHARED?.WEAPONS?.[state.configWeaponId]?.pveOnly) state.configWeaponId = "ak47";
    } else {
      state.selectedTeam = "blue";
    }
    state.activeRoomId = targetRoomId;
    state.activeMode = targetMode;
    state.activeMapId = targetMapId;
    state.duelMeta = null;
    resetRoomVisualState();
    if (state.isOpen) {
      rebuildMapWorld(targetMapId);
      sendWs("fps3d_sync", { roomId: targetRoomId, mode: targetMode, mapId: targetMapId });
      if (state.buyOpen) syncBuyPanelSelection();
      updateHUD();
    }
  }

  function openFps3dStage() {
    if (!stage) return;
    if (typeof closeGameStage === "function") closeGameStage();
    if (typeof closeSnakeStage === "function") closeSnakeStage();
    if (typeof window.closeArenaStage === "function") window.closeArenaStage();

    initThreeWorld();
    rebuildMapWorld(state.activeMapId || "dust2");
    stage.style.display = "flex";
    state.isOpen = true;
    setEntryButtonsActive(true);
    resizeRenderer();

    if (state.renderFrameId === null) {
      state.lastFrameTime = 0;
      state.renderFrameId = requestAnimationFrame(renderFrame);
    }
    if (state.inputTimer === null) {
      state.inputTimer = setInterval(publishInput, INPUT_INTERVAL_MS);
    }

    sendWs("fps3d_sync", { roomId: state.activeRoomId || FPS3D_ROOM_ID, mode: state.activeMode, mapId: state.activeMapId });
    const audioCtx = fpsAudio.getCtx();
    if (audioCtx && window.FPS3D_AUDIO_BANK?.preload) {
      window.FPS3D_AUDIO_BANK.preload(audioCtx);
    }
    if (!state.joined && !state.duelMeta && !state.buyOpen && !state.settingsOpen) {
      openMenuOverlay();
    }
    updateHUD();
  }

  function openFps3dDuelRoom(roomId, opts = {}) {
    const targetRoomId = String(roomId || "").trim();
    if (!targetRoomId) return;
    const prevRoomId = state.activeRoomId || FPS3D_ROOM_ID;
    if (state.isOpen && prevRoomId !== targetRoomId) {
      if (state.joined) {
        sendWs("fps3d_leave", { roomId: prevRoomId, controlToken: state.controlToken });
      }
      sendWs("fps3d_unwatch", { roomId: prevRoomId });
    }
    state.activeRoomId = targetRoomId;
    state.activeMode = "duel";
    state.activeMapId = "duel";
    state.duelMeta = opts.invite || null;
    resetRoomVisualState();
    openFps3dStage();
    if (opts.autoJoin !== false) {
      deployIntoMatch();
    } else {
      openBuyOverlay("deploy");
    }
  }

  function returnToDeathmatchRoom() {
    const prevRoomId = state.activeRoomId || FPS3D_ROOM_ID;
    if (prevRoomId !== FPS3D_ROOM_ID) {
      if (state.joined) {
        sendWs("fps3d_leave", { roomId: prevRoomId, controlToken: state.controlToken });
      }
      sendWs("fps3d_unwatch", { roomId: prevRoomId });
    }
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    state.activeRoomId = FPS3D_ROOM_ID;
    state.activeMode = "deathmatch";
    state.activeMapId = "dust2";
    state.duelMeta = null;
    resetRoomVisualState();
    if (state.isOpen) {
      rebuildMapWorld("dust2");
      sendWs("fps3d_sync", { roomId: FPS3D_ROOM_ID });
      updateHUD();
    } else {
      openFps3dStage();
    }
  }

  function closeFps3dStage() {
    if (!stage) return;
    const wasOpen = state.isOpen;
    const closingRoomId = state.activeRoomId || FPS3D_ROOM_ID;
    if (typeof window.exitGameFullscreen === "function") {
      window.exitGameFullscreen(stage);
    }
    if (document.pointerLockElement === canvas) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    state.isOpen = false;
    state.buyOpen = false;
    closeMenuOverlay();
    resetRoomVisualState();
    if (ui.buyOverlay) ui.buyOverlay.style.display = "none";
    if (ui.demoHud) ui.demoHud.style.display = "none";
    if (ui.demoSpectateBar) ui.demoSpectateBar.style.display = "none";
    if (worldC4Group) worldC4Group.visible = false;
    if (ui.settingsOverlay) ui.settingsOverlay.style.display = "none";
    state.settingsOpen = false;
    state.listeningAction = "";
    resetInputs();

    if (state.renderFrameId !== null) {
      cancelAnimationFrame(state.renderFrameId);
      state.renderFrameId = null;
    }
    if (state.inputTimer !== null) {
      clearInterval(state.inputTimer);
      state.inputTimer = null;
    }

    stage.style.display = "none";
    setEntryButtonsActive(false);

    if (wasOpen) {
      sendWs("fps3d_leave", { roomId: closingRoomId, controlToken: state.controlToken });
      sendWs("fps3d_unwatch", { roomId: closingRoomId });
    }
    state.activeRoomId = FPS3D_ROOM_ID;
    state.activeMode = "deathmatch";
    state.activeMapId = "dust2";
    state.duelMeta = null;
    if (wasOpen && typeof window.AppRouter?.onStageClosed === "function") {
      window.AppRouter.onStageClosed("fps3d");
    }
  }

  function toggleFps3dStage() {
    if (state.isOpen) closeFps3dStage();
    else openFps3dStage();
  }

  function handleJoinButtonClick() {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (typeof showToast === "function") showToast("正在连接服务器，请稍候...", "info");
      return;
    }
    if (state.joined) {
      state.wantsJoin = false;
      state.joined = false;
      state.adsLevel = 0;
      cancelInspect();
      if (document.pointerLockElement === canvas) {
        try { document.exitPointerLock(); } catch (_) {}
      }
      sendWs("fps3d_leave", { roomId: state.activeRoomId || FPS3D_ROOM_ID, controlToken: state.controlToken });
      syncActiveViewmodelWeapon("");
      updateHUD();
      return;
    }
    // Open Team & Loadout Selection before deploying!
    openBuyOverlay("deploy");
  }

  // ========================================================================
  // Event Bindings
  // ========================================================================
  if (ui.railBtn) ui.railBtn.addEventListener("click", toggleFps3dStage);
  if (ui.headerBtn) ui.headerBtn.addEventListener("click", toggleFps3dStage);
  if (ui.toolbarBtn) ui.toolbarBtn.addEventListener("click", toggleFps3dStage);
  if (ui.modePvpBtn) ui.modePvpBtn.addEventListener("click", () => switchFps3dMode("deathmatch"));
  if (ui.modeInfernoBtn) ui.modeInfernoBtn.addEventListener("click", () => switchFps3dMode("inferno"));
  if (ui.modePveBtn) ui.modePveBtn.addEventListener("click", () => switchFps3dMode("pve_boss"));
  if (ui.deployModePvp) ui.deployModePvp.addEventListener("click", () => switchFps3dMode("deathmatch"));
  if (ui.deployModeInferno) ui.deployModeInferno.addEventListener("click", () => switchFps3dMode("inferno"));
  if (ui.deployModePve) ui.deployModePve.addEventListener("click", () => switchFps3dMode("pve_boss"));
  if (ui.openMenuBtn) ui.openMenuBtn.addEventListener("click", openMenuOverlay);
  if (ui.deployChangeModeBtn) ui.deployChangeModeBtn.addEventListener("click", openMenuOverlay);
  if (ui.menuClose) ui.menuClose.addEventListener("click", closeMenuOverlay);
  if (ui.menuConfirmBtn) ui.menuConfirmBtn.addEventListener("click", confirmMenuSelection);
  document.querySelectorAll("[data-menu-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.getAttribute("data-menu-mode") || "demolition";
      state.menuDraftMode = m;
      if (m === "pve_boss") {
        state.menuDraftMap = "reactor_core";
      } else {
        state.lastPvpMode = m;
        if (state.menuDraftMap === "reactor_core") state.menuDraftMap = "dust2";
      }
      syncMenuUi();
    });
  });
  document.querySelectorAll("[data-menu-map]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mapId = btn.getAttribute("data-menu-map") || "dust2";
      state.menuDraftMap = mapId;
      if (mapId === "reactor_core") {
        state.menuDraftMode = "pve_boss";
      } else if (state.menuDraftMode === "pve_boss") {
        state.menuDraftMode = state.lastPvpMode || "demolition";
      }
      syncMenuUi();
    });
  });
  if (ui.backDmBtn) ui.backDmBtn.addEventListener("click", returnToDeathmatchRoom);
  if (ui.closeBtn) ui.closeBtn.addEventListener("click", closeFps3dStage);
  if (ui.roundLeaveBtn) ui.roundLeaveBtn.addEventListener("click", closeFps3dStage);
  if (ui.cs2LeaveBtn) ui.cs2LeaveBtn.addEventListener("click", closeFps3dStage);
  if (ui.pveDefeatLeaveBtn) ui.pveDefeatLeaveBtn.addEventListener("click", closeFps3dStage);
  if (ui.pveDefeatDetailBtn) {
    ui.pveDefeatDetailBtn.addEventListener("click", () => {
      state.endShowDetail = true;
      updateHUD();
    });
  }
  if (ui.cs2DetailBtn) {
    ui.cs2DetailBtn.addEventListener("click", () => {
      state.endShowDetail = true;
      updateHUD();
    });
  }
  if (ui.roundBackBtn) {
    ui.roundBackBtn.addEventListener("click", () => {
      state.endShowDetail = false;
      updateHUD();
    });
  }
  if (ui.cs2TabBoth) ui.cs2TabBoth.addEventListener("click", () => setEndLineupView("both"));
  if (ui.cs2TabRed) ui.cs2TabRed.addEventListener("click", () => setEndLineupView("red"));
  if (ui.cs2TabBlue) ui.cs2TabBlue.addEventListener("click", () => setEndLineupView("blue"));
  if (ui.archiveCloseBtn) ui.archiveCloseBtn.addEventListener("click", closeFps3dArchiveModal);
  if (ui.archiveModal) {
    ui.archiveModal.addEventListener("click", (e) => {
      if (e.target === ui.archiveModal) closeFps3dArchiveModal();
    });
  }
  if (ui.joinBtn) ui.joinBtn.addEventListener("click", handleJoinButtonClick);
  if (ui.settingsBtn) {
    ui.settingsBtn.addEventListener("click", () => {
      if (state.settingsOpen) closeSettingsOverlay();
      else openSettingsOverlay();
    });
  }
  if (ui.settingsClose) ui.settingsClose.addEventListener("click", closeSettingsOverlay);
  if (ui.settingsDoneBtn) ui.settingsDoneBtn.addEventListener("click", closeSettingsOverlay);
  if (ui.settingsOverlay) {
    ui.settingsOverlay.addEventListener("click", (e) => {
      if (e.target === ui.settingsOverlay) closeSettingsOverlay();
    });
  }
  if (ui.settingsResetBtn) {
    ui.settingsResetBtn.addEventListener("click", () => {
      state.settings = sanitizeSettings(null);
      state.listeningAction = "";
      saveStoredSettings(state.settings);
      applyQualitySettings();
      syncSettingsUI();
      updateControlsHintBar();
      if (ui.keybindTip) ui.keybindTip.textContent = "已恢复默认灵敏度、画质与键位";
    });
  }
  if (ui.sensRange) {
    ui.sensRange.addEventListener("input", () => {
      state.settings.sensitivity = sanitizeSettings({ ...state.settings, sensitivity: Number(ui.sensRange.value) }).sensitivity;
      if (ui.sensVal) ui.sensVal.textContent = `${state.settings.sensitivity.toFixed(2)}x`;
      saveStoredSettings(state.settings);
    });
  }
  if (ui.adsSensRange) {
    ui.adsSensRange.addEventListener("input", () => {
      state.settings.adsSensitivity = sanitizeSettings({ ...state.settings, adsSensitivity: Number(ui.adsSensRange.value) }).adsSensitivity;
      if (ui.adsSensVal) ui.adsSensVal.textContent = `${state.settings.adsSensitivity.toFixed(2)}x`;
      saveStoredSettings(state.settings);
    });
  }
  if (ui.adsModeToggleBtn) {
    ui.adsModeToggleBtn.addEventListener("click", () => setAdsMode("toggle"));
  }
  if (ui.adsModeHoldBtn) {
    ui.adsModeHoldBtn.addEventListener("click", () => setAdsMode("hold"));
  }
  if (ui.qualityLowBtn) {
    ui.qualityLowBtn.addEventListener("click", () => setQualityMode("low"));
  }
  if (ui.qualityBalancedBtn) {
    ui.qualityBalancedBtn.addEventListener("click", () => setQualityMode("balanced"));
  }
  if (ui.qualityHighBtn) {
    ui.qualityHighBtn.addEventListener("click", () => setQualityMode("high"));
  }
  if (ui.weaponBtn) {
    ui.weaponBtn.addEventListener("click", () => {
      if (state.buyOpen) closeBuyOverlay();
      else openBuyOverlay(state.joined ? "loadout" : "deploy");
    });
  }
  if (ui.buyClose) ui.buyClose.addEventListener("click", closeBuyOverlay);
  if (ui.deployConfirmBtn) ui.deployConfirmBtn.addEventListener("click", deployIntoMatch);

  if (ui.pickRed) {
    ui.pickRed.addEventListener("click", () => {
      state.selectedTeam = "red";
      syncBuyPanelSelection();
    });
  }
  if (ui.pickBlue) {
    ui.pickBlue.addEventListener("click", () => {
      state.selectedTeam = "blue";
      syncBuyPanelSelection();
    });
  }
  if (ui.previewStage) {
    ui.previewStage.addEventListener("pointerdown", (e) => {
      state.previewDragging = true;
      state.previewLastX = e.clientX;
    });
    window.addEventListener("pointermove", (e) => {
      if (!state.previewDragging || !state.buyOpen) return;
      const dx = e.clientX - state.previewLastX;
      state.previewLastX = e.clientX;
      state.previewYaw += dx * 0.015;
      if (previewOperatorMesh) previewOperatorMesh.rotation.y = state.previewYaw;
    });
    window.addEventListener("pointerup", () => {
      state.previewDragging = false;
    });
  }
  if (playfield) {
    playfield.addEventListener("pointerdown", (e) => {
      if (!state.lastRoundEnded || state.endShowDetail) return;
      if (e.target?.closest?.("button, .fps3d-cs2-banner")) return;
      state.endDragging = true;
      state.endLastX = e.clientX;
    });
    window.addEventListener("pointermove", (e) => {
      if (!state.endDragging || !state.lastRoundEnded) return;
      const dx = e.clientX - state.endLastX;
      state.endLastX = e.clientX;
      state.endCamOrbitYaw = clamp(state.endCamOrbitYaw + dx * 0.0055, -0.45, 0.45);
    });
    window.addEventListener("pointerup", () => {
      state.endDragging = false;
    });
  }

  if (ui.channelCard) {
    const openFromCard = () => {
      if (typeof switchSession === "function") {
        switchSession("group", FPS3D_ROOM_ID, "3D 团队死斗 (Dust2)", "枪", "红蓝死斗 · 开局配装 · 单枪皮肤");
      }
      openFps3dStage();
      if (typeof closeSidebar === "function") closeSidebar();
    };
    ui.channelCard.addEventListener("click", openFromCard);
    ui.channelCard.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openFromCard();
      }
    });
  }

  document.querySelectorAll(".fps3d-weapon-choice").forEach((btn) => {
    btn.addEventListener("click", () => {
      const wId = btn.dataset.weapon;
      const def = SHARED?.WEAPONS[wId];
      if (!wId || !def) return;
      if (!isWeaponUnlockedClient(wId)) {
        if (typeof window.openCasesModal === "function") {
          closeBuyOverlay();
          window.openCasesModal("cases");
        }
        return;
      }

      state.configWeaponId = wId;
      if (def.slot === 1) state.loadout.primary = wId;
      else if (def.slot === 2) state.loadout.secondary = wId;
      else if (def.slot === 3) state.loadout.melee = wId;
      localStorage.setItem(LOADOUT_KEY, JSON.stringify(state.loadout));

      if (state.joined) {
        state.activeWeaponId = wId;
        state.adsLevel = 0;
        state.localReloadUntil = 0;
        cancelInspect();
        sendWs("fps3d_select_weapon", {
          roomId: state.activeRoomId || FPS3D_ROOM_ID,
          controlToken: state.controlToken,
          weaponId: wId,
          skinId: state.skinsMap[wId] || "default"
        });
      }
      syncBuyPanelSelection();
      updateHUD();
    });
  });

  function getSpectateTeammate(snap, me) {
    if (!snap || !Array.isArray(snap.players) || !me) return null;
    const aliveAllies = snap.players.filter((pl) => pl.alive && pl.userId !== me.userId && pl.team === me.team);
    const pool = aliveAllies.length > 0
      ? aliveAllies
      : snap.players.filter((pl) => pl.alive && pl.userId !== me.userId);
    if (pool.length === 0) return null;
    const found = pool.find((pl) => pl.userId === state.spectateTargetId);
    if (found) return found;
    state.spectateTargetId = pool[0].userId;
    return pool[0];
  }

  function cycleSpectatorTarget(step = 1) {
    const snap = state.snapshot;
    const me = getSelfPlayer();
    if (!snap || !me || me.alive) return;
    const aliveAllies = (snap.players || []).filter((pl) => pl.alive && pl.userId !== me.userId && pl.team === me.team);
    const pool = aliveAllies.length > 0
      ? aliveAllies
      : (snap.players || []).filter((pl) => pl.alive && pl.userId !== me.userId);
    if (pool.length === 0) return;
    const curIdx = pool.findIndex((pl) => pl.userId === state.spectateTargetId);
    const nextIdx = curIdx < 0 ? 0 : (curIdx + step + pool.length) % pool.length;
    state.spectateTargetId = pool[nextIdx].userId;
    updateHUD();
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mousedown", (e) => {
    if (!state.isOpen) return;
    canvas.focus();
    const selfP = getSelfPlayer();
    if (state.joined && selfP && !selfP.alive && state.activeMode === "demolition" && !state.buyOpen && !state.settingsOpen && !state.menuOpen) {
      e.preventDefault();
      cycleSpectatorTarget(e.button === 2 ? -1 : 1);
      return;
    }
    if (e.button === 2) {
      e.preventDefault();
      if (state.pointerLocked || state.joined) {
        toggleAdsOrSecondaryAction(true);
      }
      return;
    }
    if (e.button === 0 && state.joined && !state.buyOpen && !state.settingsOpen) {
      if (!state.pointerLocked && canvas.requestPointerLock) {
        try { Promise.resolve(canvas.requestPointerLock()).catch(() => {}); } catch (_) {}
      }
      state.draggingLook = true;
      state.lastMouseX = e.clientX;
      state.lastMouseY = e.clientY;
      const activeDef = SHARED?.WEAPONS[state.activeWeaponId];
      if (activeDef?.type === "grenade") {
        startGrenadePrime("left", activeDef);
        return;
      }
      state.input.shoot = true;
      // Send exact untouched aim/adsLevel BEFORE recoil kicks state.pitch/state.yaw
      publishInput();
      triggerClientShotFeedback();
    }
  });

  playfield.addEventListener("wheel", (e) => {
    if (!state.isOpen || !state.joined || state.buyOpen || state.settingsOpen) return;
    e.preventDefault();
    cycleWeaponSlot(e.deltaY);
  }, { passive: false });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 2) {
      if (state.grenadeHoldBtn === "right") {
        releaseGrenadeThrow("right");
      } else if (state.holdingAds) {
        toggleAdsOrSecondaryAction(false);
      }
    }
    if (e.button === 0) {
      if (state.grenadeHoldBtn === "left") {
        releaseGrenadeThrow("left");
        state.draggingLook = false;
      } else if (state.input.shoot) {
        state.input.shoot = false;
        state.draggingLook = false;
        publishInput();
      }
    }
  });

  window.addEventListener("mousemove", (e) => {
    if (!state.isOpen || !state.joined || state.buyOpen || state.settingsOpen) return;
    const baseSens = 0.0022 * state.settings.sensitivity;
    const adsMult = state.adsLevel > 0 ? state.settings.adsSensitivity : 1.0;
    const scopeMult = state.adsLevel === 2 ? 0.42 : (state.adsLevel === 1 ? 0.68 : 1.0);
    const sens = baseSens * adsMult * scopeMult;
    if (state.pointerLocked) {
      state.yaw -= e.movementX * sens;
      state.pitch = clamp(state.pitch - e.movementY * sens, -1.45, 1.45);
    } else if (state.draggingLook) {
      const dx = e.clientX - state.lastMouseX;
      const dy = e.clientY - state.lastMouseY;
      state.lastMouseX = e.clientX;
      state.lastMouseY = e.clientY;
      state.yaw -= dx * sens * 1.4;
      state.pitch = clamp(state.pitch - dy * sens * 1.4, -1.45, 1.45);
    }
  });

  document.addEventListener("pointerlockchange", () => {
    state.pointerLocked = document.pointerLockElement === canvas;
    if (!state.pointerLocked) resetInputs();
    updateHUD();
  });

  window.addEventListener("blur", () => {
    if (state.isOpen) resetInputs();
  });

  window.addEventListener("keydown", (e) => {
    if (!state.isOpen) return;
    const tag = String(e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;

    if (state.settingsOpen) {
      if (state.listeningAction) {
        e.preventDefault();
        if (e.code === "Escape") {
          state.listeningAction = "";
          if (ui.keybindTip) ui.keybindTip.textContent = "已取消改键";
          renderKeybindsGrid();
          return;
        }
        if (e.code && e.code !== "MetaLeft" && e.code !== "MetaRight" && e.code !== "Unidentified") {
          const action = state.listeningAction;
          state.listeningAction = "";
          applyKeybindChange(action, e.code);
        }
        return;
      }
      if (e.code === "Escape") {
        e.preventDefault();
        closeSettingsOverlay();
      }
      return;
    }

    if (matchesKeyAction(e, "buy")) {
      e.preventDefault();
      if (state.buyOpen) closeBuyOverlay();
      else openBuyOverlay(state.joined ? "loadout" : "deploy");
      return;
    }
    if (!state.joined) return;
    if (state.buyOpen) return;

    if (matchesKeyAction(e, "forward")) state.input.forward = true;
    else if (matchesKeyAction(e, "back")) state.input.back = true;
    else if (matchesKeyAction(e, "left")) state.input.left = true;
    else if (matchesKeyAction(e, "right")) state.input.right = true;
    else if (matchesKeyAction(e, "jump")) { e.preventDefault(); state.input.jump = true; }
    else if (matchesKeyAction(e, "crouch")) state.input.crouch = true;
    else if (matchesKeyAction(e, "shoot")) {
      if (!state.input.shoot) {
        state.input.shoot = true;
        if (state.joined) publishInput();
        triggerClientShotFeedback();
      }
    } else if (matchesKeyAction(e, "inspect")) {
      e.preventDefault();
      if (!e.repeat) {
        startInspect({ rare: Boolean(e.shiftKey), holdInspect: true });
      }
    } else if (matchesKeyAction(e, "interact")) {
      if (!e.repeat && state.activeMode === "pve_boss") {
        const me = getSelfPlayer();
        const inter = findNearestPveInteractable(me, state.snapshot);
        if (inter && inter.action) {
          state.activeInteractCancel = inter.cancelAction || "";
          state.activeInteractTarget = inter.targetId || "";
          sendWs("fps3d_interact", {
            roomId: state.activeRoomId || PVE_ROOM_ID,
            controlToken: state.controlToken,
            action: inter.action,
            targetId: inter.targetId
          });
        }
      } else if (!e.repeat && state.activeMode === "demolition") {
        const me = getSelfPlayer();
        const d = state.snapshot?.demolition;
        const bomb = d?.bomb;
        if (me && me.alive && d && bomb) {
          if (d.phase === "live" && me.team === "red" && bomb.state === "carried" && bomb.carrierId === me.userId) {
            const site = SHARED?.getBombsiteAt?.(state.activeMapId, me.x, me.y, me.z);
            if (site) {
              state.holdingInteractAction = "c4_plant";
              fpsAudio.playBombCue("c4_plant_tick", 0.34);
              sendWs("fps3d_interact", {
                roomId: state.activeRoomId || resolveClientRoomId("demolition", state.activeMapId),
                controlToken: state.controlToken,
                kind: "c4_plant_start"
              });
            }
          } else if (d.phase === "planted" && me.team === "blue" && bomb.state === "planted") {
            const dist = Math.hypot((me.x || 0) - (bomb.x || 0), (me.z || 0) - (bomb.z || 0));
            if (dist <= 2.4 && Math.abs((me.y || 0) - (bomb.y || 0)) <= 1.8) {
              state.holdingInteractAction = "c4_defuse";
              fpsAudio.playBombCue("c4_defuse_start", 0.4);
              sendWs("fps3d_interact", {
                roomId: state.activeRoomId || resolveClientRoomId("demolition", state.activeMapId),
                controlToken: state.controlToken,
                kind: "c4_defuse_start"
              });
            }
          }
        }
      }
    } else if (!e.repeat && e.code === "KeyG" && state.activeMode === "demolition" && !Object.values(state.settings.keybinds).includes("KeyG")) {
      const me = getSelfPlayer();
      const bomb = state.snapshot?.demolition?.bomb;
      if (me && me.alive && me.team === "red" && bomb?.state === "carried" && bomb.carrierId === me.userId) {
        sendWs("fps3d_interact", {
          roomId: state.activeRoomId || resolveClientRoomId("demolition", state.activeMapId),
          controlToken: state.controlToken,
          kind: "c4_drop"
        });
      }
    } else if (matchesKeyAction(e, "reload")) {
      triggerReload();
    } else if (matchesKeyAction(e, "slot1")) {
      switchToSlot(1);
    } else if (matchesKeyAction(e, "slot2")) {
      switchToSlot(2);
    } else if (matchesKeyAction(e, "slot3")) {
      switchToSlot(3);
    } else if (matchesKeyAction(e, "slot4")) {
      switchToSlot(4);
    } else if (!e.repeat && state.activeMode === "demolition" && e.code === "Digit5" && !Object.values(state.settings.keybinds).includes("Digit5")) {
      const me = getSelfPlayer();
      const bomb = state.snapshot?.demolition?.bomb;
      if (me && me.alive && me.team === "red" && bomb?.state === "carried" && bomb.carrierId === me.userId) {
        switchToSlot(5);
      }
    } else if (!e.repeat && state.activeMode === "pve_boss" && (
      matchesKeyAction(e, "stim") ||
      ((e.code === "Digit5" || e.code === "KeyQ") && !Object.values(state.settings.keybinds).includes(e.code))
    )) {
      e.preventDefault();
      triggerUseStim();
    } else if (matchesKeyAction(e, "scoreboard")) {
      e.preventDefault();
      if (ui.sbOverlay) {
        ui.sbOverlay.style.display = "flex";
        if (state.snapshot) renderScoreboard(state.snapshot, true);
      }
    } else if (e.key === "ArrowLeft") state.input.lookLeft = true;
    else if (e.key === "ArrowRight") state.input.lookRight = true;
    else if (e.key === "ArrowUp") state.input.lookUp = true;
    else if (e.key === "ArrowDown") state.input.lookDown = true;
  });

  window.addEventListener("keyup", (e) => {
    if (!state.isOpen) return;
    if (matchesKeyAction(e, "forward")) state.input.forward = false;
    else if (matchesKeyAction(e, "back")) state.input.back = false;
    else if (matchesKeyAction(e, "left")) state.input.left = false;
    else if (matchesKeyAction(e, "right")) state.input.right = false;
    else if (matchesKeyAction(e, "jump")) state.input.jump = false;
    else if (matchesKeyAction(e, "crouch")) state.input.crouch = false;
    else if (matchesKeyAction(e, "shoot")) state.input.shoot = false;
    else if (matchesKeyAction(e, "inspect")) {
      state.meleeFsm.holdInspect = false;
    }
    else if (matchesKeyAction(e, "interact")) {
      if (state.activeMode === "pve_boss" && state.activeInteractCancel) {
        sendWs("fps3d_interact", {
          roomId: state.activeRoomId || PVE_ROOM_ID,
          controlToken: state.controlToken,
          action: state.activeInteractCancel,
          targetId: state.activeInteractTarget || ""
        });
      } else if (state.activeMode === "demolition") {
        cancelDemolitionInteract();
      }
      state.activeInteractCancel = "";
      state.activeInteractTarget = "";
    }
    else if (matchesKeyAction(e, "scoreboard") && ui.sbOverlay) ui.sbOverlay.style.display = "none";
    else if (e.key === "ArrowLeft") state.input.lookLeft = false;
    else if (e.key === "ArrowRight") state.input.lookRight = false;
    else if (e.key === "ArrowUp") state.input.lookUp = false;
    else if (e.key === "ArrowDown") state.input.lookDown = false;
  });

  // ========================================================================
  // WebSocket Message Handlers
  // ========================================================================
  function handleFps3dMessage(data) {
    if (!data || !data.type) return;
    const p = data.payload || {};

    if (data.type === "fps3d_joined_ack") {
      state.joined = true;
      state.joining = false;
      if (p.roomId) state.activeRoomId = p.roomId;
      if (p.mode) state.activeMode = p.mode;
      if (p.mapId) {
        state.activeMapId = p.mapId;
        if (state.renderedMapId !== p.mapId) rebuildMapWorld(p.mapId);
      }
      if (p.duelMeta) state.duelMeta = p.duelMeta;
      state.selfUserId = p.selfUserId || "";
      state.controlToken = p.controlToken || state.controlToken;
      state.inputSeq = 0;
    state.localStimUntil = 0;
    prevBossSoundSeq = 0;
    bossCueLastPlayedAt.clear();
    if (ui.stimVignette) ui.stimVignette.classList.remove("is-active");
      state.predHistory.length = 0;
      if (p.team === "red" || p.team === "blue") state.selectedTeam = p.team;
      if (state.controlToken) sessionStorage.setItem(TOKEN_KEY, state.controlToken);
      updateHUD();
      return;
    }

    if (data.type === "fps3d_join_rejected") {
      state.joined = false;
      state.wantsJoin = false;
      state.joining = false;
      updateHUD();
      return;
    }

    if (data.type === "fps3d_hit") {
      showHitmarker(!!p.headshot);
      if (Number(p.damage) > 0) {
        const dmgVal = Math.round(Number(p.damage));
        spawnDamageFloat(p.headshot ? `-${dmgVal} 爆头` : `-${dmgVal}`, "outgoing", !!p.headshot);
      }
      if (p.melee && p.surface !== "wall") {
        state.meleeHitstopUntil = performance.now() + 40;
        state.recoilVisual = Math.min(1.8, state.recoilVisual + (p.heavy ? 0.42 : 0.24));
      }
      fpsAudio.playHit(!!p.headshot, !!p.melee, p);
      return;
    }

    if (data.type === "fps3d_damaged") {
      if (Number(p.damage) > 0) {
        showIncomingDamage(p.damage, !!p.headshot, p);
      }
      return;
    }

    if (data.type === "fps3d_kill") {
      if (p.killerId === state.selfUserId) {
        showValorantKillBanner(p);
        fpsAudio.playValorantKill(p.streak, !!p.headshot);
      }
      return;
    }

    if (data.type === "fps3d_grenade_event") {
      spawnExplosionFx(p.x || 0, p.y || 0, p.z || 0, p.kind);
      fpsAudio.playGrenadeEvent(p.kind);
      return;
    }

    if (data.type === "fps3d_bomb_event") {
      if (p.roomId && state.activeRoomId && p.roomId !== state.activeRoomId) return;
      const kind = String(p.kind || "");
      const me = getSelfPlayer();
      if (kind === "plant_start") {
        fpsAudio.playBombCue("c4_plant_tick", 0.36);
      } else if (kind === "planted") {
        fpsAudio.playBombCue("c4_planted", 0.56);
        state.bombBeepLastAt = performance.now();
        if (typeof showToast === "function") showToast(`⚠ C4 已安放在 ${p.site || ""} 包点！35 秒后引爆`, "warn");
      } else if (kind === "defuse_start") {
        fpsAudio.playBombCue("c4_defuse_start", 0.44);
      } else if (kind === "defused") {
        fpsAudio.playBombCue("c4_defused", 0.52);
        if (typeof showToast === "function") showToast("C4 已拆除！保卫者赢得本回合", "info");
      } else if (kind === "exploded") {
        spawnExplosionFx(p.x || 0, p.y || 0, p.z || 0, "hegrenade");
        spawnExplosionFx((p.x || 0) + 1.5, (p.y || 0) + 0.8, p.z || 0, "hegrenade");
        fpsAudio.playBombCue("c4_explode", 0.72);
        if (typeof showToast === "function") showToast("💥 C4 引爆成功！潜伏者赢得本回合", "warn");
      } else if (kind === "halftime") {
        state.pendingDemoSpawnSnap = true;
        fpsAudio.playBombCue("demo_round_start", 0.46);
        if (typeof showToast === "function") showToast(p.message || "半场换边！红蓝攻防已互换", "info");
      } else if (kind === "round_start") {
        state.pendingDemoSpawnSnap = true;
        state.holdingInteractAction = "";
        state.spectateTargetId = "";
        state.localReloadUntil = 0;
        state.flashUntil = 0;
        state.flashIntensity = 0;
        state.adsLevel = 0;
        state.localVelY = 0;
        state.predHistory.length = 0;
        clearDamageIndicators();
        cancelInspect();
        fpsAudio.playBombCue("demo_round_start", 0.38);
      } else if (kind === "round_end") {
        state.holdingInteractAction = "";
        const won = me && p.winnerTeam === me.team;
        fpsAudio.playBombCue(won ? "demo_round_win" : "demo_round_loss", 0.46);
        if (p.message && typeof showToast === "function") {
          showToast(p.message, won ? "info" : "warn");
        }
      }
      return;
    }

    if (data.type === "fps3d_flash") {
      const now = performance.now();
      state.flashStartedAt = now;
      state.flashUntil = now + Math.max(400, Number(p.durationMs || 2200));
      state.flashIntensity = clamp(Number(p.intensity || 0.9), 0.25, 1.0);
      fpsAudio.playFlashRinging(state.flashIntensity);
      return;
    }

    if (data.type === "fps3d_tick") {
      if (p.roomId && state.activeRoomId && p.roomId !== state.activeRoomId) return;
      const receivedAt = performance.now();
      const prev = state.snapshot;
      const roundChanged = Boolean(prev && Number(prev.round || 0) !== Number(p.round || 0));
      const seqGap = prev && Number.isFinite(Number(p.seq))
        ? Number(p.seq) - Number(prev.seq || 0)
        : 1;
      if (prev && !roundChanged && seqGap <= 0) return;

      if (p.mode) state.activeMode = p.mode;
      if (p.mapId) {
        state.activeMapId = p.mapId;
        if (state.renderedMapId !== p.mapId) rebuildMapWorld(p.mapId);
      }
      if (p.duelMeta) state.duelMeta = p.duelMeta;

      const byId = new Map();
      if (Array.isArray(p.players)) {
        for (let i = 0; i < p.players.length; i++) {
          byId.set(p.players[i].userId, p.players[i]);
        }
      }
      p._playersById = byId;

      recordFps3dServerClock(p, receivedAt);
      if (state.snapshotAt > 0) {
        const elapsed = receivedAt - state.snapshotAt;
        if (elapsed >= 20 && elapsed <= 220) {
          state.snapshotIntervalMs = state.snapshotIntervalMs * 0.72 + elapsed * 0.28;
          state.interpDelayMs = clamp(state.snapshotIntervalMs * 1.7, 70, 125);
        }
      }

      const prevDemoSub = Number(prev?.demolition?.subRound || 0);
      const nextDemoSub = Number(p.demolition?.subRound || 0);
      const subRoundChanged = Boolean(p.mode === "demolition" && prev?.demolition && p.demolition && prevDemoSub !== nextDemoSub);
      const prevMe = state.prevSnapshot?._playersById?.get(state.selfUserId) || null;
      const me = byId.get(state.selfUserId) || null;
      const teamChanged = Boolean(prevMe && me && prevMe.team !== me.team);
      const demoFreezeEntered = Boolean(p.mode === "demolition" && prev?.demolition?.phase !== "freeze" && p.demolition?.phase === "freeze");

      if (p && p.roomCounts === undefined && prev?.roomCounts) {
        p.roomCounts = prev.roomCounts;
      }
      state.prevSnapshot = prev;
      state.snapshot = p;
      state.snapshotAt = receivedAt;
      if (roundChanged || subRoundChanged || teamChanged || !prev || seqGap > 3) {
        state.snapshotHistory = [];
      }
      state.snapshotHistory.push(p);
      if (state.snapshotHistory.length > FPS3D_INTERP_HISTORY_LIMIT) {
        state.snapshotHistory.splice(0, state.snapshotHistory.length - FPS3D_INTERP_HISTORY_LIMIT);
      }

      if (Array.isArray(p.tracers)) {
        for (const tr of p.tracers) {
          if (tr.id > state.lastSpawnedTracerId) {
            state.lastSpawnedTracerId = tr.id;
            spawnTracerMesh(tr);
          }
        }
      }

      const justSpawned = Boolean(
        me && me.alive && (
          !prevMe || !prevMe.alive || roundChanged ||
          subRoundChanged || teamChanged || demoFreezeEntered || state.pendingDemoSpawnSnap
        )
      );
      if (justSpawned) {
        state.pendingDemoSpawnSnap = false;
        state.localReloadUntil = 0;
        state.flashUntil = 0;
        state.flashIntensity = 0;
        state.adsLevel = 0;
        state.holdingInteractAction = "";
        state.spectateTargetId = "";
        clearDamageIndicators();
        cancelInspect();
      } else if (
        prevMe && prevMe.alive && me && me.alive &&
        Number(me.hp) < Number(prevMe.hp) &&
        receivedAt - state.lastDamageEventAt > 120
      ) {
        showIncomingDamage(Number(prevMe.hp) - Number(me.hp), false, null);
      }
      reconcileLocalPrediction(me, justSpawned);

      if (me && me.reloading && receivedAt >= state.localReloadUntil) {
        const wDef = SHARED?.WEAPONS[me.weaponId];
        state.localReloadStartedAt = receivedAt;
        state.localReloadDuration = wDef?.reloadMs || 1600;
        state.localReloadUntil = state.localReloadStartedAt + state.localReloadDuration * (1 - (me.reloadProgress || 0));
      } else if (me && !me.reloading && receivedAt - state.localReloadStartedAt > 200) {
        state.localReloadUntil = 0;
      }
      if (me && me.adsLevel !== state.adsLevel && me.weaponId === "awp" && me.adsLevel === 0) {
        const awpJustFired = Boolean(prevMe && prevMe.weaponId === "awp" && Number(me.ammo) < Number(prevMe.ammo));
        if (awpJustFired || receivedAt - (state.lastAdsChangedAt || 0) > 250) {
          state.adsLevel = 0;
        }
      }

      updateHUD();
    }
  }

  function handleFps3dAuthAck() {
    if (!state.isOpen) return;
    const targetRoomId = state.activeRoomId || FPS3D_ROOM_ID;
    sendWs("fps3d_sync", { roomId: targetRoomId, mode: state.activeMode });
    if (state.wantsJoin) {
      sendWs("fps3d_join", {
        roomId: targetRoomId,
        mode: state.activeMode,
        mapId: state.activeMapId,
        controlToken: state.controlToken,
        team: state.activeMode === "pve_boss" ? "blue" : state.selectedTeam,
        loadout: state.loadout,
        skins: state.skinsMap
      });
    }
  }

  function handleFps3dDisconnect() {
    state.joined = false;
    state.joining = false;
    state.snapshotHistory = [];
    state.predHistory = [];
    state.inputSeq = 0;
    state.localStimUntil = 0;
    prevBossSoundSeq = 0;
    bossCueLastPlayedAt.clear();
    if (ui.stimVignette) ui.stimVignette.classList.remove("is-active");
    state.prevLocalJump = false;
    resetInputs();
  }

  function createFps3dInspectViewer(canvasEl) {
    if (!canvasEl || !THREE) return null;
    const rendererInst = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
    rendererInst.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    rendererInst.outputEncoding = THREE.sRGBEncoding || rendererInst.outputEncoding;
    rendererInst.shadowMap.enabled = false;

    const inspectScene = new THREE.Scene();
    const inspectCam = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 20);
    inspectCam.position.set(0, 0.14, 1.05);
    inspectCam.lookAt(0, 0.02, 0);

    inspectScene.add(new THREE.HemisphereLight(0xfffbeb, 0x1e293b, 1.15));
    const dirA = new THREE.DirectionalLight(0xffffff, 1.2);
    dirA.position.set(1.8, 2.5, 2.2);
    inspectScene.add(dirA);
    const dirB = new THREE.DirectionalLight(0x93c5fd, 0.55);
    dirB.position.set(-2.0, -0.6, -1.5);
    inspectScene.add(dirB);

    const pivot = new THREE.Group();
    inspectScene.add(pivot);

    let currentRig = null;
    let disposed = false;
    let rafId = null;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let rotY = 0.58;
    let rotX = 0.16;
    let camDist = 1.28;
    let lastW = 0;
    let lastH = 0;

    function resize() {
      if (disposed) return;
      const w = Math.max(240, canvasEl.clientWidth || canvasEl.width || 560);
      const h = Math.max(160, canvasEl.clientHeight || canvasEl.height || 300);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      rendererInst.setSize(w, h, false);
      inspectCam.aspect = w / h;
      inspectCam.updateProjectionMatrix();
    }

    function onDown(e) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
    function onMove(e) {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.012;
      rotX = clamp(rotX + (e.clientY - lastY) * 0.01, -0.95, 0.95);
      lastX = e.clientX;
      lastY = e.clientY;
    }
    function onUp() {
      dragging = false;
    }
    function onWheel(e) {
      e.preventDefault();
      camDist = clamp(camDist + e.deltaY * 0.001, 0.58, 1.85);
    }

    canvasEl.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    canvasEl.addEventListener("wheel", onWheel, { passive: false });

    function tick(now) {
      if (disposed) return;
      if (canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
        resize();
        if (!dragging) rotY += 0.0045;
        pivot.rotation.y = rotY;
        pivot.rotation.x = rotX;
        pivot.position.y = Math.sin(now * 0.002) * 0.012;
        inspectCam.position.z = camDist;
        rendererInst.render(inspectScene, inspectCam);
      }
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    return {
      setItem(weaponId, skinId, wearId = "FN") {
        if (disposed) return;
        if (currentRig && currentRig.root) {
          pivot.remove(currentRig.root);
        }
        const safeW = SHARED?.WEAPONS?.[weaponId] ? weaponId : "ak47";
        currentRig = buildWeaponModel(safeW);
        applySkinToRig(currentRig, skinId || "default", wearId || "FN");
        const isMelee = SHARED?.isKnifeWeapon?.(safeW);
        const isPistol = SHARED?.WEAPONS?.[safeW]?.type === "pistol";
        const scale = isMelee ? (safeW === "m9" || safeW === "stiletto" ? 1.75 : (safeW === "skeleton" ? 1.92 : 2.10)) : (isPistol ? 1.85 : (safeW === "awp" ? 0.88 : 1.08));
        currentRig.root.scale.setScalar(scale);
        currentRig.root.rotation.set(0, Math.PI * 0.5, 0);
        currentRig.root.position.set(0, 0, 0);
        currentRig.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(currentRig.root);
        const center = new THREE.Vector3();
        box.getCenter(center);
        currentRig.root.position.sub(center);
        pivot.add(currentRig.root);
      },
      dispose() {
        disposed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        canvasEl.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        canvasEl.removeEventListener("wheel", onWheel);
        try { rendererInst.dispose(); } catch (_) {}
      }
    };
  }

  function createFps3dCaseStageViewer(canvasEl) {
    if (!canvasEl || !THREE) return null;
    const rendererInst = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
    rendererInst.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    rendererInst.outputEncoding = THREE.sRGBEncoding || rendererInst.outputEncoding;
    rendererInst.shadowMap.enabled = false;

    const stageScene = new THREE.Scene();
    stageScene.fog = new THREE.Fog(0x0b1220, 4.2, 10.5);

    const stageCam = new THREE.PerspectiveCamera(38, 16 / 9, 0.08, 25);
    stageScene.add(new THREE.HemisphereLight(0xfffbeb, 0x1e293b, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 1.0);
    sun.position.set(2.8, 4.8, 3.2);
    stageScene.add(sun);
    const rim = new THREE.DirectionalLight(0x60a5fa, 0.45);
    rim.position.set(-2.5, 1.8, -2.6);
    stageScene.add(rim);

    // Dust2 sandstone pixel floor
    const floorTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#e0c79c";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#d2b483";
      for (let i = 0; i < 28; i++) g.fillRect((i * 5) % s, (i * 9) % s, 1, 1);
      g.fillStyle = "rgba(165, 130, 88, 0.25)";
      g.fillRect(0, 0, s, 1);
      g.fillRect(0, 0, 1, s);
    }, 10, 10, 16);
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshLambertMaterial({ map: floorTex })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0;
    stageScene.add(floorMesh);

    const caseShadow = createBlobShadowMesh(1.42);
    caseShadow.position.set(0, 0.008, 0);
    stageScene.add(caseShadow);

    const stagePivot = new THREE.Group();
    stageScene.add(stagePivot);

    const caseRoot = new THREE.Group();
    stagePivot.add(caseRoot);

    const innerGlowLight = new THREE.PointLight(0xf59e0b, 0, 3.8);
    innerGlowLight.position.set(0, 0.48, 0);
    caseRoot.add(innerGlowLight);

    const innerBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const innerBeamMesh = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.65, 0.52), innerBeamMat);
    innerBeamMesh.position.set(0, 0.56, 0);
    innerBeamMesh.visible = false;
    caseRoot.add(innerBeamMesh);

    const CASE_STAGE_THEMES = {
      case_dust2_classic: {
        style: "dust2",
        badge: "DUST2",
        wallBg: "#b07c45",
        wallTrim: "#6e4722",
        metalHex: 0x292524,
        accentHex: 0xf59e0b,
        glowHex: 0xf59e0b,
        velvetHex: 0x1c1917,
        pulseCore: false
      },
      case_mirage_legend: {
        style: "legend",
        badge: "LEGEND",
        wallBg: "#1f5a87",
        wallTrim: "#123452",
        metalHex: 0xc29b3f,
        accentHex: 0x38bdf8,
        glowHex: 0x38bdf8,
        velvetHex: 0x0f172a,
        pulseCore: false
      },
      case_cyber_reactor: {
        style: "cyber",
        badge: "CYBER",
        wallBg: "#1f2937",
        wallTrim: "#0f172a",
        metalHex: 0x334155,
        accentHex: 0x22d3ee,
        glowHex: 0x22d3ee,
        velvetHex: 0x020617,
        pulseCore: true
      },
      case_crimson_abyss: {
        style: "abyss",
        badge: "ABYSS",
        wallBg: "#1f1215",
        wallTrim: "#0f090b",
        metalHex: 0x27272a,
        accentHex: 0xf43f5e,
        glowHex: 0xf43f5e,
        velvetHex: 0x18090c,
        pulseCore: true
      },
      case_imperial_vault: {
        style: "imperial",
        badge: "ROYAL",
        wallBg: "#4c1424",
        wallTrim: "#2e0b16",
        metalHex: 0xb45309,
        accentHex: 0xfacc15,
        glowHex: 0xeab308,
        velvetHex: 0x1e0f17,
        pulseCore: false
      }
    };

    function getCaseTheme(caseId) {
      return CASE_STAGE_THEMES[caseId] || CASE_STAGE_THEMES.case_dust2_classic;
    }

    function makeCaseWallTexture(theme) {
      return makeCanvasTexture((g, s) => {
        g.fillStyle = theme.wallBg;
        g.fillRect(0, 0, s, s);
        if (theme.style === "legend") {
          g.fillStyle = theme.wallTrim;
          g.fillRect(0, 0, s, 3); g.fillRect(0, s - 3, s, 3);
          g.fillRect(0, 0, 3, s); g.fillRect(s - 3, 0, 3, s);
          for (let y = 6; y < s - 5; y += 6) g.fillRect(3, y, s - 6, 1);
          g.fillStyle = "#38bdf8";
          g.fillRect(4, 11, s - 8, 2);
          g.fillRect(4, s - 13, s - 8, 2);
          g.fillStyle = "#facc15";
          g.fillRect(14, 14, 4, 4);
        } else if (theme.style === "cyber") {
          g.fillStyle = theme.wallTrim;
          g.fillRect(0, 0, s, 3); g.fillRect(0, s - 3, s, 3);
          g.fillRect(0, 0, 3, s); g.fillRect(s - 3, 0, 3, s);
          // Tech seam grid & glowing cyan reactor trace
          g.fillStyle = "#334155";
          g.fillRect(3, 10, s - 6, 2);
          g.fillRect(3, s - 12, s - 6, 2);
          g.fillStyle = "#22d3ee";
          g.fillRect(4, 15, s - 8, 2);
          g.fillRect(8, 12, 2, 8);
          g.fillRect(s - 10, 12, 2, 8);
          g.fillStyle = "#facc15";
          for (let x = 3; x < s - 5; x += 6) {
            g.fillRect(x, 3, 3, 2);
            g.fillRect(x, s - 5, 3, 2);
          }
        } else if (theme.style === "abyss") {
          g.fillStyle = theme.wallTrim;
          g.fillRect(0, 0, s, 2); g.fillRect(0, s - 2, s, 2);
          g.fillRect(0, 0, 2, s); g.fillRect(s - 2, 0, 2, s);
          // Cracked obsidian magma veins
          g.fillStyle = "#7f1d1d";
          g.fillRect(5, 6, 3, 20); g.fillRect(7, 13, 14, 3); g.fillRect(18, 8, 3, 18);
          g.fillStyle = "#f43f5e";
          g.fillRect(6, 7, 1, 18); g.fillRect(8, 14, 12, 1); g.fillRect(19, 9, 1, 16);
          g.fillStyle = "#fb923c";
          g.fillRect(6, 14, 2, 1); g.fillRect(14, 14, 2, 1); g.fillRect(19, 19, 1, 2);
        } else if (theme.style === "imperial") {
          g.fillStyle = theme.wallTrim;
          g.fillRect(0, 0, s, 3); g.fillRect(0, s - 3, s, 3);
          g.fillRect(0, 0, 3, s); g.fillRect(s - 3, 0, 3, s);
          // Gilded lattice & royal medallion motif
          g.fillStyle = "#d97706";
          g.fillRect(3, 3, s - 6, 2); g.fillRect(3, s - 5, s - 6, 2);
          g.fillRect(3, 3, 2, s - 6); g.fillRect(s - 5, 3, 2, s - 6);
          g.fillStyle = "#facc15";
          g.fillRect(13, 11, 6, 10);
          g.fillRect(11, 13, 10, 6);
          g.fillStyle = "#9f1239";
          g.fillRect(14, 14, 4, 4);
        } else {
          // Dust2 weathered wood ammo crate with diagonal X-brace
          g.fillStyle = theme.wallTrim;
          g.fillRect(0, 0, s, 3); g.fillRect(0, s - 3, s, 3);
          g.fillRect(0, 0, 3, s); g.fillRect(s - 3, 0, 3, s);
          for (let y = 7; y < s - 4; y += 6) g.fillRect(3, y, s - 6, 1);
          for (let i = 4; i < s - 4; i++) {
            g.fillRect(i, i, 2, 2);
            g.fillRect(s - 3 - i, i, 2, 2);
          }
          g.fillStyle = "#d6bc8b";
          g.fillRect(4, 14, 4, 2);
          g.fillRect(s - 8, 14, 4, 2);
        }
      }, 1, 1, 32);
    }

    function makeLidBadgeTexture(theme) {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 32;
      const g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.fillStyle = theme.style === "imperial" ? "#2e0b16" : (theme.style === "abyss" ? "#14070a" : "#0f172a");
      g.fillRect(0, 0, 64, 32);
      const hex = `#${theme.accentHex.toString(16).padStart(6, "0")}`;
      g.fillStyle = hex;
      g.fillRect(1, 1, 62, 2);
      g.fillRect(1, 29, 62, 2);
      g.fillRect(1, 1, 2, 30);
      g.fillRect(61, 1, 2, 30);
      g.font = "bold 12px monospace";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(theme.badge, 32, 16);
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.encoding = THREE.sRGBEncoding || tex.encoding;
      return tex;
    }

    let currentCaseId = "";
    let caseParts = null;

    function buildVoxelCaseRig(caseId) {
      const theme = getCaseTheme(caseId);
      const wallTex = makeCaseWallTexture(theme);
      const badgeTex = makeLidBadgeTexture(theme);

      const wallMat = new THREE.MeshLambertMaterial({ map: wallTex });
      const metalMat = new THREE.MeshLambertMaterial({ color: theme.metalHex });
      const accentMat = new THREE.MeshPhongMaterial({
        color: theme.accentHex,
        shininess: 65,
        emissive: theme.pulseCore ? new THREE.Color(theme.glowHex) : new THREE.Color(0x000000),
        emissiveIntensity: theme.pulseCore ? 0.35 : 0
      });
      const velvetMat = new THREE.MeshLambertMaterial({ color: theme.velvetHex });
      const badgeMat = new THREE.MeshLambertMaterial({ map: badgeTex });
      const coreGlowMat = theme.pulseCore
        ? new THREE.MeshBasicMaterial({ color: theme.glowHex })
        : null;

      const modelGroup = new THREE.Group();
      const W = theme.style === "cyber" ? 1.12 : (theme.style === "imperial" ? 1.06 : 1.08);
      const H = theme.style === "abyss" ? 0.48 : 0.46;
      const D = theme.style === "cyber" ? 0.72 : 0.74;
      const T = 0.08;

      const addPart = (parent, w, h, d, x, y, z, mat) => {
        const m = new THREE.Mesh(getSharedBoxGeo(w, h, d), mat);
        m.position.set(x, y, z);
        parent.add(m);
        return m;
      };

      // Hollow base container (bottom + 4 walls + inner dark foam liner)
      addPart(modelGroup, W, T, D, 0, T / 2, 0, wallMat);
      addPart(modelGroup, W - 0.16, 0.04, D - 0.16, 0, T + 0.02, 0, velvetMat);
      addPart(modelGroup, W, H - T, T, 0, T + (H - T) / 2, D / 2 - T / 2, wallMat);
      addPart(modelGroup, W, H - T, T, 0, T + (H - T) / 2, -D / 2 + T / 2, wallMat);
      addPart(modelGroup, T, H - T, D - T * 2, -W / 2 + T / 2, T + (H - T) / 2, 0, wallMat);
      addPart(modelGroup, T, H - T, D - T * 2, W / 2 - T / 2, T + (H - T) / 2, 0, wallMat);

      // Corner hardware & handles tailored to each case style
      [-1, 1].forEach((sx) => {
        [-1, 1].forEach((sz) => {
          const bw = theme.style === "cyber" ? 0.13 : 0.11;
          addPart(modelGroup, bw, H + 0.02, bw, sx * (W / 2 - 0.03), H / 2, sz * (D / 2 - 0.03), metalMat);
          if (theme.style === "cyber") {
            addPart(modelGroup, 0.04, H - 0.08, 0.04, sx * (W / 2 + 0.02), H / 2, sz * (D / 2 + 0.02), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
          } else if (theme.style === "abyss") {
            // Jagged obsidian/iron horn spikes at corners
            addPart(modelGroup, 0.07, 0.11, 0.07, sx * (W / 2 - 0.01), H + 0.055, sz * (D / 2 - 0.01), metalMat);
            addPart(modelGroup, 0.04, 0.09, 0.04, sx * (W / 2 + 0.01), H + 0.14, sz * (D / 2 + 0.01), accentMat);
          } else if (theme.style === "imperial") {
            // Corner gilded royal medallions
            addPart(modelGroup, 0.08, 0.08, 0.08, sx * (W / 2 + 0.01), H * 0.72, sz * (D / 2 + 0.01), accentMat);
            addPart(modelGroup, 0.08, 0.08, 0.08, sx * (W / 2 + 0.01), H * 0.22, sz * (D / 2 + 0.01), accentMat);
          }
        });
        addPart(modelGroup, 0.07, 0.09, 0.30, sx * (W / 2 + 0.03), H * 0.56, 0, accentMat);
      });

      // Theme-specific exterior base details
      if (theme.style === "cyber" && coreGlowMat) {
        // Front glowing reactor core window + side cooling vents
        addPart(modelGroup, 0.58, 0.10, 0.03, 0, H * 0.44, D / 2 + 0.012, metalMat);
        addPart(modelGroup, 0.48, 0.055, 0.035, 0, H * 0.44, D / 2 + 0.018, coreGlowMat);
        addPart(modelGroup, 0.03, 0.055, 0.34, -W / 2 - 0.012, H * 0.32, 0, coreGlowMat);
        addPart(modelGroup, 0.03, 0.055, 0.34, W / 2 + 0.012, H * 0.32, 0, coreGlowMat);
      } else if (theme.style === "abyss" && coreGlowMat) {
        // Glowing molten magma fissures + forged iron cross straps
        addPart(modelGroup, 0.76, 0.035, 0.025, 0, H * 0.34, D / 2 + 0.006, coreGlowMat);
        addPart(modelGroup, 0.05, H - 0.06, 0.03, -0.32, H / 2, D / 2 + 0.01, metalMat);
        addPart(modelGroup, 0.05, H - 0.06, 0.03, 0.32, H / 2, D / 2 + 0.01, metalMat);
      } else if (theme.style === "legend") {
        // Ornate brass/azure vertical ribs
        addPart(modelGroup, 0.05, H, 0.03, -0.32, H / 2, D / 2 + 0.008, metalMat);
        addPart(modelGroup, 0.05, H, 0.03, 0.32, H / 2, D / 2 + 0.008, metalMat);
      } else if (theme.style === "imperial") {
        // Gilded chest base skirt & front filigree bars
        addPart(modelGroup, W + 0.04, 0.05, D + 0.04, 0, 0.03, 0, accentMat);
        addPart(modelGroup, 0.055, H, 0.035, -0.30, H / 2, D / 2 + 0.01, accentMat);
        addPart(modelGroup, 0.055, H, 0.035, 0.30, H / 2, D / 2 + 0.01, accentMat);
      }

      // Front latch clasps
      const claspLeft = new THREE.Group();
      claspLeft.position.set(-0.26, H, D / 2 + 0.01);
      addPart(claspLeft, 0.09, 0.14, 0.04, 0, -0.02, 0.01, accentMat);
      modelGroup.add(claspLeft);

      const claspRight = new THREE.Group();
      claspRight.position.set(0.26, H, D / 2 + 0.01);
      addPart(claspRight, 0.09, 0.14, 0.04, 0, -0.02, 0.01, accentMat);
      modelGroup.add(claspRight);

      // Front center padlock & shackle
      const padlockGroup = new THREE.Group();
      padlockGroup.position.set(0, H - 0.06, D / 2 + 0.04);
      addPart(padlockGroup, 0.15, 0.16, 0.07, 0, -0.04, 0, accentMat);
      addPart(padlockGroup, 0.03, 0.06, 0.08, 0, -0.04, 0.01, velvetMat);
      const shackleGroup = new THREE.Group();
      addPart(shackleGroup, 0.028, 0.09, 0.03, -0.042, 0.065, 0, metalMat);
      addPart(shackleGroup, 0.028, 0.09, 0.03, 0.042, 0.065, 0, metalMat);
      addPart(shackleGroup, 0.112, 0.028, 0.03, 0, 0.105, 0, metalMat);
      padlockGroup.add(shackleGroup);
      modelGroup.add(padlockGroup);

      // Hinged top lid pivoting along rear edge z = -D/2 (unique crown silhouette per case!)
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, H, -D / 2);
      const lidH = 0.14;
      addPart(lidPivot, W + 0.02, lidH, D + 0.02, 0, lidH / 2, D / 2, wallMat);
      addPart(lidPivot, W + 0.05, 0.05, 0.06, 0, 0.025, D + 0.01, metalMat);
      addPart(lidPivot, W + 0.05, 0.05, 0.06, 0, 0.025, 0, metalMat);
      let badgeY = lidH + 0.01;
      if (theme.style === "legend") {
        // Stepped arched vault top
        addPart(lidPivot, W - 0.10, 0.07, D - 0.14, 0, lidH + 0.035, D / 2, wallMat);
        addPart(lidPivot, W - 0.12, 0.025, D - 0.16, 0, lidH + 0.075, D / 2, metalMat);
        badgeY = lidH + 0.095;
      } else if (theme.style === "cyber") {
        // Twin reactor cooling fin rails + center energy strip
        [-0.36, 0.36].forEach((ox) => {
          addPart(lidPivot, 0.10, 0.065, D - 0.10, ox, lidH + 0.03, D / 2, metalMat);
          if (coreGlowMat) addPart(lidPivot, 0.03, 0.03, D - 0.18, ox, lidH + 0.065, D / 2, coreGlowMat);
        });
      } else if (theme.style === "abyss") {
        // Heavy forged armor cross-ribs + glowing seam
        [-0.30, 0.30].forEach((ox) => addPart(lidPivot, 0.08, 0.045, D + 0.03, ox, lidH + 0.02, D / 2, metalMat));
        if (coreGlowMat) addPart(lidPivot, W - 0.24, 0.02, 0.04, 0, lidH + 0.01, D / 2 - 0.18, coreGlowMat);
        if (coreGlowMat) addPart(lidPivot, W - 0.24, 0.02, 0.04, 0, lidH + 0.01, D / 2 + 0.18, coreGlowMat);
      } else if (theme.style === "imperial") {
        // Stepped royal dome lid + gilded voxel crown crest
        addPart(lidPivot, W - 0.12, 0.08, D - 0.16, 0, lidH + 0.04, D / 2, wallMat);
        addPart(lidPivot, W - 0.28, 0.055, D - 0.30, 0, lidH + 0.105, D / 2, accentMat);
        [-0.18, 0, 0.18].forEach((ox) => addPart(lidPivot, 0.055, 0.055, 0.055, ox, lidH + 0.155, D / 2, accentMat));
        badgeY = lidH + 0.14;
      } else {
        addPart(lidPivot, 0.16, 0.04, 0.05, -0.34, lidH + 0.02, D / 2, accentMat);
        addPart(lidPivot, 0.16, 0.04, 0.05, 0.34, lidH + 0.02, D / 2, accentMat);
      }
      addPart(lidPivot, 0.48, 0.022, 0.24, 0, badgeY, D / 2, badgeMat);
      modelGroup.add(lidPivot);

      return {
        modelGroup,
        lidPivot,
        claspLeft,
        claspRight,
        padlockGroup,
        shackleGroup,
        accentMat,
        pulseCore: theme.pulseCore,
        glowHex: theme.glowHex
      };
    }

    // 3D Voxel Key
    const keyGroup = new THREE.Group();
    const keyGoldMat = new THREE.MeshPhongMaterial({ color: 0xfacc15, shininess: 85 });
    const keySteelMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, shininess: 70 });
    const addKeyBox = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(getSharedBoxGeo(w, h, d), mat);
      m.position.set(x, y, z);
      keyGroup.add(m);
    };
    // Key bow + shaft + teeth oriented along -Z into keyhole
    addKeyBox(0.11, 0.11, 0.03, 0, 0, 0.18, keyGoldMat);
    addKeyBox(0.05, 0.05, 0.04, 0, 0, 0.18, new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    addKeyBox(0.032, 0.032, 0.22, 0, 0, 0.04, keySteelMat);
    addKeyBox(0.022, 0.048, 0.03, 0, -0.028, -0.04, keySteelMat);
    addKeyBox(0.022, 0.036, 0.025, 0, -0.022, 0.01, keySteelMat);
    keyGroup.visible = false;
    stagePivot.add(keyGroup);

    // Lightweight voxel particle pool for floor impact dust + unboxing glow sparks
    const particles = [];
    const particleGeo = getSharedBoxGeo(0.05, 0.05, 0.05);
    const dustMat = new THREE.MeshLambertMaterial({ color: 0xd6bc8b });
    const sparkGoldMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const sparkCyanMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });

    function spawnDustBurst() {
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(particleGeo, dustMat);
        const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
        const speed = 0.8 + Math.random() * 1.1;
        m.position.set(Math.cos(angle) * 0.42, 0.04, Math.sin(angle) * 0.3);
        stageScene.add(m);
        particles.push({
          mesh: m,
          vx: Math.cos(angle) * speed,
          vy: 0.7 + Math.random() * 0.8,
          vz: Math.sin(angle) * speed,
          gravity: 4.5,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.22
        });
      }
    }

    function spawnSparkBurst(glowHex = 0xfde047) {
      const mat = new THREE.MeshBasicMaterial({ color: glowHex });
      for (let i = 0; i < 20; i++) {
        const m = new THREE.Mesh(particleGeo, mat);
        m.position.set((Math.random() - 0.5) * 0.65, 0.38, (Math.random() - 0.5) * 0.4);
        stageScene.add(m);
        particles.push({
          mesh: m,
          vx: (Math.random() - 0.5) * 0.55,
          vy: 1.0 + Math.random() * 1.35,
          vz: (Math.random() - 0.5) * 0.55,
          gravity: -0.25,
          life: 0,
          maxLife: 0.9 + Math.random() * 0.45
        });
      }
    }

    let phase = "idle"; // "dropping" | "idle" | "unlocking" | "lid_opening" | "open_idle"
    let phaseStart = performance.now();
    let thudDone = false;
    let active = true;
    let disposed = false;
    let rafId = null;

    let orbitYaw = 0.34;
    let orbitPitch = 0.38;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    let openResolve = null;
    let openStepCb = null;
    let unlockSoundFired = false;
    let lidSoundFired = false;
    let sparkFired = false;

    function applyCaseRig(caseId) {
      if (caseParts && caseParts.modelGroup) {
        caseRoot.remove(caseParts.modelGroup);
      }
      currentCaseId = caseId || "case_dust2_classic";
      caseParts = buildVoxelCaseRig(currentCaseId);
      caseRoot.add(caseParts.modelGroup);
      innerGlowLight.color.setHex(caseParts.glowHex);
      innerBeamMat.color.setHex(caseParts.glowHex);
    }

    function resetVisualParts() {
      if (!caseParts) return;
      caseRoot.position.set(0, 0, 0);
      caseRoot.rotation.set(0, 0, 0);
      caseParts.lidPivot.rotation.x = 0;
      caseParts.claspLeft.rotation.x = 0;
      caseParts.claspRight.rotation.x = 0;
      caseParts.shackleGroup.position.y = 0;
      caseParts.padlockGroup.position.y = 0.40;
      caseParts.padlockGroup.visible = true;
      keyGroup.visible = false;
      innerGlowLight.intensity = 0;
      innerBeamMesh.visible = false;
      innerBeamMat.opacity = 0;
    }

    let lastW = 0;
    let lastH = 0;

    function resize() {
      if (disposed) return;
      const w = Math.max(280, canvasEl.clientWidth || canvasEl.width || 640);
      const h = Math.max(200, canvasEl.clientHeight || canvasEl.height || 310);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      rendererInst.setSize(w, h, false);
      stageCam.aspect = w / h;
      stageCam.updateProjectionMatrix();
    }

    function onDown(e) {
      if (phase === "unlocking" || phase === "lid_opening" || phase === "open_idle") return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
    function onMove(e) {
      if (!dragging) return;
      orbitYaw += (e.clientX - lastX) * 0.011;
      orbitPitch = clamp(orbitPitch + (e.clientY - lastY) * 0.008, 0.14, 0.95);
      lastX = e.clientX;
      lastY = e.clientY;
    }
    function onUp() { dragging = false; }

    canvasEl.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let prevNow = performance.now();
    function tick(now) {
      if (disposed) return;
      if (!active) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000));
      prevNow = now;
      resize();

      const elapsed = (now - phaseStart) / 1000;

      if (phase === "dropping") {
        // Gravity fall (0..0.34s) + crisp bounce (0.34..0.62s)
        let y = 0;
        if (elapsed < 0.34) {
          const p = elapsed / 0.34;
          y = 2.6 * (1 - p * p);
        } else if (elapsed < 0.52) {
          if (!thudDone) {
            thudDone = true;
            spawnDustBurst();
            if (typeof openStepCb === "function") openStepCb("thud");
          }
          const p = (elapsed - 0.34) / 0.18;
          y = Math.sin(p * Math.PI) * 0.22;
        } else if (elapsed < 0.64) {
          const p = (elapsed - 0.52) / 0.12;
          y = Math.sin(p * Math.PI) * 0.06;
        } else {
          y = 0;
          phase = "idle";
        }
        caseRoot.position.y = y;
        const s = clamp(1 - y * 0.22, 0.35, 1.0);
        caseShadow.scale.set(s, 1, s);
      } else if (phase === "idle") {
        if (!dragging) orbitYaw += dt * 0.22;
        caseRoot.position.y = 0;
        caseShadow.scale.set(1, 1, 1);
      } else if (phase === "unlocking") {
        // Smooth camera alignment to front-3/4 view
        orbitYaw += (0.22 - orbitYaw) * Math.min(1, dt * 8);
        orbitPitch += (0.38 - orbitPitch) * Math.min(1, dt * 8);

        keyGroup.visible = true;
        if (elapsed < 0.32) {
          const p = clamp(elapsed / 0.32, 0, 1);
          const e = 1 - Math.pow(1 - p, 3);
          keyGroup.position.set(0.45 * (1 - e), 0.36 + (1 - e) * 0.22, 0.92 - e * 0.44);
          keyGroup.rotation.z = 0;
        } else if (elapsed < 0.62) {
          keyGroup.position.set(0, 0.36, 0.48);
          const p = clamp((elapsed - 0.32) / 0.3, 0, 1);
          keyGroup.rotation.z = p * (Math.PI / 2);
          if (!unlockSoundFired && p > 0.15) {
            unlockSoundFired = true;
            if (typeof openStepCb === "function") openStepCb("unlock");
          }
          if (p > 0.55 && caseParts) {
            const pop = (p - 0.55) / 0.45;
            caseParts.shackleGroup.position.y = pop * 0.10;
            caseParts.claspLeft.rotation.x = -pop * 1.1;
            caseParts.claspRight.rotation.x = -pop * 1.1;
          }
        } else {
          phase = "lid_opening";
          phaseStart = now;
        }
      } else if (phase === "lid_opening") {
        orbitYaw += (0.18 - orbitYaw) * Math.min(1, dt * 6);
        orbitPitch += (0.44 - orbitPitch) * Math.min(1, dt * 6);
        keyGroup.visible = false;
        if (caseParts) {
          caseParts.padlockGroup.visible = elapsed < 0.12;
          const p = clamp(elapsed / 0.95, 0, 1);
          // Springy lid swing open to ~108 deg (-1.88 rad)
          const swing = p < 0.8
            ? Math.sin((p / 0.8) * (Math.PI / 2)) * 1.96
            : 1.96 - Math.sin(((p - 0.8) / 0.2) * Math.PI) * 0.08;
          caseParts.lidPivot.rotation.x = -Math.min(1.96, swing);

          innerGlowLight.intensity = p * 3.6;
          innerBeamMesh.visible = p > 0.15;
          innerBeamMat.opacity = clamp((p - 0.15) * 0.42, 0, 0.34);
          innerBeamMesh.scale.y = 0.4 + p * 1.15;

          if (!lidSoundFired) {
            lidSoundFired = true;
            if (typeof openStepCb === "function") openStepCb("lid");
          }
          if (!sparkFired && p > 0.28) {
            sparkFired = true;
            spawnSparkBurst(caseParts.glowHex);
          }
        }
        if (elapsed >= 1.15) {
          phase = "open_idle";
          if (openResolve) {
            const r = openResolve;
            openResolve = null;
            r();
          }
        }
      } else if (phase === "open_idle") {
        innerGlowLight.intensity = 3.4 + Math.sin(now * 0.008) * 0.35;
      }

      // Update voxel particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          stageScene.remove(pt.mesh);
          particles.splice(i, 1);
          continue;
        }
        pt.vy -= pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y = Math.max(0.02, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        const sc = 1 - pt.life / pt.maxLife;
        pt.mesh.scale.setScalar(Math.max(0.05, sc));
      }

      if (caseParts?.pulseCore && caseParts.accentMat) {
        caseParts.accentMat.emissiveIntensity = 0.25 + Math.sin(now * 0.006) * 0.16;
      }

      const camDist = 2.15;
      stageCam.position.set(
        Math.sin(orbitYaw) * Math.cos(orbitPitch) * camDist,
        0.34 + Math.sin(orbitPitch) * camDist,
        Math.cos(orbitYaw) * Math.cos(orbitPitch) * camDist
      );
      stageCam.lookAt(0, 0.32, 0);

      rendererInst.render(stageScene, stageCam);
      rafId = requestAnimationFrame(tick);
    }
    applyCaseRig("case_dust2_classic");
    rafId = requestAnimationFrame(tick);

    return {
      setCase(caseId, opts = {}) {
        if (disposed) return;
        const changed = caseId && caseId !== currentCaseId;
        if (changed) applyCaseRig(caseId);
        resetVisualParts();
        openStepCb = opts.onStep || null;
        if (opts.drop !== false) {
          phase = "dropping";
          phaseStart = performance.now();
          thudDone = false;
        } else {
          phase = "idle";
        }
      },
      playOpenSequence(onStep) {
        if (disposed) return Promise.resolve();
        resetVisualParts();
        openStepCb = onStep || null;
        unlockSoundFired = false;
        lidSoundFired = false;
        sparkFired = false;
        phase = "unlocking";
        phaseStart = performance.now();
        return new Promise((resolve) => {
          openResolve = resolve;
        });
      },
      resetToIdle() {
        resetVisualParts();
        phase = "idle";
      },
      setActive(isVis) {
        active = !!isVis;
        if (active && !disposed && rafId === null) {
          prevNow = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      },
      dispose() {
        disposed = true;
        active = false;
        if (rafId !== null) cancelAnimationFrame(rafId);
        canvasEl.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        try { rendererInst.dispose(); } catch (_) {}
      }
    };
  }

  updateControlsHintBar();

  window.openFps3dStage = openFps3dStage;
  window.openFps3dDuelRoom = openFps3dDuelRoom;
  window.returnToFps3dDeathmatch = returnToDeathmatchRoom;
  window.closeFps3dStage = closeFps3dStage;
  window.showFps3dArchiveModal = showFps3dArchiveModal;
  window.closeFps3dArchiveModal = closeFps3dArchiveModal;
  window.handleFps3dMessage = handleFps3dMessage;
  window.handleFps3dAuthAck = handleFps3dAuthAck;
  window.handleFps3dDisconnect = handleFps3dDisconnect;
  window.syncFps3dEconomy = syncFps3dEconomy;
  window.applyWeaponEquipToFps3d = applyWeaponEquipToFps3d;
  window.createFps3dInspectViewer = createFps3dInspectViewer;
  window.createFps3dCaseStageViewer = createFps3dCaseStageViewer;
  window.__fps3dDebug = {
    get isOpen() { return state.isOpen; },
    get joined() { return state.joined; },
    get activeRoomId() { return state.activeRoomId; },
    get activeMode() { return state.activeMode; },
    get activeMapId() { return state.activeMapId; },
    get renderedMapId() { return state.renderedMapId; },
    get adsLevel() { return state.adsLevel; },
    get activeWeaponId() { return state.activeWeaponId; },
    get skinsMap() { return { ...state.skinsMap }; },
    get selectedTeam() { return state.selectedTeam; },
    get selfUserId() { return state.selfUserId; },
    get snapshot() { return state.snapshot; },
    get inspectActive() { return state.inspectActive; },
    get inspectElapsed() { return state.inspectElapsed; },
    get settings() {
      return {
        sensitivity: state.settings.sensitivity,
        adsSensitivity: state.settings.adsSensitivity,
        adsMode: state.settings.adsMode,
        quality: state.settings.quality,
        keybinds: { ...state.settings.keybinds }
      };
    },
    get damageIndicatorCount() { return state.damageIndicators.length; },
    getMinimapState() {
      return {
        visible: Boolean(ui.minimapWrap && ui.minimapWrap.style.display !== "none"),
        mapId: minimapCache.mapId,
        width: ui.minimapCanvas?.width || 0,
        height: ui.minimapCanvas?.height || 0,
        scale: Number(minimapCache.scale.toFixed(3)),
        pingCount: state.radarGunfirePings.length,
        selfScreenPos: minimapCache.lastSelfPos
      };
    },
    setAdsMode,
    setQualityMode,
    setSensitivity(sens, adsSens) {
      state.settings = sanitizeSettings({
        ...state.settings,
        sensitivity: sens ?? state.settings.sensitivity,
        adsSensitivity: adsSens ?? state.settings.adsSensitivity
      });
      saveStoredSettings(state.settings);
      if (state.settingsOpen) syncSettingsUI();
      return state.settings;
    },
    setKeybind(action, code) {
      return applyKeybindChange(action, code);
    },
    resetSettings() {
      state.settings = sanitizeSettings(null);
      saveStoredSettings(state.settings);
      applyQualitySettings();
      updateControlsHintBar();
      if (state.settingsOpen) syncSettingsUI();
      return state.settings;
    },
    openSettingsOverlay,
    closeSettingsOverlay,
    getPerfStats() {
      if (!renderer) return null;
      return {
        shadowMapEnabled: !!renderer.shadowMap.enabled,
        pixelRatioScale: state.pixelRatioScale,
        builtWeaponCount: weaponRigs.size,
        quality: state.settings.quality,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        remoteMeshes: remotePlayerMeshes.size,
        activeParticles: activeParticles.length,
        particlePool: particlePool.length,
        activeTracers: activeTracers.length,
        tracerPool: tracerPool.length,
        activeCasings: activeCasings.length,
        casingPool: casingPool.length,
        smokeClouds: smokeCloudMeshes.size
      };
    },
    getArmChainStats() {
      if (!handsRig) return null;
      const { rightChain, leftChain, rightHand, leftHand } = handsRig.userData;
      const foreDir = new THREE.Vector3().subVectors(rightChain.elbow.position, rightChain.forearm.position).normalize();
      const handBack = new THREE.Vector3(0, 0, 1).applyQuaternion(rightHand.quaternion).normalize();
      const rightWristBendDeg = Math.acos(clamp(foreDir.dot(handBack), -1, 1)) * 180 / Math.PI;
      return {
        rightWristDist: rightChain.forearm.position.distanceTo(rightChain.elbow.position),
        rightUpperDist: rightChain.elbow.position.distanceTo(rightChain.upperArm.position),
        leftWristDist: leftChain.forearm.position.distanceTo(leftChain.elbow.position),
        leftUpperDist: leftChain.elbow.position.distanceTo(leftChain.upperArm.position),
        rightWristBendDeg: Number(rightWristBendDeg.toFixed(1)),
        rightHandPos: rightHand.position.toArray(),
        leftHandPos: leftHand.position.toArray()
      };
    },
    getFingerStats() {
      const ud = handsRig?.userData;
      if (!ud?.rightFingers || !ud?.leftFingers) return null;
      const dump = (map) => {
        const out = {};
        for (const [k, f] of Object.entries(map)) {
          out[k] = {
            bones: 4,
            cmc: f.cmc ? [Number(f.cmc.rotation.x.toFixed(3)), Number(f.cmc.rotation.y.toFixed(3)), Number(f.cmc.rotation.z.toFixed(3))] : [0, 0, 0],
            mcpX: Number(f.mcp.rotation.x.toFixed(3)),
            mcpY: Number(f.mcp.rotation.y.toFixed(3)),
            pipX: Number(f.pip.rotation.x.toFixed(3)),
            dipX: Number(f.dip.rotation.x.toFixed(3)),
            spreadY: Number((f.root.rotation.y - f.restRot[1]).toFixed(3)),
            rollZ: Number((f.root.rotation.z - f.restRot[2]).toFixed(3))
          };
        }
        return out;
      };
      return {
        right: dump(ud.rightFingers),
        left: dump(ud.leftFingers)
      };
    },
    getAwpBoltStats() {
      const rig = weaponRigs.get("awp");
      if (!rig?.boltPart) return null;
      return {
        restPos: rig.boltRestPos,
        pos: rig.boltPart.position.toArray().map((n) => Number(n.toFixed(4))),
        rotZ: Number(rig.boltPart.rotation.z.toFixed(4)),
        boltCycleAnim: Number(state.boltCycleAnim.toFixed(4))
      };
    },
    setBoltCycleProgress(p) {
      state.boltCycleAnim = clamp(1 - p, 0.001, 0.999);
    },
    setDebugVmCam(pos, target) {
      debugVmCam = (pos && target) ? { pos: [...pos], target: [...target] } : null;
    },
    setInspectClip(clipKey, t) {
      const wDef = SHARED?.WEAPONS[state.activeWeaponId];
      if (wDef?.type === "melee") {
        triggerKnifeState(wDef.id, clipKey, { force: true });
        state.meleeFsm.elapsed = clamp(t, 0, 0.99) * state.meleeFsm.duration;
        state.meleeFsm.blendFrom = null;
        state.meleeFsm.blendDuration = 0;
        state.meleeFsm.blendElapsed = 0;
      } else {
        startInspect({ normal: true });
        state.inspectElapsed = clamp(t, 0, 0.99) * state.inspectDuration;
      }
    },
    setViewAngles(yaw, pitch) { state.yaw = yaw; state.pitch = pitch; },
    setInspectProgress(t) {
      startInspect({ normal: true });
      const wDef = SHARED?.WEAPONS[state.activeWeaponId];
      if (wDef?.type === "melee") {
        state.meleeFsm.elapsed = clamp(t, 0, 0.99) * state.meleeFsm.duration;
      } else {
        state.inspectElapsed = clamp(t, 0, 0.99) * state.inspectDuration;
      }
    },
    setEquipProgress(v) {
      cancelInspect();
      const wDef = SHARED?.WEAPONS[state.activeWeaponId];
      if (wDef?.type === "melee") {
        triggerKnifeState(wDef.id, "draw", { force: true });
        state.meleeFsm.elapsed = (1 - clamp(v, 0.01, 0.99)) * state.meleeFsm.duration;
      } else {
        state.equipAnim = clamp(v, 0.01, 0.99);
      }
    },
    getKnifeAnimState() {
      return {
        state: state.meleeFsm.state,
        weaponId: state.meleeFsm.weaponId,
        clipKey: state.meleeFsm.clipKey,
        elapsed: state.meleeFsm.elapsed,
        duration: state.meleeFsm.duration,
        trailActive: state.meleeFsm.trailActive,
        trailPoints: bladeTrailHistory.length,
        hitstopRemainingMs: Math.max(0, state.meleeHitstopUntil - performance.now()),
        dualPassActive: Boolean(viewmodelScene && viewmodelCamera && viewmodelCamera.near === 0.01)
      };
    },
    triggerFlash(durationMs = 2400) {
      const now = performance.now();
      state.flashStartedAt = now;
      state.flashUntil = now + durationMs;
      state.flashIntensity = 1.0;
    },
    getGrenadeHoldState() {
      return {
        btn: state.grenadeHoldBtn,
        weaponId: state.grenadeHoldWeaponId,
        lit: state.grenadeHoldLit,
        sparked: state.grenadeHoldSparked,
        elapsedMs: state.grenadeHoldBtn ? Math.max(0, performance.now() - state.grenadeHoldStartedAt) : 0
      };
    },
    setGrenadeHoldFrame(btn, elapsedSec) {
      const wDef = SHARED?.WEAPONS[state.activeWeaponId];
      if (!wDef || wDef.type !== "grenade") return false;
      state.grenadeHoldBtn = btn || "left";
      state.grenadeHoldWeaponId = wDef.id;
      state.grenadeHoldStartedAt = performance.now() - elapsedSec * 1000;
      state.debugHoldElapsed = elapsedSec;
      state.grenadeHoldSparked = elapsedSec >= (wDef.id === "molotov" ? 0.20 : 0.12);
      state.grenadeHoldLit = elapsedSec >= (wDef.id === "molotov" ? 0.30 : 0.12);
      return true;
    },
    toggleAds: toggleAdsOrSecondaryAction,
    startInspect,
    triggerReload,
    triggerShot: triggerClientShotFeedback,
    getVisibleViewmodelWeapons() {
      const out = [];
      weaponRigs.forEach((rig, wId) => {
        if (rig?.root?.visible) out.push(wId);
      });
      return out;
    },
    getVisiblePreviewWeapons() {
      const out = [];
      const cache = previewOperatorMesh?.userData?.weaponRigCache;
      if (cache) {
        cache.forEach((rig, wId) => {
          if (rig?.root?.visible) out.push(wId);
        });
      }
      return out;
    },
    openBuyOverlay,
    showValorantKillBanner,
    setEndLineupView,
    cycleEndLineupPose,
    getEndLineupState() {
      return {
        visible: ui.cs2EndHud ? ui.cs2EndHud.style.display !== "none" : false,
        viewMode: state.endViewMode,
        heroCount: state.endLineupEntries.length,
        entries: state.endLineupEntries.map((e) => ({
          userId: e.player.userId,
          username: e.player.username,
          team: e.player.team,
          title: e.player.title,
          comment: e.player.comment,
          poseId: e.player.poseId,
          weaponId: e.player.weaponId,
          skinId: e.player.skinId,
          x: e.x,
          y: e.y,
          z: e.z,
          cardVisible: e.cardEl ? e.cardEl.style.display !== "none" : false,
          cardTransform: e.cardEl ? e.cardEl.style.transform : ""
        }))
      };
    },
    triggerPreviewEndedRound(mockSnap) {
      if (!mockSnap) return;
      state.snapshot = mockSnap;
      hudCache.roundSig = "";
      updateHUD();
    },
    handleBossSoundCue
  };
})();
