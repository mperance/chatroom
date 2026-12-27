/**
 * Shared Dust2-inspired 3D map geometry, spawn points, weapon specs, and skin specs.
 * Works in both Node.js (require) and Browser (window.FPS3D_SHARED).
 */
(function (root, factory) {
  const exported = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  } else {
    root.FPS3D_SHARED = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const FPS3D_WEAPONS = {
    ak47: {
      id: "ak47",
      slot: 1,
      name: "AK-47 · 狂徒",
      shortName: "AK-47",
      type: "rifle",
      auto: true,
      fireIntervalMs: 105,
      magSize: 25,
      reloadMs: 1750,
      bodyDamage: 36,
      headDamage: 140,
      hipSpread: 0.022,
      adsSpread: 0.0045,
      moveSpreadPenalty: 0.018,
      recoilPitch: 0.024,
      recoilYaw: 0.011,
      adsType: "iron",
      adsFovs: [56],
      range: 120
    },
    m4a1: {
      id: "m4a1",
      slot: 1,
      name: "M4A1-S · 幻影",
      shortName: "M4A1-S",
      type: "rifle",
      auto: true,
      fireIntervalMs: 90,
      magSize: 25,
      reloadMs: 1600,
      bodyDamage: 30,
      headDamage: 112,
      hipSpread: 0.015,
      adsSpread: 0.0032,
      moveSpreadPenalty: 0.013,
      recoilPitch: 0.016,
      recoilYaw: 0.007,
      adsType: "iron",
      adsFovs: [56],
      range: 120
    },
    awp: {
      id: "awp",
      slot: 1,
      name: "AWP · 冥驹",
      shortName: "AWP",
      type: "sniper",
      auto: false,
      fireIntervalMs: 1150,
      magSize: 5,
      reloadMs: 2300,
      bodyDamage: 120,
      limbDamage: 85,
      headDamage: 260,
      hipSpread: 0.09,
      adsSpread: 0.0004,
      moveSpreadPenalty: 0.045,
      recoilPitch: 0.045,
      recoilYaw: 0.012,
      adsType: "scope",
      adsFovs: [32, 16],
      range: 150
    },
    mp9: {
      id: "mp9",
      slot: 1,
      name: "MP9 · 蜂刺",
      shortName: "MP9",
      type: "smg",
      auto: true,
      fireIntervalMs: 66,
      magSize: 30,
      reloadMs: 1450,
      bodyDamage: 22,
      headDamage: 72,
      hipSpread: 0.018,
      adsSpread: 0.0055,
      moveSpreadPenalty: 0.008,
      recoilPitch: 0.012,
      recoilYaw: 0.009,
      adsType: "iron",
      adsFovs: [60],
      speedMult: 1.07,
      range: 85
    },
    nova: {
      id: "nova",
      slot: 1,
      name: "Nova · 新星",
      shortName: "Nova",
      type: "shotgun",
      auto: false,
      pellets: 8,
      fireIntervalMs: 780,
      magSize: 6,
      reloadMs: 1900,
      bodyDamage: 20,
      headDamage: 44,
      hipSpread: 0.068,
      adsSpread: 0.044,
      moveSpreadPenalty: 0.014,
      recoilPitch: 0.048,
      recoilYaw: 0.015,
      adsType: "iron",
      adsFovs: [62],
      range: 42
    },
    deagle: {
      id: "deagle",
      slot: 2,
      name: "沙鹰 · 正义",
      shortName: "沙鹰",
      type: "pistol",
      auto: false,
      fireIntervalMs: 260,
      magSize: 7,
      reloadMs: 1400,
      bodyDamage: 46,
      headDamage: 150,
      hipSpread: 0.016,
      adsSpread: 0.0028,
      moveSpreadPenalty: 0.012,
      recoilPitch: 0.032,
      recoilYaw: 0.01,
      adsType: "iron",
      adsFovs: [60],
      range: 100
    },
    usp: {
      id: "usp",
      slot: 2,
      name: "USP-S · 幽灵",
      shortName: "USP-S",
      type: "pistol",
      auto: false,
      fireIntervalMs: 165,
      magSize: 12,
      reloadMs: 1300,
      bodyDamage: 32,
      headDamage: 108,
      hipSpread: 0.011,
      adsSpread: 0.002,
      moveSpreadPenalty: 0.008,
      recoilPitch: 0.017,
      recoilYaw: 0.005,
      adsType: "iron",
      adsFovs: [62],
      range: 95
    },
    knife: {
      id: "knife",
      slot: 3,
      name: "爪子刀 · 掠夺者",
      shortName: "爪子刀",
      type: "melee",
      auto: false,
      fireIntervalMs: 380,
      heavyIntervalMs: 900,
      magSize: 0,
      reloadMs: 0,
      bodyDamage: 55,
      headDamage: 110,
      heavyBodyDamage: 85,
      heavyHeadDamage: 165,
      backstabDamage: 185,
      hipSpread: 0,
      adsSpread: 0,
      moveSpreadPenalty: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      adsType: "melee",
      adsFovs: [75],
      speedMult: 1.18,
      range: 2.65
    },
    butterfly: {
      id: "butterfly",
      slot: 3,
      name: "蝴蝶刀 · 蝶舞",
      shortName: "蝴蝶刀",
      type: "melee",
      auto: false,
      fireIntervalMs: 380,
      heavyIntervalMs: 900,
      magSize: 0,
      reloadMs: 0,
      bodyDamage: 52,
      headDamage: 105,
      heavyBodyDamage: 82,
      heavyHeadDamage: 160,
      backstabDamage: 180,
      hipSpread: 0,
      adsSpread: 0,
      moveSpreadPenalty: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      adsType: "melee",
      adsFovs: [75],
      speedMult: 1.2,
      range: 2.6
    },
    m9: {
      id: "m9",
      slot: 3,
      name: "M9 刺刀 · 破晓",
      shortName: "M9刺刀",
      type: "melee",
      auto: false,
      fireIntervalMs: 400,
      heavyIntervalMs: 950,
      magSize: 0,
      reloadMs: 0,
      bodyDamage: 60,
      headDamage: 120,
      heavyBodyDamage: 92,
      heavyHeadDamage: 175,
      backstabDamage: 200,
      hipSpread: 0,
      adsSpread: 0,
      moveSpreadPenalty: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      adsType: "melee",
      adsFovs: [75],
      speedMult: 1.16,
      range: 2.8
    },
    skeleton: {
      id: "skeleton",
      slot: 3,
      name: "骷髅匕首 · 影骨",
      shortName: "骷髅刀",
      type: "melee",
      auto: false,
      fireIntervalMs: 370,
      heavyIntervalMs: 880,
      magSize: 0,
      reloadMs: 0,
      bodyDamage: 54,
      headDamage: 108,
      heavyBodyDamage: 84,
      heavyHeadDamage: 162,
      backstabDamage: 185,
      hipSpread: 0,
      adsSpread: 0,
      moveSpreadPenalty: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      adsType: "melee",
      adsFovs: [75],
      speedMult: 1.21,
      range: 2.65
    },
    stiletto: {
      id: "stiletto",
      slot: 3,
      name: "短剑 · 锋翎",
      shortName: "短剑",
      type: "melee",
      auto: false,
      fireIntervalMs: 350,
      heavyIntervalMs: 860,
      magSize: 0,
      reloadMs: 0,
      bodyDamage: 52,
      headDamage: 106,
      heavyBodyDamage: 86,
      heavyHeadDamage: 168,
      backstabDamage: 190,
      hipSpread: 0,
      adsSpread: 0,
      moveSpreadPenalty: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      adsType: "melee",
      adsFovs: [75],
      speedMult: 1.22,
      range: 2.62
    },
    hegrenade: {
      id: "hegrenade",
      slot: 4,
      name: "高爆手雷 · HE",
      shortName: "高爆手雷",
      type: "grenade",
      auto: false,
      fireIntervalMs: 600,
      magSize: 1,
      reloadMs: 0,
      fuseMs: 1850,
      radius: 7.2,
      maxDamage: 98,
      throwSpeed: 24.5,
      lobSpeed: 12.2,
      adsType: "grenade",
      adsFovs: [75],
      speedMult: 1.12,
      range: 48
    },
    smokegrenade: {
      id: "smokegrenade",
      slot: 4,
      name: "烟雾弹 · Smoke",
      shortName: "烟雾弹",
      type: "grenade",
      auto: false,
      fireIntervalMs: 600,
      magSize: 1,
      reloadMs: 0,
      fuseMs: 0,
      smokeSettleSpeed: 0.72,
      smokeSettleDelayMs: 260,
      smokeMaxFlightMs: 12000,
      smokeDurationMs: 18000,
      smokeRadius: 6.4,
      throwSpeed: 24.0,
      lobSpeed: 12.0,
      adsType: "grenade",
      adsFovs: [75],
      speedMult: 1.12,
      range: 48
    },
    flashbang: {
      id: "flashbang",
      slot: 4,
      name: "闪光弹 · Flash",
      shortName: "闪光弹",
      type: "grenade",
      auto: false,
      fireIntervalMs: 600,
      magSize: 1,
      reloadMs: 0,
      fuseMs: 1550,
      flashRadius: 72.0,
      maxFlashMs: 3200,
      throwSpeed: 24.8,
      lobSpeed: 12.5,
      adsType: "grenade",
      adsFovs: [75],
      speedMult: 1.12,
      range: 48
    },
    molotov: {
      id: "molotov",
      slot: 4,
      name: "燃烧弹 · Molotov",
      shortName: "燃烧弹",
      type: "grenade",
      auto: false,
      fireIntervalMs: 600,
      magSize: 1,
      reloadMs: 0,
      fuseMs: 0,
      molotovMaxFlightMs: 2200,
      fireDurationMs: 7000,
      fireRadius: 3.6,
      fireTickMs: 250,
      fireDamagePerTick: 9,
      throwSpeed: 23.0,
      lobSpeed: 12.0,
      adsType: "grenade",
      adsFovs: [75],
      speedMult: 1.12,
      range: 45
    },
    m249_pve: {
      id: "m249_pve",
      slot: 1,
      name: "M249 · 咆哮者",
      shortName: "M249",
      type: "lmg",
      auto: true,
      pveOnly: true,
      fireIntervalMs: 92,
      magSize: 100,
      pveReserveAmmo: 200,
      reloadMs: 3600,
      bodyDamage: 28,
      headDamage: 45,
      hipSpread: 0.028,
      adsSpread: 0.011,
      moveSpreadPenalty: 0.016,
      recoilPitch: 0.017,
      recoilYaw: 0.010,
      adsType: "iron",
      adsFovs: [60],
      speedMult: 0.85,
      range: 110
    },
    aa12_pve: {
      id: "aa12_pve",
      slot: 1,
      name: "AA-12 · 碎骨者",
      shortName: "AA-12",
      type: "shotgun",
      auto: true,
      pveOnly: true,
      pellets: 8,
      fireIntervalMs: 250,
      magSize: 12,
      pveReserveAmmo: 36,
      reloadMs: 2600,
      bodyDamage: 18,
      headDamage: 27,
      hipSpread: 0.062,
      adsSpread: 0.042,
      moveSpreadPenalty: 0.012,
      recoilPitch: 0.028,
      recoilYaw: 0.011,
      adsType: "iron",
      adsFovs: [62],
      speedMult: 0.92,
      range: 36
    },
    mgl_pve: {
      id: "mgl_pve",
      slot: 1,
      name: "MGL · 爆裂者",
      shortName: "MGL",
      type: "launcher",
      auto: false,
      pveOnly: true,
      fireIntervalMs: 800,
      magSize: 6,
      pveReserveAmmo: 12,
      reloadMs: 3200,
      bodyDamage: 160,
      headDamage: 160,
      explosionRadius: 4.5,
      edgeDamage: 60,
      projectileSpeed: 28,
      hipSpread: 0.008,
      adsSpread: 0.003,
      moveSpreadPenalty: 0.008,
      recoilPitch: 0.036,
      recoilYaw: 0.008,
      adsType: "iron",
      adsFovs: [60],
      speedMult: 0.88,
      range: 90
    },
    arc_rifle_pve: {
      id: "arc_rifle_pve",
      slot: 1,
      name: "弧光脉冲步枪",
      shortName: "弧光步枪",
      type: "rifle",
      auto: true,
      pveOnly: true,
      fireIntervalMs: 133,
      magSize: 24,
      pveReserveAmmo: 72,
      reloadMs: 2000,
      bodyDamage: 34,
      headDamage: 61,
      arcDamage: 45,
      arcRadius: 4.5,
      arcMaxTargets: 3,
      arcTriggerHits: 4,
      hipSpread: 0.013,
      adsSpread: 0.0025,
      moveSpreadPenalty: 0.010,
      recoilPitch: 0.014,
      recoilYaw: 0.006,
      adsType: "iron",
      adsFovs: [56],
      speedMult: 0.96,
      range: 120
    },
    medgun_pve: {
      id: "medgun_pve",
      slot: 2,
      name: "纳米注射枪",
      shortName: "注射枪",
      type: "medgun",
      auto: true,
      pveOnly: true,
      fireIntervalMs: 200,
      magSize: 30,
      pveReserveAmmo: 90,
      reloadMs: 1800,
      bodyDamage: 12,
      headDamage: 12,
      healPerSec: 28,
      revivePctPerSec: 0.50,
      slowPct: 0.35,
      slowDurationMs: 2000,
      hipSpread: 0.002,
      adsSpread: 0.001,
      moveSpreadPenalty: 0.002,
      recoilPitch: 0.002,
      recoilYaw: 0.001,
      adsType: "iron",
      adsFovs: [62],
      speedMult: 1.0,
      range: 14
    },
    c4: {
      id: "c4",
      slot: 5,
      name: "C4 高爆炸药包",
      shortName: "C4",
      type: "c4",
      demolitionOnly: true,
      auto: false,
      fireIntervalMs: 300,
      reloadMs: 0,
      magSize: 1,
      bodyDamage: 0,
      headDamage: 0,
      hipSpread: 0,
      adsSpread: 0,
      moveSpreadPenalty: 0,
      adsType: "none",
      adsFovs: [72],
      speedMult: 1.0,
      range: 2.0,
      plantDurationMs: 3200,
      defuseDurationMs: 5000,
      fuseMs: 35000,
      blastRadius: 34,
      maxBlastDamage: 240
    }
  };

  const FPS3D_RARITIES = {
    milspec: {
      id: "milspec",
      order: 1,
      name: "军规级",
      shortName: "军规",
      color: "#4b69ff",
      glow: "rgba(75, 105, 255, 0.35)",
      classroomWeight: 55,
      officialWeight: 79.92,
      recyclePoints: 25
    },
    restricted: {
      id: "restricted",
      order: 2,
      name: "受限",
      shortName: "受限",
      color: "#8847ff",
      glow: "rgba(136, 71, 255, 0.4)",
      classroomWeight: 26,
      officialWeight: 15.98,
      recyclePoints: 50
    },
    classified: {
      id: "classified",
      order: 3,
      name: "保密",
      shortName: "保密",
      color: "#d32ce6",
      glow: "rgba(211, 44, 230, 0.45)",
      classroomWeight: 12,
      officialWeight: 3.2,
      recyclePoints: 110
    },
    covert: {
      id: "covert",
      order: 4,
      name: "隐秘",
      shortName: "隐秘",
      color: "#eb4b4b",
      glow: "rgba(235, 75, 75, 0.55)",
      classroomWeight: 5,
      officialWeight: 0.64,
      recyclePoints: 260
    },
    exceedingly_rare: {
      id: "exceedingly_rare",
      order: 5,
      name: "罕见特殊物品",
      shortName: "罕见金",
      color: "#ffd700",
      glow: "rgba(255, 215, 0, 0.65)",
      classroomWeight: 2,
      officialWeight: 0.26,
      recyclePoints: 600
    }
  };

  const FPS3D_WEARS = [
    { id: "FN", name: "崭新出厂", shortName: "崭新", min: 0.0, max: 0.07, weight: 14, recycleBonus: 0.2 },
    { id: "MW", name: "略有磨损", shortName: "略磨", min: 0.07, max: 0.15, weight: 24, recycleBonus: 0.1 },
    { id: "FT", name: "久经沙场", shortName: "久经", min: 0.15, max: 0.38, weight: 38, recycleBonus: 0 },
    { id: "WW", name: "破损不堪", shortName: "破损", min: 0.38, max: 0.45, weight: 14, recycleBonus: 0 },
    { id: "BS", name: "战痕累累", shortName: "战痕", min: 0.45, max: 1.0, weight: 10, recycleBonus: 0 }
  ];

  const FPS3D_SKINS = {
    default: { id: "default", name: "原版经典", rarity: "milspec", swatch: "#64748b" },
    sand_dune: { id: "sand_dune", name: "沙丘之黄", rarity: "milspec", swatch: "linear-gradient(135deg, #d6bc8b, #a68b5b)" },
    urban_ddpat: { id: "urban_ddpat", name: "都市 DDPAT", rarity: "milspec", swatch: "linear-gradient(135deg, #475569, #94a3b8, #1e293b)" },
    safari_mesh: { id: "safari_mesh", name: "狩猎网格", rarity: "milspec", swatch: "linear-gradient(135deg, #6b724e, #a3a375, #4d5139)" },
    cobalt: { id: "cobalt", name: "钴蓝涂装", rarity: "milspec", swatch: "linear-gradient(135deg, #1d4ed8, #38bdf8, #0f172a)" },
    redline: { id: "redline", name: "红线", rarity: "restricted", swatch: "linear-gradient(135deg, #18181b 60%, #ef4444 75%, #18181b 90%)" },
    cortex: { id: "cortex", name: "脑洞大开", rarity: "restricted", swatch: "linear-gradient(135deg, #18181b 40%, #f472b6 70%, #38bdf8 100%)" },
    blue_steel: { id: "blue_steel", name: "蓝钢", rarity: "restricted", swatch: "linear-gradient(135deg, #334155, #60a5fa, #1e293b)" },
    neon_rider: { id: "neon_rider", name: "霓虹骑士", rarity: "restricted", swatch: "linear-gradient(135deg, #ec4899, #8b5cf6, #06b6d4)" },
    asiimov: { id: "asiimov", name: "二西莫夫", rarity: "classified", swatch: "linear-gradient(135deg, #f8fafc 45%, #f97316 45%, #1e293b 85%)" },
    printstream: { id: "printstream", name: "印花集", rarity: "classified", swatch: "linear-gradient(135deg, #f8fafc 60%, #cbd5e1 75%, #0f172a 90%)" },
    hyper_beast: { id: "hyper_beast", name: "暴怒野兽", rarity: "classified", swatch: "linear-gradient(135deg, #f43f5e, #f59e0b, #06b6d4)" },
    dragon: { id: "dragon", name: "烈焰金龙", rarity: "covert", swatch: "linear-gradient(135deg, #991b1b 50%, #f59e0b 100%)" },
    neo_noir: { id: "neo_noir", name: "黑色魅影", rarity: "covert", swatch: "linear-gradient(135deg, #09090b 35%, #ec4899 70%, #38bdf8 100%)" },
    case_hardened: { id: "case_hardened", name: "表面淬火", rarity: "covert", swatch: "linear-gradient(135deg, #2563eb, #eab308, #7c3aed, #60a5fa)" },
    fade: { id: "fade", name: "渐变之色", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #7c3aed, #ec4899, #facc15)" },
    emerald: { id: "emerald", name: "翡翠多普勒", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #064e3b, #10b981, #6ee7b7)" },
    tiger_tooth: { id: "tiger_tooth", name: "虎牙", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #f59e0b, #fef08a, #78350f)" },
    marble_fade: { id: "marble_fade", name: "大理石渐变", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #ef4444, #eab308, #2563eb)" },
    crimson_web: { id: "crimson_web", name: "深红之网", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #7f1d1d 55%, #dc2626 80%, #111827 100%)" },
    // --- Expanded Collection (+30 Skins -> 50 Total) ---
    glacier_ddpat: { id: "glacier_ddpat", name: "冰川数码", rarity: "milspec", swatch: "linear-gradient(135deg, #e0f2fe, #7dd3fc, #475569)" },
    desert_viper: { id: "desert_viper", name: "荒漠蝰蛇", rarity: "milspec", swatch: "linear-gradient(135deg, #ca8a04, #a16207, #422006)" },
    graphite_slate: { id: "graphite_slate", name: "石墨幽影", rarity: "milspec", swatch: "linear-gradient(135deg, #334155, #1e293b, #0f172a)" },
    copper_oxide: { id: "copper_oxide", name: "赤铜氧化", rarity: "milspec", swatch: "linear-gradient(135deg, #b45309, #2dd4bf, #451a03)" },
    night_ops: { id: "night_ops", name: "夜幕战术", rarity: "milspec", swatch: "linear-gradient(135deg, #0f172a, #1e3a8a, #020617)" },
    citrus_strike: { id: "citrus_strike", name: "酸橙风暴", rarity: "milspec", swatch: "linear-gradient(135deg, #18181b 55%, #a3e635 80%, #18181b 100%)" },
    carbon_gold: { id: "carbon_gold", name: "暗金碳纤", rarity: "restricted", swatch: "linear-gradient(135deg, #18181b 55%, #f59e0b 78%, #18181b 100%)" },
    aurora_pulse: { id: "aurora_pulse", name: "极光脉冲", rarity: "restricted", swatch: "linear-gradient(135deg, #0f172a, #2dd4bf, #a855f7)" },
    mecha_industries: { id: "mecha_industries", name: "机械工业", rarity: "restricted", swatch: "linear-gradient(135deg, #f8fafc 55%, #ef4444 72%, #1e293b 95%)" },
    crimson_bloom: { id: "crimson_bloom", name: "绯红之花", rarity: "restricted", swatch: "linear-gradient(135deg, #18181b, #e11d48, #fb923c)" },
    kumicho_dragon: { id: "kumicho_dragon", name: "银龙跃纹", rarity: "restricted", swatch: "linear-gradient(135deg, #e2e8f0 45%, #94a3b8 70%, #6d28d9 100%)" },
    cobalt_disruption: { id: "cobalt_disruption", name: "钴蓝裂变", rarity: "restricted", swatch: "linear-gradient(135deg, #1e3a8a, #3b82f6, #93c5fd)" },
    toxic_biohazard: { id: "toxic_biohazard", name: "生化毒液", rarity: "restricted", swatch: "linear-gradient(135deg, #09090b 45%, #22c55e 75%, #bef264 100%)" },
    vulcan: { id: "vulcan", name: "火神", rarity: "classified", swatch: "linear-gradient(135deg, #f8fafc 40%, #0f172a 65%, #38bdf8 95%)" },
    fuel_injector: { id: "fuel_injector", name: "燃料喷射器", rarity: "classified", swatch: "linear-gradient(135deg, #facc15 55%, #334155 80%, #f59e0b 100%)" },
    neon_revolution: { id: "neon_revolution", name: "霓虹革命", rarity: "classified", swatch: "linear-gradient(135deg, #ec4899, #22d3ee, #84cc16)" },
    kill_confirmed: { id: "kill_confirmed", name: "击杀确认", rarity: "classified", swatch: "linear-gradient(135deg, #991b1b, #ef4444, #cbd5e1)" },
    the_traitor: { id: "the_traitor", name: "叛逆者", rarity: "classified", swatch: "linear-gradient(135deg, #7f1d1d, #f59e0b, #1e1b4b)" },
    decimator: { id: "decimator", name: "量子破坏者", rarity: "classified", swatch: "linear-gradient(135deg, #09090b, #06b6d4, #e879f9)" },
    howl: { id: "howl", name: "咆哮", rarity: "covert", swatch: "linear-gradient(135deg, #18181b 30%, #dc2626 65%, #f97316 100%)" },
    medusa: { id: "medusa", name: "美杜莎", rarity: "covert", swatch: "linear-gradient(135deg, #0c4a6e, #0284c7, #5eead4)" },
    bloodsport: { id: "bloodsport", name: "血腥运动", rarity: "covert", swatch: "linear-gradient(135deg, #dc2626 48%, #f8fafc 74%, #18181b 100%)" },
    emperor: { id: "emperor", name: "皇帝", rarity: "covert", swatch: "linear-gradient(135deg, #1e3a8a 45%, #2563eb 72%, #facc15 100%)" },
    wild_lotus: { id: "wild_lotus", name: "幽兰野荷", rarity: "covert", swatch: "linear-gradient(135deg, #064e3b 45%, #f43f5e 76%, #fb923c 100%)" },
    oni_taiji: { id: "oni_taiji", name: "鬼面太极", rarity: "covert", swatch: "linear-gradient(135deg, #4c1d95, #dc2626, #facc15)" },
    doppler_ruby: { id: "doppler_ruby", name: "多普勒·红宝石", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #7f1d1d, #ef4444, #fda4af)" },
    doppler_sapphire: { id: "doppler_sapphire", name: "多普勒·蓝宝石", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #1e3a8a, #2563eb, #38bdf8)" },
    doppler_black_pearl: { id: "doppler_black_pearl", name: "多普勒·黑珍珠", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #09090b, #4c1d95, #0f766e)" },
    lore: { id: "lore", name: "传说", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #facc15 55%, #b45309 80%, #14532d 100%)" },
    gamma_doppler: { id: "gamma_doppler", name: "伽马多普勒", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #022c22, #10b981, #22d3ee)" },
    // --- Expanded Collection (+10 AI-Generated Skins -> 60 Total) ---
    rust_coat: { id: "rust_coat", name: "锈蚀铁衣", rarity: "milspec", swatch: "linear-gradient(135deg, #7c2d12, #b45309, #44403c)" },
    sandstorm_mosaic: { id: "sandstorm_mosaic", name: "沙暴马赛克", rarity: "milspec", swatch: "linear-gradient(135deg, #d6b681, #b4653f, #475569)" },
    pharaoh_gilded: { id: "pharaoh_gilded", name: "法老鎏金", rarity: "restricted", swatch: "linear-gradient(135deg, #1d4ed8, #eab308, #14b8a6)" },
    cyber_circuit: { id: "cyber_circuit", name: "脉冲电路", rarity: "restricted", swatch: "linear-gradient(135deg, #09090b 45%, #06b6d4 75%, #ec4899 100%)" },
    obsidian_magma: { id: "obsidian_magma", name: "熔岩黑曜", rarity: "classified", swatch: "linear-gradient(135deg, #111827 35%, #dc2626 70%, #fb923c 100%)" },
    jade_emperor: { id: "jade_emperor", name: "翠玉雕纹", rarity: "classified", swatch: "linear-gradient(135deg, #065f46, #34d399, #eab308)" },
    whiteout_arctic: { id: "whiteout_arctic", name: "极昼冰棱", rarity: "covert", swatch: "linear-gradient(135deg, #f8fafc 45%, #bae6fd 75%, #0284c7 100%)" },
    astral_nebula: { id: "astral_nebula", name: "星穹幻雾", rarity: "covert", swatch: "linear-gradient(135deg, #1e1b4b, #7c3aed, #f472b6, #38bdf8)" },
    damascus_steel: { id: "damascus_steel", name: "大马士革钢", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #1f2937, #9ca3af, #f3f4f6, #4b5563)" },
    ultraviolet_prism: { id: "ultraviolet_prism", name: "紫晶棱光", rarity: "exceedingly_rare", swatch: "linear-gradient(135deg, #3b0764, #8b5cf6, #ec4899, #38bdf8)" }
  };

  const DEFAULT_KEY_PRICE_POINTS = 50;
  const DEFAULT_CASE_PRICE_POINTS = 80;

  const FPS3D_CASES = {
    case_dust2_classic: {
      id: "case_dust2_classic",
      name: "Dust2 经典武器箱",
      subtitle: "沙城军需木箱 · 专属出金：爪子刀",
      accentColor: "#f59e0b",
      badgeText: "DUST2",
      exclusiveKnife: "knife",
      pricePoints: DEFAULT_CASE_PRICE_POINTS,
      pools: {
        milspec: [
          { weaponId: "mp9", skinId: "sand_dune" },
          { weaponId: "nova", skinId: "safari_mesh" },
          { weaponId: "usp", skinId: "rust_coat" },
          { weaponId: "deagle", skinId: "sandstorm_mosaic" }
        ],
        restricted: [
          { weaponId: "ak47", skinId: "redline" },
          { weaponId: "m4a1", skinId: "blue_steel" },
          { weaponId: "usp", skinId: "cortex" }
        ],
        classified: [
          { weaponId: "awp", skinId: "asiimov" },
          { weaponId: "m4a1", skinId: "hyper_beast" }
        ],
        covert: [
          { weaponId: "ak47", skinId: "case_hardened" },
          { weaponId: "awp", skinId: "dragon" }
        ],
        exceedingly_rare: [
          { weaponId: "knife", skinId: "fade" },
          { weaponId: "knife", skinId: "emerald" },
          { weaponId: "knife", skinId: "tiger_tooth" },
          { weaponId: "knife", skinId: "crimson_web" },
          { weaponId: "knife", skinId: "damascus_steel" },
          { weaponId: "knife", skinId: "lore" }
        ]
      }
    },
    case_mirage_legend: {
      id: "case_mirage_legend",
      name: "沙城传奇珍藏箱",
      subtitle: "穹蓝鎏金拱顶匣 · 专属出金：蝴蝶刀",
      accentColor: "#38bdf8",
      badgeText: "LEGEND",
      exclusiveKnife: "butterfly",
      pricePoints: DEFAULT_CASE_PRICE_POINTS,
      pools: {
        milspec: [
          { weaponId: "ak47", skinId: "sandstorm_mosaic" },
          { weaponId: "m4a1", skinId: "urban_ddpat" },
          { weaponId: "mp9", skinId: "cobalt" },
          { weaponId: "nova", skinId: "sand_dune" }
        ],
        restricted: [
          { weaponId: "mp9", skinId: "neon_rider" },
          { weaponId: "deagle", skinId: "pharaoh_gilded" },
          { weaponId: "awp", skinId: "redline" }
        ],
        classified: [
          { weaponId: "deagle", skinId: "printstream" },
          { weaponId: "m4a1", skinId: "printstream" },
          { weaponId: "ak47", skinId: "asiimov" }
        ],
        covert: [
          { weaponId: "m4a1", skinId: "astral_nebula" },
          { weaponId: "ak47", skinId: "neo_noir" }
        ],
        exceedingly_rare: [
          { weaponId: "butterfly", skinId: "fade" },
          { weaponId: "butterfly", skinId: "emerald" },
          { weaponId: "butterfly", skinId: "tiger_tooth" },
          { weaponId: "butterfly", skinId: "marble_fade" },
          { weaponId: "butterfly", skinId: "doppler_ruby" },
          { weaponId: "butterfly", skinId: "ultraviolet_prism" }
        ]
      }
    },
    case_cyber_reactor: {
      id: "case_cyber_reactor",
      name: "赛博反应堆典藏箱",
      subtitle: "钛合金核能密封舱 · 专属出金：骷髅匕首",
      accentColor: "#22d3ee",
      badgeText: "CYBER",
      exclusiveKnife: "skeleton",
      pricePoints: DEFAULT_CASE_PRICE_POINTS,
      pools: {
        milspec: [
          { weaponId: "usp", skinId: "glacier_ddpat" },
          { weaponId: "nova", skinId: "graphite_slate" },
          { weaponId: "mp9", skinId: "citrus_strike" },
          { weaponId: "deagle", skinId: "night_ops" }
        ],
        restricted: [
          { weaponId: "m4a1", skinId: "cyber_circuit" },
          { weaponId: "ak47", skinId: "carbon_gold" },
          { weaponId: "awp", skinId: "aurora_pulse" },
          { weaponId: "deagle", skinId: "cobalt_disruption" }
        ],
        classified: [
          { weaponId: "ak47", skinId: "fuel_injector" },
          { weaponId: "m4a1", skinId: "vulcan" },
          { weaponId: "mp9", skinId: "decimator" },
          { weaponId: "usp", skinId: "kill_confirmed" }
        ],
        covert: [
          { weaponId: "ak47", skinId: "bloodsport" },
          { weaponId: "m4a1", skinId: "whiteout_arctic" }
        ],
        exceedingly_rare: [
          { weaponId: "skeleton", skinId: "damascus_steel" },
          { weaponId: "skeleton", skinId: "doppler_sapphire" },
          { weaponId: "skeleton", skinId: "gamma_doppler" },
          { weaponId: "skeleton", skinId: "doppler_black_pearl" },
          { weaponId: "skeleton", skinId: "ultraviolet_prism" },
          { weaponId: "skeleton", skinId: "crimson_web" }
        ]
      }
    },
    case_crimson_abyss: {
      id: "case_crimson_abyss",
      name: "赤焰深渊珍藏箱",
      subtitle: "黑曜熔岩铁棘箱 · 专属出金：M9 刺刀",
      accentColor: "#f43f5e",
      badgeText: "ABYSS",
      exclusiveKnife: "m9",
      pricePoints: DEFAULT_CASE_PRICE_POINTS,
      pools: {
        milspec: [
          { weaponId: "ak47", skinId: "rust_coat" },
          { weaponId: "m4a1", skinId: "night_ops" },
          { weaponId: "mp9", skinId: "copper_oxide" },
          { weaponId: "usp", skinId: "desert_viper" }
        ],
        restricted: [
          { weaponId: "deagle", skinId: "kumicho_dragon" },
          { weaponId: "usp", skinId: "crimson_bloom" },
          { weaponId: "nova", skinId: "toxic_biohazard" },
          { weaponId: "mp9", skinId: "mecha_industries" }
        ],
        classified: [
          { weaponId: "awp", skinId: "obsidian_magma" },
          { weaponId: "ak47", skinId: "neon_revolution" },
          { weaponId: "usp", skinId: "the_traitor" },
          { weaponId: "m4a1", skinId: "obsidian_magma" }
        ],
        covert: [
          { weaponId: "m4a1", skinId: "howl" },
          { weaponId: "awp", skinId: "medusa" }
        ],
        exceedingly_rare: [
          { weaponId: "m9", skinId: "doppler_ruby" },
          { weaponId: "m9", skinId: "crimson_web" },
          { weaponId: "m9", skinId: "marble_fade" },
          { weaponId: "m9", skinId: "gamma_doppler" },
          { weaponId: "m9", skinId: "damascus_steel" },
          { weaponId: "m9", skinId: "lore" }
        ]
      }
    },
    case_imperial_vault: {
      id: "case_imperial_vault",
      name: "皇室秘境传世箱",
      subtitle: "绯金皇冠宝匣 · 专属出金：短剑",
      accentColor: "#eab308",
      badgeText: "ROYAL",
      exclusiveKnife: "stiletto",
      pricePoints: DEFAULT_CASE_PRICE_POINTS,
      pools: {
        milspec: [
          { weaponId: "awp", skinId: "desert_viper" },
          { weaponId: "deagle", skinId: "copper_oxide" },
          { weaponId: "ak47", skinId: "glacier_ddpat" },
          { weaponId: "nova", skinId: "rust_coat" }
        ],
        restricted: [
          { weaponId: "ak47", skinId: "pharaoh_gilded" },
          { weaponId: "awp", skinId: "carbon_gold" },
          { weaponId: "m4a1", skinId: "cobalt_disruption" },
          { weaponId: "nova", skinId: "crimson_bloom" }
        ],
        classified: [
          { weaponId: "ak47", skinId: "jade_emperor" },
          { weaponId: "deagle", skinId: "fuel_injector" },
          { weaponId: "awp", skinId: "hyper_beast" },
          { weaponId: "m4a1", skinId: "jade_emperor" }
        ],
        covert: [
          { weaponId: "ak47", skinId: "wild_lotus" },
          { weaponId: "awp", skinId: "oni_taiji" },
          { weaponId: "m4a1", skinId: "emperor" }
        ],
        exceedingly_rare: [
          { weaponId: "stiletto", skinId: "lore" },
          { weaponId: "stiletto", skinId: "doppler_black_pearl" },
          { weaponId: "stiletto", skinId: "doppler_sapphire" },
          { weaponId: "stiletto", skinId: "tiger_tooth" },
          { weaponId: "stiletto", skinId: "ultraviolet_prism" },
          { weaponId: "stiletto", skinId: "marble_fade" }
        ]
      }
    }
  };

  function getWearByFloat(floatValue) {
    const f = Number(floatValue);
    if (!Number.isFinite(f)) return FPS3D_WEARS[2];
    for (let i = 0; i < FPS3D_WEARS.length; i++) {
      const w = FPS3D_WEARS[i];
      if (f >= w.min && (f < w.max || i === FPS3D_WEARS.length - 1)) {
        return w;
      }
    }
    return FPS3D_WEARS[FPS3D_WEARS.length - 1];
  }

  function isKnifeWeapon(weaponId) {
    return (
      weaponId === "knife" ||
      weaponId === "butterfly" ||
      weaponId === "m9" ||
      weaponId === "skeleton" ||
      weaponId === "stiletto"
    );
  }

  function isMeleeBackstabPose(attacker, victim) {
    if (!attacker || !victim) return false;
    const dx = victim.x - attacker.x;
    const dz = victim.z - attacker.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 1e-4) return false;
    if (Math.abs((victim.y || 0) - (attacker.y || 0)) > 2.1) return false;
    const vicFwdX = -Math.sin(victim.yaw || 0);
    const vicFwdZ = -Math.cos(victim.yaw || 0);
    const behindDot = (dx * vicFwdX + dz * vicFwdZ) / dist;
    return behindDot > 0.35;
  }

  const FUSION_NEXT_RARITY = {
    milspec: "restricted",
    restricted: "classified",
    classified: "covert"
  };

  function getNextFusionRarity(rarityId) {
    return FUSION_NEXT_RARITY[rarityId] || null;
  }

  function canUseInFusion(item) {
    if (!item || typeof item !== "object") return false;
    if (isKnifeWeapon(item.weaponId)) return false;
    return Boolean(getNextFusionRarity(item.rarity));
  }

  function isWeaponFreeToUse(weaponId) {
    const def = FPS3D_WEAPONS[weaponId];
    return (
      Boolean(def) &&
      !def.pveOnly &&
      !def.demolitionOnly &&
      weaponId !== "butterfly" &&
      weaponId !== "m9" &&
      weaponId !== "skeleton" &&
      weaponId !== "stiletto"
    );
  }

  function getRecycleValue(rarityId, wearId, statTrak = false) {
    const base = FPS3D_RARITIES[rarityId]?.recyclePoints || 20;
    const wearDef = FPS3D_WEARS.find((w) => w.id === wearId);
    const wearBonus = wearDef ? wearDef.recycleBonus : 0;
    const stBonus = statTrak ? 0.4 : 0;
    return Math.max(10, Math.round(base * (1 + wearBonus + stBonus)));
  }

  const GRENADE_GRAVITY = 13.5;
  const GRENADE_ORDER = ["hegrenade", "smokegrenade", "flashbang", "molotov"];

  const DUST2_BLOCKS = [
    // --- Outer Perimeter Walls (Height 8m) ---
    { id: "wall_n", x: -37, y: 0, z: -37, w: 74, h: 8, d: 1.5, mat: "sandstone", kind: "solid" },
    { id: "wall_s", x: -37, y: 0, z: 35.5, w: 74, h: 8, d: 1.5, mat: "sandstone", kind: "solid" },
    { id: "wall_w", x: -37, y: 0, z: -35.5, w: 1.5, h: 8, d: 71, mat: "sandstone", kind: "solid" },
    { id: "wall_e", x: 35.5, y: 0, z: -35.5, w: 1.5, h: 8, d: 71, mat: "sandstone", kind: "solid" },

    // --- T Spawn High Platform & Ramps (South: z +24..+35.5) ---
    { id: "t_plat", x: -16, y: 0, z: 24, w: 32, h: 1.2, d: 11.5, mat: "sandstone_floor", kind: "solid" },
    { id: "t_ramp_mid", x: -4, y: 0, z: 20, w: 8, h: 1.2, d: 4, mat: "sandstone_floor", kind: "ramp", rampAxis: "z", rampDir: 1 },
    { id: "t_ramp_long", x: 16, y: 0, z: 24, w: 4, h: 1.2, d: 6, mat: "sandstone_floor", kind: "ramp", rampAxis: "x", rampDir: -1 },
    { id: "t_ramp_b", x: -20, y: 0, z: 24, w: 4, h: 1.2, d: 6, mat: "sandstone_floor", kind: "ramp", rampAxis: "x", rampDir: 1 },
    { id: "t_cover_c", x: -2, y: 1.2, z: 27, w: 4, h: 1.5, d: 1.8, mat: "crate", kind: "solid" },
    { id: "t_pillar_l", x: -12, y: 1.2, z: 25, w: 2.5, h: 4.5, d: 2.5, mat: "sandstone", kind: "solid" },
    { id: "t_pillar_r", x: 9.5, y: 1.2, z: 25, w: 2.5, h: 4.5, d: 2.5, mat: "sandstone", kind: "solid" },

    // --- Mid Lane & Double Doors (Center: x -9..+9, z -24..+20) ---
    { id: "mid_wall_w1", x: -10.5, y: 0, z: 6, w: 2, h: 6, d: 16, mat: "sandstone", kind: "solid" },
    { id: "mid_wall_w2", x: -10.5, y: 0, z: -22, w: 2, h: 6, d: 20, mat: "sandstone", kind: "solid" },
    { id: "mid_lintel_w", x: -10.5, y: 3.4, z: -2, w: 2, h: 2.6, d: 8, mat: "sandstone", kind: "solid" },
    { id: "mid_wall_e1", x: 10.5, y: 0, z: 6, w: 2.5, h: 6, d: 16, mat: "sandstone", kind: "solid" },
    { id: "mid_wall_e2", x: 13, y: 0, z: -10, w: 2.5, h: 6, d: 16, mat: "sandstone", kind: "solid" },

    // Iconic Mid Double Doors (z = -12) with sniper gap
    { id: "mid_door_frame_l", x: -8.5, y: 0, z: -13, w: 5.5, h: 5.5, d: 1.2, mat: "sandstone", kind: "solid" },
    { id: "mid_door_frame_r", x: 3.5, y: 0, z: -13, w: 5.5, h: 5.5, d: 1.2, mat: "sandstone", kind: "solid" },
    { id: "mid_door_l", x: -3, y: 0, z: -13, w: 2.2, h: 3.8, d: 0.4, mat: "metal_door", kind: "solid" },
    { id: "mid_door_r", x: 1.3, y: 0, z: -13, w: 2.2, h: 3.8, d: 0.4, mat: "metal_door", kind: "solid" },
    { id: "mid_door_top", x: -3, y: 3.8, z: -13, w: 6.5, h: 1.7, d: 1.2, mat: "sandstone", kind: "solid" },

    // Mid X-Box + jump step crate
    { id: "mid_xbox", x: -2.6, y: 0, z: -4, w: 2.5, h: 1.45, d: 3.2, mat: "crate", kind: "solid" },
    { id: "mid_xbox_step", x: -2.6, y: 0, z: -0.8, w: 1.8, h: 0.76, d: 1.4, mat: "crate", kind: "solid" },
    { id: "mid_palm_crate", x: 4.5, y: 0, z: 9, w: 2.4, h: 1.3, d: 2.4, mat: "crate", kind: "solid" },

    // --- A Short / Catwalk ---
    { id: "catwalk_deck", x: 6, y: 0, z: -14, w: 7, h: 1.5, d: 16, mat: "sandstone_floor", kind: "solid" },
    { id: "catwalk_ramp_mid", x: 6, y: 0, z: 2, w: 4.5, h: 1.5, d: 4.5, mat: "sandstone_floor", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "catwalk_parapet", x: 5.5, y: 1.5, z: -11, w: 0.6, h: 1.0, d: 12, mat: "sandstone", kind: "solid" },
    { id: "a_short_turn", x: 13, y: 0, z: -22, w: 6, h: 1.5, d: 12, mat: "sandstone_floor", kind: "solid" },
    { id: "a_short_crate", x: 11, y: 1.5, z: -15.5, w: 1.8, h: 1.2, d: 1.8, mat: "crate", kind: "solid" },

    // --- A Long & Long Doors ---
    { id: "long_doors_w", x: 15.5, y: 0, z: 12, w: 3.5, h: 5.5, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "long_doors_c", x: 22.5, y: 0, z: 12, w: 4.5, h: 5.5, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "long_doors_e", x: 30.5, y: 0, z: 12, w: 5.0, h: 5.5, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "long_doors_roof", x: 15.5, y: 3.8, z: 11.5, w: 20, h: 1.7, d: 4.5, mat: "sandstone", kind: "solid" },
    { id: "long_blue_box", x: 26, y: 0, z: 3, w: 2.8, h: 1.6, d: 2.8, mat: "blue_crate", kind: "solid" },
    { id: "long_pit_wall", x: 31.5, y: 0, z: -4, w: 4, h: 1.3, d: 7, mat: "sandstone", kind: "solid" },
    { id: "long_car_crate", x: 20, y: 0, z: -7, w: 3.2, h: 1.4, d: 2.2, mat: "blue_crate", kind: "solid" },

    // --- A Site ---
    { id: "a_site_plat", x: 19, y: 0, z: -34, w: 16.5, h: 1.5, d: 18, mat: "sandstone_floor", kind: "solid" },
    { id: "a_ramp_long", x: 25, y: 0, z: -16, w: 7, h: 1.5, d: 5, mat: "sandstone_floor", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "a_ramp_ct", x: 14, y: 0, z: -31, w: 5, h: 1.5, d: 6, mat: "sandstone_floor", kind: "ramp", rampAxis: "x", rampDir: 1 },
    { id: "a_site_box1", x: 23, y: 1.5, z: -26, w: 2.6, h: 1.4, d: 2.6, mat: "crate", kind: "solid" },
    { id: "a_site_box2", x: 23.4, y: 2.9, z: -25.6, w: 1.8, h: 1.3, d: 1.8, mat: "crate", kind: "solid" },
    { id: "a_site_box3", x: 29, y: 1.5, z: -22, w: 2.4, h: 1.4, d: 3.2, mat: "crate", kind: "solid" },
    { id: "a_goose_cover", x: 30, y: 1.5, z: -32, w: 3, h: 1.6, d: 1.5, mat: "sandstone", kind: "solid" },

    // --- B Tunnels ---
    { id: "btun_wall_s", x: -35.5, y: 0, z: 18, w: 13, h: 5.5, d: 2, mat: "sandstone", kind: "solid" },
    { id: "btun_pillar1", x: -24, y: 0, z: 6, w: 3, h: 5.0, d: 3, mat: "sandstone", kind: "solid" },
    { id: "btun_crate1", x: -31, y: 0, z: 10, w: 2.4, h: 1.5, d: 2.4, mat: "crate", kind: "solid" },
    { id: "btun_exit_w", x: -35.5, y: 0, z: -8, w: 6, h: 5.5, d: 1.8, mat: "sandstone", kind: "solid" },
    { id: "btun_exit_e", x: -23, y: 0, z: -8, w: 12.5, h: 5.5, d: 1.8, mat: "sandstone", kind: "solid" },
    { id: "btun_roof_1", x: -35.5, y: 4.2, z: -6.2, w: 25, h: 0.9, d: 18, mat: "sandstone_dark", kind: "solid" },

    // --- B Site ---
    { id: "b_plat_back", x: -35.5, y: 0, z: -35.5, w: 10, h: 1.1, d: 11, mat: "sandstone_floor", kind: "solid" },
    { id: "b_plat_ramp", x: -25.5, y: 0, z: -33, w: 4, h: 1.1, d: 5, mat: "sandstone_floor", kind: "ramp", rampAxis: "x", rampDir: -1 },
    { id: "b_site_box1", x: -26, y: 0, z: -22, w: 2.8, h: 1.5, d: 2.8, mat: "crate", kind: "solid" },
    { id: "b_site_box2", x: -25.5, y: 1.5, z: -21.5, w: 1.8, h: 1.2, d: 1.8, mat: "crate", kind: "solid" },
    { id: "b_site_car", x: -32, y: 0, z: -15, w: 2.8, h: 1.4, d: 3.4, mat: "blue_crate", kind: "solid" },
    { id: "b_big_box", x: -20, y: 0, z: -17, w: 3.0, h: 2.2, d: 3.0, mat: "crate", kind: "solid" },
    { id: "b_east_wall1", x: -12, y: 0, z: -35.5, w: 1.8, h: 5.5, d: 8, mat: "sandstone", kind: "solid" },
    { id: "b_window_sill", x: -12, y: 0, z: -27.5, w: 1.8, h: 1.15, d: 5, mat: "sandstone", kind: "solid" },
    { id: "b_window_top", x: -12, y: 3.5, z: -27.5, w: 1.8, h: 2.0, d: 5, mat: "sandstone", kind: "solid" },
    { id: "b_window_step", x: -14.2, y: 0, z: -26.8, w: 2.2, h: 0.65, d: 3.2, mat: "crate", kind: "solid" },
    { id: "b_east_wall2", x: -12, y: 0, z: -22.5, w: 1.8, h: 5.5, d: 4.5, mat: "sandstone", kind: "solid" },
    { id: "b_door_top", x: -12, y: 3.6, z: -18, w: 1.8, h: 1.9, d: 5, mat: "sandstone", kind: "solid" },
    { id: "b_east_wall3", x: -12, y: 0, z: -13, w: 1.8, h: 5.5, d: 5, mat: "sandstone", kind: "solid" },

    // --- CT Spawn & CT Mid Cover ---
    { id: "ct_crate_1", x: 1, y: 0, z: -29, w: 2.6, h: 1.5, d: 2.6, mat: "blue_crate", kind: "solid" },
    { id: "ct_crate_2", x: -7, y: 0, z: -25, w: 2.4, h: 1.4, d: 2.4, mat: "crate", kind: "solid" },
    { id: "ct_mid_wall", x: 8, y: 0, z: -24, w: 3.5, h: 3.2, d: 1.8, mat: "sandstone", kind: "solid" }
  ];

  const DUST2_SPAWNS = {
    red: [
      { x: -7, y: 1.25, z: 31, yaw: 0 },
      { x: 0, y: 1.25, z: 31.5, yaw: 0 },
      { x: 7, y: 1.25, z: 31, yaw: 0 },
      { x: 22, y: 0.05, z: 22, yaw: 0.2 },
      { x: -27, y: 0.05, z: 14, yaw: 0 }
    ],
    blue: [
      { x: -4, y: 0.05, z: -31, yaw: Math.PI },
      { x: 4, y: 0.05, z: -31, yaw: Math.PI },
      { x: 27, y: 1.55, z: -29, yaw: Math.PI - 0.3 },
      { x: -29, y: 1.15, z: -30, yaw: Math.PI + 0.3 },
      { x: -16, y: 0.05, z: -28, yaw: Math.PI }
    ]
  };

  const MAP_BOUNDS = { minX: -35.5, maxX: 35.5, minZ: -35.5, maxZ: 35.5 };
  const PLAYER_RADIUS = 0.42;
  const PLAYER_HEIGHT = 1.75;
  const PLAYER_CROUCH_HEIGHT = 1.22;

  for (const b of DUST2_BLOCKS) {
    b.x2 = b.x + b.w;
    b.y2 = b.y + b.h;
    b.z2 = b.z + b.d;
  }
  const SOLID_BLOCKS = DUST2_BLOCKS.filter((b) => b.kind !== "ramp");
  const RAMP_BLOCKS = DUST2_BLOCKS.filter((b) => b.kind === "ramp");

  // 1v1 Duel Arena Map: exact 1/4 area of standard Dust2 (35.5m x 35.5m vs 71m x 71m)
  const DUEL_MAP_BOUNDS = { minX: -17.75, maxX: 17.75, minZ: -17.75, maxZ: 17.75 };
  const DUEL_BLOCKS = [
    // Perimeter walls (Height 7m)
    { id: "duel_wall_n", x: -18.75, y: 0, z: -18.75, w: 37.5, h: 7, d: 1.0, mat: "sandstone", kind: "solid" },
    { id: "duel_wall_s", x: -18.75, y: 0, z: 17.75, w: 37.5, h: 7, d: 1.0, mat: "sandstone", kind: "solid" },
    { id: "duel_wall_w", x: -18.75, y: 0, z: -17.75, w: 1.0, h: 7, d: 35.5, mat: "sandstone", kind: "solid" },
    { id: "duel_wall_e", x: 17.75, y: 0, z: -17.75, w: 1.0, h: 7, d: 35.5, mat: "sandstone", kind: "solid" },

    // Red (South) spawn platform, ramp & front cover
    { id: "duel_t_plat", x: -8, y: 0, z: 11.5, w: 16, h: 0.9, d: 6.25, mat: "sandstone_floor", kind: "solid" },
    { id: "duel_t_ramp", x: -2.5, y: 0, z: 8.5, w: 5, h: 0.9, d: 3.0, mat: "sandstone_floor", kind: "ramp", rampAxis: "z", rampDir: 1 },
    { id: "duel_t_crate", x: -1.4, y: 0.9, z: 12.2, w: 2.8, h: 1.25, d: 1.2, mat: "crate", kind: "solid" },

    // Blue (North) spawn platform, ramp & front cover
    { id: "duel_ct_plat", x: -8, y: 0, z: -17.75, w: 16, h: 0.9, d: 6.25, mat: "sandstone_floor", kind: "solid" },
    { id: "duel_ct_ramp", x: -2.5, y: 0, z: -11.5, w: 5, h: 0.9, d: 3.0, mat: "sandstone_floor", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "duel_ct_crate", x: -1.4, y: 0.9, z: -13.4, w: 2.8, h: 1.25, d: 1.2, mat: "crate", kind: "solid" },

    // Center Mid X-Box & jump steps
    { id: "duel_mid_xbox", x: -1.6, y: 0, z: -1.2, w: 3.2, h: 1.4, d: 2.4, mat: "crate", kind: "solid" },
    { id: "duel_mid_step_s", x: -0.9, y: 0, z: 1.2, w: 1.8, h: 0.72, d: 1.1, mat: "crate", kind: "solid" },
    { id: "duel_mid_step_n", x: -0.9, y: 0, z: -2.3, w: 1.8, h: 0.72, d: 1.1, mat: "crate", kind: "solid" },

    // Flanking sandstone mid pillars
    { id: "duel_mid_pillar_w", x: -6.2, y: 0, z: -1.2, w: 2.0, h: 4.0, d: 2.4, mat: "sandstone", kind: "solid" },
    { id: "duel_mid_pillar_e", x: 4.2, y: 0, z: -1.2, w: 2.0, h: 4.0, d: 2.4, mat: "sandstone", kind: "solid" },

    // Side lane cover & cargo containers
    { id: "duel_west_blue", x: -13.5, y: 0, z: -1.4, w: 2.6, h: 1.5, d: 2.8, mat: "blue_crate", kind: "solid" },
    { id: "duel_east_blue", x: 10.9, y: 0, z: -1.4, w: 2.6, h: 1.5, d: 2.8, mat: "blue_crate", kind: "solid" },
    { id: "duel_west_wall_s", x: -14.5, y: 0, z: 4.5, w: 3.0, h: 2.4, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "duel_west_wall_n", x: -14.5, y: 0, z: -5.9, w: 3.0, h: 2.4, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "duel_east_wall_s", x: 11.5, y: 0, z: 4.5, w: 3.0, h: 2.4, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "duel_east_wall_n", x: 11.5, y: 0, z: -5.9, w: 3.0, h: 2.4, d: 1.4, mat: "sandstone", kind: "solid" },
    { id: "duel_mid_crate_sw", x: -7.5, y: 0, z: 4.8, w: 2.0, h: 1.3, d: 2.0, mat: "crate", kind: "solid" },
    { id: "duel_mid_crate_ne", x: 5.5, y: 0, z: -6.8, w: 2.0, h: 1.3, d: 2.0, mat: "crate", kind: "solid" }
  ];

  for (const b of DUEL_BLOCKS) {
    b.x2 = b.x + b.w;
    b.y2 = b.y + b.h;
    b.z2 = b.z + b.d;
  }
  const DUEL_SOLID_BLOCKS = DUEL_BLOCKS.filter((b) => b.kind !== "ramp");
  const DUEL_RAMP_BLOCKS = DUEL_BLOCKS.filter((b) => b.kind === "ramp");

  const DUEL_SPAWNS = {
    red: [
      { x: 0, y: 0.95, z: 15.2, yaw: 0 },
      { x: -5.2, y: 0.95, z: 14.8, yaw: -0.15 },
      { x: 5.2, y: 0.95, z: 14.8, yaw: 0.15 }
    ],
    blue: [
      { x: 0, y: 0.95, z: -15.2, yaw: Math.PI },
      { x: -5.2, y: 0.95, z: -14.8, yaw: Math.PI + 0.15 },
      { x: 5.2, y: 0.95, z: -14.8, yaw: Math.PI - 0.15 }
    ]
  };

  // Reactor Core (PvE Boss Raid) Map: 56m x 56m dual-tier ring arena, <= 6 static materials, 28 waypoints
  const REACTOR_MAP_BOUNDS = { minX: -28, maxX: 28, minZ: -28, maxZ: 28 };
  const REACTOR_BLOCKS = [
    // Perimeter blast walls (9.5m tall) + structural buttresses flush against outer walls
    { id: "rc_wall_n", x: -29, y: 0, z: -29, w: 58, h: 9.5, d: 1.0, mat: "dark_wall", kind: "solid" },
    { id: "rc_wall_s", x: -29, y: 0, z: 28, w: 58, h: 9.5, d: 1.0, mat: "dark_wall", kind: "solid" },
    { id: "rc_wall_w", x: -29, y: 0, z: -28, w: 1.0, h: 9.5, d: 56, mat: "dark_wall", kind: "solid" },
    { id: "rc_wall_e", x: 28, y: 0, z: -28, w: 1.0, h: 9.5, d: 56, mat: "dark_wall", kind: "solid" },

    // Wall structural ribs (flush on ±27.4..28 wall edge, leaving >=5.4m 2F walkway)
    { id: "rc_rib_nw1", x: -28.0, y: 0, z: -21.5, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_nw2", x: -28.0, y: 0, z: -6.5, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_sw1", x: -28.0, y: 0, z: 5.6, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_sw2", x: -28.0, y: 0, z: 20.6, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_ne1", x: 27.4, y: 0, z: -21.5, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_ne2", x: 27.4, y: 0, z: -6.5, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_se1", x: 27.4, y: 0, z: 5.6, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_se2", x: 27.4, y: 0, z: 20.6, w: 0.6, h: 9.5, d: 0.9, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_n1", x: -16.5, y: 0, z: -28.0, w: 0.9, h: 9.5, d: 0.6, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_n2", x: 15.6, y: 0, z: -28.0, w: 0.9, h: 9.5, d: 0.6, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_s1", x: -16.5, y: 0, z: 27.4, w: 0.9, h: 9.5, d: 0.6, mat: "pillar_steel", kind: "solid" },
    { id: "rc_rib_s2", x: 15.6, y: 0, z: 27.4, w: 0.9, h: 9.5, d: 0.6, mat: "pillar_steel", kind: "solid" },

    // High overhead industrial ceiling trusses & coolant conduits (y >= 8.2m, purely visual depth)
    { id: "rc_truss_n", x: -28, y: 8.3, z: -11.2, w: 56, h: 0.75, d: 1.6, mat: "dark_wall", kind: "solid" },
    { id: "rc_truss_s", x: -28, y: 8.3, z: 9.6, w: 56, h: 0.75, d: 1.6, mat: "dark_wall", kind: "solid" },
    { id: "rc_truss_w", x: -11.2, y: 8.3, z: -28, w: 1.6, h: 0.75, d: 56, mat: "dark_wall", kind: "solid" },
    { id: "rc_truss_e", x: 9.6, y: 8.3, z: -28, w: 1.6, h: 0.75, d: 56, mat: "dark_wall", kind: "solid" },
    { id: "rc_truss_halo_1", x: -4.2, y: 8.15, z: -4.2, w: 8.4, h: 0.35, d: 0.7, mat: "pillar_steel", kind: "solid" },
    { id: "rc_truss_halo_2", x: -4.2, y: 8.15, z: 3.5, w: 8.4, h: 0.35, d: 0.7, mat: "pillar_steel", kind: "solid" },
    { id: "rc_truss_halo_3", x: -4.2, y: 8.15, z: -3.5, w: 0.7, h: 0.35, d: 7.0, mat: "pillar_steel", kind: "solid" },
    { id: "rc_truss_halo_4", x: 3.5, y: 8.15, z: -3.5, w: 0.7, h: 0.35, d: 7.0, mat: "pillar_steel", kind: "solid" },

    // Central reactor stepped pedestal (5.4m outer hazard plinth, 4.4m steel deck, 2.8m glowing core) + flat floor conduits
    { id: "rc_core_plinth", x: -2.7, y: 0, z: -2.7, w: 5.4, h: 0.14, d: 5.4, mat: "trim_hazard", kind: "solid" },
    { id: "rc_core_base", x: -2.2, y: 0.14, z: -2.2, w: 4.4, h: 0.22, d: 4.4, mat: "pillar_steel", kind: "solid" },
    { id: "rc_core_glow", x: -1.4, y: 0.36, z: -1.4, w: 2.8, h: 0.08, d: 2.8, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_conduit_n", x: -0.35, y: 0, z: -21.8, w: 0.7, h: 0.04, d: 19.1, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_conduit_s", x: -0.35, y: 0, z: 2.7, w: 0.7, h: 0.04, d: 19.3, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_conduit_w", x: -21.8, y: 0, z: -0.35, w: 19.1, h: 0.04, d: 0.7, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_conduit_e", x: 2.7, y: 0, z: -0.35, w: 19.1, h: 0.04, d: 0.7, mat: "emissive_cyan", kind: "solid" },

    // 4 Blast Pillars at (±10, 0, ±10), 4.0m x 8.3m x 4.0m + base plinth, hazard collars, cyan upper bands, and column capitals
    { id: "rc_pillar_nw", x: -12, y: 0, z: -12, w: 4.0, h: 8.3, d: 4.0, mat: "pillar_steel", kind: "solid" },
    { id: "rc_pillar_ne", x: 8, y: 0, z: -12, w: 4.0, h: 8.3, d: 4.0, mat: "pillar_steel", kind: "solid" },
    { id: "rc_pillar_sw", x: -12, y: 0, z: 8, w: 4.0, h: 8.3, d: 4.0, mat: "pillar_steel", kind: "solid" },
    { id: "rc_pillar_se", x: 8, y: 0, z: 8, w: 4.0, h: 8.3, d: 4.0, mat: "pillar_steel", kind: "solid" },
    { id: "rc_pillar_nw_trim", x: -12.06, y: 1.35, z: -12.06, w: 4.12, h: 0.28, d: 4.12, mat: "trim_hazard", kind: "solid" },
    { id: "rc_pillar_ne_trim", x: 7.94, y: 1.35, z: -12.06, w: 4.12, h: 0.28, d: 4.12, mat: "trim_hazard", kind: "solid" },
    { id: "rc_pillar_sw_trim", x: -12.06, y: 1.35, z: 7.94, w: 4.12, h: 0.28, d: 4.12, mat: "trim_hazard", kind: "solid" },
    { id: "rc_pillar_se_trim", x: 7.94, y: 1.35, z: 7.94, w: 4.12, h: 0.28, d: 4.12, mat: "trim_hazard", kind: "solid" },
    { id: "rc_pillar_nw_band", x: -12.06, y: 5.6, z: -12.06, w: 4.12, h: 0.22, d: 4.12, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_pillar_ne_band", x: 7.94, y: 5.6, z: -12.06, w: 4.12, h: 0.22, d: 4.12, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_pillar_sw_band", x: -12.06, y: 5.6, z: 7.94, w: 4.12, h: 0.22, d: 4.12, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_pillar_se_band", x: 7.94, y: 5.6, z: 7.94, w: 4.12, h: 0.22, d: 4.12, mat: "emissive_cyan", kind: "solid" },
    { id: "rc_pillar_nw_cap", x: -12.35, y: 7.6, z: -12.35, w: 4.7, h: 0.7, d: 4.7, mat: "dark_wall", kind: "solid" },
    { id: "rc_pillar_ne_cap", x: 7.65, y: 7.6, z: -12.35, w: 4.7, h: 0.7, d: 4.7, mat: "dark_wall", kind: "solid" },
    { id: "rc_pillar_sw_cap", x: -12.35, y: 7.6, z: 7.65, w: 4.7, h: 0.7, d: 4.7, mat: "dark_wall", kind: "solid" },
    { id: "rc_pillar_se_cap", x: 7.65, y: 7.6, z: 7.65, w: 4.7, h: 0.7, d: 4.7, mat: "dark_wall", kind: "solid" },

    // 2F Ring Gallery (y = 4.0m top, 3.68m clear underneath with underside steel trim beam)
    { id: "rc_ring_n", x: -28, y: 3.8, z: -28, w: 56, h: 0.2, d: 6.0, mat: "concrete_floor", kind: "solid" },
    { id: "rc_ring_s", x: -28, y: 3.8, z: 22, w: 56, h: 0.2, d: 6.0, mat: "concrete_floor", kind: "solid" },
    { id: "rc_ring_w", x: -28, y: 3.8, z: -22, w: 6.0, h: 0.2, d: 44, mat: "concrete_floor", kind: "solid" },
    { id: "rc_ring_e", x: 22, y: 3.8, z: -22, w: 6.0, h: 0.2, d: 44, mat: "concrete_floor", kind: "solid" },
    { id: "rc_ring_beam_n", x: -22.2, y: 3.68, z: -22.25, w: 44.4, h: 0.14, d: 0.25, mat: "pillar_steel", kind: "solid" },
    { id: "rc_ring_beam_s", x: -22.2, y: 3.68, z: 22.0, w: 44.4, h: 0.14, d: 0.25, mat: "pillar_steel", kind: "solid" },
    { id: "rc_ring_beam_w", x: -22.2, y: 3.68, z: -17.2, w: 0.25, h: 0.14, d: 34.4, mat: "pillar_steel", kind: "solid" },
    { id: "rc_ring_beam_e", x: 21.95, y: 3.68, z: -17.2, w: 0.25, h: 0.14, d: 34.4, mat: "pillar_steel", kind: "solid" },

    // 3 2F Turret Balconies protruding 2.5m x 4.0m + turret mounting rim
    { id: "rc_balcony_w", x: -22, y: 3.8, z: -2, w: 2.5, h: 0.2, d: 4.0, mat: "concrete_floor", kind: "solid" },
    { id: "rc_balcony_w_rim", x: -19.65, y: 3.72, z: -2.05, w: 0.2, h: 0.30, d: 4.1, mat: "trim_hazard", kind: "solid" },
    { id: "rc_balcony_e", x: 19.5, y: 3.8, z: -2, w: 2.5, h: 0.2, d: 4.0, mat: "concrete_floor", kind: "solid" },
    { id: "rc_balcony_e_rim", x: 19.45, y: 3.72, z: -2.05, w: 0.2, h: 0.30, d: 4.1, mat: "trim_hazard", kind: "solid" },
    { id: "rc_balcony_n", x: -2, y: 3.8, z: -22, w: 4.0, h: 0.2, d: 2.5, mat: "concrete_floor", kind: "solid" },
    { id: "rc_balcony_n_rim", x: -2.05, y: 3.72, z: -19.65, w: 4.1, h: 0.30, d: 0.2, mat: "trim_hazard", kind: "solid" },

    // Low 2F jump-over hazard curbs (0.42m tall, leaving wide gaps at ramps & balconies)
    { id: "rc_curb_w1", x: -22.2, y: 4.0, z: -16.5, w: 0.35, h: 0.42, d: 13.5, mat: "trim_hazard", kind: "solid" },
    { id: "rc_curb_w2", x: -22.2, y: 4.0, z: 3.0, w: 0.35, h: 0.42, d: 13.5, mat: "trim_hazard", kind: "solid" },
    { id: "rc_curb_e1", x: 21.85, y: 4.0, z: -16.5, w: 0.35, h: 0.42, d: 13.5, mat: "trim_hazard", kind: "solid" },
    { id: "rc_curb_e2", x: 21.85, y: 4.0, z: 3.0, w: 0.35, h: 0.42, d: 13.5, mat: "trim_hazard", kind: "solid" },
    { id: "rc_curb_n1", x: -11.5, y: 4.0, z: -22.2, w: 8.5, h: 0.42, d: 0.35, mat: "trim_hazard", kind: "solid" },
    { id: "rc_curb_n2", x: 3.0, y: 4.0, z: -22.2, w: 8.5, h: 0.42, d: 0.35, mat: "trim_hazard", kind: "solid" },
    { id: "rc_curb_s1", x: -11.5, y: 4.0, z: 21.85, w: 23.0, h: 0.42, d: 0.35, mat: "trim_hazard", kind: "solid" },

    // 4 Wide Ramps connecting 1F (|x|=12) to 2F (|x|=22) + side safety stringers
    { id: "rc_ramp_nw", x: -22, y: 0, z: -22, w: 10, h: 4.0, d: 4.8, mat: "concrete_floor", kind: "ramp", rampAxis: "x", rampDir: -1 },
    { id: "rc_ramp_sw", x: -22, y: 0, z: 17.2, w: 10, h: 4.0, d: 4.8, mat: "concrete_floor", kind: "ramp", rampAxis: "x", rampDir: -1 },
    { id: "rc_ramp_ne", x: 12, y: 0, z: -22, w: 10, h: 4.0, d: 4.8, mat: "concrete_floor", kind: "ramp", rampAxis: "x", rampDir: 1 },
    { id: "rc_ramp_se", x: 12, y: 0, z: 17.2, w: 10, h: 4.0, d: 4.8, mat: "concrete_floor", kind: "ramp", rampAxis: "x", rampDir: 1 },

    // 3 1F Supply Alcoves (glowing green pads + 1.2m armored front cover + side wing caps)
    { id: "rc_supply_pad_w", x: -25.4, y: 0, z: -0.9, w: 1.8, h: 0.12, d: 1.8, mat: "emissive_green", kind: "solid" },
    { id: "rc_supply_cov_w", x: -22.6, y: 0, z: -1.4, w: 0.6, h: 1.2, d: 2.8, mat: "pillar_steel", kind: "solid" },
    { id: "rc_supply_cov_w_top", x: -22.65, y: 1.2, z: -1.45, w: 0.7, h: 0.18, d: 2.9, mat: "trim_hazard", kind: "solid" },
    { id: "rc_supply_pad_e", x: 23.6, y: 0, z: -0.9, w: 1.8, h: 0.12, d: 1.8, mat: "emissive_green", kind: "solid" },
    { id: "rc_supply_cov_e", x: 22.0, y: 0, z: -1.4, w: 0.6, h: 1.2, d: 2.8, mat: "pillar_steel", kind: "solid" },
    { id: "rc_supply_cov_e_top", x: 21.95, y: 1.2, z: -1.45, w: 0.7, h: 0.18, d: 2.9, mat: "trim_hazard", kind: "solid" },
    { id: "rc_supply_pad_s", x: -0.9, y: 0, z: 23.6, w: 1.8, h: 0.12, d: 1.8, mat: "emissive_green", kind: "solid" },
    { id: "rc_supply_cov_s", x: -1.4, y: 0, z: 22.0, w: 2.8, h: 1.2, d: 0.6, mat: "pillar_steel", kind: "solid" },
    { id: "rc_supply_cov_s_top", x: -1.45, y: 1.2, z: 21.95, w: 2.9, h: 0.18, d: 0.7, mat: "trim_hazard", kind: "solid" },

    // 4 Framed Industrial Spawn Gates at (±28 wall face, z=±14): recessed blast shutters + steel side jambs + hazard lintel
    { id: "rc_gate_nw_shut", x: -28.0, y: 0, z: -16.1, w: 0.25, h: 3.4, d: 4.2, mat: "dark_wall", kind: "solid" },
    { id: "rc_gate_nw_top", x: -28.0, y: 3.4, z: -16.6, w: 0.65, h: 0.45, d: 5.2, mat: "trim_hazard", kind: "solid" },
    { id: "rc_gate_nw_j1", x: -28.0, y: 0, z: -16.6, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },
    { id: "rc_gate_nw_j2", x: -28.0, y: 0, z: -11.9, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },

    { id: "rc_gate_sw_shut", x: -28.0, y: 0, z: 11.9, w: 0.25, h: 3.4, d: 4.2, mat: "dark_wall", kind: "solid" },
    { id: "rc_gate_sw_top", x: -28.0, y: 3.4, z: 11.4, w: 0.65, h: 0.45, d: 5.2, mat: "trim_hazard", kind: "solid" },
    { id: "rc_gate_sw_j1", x: -28.0, y: 0, z: 11.4, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },
    { id: "rc_gate_sw_j2", x: -28.0, y: 0, z: 16.1, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },

    { id: "rc_gate_ne_shut", x: 27.75, y: 0, z: -16.1, w: 0.25, h: 3.4, d: 4.2, mat: "dark_wall", kind: "solid" },
    { id: "rc_gate_ne_top", x: 27.35, y: 3.4, z: -16.6, w: 0.65, h: 0.45, d: 5.2, mat: "trim_hazard", kind: "solid" },
    { id: "rc_gate_ne_j1", x: 27.35, y: 0, z: -16.6, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },
    { id: "rc_gate_ne_j2", x: 27.35, y: 0, z: -11.9, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },

    { id: "rc_gate_se_shut", x: 27.75, y: 0, z: 11.9, w: 0.25, h: 3.4, d: 4.2, mat: "dark_wall", kind: "solid" },
    { id: "rc_gate_se_top", x: 27.35, y: 3.4, z: 11.4, w: 0.65, h: 0.45, d: 5.2, mat: "trim_hazard", kind: "solid" },
    { id: "rc_gate_se_j1", x: 27.35, y: 0, z: 11.4, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" },
    { id: "rc_gate_se_j2", x: 27.35, y: 0, z: 16.1, w: 0.65, h: 3.4, d: 0.5, mat: "pillar_steel", kind: "solid" }
  ];

  for (const b of REACTOR_BLOCKS) {
    b.x2 = b.x + b.w;
    b.y2 = b.y + b.h;
    b.z2 = b.z + b.d;
  }
  const REACTOR_SOLID_BLOCKS = REACTOR_BLOCKS.filter((b) => b.kind !== "ramp");
  const REACTOR_RAMP_BLOCKS = REACTOR_BLOCKS.filter((b) => b.kind === "ramp");

  const REACTOR_SPAWNS = {
    blue: [
      { x: -4.5, y: 0.05, z: 21.5, yaw: 0 },
      { x: -1.5, y: 0.05, z: 21.5, yaw: 0 },
      { x: 1.5, y: 0.05, z: 21.5, yaw: 0 },
      { x: 4.5, y: 0.05, z: 21.5, yaw: 0 },
      { x: -3.0, y: 0.05, z: 20.0, yaw: 0 },
      { x: 3.0, y: 0.05, z: 20.0, yaw: 0 }
    ],
    red: [
      { x: 0, y: 0.4, z: 0, yaw: Math.PI }
    ]
  };

  const REACTOR_TURRETS = [
    {
      id: "turret_gatling_w",
      kind: "gatling",
      name: "「火神」加特林机枪塔 (西)",
      x: -20.5,
      y: 4.0,
      z: 0,
      baseYaw: -Math.PI / 2,
      maxYawOffset: (75 * Math.PI) / 180,
      minPitch: (-45 * Math.PI) / 180,
      maxPitch: (20 * Math.PI) / 180,
      damage: 32,
      fireIntervalMs: 75
    },
    {
      id: "turret_gatling_e",
      kind: "gatling",
      name: "「火神」加特林机枪塔 (东)",
      x: 20.5,
      y: 4.0,
      z: 0,
      baseYaw: Math.PI / 2,
      maxYawOffset: (75 * Math.PI) / 180,
      minPitch: (-45 * Math.PI) / 180,
      maxPitch: (20 * Math.PI) / 180,
      damage: 32,
      fireIntervalMs: 75
    },
    {
      id: "turret_railgun_n",
      kind: "railgun",
      name: "「天罚」电磁轨道炮",
      x: 0,
      y: 4.0,
      z: -20.5,
      baseYaw: Math.PI,
      maxYawOffset: (60 * Math.PI) / 180,
      minPitch: (-45 * Math.PI) / 180,
      maxPitch: (15 * Math.PI) / 180,
      damage: 900,
      coreDamage: 1800,
      chargeMs: 1200,
      cooldownMs: 18000
    }
  ];

  const REACTOR_SUPPLY_STATIONS = [
    { id: "ammo_west", name: "西侧弹药补给站", x: -24.5, y: 0, z: 0 },
    { id: "ammo_east", name: "东侧弹药补给站", x: 24.5, y: 0, z: 0 },
    { id: "ammo_south", name: "南侧弹药补给站", x: 0, y: 0, z: 24.5 }
  ];

  const REACTOR_SPAWN_GATES = [
    { id: "gate_nw", x: -25.0, y: 0, z: -14.0 },
    { id: "gate_ne", x: 25.0, y: 0, z: -14.0 },
    { id: "gate_sw", x: -25.0, y: 0, z: 14.0 },
    { id: "gate_se", x: 25.0, y: 0, z: 14.0 }
  ];

  // 28 connected waypoints: 8 inner + 8 outer ring + 8 ramp ends + 4 2F cardinal
  const REACTOR_WAYPOINTS = [
    { id: "in_n", x: 0, y: 0, z: -6.5, neighbors: ["in_nw", "in_ne", "out_n"] },
    { id: "in_ne", x: 5.5, y: 0, z: -5.5, neighbors: ["in_n", "in_e"] },
    { id: "in_e", x: 6.5, y: 0, z: 0, neighbors: ["in_ne", "in_se", "out_e"] },
    { id: "in_se", x: 5.5, y: 0, z: 5.5, neighbors: ["in_e", "in_s"] },
    { id: "in_s", x: 0, y: 0, z: 6.5, neighbors: ["in_se", "in_sw", "out_s"] },
    { id: "in_sw", x: -5.5, y: 0, z: 5.5, neighbors: ["in_s", "in_w"] },
    { id: "in_w", x: -6.5, y: 0, z: 0, neighbors: ["in_sw", "in_nw", "out_w"] },
    { id: "in_nw", x: -5.5, y: 0, z: -5.5, neighbors: ["in_w", "in_n"] },

    { id: "out_n", x: 0, y: 0, z: -15.5, neighbors: ["in_n", "out_nw", "out_ne", "ramp_nw_bot", "ramp_ne_bot"] },
    { id: "out_ne", x: 15.5, y: 0, z: -14.0, neighbors: ["out_n", "out_e", "ramp_ne_bot"] },
    { id: "out_e", x: 16.5, y: 0, z: 0, neighbors: ["in_e", "out_ne", "out_se"] },
    { id: "out_se", x: 15.5, y: 0, z: 14.0, neighbors: ["out_e", "out_s", "ramp_se_bot"] },
    { id: "out_s", x: 0, y: 0, z: 15.5, neighbors: ["in_s", "out_se", "out_sw", "ramp_sw_bot", "ramp_se_bot"] },
    { id: "out_sw", x: -15.5, y: 0, z: 14.0, neighbors: ["out_s", "out_w", "ramp_sw_bot"] },
    { id: "out_w", x: -16.5, y: 0, z: 0, neighbors: ["in_w", "out_sw", "out_nw"] },
    { id: "out_nw", x: -15.5, y: 0, z: -14.0, neighbors: ["out_w", "out_n", "ramp_nw_bot"] },

    { id: "ramp_nw_bot", x: -11.0, y: 0, z: -19.6, neighbors: ["out_n", "out_nw", "ramp_nw_top"] },
    { id: "ramp_nw_top", x: -23.5, y: 4.0, z: -19.6, neighbors: ["ramp_nw_bot", "top_w", "top_n"] },
    { id: "ramp_ne_bot", x: 11.0, y: 0, z: -19.6, neighbors: ["out_n", "out_ne", "ramp_ne_top"] },
    { id: "ramp_ne_top", x: 23.5, y: 4.0, z: -19.6, neighbors: ["ramp_ne_bot", "top_e", "top_n"] },
    { id: "ramp_sw_bot", x: -11.0, y: 0, z: 19.6, neighbors: ["out_s", "out_sw", "ramp_sw_top"] },
    { id: "ramp_sw_top", x: -23.5, y: 4.0, z: 19.6, neighbors: ["ramp_sw_bot", "top_w", "top_s"] },
    { id: "ramp_se_bot", x: 11.0, y: 0, z: 19.6, neighbors: ["out_s", "out_se", "ramp_se_top"] },
    { id: "ramp_se_top", x: 23.5, y: 4.0, z: 19.6, neighbors: ["ramp_se_bot", "top_e", "top_s"] },

    { id: "top_w", x: -24.5, y: 4.0, z: 0, neighbors: ["ramp_nw_top", "ramp_sw_top"] },
    { id: "top_e", x: 24.5, y: 4.0, z: 0, neighbors: ["ramp_ne_top", "ramp_se_top"] },
    { id: "top_n", x: 0, y: 4.0, z: -24.5, neighbors: ["ramp_nw_top", "ramp_ne_top"] },
    { id: "top_s", x: 0, y: 4.0, z: 24.5, neighbors: ["ramp_sw_top", "ramp_se_top"] }
  ];

  const INFERNO_MAP_BOUNDS = { minX: -48, maxX: 48, minZ: -42, maxZ: 42 };
  const INFERNO_BLOCKS = [
    // --- Outer Tuscan Village Perimeter Walls (Height 10m) ---
    { id: "inf_wall_n", x: -49.5, y: 0, z: -43.5, w: 99, h: 10.0, d: 1.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_wall_s", x: -49.5, y: 0, z: 42, w: 99, h: 10.0, d: 1.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_wall_w", x: -49.5, y: 0, z: -42, w: 1.5, h: 10.0, d: 84, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_wall_e", x: 48, y: 0, z: -42, w: 1.5, h: 10.0, d: 84, mat: "inferno_stucco", kind: "solid" },

    // --- Northwest Village Block Massing West of Banana & B (Matches CS2 Radar NW Void) ---
    { id: "inf_nw_blk_top", x: -48, y: 0, z: -42, w: 27.0, h: 7.4, d: 18.0, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_nw_roof_top", x: -48, y: 7.4, z: -42, w: 27.4, h: 0.9, d: 18.4, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_nw_blk_ban_w", x: -48, y: 0, z: -24, w: 27.0, h: 7.0, d: 4.5, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_nw_blk_ban_mid", x: -48, y: 0, z: -19.5, w: 30.0, h: 7.2, d: 21.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_nw_roof_ban_w", x: -48, y: 7.2, z: -24.2, w: 30.4, h: 0.9, d: 26.4, mat: "inferno_terracotta", kind: "solid" },

    // --- Southwest T Spawn Courtyard, Bell Tower & Fork (y = 0) ---
    { id: "inf_t_belltower", x: -48, y: 0, z: 2.0, w: 5.5, h: 11.2, d: 7.0, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_t_belltower_roof", x: -48, y: 11.2, z: 1.7, w: 6.1, h: 1.4, d: 7.6, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_t_sw_house", x: -48, y: 0, z: 24.5, w: 24.0, h: 6.8, d: 17.5, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_t_sw_roof", x: -48, y: 6.8, z: 24.3, w: 24.4, h: 0.9, d: 17.9, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_t_pillar_1", x: -35.5, y: 0, z: 10.5, w: 1.4, h: 4.2, d: 1.4, mat: "inferno_brick", kind: "solid" },
    { id: "inf_t_pillar_2", x: -35.5, y: 0, z: 19.5, w: 1.4, h: 4.2, d: 1.4, mat: "inferno_brick", kind: "solid" },
    { id: "inf_t_porch_roof", x: -42.5, y: 4.2, z: 9.5, w: 8.8, h: 0.7, d: 13.0, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_t_cart", x: -38.5, y: 0, z: 4.0, w: 2.4, h: 1.25, d: 2.2, mat: "inferno_wood", kind: "solid" },
    { id: "inf_t_mid_divider", x: -30.5, y: 0, z: 12.5, w: 8.0, h: 6.4, d: 6.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_t_mid_div_roof", x: -30.7, y: 6.4, z: 12.3, w: 8.4, h: 0.8, d: 6.9, mat: "inferno_terracotta", kind: "solid" },

    // --- Sweeping Uphill Banana (Bot Mid -> Logs/Barrels -> Arch Bridge -> Car/Halfwall -> B Gate) ---
    { id: "inf_ban_ramp_1", x: -18.0, y: 0, z: -8.0, w: 10.5, h: 0.7, d: 6.0, mat: "inferno_cobble", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "inf_ban_mid_plat", x: -18.0, y: 0, z: -14.0, w: 10.5, h: 0.7, d: 6.0, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_ban_ramp_2_sub", x: -18.0, y: 0, z: -20.0, w: 10.5, h: 0.7, d: 6.0, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_ban_ramp_2", x: -18.0, y: 0.7, z: -20.0, w: 10.5, h: 0.7, d: 6.0, mat: "inferno_cobble", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "inf_ban_top_plat", x: -21.0, y: 0, z: -24.0, w: 15.0, h: 1.4, d: 4.0, mat: "inferno_cobble", kind: "solid" },
    // Banana Overhead Tuscan Bridge Arch (Matches Reference Photo)
    { id: "inf_ban_bridge", x: -18.0, y: 4.5, z: -13.0, w: 10.5, h: 2.8, d: 2.6, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_ban_bridge_roof", x: -18.2, y: 7.3, z: -13.2, w: 10.9, h: 0.6, d: 3.0, mat: "inferno_terracotta", kind: "solid" },
    // Stacked Wine Barrels (West wall) & Metal Gate Crate Alcove (East wall)
    { id: "inf_ban_barrel_b1", x: -17.8, y: 0.7, z: -11.5, w: 1.6, h: 1.15, d: 3.2, mat: "inferno_wood", kind: "solid" },
    { id: "inf_ban_barrel_top", x: -17.6, y: 1.85, z: -11.0, w: 1.2, h: 0.85, d: 2.2, mat: "inferno_wood", kind: "solid" },
    { id: "inf_ban_grille_crate", x: -8.8, y: 0.7, z: -11.2, w: 1.3, h: 1.35, d: 2.6, mat: "inferno_slate", kind: "solid" },
    // Top Banana Car, Sandbags (West Alcove) & Brick Halfwall (East)
    { id: "inf_ban_car", x: -20.6, y: 1.4, z: -23.6, w: 3.0, h: 1.35, d: 3.4, mat: "inferno_slate", kind: "solid" },
    { id: "inf_ban_car_hood", x: -20.6, y: 1.4, z: -20.2, w: 3.0, h: 0.7, d: 1.1, mat: "inferno_wood", kind: "solid" },
    { id: "inf_ban_sandbags", x: -19.6, y: 1.4, z: -20.4, w: 2.0, h: 1.2, d: 1.3, mat: "inferno_paving", kind: "solid" },
    { id: "inf_ban_halfwall", x: -8.8, y: 1.4, z: -23.4, w: 2.8, h: 1.32, d: 1.1, mat: "inferno_brick", kind: "solid" },
    // B Gate Archway into B Bombsite
    { id: "inf_b_gate_w", x: -21.0, y: 1.4, z: -25.4, w: 6.5, h: 5.8, d: 1.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_b_gate_e", x: -7.5, y: 1.4, z: -25.4, w: 3.5, h: 5.8, d: 1.5, mat: "inferno_brick", kind: "solid" },
    { id: "inf_b_gate_top", x: -14.5, y: 5.4, z: -25.4, w: 7.0, h: 1.8, d: 1.5, mat: "inferno_terracotta", kind: "solid" },

    // --- B Bombsite Courtyard (y = 1.4m): Red Fountain Ring, Blue-Tarp Oranges & Newbox, Dark & Coffins ---
    { id: "inf_b_site_floor", x: -21.0, y: 0, z: -42.0, w: 22.0, h: 1.4, d: 18.0, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_b_red_plaza", x: -15.5, y: 1.4, z: -36.5, w: 11.0, h: 0.04, d: 11.0, mat: "inferno_terracotta_tile", kind: "solid" },
    { id: "inf_b_fountain_base", x: -12.7, y: 1.44, z: -33.7, w: 5.4, h: 0.52, d: 5.4, mat: "inferno_paving", kind: "solid" },
    { id: "inf_b_fountain_water", x: -11.9, y: 1.96, z: -32.9, w: 3.8, h: 0.14, d: 3.8, mat: "inferno_fountain", kind: "solid" },
    { id: "inf_b_fountain_post", x: -10.75, y: 2.10, z: -31.75, w: 1.5, h: 1.65, d: 1.5, mat: "inferno_paving", kind: "solid" },
    { id: "inf_b_fountain_bowl", x: -11.25, y: 3.75, z: -32.25, w: 2.5, h: 0.38, d: 2.5, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_b_first_orange", x: -4.2, y: 1.4, z: -34.5, w: 2.6, h: 1.48, d: 2.6, mat: "inferno_wood", kind: "solid" },
    { id: "inf_b_second_orange", x: -3.8, y: 2.88, z: -34.1, w: 1.8, h: 1.12, d: 1.8, mat: "inferno_wood", kind: "solid" },
    { id: "inf_b_orange_tarp", x: -3.9, y: 4.00, z: -34.2, w: 2.0, h: 0.14, d: 2.0, mat: "inferno_blue_tarp", kind: "solid" },
    { id: "inf_b_newbox", x: -4.0, y: 1.4, z: -28.6, w: 2.4, h: 1.48, d: 2.6, mat: "inferno_wood", kind: "solid" },
    { id: "inf_b_newbox_tarp", x: -4.1, y: 2.88, z: -28.7, w: 2.6, h: 0.14, d: 2.8, mat: "inferno_blue_tarp", kind: "solid" },
    { id: "inf_b_newbox_step", x: -4.0, y: 1.4, z: -26.0, w: 1.4, h: 0.72, d: 1.0, mat: "inferno_wood", kind: "solid" },
    { id: "inf_b_dark_pillar", x: -16.8, y: 1.4, z: -35.5, w: 1.5, h: 3.5, d: 1.5, mat: "inferno_brick", kind: "solid" },
    { id: "inf_b_dark_roof", x: -21.0, y: 4.9, z: -41.5, w: 5.5, h: 0.7, d: 10.5, mat: "inferno_wood", kind: "solid" },
    { id: "inf_b_dark_crate", x: -20.5, y: 1.4, z: -39.5, w: 2.2, h: 1.35, d: 2.2, mat: "inferno_wood", kind: "solid" },
    { id: "inf_b_coffin_1", x: -11.8, y: 1.4, z: -41.5, w: 3.0, h: 1.45, d: 2.2, mat: "inferno_brick", kind: "solid" },
    { id: "inf_b_coffin_2", x: -11.3, y: 2.85, z: -41.1, w: 2.0, h: 0.95, d: 1.4, mat: "inferno_wood", kind: "solid" },

    // --- Church (教堂) Vaulted Interior Hall (Upper Retake Path NE of B -> CT Garden) ---
    { id: "inf_church_floor_w", x: 1.0, y: 0, z: -41.5, w: 7.0, h: 1.4, d: 10.0, mat: "inferno_terracotta_tile", kind: "solid" },
    { id: "inf_church_ramp_sub", x: 8.0, y: 0, z: -41.5, w: 6.0, h: 0.8, d: 10.0, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_church_ramp", x: 8.0, y: 0.8, z: -40.5, w: 6.0, h: 0.6, d: 8.0, mat: "inferno_terracotta_tile", kind: "ramp", rampAxis: "x", rampDir: -1 },
    { id: "inf_church_n_wall", x: 1.0, y: 1.4, z: -42.0, w: 17.5, h: 6.2, d: 1.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_church_s_wall", x: 1.0, y: 0.8, z: -32.5, w: 17.5, h: 6.8, d: 2.0, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_church_apse_n", x: -1.0, y: 1.4, z: -42.0, w: 2.5, h: 8.4, d: 3.0, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_church_apse_s", x: -1.0, y: 1.4, z: -34.0, w: 2.5, h: 8.4, d: 3.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_church_apse_top", x: -1.0, y: 5.4, z: -39.0, w: 2.5, h: 4.4, d: 5.0, mat: "inferno_brick", kind: "solid" },
    { id: "inf_church_apse_roof", x: -1.2, y: 9.8, z: -42.2, w: 3.0, h: 1.0, d: 11.9, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_church_col_n1", x: 4.0, y: 1.4, z: -40.5, w: 1.2, h: 5.4, d: 1.2, mat: "inferno_paving", kind: "solid" },
    { id: "inf_church_col_s1", x: 4.0, y: 1.4, z: -33.7, w: 1.2, h: 5.4, d: 1.2, mat: "inferno_paving", kind: "solid" },
    { id: "inf_church_col_n2", x: 11.0, y: 0.8, z: -40.5, w: 1.2, h: 6.0, d: 1.2, mat: "inferno_paving", kind: "solid" },
    { id: "inf_church_col_s2", x: 11.0, y: 0.8, z: -33.7, w: 1.2, h: 6.0, d: 1.2, mat: "inferno_paving", kind: "solid" },
    { id: "inf_church_vault_wood", x: 1.5, y: 6.8, z: -41.5, w: 17.0, h: 0.8, d: 10.5, mat: "inferno_wood", kind: "solid" },
    { id: "inf_church_roof", x: 1.3, y: 7.6, z: -41.8, w: 17.4, h: 1.0, d: 11.1, mat: "inferno_terracotta", kind: "solid" },

    // --- Construction / B-Short Lower Retake Loop (z: -30.5..-22, slopes 1.4m -> 0.8m East into CT Ruins) ---
    { id: "inf_const_plat_w", x: -6.0, y: 0, z: -30.5, w: 14.0, h: 1.4, d: 8.5, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_const_ramp_sub", x: 8.0, y: 0, z: -30.5, w: 6.0, h: 0.8, d: 8.5, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_const_ramp", x: 8.0, y: 0.8, z: -30.5, w: 6.0, h: 0.6, d: 8.5, mat: "inferno_paving", kind: "ramp", rampAxis: "x", rampDir: -1 },
    { id: "inf_const_red_trim", x: 1.0, y: 1.4, z: -23.0, w: 3.5, h: 4.5, d: 1.0, mat: "inferno_red_wall", kind: "solid" },

    // --- Central Village Block Separating Banana/Construction (N) from Mid Avenue (S) ---
    { id: "inf_central_house_w", x: -7.5, y: 0, z: -22.0, w: 13.0, h: 6.8, d: 24.0, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_central_house_e", x: 5.5, y: 0, z: -22.0, w: 11.5, h: 7.6, d: 24.0, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_central_roof", x: -7.7, y: 6.8, z: -22.2, w: 24.9, h: 0.9, d: 24.4, mat: "inferno_terracotta", kind: "solid" },

    // --- Mid Avenue (West -> East Climbing Ramp y=0->0.8m), Underpass (Mexico) & Second Mid Piazza ---
    { id: "inf_mid_cart", x: -3.5, y: 0, z: 3.5, w: 2.6, h: 1.35, d: 2.2, mat: "inferno_wood", kind: "solid" },
    { id: "inf_mid_ramp", x: 4.0, y: 0, z: 2.0, w: 8.0, h: 0.8, d: 8.0, mat: "inferno_cobble", kind: "ramp", rampAxis: "x", rampDir: 1 },
    { id: "inf_mid_south_w", x: -18.0, y: 0, z: 10.0, w: 7.0, h: 6.4, d: 12.0, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_mid_south_roof_w", x: -18.2, y: 6.4, z: 9.8, w: 7.4, h: 0.8, d: 12.4, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_underpass_roof", x: -11.0, y: 3.1, z: 10.0, w: 6.0, h: 3.3, d: 12.0, mat: "inferno_brick", kind: "solid" },
    { id: "inf_underpass_cap", x: -11.0, y: 6.4, z: 9.8, w: 6.0, h: 0.8, d: 12.4, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_mid_south_e", x: -5.0, y: 0, z: 10.0, w: 17.0, h: 6.6, d: 12.5, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_mid_south_roof_e", x: -5.2, y: 6.6, z: 9.8, w: 17.4, h: 0.8, d: 12.9, mat: "inferno_terracotta", kind: "solid" },
    // Alley Ramp climbing North from Second Mid (y=0) to Top Mid (y=0.8m)
    { id: "inf_sec_to_topmid_ramp", x: 12.0, y: 0, z: 12.0, w: 7.5, h: 0.8, d: 10.5, mat: "inferno_paving", kind: "ramp", rampAxis: "z", rampDir: -1 },
    // Second Mid / Alt Mid Bazaar Perimeter (Podium Zone x:-10..+10, z:25..39 kept wide clear!)
    { id: "inf_altmid_island_w", x: -18.5, y: 0, z: 27.5, w: 6.0, h: 6.4, d: 8.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_altmid_roof_w", x: -18.7, y: 6.4, z: 27.3, w: 6.4, h: 0.8, d: 8.9, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_altmid_cart", x: -11.5, y: 0, z: 38.5, w: 2.6, h: 1.3, d: 2.2, mat: "inferno_wood", kind: "solid" },

    // --- Eastern Courtyard Base Slabs (y = 0.8m across Top Mid, Arch, CT Ruins, CT Spawn, Library, Moto, A Site) ---
    { id: "inf_topmid_slab", x: 12.0, y: 0, z: 2.0, w: 12.0, h: 0.8, d: 10.0, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_arch_ct_slab", x: 14.0, y: 0, z: -42.0, w: 34.0, h: 0.8, d: 44.0, mat: "inferno_cobble", kind: "solid" },
    { id: "inf_moto_short_slab", x: 19.5, y: 0, z: 2.0, w: 28.5, h: 0.8, d: 22.0, mat: "inferno_cobble", kind: "solid" },

    // --- Archway, CT Spawn Courtyard, CT Well & Library-Moto Loop (y = 0.8m) ---
    { id: "inf_arch_l", x: 17.0, y: 0.8, z: -5.0, w: 1.3, h: 4.0, d: 1.8, mat: "inferno_brick", kind: "solid" },
    { id: "inf_arch_r", x: 23.2, y: 0.8, z: -5.0, w: 1.3, h: 4.0, d: 1.8, mat: "inferno_brick", kind: "solid" },
    { id: "inf_arch_top", x: 17.0, y: 4.8, z: -5.0, w: 7.5, h: 1.8, d: 1.8, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_arch_library_blk", x: 24.5, y: 0.8, z: -19.0, w: 8.5, h: 6.4, d: 17.0, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_arch_library_roof", x: 24.3, y: 7.2, z: -19.2, w: 8.9, h: 0.9, d: 17.4, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_ct_north_house", x: 35.0, y: 0.8, z: -42.0, w: 13.0, h: 6.6, d: 10.5, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_ct_north_roof", x: 34.8, y: 7.4, z: -42.0, w: 13.2, h: 0.9, d: 10.9, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_ct_well", x: 38.0, y: 0.8, z: -28.0, w: 2.6, h: 1.1, d: 2.6, mat: "inferno_brick", kind: "solid" },
    { id: "inf_ct_well_water", x: 38.6, y: 1.9, z: -27.4, w: 1.4, h: 0.08, d: 1.4, mat: "inferno_fountain", kind: "solid" },
    { id: "inf_ct_crate", x: 34.5, y: 0.8, z: -16.5, w: 2.4, h: 1.35, d: 2.4, mat: "inferno_wood", kind: "solid" },
    { id: "inf_library_east_house", x: 42.5, y: 0.8, z: -10.5, w: 5.5, h: 6.4, d: 14.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_library_east_roof", x: 42.3, y: 7.2, z: -10.7, w: 5.7, h: 0.9, d: 14.9, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_library_pillar", x: 33.0, y: 0.8, z: -7.5, w: 2.2, h: 1.35, d: 2.2, mat: "inferno_wood", kind: "solid" },
    { id: "inf_moto_box", x: 26.0, y: 0.8, z: -0.5, w: 2.6, h: 1.35, d: 2.2, mat: "inferno_wood", kind: "solid" },

    // --- 2F A Apartments, Boiler Approach & Balcony (y = 3.2m overlooking A Site & Sunken Pit) ---
    { id: "inf_apps_stairs_lower", x: 11.5, y: 0, z: 33.0, w: 8.5, h: 1.6, d: 5.0, mat: "inferno_paving", kind: "ramp", rampAxis: "x", rampDir: 1 },
    { id: "inf_apps_stairs_landing", x: 20.0, y: 0, z: 31.0, w: 11.0, h: 1.6, d: 8.0, mat: "inferno_paving", kind: "solid" },
    { id: "inf_apps_stairs_upper_sub", x: 19.5, y: 0, z: 25.5, w: 15.5, h: 1.6, d: 5.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_apps_sub_side_w", x: 19.5, y: 1.6, z: 25.5, w: 3.5, h: 1.3, d: 5.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_apps_sub_side_e", x: 31.0, y: 1.6, z: 25.5, w: 4.0, h: 1.3, d: 5.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_apps_stairs_upper", x: 23.0, y: 1.6, z: 25.5, w: 8.0, h: 1.6, d: 5.5, mat: "inferno_wood", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "inf_apps_under_wall", x: 19.5, y: 0, z: 24.0, w: 15.5, h: 2.9, d: 1.5, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_apps_wall_mid_n", x: 24.0, y: 3.2, z: 24.0, w: 5.5, h: 3.6, d: 0.8, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_apps_floor_lip", x: 19.5, y: 2.9, z: 24.0, w: 15.5, h: 0.3, d: 1.5, mat: "inferno_wood", kind: "solid" },
    { id: "inf_apps_floor_e", x: 31.0, y: 2.9, z: 25.5, w: 4.0, h: 0.3, d: 6.0, mat: "inferno_wood", kind: "solid" },
    { id: "inf_apps_floor_w", x: 19.5, y: 2.9, z: 25.5, w: 3.5, h: 0.3, d: 6.0, mat: "inferno_wood", kind: "solid" },
    { id: "inf_boiler_ramp", x: 19.5, y: 0.8, z: 14.0, w: 4.5, h: 2.4, d: 10.0, mat: "inferno_wood", kind: "ramp", rampAxis: "z", rampDir: 1 },
    { id: "inf_boiler_wall_w", x: 18.0, y: 0.8, z: 12.0, w: 1.5, h: 6.2, d: 12.5, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_apps_balcony", x: 29.5, y: 2.9, z: 21.0, w: 6.0, h: 0.3, d: 3.0, mat: "inferno_paving", kind: "solid" },
    { id: "inf_apps_balcony_rail_n", x: 29.5, y: 3.2, z: 21.0, w: 5.5, h: 0.85, d: 0.4, mat: "inferno_brick", kind: "solid" },
    { id: "inf_apps_balcony_rail_e", x: 35.1, y: 3.2, z: 21.0, w: 0.4, h: 0.85, d: 3.0, mat: "inferno_brick", kind: "solid" },
    { id: "inf_apps_east_enclosure", x: 35.0, y: 0, z: 24.0, w: 0.9, h: 6.8, d: 18.0, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_apps_roof", x: 18.0, y: 6.8, z: 24.0, w: 17.9, h: 0.8, d: 8.0, mat: "inferno_terracotta", kind: "solid" },

    // --- A Bombsite ("Vino" Twin Arches Porch, Ochre House, Default, Red Plant Tile), Graveyard & Sunken Pit ---
    { id: "inf_a_red_plaza", x: 25.0, y: 0.8, z: 10.5, w: 10.5, h: 0.04, d: 10.0, mat: "inferno_terracotta_tile", kind: "solid" },
    // Iconic White-Stucco "Vino" Twin Arches Facade (North Edge of A Site, z = 6.5..8.5, two 3m walk-through arches)
    { id: "inf_a_vino_p1", x: 24.5, y: 0.8, z: 6.8, w: 1.4, h: 3.8, d: 1.6, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_a_vino_p2", x: 29.1, y: 0.8, z: 6.8, w: 1.5, h: 3.8, d: 1.6, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_a_vino_p3", x: 33.8, y: 0.8, z: 6.8, w: 1.4, h: 3.8, d: 1.6, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_a_vino_lintel", x: 24.5, y: 4.6, z: 6.8, w: 10.7, h: 2.2, d: 1.6, mat: "inferno_stucco", kind: "solid" },
    { id: "inf_a_vino_roof", x: 24.3, y: 6.8, z: 6.6, w: 11.1, h: 0.8, d: 2.0, mat: "inferno_terracotta", kind: "solid" },
    { id: "inf_a_red_trim_e", x: 35.2, y: 0.8, z: 6.8, w: 3.2, h: 4.2, d: 1.6, mat: "inferno_red_wall", kind: "solid" },
    // Yellow-Ochre House Flanking NE A Site (Matches Reference Image 2 Top-Left)
    { id: "inf_a_ochre_house", x: 37.5, y: 0.8, z: 2.0, w: 4.5, h: 6.4, d: 4.8, mat: "inferno_ochre", kind: "solid" },
    { id: "inf_a_ochre_roof", x: 37.3, y: 7.2, z: 1.8, w: 4.9, h: 0.8, d: 5.2, mat: "inferno_terracotta", kind: "solid" },
    // A Site Cover Boxes, Truck & Quad
    { id: "inf_a_default_1", x: 29.2, y: 0.84, z: 15.2, w: 2.5, h: 1.4, d: 2.5, mat: "inferno_wood", kind: "solid" },
    { id: "inf_a_default_2", x: 29.6, y: 2.24, z: 15.6, w: 1.7, h: 1.15, d: 1.7, mat: "inferno_wood", kind: "solid" },
    { id: "inf_a_site_box", x: 25.8, y: 0.84, z: 12.2, w: 2.2, h: 1.35, d: 2.0, mat: "inferno_wood", kind: "solid" },
    { id: "inf_a_quad_pillar", x: 24.5, y: 0.8, z: 18.0, w: 1.8, h: 4.2, d: 1.8, mat: "inferno_brick", kind: "solid" },
    { id: "inf_a_truck_crate", x: 20.5, y: 0.8, z: 8.5, w: 2.6, h: 1.35, d: 2.4, mat: "inferno_slate", kind: "solid" },
    // Graveyard Elevated Balcony (y = 1.8m East Side of A) & Sunken Pit Ramp + Pit Courtyard (y = 0 SE)
    { id: "inf_a_graveyard_plat", x: 42.5, y: 0.8, z: 9.0, w: 5.5, h: 1.0, d: 14.5, mat: "inferno_paving", kind: "solid" },
    { id: "inf_a_graveyard_ramp", x: 42.5, y: 0.8, z: 5.0, w: 4.5, h: 1.0, d: 4.0, mat: "inferno_paving", kind: "ramp", rampAxis: "z", rampDir: 1 },
    { id: "inf_a_graveyard_rail", x: 42.5, y: 1.8, z: 10.5, w: 0.45, h: 0.9, d: 11.5, mat: "inferno_brick", kind: "solid" },
    { id: "inf_pit_ramp", x: 35.9, y: 0, z: 24.0, w: 4.8, h: 0.8, d: 4.5, mat: "inferno_paving", kind: "ramp", rampAxis: "z", rampDir: -1 },
    { id: "inf_a_haystack", x: 43.8, y: 0, z: 31.5, w: 2.8, h: 1.45, d: 2.8, mat: "inferno_wood", kind: "solid" },
    { id: "inf_a_pit_crate", x: 39.5, y: 0, z: 27.5, w: 2.2, h: 1.25, d: 1.4, mat: "inferno_brick", kind: "solid" },
    { id: "inf_pit_south_wall", x: 35.5, y: 0, z: 37.5, w: 12.5, h: 6.8, d: 4.5, mat: "inferno_red_wall", kind: "solid" },
    { id: "inf_pit_south_roof", x: 35.3, y: 6.8, z: 37.3, w: 12.7, h: 0.8, d: 4.7, mat: "inferno_terracotta", kind: "solid" }
  ];

  for (const b of INFERNO_BLOCKS) {
    b.x2 = b.x + b.w;
    b.y2 = b.y + b.h;
    b.z2 = b.z + b.d;
  }
  const INFERNO_SOLID_BLOCKS = INFERNO_BLOCKS.filter((b) => b.kind !== "ramp");
  const INFERNO_RAMP_BLOCKS = INFERNO_BLOCKS.filter((b) => b.kind === "ramp");

  const INFERNO_SPAWNS = {
    red: [
      { x: -42.5, y: 0.05, z: 11.5, yaw: -Math.PI * 0.5 },
      { x: -42.5, y: 0.05, z: 16.0, yaw: -Math.PI * 0.5 },
      { x: -42.5, y: 0.05, z: 20.5, yaw: -Math.PI * 0.5 },
      { x: -38.0, y: 0.05, z: 13.5, yaw: -Math.PI * 0.5 },
      { x: -38.0, y: 0.05, z: 19.5, yaw: -Math.PI * 0.5 }
    ],
    blue: [
      { x: 41.5, y: 0.85, z: -20.5, yaw: Math.PI * 0.62 },
      { x: 42.5, y: 0.85, z: -16.0, yaw: Math.PI * 0.72 },
      { x: 36.5, y: 0.85, z: -22.0, yaw: Math.PI * 0.48 },
      { x: 37.5, y: 0.85, z: -14.5, yaw: Math.PI * 0.85 },
      { x: 43.5, y: 0.85, z: -24.5, yaw: Math.PI * 0.55 }
    ]
  };

  const DUST2_DEMOLITION_SPAWNS = {
    red: [
      { x: -10, y: 1.25, z: 31, yaw: 0 },
      { x: -3.5, y: 1.25, z: 32, yaw: 0 },
      { x: 0, y: 1.25, z: 30, yaw: 0 },
      { x: 3.5, y: 1.25, z: 32, yaw: 0 },
      { x: 10, y: 1.25, z: 31, yaw: 0 }
    ],
    blue: [
      { x: -6, y: 0.05, z: -31.5, yaw: Math.PI },
      { x: -2, y: 0.05, z: -31.5, yaw: Math.PI },
      { x: 0, y: 0.05, z: -29.5, yaw: Math.PI },
      { x: 2, y: 0.05, z: -31.5, yaw: Math.PI },
      { x: 6, y: 0.05, z: -31.5, yaw: Math.PI }
    ]
  };

  const DUST2_BOMBSITES = [
    {
      id: "A",
      label: "A 包点",
      minX: 20.5,
      maxX: 34.5,
      minY: 1.0,
      maxY: 4.5,
      minZ: -33.5,
      maxZ: -17.5,
      center: { x: 26.8, y: 1.5, z: -28.0 }
    },
    {
      id: "B",
      label: "B 包点",
      minX: -34.5,
      maxX: -19.5,
      minY: -0.2,
      maxY: 3.5,
      minZ: -34.0,
      maxZ: -15.5,
      center: { x: -25.0, y: 0.0, z: -25.5 }
    }
  ];

  const INFERNO_BOMBSITES = [
    {
      id: "A",
      label: "A 包点",
      minX: 24.8,
      maxX: 35.6,
      minY: 0.5,
      maxY: 3.6,
      minZ: 10.2,
      maxZ: 20.6,
      center: { x: 28.5, y: 0.84, z: 17.5 }
    },
    {
      id: "B",
      label: "B 包点",
      minX: -16.0,
      maxX: -4.2,
      minY: 1.1,
      maxY: 3.4,
      minZ: -37.0,
      maxZ: -25.2,
      center: { x: -6.2, y: 1.44, z: -30.0 }
    }
  ];

  function getBombsiteAt(mapId = "dust2", x = 0, y = 0, z = 0) {
    const cfg = MAPS[String(mapId || "dust2").toLowerCase()] || MAPS.dust2;
    const sites = Array.isArray(cfg?.bombsites) ? cfg.bombsites : [];
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      if (
        x >= s.minX && x <= s.maxX &&
        z >= s.minZ && z <= s.maxZ &&
        y >= s.minY && y <= s.maxY
      ) {
        return s;
      }
    }
    return null;
  }

  const MAPS = {
    dust2: {
      id: "dust2",
      name: "沙城死斗 (Dust2)",
      bounds: MAP_BOUNDS,
      blocks: DUST2_BLOCKS,
      solidBlocks: SOLID_BLOCKS,
      rampBlocks: RAMP_BLOCKS,
      spawns: DUST2_SPAWNS,
      demolitionSpawns: DUST2_DEMOLITION_SPAWNS,
      bombsites: DUST2_BOMBSITES,
      floorSize: 80,
      podiumZ: 14.0
    },
    inferno: {
      id: "inferno",
      name: "炼狱小镇 (Inferno)",
      bounds: INFERNO_MAP_BOUNDS,
      blocks: INFERNO_BLOCKS,
      solidBlocks: INFERNO_SOLID_BLOCKS,
      rampBlocks: INFERNO_RAMP_BLOCKS,
      spawns: INFERNO_SPAWNS,
      demolitionSpawns: INFERNO_SPAWNS,
      bombsites: INFERNO_BOMBSITES,
      floorSize: 104,
      podiumZ: 29.0
    },
    duel: {
      id: "duel",
      name: "沙城单挑场 (1v1)",
      bounds: DUEL_MAP_BOUNDS,
      blocks: DUEL_BLOCKS,
      solidBlocks: DUEL_SOLID_BLOCKS,
      rampBlocks: DUEL_RAMP_BLOCKS,
      spawns: DUEL_SPAWNS,
      floorSize: 40,
      podiumZ: 5.6
    },
    reactor_core: {
      id: "reactor_core",
      name: "反应堆核心 (PvE 团本)",
      bounds: REACTOR_MAP_BOUNDS,
      blocks: REACTOR_BLOCKS,
      solidBlocks: REACTOR_SOLID_BLOCKS,
      rampBlocks: REACTOR_RAMP_BLOCKS,
      spawns: REACTOR_SPAWNS,
      turrets: REACTOR_TURRETS,
      supplyStations: REACTOR_SUPPLY_STATIONS,
      spawnGates: REACTOR_SPAWN_GATES,
      waypoints: REACTOR_WAYPOINTS,
      floorSize: 58
    }
  };

  function getMapConfig(mapId = "dust2") {
    return MAPS[mapId] || MAPS.dust2;
  }

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function getRampSurfaceY(block, x, z) {
    let t = block.rampAxis === "x"
      ? (x - block.x) / block.w
      : (z - block.z) / block.d;
    if (block.rampDir < 0) t = 1 - t;
    return block.y + clamp(t, 0, 1) * block.h;
  }

  function getSupportingGroundY(x, footY, z, radius = PLAYER_RADIUS, mapId = "dust2") {
    const mapCfg = getMapConfig(mapId);
    const solids = mapCfg.solidBlocks;
    const ramps = mapCfg.rampBlocks;
    let groundY = 0;
    const r = radius * 0.72;
    const minX = x - r;
    const maxX = x + r;
    const minZ = z - r;
    const maxZ = z + r;

    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (maxX <= b.x || minX >= b.x2 || maxZ <= b.z || minZ >= b.z2) continue;
      if (b.y2 <= footY + 0.48 && b.y2 > groundY) {
        groundY = b.y2;
      }
    }
    for (let i = 0; i < ramps.length; i++) {
      const b = ramps[i];
      if (maxX <= b.x || minX >= b.x2 || maxZ <= b.z || minZ >= b.z2) continue;
      const sy = getRampSurfaceY(b, clamp(x, b.x, b.x2), clamp(z, b.z, b.z2));
      if (sy <= footY + 0.56 && sy > groundY) {
        groundY = sy;
      }
    }
    return groundY;
  }

  function pushCircleOutOfRect(pos, b, radius, dx, dz, distSq) {
    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
      return;
    }
    const leftPen = pos.x - b.x;
    const rightPen = b.x2 - pos.x;
    const frontPen = pos.z - b.z;
    const backPen = b.z2 - pos.z;
    const minPen = Math.min(leftPen, rightPen, frontPen, backPen);
    if (minPen === leftPen) pos.x = b.x - radius;
    else if (minPen === rightPen) pos.x = b.x2 + radius;
    else if (minPen === frontPen) pos.z = b.z - radius;
    else pos.z = b.z2 + radius;
  }

  function resolveBlockListCollisions(pos, footY, height, blocks, radius, rSq, isRamp) {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (footY >= b.y2 - 0.48 || footY + height <= b.y + 0.05) {
        continue;
      }
      const closestX = clamp(pos.x, b.x, b.x2);
      const closestZ = clamp(pos.z, b.z, b.z2);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq >= rSq) continue;
      if (isRamp && footY >= getRampSurfaceY(b, closestX, closestZ) - 0.48) {
        continue;
      }
      pushCircleOutOfRect(pos, b, radius, dx, dz, distSq);
    }
  }

  function resolveHorizontalCollisions(x, footY, z, radius = PLAYER_RADIUS, height = PLAYER_HEIGHT, mapId = "dust2") {
    const mapCfg = getMapConfig(mapId);
    const solids = mapCfg.solidBlocks;
    const ramps = mapCfg.rampBlocks || [];
    const bounds = mapCfg.bounds;
    const pos = { x, z };
    const rSq = radius * radius;
    for (let pass = 0; pass < 2; pass++) {
      resolveBlockListCollisions(pos, footY, height, solids, radius, rSq, false);
      resolveBlockListCollisions(pos, footY, height, ramps, radius, rSq, true);
      pos.x = clamp(pos.x, bounds.minX + radius, bounds.maxX - radius);
      pos.z = clamp(pos.z, bounds.minZ + radius, bounds.maxZ - radius);
    }
    return pos;
  }

  // Pure typed-array box geometry merger for zero-overhead static map batching (24 verts, 36 indices per box)
  const BOX_FACES = [
    { n: [1, 0, 0], corners: [[1, 1, 1], [1, 1, 0], [1, 0, 1], [1, 0, 0]] },
    { n: [-1, 0, 0], corners: [[0, 1, 0], [0, 1, 1], [0, 0, 0], [0, 0, 1]] },
    { n: [0, 1, 0], corners: [[0, 1, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]] },
    { n: [0, -1, 0], corners: [[0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 0]] },
    { n: [0, 0, 1], corners: [[0, 1, 1], [1, 1, 1], [0, 0, 1], [1, 0, 1]] },
    { n: [0, 0, -1], corners: [[1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0]] }
  ];
  const FACE_UVS = [0, 1, 1, 1, 0, 0, 1, 0];

  function buildMergedBoxGeometryData(boxes, options = {}) {
    const count = boxes.length;
    const positions = new Float32Array(count * 24 * 3);
    const normals = new Float32Array(count * 24 * 3);
    const uvs = new Float32Array(count * 24 * 2);
    const IndexArray = count * 24 > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(count * 36);
    const tileMeters = Number(options?.tileMeters || 0);

    let vOff = 0;
    let iOff = 0;
    for (let bi = 0; bi < count; bi++) {
      const b = boxes[bi];
      const bx = b.x;
      const by = b.y;
      const bz = b.z;
      const bw = b.w;
      const bh = b.h;
      const bd = b.d;
      for (let fi = 0; fi < 6; fi++) {
        const face = BOX_FACES[fi];
        const baseVertex = vOff;
        let spanU = 1;
        let spanV = 1;
        if (tileMeters > 0) {
          if (fi < 2) {
            spanU = Math.max(0.5, bd / tileMeters);
            spanV = Math.max(0.35, bh / tileMeters);
          } else if (fi < 4) {
            spanU = Math.max(0.5, bw / tileMeters);
            spanV = Math.max(0.5, bd / tileMeters);
          } else {
            spanU = Math.max(0.5, bw / tileMeters);
            spanV = Math.max(0.35, bh / tileMeters);
          }
        }
        for (let ci = 0; ci < 4; ci++) {
          const c = face.corners[ci];
          const pIdx = vOff * 3;
          positions[pIdx] = bx + c[0] * bw;
          positions[pIdx + 1] = by + c[1] * bh;
          positions[pIdx + 2] = bz + c[2] * bd;
          normals[pIdx] = face.n[0];
          normals[pIdx + 1] = face.n[1];
          normals[pIdx + 2] = face.n[2];
          const uIdx = vOff * 2;
          uvs[uIdx] = FACE_UVS[ci * 2] * spanU;
          uvs[uIdx + 1] = FACE_UVS[ci * 2 + 1] * spanV;
          vOff++;
        }
        indices[iOff++] = baseVertex;
        indices[iOff++] = baseVertex + 2;
        indices[iOff++] = baseVertex + 1;
        indices[iOff++] = baseVertex + 2;
        indices[iOff++] = baseVertex + 3;
        indices[iOff++] = baseVertex + 1;
      }
    }
    return { positions, normals, uvs, indices };
  }

  const PODIUM_POSES = Object.freeze({
    champion: Object.freeze({
      id: "champion",
      label: "王者振臂",
      upperYaw: -0.18,
      upperPitch: 0.04,
      upperY: 0.88,
      headYaw: 0.14,
      headPitch: 0.06,
      headRoll: 0,
      leftLegX: 0.14,
      leftLegZ: 0.08,
      rightLegX: -0.16,
      rightLegZ: -0.08,
      leftArmX: 2.42,
      leftArmZ: 0.24,
      rightArmX: 0.42,
      rightArmZ: -0.14,
      gunPos: [0.24, 0.36, -0.32],
      gunRot: [0.38, -0.24, -0.20]
    }),
    aim_ready: Object.freeze({
      id: "aim_ready",
      label: "战术架枪",
      upperYaw: 0.34,
      upperPitch: -0.06,
      upperY: 0.84,
      headYaw: -0.28,
      headPitch: 0.02,
      headRoll: -0.04,
      leftLegX: 0.24,
      leftLegZ: 0.04,
      rightLegX: -0.26,
      rightLegZ: -0.06,
      leftArmX: 0.06,
      leftArmZ: 0.02,
      rightArmX: 0.06,
      rightArmZ: 0,
      gunPos: [0.14, 0.26, -0.38],
      gunRot: [0.02, 0.08, 0]
    }),
    swagger_hip: Object.freeze({
      id: "swagger_hip",
      label: "街头酷姿",
      upperYaw: 0.22,
      upperPitch: 0.03,
      upperY: 0.88,
      headYaw: -0.16,
      headPitch: 0.04,
      headRoll: 0.12,
      leftLegX: -0.06,
      leftLegZ: 0.06,
      rightLegX: 0.18,
      rightLegZ: -0.10,
      leftArmX: -0.22,
      leftArmZ: -0.34,
      rightArmX: -0.42,
      rightArmZ: -0.14,
      gunPos: [0.28, 0.04, -0.16],
      gunRot: [-1.02, 0.12, 0.16]
    }),
    assassin_crouch: Object.freeze({
      id: "assassin_crouch",
      label: "刺客潜行",
      upperYaw: -0.34,
      upperPitch: -0.18,
      upperY: 0.78,
      headYaw: 0.30,
      headPitch: 0.15,
      headRoll: -0.06,
      leftLegX: 0.40,
      leftLegZ: 0.10,
      rightLegX: -0.36,
      rightLegZ: -0.10,
      leftArmX: -0.38,
      leftArmZ: 0.34,
      rightArmX: 0.46,
      rightArmZ: -0.20,
      gunPos: [0.22, 0.12, -0.34],
      gunRot: [-0.26, 0.40, -0.30]
    }),
    hero_kneel: Object.freeze({
      id: "hero_kneel",
      label: "低姿警戒",
      upperYaw: -0.24,
      upperPitch: -0.10,
      upperY: 0.76,
      headYaw: 0.22,
      headPitch: 0.08,
      headRoll: 0.04,
      leftLegX: 0.56,
      leftLegZ: 0.06,
      rightLegX: -0.48,
      rightLegZ: -0.08,
      leftArmX: 0.62,
      leftArmZ: 0.12,
      rightArmX: 0.54,
      rightArmZ: -0.06,
      gunPos: [0.10, 0.22, -0.36],
      gunRot: [0.10, -0.18, 0.06]
    }),
    salute_ready: Object.freeze({
      id: "salute_ready",
      label: "傲然立枪",
      upperYaw: 0.12,
      upperPitch: 0.05,
      upperY: 0.88,
      headYaw: -0.10,
      headPitch: 0.05,
      headRoll: -0.05,
      leftLegX: 0.08,
      leftLegZ: 0.07,
      rightLegX: -0.08,
      rightLegZ: -0.07,
      leftArmX: -0.14,
      leftArmZ: -0.28,
      rightArmX: 0.92,
      rightArmZ: -0.10,
      gunPos: [0.24, 0.40, -0.22],
      gunRot: [1.08, 0.08, -0.12]
    })
  });

  function computeMatchAwardsAndPodium(rawPlayers, options = {}) {
    const list = Array.isArray(rawPlayers) ? rawPlayers.slice() : [];
    const isPve = options?.mode === "pve_boss";
    const sorted = list.sort((a, b) =>
      (isPve
        ? ((b.damage || 0) + (b.healingDone || 0) * 1.2 + (b.revives || 0) * 400) -
          ((a.damage || 0) + (a.healingDone || 0) * 1.2 + (a.revives || 0) * 400)
        : 0) ||
      (b.kills || 0) - (a.kills || 0) ||
      (b.damage || 0) - (a.damage || 0) ||
      (b.headshots || 0) - (a.headshots || 0) ||
      (a.deaths || 0) - (b.deaths || 0)
    );

    const awardsByUser = new Map();
    const globalAwards = [];
    const pickAward = (key, title, desc, comment, tone, candidates, scoreFn, formatVal) => {
      if (!candidates.length) return null;
      const ranked = candidates
        .map((p) => ({ p, score: scoreFn(p) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      if (!ranked.length) return null;
      const chosen = ranked.find((x) => !awardsByUser.has(x.p.userId)) || ranked[0];
      const badge = {
        key,
        title,
        desc,
        comment,
        tone,
        userId: chosen.p.userId,
        username: chosen.p.username || "玩家",
        statText: formatVal(chosen.p)
      };
      globalAwards.push(badge);
      if (!awardsByUser.has(chosen.p.userId)) {
        awardsByUser.set(chosen.p.userId, badge);
      }
      return badge;
    };

    if (isPve) {
      pickAward(
        "reactor_terminator",
        "反应堆终结者",
        "对 Boss 造成最高伤害或打出最后一击",
        "核心熔毁由你亲手画上句号",
        "gold",
        sorted.filter((p) => (p.bossDamage || 0) > 0 || p.bossKillBlow),
        (p) => (p.bossKillBlow ? 100000 : 0) + (p.bossDamage || 0),
        (p) => `Boss 伤害 ${Math.round(p.bossDamage || 0)}`
      );

      pickAward(
        "field_angel",
        "战地天使",
        "救援队友次数与治疗量最高",
        "只要你在场，全队就不会倒下",
        "cyan",
        sorted.filter((p) => (p.revives || 0) > 0 || (p.healingDone || 0) > 0),
        (p) => (p.revives || 0) * 500 + (p.healingDone || 0),
        (p) => `救援 ${p.revives || 0} · 治疗 ${Math.round(p.healingDone || 0)}`
      );

      pickAward(
        "heavy_gunner",
        "重炮之王",
        "固定炮台输出最高或打断 Boss 大招",
        "二层火力网的绝对主宰",
        "amber",
        sorted.filter((p) => (p.turretDamage || 0) > 0 || (p.bossInterrupts || 0) > 0),
        (p) => (p.bossInterrupts || 0) * 1500 + (p.turretDamage || 0),
        (p) => `炮台 ${Math.round(p.turretDamage || 0)} 伤 · 打断 ${p.bossInterrupts || 0}`
      );

      pickAward(
        "shield_breaker",
        "破盾专家",
        "背核暴击与过载护盾伤害最高",
        "精准撕裂泰坦防线",
        "purple",
        sorted.filter((p) => (p.coreBreakDamage || 0) > 0),
        (p) => p.coreBreakDamage || 0,
        (p) => `破核/破盾 ${Math.round(p.coreBreakDamage || 0)}`
      );

      pickAward(
        "hope_of_squad",
        "全村的希望",
        "濒临团灭时完成关键救援或击杀",
        "绝境独行力挽狂澜",
        "gold",
        sorted.filter((p) => p.clutchSave),
        (p) => (p.clutchSave ? 1000 : 0) + (p.revives || 0) * 100 + (p.damage || 0),
        (p) => `绝境救场 · 伤害 ${Math.round(p.damage || 0)}`
      );
    } else {
      pickAward(
        "headshot_machine",
        "爆头机器",
        "爆头命中最多",
        "枪口自带锁头",
        "gold",
        sorted.filter((p) => (p.headshots || 0) >= 1),
        (p) => (p.headshots || 0) * 1000 + ((p.kills || 0) > 0 ? Math.round(((p.headshots || 0) / p.kills) * 100) : 0),
        (p) => `${p.headshots || 0} 次爆头`
      );

      pickAward(
        "sneaky_assassin",
        "老六刺客",
        "背刺与刀杀最多",
        "背后总有一双眼睛",
        "purple",
        sorted.filter((p) => ((p.backstabKills || 0) + (p.meleeKills || 0)) >= 1),
        (p) => (p.meleeKills || 0) * 200 + (p.backstabKills || 0) * 100,
        (p) => `背刺 ${p.backstabKills || 0} · 刀杀 ${p.meleeKills || 0}`
      );

      pickAward(
        "thunder_god",
        "雷神",
        "高爆手雷伤害最高",
        "艺术就是爆炸",
        "amber",
        sorted.filter((p) => (p.heDamage || 0) > 0),
        (p) => p.heDamage || 0,
        (p) => `手雷 ${Math.round(p.heDamage || 0)} 伤`
      );

      pickAward(
        "defuse_expert",
        "拆弹专家",
        "成功拆除 C4 炸弹最多",
        "倒计时读秒下冷静剪断红线",
        "cyan",
        sorted.filter((p) => (p.bombsDefused || 0) > 0),
        (p) => (p.bombsDefused || 0) * 1000 + (p.damage || 0),
        (p) => `拆弹 ${p.bombsDefused || 0} 次`
      );

      pickAward(
        "bomb_specialist",
        "爆破核心",
        "成功安装 C4 炸弹最多",
        "雷包落地的瞬间就是翻盘号角",
        "amber",
        sorted.filter((p) => (p.bombsPlanted || 0) > 0),
        (p) => (p.bombsPlanted || 0) * 1000 + (p.damage || 0),
        (p) => `下包 ${p.bombsPlanted || 0} 次`
      );

      const shooters = sorted.filter((p) => (p.shotsFired || 0) >= 5);
      const missPool = shooters.length > 0
        ? shooters
        : sorted.filter((p) => (p.shotsFired || 0) >= 1 && (p.shotsHit || 0) === 0);
      pickAward(
        "outline_master",
        "人体描边大师",
        "命中率最低但最努力",
        "子弹全给空气做按摩",
        "cyan",
        missPool,
        (p) => {
          const fired = Math.max(1, p.shotsFired || 0);
          const acc = (p.shotsHit || 0) / fired;
          return Math.round((1.01 - acc) * 10000) + Math.min(fired, 200);
        },
        (p) => {
          const fired = Math.max(1, p.shotsFired || 0);
          const acc = Math.round(((p.shotsHit || 0) / fired) * 100);
          return `命中率 ${acc}% (${p.shotsHit || 0}/${fired})`;
        }
      );
    }

    const topCandidate = sorted[0];
    const mvpUserId = topCandidate && (
      (topCandidate.kills || 0) > 0 ||
      (topCandidate.damage || 0) > 0 ||
      (topCandidate.healingDone || 0) > 0 ||
      (topCandidate.revives || 0) > 0
    ) ? topCandidate.userId : "";
    const posePool = Object.keys(PODIUM_POSES);
    const usedPosesByTeam = { red: new Set(), blue: new Set() };
    const teamCounters = { red: 0, blue: 0 };

    const allRanked = sorted.map((p, idx) => {
      const rank = idx + 1;
      const team = p.team === "blue" ? "blue" : "red";
      teamCounters[team] += 1;
      const teamRank = teamCounters[team];
      const earned = awardsByUser.get(p.userId) || null;
      const kills = Number(p.kills || 0);
      const deaths = Number(p.deaths || 0);
      const headshots = Number(p.headshots || 0);
      const damage = Math.round(Number(p.damage || 0));
      const bestStreak = Number(p.bestStreak || p.streak || 0);
      const shotsFired = Number(p.shotsFired || 0);
      const shotsHit = Number(p.shotsHit || 0);
      const accuracy = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : null;
      const hsRate = kills > 0 ? Math.round((headshots / kills) * 100) : 0;

      let title = earned ? earned.title : "";
      let comment = earned ? earned.comment : "";
      let tone = earned ? earned.tone : (rank === 1 ? "gold" : (rank === 2 ? "silver" : "bronze"));
      if (!title) {
        if (isPve) {
          if (p.userId === mvpUserId) {
            title = "反应堆核心王牌";
            comment = "攻坚团队的中流砥柱";
          } else if ((p.revives || 0) >= 1) {
            title = "前线医疗兵";
            comment = "拉起队友稳住阵脚";
            tone = "cyan";
          } else {
            title = "反应堆先锋";
            comment = "稳固防线，全力输出";
            tone = "cyan";
          }
        } else if (p.userId === mvpUserId) {
          title = kills >= 5 ? "全场 MVP" : "沙二之王";
          comment = "一人镇守半张地图";
        } else if (damage >= 200) {
          title = "火力支柱";
          comment = "输出拉满的团队脊梁";
          tone = "amber";
        } else if (bestStreak >= 3) {
          title = "连杀悍将";
          comment = "手感滚烫停不下来";
          tone = "gold";
        } else if (deaths > kills * 2 && deaths >= 3) {
          title = "冲锋敢死队";
          comment = "用生命为队友探点";
          tone = "cyan";
        } else {
          title = "沙二锐士";
          comment = "稳健发挥，下局可期";
          tone = team === "red" ? "amber" : "cyan";
        }
      }

      // Assign distinct pose per team member so every hero in the lineup has a unique stance
      const usedSet = usedPosesByTeam[team];
      let preferredPose = teamRank === 1 ? "champion" : (teamRank === 2 ? "aim_ready" : (teamRank === 3 ? "swagger_hip" : posePool[(teamRank - 1) % posePool.length]));
      if (earned?.key === "sneaky_assassin") preferredPose = "assassin_crouch";
      else if ((earned?.key === "thunder_god" || earned?.key === "heavy_gunner") && !usedSet.has("salute_ready")) preferredPose = "salute_ready";
      else if (earned?.key === "field_angel" && !usedSet.has("hero_kneel")) preferredPose = "hero_kneel";
      if (usedSet.has(preferredPose)) {
        preferredPose = posePool.find((pid) => !usedSet.has(pid)) || preferredPose;
      }
      usedSet.add(preferredPose);

      const weaponId = FPS3D_WEAPONS[p.topWeaponId] ? p.topWeaponId : (FPS3D_WEAPONS[p.weaponId] ? p.weaponId : "ak47");
      const skinId = FPS3D_SKINS[p.topSkinId] ? p.topSkinId : (FPS3D_SKINS[p.skinId] ? p.skinId : "default");

      return {
        rank,
        teamRank,
        isMvp: p.userId === mvpUserId,
        userId: p.userId,
        username: p.username || "玩家",
        team,
        kills,
        deaths,
        headshots,
        hsRate,
        damage,
        bestStreak,
        shotsFired,
        shotsHit,
        accuracy,
        bossDamage: Math.round(Number(p.bossDamage || 0)),
        healingDone: Math.round(Number(p.healingDone || 0)),
        revives: Number(p.revives || 0),
        turretDamage: Math.round(Number(p.turretDamage || 0)),
        coreBreakDamage: Math.round(Number(p.coreBreakDamage || 0)),
        bossInterrupts: Number(p.bossInterrupts || 0),
        pveReward: Number(p.pveReward || 0),
        title,
        comment,
        tone,
        statText: earned?.statText || (isPve ? `${damage} 伤 · 救援 ${p.revives || 0}` : `${kills} 杀 · ${damage} 伤`),
        poseId: preferredPose,
        weaponId,
        skinId,
        skinWear: p.topSkinWear || p.skinWear || "FN"
      };
    });

    // Keep global rank distinct poses for podium top 3 slice as well
    const usedTopPoses = new Set();
    const podium = allRanked.slice(0, 3).map((item, idx) => {
      let poseId = item.poseId;
      if (usedTopPoses.has(poseId)) {
        poseId = posePool.find((pid) => !usedTopPoses.has(pid)) || poseId;
      }
      usedTopPoses.add(poseId);
      return { ...item, rank: idx + 1, poseId };
    });

    return { sorted, allRanked, podium, awardsByUser, globalAwards };
  }

  return {
    MAP_BOUNDS,
    DUEL_MAP_BOUNDS,
    PLAYER_RADIUS,
    PLAYER_HEIGHT,
    PLAYER_CROUCH_HEIGHT,
    EYE_HEIGHT: 1.52,
    CROUCH_EYE_HEIGHT: 1.02,
    HEAD_RADIUS: 0.21,
    WEAPONS: FPS3D_WEAPONS,
    SKINS: FPS3D_SKINS,
    RARITIES: FPS3D_RARITIES,
    WEARS: FPS3D_WEARS,
    DEFAULT_KEY_PRICE_POINTS,
    DEFAULT_CASE_PRICE_POINTS,
    CASES: FPS3D_CASES,
    GRENADE_GRAVITY,
    GRENADE_ORDER,
    BLOCKS: DUST2_BLOCKS,
    SOLID_BLOCKS,
    RAMP_BLOCKS,
    SPAWNS: DUST2_SPAWNS,
    DUEL_BLOCKS,
    DUEL_SOLID_BLOCKS,
    DUEL_RAMP_BLOCKS,
    DUEL_SPAWNS,
    INFERNO_MAP_BOUNDS,
    INFERNO_BLOCKS,
    INFERNO_SOLID_BLOCKS,
    INFERNO_RAMP_BLOCKS,
    INFERNO_SPAWNS,
    REACTOR_MAP_BOUNDS,
    REACTOR_BLOCKS,
    REACTOR_SOLID_BLOCKS,
    REACTOR_RAMP_BLOCKS,
    REACTOR_SPAWNS,
    REACTOR_TURRETS,
    REACTOR_SUPPLY_STATIONS,
    REACTOR_SPAWN_GATES,
    REACTOR_WAYPOINTS,
    MAPS,
    getMapConfig,
    getRampSurfaceY,
    getSupportingGroundY,
    resolveHorizontalCollisions,
    buildMergedBoxGeometryData,
    getWearByFloat,
    isKnifeWeapon,
    isMeleeBackstabPose,
    FUSION_NEXT_RARITY,
    getNextFusionRarity,
    canUseInFusion,
    isWeaponFreeToUse,
    getRecycleValue,
    PODIUM_POSES,
    computeMatchAwardsAndPodium,
    DUST2_DEMOLITION_SPAWNS,
    DUST2_BOMBSITES,
    INFERNO_BOMBSITES,
    getBombsiteAt
  };
});
