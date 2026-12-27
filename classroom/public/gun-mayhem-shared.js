/* ==========================================================================
 * 混乱大枪战 (Gun Mayhem × Stick Fight × Smash) 共享核心 v15
 * - 1920×1080 超大悬空战场 · 5 张特色扩建地图（可破坏平台 + 大型动态机关）
 * - 清晰可见降速大体积弹道 · 任天堂大乱斗百分比击飞 · 5秒静默空投 · 10秒机关觉醒
 * - 一条命一张图（5 回合极速换图决 MVP）· 动态 MVP 皇冠 · 确定性物理预测
 * ========================================================================== */

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GunMayhemShared = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const WORLD = Object.freeze({
    width: 1920,
    height: 1080,
    blastLeft: -170,
    blastRight: 2090,
    blastTop: -240,
    blastBottom: 1220
  });

  const PHYSICS = Object.freeze({
    playerW: 32,
    playerH: 48,
    moveSpeed: 395,
    groundAccel: 3900,
    groundFriction: 3100,
    iceAccel: 1300,
    iceFriction: 360,
    airAccel: 2450,
    airDrag: 1.32,
    gravityUp: 1500,
    gravityDown: 1960,
    maxFallSpeed: 900,
    jumpSpeed: 680,
    doubleJumpSpeed: 635,
    jumpCutFactor: 0.58,
    jumpCutThreshold: -220,
    maxAirJumps: 1,
    coyoteMs: 120,
    jumpBufferMs: 130,
    dropThroughMs: 225,
    knockGroundDecay: 0.045,
    knockIceDecay: 0.42,
    knockAirDecay: 0.36,
    knockCounterAccel: 380,
    maxKnockSpeed: 2500,
    maxKnockUpVy: -1050,
    maxDamagePct: 999,
    maxRecoilUpVy: -820,
    stunSpeedThreshold: 460,
    slamBounceSpeedX: 520,
    slamBounceSpeedY: 340,
    maxLives: 1,       // 火柴人大乱斗模式：一条命一张图！
    maxBonusLives: 2,  // 稀有急救箱最多允许额外+1命
    minFighters: 4,    // 每局至少 4 人（不足自动补 AI，满 4 人自动撤除 AI）
    roundIntroMs: 1800,// 每回合开场定位定格时长（1.8s：空降聚光灯 -> READY -> FIGHT!）
    selfMarkerPostMs: 1600, // FIGHT! 后头顶「▼ 我」金色提示箭头额外保留淡出时长
    crateDelayMs: 5000,// 武器/补给空投箱开局 5 秒后静默出现（前 5 秒纯手枪火拼！）
    trapDelayMs: 10000,// 所有伤害性机关开局 10 秒后解锁激活（从 FIGHT! 后开始计时）
    trapWarnMs: 3000,  // 第 7~10 秒进入红灯充能抖动预警期！
    totalRounds: 5,
    grenadeMax: 0,     // 手雷已改为地图可拾取武器（不再自带独立扔雷键）
    grenadeRegenMs: 4600,
    grenadeCooldownMs: 480,
    grenadeFuseMs: 960,
    grenadeSpeedX: 880,
    grenadeSpeedY: -360,
    grenadeGravity: 1120,
    grenadeBounce: 0.62,
    grenadeRadius: 195,
    grenadeKnockX: 1420,
    grenadeKnockY: -520,
    grenadePlatDmg: 105
  });

  const HATS = Object.freeze([
    { id: "cowboy", name: "牛仔帽", badge: "🤠" },
    { id: "crown",  name: "小王冠", badge: "👑" },
    { id: "ninja",  name: "忍者带", badge: "🥷" },
    { id: "helmet", name: "战术盔", badge: "🪖" },
    { id: "mohawk", name: "朋克鸡冠", badge: "🎸" },
    { id: "tophat", name: "绅士礼帽", badge: "🎩" },
    { id: "viking", name: "维京角盔", badge: "⚔️" },
    { id: "afro",   name: "墨镜爆炸头", badge: "🕶️" }
  ]);

  const BODY_PALETTES = Object.freeze([
    { body: "#f97316", shade: "#c2410c", head: "#fde68a", visor: "#1e293b", accent: "#fbbf24" },
    { body: "#38bdf8", shade: "#0369a1", head: "#e0f2fe", visor: "#0f172a", accent: "#7dd3fc" },
    { body: "#a855f7", shade: "#6b21a8", head: "#f3e8ff", visor: "#1e1b4b", accent: "#d8b4fe" },
    { body: "#22c55e", shade: "#15803d", head: "#dcfce7", visor: "#052e16", accent: "#86efac" },
    { body: "#f43f5e", shade: "#be123c", head: "#ffe4e6", visor: "#4c0519", accent: "#fda4af" },
    { body: "#eab308", shade: "#a16207", head: "#fef9c3", visor: "#422006", accent: "#fde047" },
    { body: "#14b8a6", shade: "#0f766e", head: "#ccfbf1", visor: "#042f2e", accent: "#5eead4" },
    { body: "#ec4899", shade: "#9d174d", head: "#fce7f3", visor: "#500724", accent: "#f9a8d4" }
  ]);

  // 全面加强枪械强度、降低弹道飞行速度并扩大弹体体积（飞来子弹清晰可见！）、强化手枪击退与大乱斗百分比！
  const WEAPONS = Object.freeze({
    pistol: Object.freeze({
      id: "pistol",
      label: "经典重手枪",
      short: "手枪",
      ammo: -1,
      maxAmmo: -1,
      cooldownMs: 210,
      kind: "bullet",
      pellets: 1,
      spread: 0.015,
      speed: 820,
      lifetimeMs: 2600,
      bulletRadius: 15,
      visualScale: 1.25,
      knockX: 640,
      knockY: -275,
      damagePct: 12,
      recoil: 145,
      shake: 0.24,
      hitstopMs: 0,
      platDmg: 22,
      color: "#fde68a",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_tracer",
      weight: 0
    }),
    smg: Object.freeze({
      id: "smg",
      label: "狂风冲锋枪",
      short: "冲锋枪",
      ammo: 42,
      maxAmmo: 42,
      cooldownMs: 75,
      kind: "bullet",
      pellets: 1,
      spread: 0.085,
      speed: 880,
      lifetimeMs: 2250,
      bulletRadius: 13,
      visualScale: 1.12,
      knockX: 340,
      knockY: -125,
      damagePct: 5,
      recoil: 92,
      shake: 0.14,
      hitstopMs: 0,
      platDmg: 13,
      color: "#67e8f9",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_tracer",
      weight: 21
    }),
    shotgun: Object.freeze({
      id: "shotgun",
      label: "轰雷双管霰弹",
      short: "霰弹枪",
      ammo: 8,
      maxAmmo: 8,
      cooldownMs: 490,
      kind: "bullet",
      pellets: 7,
      spread: 0.27,
      speed: 790,
      lifetimeMs: 820,
      bulletRadius: 14,
      visualScale: 1.18,
      knockX: 280,
      knockY: -235,
      damagePct: 6,
      recoil: 490,
      shake: 0.62,
      hitstopMs: 32,
      platDmg: 19,
      color: "#fb923c",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_tracer",
      weight: 20
    }),
    sniper: Object.freeze({
      id: "sniper",
      label: "巴雷特轰飞重狙",
      short: "重狙",
      ammo: 5,
      maxAmmo: 5,
      cooldownMs: 720,
      kind: "hitscan",
      range: 2150,
      bulletRadius: 18,
      visualScale: 1.4,
      knockX: 1540,
      knockY: -420,
      damagePct: 34,
      recoil: 580,
      shake: 0.80,
      hitstopMs: 52,
      platDmg: 75,
      color: "#fef08a",
      muzzleVfx: "beam_sniper",
      projVfx: "",
      weight: 16
    }),
    minigun: Object.freeze({
      id: "minigun",
      label: "火神加特林",
      short: "加特林",
      ammo: 68,
      maxAmmo: 68,
      cooldownMs: 60,
      kind: "bullet",
      pellets: 1,
      spread: 0.105,
      speed: 920,
      lifetimeMs: 2050,
      bulletRadius: 13,
      visualScale: 1.15,
      knockX: 390,
      knockY: -115,
      damagePct: 4,
      recoil: 225,
      shake: 0.22,
      hitstopMs: 0,
      platDmg: 15,
      color: "#fbbf24",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_tracer",
      weight: 16
    }),
    rocket: Object.freeze({
      id: "rocket",
      label: "爆裂 RPG 火箭筒",
      short: "火箭筒",
      ammo: 5,
      maxAmmo: 5,
      cooldownMs: 640,
      kind: "rocket",
      speed: 660,
      lifetimeMs: 3500,
      bulletRadius: 20,
      visualScale: 1.32,
      blastRadius: 190,
      knockX: 1380,
      knockY: -500,
      damagePct: 30,
      recoil: 420,
      shake: 0.76,
      hitstopMs: 42,
      platDmg: 105,
      ignites: true,
      color: "#fb923c",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_rocket",
      blastVfx: "blast_rocket",
      weight: 17
    }),
    flamer: Object.freeze({
      id: "flamer",
      label: "龙息巨浪喷火器",
      short: "巨焰喷火",
      ammo: 48,
      maxAmmo: 48,
      cooldownMs: 70,
      kind: "flame",
      pellets: 2,
      spread: 0.28,
      speed: 640,
      lifetimeMs: 740,
      bulletRadius: 28,
      visualScale: 1.28,
      knockX: 360,
      knockY: -230,
      damagePct: 4,
      recoil: 98,
      shake: 0.19,
      hitstopMs: 0,
      platDmg: 12,
      ignites: true,
      color: "#f97316",
      muzzleVfx: "flamer_inferno",
      projVfx: "",
      weight: 17
    }),
    laser: Object.freeze({
      id: "laser",
      label: "高能电弧激光枪",
      short: "激光枪",
      ammo: 20,
      maxAmmo: 20,
      cooldownMs: 160,
      kind: "bullet",
      pellets: 1,
      spread: 0.012,
      speed: 1080,
      lifetimeMs: 2050,
      bulletRadius: 16,
      visualScale: 1.38,
      knockX: 720,
      knockY: -215,
      damagePct: 12,
      recoil: 118,
      shake: 0.28,
      hitstopMs: 16,
      platDmg: 32,
      zaps: true,
      color: "#38bdf8",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_laser",
      weight: 17
    }),
    plasma: Object.freeze({
      id: "plasma",
      label: "超载等离子炮",
      short: "等离子",
      ammo: 5,
      maxAmmo: 5,
      cooldownMs: 560,
      kind: "plasma",
      speed: 560,
      lifetimeMs: 3500,
      bulletRadius: 22,
      visualScale: 1.38,
      blastRadius: 200,
      knockX: 1440,
      knockY: -475,
      damagePct: 28,
      recoil: 350,
      shake: 0.72,
      hitstopMs: 38,
      platDmg: 95,
      zaps: true,
      color: "#c084fc",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_plasma",
      blastVfx: "blast_plasma",
      weight: 14
    }),
    nuke: Object.freeze({
      id: "nuke",
      label: "末日核爆终结炮",
      short: "核爆炮",
      ammo: 2,
      maxAmmo: 2,
      cooldownMs: 880,
      kind: "nuke",
      speed: 490,
      lifetimeMs: 3800,
      bulletRadius: 26,
      visualScale: 1.55,
      blastRadius: 310,
      knockX: 1840,
      knockY: -650,
      damagePct: 48,
      recoil: 580,
      shake: 1.0,
      hitstopMs: 68,
      platDmg: 200,
      ignites: true,
      color: "#facc15",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_rocket",
      blastVfx: "blast_nuke",
      weight: 7
    }),
    // ---- v7 全新 6 大特色奇趣武器（总计 17 把！）----
    sawgun: Object.freeze({
      id: "sawgun",
      label: "弹射链锯盘炮",
      short: "链锯盘",
      ammo: 9,
      maxAmmo: 9,
      cooldownMs: 410,
      kind: "sawdisc",
      speed: 780,
      lifetimeMs: 3600,
      bulletRadius: 22,
      visualScale: 1.42,
      maxBounces: 3,
      knockX: 1120,
      knockY: -440,
      damagePct: 22,
      recoil: 210,
      shake: 0.42,
      hitstopMs: 26,
      platDmg: 68,
      color: "#38bdf8",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_saw",
      weight: 16
    }),
    frostgun: Object.freeze({
      id: "frostgun",
      label: "极寒冰矛冻结炮",
      short: "冰矛炮",
      ammo: 7,
      maxAmmo: 7,
      cooldownMs: 470,
      kind: "frost",
      speed: 840,
      lifetimeMs: 2800,
      bulletRadius: 19,
      visualScale: 1.38,
      blastRadius: 142,
      knockX: 980,
      knockY: -390,
      damagePct: 18,
      recoil: 200,
      shake: 0.45,
      hitstopMs: 28,
      platDmg: 58,
      freezes: true,
      color: "#7dd3fc",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_icelance",
      blastVfx: "blast_frost",
      weight: 16
    }),
    railgun: Object.freeze({
      id: "railgun",
      label: "雷神链电电磁枪",
      short: "雷神枪",
      ammo: 6,
      maxAmmo: 6,
      cooldownMs: 620,
      kind: "chain_lightning",
      range: 2080,
      bulletRadius: 20,
      visualScale: 1.4,
      blastRadius: 165,
      chainRadius: 360,
      knockX: 1360,
      knockY: -400,
      damagePct: 32,
      recoil: 380,
      shake: 0.72,
      hitstopMs: 42,
      platDmg: 82,
      zaps: true,
      color: "#67e8f9",
      muzzleVfx: "beam_lightning",
      projVfx: "",
      blastVfx: "blast_thunder",
      weight: 15
    }),
    blackhole: Object.freeze({
      id: "blackhole",
      label: "虚空黑洞重力炮",
      short: "黑洞炮",
      ammo: 3,
      maxAmmo: 3,
      cooldownMs: 820,
      kind: "blackhole",
      speed: 310,
      lifetimeMs: 2850,
      bulletRadius: 38,
      visualScale: 1.38,
      pullRadius: 310,
      blastRadius: 265,
      knockX: 1720,
      knockY: -610,
      damagePct: 36,
      recoil: 440,
      shake: 0.88,
      hitstopMs: 58,
      platDmg: 155,
      color: "#a855f7",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_blackhole",
      blastVfx: "blast_void",
      weight: 10
    }),
    meteor: Object.freeze({
      id: "meteor",
      label: "炎龙熔岩大炮",
      short: "熔岩炮",
      ammo: 5,
      maxAmmo: 5,
      cooldownMs: 640,
      kind: "fireball",
      speed: 680,
      launchVy: -290,
      gravity: 760,
      lifetimeMs: 3500,
      bulletRadius: 22,
      visualScale: 1.48,
      blastRadius: 208,
      knockX: 1460,
      knockY: -550,
      damagePct: 32,
      recoil: 460,
      shake: 0.78,
      hitstopMs: 44,
      platDmg: 125,
      ignites: true,
      color: "#f97316",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_fireball",
      blastVfx: "blast_rocket",
      weight: 15
    }),
    arcane: Object.freeze({
      id: "arcane",
      label: "星穹追踪魔导炮",
      short: "魔导炮",
      ammo: 12,
      maxAmmo: 12,
      cooldownMs: 260,
      kind: "arcane",
      speed: 560,
      homingAccel: 1120,
      lifetimeMs: 3350,
      bulletRadius: 18,
      visualScale: 1.28,
      blastRadius: 120,
      knockX: 840,
      knockY: -340,
      damagePct: 12,
      recoil: 115,
      shake: 0.28,
      hitstopMs: 14,
      platDmg: 38,
      color: "#c084fc",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_arcane",
      blastVfx: "blast_arcane",
      weight: 16
    }),
    grenade: Object.freeze({
      id: "grenade",
      label: "高爆弹跳手雷",
      short: "高爆手雷",
      ammo: 6,
      maxAmmo: 6,
      cooldownMs: 420,
      kind: "grenade",
      speed: 740,
      gravity: 1120,
      fuseMs: 960,
      bulletRadius: 14,
      visualScale: 1.35,
      blastRadius: 195,
      knockX: 1420,
      knockY: -520,
      damagePct: 28,
      recoil: 260,
      shake: 0.48,
      hitstopMs: 22,
      platDmg: 105,
      color: "#84cc16",
      muzzleVfx: "muzzle_pistol",
      projVfx: "",
      blastVfx: "blast_grenade",
      weight: 16
    })
  });

  const BUFFS = Object.freeze({
    star:   { id: "star",   label: "无敌金星", durationMs: 5500, color: "#facc15" },
    shield: { id: "shield", label: "能量护盾", charges: 3,       color: "#38bdf8" },
    power:  { id: "power",  label: "狂暴击飞", durationMs: 8000, color: "#fb7185" },
    smoke:  { id: "smoke",  label: "疾风烟幕", durationMs: 4500, color: "#cbd5e1" },
    life:   { id: "life",   label: "替身+1命", durationMs: 0,    color: "#4ade80" }
  });

  // 5 张围绕「大型动态机关 + 可破坏平台」构建的 1920×1080 超大悬空战场！（扩建 +44% 战斗空间！）
  // 即使所有可破坏桥/玻璃全部打碎，每张图都有移动渡船/缆车/定向弹射板 + 大型扫场机关，绝不卡死发呆！
  const MAPS = Object.freeze({
    sky_island: Object.freeze({
      id: "sky_island",
      name: "巨锤浮岛",
      badge: "⛓️ 巨锤浮岛",
      desc: "四座稳固浮岛 + 侧翼云桥 + 中心巨型大摆锤，超大空域混战",
      theme: "sky",
      platforms: Object.freeze([
        { id: "sky_base_l", x: 110,  y: 860, w: 430, h: 28, style: "stone", ice: false, destructible: false },
        { id: "sky_bridge", x: 540,  y: 860, w: 840, h: 24, style: "wood",  ice: false, destructible: true, maxHp: 80, material: "wood" },
        { id: "sky_base_r", x: 1380, y: 860, w: 430, h: 28, style: "stone", ice: false, destructible: false },
        { id: "sky_mid_l",  x: 180,  y: 650, w: 280, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 65, material: "wood" },
        { id: "sky_mid_r",  x: 1460, y: 650, w: 280, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 65, material: "wood" },
        { id: "sky_hi_l",   x: 120,  y: 440, w: 410, h: 24, style: "stone", ice: false, destructible: false },
        { id: "sky_mid_br", x: 530,  y: 440, w: 860, h: 20, style: "wood",  ice: false, destructible: true, maxHp: 62, material: "wood" },
        { id: "sky_hi_r",   x: 1390, y: 440, w: 410, h: 24, style: "stone", ice: false, destructible: false },
        { id: "sky_crown",  x: 770,  y: 225, w: 380, h: 20, style: "gold",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "sky_pad_l", x: 150,  y: 846, w: 84, h: 14, boostVy: -1020, boostVx: 260 },
        { id: "sky_pad_r", x: 1686, y: 846, w: 84, h: 14, boostVy: -1020, boostVx: -260 }
      ]),
      contraptions: Object.freeze([
        { id: "sky_pendulum", type: "pendulum", pivotX: 960, pivotY: 48, length: 650, radius: 52, maxAngle: 1.06, periodMs: 3600, phase: 0 },
        { id: "sky_ferry",    type: "moving_plat", x0: 560, y0: 660, x1: 1150, y1: 660, w: 210, h: 20, periodMs: 5200, phase: 0, style: "gold" }
      ]),
      barrels: Object.freeze([]),
      spawns: Object.freeze([
        { x: 290, y: 770 }, { x: 1590, y: 770 },
        { x: 290, y: 350 }, { x: 1590, y: 350 },
        { x: 730, y: 770 }, { x: 1150, y: 770 },
        { x: 940, y: 135 }, { x: 940, y: 350 }
      ]),
      crateAnchors: Object.freeze([
        { x: 325, y: 860 }, { x: 960, y: 860 }, { x: 1595, y: 860 },
        { x: 320, y: 650 }, { x: 1600, y: 650 },
        { x: 325, y: 440 }, { x: 960, y: 440 }, { x: 1595, y: 440 },
        { x: 960, y: 225 }
      ])
    }),

    frost_peak: Object.freeze({
      id: "frost_peak",
      name: "冰锯绝壁",
      badge: "❄️ 冰锯绝壁",
      desc: "双轨巡航寒冰巨锯扫荡大峡谷 + 冰筏渡船，龟缩必挨锯",
      theme: "frost",
      platforms: Object.freeze([
        { id: "fr_low_l",   x: 110,  y: 880, w: 430, h: 26, style: "ice", ice: true, destructible: false },
        { id: "fr_bridge",  x: 540,  y: 880, w: 840, h: 22, style: "ice", ice: true, destructible: true, maxHp: 60, material: "ice" },
        { id: "fr_low_r",   x: 1380, y: 880, w: 430, h: 26, style: "ice", ice: true, destructible: false },
        { id: "fr_mid_l",   x: 210,  y: 675, w: 270, h: 20, style: "ice", ice: true, destructible: true, maxHp: 52, material: "ice" },
        { id: "fr_mid_r",   x: 1440, y: 675, w: 270, h: 20, style: "ice", ice: true, destructible: true, maxHp: 52, material: "ice" },
        { id: "fr_side_l",  x: 90,   y: 475, w: 400, h: 24, style: "ice", ice: true, destructible: false },
        { id: "fr_mid_br",  x: 490,  y: 475, w: 940, h: 20, style: "ice", ice: true, destructible: true, maxHp: 54, material: "ice" },
        { id: "fr_side_r",  x: 1430, y: 475, w: 400, h: 24, style: "ice", ice: true, destructible: false },
        { id: "fr_top",     x: 640,  y: 265, w: 640, h: 22, style: "ice", ice: true, destructible: true, maxHp: 60, material: "ice" }
      ]),
      bouncePads: Object.freeze([
        { id: "fr_vent_l", x: 150,  y: 866, w: 84, h: 14, boostVy: -1040, boostVx: 360 },
        { id: "fr_vent_r", x: 1686, y: 866, w: 84, h: 14, boostVy: -1040, boostVx: -360 }
      ]),
      contraptions: Object.freeze([
        { id: "fr_saw_bot", type: "sawblade", x0: 190, y0: 856, x1: 1730, y1: 856, radius: 38, periodMs: 5800, phase: 0 },
        { id: "fr_saw_top", type: "sawblade", x0: 170, y0: 451, x1: 1750, y1: 451, radius: 36, periodMs: 5000, phase: 3.14159 },
        { id: "fr_raft",    type: "moving_plat", x0: 540, y0: 685, x1: 1170, y1: 685, w: 210, h: 20, periodMs: 4800, phase: 1.57, style: "ice" }
      ]),
      barrels: Object.freeze([]),
      spawns: Object.freeze([
        { x: 300, y: 790 }, { x: 1580, y: 790 },
        { x: 260, y: 385 }, { x: 1620, y: 385 },
        { x: 740, y: 790 }, { x: 1140, y: 790 },
        { x: 800, y: 175 }, { x: 1090, y: 175 }
      ]),
      crateAnchors: Object.freeze([
        { x: 325, y: 880 }, { x: 960, y: 880 }, { x: 1595, y: 880 },
        { x: 345, y: 675 }, { x: 1575, y: 675 },
        { x: 290, y: 475 }, { x: 960, y: 475 }, { x: 1630, y: 475 },
        { x: 960, y: 265 }
      ])
    }),

    mech_factory: Object.freeze({
      id: "mech_factory",
      name: "液压碾压厂",
      badge: "⚙️ 液压碾压厂",
      desc: "左右双巨型液压冲压锤交替砸地 + 中心升降货梯 + 高架天桥",
      theme: "mech",
      platforms: Object.freeze([
        { id: "mc_bay_l",    x: 90,   y: 885, w: 460, h: 28, style: "steel",  ice: false, destructible: false },
        { id: "mc_mid_br",   x: 550,  y: 885, w: 820, h: 22, style: "wood",   ice: false, destructible: true, maxHp: 70, material: "wood" },
        { id: "mc_bay_r",    x: 1370, y: 885, w: 460, h: 28, style: "steel",  ice: false, destructible: false },
        { id: "mc_cat_l",    x: 470,  y: 630, w: 300, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 75, material: "metal" },
        { id: "mc_cat_r",    x: 1150, y: 630, w: 300, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 75, material: "metal" },
        { id: "mc_top_l",    x: 150,  y: 390, w: 420, h: 24, style: "steel",  ice: false, destructible: false },
        { id: "mc_top_r",    x: 1350, y: 390, w: 420, h: 24, style: "steel",  ice: false, destructible: false },
        { id: "mc_overpass", x: 750,  y: 230, w: 420, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 70, material: "metal" }
      ]),
      bouncePads: Object.freeze([
        { id: "pad_l", x: 120,  y: 871, w: 88, h: 14, boostVy: -1080, boostVx: 240 },
        { id: "pad_r", x: 1712, y: 871, w: 88, h: 14, boostVy: -1080, boostVx: -240 }
      ]),
      contraptions: Object.freeze([
        { id: "mc_press_l", type: "crusher", x: 280,  w: 200, h: 130, topY: 615, bottomY: 755, periodMs: 4200, phase: 0.0 },
        { id: "mc_press_r", type: "crusher", x: 1440, w: 200, h: 130, topY: 615, bottomY: 755, periodMs: 4200, phase: 0.36 },
        { id: "mc_lift",    type: "moving_plat", x0: 855, y0: 845, x1: 855, y1: 310, w: 210, h: 22, periodMs: 5200, phase: 0, style: "hazard" },
        { id: "mc_shuttle", type: "moving_plat", x0: 540, y0: 550, x1: 1180, y1: 550, w: 200, h: 20, periodMs: 4600, phase: 1.2, style: "steel" }
      ]),
      barrels: Object.freeze([]),
      spawns: Object.freeze([
        { x: 360, y: 795 }, { x: 1520, y: 795 },
        { x: 340, y: 300 }, { x: 1540, y: 300 },
        { x: 600, y: 540 }, { x: 1280, y: 540 },
        { x: 760, y: 795 }, { x: 1120, y: 795 }
      ]),
      crateAnchors: Object.freeze([
        { x: 350, y: 885 }, { x: 960, y: 885 }, { x: 1570, y: 885 },
        { x: 620, y: 630 }, { x: 1300, y: 630 },
        { x: 360, y: 390 }, { x: 1560, y: 390 },
        { x: 960, y: 230 }
      ])
    }),

    lava_bridge: Object.freeze({
      id: "lava_bridge",
      name: "熔岩喷泉桥",
      badge: "🌋 熔岩喷泉桥",
      desc: "双巨型熔岩喷泉柱 + 往复铁索缆车 + 双翼玄武岩崖，超大纵深",
      theme: "lava",
      platforms: Object.freeze([
        { id: "lv_cliff_l", x: 70,   y: 840, w: 350, h: 30, style: "stone",     ice: false, destructible: false },
        { id: "lv_br_1",    x: 420,  y: 848, w: 360, h: 22, style: "wood",      ice: false, destructible: true, maxHp: 56, material: "wood" },
        { id: "lv_br_2",    x: 780,  y: 856, w: 360, h: 22, style: "wood",      ice: false, destructible: true, maxHp: 56, material: "wood" },
        { id: "lv_br_3",    x: 1140, y: 848, w: 360, h: 22, style: "wood",      ice: false, destructible: true, maxHp: 56, material: "wood" },
        { id: "lv_cliff_r", x: 1500, y: 840, w: 350, h: 30, style: "stone",     ice: false, destructible: false },
        { id: "lv_ruin_l",  x: 250,  y: 585, w: 370, h: 24, style: "stone",     ice: false, destructible: true, maxHp: 78, material: "stone" },
        { id: "lv_ruin_r",  x: 1300, y: 585, w: 370, h: 24, style: "stone",     ice: false, destructible: true, maxHp: 78, material: "stone" },
        { id: "lv_altar",   x: 720,  y: 380, w: 480, h: 24, style: "hazard",    ice: false, destructible: false },
        { id: "lv_wing_l",  x: 140,  y: 360, w: 250, h: 20, style: "lava_rock", ice: false, destructible: false },
        { id: "lv_wing_r",  x: 1530, y: 360, w: 250, h: 20, style: "lava_rock", ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "lv_vent_l", x: 115,  y: 826, w: 84, h: 14, boostVy: -1020, boostVx: 420 },
        { id: "lv_vent_r", x: 1721, y: 826, w: 84, h: 14, boostVy: -1020, boostVx: -420 }
      ]),
      contraptions: Object.freeze([
        { id: "lv_geyser_l", type: "geyser", x: 600,  baseY: 1080, maxH: 680, w: 104, periodMs: 4800, phase: 0.15 },
        { id: "lv_geyser_r", type: "geyser", x: 1320, baseY: 1080, maxH: 680, w: 104, periodMs: 4800, phase: 0.42 },
        { id: "lv_car_l",    type: "moving_plat", x0: 410,  y0: 710, x1: 790, y1: 500, w: 185, h: 20, periodMs: 4800, phase: 0, style: "steel" },
        { id: "lv_car_r",    type: "moving_plat", x0: 1325, y0: 710, x1: 945, y1: 500, w: 185, h: 20, periodMs: 4800, phase: 3.14159, style: "steel" }
      ]),
      barrels: Object.freeze([]),
      spawns: Object.freeze([
        { x: 230, y: 750 }, { x: 1650, y: 750 },
        { x: 420, y: 495 }, { x: 1460, y: 495 },
        { x: 840, y: 290 }, { x: 1050, y: 290 },
        { x: 740, y: 760 }, { x: 1140, y: 760 }
      ]),
      crateAnchors: Object.freeze([
        { x: 250, y: 840 }, { x: 960, y: 856 }, { x: 1670, y: 840 },
        { x: 435, y: 585 }, { x: 1485, y: 585 },
        { x: 960, y: 380 }, { x: 265, y: 360 }, { x: 1655, y: 360 }
      ])
    }),

    neon_tower: Object.freeze({
      id: "neon_tower",
      name: "霓虹死光塔",
      badge: "💎 霓虹死光塔",
      desc: "中心 360° 旋转双面死光炮 + 超大脆玻璃高塔 + 反重力弹射",
      theme: "neon",
      platforms: Object.freeze([
        { id: "nn_pad_l",   x: 90,   y: 900, w: 370, h: 26, style: "steel", ice: false, destructible: false },
        { id: "nn_g_bot",   x: 490,  y: 900, w: 940, h: 20, style: "glass", ice: false, destructible: true, maxHp: 46, material: "glass" },
        { id: "nn_pad_r",   x: 1460, y: 900, w: 370, h: 26, style: "steel", ice: false, destructible: false },
        { id: "nn_g_m1",    x: 200,  y: 690, w: 500, h: 18, style: "glass", ice: false, destructible: true, maxHp: 44, material: "glass" },
        { id: "nn_g_m2",    x: 1220, y: 690, w: 500, h: 18, style: "glass", ice: false, destructible: true, maxHp: 44, material: "glass" },
        { id: "nn_top_l",   x: 120,  y: 435, w: 380, h: 24, style: "steel", ice: false, destructible: false },
        { id: "nn_g_hi_c",  x: 530,  y: 435, w: 860, h: 18, style: "glass", ice: false, destructible: true, maxHp: 44, material: "glass" },
        { id: "nn_top_r",   x: 1420, y: 435, w: 380, h: 24, style: "steel", ice: false, destructible: false },
        { id: "nn_apex",    x: 780,  y: 225, w: 360, h: 20, style: "gold",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "nn_pad_bl", x: 130,  y: 886, w: 88, h: 14, boostVy: -1090, boostVx: 470 },
        { id: "nn_pad_br", x: 1702, y: 886, w: 88, h: 14, boostVy: -1090, boostVx: -470 }
      ]),
      contraptions: Object.freeze([
        { id: "nn_laser_core", type: "laser_spinner", cx: 960, cy: 590, length: 910, periodMs: 6800, cycleMs: 3600, activeRatio: 0.68, phase: 0.35 },
        { id: "nn_hover",      type: "moving_plat", x0: 530, y0: 805, x1: 1180, y1: 805, w: 210, h: 18, periodMs: 4600, phase: 0, style: "gold" }
      ]),
      barrels: Object.freeze([]),
      spawns: Object.freeze([
        { x: 270, y: 810 }, { x: 1620, y: 810 },
        { x: 290, y: 345 }, { x: 1590, y: 345 },
        { x: 430, y: 600 }, { x: 1450, y: 600 },
        { x: 945, y: 345 }, { x: 945, y: 135 }
      ]),
      crateAnchors: Object.freeze([
        { x: 280, y: 900 }, { x: 960, y: 900 }, { x: 1640, y: 900 },
        { x: 450, y: 690 }, { x: 1470, y: 690 },
        { x: 310, y: 435 }, { x: 960, y: 435 }, { x: 1610, y: 435 },
        { x: 960, y: 225 }
      ])
    })
  });

  const MAP_ORDER = Object.freeze(["sky_island", "frost_peak", "mech_factory", "lava_bridge", "neon_tower"]);

  // 15 套可选地图背景（10 张 AI 像素风 16:9 远景图 + 5 套经典程序化主题）
  const MAP_BACKGROUNDS = Object.freeze([
    { id: "bg_space_station",   name: "太空轨道站", badge: "🌌", theme: "neon",  file: "assets/gm-maps/bg/bg_space_station.jpg",   thumb: "assets/gm-maps/bg/bg_space_station_thumb.jpg" },
    { id: "bg_pirate_ship",     name: "海盗落日舰", badge: "🏴‍☠️", theme: "sky",   file: "assets/gm-maps/bg/bg_pirate_ship.jpg",     thumb: "assets/gm-maps/bg/bg_pirate_ship_thumb.jpg" },
    { id: "bg_cyber_market",    name: "赛博霓虹城", badge: "🌃", theme: "neon",  file: "assets/gm-maps/bg/bg_cyber_market.jpg",    thumb: "assets/gm-maps/bg/bg_cyber_market_thumb.jpg" },
    { id: "bg_sakura_pagoda",   name: "樱花竹林塔", badge: "🌸", theme: "sky",   file: "assets/gm-maps/bg/bg_sakura_pagoda.jpg",   thumb: "assets/gm-maps/bg/bg_sakura_pagoda_thumb.jpg" },
    { id: "bg_candy_cloud",     name: "糖果云王国", badge: "🍭", theme: "sky",   file: "assets/gm-maps/bg/bg_candy_cloud.jpg",     thumb: "assets/gm-maps/bg/bg_candy_cloud_thumb.jpg" },
    { id: "bg_atlantis_reef",   name: "深海亚特兰蒂斯", badge: "🐠", theme: "frost", file: "assets/gm-maps/bg/bg_atlantis_reef.jpg",   thumb: "assets/gm-maps/bg/bg_atlantis_reef_thumb.jpg" },
    { id: "bg_desert_pyramid",  name: "黄金金字塔", badge: "🏜️", theme: "lava",  file: "assets/gm-maps/bg/bg_desert_pyramid.jpg",  thumb: "assets/gm-maps/bg/bg_desert_pyramid_thumb.jpg" },
    { id: "bg_clockwork_tower", name: "蒸汽齿轮塔", badge: "🕰️", theme: "mech",  file: "assets/gm-maps/bg/bg_clockwork_tower.jpg", thumb: "assets/gm-maps/bg/bg_clockwork_tower_thumb.jpg" },
    { id: "bg_volcano_ruins",   name: "黑曜熔岩殿", badge: "🌋", theme: "lava",  file: "assets/gm-maps/bg/bg_volcano_ruins.jpg",   thumb: "assets/gm-maps/bg/bg_volcano_ruins_thumb.jpg" },
    { id: "bg_aurora_glacier",  name: "极光冰堡垒", badge: "❄️", theme: "frost", file: "assets/gm-maps/bg/bg_aurora_glacier.jpg",  thumb: "assets/gm-maps/bg/bg_aurora_glacier_thumb.jpg" },
    { id: "theme_sky",          name: "经典蓝天浮岛", badge: "☁️", theme: "sky",   file: "", thumb: "" },
    { id: "theme_frost",        name: "经典极地极光", badge: "🧊", theme: "frost", file: "", thumb: "" },
    { id: "theme_mech",         name: "经典蒸汽工厂", badge: "⚙️", theme: "mech",  file: "", thumb: "" },
    { id: "theme_lava",         name: "经典火山深渊", badge: "🔥", theme: "lava",  file: "", thumb: "" },
    { id: "theme_neon",         name: "经典赛博暗夜", badge: "💎", theme: "neon",  file: "", thumb: "" }
  ]);
  const MAP_BG_BY_ID = Object.freeze(Object.fromEntries(MAP_BACKGROUNDS.map((b) => [b.id, b])));

  // 12 种平台积木材质（每块均可自由勾选可破坏/滑冰！）
  const PLATFORM_STYLES = Object.freeze([
    { id: "stone",     name: "绿苔石砖", badge: "🌿", defaultDestructible: false, defaultIce: false, material: "stone", color: "#22c55e" },
    { id: "wood",      name: "实木浮桥", badge: "🪵", defaultDestructible: true,  defaultIce: false, material: "wood",  color: "#b45309" },
    { id: "ice",       name: "极地滑冰", badge: "❄️", defaultDestructible: false, defaultIce: true,  material: "ice",   color: "#38bdf8" },
    { id: "glass",     name: "赛博脆玻璃", badge: "💎", defaultDestructible: true,  defaultIce: false, material: "glass", color: "#67e8f9" },
    { id: "steel",     name: "工业钢板", badge: "⚙️", defaultDestructible: false, defaultIce: false, material: "metal", color: "#64748b" },
    { id: "hazard",    name: "警戒钢台", badge: "⚠️", defaultDestructible: false, defaultIce: false, material: "metal", color: "#f59e0b" },
    { id: "gold",      name: "黄金神殿", badge: "👑", defaultDestructible: false, defaultIce: false, material: "stone", color: "#fbbf24" },
    { id: "lava_rock", name: "火山玄武岩", badge: "🌋", defaultDestructible: false, defaultIce: false, material: "stone", color: "#ea580c" },
    { id: "candy",     name: "草莓奶油台", badge: "🍰", defaultDestructible: false, defaultIce: false, material: "wood",  color: "#f472b6" },
    { id: "space",     name: "太空钛合金", badge: "🚀", defaultDestructible: false, defaultIce: false, material: "metal", color: "#38bdf8" },
    { id: "bamboo",    name: "青翠竹筏", badge: "🎋", defaultDestructible: true,  defaultIce: false, material: "wood",  color: "#4ade80" },
    { id: "coral",     name: "深海珊瑚礁", badge: "🪸", defaultDestructible: false, defaultIce: false, material: "stone", color: "#2dd4bf" }
  ]);
  const PLATFORM_STYLE_BY_ID = Object.freeze(Object.fromEntries(PLATFORM_STYLES.map((s) => [s.id, s])));

  // 6 套 pixelfx 动态地图道具与互动机关精灵表（2 套互动 + 4 套氛围装饰）
  const MAP_PROP_DEFS = Object.freeze({
    prop_portal:   { id: "prop_portal",   label: "星门传送门", badge: "🌀", interactive: "portal",  file: "assets/gm-maps/props/prop_portal.png",   fps: 14, frames: 24, frameSize: [152, 116], columns: 5, pivot: [76, 106] },
    prop_updraft:  { id: "prop_updraft",  label: "反重力风道", badge: "💨", interactive: "updraft", file: "assets/gm-maps/props/prop_updraft.png",  fps: 14, frames: 24, frameSize: [96, 104],  columns: 6, pivot: [48, 92] },
    prop_torch:    { id: "prop_torch",    label: "像素火焰火把", badge: "🔥", interactive: "decor",   file: "assets/gm-maps/props/prop_torch.png",    fps: 12, frames: 20, frameSize: [72, 120],  columns: 6, pivot: [36, 94] },
    prop_crystal:  { id: "prop_crystal",  label: "悬浮魔导水晶", badge: "💎", interactive: "decor",   file: "assets/gm-maps/props/prop_crystal.png",  fps: 12, frames: 23, frameSize: [96, 100],  columns: 5, pivot: [48, 92] },
    prop_hologram: { id: "prop_hologram", label: "赛博全息投影", badge: "📡", interactive: "decor",   file: "assets/gm-maps/props/prop_hologram.png", fps: 12, frames: 24, frameSize: [112, 104], columns: 5, pivot: [56, 92] },
    prop_rune:     { id: "prop_rune",     label: "琥珀神殿符文", badge: "✨", interactive: "decor",   file: "assets/gm-maps/props/prop_rune.png",     fps: 12, frames: 24, frameSize: [64, 76],   columns: 6, pivot: [32, 68] }
  });

  const CUSTOM_MAP_LIMITS = Object.freeze({
    maxPlatforms: 40,
    maxBouncePads: 16,
    maxContraptions: 24,
    maxPortals: 10,
    maxUpdrafts: 10,
    maxProps: 32,
    maxSpawns: 8,
    maxCrateAnchors: 16
  });

  const customMapRegistry = new Map();

  function registerCustomMap(mapObj) {
    if (!mapObj || !mapObj.id) return null;
    customMapRegistry.set(String(mapObj.id), mapObj);
    return mapObj;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function getMap(mapId, overrideMap = null) {
    if (overrideMap && (!mapId || overrideMap.id === mapId)) return overrideMap;
    if (mapId && MAPS[mapId]) return MAPS[mapId];
    if (mapId && customMapRegistry.has(String(mapId))) return customMapRegistry.get(String(mapId));
    return MAPS.sky_island;
  }

  /**
   * 严格清洗并校验学生自制地图 / AI 生成地图 JSON（客户端编辑器与服务端存储共用！）
   * 保证坐标、数量、周期、速度全部在安全范围内，绝不出现卡服、越界或不可玩地图。
   */
  function sanitizeCustomMap(raw, opts = {}) {
    const errors = [];
    const warnings = [];
    if (!raw || typeof raw !== "object") {
      return { ok: false, errors: ["地图数据必须是 JSON 对象"], warnings, map: null };
    }

    const cleanText = (val, maxLen, fallback = "") => {
      const s = String(val ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
      return s || fallback;
    };

    const name = cleanText(raw.name, 18, "我的自制地图");
    const bgDef = MAP_BG_BY_ID[String(raw.bgId || "")] || MAP_BACKGROUNDS[0];
    const icon = cleanText(raw.icon, 4, bgDef.badge || "🗺️");
    const badge = cleanText(raw.badge, 24, `${icon} ${name}`);
    const desc = cleanText(raw.desc, 60, "同学自制创意对战地图");
    const id = cleanText(opts.forceId || raw.id, 64, "custom_draft");

    // 兼容旧版 1600×900 存量学生自制地图：自动等比平滑放大 1.2× 适配 1920×1080 超大战场！
    let scaleX = 1;
    let scaleY = 1;
    const explicitW = Number(raw.coordW || 0);
    const explicitH = Number(raw.coordH || 0);
    if (explicitW > 0 && explicitH > 0) {
      scaleX = WORLD.width / explicitW;
      scaleY = WORLD.height / explicitH;
    } else if (raw.isCustom === true) {
      scaleX = WORLD.width / 1600;
      scaleY = WORLD.height / 900;
    }
    const sx = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) * scaleX : fb * scaleX);
    const sy = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) * scaleY : fb * scaleY);
    const sAvg = (scaleX + scaleY) * 0.5;

    // 1. 平台列表（至少 1 块，最多 40 块）
    const rawPlats = Array.isArray(raw.platforms) ? raw.platforms : [];
    const platforms = [];
    for (let i = 0; i < Math.min(rawPlats.length, CUSTOM_MAP_LIMITS.maxPlatforms); i++) {
      const p = rawPlats[i];
      if (!p || typeof p !== "object") continue;
      const w = Math.round(clamp(sx(p.w, 180), 60, 1440));
      const h = Math.round(clamp(Number(p.h) || 22, 14, 48));
      const x = Math.round(clamp(sx(p.x, 0), 20, WORLD.width - w - 20));
      const y = Math.round(clamp(sy(p.y, 0), 110, WORLD.height - 60));
      const st = PLATFORM_STYLE_BY_ID[String(p.style || "stone")] || PLATFORM_STYLE_BY_ID.stone;
      const destructible = p.destructible === undefined ? st.defaultDestructible : Boolean(p.destructible);
      const ice = p.ice === undefined ? st.defaultIce : Boolean(p.ice);
      const maxHp = destructible ? Math.round(clamp(Number(p.maxHp) || 60, 25, 180)) : undefined;
      platforms.push({
        id: cleanText(p.id, 24, `cp_${i + 1}`),
        x, y, w, h,
        style: st.id,
        ice,
        destructible,
        ...(destructible ? { maxHp, material: st.material } : {})
      });
    }
    if (platforms.length === 0) {
      errors.push("地图至少需要放置 1 块平台，角色才能落脚！");
    }

    // 2. 弹跳板（最多 16 个）
    const rawPads = Array.isArray(raw.bouncePads) ? raw.bouncePads : [];
    const bouncePads = [];
    for (let i = 0; i < Math.min(rawPads.length, CUSTOM_MAP_LIMITS.maxBouncePads); i++) {
      const b = rawPads[i];
      if (!b || typeof b !== "object") continue;
      const w = Math.round(clamp(sx(b.w, 76), 48, 160));
      const h = 14;
      const x = Math.round(clamp(sx(b.x, 200), 30, WORLD.width - w - 30));
      const y = Math.round(clamp(sy(b.y, 660), 140, WORLD.height - 50));
      const boostVy = Math.round(clamp(Number(b.boostVy) || -1020, -1240, -620));
      const boostVx = Math.round(clamp(Number(b.boostVx) || 0, -560, 560));
      bouncePads.push({ id: cleanText(b.id, 24, `cb_${i + 1}`), x, y, w, h, boostVy, boostVx });
    }

    // 3. 大型动态机关（最多 24 个）
    const rawCts = Array.isArray(raw.contraptions) ? raw.contraptions : [];
    const contraptions = [];
    for (let i = 0; i < Math.min(rawCts.length, CUSTOM_MAP_LIMITS.maxContraptions); i++) {
      const c = rawCts[i];
      if (!c || typeof c !== "object") continue;
      const cid = cleanText(c.id, 24, `cc_${i + 1}`);
      if (c.type === "moving_plat") {
        const w = Math.round(clamp(sx(c.w, 180), 80, 420));
        const h = Math.round(clamp(Number(c.h) || 20, 14, 34));
        const st = PLATFORM_STYLE_BY_ID[String(c.style || "gold")] || PLATFORM_STYLE_BY_ID.gold;
        contraptions.push({
          id: cid, type: "moving_plat",
          x0: Math.round(clamp(sx(c.x0, 400), 40, WORLD.width - w - 40)),
          y0: Math.round(clamp(sy(c.y0, 520), 130, WORLD.height - 70)),
          x1: Math.round(clamp(sx(c.x1, 960), 40, WORLD.width - w - 40)),
          y1: Math.round(clamp(sy(c.y1, 520), 130, WORLD.height - 70)),
          w, h,
          periodMs: Math.round(clamp(Number(c.periodMs) || 4800, 1800, 12000)),
          phase: Number.isFinite(Number(c.phase)) ? Number(c.phase) : 0,
          style: st.id
        });
      } else if (c.type === "pendulum") {
        contraptions.push({
          id: cid, type: "pendulum",
          pivotX: Math.round(clamp(sx(c.pivotX, 800), 160, WORLD.width - 160)),
          pivotY: Math.round(clamp(sy(c.pivotY, 46), 20, 300)),
          length: Math.round(clamp((Number(c.length) || 480) * sAvg, 180, 740)),
          radius: Math.round(clamp(Number(c.radius) || 46, 26, 62)),
          maxAngle: clamp(Number(c.maxAngle) || 1.0, 0.45, 1.25),
          periodMs: Math.round(clamp(Number(c.periodMs) || 3600, 1800, 9000)),
          phase: Number.isFinite(Number(c.phase)) ? Number(c.phase) : 0
        });
      } else if (c.type === "sawblade") {
        contraptions.push({
          id: cid, type: "sawblade",
          x0: Math.round(clamp(sx(c.x0, 240), 80, WORLD.width - 80)),
          y0: Math.round(clamp(sy(c.y0, 660), 140, WORLD.height - 70)),
          x1: Math.round(clamp(sx(c.x1, 1360), 80, WORLD.width - 80)),
          y1: Math.round(clamp(sy(c.y1 !== undefined ? c.y1 : c.y0, 660), 140, WORLD.height - 70)),
          radius: Math.round(clamp(Number(c.radius) || 34, 22, 48)),
          periodMs: Math.round(clamp(Number(c.periodMs) || 5200, 2000, 10000)),
          phase: Number.isFinite(Number(c.phase)) ? Number(c.phase) : 0
        });
      } else if (c.type === "crusher") {
        const w = Math.round(clamp(sx(c.w, 160), 90, 260));
        const h = Math.round(clamp(Number(c.h) || 110, 70, 160));
        const topY = Math.round(clamp(sy(c.topY, 320), 90, 760));
        const bottomY = Math.round(clamp(sy(c.bottomY, (Number(c.topY) || 320) + 220), topY + 70, WORLD.height - h - 40));
        contraptions.push({
          id: cid, type: "crusher",
          x: Math.round(clamp(sx(c.x, 720), 60, WORLD.width - w - 60)),
          w, h, topY, bottomY,
          periodMs: Math.round(clamp(Number(c.periodMs) || 4200, 2400, 9000)),
          phase: Number.isFinite(Number(c.phase)) ? clamp(Number(c.phase), 0, 1) : 0
        });
      } else if (c.type === "geyser") {
        contraptions.push({
          id: cid, type: "geyser",
          x: Math.round(clamp(sx(c.x, 800), 90, WORLD.width - 90)),
          baseY: WORLD.height,
          maxH: Math.round(clamp((Number(c.maxH) || 560) * scaleY, 220, 880)),
          w: Math.round(clamp(sx(c.w, 88), 56, 140)),
          periodMs: Math.round(clamp(Number(c.periodMs) || 4800, 2400, 9000)),
          phase: Number.isFinite(Number(c.phase)) ? clamp(Number(c.phase), 0, 1) : 0.15
        });
      } else if (c.type === "laser_spinner") {
        contraptions.push({
          id: cid, type: "laser_spinner",
          cx: Math.round(clamp(sx(c.cx, 800), 180, WORLD.width - 180)),
          cy: Math.round(clamp(sy(c.cy, 450), 180, WORLD.height - 160)),
          length: Math.round(clamp((Number(c.length) || 680) * sAvg, 220, 980)),
          periodMs: Math.round(clamp(Number(c.periodMs) || 6800, 3000, 14000)),
          cycleMs: Math.round(clamp(Number(c.cycleMs) || 3600, 1800, 8000)),
          activeRatio: clamp(Number(c.activeRatio) || 0.65, 0.35, 0.85),
          phase: Number.isFinite(Number(c.phase)) ? Number(c.phase) : 0.3
        });
      } else if (c.type === "spikes") {
        const w = Math.round(clamp(sx(c.w, 120), 48, 320));
        contraptions.push({
          id: cid, type: "spikes",
          x: Math.round(clamp(sx(c.x, 740), 30, WORLD.width - w - 30)),
          y: Math.round(clamp(sy(c.y, 662), 120, WORLD.height - 40)),
          w, h: 18
        });
      } else if (c.type === "bumper") {
        contraptions.push({
          id: cid, type: "bumper",
          x: Math.round(clamp(sx(c.x, 800), 70, WORLD.width - 70)),
          y: Math.round(clamp(sy(c.y, 440), 110, WORLD.height - 80)),
          radius: Math.round(clamp(Number(c.radius) || 34, 22, 56)),
          power: Math.round(clamp(Number(c.power) || 1280, 820, 1650))
        });
      } else if (c.type === "tesla_coil") {
        contraptions.push({
          id: cid, type: "tesla_coil",
          x: Math.round(clamp(sx(c.x, 800), 70, WORLD.width - 70)),
          y: Math.round(clamp(sy(c.y, 680), 140, WORLD.height - 50)),
          radius: Math.round(clamp(Number(c.radius) || 140, 85, 240)),
          periodMs: Math.round(clamp(Number(c.periodMs) || 3600, 2000, 7500)),
          phase: Number.isFinite(Number(c.phase)) ? clamp(Number(c.phase), 0, 1) : 0.1
        });
      } else if (c.type === "flame_vent") {
        const dirRaw = String(c.dir || "right");
        const dir = (dirRaw === "left" || dirRaw === "up" || dirRaw === "right") ? dirRaw : "right";
        contraptions.push({
          id: cid, type: "flame_vent",
          x: Math.round(clamp(sx(c.x, 400), 50, WORLD.width - 50)),
          y: Math.round(clamp(sy(c.y, 540), 120, WORLD.height - 50)),
          dir,
          length: Math.round(clamp((Number(c.length) || 230) * sAvg, 120, 420)),
          periodMs: Math.round(clamp(Number(c.periodMs) || 3800, 2000, 7500)),
          phase: Number.isFinite(Number(c.phase)) ? clamp(Number(c.phase), 0, 1) : 0.2
        });
      }
    }

    // 4. 互动传送门（最多 10 个，>=2 个即可环形互传！）
    const rawPortals = Array.isArray(raw.portals) ? raw.portals : [];
    const portals = [];
    for (let i = 0; i < Math.min(rawPortals.length, CUSTOM_MAP_LIMITS.maxPortals); i++) {
      const pt = rawPortals[i];
      if (!pt || typeof pt !== "object") continue;
      portals.push({
        id: cleanText(pt.id, 24, `cpt_${i + 1}`),
        x: Math.round(clamp(sx(pt.x, 300), 70, WORLD.width - 70)),
        y: Math.round(clamp(sy(pt.y, 420), 130, WORLD.height - 70))
      });
    }
    if (portals.length === 1) {
      warnings.push("只放了 1 个传送门，需要至少 2 个才能互相传送！");
    }

    // 5. 互动上升气流风道（最多 10 个）
    const rawUpdrafts = Array.isArray(raw.updrafts) ? raw.updrafts : [];
    const updrafts = [];
    for (let i = 0; i < Math.min(rawUpdrafts.length, CUSTOM_MAP_LIMITS.maxUpdrafts); i++) {
      const u = rawUpdrafts[i];
      if (!u || typeof u !== "object") continue;
      updrafts.push({
        id: cleanText(u.id, 24, `cup_${i + 1}`),
        x: Math.round(clamp(sx(u.x, 800), 70, WORLD.width - 70)),
        y: Math.round(clamp(sy(u.y, 700), 220, WORLD.height - 40)),
        w: Math.round(clamp(sx(u.w, 88), 56, 160)),
        h: Math.round(clamp(sy(u.h, 260), 120, 620)),
        boostAccel: Math.round(clamp(Number(u.boostAccel) || 2850, 1800, 4200))
      });
    }

    // 6. 动态像素装饰（火把 / 悬浮冰晶 / 全息投影 / 琥珀符文，最多 32 个）
    const rawProps = Array.isArray(raw.props) ? raw.props : [];
    const props = [];
    for (let i = 0; i < Math.min(rawProps.length, CUSTOM_MAP_LIMITS.maxProps); i++) {
      const pr = rawProps[i];
      if (!pr || typeof pr !== "object") continue;
      const def = MAP_PROP_DEFS[String(pr.propId || "")];
      if (!def || def.interactive !== "decor") continue;
      props.push({
        id: cleanText(pr.id, 24, `cpr_${i + 1}`),
        propId: def.id,
        x: Math.round(clamp(sx(pr.x, 400), 40, WORLD.width - 40)),
        y: Math.round(clamp(sy(pr.y, 500), 90, WORLD.height - 40)),
        scale: clamp(Number(pr.scale) || 1, 0.65, 1.6)
      });
    }

    // 7. 出生点（不足 4 个自动根据现有平台安全补全，保证 4 人同屏绝不掉坑！）
    const rawSpawns = Array.isArray(raw.spawns) ? raw.spawns : [];
    const spawns = [];
    for (let i = 0; i < Math.min(rawSpawns.length, CUSTOM_MAP_LIMITS.maxSpawns); i++) {
      const sp = rawSpawns[i];
      if (!sp || typeof sp !== "object") continue;
      spawns.push({
        x: Math.round(clamp(sx(sp.x, 400), 60, WORLD.width - 60)),
        y: Math.round(clamp(sy(sp.y, 300), 80, WORLD.height - 140))
      });
    }
    if (spawns.length < 4 && platforms.length > 0) {
      if (spawns.length > 0) warnings.push(`出生点少于 4 个，已自动按平台位置补齐到 4 个`);
      const solidFirst = platforms.slice().sort((a, b) => Number(a.destructible) - Number(b.destructible) || b.w - a.w);
      let idx = 0;
      while (spawns.length < 4) {
        const pl = solidFirst[idx % solidFirst.length];
        const frac = [0.28, 0.72, 0.5, 0.2, 0.8][idx % 5];
        spawns.push({
          x: Math.round(clamp(pl.x + pl.w * frac - PHYSICS.playerW / 2, 60, WORLD.width - 60)),
          y: Math.round(clamp(pl.y - 84, 80, WORLD.height - 140))
        });
        idx += 1;
      }
    }

    // 8. 空投补给点（不足 3 个自动沿平台顶面补齐）
    const rawAnchors = Array.isArray(raw.crateAnchors) ? raw.crateAnchors : [];
    const crateAnchors = [];
    for (let i = 0; i < Math.min(rawAnchors.length, CUSTOM_MAP_LIMITS.maxCrateAnchors); i++) {
      const a = rawAnchors[i];
      if (!a || typeof a !== "object") continue;
      crateAnchors.push({
        x: Math.round(clamp(sx(a.x, 800), 70, WORLD.width - 70)),
        y: Math.round(clamp(sy(a.y, 500), 120, WORLD.height - 50))
      });
    }
    if (crateAnchors.length < 3 && platforms.length > 0) {
      for (let i = 0; i < platforms.length && crateAnchors.length < 4; i++) {
        const pl = platforms[i];
        crateAnchors.push({
          x: Math.round(pl.x + pl.w * 0.5),
          y: Math.round(pl.y)
        });
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors, warnings, map: null };
    }

    return {
      ok: true,
      errors: [],
      warnings,
      map: {
        id,
        name,
        icon,
        badge,
        desc,
        bgId: bgDef.id,
        bgFile: bgDef.file,
        bgThumb: bgDef.thumb,
        theme: bgDef.theme,
        isCustom: true,
        coordW: WORLD.width,
        coordH: WORLD.height,
        platforms,
        bouncePads,
        contraptions,
        portals,
        updrafts,
        props,
        barrels: [],
        spawns,
        crateAnchors
      }
    };
  }

  // 4 套开箱即用的学生制图 starter 模板（原生适配 1920×1080 大战场）
  const MAP_TEMPLATES = Object.freeze([
    {
      id: "tpl_space_portals",
      label: "🌌 太空星门双岛",
      map: {
        name: "星门轨道站",
        icon: "🌌",
        desc: "左右太空浮岛 + 双向星门瞬移 + 中心上升风道",
        bgId: "bg_space_station",
        coordW: 1920,
        coordH: 1080,
        platforms: [
          { id: "p1", x: 160, y: 840, w: 500, h: 24, style: "space", destructible: false },
          { id: "p2", x: 1260, y: 840, w: 500, h: 24, style: "space", destructible: false },
          { id: "p3", x: 660, y: 840, w: 600, h: 20, style: "glass", destructible: true, maxHp: 50 },
          { id: "p4", x: 300, y: 460, w: 380, h: 22, style: "space", destructible: false },
          { id: "p5", x: 1240, y: 460, w: 380, h: 22, style: "space", destructible: false },
          { id: "p6", x: 770, y: 280, w: 380, h: 20, style: "gold", destructible: false }
        ],
        bouncePads: [
          { id: "b1", x: 200, y: 826, w: 84, boostVy: -1040, boostVx: 240 },
          { id: "b2", x: 1636, y: 826, w: 84, boostVy: -1040, boostVx: -240 }
        ],
        contraptions: [
          { id: "c1", type: "moving_plat", x0: 640, y0: 630, x1: 1080, y1: 630, w: 200, h: 20, periodMs: 4600, style: "space" }
        ],
        portals: [
          { id: "pt1", x: 280, y: 456 },
          { id: "pt2", x: 1640, y: 456 }
        ],
        updrafts: [
          { id: "up1", x: 960, y: 836, w: 108, h: 430, boostAccel: 2950 }
        ],
        props: [
          { id: "pr1", propId: "prop_hologram", x: 960, y: 280, scale: 1.0 },
          { id: "pr2", propId: "prop_crystal", x: 490, y: 460, scale: 0.9 },
          { id: "pr3", propId: "prop_crystal", x: 1430, y: 460, scale: 0.9 }
        ],
        spawns: [
          { x: 340, y: 740 }, { x: 1540, y: 740 }, { x: 450, y: 370 }, { x: 1420, y: 370 }
        ],
        crateAnchors: [
          { x: 410, y: 840 }, { x: 960, y: 280 }, { x: 1510, y: 840 }, { x: 960, y: 840 }
        ]
      }
    },
    {
      id: "tpl_sakura_tower",
      label: "🌸 樱花竹桥大乱斗",
      map: {
        name: "樱花竹影桥",
        icon: "🌸",
        desc: "脆竹浮桥随时崩塌 + 中心巨锤 + 古塔火把",
        bgId: "bg_sakura_pagoda",
        coordW: 1920,
        coordH: 1080,
        platforms: [
          { id: "p1", x: 150, y: 860, w: 420, h: 24, style: "stone", destructible: false },
          { id: "p2", x: 570, y: 860, w: 780, h: 20, style: "bamboo", destructible: true, maxHp: 56 },
          { id: "p3", x: 1350, y: 860, w: 420, h: 24, style: "stone", destructible: false },
          { id: "p4", x: 250, y: 540, w: 360, h: 20, style: "bamboo", destructible: true, maxHp: 56 },
          { id: "p5", x: 1310, y: 540, w: 360, h: 20, style: "bamboo", destructible: true, maxHp: 56 },
          { id: "p6", x: 770, y: 330, w: 380, h: 22, style: "gold", destructible: false }
        ],
        bouncePads: [
          { id: "b1", x: 200, y: 846, w: 84, boostVy: -1040, boostVx: 250 },
          { id: "b2", x: 1636, y: 846, w: 84, boostVy: -1040, boostVx: -250 }
        ],
        contraptions: [
          { id: "c1", type: "pendulum", pivotX: 960, pivotY: 50, length: 570, radius: 46, maxAngle: 1.0, periodMs: 3800 },
          { id: "c2", type: "moving_plat", x0: 610, y0: 680, x1: 1110, y1: 680, w: 200, h: 20, periodMs: 4800, style: "wood" }
        ],
        portals: [],
        updrafts: [],
        props: [
          { id: "pr1", propId: "prop_torch", x: 260, y: 860, scale: 1.0 },
          { id: "pr2", propId: "prop_torch", x: 1660, y: 860, scale: 1.0 },
          { id: "pr3", propId: "prop_rune", x: 960, y: 330, scale: 1.05 }
        ],
        spawns: [
          { x: 310, y: 760 }, { x: 1560, y: 760 }, { x: 400, y: 450 }, { x: 1470, y: 450 }
        ],
        crateAnchors: [
          { x: 360, y: 860 }, { x: 960, y: 860 }, { x: 1560, y: 860 }, { x: 960, y: 330 }
        ]
      }
    },
    {
      id: "tpl_candy_blank",
      label: "🍭 糖果空白起点",
      map: {
        name: "糖果云端台",
        icon: "🍭",
        desc: "简洁三台起点，尽情发挥你的创意摆放机关！",
        bgId: "bg_candy_cloud",
        coordW: 1920,
        coordH: 1080,
        platforms: [
          { id: "p1", x: 240, y: 830, w: 560, h: 26, style: "candy", destructible: false },
          { id: "p2", x: 1120, y: 830, w: 560, h: 26, style: "candy", destructible: false },
          { id: "p3", x: 700, y: 550, w: 520, h: 24, style: "candy", destructible: false }
        ],
        bouncePads: [],
        contraptions: [],
        portals: [],
        updrafts: [],
        props: [
          { id: "pr1", propId: "prop_crystal", x: 960, y: 550, scale: 1.0 }
        ],
        spawns: [
          { x: 400, y: 730 }, { x: 1460, y: 730 }, { x: 820, y: 460 }, { x: 1060, y: 460 }
        ],
        crateAnchors: [
          { x: 520, y: 830 }, { x: 960, y: 550 }, { x: 1400, y: 830 }
        ]
      }
    },
    {
      id: "tpl_trap_park",
      label: "⚡ 陷阱狂欢乐园",
      map: {
        name: "齿轮陷阱乐园",
        icon: "⚡",
        desc: "弹力碰碰球 + 伸缩钢刺 + 高压电弧塔 + 烈焰喷口全套齐发！",
        bgId: "bg_clockwork_tower",
        coordW: 1920,
        coordH: 1080,
        platforms: [
          { id: "p1", x: 160, y: 860, w: 500, h: 24, style: "hazard", destructible: false },
          { id: "p2", x: 1260, y: 860, w: 500, h: 24, style: "hazard", destructible: false },
          { id: "p3", x: 680, y: 860, w: 560, h: 22, style: "wood", destructible: true, maxHp: 60 },
          { id: "p4", x: 280, y: 530, w: 380, h: 22, style: "steel", destructible: false },
          { id: "p5", x: 1260, y: 530, w: 380, h: 22, style: "steel", destructible: false },
          { id: "p6", x: 770, y: 310, w: 380, h: 22, style: "gold", destructible: false }
        ],
        bouncePads: [
          { id: "b1", x: 200, y: 846, w: 84, boostVy: -1040, boostVx: 260 },
          { id: "b2", x: 1636, y: 846, w: 84, boostVy: -1040, boostVx: -260 }
        ],
        contraptions: [
          { id: "c_sp1", type: "spikes", x: 750, y: 842, w: 140, h: 18 },
          { id: "c_sp2", type: "spikes", x: 1020, y: 842, w: 140, h: 18 },
          { id: "c_bm1", type: "bumper", x: 740, y: 570, radius: 36, power: 1320 },
          { id: "c_bm2", type: "bumper", x: 1180, y: 570, radius: 36, power: 1320 },
          { id: "c_tc1", type: "tesla_coil", x: 960, y: 310, radius: 155, periodMs: 3600, phase: 0.1 },
          { id: "c_fv1", type: "flame_vent", x: 300, y: 510, dir: "right", length: 260, periodMs: 3800, phase: 0.0 },
          { id: "c_fv2", type: "flame_vent", x: 1620, y: 510, dir: "left", length: 260, periodMs: 3800, phase: 0.5 },
          { id: "c_sw1", type: "sawblade", x0: 300, y0: 690, x1: 1620, y1: 690, radius: 34, periodMs: 5200 }
        ],
        portals: [
          { id: "pt1", x: 210, y: 526 },
          { id: "pt2", x: 1710, y: 526 }
        ],
        updrafts: [],
        props: [
          { id: "pr1", propId: "prop_torch", x: 460, y: 860, scale: 1.0 },
          { id: "pr2", propId: "prop_torch", x: 1460, y: 860, scale: 1.0 }
        ],
        spawns: [
          { x: 350, y: 760 }, { x: 1520, y: 760 }, { x: 450, y: 440 }, { x: 1420, y: 440 }
        ],
        crateAnchors: [
          { x: 410, y: 860 }, { x: 960, y: 310 }, { x: 1510, y: 860 }, { x: 960, y: 860 }
        ]
      }
    }
  ]);

  function buildAiMapPrompt() {
    const bgIds = MAP_BACKGROUNDS.map((b) => `"${b.id}"(${b.name})`).join("、");
    const platStyles = PLATFORM_STYLES.map((s) => `"${s.id}"(${s.name})`).join("、");
    return [
      "请帮我设计一张《混乱大枪战》自制 2D 平台对战地图，并严格只输出纯 JSON（不要 markdown 代码块以外的多余解释）。",
      "坐标系：宽 1920 × 高 1080（左上角 0,0；右下角 1920,1080；掉出边缘即 KO；请带上 \"coordW\": 1920, \"coordH\": 1080）。",
      `1. 背景 bgId 可选：${bgIds}`,
      `2. 平台 style 可选：${platStyles}`,
      "   每块平台格式：{ \"x\": 160, \"y\": 840, \"w\": 420, \"h\": 24, \"style\": \"space\", \"destructible\": false, \"ice\": false, \"maxHp\": 60 }",
      "   （建议至少留 2 块不可破坏平台作为落脚点，平台总计 4~14 块，y 在 200~920 之间）",
      "3. 弹跳板 bouncePads（最多 16 个）：{ \"x\": 200, \"y\": 826, \"w\": 84, \"boostVy\": -1040, \"boostVx\": 250 }",
      "4. 动态机关与陷阱 contraptions（最多 24 个！伤害陷阱开局 10 秒后激活）：",
      "   - 伸缩钢刺排：{ \"type\": \"spikes\", \"x\": 760, \"y\": 822, \"w\": 140, \"h\": 18 }",
      "   - 弹力碰碰球：{ \"type\": \"bumper\", \"x\": 960, \"y\": 540, \"radius\": 36, \"power\": 1320 }",
      "   - 高压电弧塔：{ \"type\": \"tesla_coil\", \"x\": 960, \"y\": 840, \"radius\": 155, \"periodMs\": 3600 }",
      "   - 烈焰喷火口：{ \"type\": \"flame_vent\", \"x\": 300, \"y\": 510, \"dir\": \"right\"(\"left\"/\"up\"), \"length\": 260, \"periodMs\": 3800 }",
      "   - 移动渡船：{ \"type\": \"moving_plat\", \"x0\": 580, \"y0\": 630, \"x1\": 1140, \"y1\": 630, \"w\": 200, \"h\": 20, \"periodMs\": 4600, \"style\": \"gold\" }",
      "   - 大摆锤：{ \"type\": \"pendulum\", \"pivotX\": 960, \"pivotY\": 50, \"length\": 580, \"radius\": 48, \"maxAngle\": 1.0, \"periodMs\": 3600 }",
      "   - 轨道巨锯：{ \"type\": \"sawblade\", \"x0\": 220, \"y0\": 820, \"x1\": 1700, \"y1\": 820, \"radius\": 36, \"periodMs\": 5400 }",
      "   - 液压冲压锤：{ \"type\": \"crusher\", \"x\": 300, \"w\": 190, \"h\": 125, \"topY\": 540, \"bottomY\": 730, \"periodMs\": 4200, \"phase\": 0 }",
      "   - 熔岩喷泉：{ \"type\": \"geyser\", \"x\": 600, \"maxH\": 660, \"w\": 100, \"periodMs\": 4800, \"phase\": 0.2 }",
      "   - 旋转死光炮：{ \"type\": \"laser_spinner\", \"cx\": 960, \"cy\": 560, \"length\": 860, \"periodMs\": 6800, \"cycleMs\": 3600 }",
      "5. 双向传送门 portals（放 2~10 个自动串联互传）：{ \"x\": 280, \"y\": 460 }",
      "6. 上升风道 updrafts（放 0~10 个，自动托举角色起飞）：{ \"x\": 960, \"y\": 840, \"w\": 108, \"h\": 420, \"boostAccel\": 2950 }",
      "7. 动态像素装饰 props（propId 可选 \"prop_torch\"火把、\"prop_crystal\"冰晶、\"prop_hologram\"全息投影、\"prop_rune\"琥珀符文）：{ \"propId\": \"prop_torch\", \"x\": 340, \"y\": 840, \"scale\": 1.0 }",
      "8. 出生点 spawns（放 4~8 个在平台上方约 90px 处）与空投点 crateAnchors（放 3~8 个在平台顶面 y 处）。",
      "请发挥创意，把地图名字(name ≤14字)、图标(icon)、简介(desc ≤40字)和关卡地形机关设计得有趣又平衡！"
    ].join("\n");
  }

  function getWeapon(weaponId) {
    return WEAPONS[weaponId] || WEAPONS.pistol;
  }

  /**
   * 任天堂明星大乱斗式百分比击飞倍率：
   * 0% -> 0.85× | 50% -> 1.35× | 100% -> 1.92× | 150% -> 2.55× | 200%+ -> 最高 3.4×
   */
  function computeSmashKnockbackMult(damagePct) {
    const pct = clamp(Number(damagePct) || 0, 0, PHYSICS.maxDamagePct || 999);
    const ratio = pct / 100;
    return clamp(0.85 + ratio * 0.92 + Math.pow(ratio, 1.45) * 0.15, 0.85, 3.4);
  }

  function getSmashPctColor(damagePct) {
    const pct = Math.max(0, Number(damagePct) || 0);
    if (pct >= 160) return "#ef4444";
    if (pct >= 110) return "#f97316";
    if (pct >= 65)  return "#facc15";
    if (pct >= 30)  return "#fef08a";
    return "#f8fafc";
  }

  function approach(current, target, delta) {
    if (current < target) return Math.min(target, current + delta);
    if (current > target) return Math.max(target, current - delta);
    return target;
  }

  /**
   * 完整 360° 反向冲击力（后坐力推进）：客户端 0ms 本地预测与服务端权威完全一致！
   * 朝下开火时严格沿反方向 (-cos θ, -sin θ) 产生向上喷射浮空，支持重武器掉崖自救！
   */
  function apply2DRecoil(player, aimAngle, recoil) {
    if (!player || !recoil) return;
    const ang = Number.isFinite(aimAngle) ? aimAngle : (player.facing >= 0 ? 0 : Math.PI);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    // 水平反向推力
    player.kvx = clamp((player.kvx || 0) - cosA * recoil, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
    // 垂直反向推力：朝下开火 (sinA > 0) 产生强力向上托举喷射；空中朝上开火产生下压反冲！
    if (sinA > 0.12) {
      const upPush = sinA * recoil * 0.96;
      if (!player.grounded || upPush >= 150) {
        const baseVy = Math.min(player.vy || 0, 140);
        player.vy = Math.max(PHYSICS.maxRecoilUpVy, baseVy - upPush);
        if (upPush >= 150) {
          player.grounded = false;
          player.onIce = false;
          player.ridingPlatId = "";
        }
      }
    } else if (sinA < -0.18 && !player.grounded) {
      player.vy = Math.min(PHYSICS.maxFallSpeed, (player.vy || 0) - sinA * recoil * 0.55);
    } else if (!player.grounded && recoil >= 240) {
      // 纯水平重武器在空中仍有轻微托举保持火柴人手感
      player.vy = Math.min(player.vy || 0, Math.max(-320, (player.vy || 0) - Math.min(90, recoil * 0.18)));
    }
  }

  /**
   * 确定性计算当前地图所有大型动态机关的瞬时几何状态（客户端 60Hz 与服务端 30Hz 零误差同步，零额外带宽！）
   * 规则：移动渡船/缆车/货梯开局 0s 即运转；所有伤害性大机关延迟 10 秒触发（0~7s 休眠锁死、7~10s 红灯充能抖动、10s 破锁丝滑启动）！
   */
  function computeMapContraptions(map, elapsedMs = 0, suddenDeath = false) {
    const rawMs = Math.max(0, Number(elapsedMs) || 0);
    const delayMs = PHYSICS.trapDelayMs || 10000;
    const warnStartMs = Math.max(0, delayMs - (PHYSICS.trapWarnMs || 3000));
    const trapsActive = rawMs >= delayMs;
    const trapPhase = trapsActive ? "active" : (rawMs >= warnStartMs ? "arming" : "dormant");
    const armProgress = trapPhase === "arming" ? clamp((rawMs - warnStartMs) / Math.max(1, delayMs - warnStartMs), 0, 1) : (trapsActive ? 1 : 0);

    const out = {
      trapPhase,
      trapsActive,
      trapCountdownMs: Math.max(0, delayMs - rawMs),
      armProgress,
      movingPlats: [],
      pendulums: [],
      sawblades: [],
      crushers: [],
      geysers: [],
      lasers: [],
      spikes: [],
      bumpers: [],
      teslaCoils: [],
      flameVents: [],
      lavaTideY: WORLD.height + 120
    };
    // 狂暴加时（40s 后）所有机关提速 1.38 倍，且底部高能熔岩浪潮缓慢抬升！
    const speedMult = suddenDeath ? 1.38 : 1.0;
    const tMs = rawMs * speedMult;
    const hazardT = Math.max(0, rawMs - delayMs) * speedMult;
    const TAU = Math.PI * 2;

    if (suddenDeath) {
      const sdSec = Math.max(0, (rawMs - 40000) / 1000);
      out.lavaTideY = Math.round(WORLD.height + 24 - clamp(sdSec * 12.5, 0, 340));
    }

    const list = (map && map.contraptions) || [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.type === "moving_plat") {
        // 移动渡船 / 缆车 / 货梯开局即运转，确保跨地形顺畅
        const period = Math.max(800, c.periodMs || 4800);
        const omega = TAU / (period / 1000);
        const ang = (tMs / 1000) * omega + (c.phase || 0);
        const s = 0.5 - 0.5 * Math.cos(ang);
        const dsdt = 0.5 * Math.sin(ang) * omega * speedMult;
        const x = c.x0 + (c.x1 - c.x0) * s;
        const y = c.y0 + (c.y1 - c.y0) * s;
        const vx = (c.x1 - c.x0) * dsdt;
        const vy = (c.y1 - c.y0) * dsdt;
        out.movingPlats.push({
          id: c.id,
          x, y, vx, vy,
          w: c.w, h: c.h,
          style: c.style || "steel",
          ice: c.style === "ice",
          destructible: false,
          isMoving: true
        });
      } else if (c.type === "pendulum") {
        // 0~10s 高挂锁在侧边顶锁（theta = maxA），第 10s 破锁从静止平滑呼啸摆出（零瞬移！）
        const period = Math.max(1200, c.periodMs || 3600);
        const omega = TAU / (period / 1000);
        const maxA = c.maxAngle || 1.05;
        let theta = maxA;
        let dThetaDt = 0;
        if (trapsActive) {
          const angPhase = (hazardT / 1000) * omega + (c.phase || 0);
          theta = Math.cos(angPhase) * maxA;
          dThetaDt = -Math.sin(angPhase) * maxA * omega * speedMult;
        } else if (trapPhase === "arming") {
          theta = maxA + Math.sin(rawMs * 0.065) * 0.032 * armProgress;
        }
        const bx = c.pivotX + Math.sin(theta) * c.length;
        const by = c.pivotY + Math.cos(theta) * c.length;
        const bvx = Math.cos(theta) * c.length * dThetaDt;
        const bvy = -Math.sin(theta) * c.length * dThetaDt;
        out.pendulums.push({
          id: c.id,
          pivotX: c.pivotX,
          pivotY: c.pivotY,
          length: c.length,
          radius: c.radius || 44,
          theta,
          bx, by, bvx, bvy,
          active: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "sawblade") {
        // 0~10s 停泊在钢轨末端舱盖内，7~10s 原地预热加速飞火星，第 10s 平滑冲出横扫！
        const period = Math.max(1200, c.periodMs || 5200);
        const omega = TAU / (period / 1000);
        const ang = (hazardT / 1000) * omega + (c.phase || 0);
        const s = 0.5 - 0.5 * Math.cos(ang);
        const dsdt = trapsActive ? 0.5 * Math.sin(ang) * omega * speedMult : 0;
        const x = c.x0 + (c.x1 - c.x0) * s;
        const y = c.y0 + (c.y1 - c.y0) * s;
        const spin = trapsActive
          ? (hazardT / 1000) * 16 + 10
          : (trapPhase === "arming" ? ((rawMs - warnStartMs) / 1000) * (4 + armProgress * 12) : 0);
        out.sawblades.push({
          id: c.id,
          x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1,
          x, y,
          vx: (c.x1 - c.x0) * dsdt,
          vy: (c.y1 - c.y0) * dsdt,
          radius: c.radius || 32,
          spin,
          active: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "crusher") {
        const period = Math.max(1800, c.periodMs || 4200);
        let y = c.topY;
        let warning = false;
        let slamming = false;
        let atBottom = false;
        let justSlammed = false;
        if (trapsActive) {
          const u = ((hazardT / period) + (c.phase || 0)) % 1;
          if (u < 0.44) {
            y = c.topY;
          } else if (u < 0.62) {
            warning = true;
            y = c.topY + Math.sin(u * 140) * 4;
          } else if (u < 0.72) {
            slamming = true;
            const k = (u - 0.62) / 0.10;
            y = c.topY + (c.bottomY - c.topY) * (k * k);
          } else if (u < 0.84) {
            atBottom = true;
            justSlammed = u < 0.745;
            y = c.bottomY;
          } else {
            const k = (u - 0.84) / 0.16;
            y = c.bottomY + (c.topY - c.bottomY) * k;
          }
        } else if (trapPhase === "arming") {
          y = c.topY + Math.sin(rawMs * 0.08) * 3 * armProgress;
        }
        out.crushers.push({
          id: c.id,
          x: c.x, y, w: c.w, h: c.h,
          topY: c.topY, bottomY: c.bottomY,
          warning, slamming, atBottom, justSlammed,
          active: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "geyser") {
        const period = Math.max(2000, c.periodMs || 4800);
        let warning = false;
        let active = false;
        let curH = 0;
        if (trapsActive) {
          const u = ((hazardT / period) + (c.phase || 0)) % 1;
          if (u >= 0.48 && u < 0.66) {
            warning = true;
            curH = 26 + Math.sin(u * 90) * 8;
          } else if (u >= 0.66 && u < 0.90) {
            active = true;
            const rise = clamp((u - 0.66) / 0.06, 0, 1);
            curH = c.maxH * rise;
          } else if (u >= 0.90) {
            active = true;
            const fall = 1 - (u - 0.90) / 0.10;
            curH = c.maxH * fall;
          }
        } else if (trapPhase === "arming") {
          warning = true;
          curH = 12 + armProgress * 22 + Math.sin(rawMs * 0.05) * 4;
        }
        out.geysers.push({
          id: c.id,
          x: c.x, baseY: c.baseY, w: c.w, maxH: c.maxH,
          warning, active, curH,
          topY: c.baseY - curH,
          unlocked: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "laser_spinner") {
        const period = Math.max(2500, c.periodMs || 6800);
        const cycle = Math.max(1500, c.cycleMs || 3600);
        const angle = trapsActive ? ((hazardT / period) * TAU + (c.phase || 0)) : (c.phase || 0);
        const cu = (hazardT % cycle) / cycle;
        const activeRatio = c.activeRatio || 0.68;
        const active = trapsActive && cu < activeRatio;
        const warning = trapsActive
          ? (!active && cu >= activeRatio + (1 - activeRatio) * 0.45)
          : (trapPhase === "arming");
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const len = c.length || 740;
        out.lasers.push({
          id: c.id,
          cx: c.cx, cy: c.cy,
          length: len,
          angle,
          active,
          warning,
          unlocked: trapsActive,
          arming: trapPhase === "arming",
          armProgress,
          beams: [
            { x1: c.cx, y1: c.cy, x2: c.cx + cosA * len, y2: c.cy + sinA * len },
            { x1: c.cx, y1: c.cy, x2: c.cx - cosA * len, y2: c.cy - sinA * len }
          ]
        });
      } else if (c.type === "spikes") {
        // 伸缩钢刺排：0~7s 潜伏缩回金属槽，7~10s 探头闪烁充能，10s 完全伸出！
        const extend = trapsActive ? 1 : (trapPhase === "arming" ? 0.25 + armProgress * 0.45 : 0.14);
        out.spikes.push({
          id: c.id,
          x: c.x, y: c.y, w: c.w || 120, h: c.h || 18,
          extend,
          active: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "bumper") {
        // 弹力星形碰碰球：10s 激活后 360° 弹珠式暴反弹，连续弹跳趣味拉满！
        const pulse = trapsActive ? (0.5 + 0.5 * Math.sin(rawMs / 130 + i)) : 0;
        out.bumpers.push({
          id: c.id,
          x: c.x, y: c.y,
          radius: c.radius || 34,
          power: c.power || 1280,
          pulse,
          active: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "tesla_coil") {
        // 高压电弧塔：10s 后周期性充能 -> 释放 360° EMP 环形电弧！
        const period = Math.max(1800, c.periodMs || 3600);
        let warning = false;
        let active = false;
        let charge = 0;
        if (trapsActive) {
          const u = ((hazardT / period) + (c.phase || 0)) % 1;
          if (u >= 0.48 && u < 0.72) {
            warning = true;
            charge = (u - 0.48) / 0.24;
          } else if (u >= 0.72 && u < 0.94) {
            active = true;
            charge = 1;
          }
        } else if (trapPhase === "arming") {
          warning = true;
          charge = armProgress * 0.7;
        }
        out.teslaCoils.push({
          id: c.id,
          x: c.x, y: c.y,
          radius: c.radius || 135,
          warning, active, charge,
          unlocked: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      } else if (c.type === "flame_vent") {
        // 烈焰喷火口：向左 / 向右 / 向上周期喷射炽热火柱，点燃并击退路过对手！
        const period = Math.max(1800, c.periodMs || 3800);
        const dir = c.dir || "right";
        const maxLen = c.length || 230;
        let warning = false;
        let active = false;
        let curLen = 0;
        if (trapsActive) {
          const u = ((hazardT / period) + (c.phase || 0)) % 1;
          if (u >= 0.44 && u < 0.62) {
            warning = true;
            curLen = 28 + Math.sin(u * 90) * 8;
          } else if (u >= 0.62 && u < 0.90) {
            active = true;
            const k = clamp((u - 0.62) / 0.06, 0, 1);
            curLen = maxLen * k;
          } else if (u >= 0.90) {
            active = true;
            curLen = maxLen * (1 - (u - 0.90) / 0.10);
          }
        } else if (trapPhase === "arming") {
          warning = true;
          curLen = 14 + armProgress * 22;
        }
        out.flameVents.push({
          id: c.id,
          x: c.x, y: c.y, dir,
          length: maxLen,
          curLen,
          warning, active,
          unlocked: trapsActive,
          arming: trapPhase === "arming",
          armProgress
        });
      }
    }
    return out;
  }

  /**
   * 确定性角色平台物理步进（客户端 60/120Hz 与服务端 30Hz 共用）。
   * 支持 brokenPlatIds（已破碎的可破坏平台集合）、contraptions.movingPlats（移动云梯/缆车/升降梯）
   * 与火柴人大乱斗式高速砸台弹跳！
   * 返回事件：{ jumped, doubleJumped, landed, bounced, droppedThrough, slammed }
   */
  function stepFighterPhysics(p, input, map, dt, brokenPlatIds = null, contraptions = null) {
    const events = {
      jumped: false,
      doubleJumped: false,
      landed: false,
      bounced: false,
      droppedThrough: false,
      landImpactVy: 0,
      slammed: null,
      inUpdraft: false,
      teleported: null
    };
    const safeDt = clamp(Number(dt) || 0, 0, 0.05);
    if (safeDt <= 0) return events;

    const dtMs = safeDt * 1000;
    const platforms = map.platforms || [];
    const movingPlats = (contraptions && contraptions.movingPlats) || [];
    const bouncePads = map.bouncePads || [];
    const updrafts = map.updrafts || [];
    const portals = map.portals || [];
    p.portalCdMs = Math.max(0, (p.portalCdMs || 0) - dtMs);

    // 若上一帧正站在移动云梯/缆车上，先平滑随载体平移（绝不滑脚）
    if (p.grounded && p.ridingPlatId && movingPlats.length > 0) {
      for (let i = 0; i < movingPlats.length; i++) {
        const mp = movingPlats[i];
        if (mp.id === p.ridingPlatId) {
          p.x += (mp.vx || 0) * safeDt;
          p.y = mp.y - PHYSICS.playerH;
          break;
        }
      }
    }

    p.coyoteMs = Math.max(0, (p.coyoteMs || 0) - dtMs);
    p.jumpBufferMs = Math.max(0, (p.jumpBufferMs || 0) - dtMs);
    p.dropThroughMs = Math.max(0, (p.dropThroughMs || 0) - dtMs);
    p.stunMs = Math.max(0, (p.stunMs || 0) - dtMs);

    const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (move !== 0) {
      p.facing = move;
    }

    const jumpJustPressed = Boolean(input.jumpPressed || (input.jump && !p.prevJumpHeld));
    const jumpJustReleased = Boolean(!input.jump && p.prevJumpHeld);
    const downJustPressed = Boolean(input.downPressed || (input.down && !p.prevDownHeld));

    if (jumpJustPressed) {
      p.jumpBufferMs = PHYSICS.jumpBufferMs;
    }

    // 1. 下穿单向平台 (按 S / ↓)
    if (p.grounded && (downJustPressed || (input.down && p.dropThroughMs <= 0 && !p.prevDownHeld))) {
      p.grounded = false;
      p.onIce = false;
      p.coyoteMs = 0;
      p.dropThroughMs = PHYSICS.dropThroughMs;
      p.y += 3;
      p.vy = Math.max(p.vy || 0, 120);
      events.droppedThrough = true;
    }

    // 2. 跳跃（土狼时间 + 预输入缓冲 + 二段跳）
    if (p.jumpBufferMs > 0) {
      if (p.grounded || p.coyoteMs > 0) {
        p.vy = -PHYSICS.jumpSpeed;
        p.grounded = false;
        p.onIce = false;
        p.coyoteMs = 0;
        p.jumpBufferMs = 0;
        p.airJumpsLeft = PHYSICS.maxAirJumps;
        events.jumped = true;
      } else if ((p.airJumpsLeft || 0) > 0) {
        p.vy = -PHYSICS.doubleJumpSpeed;
        p.airJumpsLeft -= 1;
        p.jumpBufferMs = 0;
        if (move !== 0 && Math.sign(p.kvx || 0) === -move) {
          p.kvx *= 0.68;
          p.vx = move * PHYSICS.moveSpeed * 0.85;
        }
        events.doubleJumped = true;
      }
    }

    // 3. 可变跳高
    if (jumpJustReleased && (p.vy || 0) < PHYSICS.jumpCutThreshold && !p.bounceImmune) {
      p.vy *= PHYSICS.jumpCutFactor;
    }

    p.prevJumpHeld = !!input.jump;
    p.prevDownHeld = !!input.down;

    // 4. 双层水平速度：操控速度 vx + 击退/后坐力动量 kvx（冰冻状态下减速打滑！）
    const speedBoost = (p.smokeBuffActive ? 1.24 : 1.0) * (p.freezeActive ? 0.62 : 1.0);
    const targetVx = move * PHYSICS.moveSpeed * speedBoost;
    const isSlippery = p.onIce || !!p.freezeActive;
    if (p.grounded) {
      const accel = isSlippery ? PHYSICS.iceAccel : PHYSICS.groundAccel;
      const friction = isSlippery ? PHYSICS.iceFriction : PHYSICS.groundFriction;
      p.vx = approach(p.vx || 0, targetVx, (move !== 0 ? accel : friction) * safeDt);
    } else {
      if (move !== 0) {
        p.vx = approach(p.vx || 0, targetVx, PHYSICS.airAccel * safeDt);
      } else {
        p.vx = (p.vx || 0) * Math.pow(Math.max(0.01, 1 - PHYSICS.airDrag * 0.5), safeDt * 2);
        if (Math.abs(p.vx) < 4) p.vx = 0;
      }
    }

    // 击退动量衰减 + 玩家主动反拉 (DI)
    let kvx = Number(p.kvx) || 0;
    if (kvx !== 0) {
      if (move !== 0 && Math.sign(move) !== Math.sign(kvx)) {
        kvx = approach(kvx, 0, PHYSICS.knockCounterAccel * safeDt);
      }
      const decayBase = p.grounded
        ? (p.onIce ? PHYSICS.knockIceDecay : PHYSICS.knockGroundDecay)
        : PHYSICS.knockAirDecay;
      kvx *= Math.pow(decayBase, safeDt);
      if (Math.abs(kvx) < 6) kvx = 0;
    }
    p.kvx = clamp(kvx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);

    // 5. 位置积分 + 单向平台落地检测（自动跳过已破坏平台）
    const oldBottom = p.y + PHYSICS.playerH;
    const prevGrounded = !!p.grounded;
    p.x += (p.vx + p.kvx) * safeDt;

    const grav = (p.vy || 0) < 0 ? PHYSICS.gravityUp : PHYSICS.gravityDown;
    p.vy = Math.min((p.vy || 0) + grav * safeDt, PHYSICS.maxFallSpeed);
    const nextY = p.y + p.vy * safeDt;

    let landedPlatform = null;
    if (p.vy >= 0 && p.dropThroughMs <= 0) {
      const footLeft = p.x + 3;
      const footRight = p.x + PHYSICS.playerW - 3;
      for (let i = 0; i < platforms.length; i++) {
        const plat = platforms[i];
        if (brokenPlatIds && plat.id && brokenPlatIds.has(plat.id)) continue;
        if (footRight <= plat.x || footLeft >= plat.x + plat.w) continue;
        if (oldBottom <= plat.y + 5 && nextY + PHYSICS.playerH >= plat.y) {
          if (!landedPlatform || plat.y < landedPlatform.y) {
            landedPlatform = plat;
          }
        }
      }
      // 同步检测移动渡船 / 缆车 / 升降货梯
      for (let i = 0; i < movingPlats.length; i++) {
        const mp = movingPlats[i];
        if (footRight <= mp.x || footLeft >= mp.x + mp.w) continue;
        const tol = Math.max(8, Math.abs(mp.vy || 0) * safeDt + 8);
        if (oldBottom <= mp.y + tol && nextY + PHYSICS.playerH >= mp.y - 4) {
          if (!landedPlatform || mp.y < landedPlatform.y) {
            landedPlatform = mp;
          }
        }
      }
    }

    if (landedPlatform) {
      const impactVy = p.vy;
      // 火柴人大乱斗受击砸台弹跳！高速被轰飞落到平台上会剧烈弹起并冲击平台
      const isHardSlam = !prevGrounded && (
        (p.stunMs > 40 && impactVy > PHYSICS.slamBounceSpeedY) ||
        (Math.abs(p.kvx) > PHYSICS.slamBounceSpeedX && impactVy > 260)
      );
      if (isHardSlam) {
        p.y = landedPlatform.y - PHYSICS.playerH - 2;
        p.vy = -clamp(impactVy * 0.56, 220, 440);
        p.kvx *= 0.82;
        p.grounded = false;
        p.onIce = false;
        p.ridingPlatId = "";
        p.coyoteMs = PHYSICS.coyoteMs;
        p.airJumpsLeft = PHYSICS.maxAirJumps;
        p.bounceImmune = true;
        events.slammed = {
          platId: landedPlatform.id || "",
          destructible: !!landedPlatform.destructible,
          x: p.x + PHYSICS.playerW / 2,
          y: landedPlatform.y,
          impactVy: Math.round(impactVy),
          impactVx: Math.round(Math.abs(p.kvx))
        };
      } else {
        p.y = landedPlatform.y - PHYSICS.playerH;
        p.vy = 0;
        p.grounded = true;
        p.onIce = !!landedPlatform.ice;
        p.ridingPlatId = landedPlatform.isMoving ? landedPlatform.id : "";
        p.coyoteMs = PHYSICS.coyoteMs;
        p.airJumpsLeft = PHYSICS.maxAirJumps;
        p.bounceImmune = false;
        if (!prevGrounded && impactVy > 150) {
          events.landed = true;
          events.landImpactVy = impactVy;
        }
      }
    } else {
      p.y = nextY;
      p.ridingPlatId = "";
      if (prevGrounded) {
        p.grounded = false;
        p.onIce = false;
        p.coyoteMs = PHYSICS.coyoteMs;
      }
    }

    // 6. 弹跳板检测（含定向横向推进 boostVx，防止孤岛冷场！主动按 S 下穿时不拦截）
    if (bouncePads.length > 0 && p.vy >= -40 && p.dropThroughMs <= 0) {
      const bottom = p.y + PHYSICS.playerH;
      const left = p.x + 2;
      const right = p.x + PHYSICS.playerW - 2;
      for (let i = 0; i < bouncePads.length; i++) {
        const pad = bouncePads[i];
        if (
          right > pad.x &&
          left < pad.x + pad.w &&
          bottom >= pad.y - 2 &&
          bottom <= pad.y + pad.h + 16
        ) {
          p.y = pad.y - PHYSICS.playerH;
          p.vy = pad.boostVy || -980;
          if (pad.boostVx) {
            p.kvx = clamp((p.kvx || 0) * 0.35 + pad.boostVx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
          }
          p.grounded = false;
          p.onIce = false;
          p.ridingPlatId = "";
          p.coyoteMs = 0;
          p.airJumpsLeft = PHYSICS.maxAirJumps;
          p.bounceImmune = true;
          events.bounced = pad.id || true;
          break;
        }
      }
    }

    // 7. 反重力上升风道检测（玩家进入风道获得丝滑上升托举并刷新二段跳！）
    if (updrafts.length > 0) {
      const cx = p.x + PHYSICS.playerW / 2;
      const cy = p.y + PHYSICS.playerH / 2;
      for (let i = 0; i < updrafts.length; i++) {
        const u = updrafts[i];
        const halfW = (u.w || 88) * 0.5;
        if (cx >= u.x - halfW && cx <= u.x + halfW && cy >= u.y - (u.h || 260) && cy <= u.y + 8) {
          p.vy = Math.max(-560, (p.vy || 0) - (u.boostAccel || 2850) * safeDt);
          p.grounded = false;
          p.onIce = false;
          p.ridingPlatId = "";
          p.airJumpsLeft = PHYSICS.maxAirJumps;
          events.inUpdraft = true;
          break;
        }
      }
    }

    // 8. 星门双向/环形传送门检测（需要 >= 2 个传送门，保留动量瞬间穿越！）
    if (portals.length >= 2 && (p.portalCdMs || 0) <= 0) {
      const cx = p.x + PHYSICS.playerW / 2;
      const cy = p.y + PHYSICS.playerH / 2;
      for (let i = 0; i < portals.length; i++) {
        const src = portals[i];
        if (Math.hypot(cx - src.x, cy - (src.y - 34)) <= 36) {
          const dst = portals[(i + 1) % portals.length];
          p.x = dst.x - PHYSICS.playerW / 2;
          p.y = dst.y - PHYSICS.playerH - 6;
          p.grounded = false;
          p.onIce = false;
          p.ridingPlatId = "";
          p.portalCdMs = 1100;
          events.teleported = { fromX: src.x, fromY: src.y - 34, toX: dst.x, toY: dst.y - 34 };
          break;
        }
      }
    }

    return events;
  }

  function detectOutOfBounds(p) {
    const cx = p.x + PHYSICS.playerW / 2;
    const cy = p.y + PHYSICS.playerH / 2;
    if (cy > WORLD.blastBottom) return { edge: "bottom", x: clamp(cx, 60, WORLD.width - 60), y: WORLD.height - 6 };
    if (cx < WORLD.blastLeft)   return { edge: "left",   x: 8, y: clamp(cy, 60, WORLD.height - 60) };
    if (cx > WORLD.blastRight)  return { edge: "right",  x: WORLD.width - 8, y: clamp(cy, 60, WORLD.height - 60) };
    if (cy < WORLD.blastTop)    return { edge: "top",    x: clamp(cx, 60, WORLD.width - 60), y: 8 };
    return null;
  }

  return Object.freeze({
    WORLD,
    PHYSICS,
    HATS,
    BODY_PALETTES,
    WEAPONS,
    BUFFS,
    MAPS,
    MAP_ORDER,
    MAP_BACKGROUNDS,
    MAP_BG_BY_ID,
    PLATFORM_STYLES,
    PLATFORM_STYLE_BY_ID,
    MAP_PROP_DEFS,
    CUSTOM_MAP_LIMITS,
    MAP_TEMPLATES,
    registerCustomMap,
    sanitizeCustomMap,
    buildAiMapPrompt,
    clamp,
    approach,
    getMap,
    getWeapon,
    computeSmashKnockbackMult,
    getSmashPctColor,
    apply2DRecoil,
    computeMapContraptions,
    stepFighterPhysics,
    detectOutOfBounds
  });
});
