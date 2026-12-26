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
    stunSpeedThreshold: 460,
    slamBounceSpeedX: 520,
    slamBounceSpeedY: 340,
    maxLives: 1,       // 火柴人大乱斗模式：一条命一张图！
    maxBonusLives: 2,  // 稀有急救箱最多允许额外+1命
    totalRounds: 5,
    grenadeMax: 3,
    grenadeRegenMs: 4600,
    grenadeCooldownMs: 480,
    grenadeFuseMs: 1060,
    grenadeSpeedX: 600,
    grenadeSpeedY: -445,
    grenadeGravity: 1160,
    grenadeBounce: 0.60,
    grenadeRadius: 172,
    grenadeKnockX: 1320,
    grenadeKnockY: -490,
    grenadePlatDmg: 85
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
      speed: 1320,
      lifetimeMs: 1200,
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
      lifetimeMs: 1000,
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
      range: 1520,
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
    })
  });

  const BUFFS = Object.freeze({
    star:   { id: "star",   label: "无敌金星", durationMs: 5500, color: "#facc15" },
    shield: { id: "shield", label: "能量护盾", charges: 3,       color: "#38bdf8" },
    power:  { id: "power",  label: "狂暴击飞", durationMs: 8000, color: "#fb7185" },
    smoke:  { id: "smoke",  label: "疾风烟幕", durationMs: 4500, color: "#cbd5e1" },
    life:   { id: "life",   label: "替身+1命", durationMs: 0,    color: "#4ade80" }
  });

  // 5 张 1600×900 扩大战场，每张地图均配置可破坏平台 (destructible: true) 与可引爆红桶 (barrels)！
  const MAPS = Object.freeze({
    sky_island: Object.freeze({
      id: "sky_island",
      name: "天空浮岛",
      badge: "☁️ 天空浮岛",
      desc: "经典悬空石台 + 可打碎木桥 · 打断吊桥秒杀对手",
      theme: "sky",
      platforms: Object.freeze([
        { id: "sky_base_l", x: 180,  y: 710, w: 340, h: 26, style: "stone", ice: false, destructible: false },
        { id: "sky_bridge", x: 520,  y: 710, w: 560, h: 24, style: "wood",  ice: false, destructible: true, maxHp: 75, material: "wood" },
        { id: "sky_base_r", x: 1080, y: 710, w: 340, h: 26, style: "stone", ice: false, destructible: false },
        { id: "sky_mid_l",  x: 96,   y: 545, w: 310, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 60, material: "wood" },
        { id: "sky_mid_c",  x: 560,  y: 470, w: 480, h: 22, style: "stone", ice: false, destructible: false },
        { id: "sky_mid_r",  x: 1194, y: 545, w: 310, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 60, material: "wood" },
        { id: "sky_hi_l",   x: 240,  y: 318, w: 280, h: 20, style: "wood",  ice: false, destructible: true, maxHp: 50, material: "wood" },
        { id: "sky_hi_r",   x: 1080, y: 318, w: 280, h: 20, style: "wood",  ice: false, destructible: true, maxHp: 50, material: "wood" },
        { id: "sky_crown",  x: 660,  y: 196, w: 280, h: 18, style: "gold",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([]),
      barrels: Object.freeze([
        { id: "sky_b1", x: 800, y: 710, platId: "sky_bridge" },
        { id: "sky_b2", x: 380, y: 318, platId: "sky_hi_l" },
        { id: "sky_b3", x: 1220, y: 318, platId: "sky_hi_r" }
      ]),
      spawns: Object.freeze([
        { x: 290, y: 625 }, { x: 1270, y: 625 },
        { x: 785, y: 385 }, { x: 220, y: 460 },
        { x: 1340, y: 460 }, { x: 360, y: 235 },
        { x: 1200, y: 235 }, { x: 785, y: 115 }
      ]),
      crateAnchors: Object.freeze([
        { x: 340, y: 710 }, { x: 800, y: 710 }, { x: 1250, y: 710 },
        { x: 250, y: 545 }, { x: 1350, y: 545 },
        { x: 800, y: 470 }, { x: 380, y: 318 }, { x: 1220, y: 318 },
        { x: 800, y: 196 }
      ])
    }),

    frost_peak: Object.freeze({
      id: "frost_peak",
      name: "极地冰台",
      badge: "❄️ 极地冰台",
      desc: "极光滑冰平台 + 易碎薄冰层 · 一炮震碎冰桥全员坠崖",
      theme: "frost",
      platforms: Object.freeze([
        { id: "fr_low_l",   x: 140,  y: 725, w: 360, h: 24, style: "ice", ice: true, destructible: false },
        { id: "fr_bridge",  x: 500,  y: 725, w: 600, h: 22, style: "ice", ice: true, destructible: true, maxHp: 55, material: "ice" },
        { id: "fr_low_r",   x: 1100, y: 725, w: 360, h: 24, style: "ice", ice: true, destructible: false },
        { id: "fr_mid_l",   x: 340,  y: 555, w: 350, h: 22, style: "ice", ice: true, destructible: true, maxHp: 50, material: "ice" },
        { id: "fr_mid_r",   x: 910,  y: 555, w: 350, h: 22, style: "ice", ice: true, destructible: true, maxHp: 50, material: "ice" },
        { id: "fr_side_l",  x: 92,   y: 392, w: 280, h: 20, style: "ice", ice: true, destructible: false },
        { id: "fr_side_r",  x: 1228, y: 392, w: 280, h: 20, style: "ice", ice: true, destructible: false },
        { id: "fr_top",     x: 560,  y: 256, w: 480, h: 20, style: "ice", ice: true, destructible: true, maxHp: 60, material: "ice" }
      ]),
      bouncePads: Object.freeze([]),
      barrels: Object.freeze([
        { id: "fr_b1", x: 800, y: 725, platId: "fr_bridge" },
        { id: "fr_b2", x: 800, y: 256, platId: "fr_top" }
      ]),
      spawns: Object.freeze([
        { x: 260, y: 640 }, { x: 1300, y: 640 },
        { x: 480, y: 470 }, { x: 1080, y: 470 },
        { x: 210, y: 308 }, { x: 1350, y: 308 },
        { x: 680, y: 170 }, { x: 900, y: 170 }
      ]),
      crateAnchors: Object.freeze([
        { x: 320, y: 725 }, { x: 800, y: 725 }, { x: 1280, y: 725 },
        { x: 515, y: 555 }, { x: 1085, y: 555 },
        { x: 230, y: 392 }, { x: 1370, y: 392 }, { x: 800, y: 256 }
      ])
    }),

    mech_factory: Object.freeze({
      id: "mech_factory",
      name: "机械跳台",
      badge: "⚙️ 机械跳台",
      desc: "蒸汽工厂双弹跳板 + 脆铁天桥 · 飞天砸板连锁爆破",
      theme: "mech",
      platforms: Object.freeze([
        { id: "mc_base",    x: 410,  y: 726, w: 780, h: 26, style: "steel",  ice: false, destructible: false },
        { id: "mc_pad_l",   x: 100,  y: 632, w: 220, h: 22, style: "hazard", ice: false, destructible: false },
        { id: "mc_pad_r",   x: 1280, y: 632, w: 220, h: 22, style: "hazard", ice: false, destructible: false },
        { id: "mc_cat_l",   x: 260,  y: 484, w: 320, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 75, material: "metal" },
        { id: "mc_cat_c",   x: 640,  y: 484, w: 320, h: 20, style: "wood",   ice: false, destructible: true, maxHp: 60, material: "wood" },
        { id: "mc_cat_r",   x: 1020, y: 484, w: 320, h: 20, style: "hazard", ice: false, destructible: true, maxHp: 75, material: "metal" },
        { id: "mc_top",     x: 520,  y: 300, w: 560, h: 22, style: "steel",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "pad_l", x: 168,  y: 618, w: 84, h: 14, boostVy: -985 },
        { id: "pad_r", x: 1348, y: 618, w: 84, h: 14, boostVy: -985 }
      ]),
      barrels: Object.freeze([
        { id: "mc_b1", x: 800, y: 484, platId: "mc_cat_c" },
        { id: "mc_b2", x: 560, y: 726, platId: "mc_base" },
        { id: "mc_b3", x: 1040, y: 726, platId: "mc_base" }
      ]),
      spawns: Object.freeze([
        { x: 520, y: 640 }, { x: 1040, y: 640 },
        { x: 380, y: 398 }, { x: 1180, y: 398 },
        { x: 660, y: 215 }, { x: 920, y: 215 },
        { x: 195, y: 530 }, { x: 1375, y: 530 }
      ]),
      crateAnchors: Object.freeze([
        { x: 600, y: 726 }, { x: 800, y: 726 }, { x: 1000, y: 726 },
        { x: 420, y: 484 }, { x: 800, y: 484 }, { x: 1180, y: 484 },
        { x: 800, y: 300 }
      ])
    }),

    lava_bridge: Object.freeze({
      id: "lava_bridge",
      name: "熔岩断桥",
      badge: "🌋 熔岩断桥",
      desc: "火山深渊三段悬索桥 + 连环炸药桶 · 一炮轰塌整座桥",
      theme: "lava",
      platforms: Object.freeze([
        { id: "lv_cliff_l", x: 80,   y: 680, w: 280, h: 28, style: "stone", ice: false, destructible: false },
        { id: "lv_br_1",    x: 360,  y: 688, w: 290, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 55, material: "wood" },
        { id: "lv_br_2",    x: 650,  y: 694, w: 300, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 55, material: "wood" },
        { id: "lv_br_3",    x: 950,  y: 688, w: 290, h: 22, style: "wood",  ice: false, destructible: true, maxHp: 55, material: "wood" },
        { id: "lv_cliff_r", x: 1240, y: 680, w: 280, h: 28, style: "stone", ice: false, destructible: false },
        { id: "lv_ruin_l",  x: 300,  y: 492, w: 310, h: 22, style: "stone", ice: false, destructible: true, maxHp: 80, material: "stone" },
        { id: "lv_ruin_r",  x: 990,  y: 492, w: 310, h: 22, style: "stone", ice: false, destructible: true, maxHp: 80, material: "stone" },
        { id: "lv_altar",   x: 620,  y: 332, w: 360, h: 22, style: "hazard",ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([]),
      barrels: Object.freeze([
        { id: "lv_b1", x: 505,  y: 688, platId: "lv_br_1" },
        { id: "lv_b2", x: 800,  y: 694, platId: "lv_br_2" },
        { id: "lv_b3", x: 1095, y: 688, platId: "lv_br_3" }
      ]),
      spawns: Object.freeze([
        { x: 185, y: 595 }, { x: 1370, y: 595 },
        { x: 425, y: 405 }, { x: 1135, y: 405 },
        { x: 700, y: 245 }, { x: 880, y: 245 },
        { x: 640, y: 605 }, { x: 940, y: 605 }
      ]),
      crateAnchors: Object.freeze([
        { x: 220, y: 680 }, { x: 800, y: 694 }, { x: 1380, y: 680 },
        { x: 455, y: 492 }, { x: 1145, y: 492 }, { x: 800, y: 332 }
      ])
    }),

    neon_tower: Object.freeze({
      id: "neon_tower",
      name: "霓虹玻璃塔",
      badge: "💎 霓虹玻璃塔",
      desc: "赛博多层易碎霓虹玻璃 + 双弹射板 · 满屏碎玻璃混战",
      theme: "neon",
      platforms: Object.freeze([
        { id: "nn_pad_l",   x: 110,  y: 742, w: 280, h: 24, style: "steel", ice: false, destructible: false },
        { id: "nn_g_bot",   x: 470,  y: 742, w: 660, h: 20, style: "glass", ice: false, destructible: true, maxHp: 42, material: "glass" },
        { id: "nn_pad_r",   x: 1210, y: 742, w: 280, h: 24, style: "steel", ice: false, destructible: false },
        { id: "nn_g_m1",    x: 240,  y: 572, w: 420, h: 18, style: "glass", ice: false, destructible: true, maxHp: 40, material: "glass" },
        { id: "nn_g_m2",    x: 940,  y: 572, w: 420, h: 18, style: "glass", ice: false, destructible: true, maxHp: 40, material: "glass" },
        { id: "nn_g_hi_c",  x: 500,  y: 404, w: 600, h: 18, style: "glass", ice: false, destructible: true, maxHp: 40, material: "glass" },
        { id: "nn_g_top_l", x: 190,  y: 256, w: 290, h: 18, style: "glass", ice: false, destructible: true, maxHp: 38, material: "glass" },
        { id: "nn_g_top_r", x: 1120, y: 256, w: 290, h: 18, style: "glass", ice: false, destructible: true, maxHp: 38, material: "glass" },
        { id: "nn_apex",    x: 680,  y: 184, w: 240, h: 18, style: "gold",  ice: false, destructible: false }
      ]),
      bouncePads: Object.freeze([
        { id: "nn_pad_bl", x: 150,  y: 728, w: 78, h: 14, boostVy: -1020 },
        { id: "nn_pad_br", x: 1372, y: 728, w: 78, h: 14, boostVy: -1020 }
      ]),
      barrels: Object.freeze([
        { id: "nn_b1", x: 800, y: 404, platId: "nn_g_hi_c" },
        { id: "nn_b2", x: 800, y: 742, platId: "nn_g_bot" }
      ]),
      spawns: Object.freeze([
        { x: 265, y: 655 }, { x: 1300, y: 655 },
        { x: 430, y: 486 }, { x: 1130, y: 486 },
        { x: 785, y: 318 }, { x: 320, y: 170 },
        { x: 1245, y: 170 }, { x: 785, y: 100 }
      ]),
      crateAnchors: Object.freeze([
        { x: 800, y: 742 }, { x: 450, y: 572 }, { x: 1150, y: 572 },
        { x: 800, y: 404 }, { x: 335, y: 256 }, { x: 1265, y: 256 },
        { x: 800, y: 184 }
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
   * 确定性角色平台物理步进（客户端 60/120Hz 与服务端 30Hz 共用）。
   * 支持 brokenPlatIds（已破碎的可破坏平台集合）与火柴人大乱斗式高速砸台弹跳！
   * 返回事件：{ jumped, doubleJumped, landed, bounced, droppedThrough, slammed }
   */
  function stepFighterPhysics(p, input, map, dt, brokenPlatIds = null) {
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
    const bouncePads = map.bouncePads || [];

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

    // 4. 双层水平速度：操控速度 vx + 击退/后坐力动量 kvx
    const speedBoost = p.smokeBuffActive ? 1.24 : 1.0;
    const targetVx = move * PHYSICS.moveSpeed * speedBoost;
    if (p.grounded) {
      const accel = p.onIce ? PHYSICS.iceAccel : PHYSICS.groundAccel;
      const friction = p.onIce ? PHYSICS.iceFriction : PHYSICS.groundFriction;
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
      if (prevGrounded) {
        p.grounded = false;
        p.onIce = false;
        p.coyoteMs = PHYSICS.coyoteMs;
      }
    }

    // 6. 弹跳板检测（机械跳台 / 霓虹玻璃塔）
    if (bouncePads.length > 0 && p.vy >= -40) {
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
          p.grounded = false;
          p.onIce = false;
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
    stepFighterPhysics,
    detectOutOfBounds
  });
});
