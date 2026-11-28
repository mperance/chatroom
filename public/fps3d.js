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
  const TOKEN_KEY = "chat_fps3d_control_token";
  const SKINS_MAP_KEY = "chat_fps3d_skins_map";
  const LOADOUT_KEY = "chat_fps3d_loadout";
  const INPUT_INTERVAL_MS = 50;

  function loadStoredJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
    } catch (_) {
      return { ...fallback };
    }
  }

  const ui = {
    railBtn: document.getElementById("rail-fps3d-btn"),
    headerBtn: document.getElementById("header-toggle-fps3d-btn"),
    toolbarBtn: document.getElementById("btn-toggle-fps3d"),
    channelCard: document.getElementById("channel-card-fps3d"),
    joinBtn: document.getElementById("fps3d-join-btn"),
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
    crosshair: document.getElementById("fps3d-crosshair"),
    hitmarker: document.getElementById("fps3d-hitmarker"),
    scopeOverlay: document.getElementById("fps3d-scope-overlay"),
    scopeZoom: document.getElementById("fps3d-scope-zoom"),
    flashOverlay: document.getElementById("fps3d-flash-overlay"),
    lockPrompt: document.getElementById("fps3d-lock-prompt"),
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
    restartTip: document.getElementById("fps3d-restart-tip"),
    archiveModal: document.getElementById("fps3d-archive-modal"),
    archiveKicker: document.getElementById("fps3d-archive-kicker"),
    archiveTitle: document.getElementById("fps3d-archive-title"),
    archiveRedScore: document.getElementById("fps3d-archive-red-score"),
    archiveBlueScore: document.getElementById("fps3d-archive-blue-score"),
    archiveDuration: document.getElementById("fps3d-archive-duration"),
    archiveHighlights: document.getElementById("fps3d-archive-highlights"),
    archiveScoreboard: document.getElementById("fps3d-archive-scoreboard"),
    archiveCloseBtn: document.getElementById("fps3d-archive-close-btn")
  };

  const state = {
    isOpen: false,
    joined: false,
    wantsJoin: false,
    joining: false,
    selfUserId: "",
    controlToken: sessionStorage.getItem(TOKEN_KEY) || "",
    snapshot: null,
    prevSnapshot: null,
    snapshotAt: 0,
    yaw: 0,
    pitch: 0,
    localPos: { x: 0, y: 1.25, z: 31 },
    localVelY: 0,
    localGrounded: true,
    adsLevel: 0,
    adsBlend: 0,
    recoilVisual: 0,
    recoilPitchKick: 0,
    recoilYawKick: 0,
    recoilRollKick: 0,
    recoilLatKick: 0,
    boltKick: 0,
    boltCycleAnim: 0,
    pumpAnim: 0,
    equipAnim: 0,
    nextClientShotAt: 0,
    walkPhase: 0,
    muzzleFlashUntil: 0,
    activeWeaponId: "ak47",
    lastRenderedWeaponId: "",
    selectedTeam: "red",
    loadout: loadStoredJson(LOADOUT_KEY, { primary: "ak47", secondary: "deagle", melee: "knife" }),
    skinsMap: loadStoredJson(SKINS_MAP_KEY, {}),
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
    inspectActive: false,
    inspectElapsed: 0,
    inspectDuration: 2.8,
    inspectFlipStage: 0,
    flashStartedAt: 0,
    flashUntil: 0,
    flashIntensity: 0,
    lastSpawnedTracerId: 0,
    pointerLocked: false,
    draggingLook: false,
    lastMouseX: 0,
    lastMouseY: 0,
    buyOpen: false,
    buyMode: "deploy", // "deploy" | "loadout"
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
    pendingSlot: 0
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
        const vol = weaponId === "awp" || weaponId === "nova" ? 0.48 : (weaponId === "m4a1" || weaponId === "usp" ? 0.28 : 0.36);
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
      const ctx = this.getCtx();
      if (!ctx) return;
      const bank = window.FPS3D_AUDIO_BANK;
      const def = SHARED?.WEAPONS?.[weaponId];
      const key = def?.type === "melee" ? "knife_flip" : "draw";
      if (bank) bank.play(ctx, key, 0.24, 0.04);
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
    playHit(headshot, melee) {
      const ctx = this.getCtx();
      if (!ctx) return;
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
      try {
        const t = ctx.currentTime;
        const scale = [523.25, 622.25, 698.46, 783.99, 1046.5];
        const idx = Math.min(scale.length - 1, Math.max(0, (streak || 1) - 1));
        const baseFreq = scale[idx];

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
  let weaponAnchor = null;
  let inspectGroup = null; // Holds weapon + rightHand + leftHand together
  let handsRig = null;
  let muzzleLight = null;
  let muzzleMesh = null;
  const weaponRigs = new Map();
  const remoteWeaponCache = new Map();
  const skinMaterialCache = new Map();
  const remotePlayerMeshes = new Map();
  const activeTracers = [];
  const activeCasings = [];
  const activeParticles = [];
  const grenadeMeshes = new Map();
  const smokeCloudMeshes = new Map();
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
  let silhouettesPopulated = false;

  // Shared Caches & Object Pools (Zero-Leak / Low-GC GPU Architecture)
  const sharedBoxGeoCache = new Map();
  const baseWeaponMatCache = { ready: false };
  const remoteFactionMatCache = new Map();
  const particleMatCache = new Map();
  const explosionLightPool = [];
  let explosionLightCursor = 0;
  const particlePool = [];
  const casingPool = [];
  const tracerPool = [];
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
      if (d.includes(" C")) path.setAttribute("fill-rule", "evenodd");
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
    knife: { pos: [0.16, -0.095, -0.30], rot: [0.44, 0.50, 1.32] },
    butterfly: { pos: [0.16, -0.112, -0.305], rot: [0.02, 0.58, 0.62] },
    m9: { pos: [0.168, -0.108, -0.315], rot: [0.06, 0.54, 0.52] },
    hegrenade: { pos: [0.21, -0.17, -0.32], rot: [0.05, -0.1, 0] },
    smokegrenade: { pos: [0.21, -0.17, -0.32], rot: [0.05, -0.1, 0] },
    flashbang: { pos: [0.21, -0.17, -0.32], rot: [0.05, -0.1, 0] }
  };

  const ADS_POSE = {
    ak47: { pos: [0, -0.142, -0.33], rot: [0, 0, 0] },
    m4a1: { pos: [0, -0.142, -0.33], rot: [0, 0, 0] },
    awp: { pos: [0, -0.14, -0.31], rot: [0, 0, 0] },
    mp9: { pos: [0, -0.14, -0.31], rot: [0, 0, 0] },
    nova: { pos: [0, -0.136, -0.33], rot: [0, 0, 0] },
    deagle: { pos: [0, -0.132, -0.34], rot: [0, 0, 0] },
    usp: { pos: [0, -0.132, -0.34], rot: [0, 0, 0] }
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
    knife: { right: [-0.012, -0.008, 0.044], rightRotX: 0.0, rightShoulder: [0.27, -0.205, 0.22], rightPole: [0.55, -0.55, 0.10], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    butterfly: { right: [-0.008, -0.006, 0.012], rightRotX: -0.10, rightRotZ: 0.24, rightShoulder: [0.27, -0.215, 0.21], rightPole: [0.56, -0.56, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    m9: { right: [-0.008, -0.005, 0.010], rightRotX: -0.12, rightRotZ: 0.22, rightShoulder: [0.275, -0.22, 0.22], rightPole: [0.57, -0.57, 0.12], left: [-0.45, -0.20, 0.06], leftPose: "ready" },
    hegrenade: { right: [0, -0.004, 0.012], rightRotX: 0.0, left: [-0.40, -0.16, 0.04], leftPose: "ready" },
    smokegrenade: { right: [0, -0.004, 0.012], rightRotX: 0.0, left: [-0.40, -0.16, 0.04], leftPose: "ready" },
    flashbang: { right: [0, -0.004, 0.012], rightRotX: 0.0, left: [-0.40, -0.16, 0.04], leftPose: "ready" }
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

  function getSkinMaterials(skinId = "default") {
    if (skinMaterialCache.has(skinId)) return skinMaterialCache.get(skinId);

    let set;
    if (skinId === "asiimov") {
      // Crisp 16x16 Stepped Voxel Asiimov Blocks
      const tex = makeCanvasTexture((g, s) => {
        g.fillStyle = "#f8fafc";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#f97316";
        for (let i = 0; i < s; i += 2) {
          g.fillRect(i, Math.floor(i * 0.45) + 2, 2, 4);
        }
        g.fillStyle = "#18181b";
        g.fillRect(0, s - 4, s, 4);
        g.fillRect(2, 2, 4, 2);
      }, 1, 1, 16);
      set = {
        primary: new THREE.MeshLambertMaterial({ map: tex }),
        secondary: new THREE.MeshLambertMaterial({ color: 0x1e293b }),
        accent: new THREE.MeshLambertMaterial({ color: 0xf97316 }),
        blade: new THREE.MeshLambertMaterial({ map: tex }),
        edge: new THREE.MeshBasicMaterial({ color: 0xf97316 })
      };
    } else if (skinId === "fade") {
      // Crisp Quantized Pixel-Stepped Fade Bands
      const tex = makeCanvasTexture((g, s) => {
        const bands = ["#5b21b6", "#7c3aed", "#c026d3", "#ec4899", "#f43f5e", "#f97316", "#f59e0b", "#fde047"];
        const w = s / bands.length;
        bands.forEach((col, i) => {
          g.fillStyle = col;
          g.fillRect(i * w, 0, w, s);
          g.fillStyle = "rgba(255,255,255,0.12)";
          g.fillRect(i * w, (i % 2) * 4, w, 2);
        });
      }, 1, 1, 16);
      set = {
        primary: new THREE.MeshPhongMaterial({ map: tex, shininess: 40 }),
        secondary: new THREE.MeshLambertMaterial({ color: 0x1f242d }),
        accent: new THREE.MeshLambertMaterial({ color: 0xf472b6 }),
        blade: new THREE.MeshPhongMaterial({ map: tex, shininess: 65 }),
        edge: new THREE.MeshBasicMaterial({ color: 0xfde047 })
      };
    } else if (skinId === "dragon") {
      // Stepped Pixel Dragon Lore Armor Scales
      const tex = makeCanvasTexture((g, s) => {
        g.fillStyle = "#7f1d1d";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#f59e0b";
        for (let y = 0; y < s; y += 4) {
          for (let x = (y % 8 === 0 ? 0 : 2); x < s; x += 4) {
            g.fillRect(x, y, 2, 2);
          }
        }
        g.fillStyle = "#1c1917";
        g.fillRect(0, 12, s, 4);
      }, 1, 1, 16);
      set = {
        primary: new THREE.MeshLambertMaterial({ map: tex }),
        secondary: new THREE.MeshLambertMaterial({ color: 0x292524 }),
        accent: new THREE.MeshLambertMaterial({ color: 0xfbbf24 }),
        blade: new THREE.MeshPhongMaterial({ map: tex, shininess: 50 }),
        edge: new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      };
    } else if (skinId === "emerald") {
      // Crystalline Pixel Doppler Emerald Facets
      const tex = makeCanvasTexture((g, s) => {
        const shades = ["#022c22", "#065f46", "#059669", "#10b981", "#34d399", "#6ee7b7"];
        for (let y = 0; y < s; y += 2) {
          for (let x = 0; x < s; x += 2) {
            g.fillStyle = shades[((x >> 1) * 3 + (y >> 1) * 5) % shades.length];
            g.fillRect(x, y, 2, 2);
          }
        }
      }, 1, 1, 16);
      set = {
        primary: new THREE.MeshPhongMaterial({ map: tex, shininess: 55 }),
        secondary: new THREE.MeshLambertMaterial({ color: 0x0f172a }),
        accent: new THREE.MeshLambertMaterial({ color: 0x34d399 }),
        blade: new THREE.MeshPhongMaterial({ map: tex, shininess: 75 }),
        edge: new THREE.MeshBasicMaterial({ color: 0x6ee7b7 })
      };
    } else {
      set = null;
    }

    skinMaterialCache.set(skinId, set);
    return set;
  }

  function applySkinToRig(rig, skinId) {
    if (!rig || !rig.root) return;
    const matSet = getSkinMaterials(skinId);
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
      ground: new THREE.MeshLambertMaterial({ map: sandFloorTex })
    };
  }

  function createRampGeometry(b) {
    const x0 = 0, x1 = b.w;
    const y0 = 0, y1 = b.h;
    const z0 = 0, z1 = b.d;
    let vertices;
    if (b.rampAxis === "z") {
      const yNorth = b.rampDir < 0 ? y1 : y0;
      const ySouth = b.rampDir < 0 ? y0 : y1;
      vertices = new Float32Array([
        x0, yNorth, z0,  x0, ySouth, z1,  x1, ySouth, z1,
        x0, yNorth, z0,  x1, ySouth, z1,  x1, yNorth, z0,
        x0, y0, z0,  x0, y0, z1,  x0, ySouth, z1,
        x0, y0, z0,  x0, ySouth, z1,  x0, yNorth, z0,
        x1, y0, z0,  x1, yNorth, z0,  x1, ySouth, z1,
        x1, y0, z0,  x1, ySouth, z1,  x1, y0, z1,
        x0, y0, b.rampDir < 0 ? z0 : z1,
        x1, y0, b.rampDir < 0 ? z0 : z1,
        x1, y1, b.rampDir < 0 ? z0 : z1,
        x0, y0, b.rampDir < 0 ? z0 : z1,
        x1, y1, b.rampDir < 0 ? z0 : z1,
        x0, y1, b.rampDir < 0 ? z0 : z1
      ]);
    } else {
      const yWest = b.rampDir < 0 ? y1 : y0;
      const yEast = b.rampDir < 0 ? y0 : y1;
      vertices = new Float32Array([
        x0, yWest, z0,  x0, yWest, z1,  x1, yEast, z1,
        x0, yWest, z0,  x1, yEast, z1,  x1, yEast, z0,
        x0, y0, z0,  x0, yWest, z0,  x1, yEast, z0,
        x0, y0, z0,  x1, yEast, z0,  x1, y0, z0,
        x0, y0, z1,  x1, y0, z1,  x1, yEast, z1,
        x0, y0, z1,  x1, yEast, z1,  x0, yWest, z1,
        b.rampDir < 0 ? x0 : x1, y0, z0,
        b.rampDir < 0 ? x0 : x1, y1, z0,
        b.rampDir < 0 ? x0 : x1, y1, z1,
        b.rampDir < 0 ? x0 : x1, y0, z0,
        b.rampDir < 0 ? x0 : x1, y1, z1,
        b.rampDir < 0 ? x0 : x1, y0, z1
      ]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function addSiteDecal(targetScene, label, x, y, z, rotY) {
    const tex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#b91c1c";
      g.fillRect(10, 10, s - 20, s - 20);
      g.strokeStyle = "#fef08a";
      g.lineWidth = 6;
      g.strokeRect(14, 14, s - 28, s - 28);
      g.fillStyle = "#ffffff";
      g.font = "bold 78px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, s / 2, s / 2 + 4);
    });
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
  const _armInvMat = new THREE.Matrix4();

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

  function buildArticulatedVoxelFinger(size, len1, len2, bend1, bend2, mat, tipMat) {
    const root = new THREE.Group();
    const k1 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.15, size * 1.15, size * 1.15), mat);
    root.add(k1);

    const j1 = new THREE.Group();
    j1.rotation.x = bend1;
    const seg1 = new THREE.Mesh(new THREE.BoxGeometry(size, size, len1), mat);
    seg1.position.set(0, 0, -len1 / 2);
    j1.add(seg1);

    const j2 = new THREE.Group();
    j2.position.set(0, 0, -len1);
    j2.rotation.x = bend2;
    const k2 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.05, size * 1.05, size * 1.05), tipMat || mat);
    j2.add(k2);
    const seg2 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.92, size * 0.92, len2), tipMat || mat);
    seg2.position.set(0, 0, -len2 / 2);
    j2.add(seg2);

    j1.add(j2);
    root.add(j1);
    return root;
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
    // RIGHT HAND (Multi-Step Voxel Palm + Stepped Knuckle Armor + Pixel Fingers)
    // ------------------------------------------------------------------
    const rightHand = new THREE.Group();
    addVox(rightHand, 0.026, 0.052, 0.068, 0.018, 0.001, 0.004, gloveMat); // Main palm
    addVox(rightHand, 0.018, 0.044, 0.048, 0.027, 0.002, 0.0, armorMat); // Hard dorsal knuckle armor plate
    addVox(rightHand, 0.016, 0.032, 0.044, 0.023, -0.012, 0.012, cuffMat); // Heel pad step
    addVox(rightHand, 0.066, 0.066, 0.044, 0.016, -0.009, 0.050, cuffMat, -0.14); // Chunky boxy wrist cuff

    const rIdx = buildArticulatedVoxelFinger(0.015, 0.029, 0.023, -0.06, -0.34, gloveMat, skinMat);
    rIdx.position.set(0.016, 0.015, -0.024);
    rIdx.rotation.y = 0.28;
    rightHand.add(rIdx);

    [0, 1, 2].forEach((i) => {
      const lenScale = 1 - i * 0.07;
      const f = buildArticulatedVoxelFinger(0.0145 - i * 0.0005, 0.029 * lenScale, 0.023 * lenScale, 0.05, 0.24, gloveMat, skinMat);
      f.position.set(0.017, 0.002 - i * 0.013, -0.022 + i * 0.004);
      f.rotation.y = Math.PI * 0.42;
      f.rotation.z = -0.15;
      rightHand.add(f);
    });

    const rThumb = buildArticulatedVoxelFinger(0.016, 0.026, 0.022, -0.25, -0.45, gloveMat, skinMat);
    rThumb.position.set(0.013, 0.022, 0.01);
    rThumb.rotation.y = 0.72;
    rThumb.rotation.z = 0.25;
    rightHand.add(rThumb);

    // ------------------------------------------------------------------
    // LEFT HAND (Crisp Voxel Support Palm + Fingers + Tactical Watch Cuff)
    // ------------------------------------------------------------------
    const leftHand = new THREE.Group();
    const leftSupportGroup = new THREE.Group();
    leftHand.add(leftSupportGroup);

    addVox(leftSupportGroup, 0.058, 0.026, 0.066, 0, -0.018, 0.004, gloveMat);
    addVox(leftSupportGroup, 0.048, 0.014, 0.046, 0, -0.031, 0.005, armorMat);
    addVox(leftSupportGroup, 0.068, 0.066, 0.044, -0.015, -0.020, 0.048, cuffMat, -0.12, 0, 0.18);
    addVox(leftSupportGroup, 0.012, 0.028, 0.024, -0.050, -0.018, 0.046, armorMat, -0.12, 0, 0.18);
    addVox(leftSupportGroup, 0.005, 0.016, 0.016, -0.056, -0.018, 0.046, watchFaceMat, -0.12, 0, 0.18);

    for (let i = 0; i < 4; i++) {
      const f = buildArticulatedVoxelFinger(0.014, 0.030, 0.022, 0.35, 0.55, gloveMat, skinMat);
      f.position.set(-0.026, -0.012, -0.024 + i * 0.014);
      f.rotation.y = -Math.PI * 0.45;
      f.rotation.x = 0.9;
      leftSupportGroup.add(f);
    }
    const lThumb = buildArticulatedVoxelFinger(0.0155, 0.026, 0.022, 0.25, 0.45, gloveMat, skinMat);
    lThumb.position.set(0.024, -0.010, 0.012);
    lThumb.rotation.y = -0.75;
    lThumb.rotation.x = 0.65;
    leftSupportGroup.add(lThumb);

    // ------------------------------------------------------------------
    // Continuous Two-Bone Voxel Arm Chains (Chunky Pixel Forearm + Elbow + Sleeve)
    // ------------------------------------------------------------------
    const armLimbsGroup = new THREE.Group();
    const foreGeo = new THREE.BoxGeometry(0.078, 1.0, 0.078);
    foreGeo.translate(0, 0.5, 0);
    const upGeo = new THREE.BoxGeometry(0.094, 1.0, 0.094);
    upGeo.translate(0, 0.5, 0);
    const jointGeo = new THREE.BoxGeometry(0.074, 0.074, 0.074);

    const makeArmChain = () => {
      const forearm = new THREE.Mesh(foreGeo, sleeveMat);
      const elbow = new THREE.Mesh(jointGeo, sleeveMat);
      const upperArm = new THREE.Mesh(upGeo, sleeveMat);
      armLimbsGroup.add(forearm, elbow, upperArm);
      return { forearm, elbow, upperArm };
    };

    const rightChain = makeArmChain();
    const leftChain = makeArmChain();

    root.userData = {
      rightHand,
      leftHand,
      leftSupportGroup,
      armLimbsGroup,
      rightChain,
      leftChain,
      rightWristSocket: new THREE.Vector3(0.015, -0.012, 0.058),
      leftWristSocket: new THREE.Vector3(-0.015, -0.022, 0.056),
      sleeveMat,
      gloveMat,
      armorMat
    };
    return root;
  }

  function solveTwoBoneArm(chain, wristPos, shoulderPos, poleHint) {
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
    chain.forearm.position.copy(wristPos);
    chain.forearm.quaternion.setFromUnitVectors(_armUp, _armVecE);
    chain.forearm.scale.set(1, foreLen, 1);

    chain.elbow.position.copy(elbowPos);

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
    const metalTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#262c34";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#1d2229";
      for (let i = 0; i < 18; i++) g.fillRect((i * 5) % s, (i * 7) % s, 2, 1);
    }, 2, 1, 16);
    const woodTex = makeCanvasTexture((g, s) => {
      g.fillStyle = "#8d5227";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#703f1b";
      for (let y = 1; y < s; y += 4) g.fillRect(0, y, s, 1);
      g.fillStyle = "#a66433";
      for (let y = 3; y < s; y += 6) g.fillRect(0, y, s - 2, 1);
    }, 2, 1, 16);

    baseWeaponMatCache.gunMetal = new THREE.MeshLambertMaterial({ color: 0x333b45, map: metalTex });
    baseWeaponMatCache.mattePolymer = new THREE.MeshLambertMaterial({ color: 0x343a44 });
    baseWeaponMatCache.steelMat = new THREE.MeshLambertMaterial({ color: 0x9aa3af });
    baseWeaponMatCache.chromeMat = new THREE.MeshPhongMaterial({ color: 0xdbe3ec, shininess: 65 });
    baseWeaponMatCache.walnutMat = new THREE.MeshLambertMaterial({ color: 0xb06b39, map: woodTex });
    baseWeaponMatCache.walnutLightMat = new THREE.MeshLambertMaterial({ color: 0xb4703c });
    baseWeaponMatCache.oliveMat = new THREE.MeshLambertMaterial({ color: 0x3c5438 });
    baseWeaponMatCache.lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    baseWeaponMatCache.glowGreen = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    baseWeaponMatCache.glowOrange = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    baseWeaponMatCache.glowCyan = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });
    baseWeaponMatCache.heGreenMat = new THREE.MeshLambertMaterial({ color: 0x3f6212 });
    baseWeaponMatCache.smokeGreyMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    baseWeaponMatCache.flashSilverMat = new THREE.MeshPhongMaterial({ color: 0xcbd5e1, shininess: 50 });
    baseWeaponMatCache.shellRedMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    baseWeaponMatCache.yellowPinMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    baseWeaponMatCache.smokeBandMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    baseWeaponMatCache.flashRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    baseWeaponMatCache.flashCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    baseWeaponMatCache.ready = true;
    return baseWeaponMatCache;
  }

  function buildWeaponModel(id) {
    const root = new THREE.Group();
    const {
      gunMetal, mattePolymer, steelMat, chromeMat, walnutMat, walnutLightMat,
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
    let muzzlePos = [0, 0.1, -0.78];
    let ejectPos = [0.026, 0.095, -0.04];

    if (id === "ak47") {
      // Multi-tiered Voxel AK-47 Receiver & Ribbed Stamped Dust Cover
      addBox(root, 0.052, 0.052, 0.34, 0, 0.070, -0.04, gunMetal, 0, 0, 0, "primary");
      addBox(root, 0.044, 0.022, 0.28, 0, 0.106, -0.03, mattePolymer, 0, 0, 0, "primary");
      addBox(root, 0.038, 0.010, 0.24, 0, 0.120, -0.03, gunMetal, 0, 0, 0, "primary");
      for (let i = 0; i < 5; i++) addBox(root, 0.046, 0.006, 0.018, 0, 0.126, -0.11 + i * 0.042, steelMat, 0, 0, 0, "accent");
      // Ejection port recess & fire selector notch
      addBox(root, 0.008, 0.024, 0.09, 0.024, 0.094, -0.04, steelMat);
      addBox(root, 0.006, 0.014, 0.05, 0.029, 0.072, -0.01, mattePolymer);
      // Stepped Voxel Wooden Stock + Steel Buttplate + Sling Swivel
      addBox(root, 0.042, 0.048, 0.09, 0, 0.068, 0.17, walnutMat, 0, 0, 0, "secondary");
      addBox(root, 0.040, 0.066, 0.09, 0, 0.052, 0.25, walnutMat, 0, 0, 0, "secondary");
      addBox(root, 0.042, 0.082, 0.08, 0, 0.036, 0.32, walnutMat, 0, 0, 0, "secondary");
      addBox(root, 0.044, 0.086, 0.016, 0, 0.035, 0.362, steelMat);
      // Slanted Stepped Wooden Pistol Grip + Connected Trigger Guard & Trigger
      addBox(root, 0.032, 0.094, 0.042, 0, 0.006, 0.062, walnutLightMat, -0.34, 0, 0, "secondary");
      addBox(root, 0.014, 0.006, 0.080, 0, 0.020, 0.006, gunMetal);
      addBox(root, 0.012, 0.028, 0.009, 0, 0.033, -0.032, gunMetal);
      addBox(root, 0.006, 0.022, 0.008, 0, 0.035, 0.005, steelMat, 0.25);
      // Voxel Handguards + Vents + Gas Tube + Square Barrel + Slant Brake
      addBox(root, 0.050, 0.038, 0.20, 0, 0.066, -0.31, walnutMat, 0, 0, 0, "primary");
      addBox(root, 0.042, 0.026, 0.19, 0, 0.098, -0.305, walnutLightMat, 0, 0, 0, "accent");
      for (let i = 0; i < 3; i++) addBox(root, 0.054, 0.044, 0.014, 0, 0.078, -0.23 - i * 0.08, steelMat);
      addBox(root, 0.022, 0.022, 0.24, 0, 0.112, -0.32, gunMetal);
      addBox(root, 0.026, 0.038, 0.028, 0, 0.098, -0.43, gunMetal);
      addBox(root, 0.022, 0.022, 0.36, 0, 0.088, -0.58, gunMetal);
      addBox(root, 0.008, 0.008, 0.30, 0, 0.056, -0.56, steelMat);
      addBox(root, 0.026, 0.028, 0.046, 0, 0.088, -0.77, steelMat, 0, 0, 0, "accent");
      // Stepped Charging Handle
      boltPart = new THREE.Group();
      addBox(boltPart, 0.016, 0.018, 0.092, 0.025, 0.098, -0.045, chromeMat);
      addBox(boltPart, 0.032, 0.014, 0.016, 0.040, 0.098, -0.025, chromeMat);
      root.add(boltPart);
      // Iconic Stepped 6-Brick Voxel Banana Magazine (tighter overlap prevents curved gaps)
      for (let i = 0; i < 6; i++) {
        const drop = i * 0.027;
        const fwd = i * i * 0.0036 + i * 0.0045;
        addBox(magGroup, 0.033, 0.038, 0.058, 0, 0.036 - drop, -0.092 - fwd, i === 5 ? steelMat : walnutMat, i * 0.08, 0, 0, i === 5 ? "accent" : "secondary");
      }
      root.add(magGroup);
      // Seated Tangent Voxel Rear Sight & Gas-Block-Mounted Front Sight
      addBox(root, 0.034, 0.018, 0.032, 0, 0.128, -0.16, gunMetal);
      addBox(root, 0.034, 0.014, 0.028, 0, 0.125, 0.03, gunMetal);
      addBox(root, 0.008, 0.020, 0.024, -0.013, 0.136, 0.03, gunMetal);
      addBox(root, 0.008, 0.020, 0.024, 0.013, 0.136, 0.03, gunMetal);
      addBox(root, 0.028, 0.030, 0.030, 0, 0.104, -0.68, gunMetal);
      addBox(root, 0.006, 0.026, 0.016, -0.012, 0.128, -0.68, gunMetal);
      addBox(root, 0.006, 0.026, 0.016, 0.012, 0.128, -0.68, gunMetal);
      addBox(root, 0.005, 0.024, 0.008, 0, 0.128, -0.68, gunMetal);
      addBox(root, 0.005, 0.010, 0.008, 0, 0.141, -0.68, glowGreen);
      muzzlePos = [0, 0.09, -0.82];
      ejectPos = [0.032, 0.098, -0.05];
    } else if (id === "m4a1") {
      // High-Detail Voxel M4A1-S: Flat-top Upper + Magwell + Quad Rail + 3-Tier Crane Stock + Suppressor
      addBox(root, 0.052, 0.058, 0.34, 0, 0.076, -0.05, gunMetal, 0, 0, 0, "primary");
      addBox(root, 0.044, 0.022, 0.076, 0, 0.044, -0.100, gunMetal, 0, 0, 0, "primary"); // Magwell collar
      addBox(root, 0.034, 0.034, 0.18, 0, 0.076, 0.21, mattePolymer, 0, 0, 0, "secondary");
      addBox(root, 0.044, 0.078, 0.14, 0, 0.054, 0.27, mattePolymer, 0, 0, 0, "secondary");
      addBox(root, 0.048, 0.092, 0.018, 0, 0.050, 0.348, gunMetal);
      addBox(root, 0.032, 0.096, 0.042, 0, 0.006, 0.064, mattePolymer, -0.30, 0, 0, "secondary");
      // Connected Trigger Guard + Post + Trigger
      addBox(root, 0.014, 0.006, 0.078, 0, 0.020, 0.006, gunMetal);
      addBox(root, 0.012, 0.028, 0.010, 0, 0.034, -0.030, gunMetal);
      addBox(root, 0.006, 0.022, 0.008, 0, 0.036, 0.005, steelMat, 0.25);
      // Seated Top Picatinny Rail
      addBox(root, 0.032, 0.014, 0.44, 0, 0.108, -0.15, mattePolymer);
      for (let i = 0; i < 11; i++) addBox(root, 0.034, 0.006, 0.016, 0, 0.116, 0.03 - i * 0.038, steelMat, 0, 0, 0, "accent");
      // Fixed Rear Charging Handle T-Latch seated flush on upper receiver
      addBox(root, 0.036, 0.012, 0.032, 0, 0.105, 0.115, mattePolymer);
      // Quad-Rail Handguard with 6 cooling notches
      addBox(root, 0.052, 0.052, 0.22, 0, 0.082, -0.32, mattePolymer, 0, 0, 0, "primary");
      for (let i = 0; i < 6; i++) addBox(root, 0.058, 0.012, 0.016, 0, 0.082, -0.22 - i * 0.034, steelMat, 0, 0, 0, "accent");
      // Boxy 3-Tier Baffled Silencer
      addBox(root, 0.044, 0.044, 0.32, 0, 0.084, -0.58, gunMetal, 0, 0, 0, "primary");
      addBox(root, 0.048, 0.048, 0.022, 0, 0.084, -0.44, steelMat, 0, 0, 0, "accent");
      addBox(root, 0.048, 0.048, 0.022, 0, 0.084, -0.71, steelMat, 0, 0, 0, "accent");
      addBox(root, 0.032, 0.032, 0.024, 0, 0.084, -0.75, mattePolymer);
      boltPart = new THREE.Group();
      addBox(boltPart, 0.010, 0.018, 0.068, 0.026, 0.084, -0.04, chromeMat);
      root.add(boltPart);
      // 3-Brick Stepped STANAG Mag seated deep inside magwell
      addBox(magGroup, 0.032, 0.070, 0.060, 0, 0.028, -0.100, steelMat, 0, 0, 0, "secondary");
      addBox(magGroup, 0.032, 0.070, 0.060, 0, -0.034, -0.107, steelMat, 0.10, 0, 0, "secondary");
      addBox(magGroup, 0.038, 0.018, 0.064, 0, -0.075, -0.114, mattePolymer, 0.10, 0, 0, "accent");
      root.add(magGroup);
      // Seated Rear & Front Sights
      addBox(root, 0.034, 0.014, 0.028, 0, 0.120, 0.03, gunMetal);
      addBox(root, 0.009, 0.022, 0.024, -0.013, 0.132, 0.03, gunMetal);
      addBox(root, 0.009, 0.022, 0.024, 0.013, 0.132, 0.03, gunMetal);
      addBox(root, 0.032, 0.018, 0.024, 0, 0.114, -0.38, gunMetal);
      addBox(root, 0.005, 0.024, 0.014, -0.013, 0.130, -0.38, gunMetal);
      addBox(root, 0.005, 0.024, 0.014, 0.013, 0.130, -0.38, gunMetal);
      addBox(root, 0.005, 0.024, 0.008, 0, 0.130, -0.38, gunMetal);
      addBox(root, 0.005, 0.010, 0.008, 0, 0.141, -0.38, glowGreen);
      muzzlePos = [0, 0.085, -0.78];
      ejectPos = [0.03, 0.09, -0.04];
    } else if (id === "awp") {
      // Voxel AWP Accuracy International Chassis WITH Connected Hollow Thumbhole Frame & Seated Scope
      addBox(root, 0.054, 0.064, 0.44, 0, 0.072, -0.13, oliveMat, 0, 0, 0, "primary");
      addBox(root, 0.046, 0.032, 0.25, 0, 0.090, 0.21, oliveMat, 0, 0, 0, "primary"); // Top bridge
      addBox(root, 0.046, 0.024, 0.24, 0, 0.012, 0.20, oliveMat, 0, 0, 0, "primary"); // Lower stock rail reaching grip post
      addBox(root, 0.036, 0.078, 0.042, 0, 0.048, 0.10, oliveMat, -0.22, 0, 0, "primary"); // Thumbhole grip post
      addBox(root, 0.046, 0.026, 0.12, 0, 0.114, 0.21, mattePolymer, 0, 0, 0, "accent"); // Cheek riser
      addBox(root, 0.048, 0.098, 0.024, 0, 0.054, 0.34, gunMetal); // Rubber buttpad
      // Trigger Guard & Trigger
      addBox(root, 0.016, 0.006, 0.074, 0, 0.020, 0.040, oliveMat);
      addBox(root, 0.014, 0.024, 0.010, 0, 0.032, 0.006, oliveMat);
      addBox(root, 0.006, 0.020, 0.008, 0, 0.032, 0.038, steelMat, 0.2);
      // Heavy Stepped Sniper Barrel + Boxy Tank Muzzle Brake + Anchored Bipod Mount & Legs
      addBox(root, 0.036, 0.036, 0.18, 0, 0.104, -0.43, gunMetal);
      addBox(root, 0.028, 0.028, 0.36, 0, 0.104, -0.68, gunMetal);
      addBox(root, 0.046, 0.034, 0.068, 0, 0.104, -0.87, steelMat, 0, 0, 0, "accent");
      addBox(root, 0.050, 0.014, 0.044, 0, 0.104, -0.87, gunMetal);
      addBox(root, 0.052, 0.046, 0.044, 0, 0.068, -0.355, gunMetal); // Front bipod mount spigot
      addBox(root, 0.066, 0.018, 0.024, 0, 0.054, -0.365, steelMat);
      addBox(root, 0.014, 0.014, 0.21, -0.028, 0.054, -0.46, gunMetal);
      addBox(root, 0.014, 0.014, 0.21, 0.028, 0.054, -0.46, gunMetal);
      // Voxel Bolt Action Handle & Cube Knob
      boltPart = new THREE.Group();
      boltPart.position.set(0.022, 0.106, -0.01);
      addBox(boltPart, 0.018, 0.018, 0.12, 0, 0, -0.01, chromeMat);
      addBox(boltPart, 0.036, 0.012, 0.012, 0.020, -0.004, 0.03, chromeMat);
      addBox(boltPart, 0.020, 0.020, 0.020, 0.042, -0.008, 0.03, gunMetal);
      root.add(boltPart);
      // Seated Rail + Blocky 10x Optical Scope
      addBox(root, 0.034, 0.012, 0.20, 0, 0.107, -0.105, gunMetal);
      addBox(root, 0.028, 0.030, 0.026, 0, 0.122, -0.04, gunMetal);
      addBox(root, 0.028, 0.030, 0.026, 0, 0.122, -0.17, gunMetal);
      addBox(root, 0.036, 0.036, 0.26, 0, 0.148, -0.10, gunMetal, 0, 0, 0, "secondary");
      addBox(root, 0.050, 0.050, 0.085, 0, 0.148, -0.26, gunMetal, 0, 0, 0, "accent");
      addBox(root, 0.044, 0.044, 0.068, 0, 0.148, 0.05, mattePolymer);
      addBox(root, 0.036, 0.036, 0.008, 0, 0.148, 0.085, lensMat);
      addBox(root, 0.020, 0.020, 0.020, 0, 0.172, -0.10, steelMat);
      addBox(magGroup, 0.035, 0.084, 0.088, 0, 0.012, -0.12, mattePolymer, 0, 0, 0, "secondary");
      addBox(magGroup, 0.040, 0.014, 0.094, 0, -0.034, -0.12, steelMat, 0, 0, 0, "accent");
      root.add(magGroup);
      muzzlePos = [0, 0.105, -0.92];
      ejectPos = [0.032, 0.11, -0.04];
    } else if (id === "mp9") {
      // Voxel MP9 SMG (Seated Foregrip, Trigger Guard, Hinge Stock & Continuous Stick Mag)
      addBox(root, 0.052, 0.066, 0.28, 0, 0.078, -0.05, mattePolymer, 0, 0, 0, "primary");
      addBox(root, 0.046, 0.022, 0.24, 0, 0.118, -0.05, gunMetal, 0, 0, 0, "accent");
      addBox(root, 0.034, 0.092, 0.042, 0, 0.006, 0.045, gunMetal, -0.22, 0, 0, "secondary");
      addBox(root, 0.014, 0.006, 0.058, 0, 0.024, -0.012, mattePolymer);
      addBox(root, 0.012, 0.024, 0.008, 0, 0.036, -0.038, mattePolymer);
      addBox(root, 0.006, 0.020, 0.007, 0, 0.036, -0.005, steelMat, 0.2);
      // Folding dual-bar wire stock with solid receiver hinge block
      addBox(root, 0.018, 0.048, 0.026, 0.022, 0.081, 0.085, mattePolymer);
      addBox(root, 0.010, 0.010, 0.18, 0.026, 0.096, 0.16, steelMat);
      addBox(root, 0.010, 0.010, 0.18, 0.026, 0.066, 0.16, steelMat);
      addBox(root, 0.024, 0.066, 0.020, 0.020, 0.080, 0.25, mattePolymer);
      addBox(root, 0.026, 0.078, 0.032, 0, 0.016, -0.15, gunMetal, 0.15, 0, 0, "secondary");
      addBox(root, 0.032, 0.032, 0.12, 0, 0.088, -0.24, steelMat, 0, 0, 0, "accent");
      boltPart = new THREE.Group();
      addBox(boltPart, 0.016, 0.016, 0.058, -0.028, 0.096, -0.02, chromeMat);
      root.add(boltPart);
      for (let i = 0; i < 4; i++) {
        addBox(magGroup, 0.026, 0.048, 0.040, 0, 0.022 - i * 0.038, 0.041 + i * 0.009, i === 3 ? mattePolymer : steelMat, -0.22, 0, 0, i === 3 ? "accent" : "secondary");
      }
      root.add(magGroup);
      addBox(root, 0.030, 0.012, 0.024, 0, 0.129, 0.04, gunMetal);
      addBox(root, 0.008, 0.020, 0.020, -0.012, 0.136, 0.04, gunMetal);
      addBox(root, 0.008, 0.020, 0.020, 0.012, 0.136, 0.04, gunMetal);
      addBox(root, 0.006, 0.022, 0.010, 0, 0.134, -0.16, gunMetal);
      addBox(root, 0.005, 0.010, 0.008, 0, 0.143, -0.16, glowGreen);
      muzzlePos = [0, 0.088, -0.32];
      ejectPos = [0.028, 0.095, -0.04];
    } else if (id === "nova") {
      // Voxel Nova Pump Shotgun (Seated Sights, Vent Rib Pillars, Front Clamp & Trigger Guard)
      addBox(root, 0.054, 0.068, 0.28, 0, 0.076, -0.04, gunMetal, 0, 0, 0, "primary");
      addBox(root, 0.042, 0.058, 0.09, 0, 0.054, 0.13, walnutMat, 0, 0, 0, "secondary");
      addBox(root, 0.042, 0.068, 0.09, 0, 0.034, 0.21, walnutMat, 0, 0, 0, "secondary");
      addBox(root, 0.042, 0.076, 0.09, 0, 0.016, 0.29, walnutMat, 0, 0, 0, "secondary");
      addBox(root, 0.046, 0.082, 0.016, 0, 0.016, 0.34, mattePolymer);
      addBox(root, 0.014, 0.006, 0.062, 0, 0.024, 0.015, gunMetal);
      addBox(root, 0.012, 0.024, 0.008, 0, 0.036, -0.014, gunMetal);
      addBox(root, 0.006, 0.020, 0.007, 0, 0.036, 0.020, steelMat, 0.2);
      addBox(root, 0.030, 0.030, 0.56, 0, 0.104, -0.45, steelMat, 0, 0, 0, "primary");
      addBox(root, 0.012, 0.008, 0.54, 0, 0.124, -0.45, gunMetal);
      for (let i = 0; i < 6; i++) addBox(root, 0.010, 0.012, 0.020, 0, 0.119, -0.22 - i * 0.09, gunMetal);
      addBox(root, 0.026, 0.026, 0.48, 0, 0.068, -0.41, gunMetal, 0, 0, 0, "accent");
      addBox(root, 0.034, 0.056, 0.028, 0, 0.086, -0.62, gunMetal); // Barrel-to-mag-tube clamp
      pumpPart = new THREE.Group();
      addBox(pumpPart, 0.048, 0.048, 0.18, 0, 0.064, -0.31, mattePolymer, 0, 0, 0, "secondary");
      for (let i = 0; i < 6; i++) addBox(pumpPart, 0.054, 0.054, 0.012, 0, 0.064, -0.23 - i * 0.03, gunMetal);
      root.add(pumpPart);
      addBox(magGroup, 0.020, 0.020, 0.054, 0, 0.038, -0.06, shellRedMat);
      addBox(magGroup, 0.022, 0.022, 0.016, 0, 0.038, -0.028, steelMat, 0, 0, 0, "accent");
      root.add(magGroup);
      // Seated Rear Sight Base + Ears & Front Bead
      addBox(root, 0.034, 0.014, 0.026, 0, 0.114, 0.04, gunMetal);
      addBox(root, 0.008, 0.018, 0.020, -0.012, 0.124, 0.04, gunMetal);
      addBox(root, 0.008, 0.018, 0.020, 0.012, 0.124, 0.04, gunMetal);
      addBox(root, 0.007, 0.014, 0.014, 0, 0.130, -0.71, glowOrange);
      muzzlePos = [0, 0.104, -0.75];
      ejectPos = [0.032, 0.095, -0.05];
    } else if (id === "deagle") {
      // Voxel Desert Eagle Heavy Slide + Serrations + Connected Frame & Trigger Guard
      addBox(root, 0.036, 0.030, 0.24, 0, 0.074, -0.08, gunMetal, 0, 0, 0, "secondary");
      addBox(root, 0.034, 0.096, 0.054, 0, 0.016, 0.022, mattePolymer, -0.22);
      addBox(root, 0.014, 0.006, 0.064, 0, 0.036, -0.028, gunMetal);
      addBox(root, 0.014, 0.028, 0.010, 0, 0.048, -0.056, gunMetal);
      addBox(root, 0.006, 0.022, 0.008, 0, 0.050, -0.022, steelMat, 0.25);
      slidePart = new THREE.Group();
      addBox(slidePart, 0.042, 0.042, 0.265, 0, 0.106, -0.09, chromeMat, 0, 0, 0, "primary");
      addBox(slidePart, 0.034, 0.010, 0.16, 0, 0.132, -0.13, steelMat, 0, 0, 0, "accent");
      for (let i = 0; i < 4; i++) addBox(slidePart, 0.045, 0.028, 0.006, 0, 0.106, -0.002 + i * 0.012, gunMetal);
      addBox(slidePart, 0.008, 0.016, 0.018, -0.013, 0.131, 0.02, gunMetal);
      addBox(slidePart, 0.008, 0.016, 0.018, 0.013, 0.131, 0.02, gunMetal);
      addBox(slidePart, 0.005, 0.016, 0.010, 0, 0.130, -0.21, gunMetal);
      addBox(slidePart, 0.005, 0.009, 0.009, 0, 0.136, -0.21, glowOrange);
      root.add(slidePart);
      addBox(magGroup, 0.026, 0.092, 0.042, 0, 0.008, 0.022, steelMat, -0.22);
      addBox(magGroup, 0.032, 0.014, 0.050, 0, -0.040, 0.034, gunMetal, -0.22, 0, 0, "accent");
      root.add(magGroup);
      muzzlePos = [0, 0.11, -0.24];
      ejectPos = [0.024, 0.115, -0.04];
    } else if (id === "usp") {
      // Voxel USP-S with Continuous Outer Barrel, Booster Collar, Trigger Guard & Silencer
      addBox(root, 0.034, 0.026, 0.21, 0, 0.072, -0.06, mattePolymer, 0, 0, 0, "secondary");
      addBox(root, 0.032, 0.092, 0.048, 0, 0.016, 0.022, mattePolymer, -0.22);
      addBox(root, 0.014, 0.006, 0.060, 0, 0.036, -0.024, mattePolymer);
      addBox(root, 0.014, 0.028, 0.010, 0, 0.048, -0.050, mattePolymer);
      addBox(root, 0.006, 0.020, 0.008, 0, 0.049, -0.018, steelMat, 0.25);
      addBox(root, 0.022, 0.022, 0.11, 0, 0.102, -0.16, steelMat); // Fixed outer barrel bridging slide & silencer
      addBox(root, 0.030, 0.030, 0.032, 0, 0.102, -0.185, gunMetal); // Booster thread collar
      addBox(root, 0.034, 0.034, 0.18, 0, 0.102, -0.28, gunMetal, 0, 0, 0, "primary");
      addBox(root, 0.038, 0.038, 0.016, 0, 0.102, -0.36, steelMat, 0, 0, 0, "accent");
      slidePart = new THREE.Group();
      addBox(slidePart, 0.036, 0.038, 0.21, 0, 0.104, -0.07, gunMetal, 0, 0, 0, "primary");
      for (let i = 0; i < 4; i++) addBox(slidePart, 0.039, 0.024, 0.006, 0, 0.104, -0.004 + i * 0.011, steelMat);
      addBox(slidePart, 0.008, 0.018, 0.016, -0.012, 0.128, 0.02, gunMetal);
      addBox(slidePart, 0.008, 0.018, 0.016, 0.012, 0.128, 0.02, gunMetal);
      addBox(slidePart, 0.005, 0.018, 0.010, 0, 0.128, -0.16, gunMetal);
      addBox(slidePart, 0.005, 0.009, 0.009, 0, 0.135, -0.16, glowGreen);
      root.add(slidePart);
      addBox(magGroup, 0.024, 0.090, 0.040, 0, 0.008, 0.022, steelMat, -0.22);
      addBox(magGroup, 0.030, 0.014, 0.046, 0, -0.038, 0.032, gunMetal, -0.22, 0, 0, "accent");
      root.add(magGroup);
      muzzlePos = [0, 0.1, -0.40];
      ejectPos = [0.022, 0.112, -0.03];
    } else if (id === "butterfly") {
      // CS Balisong angled in Saber Grip (+0.80 pitch, -0.24 slight side tilt so dual handles & broad blade side face camera cleanly)
      const baliPoseGroup = new THREE.Group();
      baliPoseGroup.rotation.set(0.80, 0, -0.24);
      root.add(baliPoseGroup);

      handleA = new THREE.Group();
      handleA.position.set(0, 0.010, -0.002);
      addBox(handleA, 0.016, 0.0055, 0.112, 0, 0.007, 0.048, mattePolymer, 0, 0, 0, "primary");
      addBox(handleA, 0.016, 0.0055, 0.112, 0, -0.007, 0.048, mattePolymer, 0, 0, 0, "primary");
      for (let i = 0; i < 4; i++) addBox(handleA, 0.018, 0.017, 0.011, 0, 0, 0.002 + i * 0.030, steelMat, 0, 0, 0, "accent");
      baliPoseGroup.add(handleA);

      bladePivot = new THREE.Group();
      bladePivot.position.set(0, 0.010, -0.002);
      // Tang Block enclosing both handleA pivot (0,0,0) and handleB pivot (0,-0.019,0.002)
      addBox(bladePivot, 0.011, 0.030, 0.032, 0, -0.008, -0.004, steelMat, 0, 0, 0, "accent");
      // Curved / Spear Balisong Blade (spine on +Y, sharp edge on -Y pointing forward-left)
      addBox(bladePivot, 0.008, 0.025, 0.130, 0, 0.001, -0.075, chromeMat, 0, 0, 0, "blade");
      addBox(bladePivot, 0.007, 0.019, 0.044, 0, 0.002, -0.152, chromeMat, 0, 0, 0, "blade");
      addBox(bladePivot, 0.006, 0.012, 0.028, 0, 0.000, -0.180, chromeMat, 0, 0, 0, "blade");
      addBox(bladePivot, 0.010, 0.007, 0.112, 0, 0.004, -0.082, gunMetal);
      addBox(bladePivot, 0.005, 0.006, 0.160, 0, -0.013, -0.092, glowCyan, 0, 0, 0, "edge");

      handleB = new THREE.Group();
      handleB.position.set(0, -0.019, 0.002);
      addBox(handleB, 0.016, 0.0055, 0.110, 0, 0.007, 0.048, gunMetal, 0, 0, 0, "secondary");
      addBox(handleB, 0.016, 0.0055, 0.110, 0, -0.007, 0.048, gunMetal, 0, 0, 0, "secondary");
      for (let i = 0; i < 3; i++) addBox(handleB, 0.018, 0.015, 0.011, 0, 0, 0.002 + i * 0.032, steelMat, 0, 0, 0, "accent");
      addBox(handleB, 0.019, 0.014, 0.018, 0, -0.005, 0.106, steelMat, 0, 0, 0, "accent");
      bladePivot.add(handleB);
      baliPoseGroup.add(bladePivot);
      muzzlePos = [0, 0.14, -0.16];
    } else if (id === "m9") {
      // CS M9 Bayonet in upright Saber Grip (+0.86 pitch, -0.14 slight side cant so wide blade & sawback are clearly angled in 3/4 view)
      const m9GripGroup = new THREE.Group();
      m9GripGroup.rotation.set(0.86, 0, -0.14);
      root.add(m9GripGroup);

      for (let i = 0; i < 5; i++) {
        addBox(m9GripGroup, i % 2 ? 0.026 : 0.032, i % 2 ? 0.026 : 0.032, 0.022, 0, 0, -0.004 + i * 0.021, i % 2 ? gunMetal : oliveMat, 0, 0, 0, "secondary");
      }
      addBox(m9GripGroup, 0.034, 0.034, 0.012, 0, 0, 0.094, steelMat, 0, 0, 0, "accent"); // Pommel cap
      addBox(m9GripGroup, 0.026, 0.056, 0.016, 0, 0.008, -0.022, steelMat, 0, 0, 0, "accent");
      // Square Bayonet Ring seated cleanly into upper crossguard
      addBox(m9GripGroup, 0.018, 0.006, 0.024, 0, 0.048, -0.022, steelMat);
      addBox(m9GripGroup, 0.018, 0.024, 0.006, 0, 0.038, -0.032, steelMat);
      addBox(m9GripGroup, 0.018, 0.024, 0.006, 0, 0.038, -0.012, steelMat);
      // Stepped Clip-Point Blade + Fuller + 8 Spine Saw Teeth on upper spine, sharp edge on lower front
      addBox(m9GripGroup, 0.008, 0.042, 0.19, 0, 0.004, -0.123, chromeMat, 0, 0, 0, "blade");
      addBox(m9GripGroup, 0.007, 0.028, 0.05, 0, -0.002, -0.233, chromeMat, 0, 0, 0, "blade");
      addBox(m9GripGroup, 0.006, 0.016, 0.035, 0, -0.008, -0.268, chromeMat, 0, 0, 0, "blade");
      addBox(m9GripGroup, 0.011, 0.010, 0.15, 0, 0.008, -0.123, gunMetal);
      for (let i = 0; i < 8; i++) addBox(m9GripGroup, 0.007, 0.012, 0.011, 0, 0.027, -0.048 - i * 0.021, steelMat, 0, 0, 0, "accent");
      addBox(m9GripGroup, 0.005, 0.007, 0.25, 0, -0.019, -0.153, glowCyan, 0, 0, 0, "edge");
      muzzlePos = [0, 0.19, -0.20];
    } else if (id === "knife") {
      // CS Reverse-Grip Karambit: Blade/Handle pitched forward-down (-0.88) around index ring while keeping wrist dead straight!
      spinPivot = new THREE.Group();
      spinPivot.position.set(0, 0.005, 0.006);
      const bladeTiltGroup = new THREE.Group();
      bladeTiltGroup.rotation.x = -0.88;
      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(0, -0.005, -0.006);
      bladeTiltGroup.add(bladeGroup);
      spinPivot.add(bladeTiltGroup);
      root.add(spinPivot);

      // Bold 8-Piece Hollow Octagonal Voxel Finger Ring wrapping cleanly around index finger
      const rcY = 0.005;
      const rcZ = 0.006;
      addBox(bladeGroup, 0.017, 0.008, 0.024, 0, rcY + 0.024, rcZ, steelMat, 0, 0, 0, "accent");
      addBox(bladeGroup, 0.017, 0.008, 0.024, 0, rcY - 0.024, rcZ, steelMat, 0, 0, 0, "accent");
      addBox(bladeGroup, 0.017, 0.024, 0.008, 0, rcY, rcZ + 0.024, steelMat, 0, 0, 0, "accent");
      addBox(bladeGroup, 0.017, 0.024, 0.008, 0, rcY, rcZ - 0.024, steelMat, 0, 0, 0, "accent");
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sy, sz]) => {
        addBox(bladeGroup, 0.017, 0.013, 0.013, 0, rcY + sy * 0.017, rcZ + sz * 0.017, steelMat, 0, 0, 0, "accent");
      });

      // Continuous Overlapping Reverse-Grip Polymer Handle descending through Lower Fist
      addBox(bladeGroup, 0.020, 0.028, 0.030, 0, -0.018, -0.002, mattePolymer, 0.25, 0, 0, "primary");
      addBox(bladeGroup, 0.022, 0.028, 0.032, 0, -0.036, -0.018, gunMetal, 0.35, 0, 0, "primary");
      addBox(bladeGroup, 0.022, 0.026, 0.030, 0, -0.050, -0.035, mattePolymer, 0.45, 0, 0, "primary");
      addBox(bladeGroup, 0.024, 0.036, 0.022, 0, -0.058, -0.052, steelMat, 0.15, 0, 0, "accent");

      // Solid Overlapping Coplanar Crescent Claw Blade (X = 0, graceful hooked C-arc curving -Z & +Y)
      const clawSteps = [
        [-0.072, -0.058, 0.038, 0.036, -0.10],
        [-0.100, -0.052, 0.040, 0.034, 0.18],
        [-0.130, -0.038, 0.040, 0.031, 0.46],
        [-0.156, -0.018, 0.038, 0.027, 0.74],
        [-0.178, 0.006, 0.036, 0.023, 1.02],
        [-0.192, 0.030, 0.032, 0.018, 1.26],
        [-0.198, 0.052, 0.024, 0.012, 1.45]
      ];
      clawSteps.forEach(([z, y, d, h, rx], idx) => {
        const w = Math.max(0.006, 0.010 - idx * 0.0005);
        addBox(bladeGroup, w, h, d, 0, y, z, chromeMat, rx, 0, 0, "blade");
        const offY = Math.cos(rx) * (h * 0.5 + 0.001);
        const offZ = Math.sin(rx) * (h * 0.5 + 0.001);
        addBox(bladeGroup, 0.0055, 0.006, d, 0, y + offY, z + offZ, glowCyan, rx, 0, 0, "edge");
      });
      muzzlePos = [0, 0.02, -0.20];
    } else if (id === "hegrenade") {
      // Voxel M67 Pineapple Fragmentation Grenade (Connected Fuse Collar, Hinge Bridge, Spoon & Pin)
      addBox(root, 0.068, 0.072, 0.068, 0, 0.002, 0, heGreenMat);
      addBox(root, 0.082, 0.052, 0.052, 0, 0.002, 0, heGreenMat);
      addBox(root, 0.052, 0.052, 0.082, 0, 0.002, 0, heGreenMat);
      addBox(root, 0.086, 0.012, 0.086, 0, 0.006, 0, mattePolymer);
      addBox(root, 0.034, 0.028, 0.034, 0, 0.051, 0, steelMat);
      addBox(root, 0.048, 0.010, 0.024, 0.015, 0.061, 0, steelMat);
      addBox(root, 0.014, 0.068, 0.014, 0.036, 0.029, 0, steelMat, 0, 0, -0.16);
      addBox(root, 0.024, 0.024, 0.006, -0.018, 0.056, 0, yellowPinMat);
      muzzlePos = [0, 0, -0.1];
    } else if (id === "smokegrenade") {
      addBox(root, 0.064, 0.112, 0.064, 0, 0, 0, smokeGreyMat);
      addBox(root, 0.068, 0.024, 0.068, 0, 0.018, 0, smokeBandMat);
      addBox(root, 0.034, 0.026, 0.034, 0, 0.065, 0, steelMat);
      addBox(root, 0.048, 0.010, 0.024, 0.015, 0.073, 0, steelMat);
      addBox(root, 0.014, 0.068, 0.014, 0.036, 0.040, 0, steelMat, 0, 0, -0.12);
      addBox(root, 0.022, 0.022, 0.006, -0.018, 0.066, 0, chromeMat);
      muzzlePos = [0, 0, -0.1];
    } else {
      addBox(root, 0.058, 0.108, 0.058, 0, 0, 0, flashSilverMat);
      addBox(root, 0.064, 0.016, 0.064, 0, 0.044, 0, gunMetal);
      addBox(root, 0.064, 0.016, 0.064, 0, -0.044, 0, gunMetal);
      addBox(root, 0.062, 0.014, 0.062, 0, 0.012, 0, flashRedMat);
      addBox(root, 0.034, 0.026, 0.034, 0, 0.062, 0, steelMat);
      addBox(root, 0.046, 0.010, 0.022, 0.014, 0.071, 0, steelMat);
      addBox(root, 0.014, 0.068, 0.014, 0.034, 0.038, 0, steelMat, 0, 0, -0.12);
      addBox(root, 0.022, 0.022, 0.006, -0.018, 0.064, 0, flashCyanMat);
      muzzlePos = [0, 0, -0.1];
    }

    return { root, magGroup, boltPart, slidePart, pumpPart, handleA, handleB, bladePivot, spinPivot, muzzlePos, ejectPos };
  }

  function initThreeWorld() {
    if (renderer || !THREE || !SHARED) return true;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputEncoding = THREE.sRGBEncoding || renderer.outputEncoding;
      renderer.shadowMap.enabled = false;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xdcc9a3);
      scene.fog = new THREE.FogExp2(0xe3d2af, 0.0076);

      camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.04, 200);
      camera.rotation.order = "YXZ";
      scene.add(camera);

      // Desert Hemisphere Bounce + Sun Directional Light + Interior Fill Lights (no costly shadow map pass)
      const hemi = new THREE.HemisphereLight(0xfff5e0, 0x6e553b, 0.62);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff0cc, 0.84);
      sun.position.set(34, 52, 26);
      scene.add(sun);

      // Gentle rim light on camera for crisp weapon bevels without overexposing arms
      const viewRimLight = new THREE.DirectionalLight(0xffffff, 0.14);
      viewRimLight.position.set(-2, 3, 2);
      camera.add(viewRimLight);

      const bTunnelLamp = new THREE.PointLight(0xffd699, 0.85, 24);
      bTunnelLamp.position.set(-24, 3.7, 2);
      scene.add(bTunnelLamp);

      const aDoorsLamp = new THREE.PointLight(0xffdfb0, 0.5, 18);
      aDoorsLamp.position.set(24, 3.4, 13);
      scene.add(aDoorsLamp);

      // Pre-allocate pooled explosion flash lights so detonations never trigger shader recompilation
      for (let i = 0; i < 2; i++) {
        const expLight = new THREE.PointLight(0xffedd5, 0, 20);
        scene.add(expLight);
        explosionLightPool.push(expLight);
      }

      const mats = createDust2Materials();
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mats.ground);
      floor.rotation.x = -Math.PI / 2;
      scene.add(floor);

      // Batch all static solid map blocks by material into merged BufferGeometries
      const groupedBoxes = new Map();
      for (const b of SHARED.BLOCKS) {
        if (b.kind === "ramp") {
          const rampMesh = new THREE.Mesh(createRampGeometry(b), mats[b.mat] || mats.sandstone);
          rampMesh.position.set(b.x, b.y, b.z);
          scene.add(rampMesh);
        } else {
          const key = b.mat || "sandstone";
          if (!groupedBoxes.has(key)) groupedBoxes.set(key, []);
          groupedBoxes.get(key).push(b);
        }
      }
      groupedBoxes.forEach((boxes, matKey) => {
        const raw = SHARED.buildMergedBoxGeometryData(boxes);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(raw.positions, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(raw.normals, 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(raw.uvs, 2));
        geo.setIndex(new THREE.BufferAttribute(raw.indices, 1));
        scene.add(new THREE.Mesh(geo, mats[matKey] || mats.sandstone));
      });

      addSiteDecal(scene, "A", 35.4, 3.2, -25, -Math.PI / 2);
      addSiteDecal(scene, "B", -35.4, 3.0, -21, Math.PI / 2);

      weaponAnchor = new THREE.Group();
      camera.add(weaponAnchor);

      inspectGroup = new THREE.Group();
      weaponAnchor.add(inspectGroup);

      handsRig = buildFirstPersonHands();
      inspectGroup.add(handsRig.userData.rightHand);
      inspectGroup.add(handsRig.userData.leftHand);
      weaponAnchor.add(handsRig.userData.armLimbsGroup);

      Object.keys(SHARED.WEAPONS).forEach((wId) => {
        const rig = buildWeaponModel(wId);
        rig.root.visible = wId === "ak47";
        applySkinToRig(rig, state.skinsMap[wId] || "default");
        inspectGroup.add(rig.root);
        weaponRigs.set(wId, rig);
      });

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
      inspectGroup.add(muzzleLight);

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
      previewRenderer = new THREE.WebGLRenderer({ canvas: ui.previewCanvas, antialias: true, alpha: true });
      previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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
      syncRemoteWeaponVisual(previewOperatorMesh, wId, sId);
    }

    if (previewRimLight) {
      previewRimLight.color.setHex(team === "red" ? 0xef4444 : 0x3b82f6);
    }
    previewRenderer.render(previewScene, previewCamera);
  }

  function resizeRenderer() {
    if (!renderer || !camera || !playfield) return;
    const w = Math.max(320, playfield.clientWidth || 1280);
    const h = Math.max(180, playfield.clientHeight || 720);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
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
    addBox(upperBody, 0.16, 0.10, 0.16, 0, 0.55, 0, skinMat);
    const head = new THREE.Mesh(getSharedBoxGeo(0.36, 0.36, 0.36), headMats);
    head.position.set(0, 0.74, 0);
    upperBody.add(head);

    if (isRed) {
      // T-Side: Stepped Crimson Bandana Crown + Trailing Tie Voxels
      addBox(upperBody, 0.38, 0.09, 0.38, 0, 0.88, 0, vestMat);
      addBox(upperBody, 0.08, 0.15, 0.05, 0.11, 0.78, 0.21, vestMat, 0.35);
      addBox(upperBody, 0.08, 0.12, 0.05, -0.02, 0.79, 0.21, vestMat, 0.22);
    } else {
      // CT-Side: Multi-Tier Voxel FAST Kevlar Helmet + Side Rails + NVG Shroud + Mic Boom
      addBox(upperBody, 0.42, 0.13, 0.42, 0, 0.89, 0.01, armorMat);
      addBox(upperBody, 0.34, 0.07, 0.34, 0, 0.96, 0.01, armorMat);
      addBox(upperBody, 0.06, 0.14, 0.24, -0.22, 0.80, 0.04, armorMat);
      addBox(upperBody, 0.06, 0.14, 0.24, 0.22, 0.80, 0.04, armorMat);
      addBox(upperBody, 0.10, 0.07, 0.05, 0, 0.89, -0.22, steelMatSafe(vestMat, armorMat));
      addBox(upperBody, 0.02, 0.02, 0.18, -0.21, 0.72, -0.08, armorMat, 0.22);
    }

    // Crisp Voxel Articulated Arms reaching forward to Held Weapon Rig
    const sleeveMat = isRed ? skinMat : vestMat;
    addBox(upperBody, 0.13, 0.28, 0.13, 0.29, 0.39, -0.10, sleeveMat, 0.65);
    addBox(upperBody, 0.11, 0.26, 0.11, 0.24, 0.28, -0.28, skinMat, 1.25);
    addBox(upperBody, 0.13, 0.28, 0.13, -0.28, 0.39, -0.12, sleeveMat, 0.65);
    addBox(upperBody, 0.11, 0.27, 0.11, -0.12, 0.28, -0.32, skinMat, 1.35, -0.35);

    const gunAnchor = new THREE.Group();
    gunAnchor.position.set(0.14, 0.26, -0.36);
    upperBody.add(gunAnchor);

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
      gunAnchor,
      nameTag,
      shadowMesh,
      weaponRigCache: new Map(),
      heldWeaponId: "",
      heldSkinId: "",
      heldRig: null,
      lastX: player.x,
      lastZ: player.z,
      stridePhase: 0
    };
    syncRemoteWeaponVisual(group, player.weaponId || "ak47", player.skinId || "default");
    if (!opts.skipAdd && scene) scene.add(group);
    return group;
  }

  function steelMatSafe(a, b) { return b || a; }

  function syncRemoteWeaponVisual(mesh, weaponId, skinId) {
    const ud = mesh?.userData;
    if (!ud || !ud.gunAnchor) return;
    const wId = SHARED?.WEAPONS?.[weaponId] ? weaponId : "ak47";
    const sId = skinId || "default";
    if (ud.heldWeaponId === wId && ud.heldSkinId === sId) return;

    if (ud.heldWeaponId !== wId) {
      if (ud.heldRig) ud.heldRig.root.visible = false;
      let rig = ud.weaponRigCache?.get(wId);
      if (!rig) {
        rig = buildWeaponModel(wId);
        rig.root.scale.setScalar(1.05);
        ud.gunAnchor.add(rig.root);
        if (ud.weaponRigCache) ud.weaponRigCache.set(wId, rig);
      }
      rig.root.visible = true;
      ud.heldRig = rig;
      ud.heldWeaponId = wId;
    }
    if (ud.heldRig) {
      applySkinToRig(ud.heldRig, sId);
    }
    ud.heldSkinId = sId;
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
    const now = performance.now();
    const colors = opts.colors || [0xd4b78c, 0xa68961, 0xfbbf24];
    const sizeMin = opts.sizeMin || 0.04;
    const sizeMax = opts.sizeMax || 0.09;
    const speed = opts.speed || 2.8;
    const gravity = opts.gravity !== undefined ? opts.gravity : 11.0;
    const ttl = opts.ttl || 460;
    const baseDir = opts.dir || null;

    for (let i = 0; i < count; i++) {
      if (activeParticles.length >= 160) {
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

  function spawnShellCasing(wDef, rig) {
    if (!scene || !THREE || !wDef || !rig || wDef.type === "melee" || wDef.type === "grenade") return;
    if (!camera || !inspectGroup) return;
    if (activeCasings.length >= 24) {
      recycleCasing(activeCasings.shift());
    }
    const isShell = wDef.type === "shotgun";
    const ep = rig.ejectPos || [0.028, 0.095, -0.04];
    _casingStart.set(ep[0], ep[1], ep[2]);
    inspectGroup.updateMatrixWorld(true);
    inspectGroup.localToWorld(_casingStart);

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
    _tracerStart.set(tr.sx, tr.sy, tr.sz);
    _tracerEnd.set(tr.ex, tr.ey, tr.ez);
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
    if (explosionLightPool.length === 0) return null;
    const light = explosionLightPool[explosionLightCursor % explosionLightPool.length];
    explosionLightCursor = (explosionLightCursor + 1) % explosionLightPool.length;
    light.color.setHex(colorHex);
    light.position.set(x, y, z);
    light.distance = distance;
    light.intensity = peakIntensity;
    return light;
  }

  function spawnExplosionFx(x, y, z, kind) {
    if (!scene || !THREE) return;
    const now = performance.now();
    if (kind === "he" || kind === "hegrenade") {
      const shockBox = new THREE.Mesh(
        unitShockGeo,
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.86 })
      );
      shockBox.scale.setScalar(0.85);
      shockBox.position.set(x, y + 0.4, z);
      shockBox.rotation.set(0.3, 0.6, 0.2);
      scene.add(shockBox);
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
      const shockBox = new THREE.Mesh(
        unitShockGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })
      );
      shockBox.scale.setScalar(0.75);
      shockBox.position.set(x, y + 0.35, z);
      shockBox.rotation.set(0.4, 0.8, 0.4);
      scene.add(shockBox);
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
    }
  }

  function createSmokeCloudMesh(s) {
    const group = new THREE.Group();
    group.position.set(s.x, s.y + 0.3, s.z);
    const mat = new THREE.MeshLambertMaterial({ color: 0xd1d5db, transparent: true, opacity: 0.86 });
    const voxelOffsets = [
      [0, 1.3, 0, 2.7], [-1.7, 0.9, 1.0, 2.1], [1.7, 1.0, -0.9, 2.2],
      [-0.9, 1.4, -1.7, 2.0], [1.2, 1.3, 1.6, 2.1], [0.2, 2.6, 0.3, 1.9],
      [-1.3, 2.1, -0.4, 1.6], [1.4, 2.0, 0.5, 1.7], [-2.3, 0.8, -0.7, 1.6],
      [2.3, 0.8, 0.7, 1.6], [0, 0.7, 2.3, 1.6], [0, 0.7, -2.3, 1.6],
      [-1.1, 2.8, 1.1, 1.3], [1.1, 2.7, -1.1, 1.3], [0, 3.2, 0, 1.5], [-0.4, 0.6, -0.4, 2.0]
    ];
    for (let idx = 0; idx < voxelOffsets.length; idx++) {
      const [ox, oy, oz, size] = voxelOffsets[idx];
      const cube = new THREE.Mesh(unitSmokeGeo, mat);
      cube.scale.setScalar(size);
      cube.position.set(ox, oy, oz);
      cube.rotation.y = idx * 0.35;
      group.add(cube);
    }
    group.userData = { mat, createdAt: performance.now() };
    scene.add(group);
    return group;
  }

  // ========================================================================
  // Local Physics Prediction (Shared Geometry Collision Engine)
  // ========================================================================
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function stepLocalPrediction(dt) {
    const me = getSelfPlayer();
    if (!me || !me.alive || !SHARED) return;

    const crouch = !!state.input.crouch;
    const h = crouch ? SHARED.PLAYER_CROUCH_HEIGHT : SHARED.PLAYER_HEIGHT;
    const r = SHARED.PLAYER_RADIUS;
    const wDef = SHARED.WEAPONS[state.activeWeaponId];

    const moveF = (state.input.forward ? 1 : 0) - (state.input.back ? 1 : 0);
    const moveR = (state.input.right ? 1 : 0) - (state.input.left ? 1 : 0);
    let speed = crouch ? 3.6 : 6.4;
    if (wDef?.speedMult) speed *= wDef.speedMult;
    if (state.adsLevel > 0) speed *= 0.72;

    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    let wx = -sinY * moveF + cosY * moveR;
    let wz = -cosY * moveF - sinY * moveR;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-5) { wx /= wl; wz /= wl; }

    if (state.input.jump && state.localGrounded) {
      state.localVelY = 7.4;
      state.localGrounded = false;
    }

    state.localVelY -= 21.0 * dt;
    const rawNx = state.localPos.x + wx * speed * dt;
    const rawNz = state.localPos.z + wz * speed * dt;
    const ny = state.localPos.y + state.localVelY * dt;

    const resolved = SHARED.resolveHorizontalCollisions(rawNx, state.localPos.y, rawNz, r, h);
    const nx = resolved.x;
    const nz = resolved.z;
    const groundY = SHARED.getSupportingGroundY(nx, state.localPos.y, nz, r);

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

    const err = Math.hypot(me.x - state.localPos.x, me.y - state.localPos.y, me.z - state.localPos.z);
    if (err > 2.0) {
      state.localPos.x = me.x;
      state.localPos.y = me.y;
      state.localPos.z = me.z;
    } else if (err > 0.04) {
      state.localPos.x += (me.x - state.localPos.x) * Math.min(1, dt * 10);
      state.localPos.y += (me.y - state.localPos.y) * Math.min(1, dt * 10);
      state.localPos.z += (me.z - state.localPos.z) * Math.min(1, dt * 10);
    }

    if (wl > 0.1 && state.localGrounded) {
      state.walkPhase += dt * (crouch ? 6 : 10);
    }
  }

  // ========================================================================
  // Animations: Calibrated Hands, Reload, Equip, Recoil, Shotgun Pump & CS Inspect
  // ========================================================================
  function cancelInspect() {
    state.inspectActive = false;
    state.inspectElapsed = 0;
    state.inspectFlipStage = 0;
  }

  function startInspect() {
    const me = getSelfPlayer();
    if (!state.joined || !me || !me.alive || state.buyOpen) return;
    if (state.adsLevel > 0 || isCurrentlyReloading(me)) return;
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    state.inspectActive = true;
    state.inspectElapsed = 0;
    state.inspectFlipStage = 0;
    state.inspectDuration = wDef?.id === "butterfly" ? 2.6 : (wDef?.type === "melee" ? 2.4 : 2.8);
    if (wDef?.type === "melee") fpsAudio.playKnifeFlip(false);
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

  function animateViewmodel(rig, wDef, me, nowMs, dt) {
    if (!rig || !weaponAnchor || !inspectGroup) return;

    // Reset sub-parts & inspectGroup
    if (rig.magGroup) {
      rig.magGroup.visible = wDef?.id !== "nova";
      rig.magGroup.position.set(0, 0, 0);
      rig.magGroup.rotation.set(0, 0, 0);
    }
    if (rig.boltPart) { rig.boltPart.position.set(0, 0, 0); rig.boltPart.rotation.set(0, 0, 0); }
    if (rig.slidePart) rig.slidePart.position.set(0, 0, 0);
    if (rig.pumpPart) rig.pumpPart.position.set(0, 0, 0);
    if (rig.handleA) rig.handleA.rotation.set(0, 0, 0);
    if (rig.handleB) rig.handleB.rotation.set(0, 0, 0);
    if (rig.bladePivot) rig.bladePivot.rotation.set(0, 0, 0);
    if (rig.spinPivot) rig.spinPivot.rotation.set(0, 0, 0);
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    inspectGroup.position.set(0, 0, 0);
    inspectGroup.rotation.set(0, 0, 0);

    // Calibrated Hand Anchors & Weapon-Specific Grip Poses
    const anchorCfg = HAND_ANCHORS[state.activeWeaponId] || HAND_ANCHORS.ak47;
    const isMelee = wDef?.type === "melee";
    const isGrenade = wDef?.type === "grenade";
    const rightHand = handsRig?.userData.rightHand;
    const leftHand = handsRig?.userData.leftHand;
    const leftSupportGroup = handsRig?.userData.leftSupportGroup;

    if (rightHand && leftHand && leftSupportGroup) {
      rightHand.position.set(anchorCfg.right[0], anchorCfg.right[1], anchorCfg.right[2]);
      rightHand.rotation.set(anchorCfg.rightRotX || 0, anchorCfg.rightRotY || 0, anchorCfg.rightRotZ || 0);
      const showLeft = !isMelee && !(isGrenade && state.inspectActive);
      leftHand.visible = showLeft;
      leftHand.position.set(anchorCfg.left[0], anchorCfg.left[1], anchorCfg.left[2]);
      leftHand.rotation.set(0, 0, 0);
      if (anchorCfg.leftPose === "foregrip") {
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

    let px = hip.pos[0] + (ads.pos[0] - hip.pos[0]) * state.adsBlend + bobX;
    let py = hip.pos[1] + (ads.pos[1] - hip.pos[1]) * state.adsBlend - bobY;
    let pz = hip.pos[2] + (ads.pos[2] - hip.pos[2]) * state.adsBlend;
    let rx = hip.rot[0] + (ads.rot[0] - hip.rot[0]) * state.adsBlend;
    let ry = hip.rot[1] + (ads.rot[1] - hip.rot[1]) * state.adsBlend;
    let rz = hip.rot[2] || 0;

    // 0. CS:GO Authentic Equip / Draw Raise Curves (distinct per melee knife!)
    if (state.equipAnim > 0) {
      const equipSpeed = wDef?.id === "knife" ? 2.0 : (wDef?.id === "butterfly" ? 1.85 : (wDef?.id === "m9" ? 1.75 : 3.1));
      state.equipAnim = Math.max(0, state.equipAnim - dt * equipSpeed);
      const eq = smoothStep(state.equipAnim);
      const d = 1 - eq; // 0 -> 1 draw progress
      py -= eq * 0.14;
      if (wDef?.id === "knife" && rig.spinPivot) {
        // CS Karambit Draw: pull up from bottom-right & whip ring around index finger once into reverse grip
        px += eq * 0.08;
        rig.spinPivot.rotation.x = -(1 - d) * Math.PI * 2.1;
        rx -= eq * 0.18;
        rz += Math.sin(d * Math.PI) * 0.24;
      } else if (wDef?.id === "butterfly" && rig.bladePivot) {
        // CS Balisong Draw: keep handleA held, snap bladePivot & free handleB out and around fingers into lock
        if (d < 0.48) {
          const p1 = smoothStep(d / 0.48);
          rig.bladePivot.rotation.x = Math.PI * (1.08 - p1 * 0.72);
          rig.bladePivot.rotation.z = Math.sin(p1 * Math.PI) * 0.42;
          if (rig.handleB) rig.handleB.rotation.x = -Math.PI * 0.92 * (1 - p1 * 0.15);
        } else {
          const p2 = smoothStep((d - 0.48) / 0.52);
          rig.bladePivot.rotation.x = Math.PI * 0.36 * (1 - p2);
          rig.bladePivot.rotation.z = 0;
          if (rig.handleB) rig.handleB.rotation.x = -Math.PI * 0.78 * (1 - p2);
        }
        px += eq * 0.06;
        rx += Math.sin(d * Math.PI) * 0.14;
      } else if (wDef?.id === "m9") {
        // CS M9 Bayonet Draw: sweep up from lower-right with bold wrist twist into upright saber ready pose
        px += eq * 0.06;
        py -= Math.sin(d * Math.PI) * 0.04;
        ry -= eq * 0.92;
        rz -= eq * 0.56;
        rx -= eq * 0.42;
      } else if (wDef?.type === "pistol") {
        rx -= eq * 0.65;
        rz += eq * 0.28;
      } else {
        rx -= eq * 0.36;
        rz += eq * 0.18;
        if (rig.boltPart && state.equipAnim < 0.6 && state.equipAnim > 0.08) {
          const pull = Math.sin(((state.equipAnim - 0.08) / 0.52) * Math.PI);
          rig.boltPart.position.z = pull * 0.065;
        }
      }
    }

    // 1. CS Recoil Kickback, Chatter, Bolt Blowback, AWP Bolt Cycle & Shotgun Pump
    const adsDamp = state.adsBlend > 0.5 ? 0.52 : 1.0;
    pz += state.recoilVisual * 0.062 * adsDamp;
    py += state.recoilVisual * 0.014 * adsDamp;
    px += state.recoilLatKick * 0.25 * adsDamp;
    rx += state.recoilVisual * 0.15 * adsDamp;
    rz += state.recoilLatKick * 1.4 * adsDamp;

    if (rig.slidePart && state.boltKick > 0.01) rig.slidePart.position.z = state.boltKick * 0.055;
    if (rig.boltPart && state.boltKick > 0.01) rig.boltPart.position.z = state.boltKick * 0.068;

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
      // 4-phase CS AWP bolt cycle: lift handle -> pull back -> push forward -> lock down
      let liftRot = 0;
      let pullZ = 0;
      if (bt < 0.25) {
        liftRot = smoothStep(bt / 0.25) * 0.65;
      } else if (bt < 0.62) {
        liftRot = 0.65;
        pullZ = smoothStep((bt - 0.25) / 0.37) * 0.085;
      } else if (bt < 0.85) {
        liftRot = 0.65;
        pullZ = (1 - smoothStep((bt - 0.62) / 0.23)) * 0.085;
      } else {
        liftRot = (1 - smoothStep((bt - 0.85) / 0.15)) * 0.65;
      }
      rig.boltPart.position.z = pullZ;
      rig.boltPart.rotation.z = liftRot;
      const handCycle = smoothStep(Math.sin(bt * Math.PI));
      rightHand.position.x = anchorCfg.right[0] + handCycle * 0.05;
      rightHand.position.y = anchorCfg.right[1] + handCycle * 0.068;
      rightHand.position.z = anchorCfg.right[2] - 0.075 * handCycle + pullZ;
      rightHand.rotation.z = -liftRot * 0.5;
      rx += handCycle * 0.07;
      rz -= handCycle * 0.15;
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
            if (rig.boltPart) rig.boltPart.position.z = pull * 0.075;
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

    // 3. Melee Slash & Grenade Throw Wind-up
    if ((isMelee || isGrenade) && state.meleeSwingAt > 0) {
      const elapsed = nowMs - state.meleeSwingAt;
      if (elapsed < state.meleeSwingDuration) {
        const t = elapsed / state.meleeSwingDuration;
        const swing = Math.sin(t * Math.PI);
        if (isGrenade) {
          pz += swing * 0.18;
          py -= swing * 0.08;
          rx += swing * 0.82;
        } else if (state.meleeSwingHeavy) {
          if (wDef?.id === "m9" || wDef?.id === "butterfly") {
            // CS Saber-Grip Right-Click Heavy Thrust / Stab
            px -= swing * 0.16;
            py -= swing * 0.03;
            pz -= swing * 0.24;
            rx -= swing * 0.72;
            ry += swing * 0.24;
            rz += swing * 0.28;
          } else {
            px -= swing * 0.2;
            py += Math.sin(t * Math.PI * 2) * 0.05;
            pz -= swing * 0.22;
            rx -= swing * 1.1;
            ry += swing * 0.65;
            rz += swing * 0.75;
          }
        } else {
          if (wDef?.id === "m9" || wDef?.id === "butterfly") {
            // CS Saber-Grip Left-Click Fast Diagonal Slash
            px -= swing * 0.22;
            py -= swing * 0.05;
            pz -= swing * 0.15;
            rx -= swing * 0.46;
            ry += swing * 0.72;
            rz += swing * 0.58;
          } else {
            px -= swing * 0.25;
            pz -= swing * 0.16;
            rx -= swing * 0.42;
            ry += swing * 1.18;
            rz += swing * 0.9;
          }
        }
      } else {
        state.meleeSwingAt = 0;
      }
    }

    // 4. CS:GO Authentic F-Inspect Animations
    if (state.inspectActive) {
      state.inspectElapsed += dt;
      if (state.inspectElapsed >= state.inspectDuration) {
        cancelInspect();
      } else {
        const it = state.inspectElapsed / state.inspectDuration;
        if (wDef?.id === "knife" && rig.spinPivot) {
          // CS Karambit Inspect: keep wrist neutral & straight while crescent blade spins around index finger ring!
          const lift = smoothStep(Math.sin(it * Math.PI));
          px -= lift * 0.10;
          py += lift * 0.05;
          inspectGroup.rotation.set(0.05 * lift, 0.18 * lift, -0.18 * lift);
          if (it < 0.44) {
            const sp = smoothStep(it / 0.44);
            rig.spinPivot.rotation.x = -sp * Math.PI * 4;
          } else if (it < 0.72) {
            const hold = (it - 0.44) / 0.28;
            rig.spinPivot.rotation.x = -Math.PI * 4 - Math.sin(hold * Math.PI) * 0.45;
            if (state.inspectFlipStage < 1) { state.inspectFlipStage = 1; fpsAudio.playKnifeFlip(true); }
          } else {
            const ret = smoothStep((it - 0.72) / 0.28);
            rig.spinPivot.rotation.x = -Math.PI * 4 - ret * Math.PI * 2;
          }
        } else if (wDef?.id === "butterfly" && rig.bladePivot) {
          // CS Balisong Inspect: pinwheel fan around Z/forward axis + handleB flare so blade always stays forward in clear view!
          const lift = smoothStep(Math.sin(it * Math.PI));
          px -= lift * 0.085;
          py += lift * 0.03;
          inspectGroup.rotation.set(-0.04 * lift, 0.12 * lift, 0.12 * lift);
          if (it < 0.28) {
            const p1 = smoothStep(it / 0.28);
            rig.bladePivot.rotation.set(0.32 * p1, 0.22 * p1, p1 * 0.65);
            if (rig.handleB) rig.handleB.rotation.x = p1 * 1.35;
          } else if (it < 0.78) {
            const mid = (it - 0.28) / 0.50;
            rig.bladePivot.rotation.set(
              0.32 + Math.sin(mid * Math.PI * 2) * 0.16,
              0.22 * Math.cos(mid * Math.PI),
              0.65 + mid * (Math.PI * 4 - 0.65)
            );
            if (rig.handleB) rig.handleB.rotation.x = 1.35 + Math.sin(mid * Math.PI * 2) * 0.45;
            if (state.inspectFlipStage < 1) { state.inspectFlipStage = 1; fpsAudio.playKnifeFlip(false); }
          } else {
            const ret = smoothStep((it - 0.78) / 0.22);
            rig.bladePivot.rotation.set(0.32 * (1 - ret), -0.22 * (1 - ret), Math.PI * 4);
            if (rig.handleB) rig.handleB.rotation.x = 1.35 * (1 - ret);
            rx += Math.sin(ret * Math.PI) * 0.05;
            if (state.inspectFlipStage < 2) { state.inspectFlipStage = 2; fpsAudio.playKnifeFlip(true); }
          }
        } else if (wDef?.id === "m9") {
          const lift = smoothStep(Math.sin(it * Math.PI));
          px -= lift * 0.12;
          py += lift * 0.06;
          if (it < 0.28) {
            const p1 = smoothStep(it / 0.28);
            inspectGroup.rotation.set(0.05 * p1, p1 * 0.92, -p1 * 0.26);
          } else if (it < 0.52) {
            inspectGroup.rotation.set(0.05, 0.92, -0.26);
          } else if (it < 0.80) {
            const p2 = smoothStep((it - 0.52) / 0.28);
            inspectGroup.rotation.set(0.05, 0.92 - p2 * 1.80, -0.26 + p2 * 0.62);
            if (p2 > 0.4 && state.inspectFlipStage < 1) { state.inspectFlipStage = 1; fpsAudio.playKnifeFlip(true); }
          } else {
            const p3 = smoothStep((it - 0.80) / 0.20);
            inspectGroup.rotation.set(0.05 * (1 - p3), -0.88 * (1 - p3), 0.36 * (1 - p3));
          }
        } else {
          // CS Firearms Showcase: smooth lift, 3/4 side view, opposite bevel roll, settle (both hands stay gripped cleanly!)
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

    // 5. Solve Two-Bone Kinematic Arm Chains (Wrist -> Elbow -> Shoulder, zero gaps!)
    if (handsRig && rightHand && leftHand) {
      weaponAnchor.updateMatrix();
      inspectGroup.updateMatrix();
      rightHand.updateMatrix();
      leftHand.updateMatrix();
      _armInvMat.copy(weaponAnchor.matrix).invert();

      const ud = handsRig.userData;
      _tmpWristR.copy(ud.rightWristSocket).applyMatrix4(rightHand.matrix).applyMatrix4(inspectGroup.matrix);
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
      solveTwoBoneArm(ud.rightChain, _tmpWristR, _tmpShoulder, _tmpPole);

      const leftVis = leftHand.visible;
      ud.leftChain.forearm.visible = leftVis;
      ud.leftChain.elbow.visible = leftVis;
      ud.leftChain.upperArm.visible = leftVis;
      if (leftVis) {
        _tmpWristL.copy(ud.leftWristSocket).applyMatrix4(leftHand.matrix).applyMatrix4(inspectGroup.matrix);
        _tmpShoulder.copy(_lShoulderCam).applyMatrix4(_armInvMat);
        _tmpPole.copy(_lPoleCam).transformDirection(_armInvMat);
        solveTwoBoneArm(ud.leftChain, _tmpWristL, _tmpShoulder, _tmpPole);
      }
    }

    if (muzzleMesh && muzzleLight && rig.muzzlePos) {
      muzzleMesh.position.set(rig.muzzlePos[0], rig.muzzlePos[1], rig.muzzlePos[2]);
      muzzleLight.position.set(rig.muzzlePos[0], rig.muzzlePos[1], rig.muzzlePos[2] + 0.06);
      const showFlash = !isMelee && !isGrenade && nowMs < state.muzzleFlashUntil;
      muzzleMesh.visible = showFlash;
      if (showFlash) muzzleMesh.rotation.z = nowMs * 0.05;
      muzzleLight.intensity = showFlash ? 2.6 : 0;
    }
  }

  function renderFrame(nowMs) {
    state.renderFrameId = requestAnimationFrame(renderFrame);
    if (!state.isOpen || !renderer || !scene || !camera) return;

    const dt = state.lastFrameTime ? Math.min(0.05, (nowMs - state.lastFrameTime) / 1000) : 0.016;
    state.lastFrameTime = nowMs;

    const lookSpeed = state.adsLevel > 0 ? 1.15 : 2.1;
    if (state.input.lookLeft) state.yaw += lookSpeed * dt;
    if (state.input.lookRight) state.yaw -= lookSpeed * dt;
    if (state.input.lookUp) state.pitch = clamp(state.pitch + lookSpeed * 0.7 * dt, -1.45, 1.45);
    if (state.input.lookDown) state.pitch = clamp(state.pitch - lookSpeed * 0.7 * dt, -1.45, 1.45);

    stepLocalPrediction(dt);

    const me = getSelfPlayer();
    const wDef = SHARED?.WEAPONS[state.activeWeaponId] || SHARED?.WEAPONS.ak47;
    if (me) updateHandsTeamStyle(me.team);

    // Full-auto client shot cadence
    if (
      state.joined && me && me.alive && wDef?.auto && state.input.shoot &&
      !isCurrentlyReloading(me) && me.ammo > 0 && nowMs >= state.nextClientShotAt
    ) {
      triggerClientShotFeedback(nowMs);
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

    const decay = Math.exp(-dt * 12);
    state.recoilVisual = Math.max(0, state.recoilVisual - dt * 5.8);
    state.boltKick = Math.max(0, state.boltKick - dt * 10);
    state.boltCycleAnim = Math.max(0, state.boltCycleAnim - dt * 1.1);
    state.recoilPitchKick *= decay;
    state.recoilYawKick *= decay;
    state.recoilRollKick *= decay;
    state.recoilLatKick *= decay;

    if (me && me.alive) {
      const eyeH = state.input.crouch ? SHARED.CROUCH_EYE_HEIGHT : SHARED.EYE_HEIGHT;
      camera.position.set(state.localPos.x, state.localPos.y + eyeH, state.localPos.z);
      camera.rotation.y = state.yaw + state.recoilYawKick;
      camera.rotation.x = clamp(state.pitch + state.recoilPitchKick, -1.48, 1.48);
      camera.rotation.z = state.recoilRollKick;
    } else {
      const angle = nowMs * 0.00018;
      camera.position.set(Math.sin(angle) * 26, 15, Math.cos(angle) * 26);
      camera.lookAt(0, 1.5, -5);
      camera.rotation.z = 0;
    }

    const adsTarget = state.adsLevel > 0 ? 1 : 0;
    state.adsBlend += (adsTarget - state.adsBlend) * Math.min(1, dt * 14);

    let targetFov = 75;
    if (me && me.alive && state.adsLevel > 0 && wDef && wDef.adsFovs) {
      targetFov = wDef.adsFovs[Math.min(state.adsLevel - 1, wDef.adsFovs.length - 1)] || 56;
    }
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 15);
      camera.updateProjectionMatrix();
    }

    if (weaponAnchor) {
      const isScoped = Boolean(wDef?.adsType === "scope" && state.adsLevel > 0);
      weaponAnchor.visible = Boolean(me && me.alive && !isScoped);
      if (weaponAnchor.visible) {
        const rig = weaponRigs.get(state.activeWeaponId);
        animateViewmodel(rig, wDef, me, nowMs, dt);
      }
    }

    // Remote Players (Pooled per-player meshes, articulated legs, underfoot fake shadow decal)
    const snap = state.snapshot;
    frameSeenIds.clear();
    framePrevPlayerMap.clear();
    if (snap && Array.isArray(snap.players)) {
      const prevPlayers = state.prevSnapshot?.players;
      if (Array.isArray(prevPlayers)) {
        for (let i = 0; i < prevPlayers.length; i++) {
          framePrevPlayerMap.set(prevPlayers[i].userId, prevPlayers[i]);
        }
      }
      const alpha = clamp((nowMs - state.snapshotAt) / 50, 0, 1);

      for (let i = 0; i < snap.players.length; i++) {
        const p = snap.players[i];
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

        const prev = framePrevPlayerMap.get(p.userId);
        const ix = prev ? prev.x + (p.x - prev.x) * alpha : p.x;
        const iy = prev ? prev.y + (p.y - prev.y) * alpha : p.y;
        const iz = prev ? prev.z + (p.z - prev.z) * alpha : p.z;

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
        mesh.userData.upperBody.rotation.x = clamp((p.pitch || 0) * 0.45, -0.5, 0.5);

        mesh.position.set(ix, iy, iz);
        mesh.rotation.y = p.yaw;
        mesh.scale.y = p.crouch ? 0.72 : 1.0;

        const sm = mesh.userData.shadowMesh;
        if (sm && SHARED) {
          const groundY = SHARED.getSupportingGroundY(ix, iy + 0.25, iz, SHARED.PLAYER_RADIUS);
          const heightAbove = Math.max(0, iy - groundY);
          const sScale = clamp(1 - heightAbove * 0.16, 0.48, 1.0) * (p.crouch ? 1.06 : 0.94);
          sm.position.set(ix, groundY + 0.025, iz);
          sm.scale.set(sScale, 1, sScale);
          sm.visible = true;
        }

        syncRemoteWeaponVisual(mesh, p.weaponId || "ak47", p.skinId || "default");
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
            const color = g.kind === "hegrenade" ? 0x4d7c0f : (g.kind === "flashbang" ? 0xe2e8f0 : 0x64748b);
            bodyMat = new THREE.MeshLambertMaterial({ color });
            grenadeMatByKind.set(g.kind, bodyMat);
          }
          gm = new THREE.Mesh(sharedGrenadeGeo, bodyMat);
          const cap = new THREE.Mesh(sharedGrenadeCapGeo, sharedGrenadeCapMat);
          cap.position.y = 0.14;
          gm.add(cap);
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
          const gGround = SHARED.getSupportingGroundY(g.x, g.y + 0.25, g.z, 0.16);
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

    // Active Volumetric 3D Voxel Smoke Clouds
    frameSeenSmokes.clear();
    if (snap && Array.isArray(snap.smokes)) {
      for (let i = 0; i < snap.smokes.length; i++) {
        const s = snap.smokes[i];
        frameSeenSmokes.add(s.id);
        let sm = smokeCloudMeshes.get(s.id);
        if (!sm) {
          sm = createSmokeCloudMesh(s);
          smokeCloudMeshes.set(s.id, sm);
        }
        const age = (nowMs - sm.userData.createdAt) / 1000;
        const grow = clamp(age / 0.9, 0.25, 1);
        const fadeOut = s.remainingMs < 2000 ? clamp(s.remainingMs / 2000, 0, 1) : 1;
        sm.scale.setScalar(grow);
        sm.rotation.y += dt * 0.14;
        sm.userData.mat.opacity = 0.85 * fadeOut;
      }
    }
    for (const [sid, sm] of smokeCloudMeshes.entries()) {
      if (!frameSeenSmokes.has(sid)) {
        scene.remove(sm);
        if (sm.userData?.mat) sm.userData.mat.dispose();
        smokeCloudMeshes.delete(sid);
      }
    }

    // Voxel Explosion & Flash Shock-Cubes
    for (let i = explosionEffects.length - 1; i >= 0; i--) {
      const fx = explosionEffects[i];
      const t = (nowMs - fx.startedAt) / fx.duration;
      if (t >= 1) {
        scene.remove(fx.mesh);
        if (fx.light) fx.light.intensity = 0;
        fx.mesh.material.dispose();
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

    renderer.render(scene, camera);
    if (state.buyOpen && previewRenderer && previewScene && previewCamera) {
      if (!state.previewDragging && previewOperatorMesh) {
        state.previewYaw += dt * 0.42;
        previewOperatorMesh.rotation.y = state.previewYaw;
      }
      previewRenderer.render(previewScene, previewCamera);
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

  function syncBuyPanelSelection() {
    if (ui.pickRed) ui.pickRed.classList.toggle("active", state.selectedTeam === "red");
    if (ui.pickBlue) ui.pickBlue.classList.toggle("active", state.selectedTeam === "blue");
    const counts = state.snapshot?.teamCounts || { red: 0, blue: 0 };
    if (ui.redCountTip) ui.redCountTip.textContent = String(counts.red);
    if (ui.blueCountTip) ui.blueCountTip.textContent = String(counts.blue);

    const equippedSet = new Set([state.loadout.primary, state.loadout.secondary, state.loadout.melee, state.activeWeaponId]);
    document.querySelectorAll(".fps3d-weapon-choice").forEach((btn) => {
      const wId = btn.dataset.weapon;
      btn.classList.toggle("active", wId === state.configWeaponId || equippedSet.has(wId));
    });

    const targetSkin = state.skinsMap[state.configWeaponId] || "default";
    const targetDef = SHARED?.WEAPONS[state.configWeaponId];
    const targetSkinName = SHARED?.SKINS?.[targetSkin]?.name;
    if (ui.skinTargetName) {
      ui.skinTargetName.textContent = (targetDef ? targetDef.shortName : state.configWeaponId) + (targetSkin !== "default" && targetSkinName ? ` · ${targetSkinName}` : "");
    }
    document.querySelectorAll(".fps3d-skin-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.skin === targetSkin);
    });
    document.querySelectorAll("[data-skin-badge]").forEach((badge) => {
      const wId = badge.getAttribute("data-skin-badge");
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

  function updateHUD() {
    const snap = state.snapshot;
    const me = getSelfPlayer();

    if (snap) {
      setTextCached(ui.timePill, "timeText", formatTime(snap.roundTimeLeftMs || 0));
      setTextCached(ui.scorePill, "scoreText", `红 ${snap.teamScores?.red || 0} : ${snap.teamScores?.blue || 0} 蓝`);
      if (Array.isArray(snap.killFeed)) {
        renderKillFeed(snap.killFeed);
      }
      renderScoreboard(snap);
    }

    if (me) {
      state.activeWeaponId = me.weaponId || state.activeWeaponId;
      if (state.lastRenderedWeaponId !== state.activeWeaponId) {
        state.lastRenderedWeaponId = state.activeWeaponId;
        state.equipAnim = 1.0;
        fpsAudio.playEquip(state.activeWeaponId);
      }
      const activeSkin = state.skinsMap[state.activeWeaponId] || me.skinId || "default";
      const skinKey = `${state.activeWeaponId}:${activeSkin}`;
      if (state.appliedSkinKey !== skinKey) {
        state.appliedSkinKey = skinKey;
        const rig = weaponRigs.get(state.activeWeaponId);
        if (rig) applySkinToRig(rig, activeSkin);
      }
      if (hudCache.visibleWeaponId !== state.activeWeaponId) {
        if (hudCache.visibleWeaponId) {
          const prevRig = weaponRigs.get(hudCache.visibleWeaponId);
          if (prevRig) prevRig.root.visible = false;
        }
        const curRig = weaponRigs.get(state.activeWeaponId);
        if (curRig) curRig.root.visible = true;
        hudCache.visibleWeaponId = state.activeWeaponId;
      }

      const wDef = SHARED?.WEAPONS[state.activeWeaponId];
      const skinDef = SHARED?.SKINS?.[activeSkin];
      const teamText = me.team === "red" ? "红队 T" : "蓝队 CT";

      setTextCached(ui.promptRole, "promptRole", teamText);
      setTextCached(ui.teamBadge, "teamBadgeText", teamText);
      setClassCached(ui.teamBadge, "teamBadgeClass", `fps3d-team-badge ${me.team}`);
      setTextCached(ui.kdPill, "kdText", `${me.kills} / ${me.deaths} · 爆${me.headshots}`);
      setTextCached(ui.hpVal, "hpText", me.hp);
      setTextCached(ui.armorVal, "armorText", me.armor);

      if (ui.weaponSilhouette && state.lastHudSilId !== state.activeWeaponId) {
        state.lastHudSilId = state.activeWeaponId;
        setSilhouetteSvg(ui.weaponSilhouette, state.activeWeaponId);
      }
      const skinSuffix = skinDef && skinDef.id !== "default" ? ` [${skinDef.name}]` : "";
      setTextCached(ui.weaponName, "weaponName", `${wDef?.name || me.weaponId}${skinSuffix}`);

      if (wDef?.type === "melee") {
        setTextCached(ui.ammoVal, "ammoText", "∞");
        setTextCached(ui.magVal, "magText", "");
      } else if (wDef?.type === "grenade") {
        setTextCached(ui.ammoVal, "ammoText", me.ammo);
        setTextCached(ui.magVal, "magText", "");
      } else {
        setTextCached(ui.ammoVal, "ammoText", me.ammo);
        setTextCached(ui.magVal, "magText", `/ ${me.magSize}`);
      }

      const gr = me.grenades || {};
      setTextCached(ui.utilHe, "heText", `4×${gr.hegrenade || 0}`);
      setClassCached(ui.utilHe, "heClass", `util-chip${me.weaponId === "hegrenade" ? " active" : ""}${!gr.hegrenade ? " empty" : ""}`);
      setTextCached(ui.utilSmoke, "smokeText", `烟×${gr.smokegrenade || 0}`);
      setClassCached(ui.utilSmoke, "smokeClass", `util-chip${me.weaponId === "smokegrenade" ? " active" : ""}${!gr.smokegrenade ? " empty" : ""}`);
      setTextCached(ui.utilFlash, "flashText", `闪×${gr.flashbang || 0}`);
      setClassCached(ui.utilFlash, "flashClass", `util-chip${me.weaponId === "flashbang" ? " active" : ""}${!gr.flashbang ? " empty" : ""}`);

      const isScope = wDef?.adsType === "scope";
      const isMelee = wDef?.type === "melee";
      const isGrenade = wDef?.type === "grenade";
      if (ui.adsTag) {
        if (!isMelee && !isGrenade && state.adsLevel > 0) {
          setTextCached(ui.adsTag, "adsText", isScope ? (state.adsLevel === 2 ? "5.0x" : "2.5x") : "ADS");
          setDisplayCached(ui.adsTag, "adsDisplay", "inline-block");
        } else {
          setDisplayCached(ui.adsTag, "adsDisplay", "none");
        }
      }

      setDisplayCached(ui.scopeOverlay, "scopeDisplay", (me.alive && isScope && state.adsLevel > 0) ? "flex" : "none");
      setTextCached(ui.scopeZoom, "scopeZoom", state.adsLevel === 2 ? "5.0x" : "2.5x");
      if (ui.crosshair) {
        setDisplayCached(ui.crosshair, "crosshairDisplay", (me.alive && (!isScope || state.adsLevel === 0)) ? "block" : "none");
        const adsClass = !isScope && !isMelee && !isGrenade && state.adsLevel > 0;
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
        const showRespawn = snap?.status === "running" && !me.alive;
        setDisplayCached(ui.respawnOverlay, "respawnDisplay", showRespawn ? "flex" : "none");
        if (showRespawn && ui.respawnCountdown) {
          setTextCached(ui.respawnCountdown, "respawnText", `${(Math.max(0, me.respawnMs || 0) / 1000).toFixed(1)} 秒后复活`);
        }
      }
    } else {
      setDisplayCached(ui.scopeOverlay, "scopeDisplay", "none");
      setDisplayCached(ui.crosshair, "crosshairDisplay", "none");
      setDisplayCached(ui.respawnOverlay, "respawnDisplay", "none");
    }

    if (ui.roundOverlay && snap) {
      const ended = snap.status === "ended";
      setDisplayCached(ui.roundOverlay, "roundDisplay", ended ? "flex" : "none");
      if (ended) {
        if (!state.lastRoundEnded) {
          state.lastRoundEnded = true;
          if (document.pointerLockElement === canvas && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch (_) {}
          }
          if (state.buyOpen) closeBuyOverlay();
        }
        const redScore = snap.teamScores?.red || 0;
        const blueScore = snap.teamScores?.blue || 0;
        const roundPlayers = Array.isArray(snap.players) ? snap.players : [];
        let roundSig = `${snap.round || 0}:${snap.winnerTeam || ""}:${redScore}:${blueScore}:${snap.roundDurationMs || 0}:${getActiveSelfUserId()}|`;
        for (let i = 0; i < roundPlayers.length; i++) {
          const p = roundPlayers[i];
          roundSig += `${p.userId}:${p.team}:${p.kills}:${p.deaths}:${p.headshots}:${p.damage || 0}:${p.bestStreak || 0};`;
        }
        if (hudCache.roundSig !== roundSig) {
          hudCache.roundSig = roundSig;
          renderSettlementPanel(snap, {
            kicker: ui.roundKicker,
            title: ui.roundTitle,
            redScore: ui.roundRedScore,
            blueScore: ui.roundBlueScore,
            duration: ui.roundDuration,
            highlights: ui.roundHighlights,
            scoreboard: ui.roundScoreboard
          }, {
            kickerPrefix: `第 ${Math.max(1, Number(snap.round || 1))} 局结束 · 对局战报`
          });
        }
        setTextCached(
          ui.restartTip,
          "restartTip",
          `${Math.max(1, Math.ceil((snap.restartInMs || 0) / 1000))} 秒后自动开始下一局`
        );
      } else {
        state.lastRoundEnded = false;
        hudCache.roundSig = "";
      }
    }

    setTextCached(ui.joinBtn, "joinText", state.joined ? "退出死斗" : "加入死斗");
    setDisplayCached(
      ui.lockPrompt,
      "lockDisplay",
      (state.isOpen && state.joined && !state.pointerLocked && !state.buyOpen) ? "block" : "none"
    );
    if (state.buyOpen) {
      syncBuyPanelSelection();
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

  function buildSettlementTeamBlock(teamKey, titleText, teamPlayers, teamScore, mvpUserId, selfId) {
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

  function renderSettlementPanel(data, targetEls, opts = {}) {
    if (!data || !targetEls) return;
    const redScore = Number(data.teamScores?.red || 0);
    const blueScore = Number(data.teamScores?.blue || 0);
    const winnerTeam = data.winnerTeam || (redScore > blueScore ? "red" : (blueScore > redScore ? "blue" : "draw"));
    const titleText = winnerTeam === "red"
      ? "红队 T 获胜！"
      : (winnerTeam === "blue" ? "蓝队 CT 获胜！" : "势均力敌 · 平局");
    const titleClass = winnerTeam === "red" ? "win-red" : (winnerTeam === "blue" ? "win-blue" : "win-draw");

    if (targetEls.kicker) {
      targetEls.kicker.textContent = opts.kickerPrefix || `Dust2 · 第 ${Math.max(1, Number(data.round || 1))} 局结束`;
    }
    if (targetEls.title) {
      targetEls.title.textContent = titleText;
      targetEls.title.className = `fps3d-round-title ${titleClass}`;
    }
    if (targetEls.redScore) targetEls.redScore.textContent = `红队 ${redScore}`;
    if (targetEls.blueScore) targetEls.blueScore.textContent = `${blueScore} 蓝队`;
    if (targetEls.duration) {
      targetEls.duration.textContent = `耗时 ${formatTime(data.roundDurationMs || 0)}`;
    }

    const sortedPlayers = (Array.isArray(data.players) ? data.players : [])
      .slice()
      .sort((a, b) => (b.kills || 0) - (a.kills || 0) || (b.damage || 0) - (a.damage || 0) || (a.deaths || 0) - (b.deaths || 0));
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

      if (selfPlayer) {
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
      } else {
        if (redPlayers.length > 0) {
          targetEls.scoreboard.appendChild(
            buildSettlementTeamBlock("red", "红队 T 阵营", redPlayers, redScore, mvpUserId, selfId)
          );
        }
        if (bluePlayers.length > 0) {
          targetEls.scoreboard.appendChild(
            buildSettlementTeamBlock("blue", "蓝队 CT 阵营", bluePlayers, blueScore, mvpUserId, selfId)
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
      sig += `${p.userId}:${p.team}:${p.kills}:${p.deaths}:${p.headshots}:${p.damage || 0};`;
    }
    if (!force && hudCache.sbSig === sig) return;
    hudCache.sbSig = sig;

    if (ui.sbRedScore) ui.sbRedScore.textContent = String(redScore);
    if (ui.sbBlueScore) ui.sbBlueScore.textContent = String(blueScore);
    ui.sbRedList.textContent = "";
    ui.sbBlueList.textContent = "";
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const row = document.createElement("div");
      row.className = `fps3d-sb-row${p.userId === selfId ? " is-self" : ""}`;
      const nm = document.createElement("span");
      nm.textContent = p.username;
      const kd = document.createElement("span");
      kd.textContent = `${p.kills}/${p.deaths} · 爆${p.headshots} · ${Math.round(p.damage || 0)}伤`;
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
    sendWs("fps3d_input", {
      roomId: FPS3D_ROOM_ID,
      controlToken: state.controlToken,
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

  function toggleAdsOrSecondaryAction() {
    const me = getSelfPlayer();
    if (!state.joined || !me || !me.alive || state.buyOpen) return;
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    if (!wDef) return;

    cancelInspect();
    if (wDef.type === "melee" || wDef.type === "grenade") {
      const now = performance.now();
      if (now < state.nextClientShotAt) return;
      if (wDef.type === "grenade" && me.ammo <= 0) return;
      state.nextClientShotAt = now + (wDef.heavyIntervalMs || wDef.fireIntervalMs || 650);
      state.meleeSwingAt = now;
      state.meleeSwingDuration = wDef.type === "grenade" ? 320 : 540;
      state.meleeSwingHeavy = true;
      state.input.heavyMelee = true;
      fpsAudio.playMeleeSlash(true);
      publishInput();
      state.input.heavyMelee = false;
      return;
    }

    if (wDef.adsType === "scope") {
      state.adsLevel = (state.adsLevel + 1) % 3;
    } else {
      state.adsLevel = state.adsLevel > 0 ? 0 : 1;
    }
    fpsAudio.playScope();
    publishInput();
    updateHUD();
  }

  function triggerClientShotFeedback(nowMs = performance.now()) {
    const me = getSelfPlayer();
    const wDef = SHARED?.WEAPONS[state.activeWeaponId];
    if (!me || !me.alive || !wDef) return;
    if (isCurrentlyReloading(me)) return;

    cancelInspect();
    if (wDef.type === "melee" || wDef.type === "grenade") {
      if (nowMs < state.nextClientShotAt) return;
      if (wDef.type === "grenade" && me.ammo <= 0) return;
      state.nextClientShotAt = nowMs + (wDef.fireIntervalMs || 400);
      state.meleeSwingAt = nowMs;
      state.meleeSwingDuration = 340;
      state.meleeSwingHeavy = false;
      fpsAudio.playMeleeSlash(wDef.type === "grenade");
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
    state.muzzleFlashUntil = nowMs + 55;
    const activeRig = weaponRigs.get(state.activeWeaponId);
    spawnShellCasing(wDef, activeRig);
    if (activeRig?.muzzlePos && inspectGroup && camera) {
      const mw = new THREE.Vector3(...activeRig.muzzlePos);
      inspectGroup.updateMatrixWorld(true);
      inspectGroup.localToWorld(mw);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      spawnVoxelParticles(mw.x, mw.y, mw.z, 4, {
        colors: [0xfef08a, 0xf97316, 0x9ca3af],
        sizeMin: 0.025,
        sizeMax: 0.055,
        speed: 2.2,
        gravity: 2.0,
        ttl: 220,
        dir: fwd
      });
    }
    fpsAudio.playShot(state.activeWeaponId);
  }

  function resetInputs() {
    Object.keys(state.input).forEach((k) => { state.input[k] = false; });
    state.draggingLook = false;
  }

  function setEntryButtonsActive(active) {
    [ui.railBtn, ui.headerBtn, ui.toolbarBtn].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle("game-stage-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (ui.channelCard) ui.channelCard.classList.toggle("active", active);
  }

  function openBuyOverlay(mode = "loadout") {
    if (!ui.buyOverlay) return;
    state.buyMode = mode;
    state.buyOpen = true;
    ui.buyOverlay.style.display = "flex";
    if (ui.buyTitle) {
      ui.buyTitle.textContent = "Dust2 · 阵营与配装";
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
    if (ui.buyOverlay) ui.buyOverlay.style.display = "none";
    updateHUD();
  }

  function deployIntoMatch() {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (typeof showToast === "function") showToast("正在连接服务器，请稍候...", "info");
      return;
    }
    if (!gameConfig.fps3dEnabled || pendingGameShutdowns.fps3d > Date.now()) {
      if (typeof showToast === "function") showToast("3D 团队死斗已关闭或正在封盘。", "info");
      return;
    }
    state.wantsJoin = true;
    state.joining = true;
    closeBuyOverlay();
    sendWs("fps3d_join", {
      roomId: FPS3D_ROOM_ID,
      controlToken: state.controlToken,
      team: state.selectedTeam,
      loadout: state.loadout,
      skins: state.skinsMap
    });
  }

  function openFps3dStage() {
    if (!stage) return;
    if (typeof closeGameStage === "function") closeGameStage();
    if (typeof closeSnakeStage === "function") closeSnakeStage();
    if (typeof window.closeArenaStage === "function") window.closeArenaStage();

    initThreeWorld();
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

    sendWs("fps3d_sync", { roomId: FPS3D_ROOM_ID });
    const audioCtx = fpsAudio.getCtx();
    if (audioCtx && window.FPS3D_AUDIO_BANK?.preload) {
      window.FPS3D_AUDIO_BANK.preload(audioCtx);
    }
    updateHUD();
  }

  function closeFps3dStage() {
    if (!stage) return;
    const wasOpen = state.isOpen;
    if (typeof window.exitGameFullscreen === "function") {
      window.exitGameFullscreen(stage);
    }
    if (document.pointerLockElement === canvas) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    state.isOpen = false;
    state.joined = false;
    state.wantsJoin = false;
    state.joining = false;
    state.buyOpen = false;
    state.adsLevel = 0;
    state.lastRoundEnded = false;
    hudCache.roundSig = "";
    cancelInspect();
    if (ui.buyOverlay) ui.buyOverlay.style.display = "none";
    if (ui.sbOverlay) ui.sbOverlay.style.display = "none";
    if (ui.roundOverlay) ui.roundOverlay.style.display = "none";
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
      sendWs("fps3d_leave", { roomId: FPS3D_ROOM_ID, controlToken: state.controlToken });
      sendWs("fps3d_unwatch", { roomId: FPS3D_ROOM_ID });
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
      sendWs("fps3d_leave", { roomId: FPS3D_ROOM_ID, controlToken: state.controlToken });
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
  if (ui.closeBtn) ui.closeBtn.addEventListener("click", closeFps3dStage);
  if (ui.roundLeaveBtn) ui.roundLeaveBtn.addEventListener("click", closeFps3dStage);
  if (ui.archiveCloseBtn) ui.archiveCloseBtn.addEventListener("click", closeFps3dArchiveModal);
  if (ui.archiveModal) {
    ui.archiveModal.addEventListener("click", (e) => {
      if (e.target === ui.archiveModal) closeFps3dArchiveModal();
    });
  }
  if (ui.joinBtn) ui.joinBtn.addEventListener("click", handleJoinButtonClick);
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
          roomId: FPS3D_ROOM_ID,
          controlToken: state.controlToken,
          weaponId: wId,
          skinId: state.skinsMap[wId] || "default"
        });
      }
      syncBuyPanelSelection();
      updateHUD();
    });
  });

  document.querySelectorAll(".fps3d-skin-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sId = btn.dataset.skin;
      const targetWeapon = state.configWeaponId || state.activeWeaponId;
      if (!sId || !targetWeapon) return;
      state.skinsMap[targetWeapon] = sId;
      localStorage.setItem(SKINS_MAP_KEY, JSON.stringify(state.skinsMap));

      const rig = weaponRigs.get(targetWeapon);
      if (rig) applySkinToRig(rig, sId);
      state.appliedSkinKey = "";

      if (state.joined) {
        sendWs("fps3d_select_skin", {
          roomId: FPS3D_ROOM_ID,
          controlToken: state.controlToken,
          weaponId: targetWeapon,
          skinId: sId
        });
      }
      syncBuyPanelSelection();
      updateHUD();
    });
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mousedown", (e) => {
    if (!state.isOpen) return;
    canvas.focus();
    if (e.button === 2) {
      e.preventDefault();
      if (state.pointerLocked || state.joined) {
        toggleAdsOrSecondaryAction();
      }
      return;
    }
    if (e.button === 0 && state.joined && !state.buyOpen) {
      if (!state.pointerLocked && canvas.requestPointerLock) {
        try { Promise.resolve(canvas.requestPointerLock()).catch(() => {}); } catch (_) {}
      }
      state.draggingLook = true;
      state.lastMouseX = e.clientX;
      state.lastMouseY = e.clientY;
      state.input.shoot = true;
      triggerClientShotFeedback();
      publishInput();
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0 && state.input.shoot) {
      state.input.shoot = false;
      state.draggingLook = false;
      publishInput();
    }
  });

  window.addEventListener("mousemove", (e) => {
    if (!state.isOpen || !state.joined || state.buyOpen) return;
    const sens = state.adsLevel === 2 ? 0.0009 : (state.adsLevel === 1 ? 0.0014 : 0.0022);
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

  window.addEventListener("keydown", (e) => {
    if (!state.isOpen) return;
    const tag = String(e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;

    const k = e.key.toLowerCase();
    if (k === "b") {
      e.preventDefault();
      if (state.buyOpen) closeBuyOverlay();
      else openBuyOverlay(state.joined ? "loadout" : "deploy");
      return;
    }
    if (!state.joined) return;

    if (k === "w") state.input.forward = true;
    else if (k === "s") state.input.back = true;
    else if (k === "a") state.input.left = true;
    else if (k === "d") state.input.right = true;
    else if (e.code === "Space") { e.preventDefault(); state.input.jump = true; }
    else if (k === "shift" || k === "c") state.input.crouch = true;
    else if (k === "j") {
      if (!state.input.shoot) {
        state.input.shoot = true;
        triggerClientShotFeedback();
        publishInput();
      }
    } else if (k === "f") {
      e.preventDefault();
      startInspect();
    } else if (k === "r") {
      triggerReload();
    } else if (k === "1" || k === "2" || k === "3" || k === "4") {
      state.pendingSlot = Number(k);
      state.adsLevel = 0;
      state.localReloadUntil = 0;
      cancelInspect();
      publishInput();
    } else if (e.key === "Tab") {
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
    const k = e.key.toLowerCase();
    if (k === "w") state.input.forward = false;
    else if (k === "s") state.input.back = false;
    else if (k === "a") state.input.left = false;
    else if (k === "d") state.input.right = false;
    else if (e.code === "Space") state.input.jump = false;
    else if (k === "shift" || k === "c") state.input.crouch = false;
    else if (k === "j") state.input.shoot = false;
    else if (e.key === "Tab" && ui.sbOverlay) ui.sbOverlay.style.display = "none";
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
      state.selfUserId = p.selfUserId || "";
      state.controlToken = p.controlToken || state.controlToken;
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
      fpsAudio.playHit(!!p.headshot, !!p.melee);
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

    if (data.type === "fps3d_flash") {
      const now = performance.now();
      state.flashStartedAt = now;
      state.flashUntil = now + Math.max(400, Number(p.durationMs || 2200));
      state.flashIntensity = clamp(Number(p.intensity || 0.9), 0.25, 1.0);
      fpsAudio.playFlashRinging(state.flashIntensity);
      return;
    }

    if (data.type === "fps3d_tick") {
      state.prevSnapshot = state.snapshot;
      state.snapshot = p;
      state.snapshotAt = performance.now();

      if (Array.isArray(p.tracers)) {
        for (const tr of p.tracers) {
          if (tr.id > state.lastSpawnedTracerId) {
            state.lastSpawnedTracerId = tr.id;
            spawnTracerMesh(tr);
          }
        }
      }

      const me = getSelfPlayer();
      if (me && (!state.prevSnapshot || !state.prevSnapshot.players?.some((x) => x.userId === me.userId && x.alive)) && me.alive) {
        state.localPos.x = me.x;
        state.localPos.y = me.y;
        state.localPos.z = me.z;
        state.yaw = me.yaw;
        state.pitch = me.pitch;
        state.localReloadUntil = 0;
        cancelInspect();
      }
      if (me && me.reloading && performance.now() >= state.localReloadUntil) {
        const wDef = SHARED?.WEAPONS[me.weaponId];
        state.localReloadStartedAt = performance.now();
        state.localReloadDuration = wDef?.reloadMs || 1600;
        state.localReloadUntil = state.localReloadStartedAt + state.localReloadDuration * (1 - (me.reloadProgress || 0));
      } else if (me && !me.reloading && performance.now() - state.localReloadStartedAt > 200) {
        state.localReloadUntil = 0;
      }
      if (me && me.adsLevel !== state.adsLevel && me.weaponId === "awp" && me.adsLevel === 0) {
        state.adsLevel = 0;
      }

      updateHUD();
    }
  }

  function handleFps3dAuthAck() {
    if (!state.isOpen) return;
    sendWs("fps3d_sync", { roomId: FPS3D_ROOM_ID });
    if (state.wantsJoin) {
      sendWs("fps3d_join", {
        roomId: FPS3D_ROOM_ID,
        controlToken: state.controlToken,
        team: state.selectedTeam,
        loadout: state.loadout,
        skins: state.skinsMap
      });
    }
  }

  function handleFps3dDisconnect() {
    state.joined = false;
    state.joining = false;
    resetInputs();
  }

  window.openFps3dStage = openFps3dStage;
  window.closeFps3dStage = closeFps3dStage;
  window.showFps3dArchiveModal = showFps3dArchiveModal;
  window.closeFps3dArchiveModal = closeFps3dArchiveModal;
  window.handleFps3dMessage = handleFps3dMessage;
  window.handleFps3dAuthAck = handleFps3dAuthAck;
  window.handleFps3dDisconnect = handleFps3dDisconnect;
  window.__fps3dDebug = {
    get isOpen() { return state.isOpen; },
    get joined() { return state.joined; },
    get adsLevel() { return state.adsLevel; },
    get activeWeaponId() { return state.activeWeaponId; },
    get skinsMap() { return { ...state.skinsMap }; },
    get selectedTeam() { return state.selectedTeam; },
    get selfUserId() { return state.selfUserId; },
    get snapshot() { return state.snapshot; },
    get inspectActive() { return state.inspectActive; },
    get inspectElapsed() { return state.inspectElapsed; },
    getPerfStats() {
      if (!renderer) return null;
      return {
        shadowMapEnabled: !!renderer.shadowMap.enabled,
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
    setViewAngles(yaw, pitch) { state.yaw = yaw; state.pitch = pitch; },
    setInspectProgress(t) {
      startInspect();
      state.inspectElapsed = clamp(t, 0, 0.99) * state.inspectDuration;
    },
    setEquipProgress(v) {
      cancelInspect();
      state.equipAnim = clamp(v, 0.01, 0.99);
    },
    triggerFlash(durationMs = 2400) {
      const now = performance.now();
      state.flashStartedAt = now;
      state.flashUntil = now + durationMs;
      state.flashIntensity = 1.0;
    },
    toggleAds: toggleAdsOrSecondaryAction,
    startInspect,
    triggerReload,
    triggerShot: triggerClientShotFeedback,
    openBuyOverlay,
    showValorantKillBanner
  };
})();
