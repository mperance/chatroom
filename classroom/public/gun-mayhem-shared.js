/* ==========================================================================
 * 混乱大枪战 (Gun Mayhem × Stick Fight) 共享核心 v5
 * - 1600×900 更大悬空战场 · 5 张特色地图（每张含可破坏平台 + 爆炸红桶）
 * - 一条命一张图（5 回合极速换图决 MVP）· 夸张武器击退/后坐力/喷火巨浪
 * - 火柴人大乱斗式物理：高速受击撞台弹跳砸碎平台、双层击飞动量、确定性预测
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
    width: 1600,
    height: 900,
    blastLeft: -135,
    blastRight: 1735,
    blastTop: -210,
    blastBottom: 1020
  });

  const PHYSICS = Object.freeze({
    playerW: 32,
    playerH: 48,
    moveSpeed: 385,
    groundAccel: 3900,
    groundFriction: 3100,
    iceAccel: 1300,
    iceFriction: 360,
    airAccel: 2400,
    airDrag: 1.35,
    gravityUp: 1500,
    gravityDown: 1960,
    maxFallSpeed: 880,
    jumpSpeed: 670,
    doubleJumpSpeed: 625,
    jumpCutFactor: 0.58,
    jumpCutThreshold: -220,
    maxAirJumps: 1,
    coyoteMs: 120,
    jumpBufferMs: 130,
    dropThroughMs: 225,
    knockGroundDecay: 0.045,
    knockIceDecay: 0.42,
    knockAirDecay: 0.34,
    knockCounterAccel: 380,
    maxKnockSpeed: 1900,
    maxRecoilUpVy: -790,
    stunSpeedThreshold: 460,
    slamBounceSpeedX: 520,
    slamBounceSpeedY: 340,
    maxLives: 1,       // 火柴人大乱斗模式：一条命一张图！
    maxBonusLives: 2,  // 稀有急救箱最多允许额外+1命
    minFighters: 4,    // 每局至少 4 人（不足自动补 AI，满 4 人自动撤除 AI）
    roundIntroMs: 1800,// 每回合开场定位定格时长（1.8s：空降聚光灯 -> READY -> FIGHT!）
    selfMarkerPostMs: 1600, // FIGHT! 后头顶「▼ 我」金色提示箭头额外保留淡出时长
    trapDelayMs: 10000,// 所有伤害性机关开局 10 秒后解锁激活（从 FIGHT! 后开始计时）
    trapWarnMs: 3000,  // 第 7~10 秒进入红灯充能抖动预警期！
    totalRounds: 5,
    grenadeMax: 0,     // 手雷已改为地图可拾取武器（不再自带独立扔雷键）
    grenadeRegenMs: 4600,
    grenadeCooldownMs: 480,
    grenadeFuseMs: 960,
    grenadeSpeedX: 840,
    grenadeSpeedY: -360,
    grenadeGravity: 1120,
    grenadeBounce: 0.62,
    grenadeRadius: 185,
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

  // 全面加强枪械强度、击退距离、后坐力推进、平台破坏力与夸张特效表现！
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
      speed: 1340,
      lifetimeMs: 1380,
      knockX: 440,
      knockY: -180,
      recoil: 120,
      shake: 0.20,
      hitstopMs: 0,
      platDmg: 18,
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
      speed: 1420,
      lifetimeMs: 1200,
      knockX: 325,
      knockY: -115,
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
      speed: 1240,
      lifetimeMs: 460,
      knockX: 270,
      knockY: -225,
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
      range: 1700,
      knockX: 1520,
      knockY: -410,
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
      speed: 1460,
      lifetimeMs: 1050,
      knockX: 380,
      knockY: -108,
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
      speed: 920,
      lifetimeMs: 2200,
      blastRadius: 180,
      knockX: 1380,
      knockY: -500,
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
      speed: 820,
      lifetimeMs: 520,
      knockX: 350,
      knockY: -225,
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
      speed: 1800,
      lifetimeMs: 1050,
      knockX: 700,
      knockY: -200,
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
      speed: 780,
      lifetimeMs: 2100,
      blastRadius: 192,
      knockX: 1440,
      knockY: -475,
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
      speed: 650,
      lifetimeMs: 2300,
      blastRadius: 290,
      knockX: 1840,
      knockY: -650,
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
    // ---- v7 全新 6 大特色奇趣武器（总计 16 把！）----
    sawgun: Object.freeze({
      id: "sawgun",
      label: "弹射链锯盘炮",
      short: "链锯盘",
      ammo: 9,
      maxAmmo: 9,
      cooldownMs: 410,
      kind: "sawdisc",
      speed: 1080,
      lifetimeMs: 2400,
      maxBounces: 3,
      knockX: 1120,
      knockY: -440,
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
      speed: 1220,
      lifetimeMs: 1700,
      blastRadius: 132,
      knockX: 980,
      knockY: -390,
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
      range: 1650,
      blastRadius: 155,
      chainRadius: 320,
      knockX: 1360,
      knockY: -400,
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
      speed: 340,
      lifetimeMs: 2100,
      pullRadius: 285,
      blastRadius: 248,
      knockX: 1720,
      knockY: -610,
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
      speed: 840,
      launchVy: -275,
      gravity: 760,
      lifetimeMs: 2500,
      blastRadius: 196,
      knockX: 1460,
      knockY: -550,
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
      speed: 720,
      homingAccel: 1150,
      lifetimeMs: 2200,
      blastRadius: 112,
      knockX: 820,
      knockY: -330,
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
      speed: 860,
      gravity: 1120,
      fuseMs: 960,
      blastRadius: 185,
      knockX: 1420,
      knockY: -520,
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

  // 5 张围绕「大型动态机关 + 可破坏平台 + 爆炸红桶」构建的 1600×900 零僵局战场！
  // 即使所有可破坏桥/玻璃全部打碎，每张图都有移动渡船/缆车/定向弹射板 + 大型扫场机关，绝不卡死发呆！
  const MAPS = Object.freeze({
    sky_island: Object.freeze({
      id: "sky_island",
      name: "巨锤浮岛",
      badge: "⛓️ 巨锤浮岛",
      desc: "四座稳固浮岛 + 中心巨型尖刺大摆锤 + 穿梭云梯，永不冷场",
      theme: "sky",
      platforms: Object.freeze([
        // 4 座对称不可破坏石台（左下/右下/左上/右上）+ 顶部金台
        { id: "sky_base_l", x: 130,  y: 700, w: 350, h: 26, style: "stone", ice: false, destructible: false },
        { id: "sky_bridge", x: 480,  y: 700, w: 640, h: 24, style: "wood",  ice: false, destructible: true, maxHp: 75, material: "wood" },
        { id: "sky_base_r", x: 1120, y: 700, w: 350, h: 26, style: "stone", ice: false, destructible: false },
        { id: "sky_hi_l",   x: 130,  y: 380, w: 340, h: 24, style: "stone", ice: false, destructible: false },
        { id: "sky_mid_br", x: 470,  y: 380, w: 660, h: 20, style: "wood",  ice: false, destructible: true, maxHp: 58, material: "wood" },
        { id: "sky_hi_r",   x: 1130, y: 380, w: 340, h: 24, style: "stone", ice: false, destructible: false },
        { id: "sky_crown",  x: 660,  y: 196, w: 280, h: 18, style: "gold",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "sky_pad_l", x: 168,  y: 686, w: 74, h: 14, boostVy: -940, boostVx: 240 },
        { id: "sky_pad_r", x: 1358, y: 686, w: 74, h: 14, boostVy: -940, boostVx: -240 }
      ]),
      contraptions: Object.freeze([
        // 大型机关 ①：中心巨型铁球大摆锤（扫荡四座浮岛中央空域，撞人秒飞+砸爆红桶！）
        { id: "sky_pendulum", type: "pendulum", pivotX: 800, pivotY: 46, length: 530, radius: 46, maxAngle: 1.05, periodMs: 3600, phase: 0 },
        // 大型机关 ②：底部穿梭黄金云梯（木桥全毁后照样丝滑横渡深渊）
        { id: "sky_ferry",    type: "moving_plat", x0: 495, y0: 545, x1: 935, y1: 545, w: 170, h: 20, periodMs: 5200, phase: 0, style: "gold" }
      ]),
      barrels: Object.freeze([
        { id: "sky_b1", x: 800, y: 700, platId: "sky_bridge" },
        { id: "sky_b2", x: 640, y: 380, platId: "sky_mid_br" },
        { id: "sky_b3", x: 960, y: 380, platId: "sky_mid_br" }
      ]),
      spawns: Object.freeze([
        { x: 285, y: 615 }, { x: 1275, y: 615 },
        { x: 280, y: 295 }, { x: 1385, y: 295 },
        { x: 640, y: 615 }, { x: 930, y: 615 },
        { x: 785, y: 112 }, { x: 785, y: 295 }
      ]),
      crateAnchors: Object.freeze([
        { x: 310, y: 700 }, { x: 800, y: 700 }, { x: 1290, y: 700 },
        { x: 300, y: 380 }, { x: 800, y: 380 }, { x: 1300, y: 380 },
        { x: 800, y: 196 }
      ])
    }),

    frost_peak: Object.freeze({
      id: "frost_peak",
      name: "冰锯绝壁",
      badge: "❄️ 冰锯绝壁",
      desc: "双轨巡航寒冰巨锯扫荡全场 + 冰筏渡船，龟缩必挨锯",
      theme: "frost",
      platforms: Object.freeze([
        { id: "fr_low_l",   x: 130,  y: 720, w: 350, h: 24, style: "ice", ice: true, destructible: false },
        { id: "fr_bridge",  x: 480,  y: 720, w: 640, h: 22, style: "ice", ice: true, destructible: true, maxHp: 55, material: "ice" },
        { id: "fr_low_r",   x: 1120, y: 720, w: 350, h: 24, style: "ice", ice: true, destructible: false },
        { id: "fr_side_l",  x: 110,  y: 410, w: 320, h: 22, style: "ice", ice: true, destructible: false },
        { id: "fr_mid_br",  x: 430,  y: 410, w: 740, h: 20, style: "ice", ice: true, destructible: true, maxHp: 50, material: "ice" },
        { id: "fr_side_r",  x: 1170, y: 410, w: 320, h: 22, style: "ice", ice: true, destructible: false },
        { id: "fr_top",     x: 560,  y: 235, w: 480, h: 20, style: "ice", ice: true, destructible: true, maxHp: 55, material: "ice" }
      ]),
      bouncePads: Object.freeze([
        { id: "fr_vent_l", x: 165,  y: 706, w: 74, h: 14, boostVy: -980, boostVx: 330 },
        { id: "fr_vent_r", x: 1361, y: 706, w: 74, h: 14, boostVy: -980, boostVx: -330 }
      ]),
      contraptions: Object.freeze([
        // 大型机关 ①：下层寒冰巨锯沿钢轨全图横扫（直接扫过左右锚点平台，杜绝发呆）
        { id: "fr_saw_bot", type: "sawblade", x0: 190, y0: 696, x1: 1410, y1: 696, radius: 34, periodMs: 5600, phase: 0 },
        // 大型机关 ②：上层反相寒冰巨锯
        { id: "fr_saw_top", type: "sawblade", x0: 170, y0: 386, x1: 1430, y1: 386, radius: 32, periodMs: 4900, phase: 3.14159 },
        // 大型机关 ③：浮冰穿梭渡船
        { id: "fr_raft",    type: "moving_plat", x0: 470, y0: 568, x1: 950, y1: 568, w: 180, h: 20, periodMs: 4600, phase: 1.57, style: "ice" }
      ]),
      barrels: Object.freeze([
        { id: "fr_b1", x: 640, y: 720, platId: "fr_bridge" },
        { id: "fr_b2", x: 960, y: 410, platId: "fr_mid_br" },
        { id: "fr_b3", x: 800, y: 235, platId: "fr_top" }
      ]),
      spawns: Object.freeze([
        { x: 290, y: 635 }, { x: 1270, y: 635 },
        { x: 250, y: 325 }, { x: 1310, y: 325 },
        { x: 640, y: 635 }, { x: 940, y: 635 },
        { x: 680, y: 150 }, { x: 900, y: 150 }
      ]),
      crateAnchors: Object.freeze([
        { x: 320, y: 720 }, { x: 800, y: 720 }, { x: 1280, y: 720 },
        { x: 270, y: 410 }, { x: 800, y: 410 }, { x: 1330, y: 410 },
        { x: 800, y: 235 }
      ])
    }),

    mech_factory: Object.freeze({
      id: "mech_factory",
      name: "液压碾压厂",
      badge: "⚙️ 液压碾压厂",
      desc: "左右双巨型液压冲压锤交替砸地 + 中心升降货梯，无处可躲",
      theme: "mech",
      platforms: Object.freeze([
        { id: "mc_bay_l",   x: 110,  y: 724, w: 380, h: 26, style: "steel",  ice: false, destructible: false },
        { id: "mc_mid_br",  x: 490,  y: 724, w: 620, h: 22, style: "wood",   ice: false, destructible: true, maxHp: 65, material: "wood" },
        { id: "mc_bay_r",   x: 1110, y: 724, w: 380, h: 26, style: "steel",  ice: false, destructible: false },
        { id: "mc_cat_l",   x: 448,  y: 496, w: 225, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 72, material: "metal" },
        { id: "mc_cat_r",   x: 927,  y: 496, w: 225, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 72, material: "metal" },
        { id: "mc_top_l",   x: 190,  y: 318, w: 330, h: 22, style: "steel",  ice: false, destructible: false },
        { id: "mc_top_r",   x: 1080, y: 318, w: 330, h: 22, style: "steel",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "pad_l", x: 134,  y: 710, w: 80, h: 14, boostVy: -1010, boostVx: 220 },
        { id: "pad_r", x: 1386, y: 710, w: 80, h: 14, boostVy: -1010, boostVx: -220 }
      ]),
      contraptions: Object.freeze([
        // 大型机关 ①：左右巨型液压冲压锤（10秒后激活，交替重砸固定钢台，谁敢蹲边直接压飞！）
        { id: "mc_press_l", type: "crusher", x: 250, w: 180, h: 120, topY: 495, bottomY: 604, periodMs: 4200, phase: 0.0 },
        { id: "mc_press_r", type: "crusher", x: 1170, w: 180, h: 120, topY: 495, bottomY: 604, periodMs: 4200, phase: 0.36 },
        // 大型机关 ②：中央升降钢铁货梯 + 中层水平穿梭板（桥塌也能自由垂直/水平穿梭）
        { id: "mc_lift",    type: "moving_plat", x0: 710, y0: 690, x1: 710, y1: 270, w: 180, h: 22, periodMs: 5200, phase: 0, style: "hazard" },
        { id: "mc_shuttle", type: "moving_plat", x0: 470, y0: 460, x1: 950, y1: 460, w: 165, h: 18, periodMs: 4400, phase: 1.2, style: "steel" }
      ]),
      barrels: Object.freeze([
        { id: "mc_b1", x: 800, y: 724, platId: "mc_mid_br" },
        { id: "mc_b2", x: 560, y: 496, platId: "mc_cat_l" },
        { id: "mc_b3", x: 1040, y: 496, platId: "mc_cat_r" }
      ]),
      spawns: Object.freeze([
        { x: 340, y: 635 }, { x: 1240, y: 635 },
        { x: 340, y: 235 }, { x: 1240, y: 235 },
        { x: 540, y: 410 }, { x: 1030, y: 410 },
        { x: 640, y: 635 }, { x: 940, y: 635 }
      ]),
      crateAnchors: Object.freeze([
        { x: 340, y: 724 }, { x: 800, y: 724 }, { x: 1260, y: 724 },
        { x: 560, y: 496 }, { x: 1040, y: 496 },
        { x: 355, y: 318 }, { x: 1245, y: 318 }
      ])
    }),

    lava_bridge: Object.freeze({
      id: "lava_bridge",
      name: "熔岩喷泉桥",
      badge: "🌋 熔岩喷泉桥",
      desc: "双巨型熔岩喷泉柱 + 往复铁索缆车，吊桥炸毁照样贴脸火拼",
      theme: "lava",
      platforms: Object.freeze([
        { id: "lv_cliff_l", x: 80,   y: 685, w: 290, h: 28, style: "stone", ice: false, destructible: false },
        { id: "lv_br_1",    x: 370,  y: 692, w: 285, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 52, material: "wood" },
        { id: "lv_br_2",    x: 655,  y: 698, w: 290, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 52, material: "wood" },
        { id: "lv_br_3",    x: 945,  y: 692, w: 285, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 52, material: "wood" },
        { id: "lv_cliff_r", x: 1230, y: 685, w: 290, h: 28, style: "stone", ice: false, destructible: false },
        { id: "lv_ruin_l",  x: 260,  y: 470, w: 290, h: 22, style: "stone", ice: false, destructible: true, maxHp: 75, material: "stone" },
        { id: "lv_ruin_r",  x: 1050, y: 470, w: 290, h: 22, style: "stone", ice: false, destructible: true, maxHp: 75, material: "stone" },
        { id: "lv_altar",   x: 620,  y: 326, w: 360, h: 22, style: "hazard",ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "lv_vent_l", x: 126,  y: 671, w: 74, h: 14, boostVy: -960, boostVx: 390 },
        { id: "lv_vent_r", x: 1400, y: 671, w: 74, h: 14, boostVy: -960, boostVx: -390 }
      ]),
      contraptions: Object.freeze([
        // 大型机关 ①：双火山熔岩喷泉柱（10秒后激活，底部冒泡红光预警，随后冲天火柱把对手顶飞点燃！）
        { id: "lv_geyser_l", type: "geyser", x: 515, baseY: 900, maxH: 560, w: 92, periodMs: 4800, phase: 0.15 },
        { id: "lv_geyser_r", type: "geyser", x: 1085, baseY: 900, maxH: 560, w: 92, periodMs: 4800, phase: 0.42 },
        // 大型机关 ②：两辆防爆铁索缆车，分别连接左崖↔中坛与中坛↔右崖（吊桥全塌也能自由穿行！）
        { id: "lv_car_l",    type: "moving_plat", x0: 365, y0: 572, x1: 685, y1: 420, w: 150, h: 20, periodMs: 4800, phase: 0, style: "steel" },
        { id: "lv_car_r",    type: "moving_plat", x0: 1085, y0: 572, x1: 765, y1: 420, w: 150, h: 20, periodMs: 4800, phase: 3.14159, style: "steel" }
      ]),
      barrels: Object.freeze([
        { id: "lv_b1", x: 425,  y: 692, platId: "lv_br_1" },
        { id: "lv_b2", x: 800,  y: 698, platId: "lv_br_2" },
        { id: "lv_b3", x: 1175, y: 692, platId: "lv_br_3" }
      ]),
      spawns: Object.freeze([
        { x: 230, y: 598 }, { x: 1340, y: 598 },
        { x: 390, y: 384 }, { x: 1180, y: 384 },
        { x: 700, y: 240 }, { x: 880, y: 240 },
        { x: 640, y: 608 }, { x: 940, y: 608 }
      ]),
      crateAnchors: Object.freeze([
        { x: 255, y: 685 }, { x: 800, y: 698 }, { x: 1345, y: 685 },
        { x: 405, y: 470 }, { x: 1195, y: 470 }, { x: 800, y: 326 }
      ])
    }),

    neon_tower: Object.freeze({
      id: "neon_tower",
      name: "霓虹死光塔",
      badge: "💎 霓虹死光塔",
      desc: "中心 360° 旋转双面死光炮 + 脆玻璃塔 + 反重力弹射，极限跑酷",
      theme: "neon",
      platforms: Object.freeze([
        { id: "nn_pad_l",   x: 110,  y: 742, w: 300, h: 24, style: "steel", ice: false, destructible: false },
        { id: "nn_g_bot",   x: 450,  y: 742, w: 700, h: 20, style: "glass", ice: false, destructible: true, maxHp: 42, material: "glass" },
        { id: "nn_pad_r",   x: 1190, y: 742, w: 300, h: 24, style: "steel", ice: false, destructible: false },
        { id: "nn_g_m1",    x: 220,  y: 560, w: 400, h: 18, style: "glass", ice: false, destructible: true, maxHp: 40, material: "glass" },
        { id: "nn_g_m2",    x: 980,  y: 560, w: 400, h: 18, style: "glass", ice: false, destructible: true, maxHp: 40, material: "glass" },
        { id: "nn_top_l",   x: 140,  y: 310, w: 300, h: 22, style: "steel", ice: false, destructible: false },
        { id: "nn_g_hi_c",  x: 470,  y: 310, w: 660, h: 18, style: "glass", ice: false, destructible: true, maxHp: 40, material: "glass" },
        { id: "nn_top_r",   x: 1160, y: 310, w: 300, h: 22, style: "steel", ice: false, destructible: false },
        { id: "nn_apex",    x: 680,  y: 176, w: 240, h: 18, style: "gold",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "nn_pad_bl", x: 145,  y: 728, w: 78, h: 14, boostVy: -1020, boostVx: 440 },
        { id: "nn_pad_br", x: 1377, y: 728, w: 78, h: 14, boostVy: -1020, boostVx: -440 }
      ]),
      contraptions: Object.freeze([
        // 大型机关 ①：中心 360° 旋转双面死光炮（扫过全塔四个角落，周期性充能/击发，激光扫过玻璃还会持续熔裂！）
        { id: "nn_laser_core", type: "laser_spinner", cx: 800, cy: 486, length: 760, periodMs: 6800, cycleMs: 3600, activeRatio: 0.68, phase: 0.35 },
        // 大型机关 ②：底部悬浮穿梭台（玻璃全碎照样轻松切入对侧！）
        { id: "nn_hover",      type: "moving_plat", x0: 460, y0: 668, x1: 960, y1: 668, w: 180, h: 18, periodMs: 4500, phase: 0, style: "gold" }
      ]),
      barrels: Object.freeze([
        { id: "nn_b1", x: 800, y: 310, platId: "nn_g_hi_c" },
        { id: "nn_b2", x: 800, y: 742, platId: "nn_g_bot" }
      ]),
      spawns: Object.freeze([
        { x: 270, y: 655 }, { x: 1290, y: 655 },
        { x: 270, y: 224 }, { x: 1290, y: 224 },
        { x: 420, y: 472 }, { x: 1150, y: 472 },
        { x: 785, y: 224 }, { x: 785, y: 94 }
      ]),
      crateAnchors: Object.freeze([
        { x: 280, y: 742 }, { x: 800, y: 742 }, { x: 1320, y: 742 },
        { x: 420, y: 560 }, { x: 1180, y: 560 },
        { x: 290, y: 310 }, { x: 800, y: 310 }, { x: 1310, y: 310 },
        { x: 800, y: 176 }
      ])
    })
  });

  const MAP_ORDER = Object.freeze(["sky_island", "frost_peak", "mech_factory", "lava_bridge", "neon_tower"]);

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function getMap(mapId) {
    return MAPS[mapId] || MAPS.sky_island;
  }

  function getWeapon(weaponId) {
    return WEAPONS[weaponId] || WEAPONS.pistol;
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
      slammed: null
    };
    const safeDt = clamp(Number(dt) || 0, 0, 0.05);
    if (safeDt <= 0) return events;

    const dtMs = safeDt * 1000;
    const platforms = map.platforms || [];
    const movingPlats = (contraptions && contraptions.movingPlats) || [];
    const bouncePads = map.bouncePads || [];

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
    clamp,
    approach,
    getMap,
    getWeapon,
    apply2DRecoil,
    computeMapContraptions,
    stepFighterPhysics,
    detectOutOfBounds
  });
});
