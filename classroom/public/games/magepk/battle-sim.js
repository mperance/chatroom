/* 贵族魔法 PK 场 · 前后端共享权威战斗模拟引擎 v4.0（完全自由朝向 + 2~8人多人大战场 + 1v1单挑）
 * 兼容：Node.js (require) 与 浏览器 (<script src="./battle-sim.js"> -> window.MAGEPK_SIM)
 * 地图：星穹皇宫大露台（1280 × 480）
 * 核心变更 v4.0：
 * - 100% 自由朝向发射：彻底移除所有自动锁定对手方向，严格按玩家当前面向(facing)施法与蓄力！
 * - 多人大战场模式（最多 8 人同场混战）：支持 fighters[] 任意多角色碰撞/弹道/光束/区域大招/宝珠争抢、击杀计分与 3s 复活无敌保护
 * - 向下兼容 1v1 单挑与自由演武（createBattleState(p1, p2) 自动包装为 2 人 fighters 数组）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MAGEPK_SIM = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const WORLD = Object.freeze({
    width: 1280,
    height: 480,
    groundY: 426,
    minX: 38,
    maxX: 1242,
    mapName: "星穹皇宫大露台",
  });

  const PLATFORMS = Object.freeze([
    { id: "low_l", x1: 185, x2: 375, y: 344, style: "stone" },
    { id: "low_r", x1: 905, x2: 1095, y: 344, style: "stone" },
    { id: "mid_c", x1: 495, x2: 785, y: 304, style: "royal" },
    { id: "high_l", x1: 215, x2: 405, y: 222, style: "crystal" },
    { id: "high_r", x1: 875, x2: 1065, y: 222, style: "crystal" },
  ]);

  const PILLARS = Object.freeze([
    { id: "pil_l", x1: 426, x2: 446, yTop: 374, yBot: 426 },
    { id: "pil_r", x1: 834, x2: 854, yTop: 374, yBot: 426 },
  ]);

  const UPDRAFTS = Object.freeze([
    { id: "wind_l", x1: 112, x2: 162, yTop: 158, yBot: 426 },
    { id: "wind_r", x1: 1118, x2: 1168, yTop: 158, yBot: 426 },
  ]);

  const PORTALS = Object.freeze([
    { id: "pt_bl", pairId: "pt_tr", x: 76, y: 426, color: "#67e8f9", label: "星门A" },
    { id: "pt_tr", pairId: "pt_bl", x: 970, y: 222, color: "#67e8f9", label: "星门A" },
    { id: "pt_br", pairId: "pt_tl", x: 1204, y: 426, color: "#d896ff", label: "星门B" },
    { id: "pt_tl", pairId: "pt_br", x: 310, y: 222, color: "#d896ff", label: "星门B" },
  ]);

  const BATTLEFIELD_SPAWNS = Object.freeze([
    { x: 240, y: 426, facing: 1 },
    { x: 1040, y: 426, facing: -1 },
    { x: 280, y: 344, facing: 1 },
    { x: 1000, y: 344, facing: -1 },
    { x: 310, y: 222, facing: 1 },
    { x: 970, y: 222, facing: -1 },
    { x: 540, y: 426, facing: 1 },
    { x: 740, y: 426, facing: -1 },
  ]);

  const COSTUME_CYCLE = Object.freeze(["royal", "crimson", "emerald", "ivory"]);

  const ORB_SPAWN = Object.freeze({ x: 640, y: 274, firstDelay: 4.0, respawnDelay: 11.0 });
  const ORB_TYPES = Object.freeze([
    { type: "mana", name: "魔导蓝晶", color: "#58c4ff", desc: "+45 MP / +25% 奥义" },
    { type: "heal", name: "圣愈金珠", color: "#ffe170", desc: "+38 HP + 净化异常" },
    { type: "power", name: "狂暴星核", color: "#d580ff", desc: "6秒 +25%伤害 & +20%移速" },
  ]);

  const CONST = Object.freeze({
    BASE_HP: 200,
    BASE_MP: 100,
    MP_REGEN: 15.0,
    MOVE_SPEED: 218,
    WIND_SPEED_MULT: 1.12,
    GRAVITY: 820,
    JUMP_VY: -365,
    DOUBLE_JUMP_VY: -335,
    DASH_SPEED: 510,
    DASH_DURATION: 0.20,
    DASH_CD: 1.65,
    WIND_DASH_CD: 1.25,
    PORTAL_CD: 3.2,
    RESPAWN_SEC: 3.0,
    SPAWN_SHIELD_SEC: 1.5,
    CHARGE_MIN: 0.14,
    CHARGE_MAX: 1.25,
    CHARGE_AUTO_RELEASE: 1.55,
    CC_IMMUNITY_SEC: 2.5,
  });

  const ELEMENT_SPECS = Object.freeze({
    fire: {
      id: "fire", name: "炽焰", title: "烈焰公爵", color: "#ff6b2b", badge: "火",
      trait: "灼烧叠加（持续掉血，最高3层）",
      spells: {
        1: {
          key: "fire_1", name: "小火球术", tier: 1, mp: 13, cd: 0.68, castTime: 0,
          behavior: "projectile", speed: 430, range: 440, hitRadius: 18, blastRadius: 44,
          dmg: 14, knock: 125, ultGain: 10, status: { burn: 1 },
          hint: "空中/走位全瞬发！撞人即炸并附加灼烧"
        },
        2: {
          key: "fire_2", name: "大火球术", tier: 2, mp: 27, cd: 3.0, charge: true,
          behavior: "projectile", speed: 355, speedMax: 520, rangeMin: 270, rangeMax: 680,
          hitRadius: 24, blastRadius: 60, blastRadiusMax: 96,
          dmg: 24, dmgMax: 44, knock: 185, ultGain: 18, status: { burn: 2 },
          hint: "可边跳边走长按蓄力，蓄满高燃核爆飞更远"
        },
        3: {
          key: "fire_3", name: "炎爆术", tier: 3, mp: 52, cd: 7.5, castTime: 0.56,
          behavior: "zone", range: 260, delay: 1.15, duration: 1.35, tickInterval: 0.42,
          radius: 102, dmg: 38, dotDmg: 9, knock: 250, ultGain: 26, status: { burn: 3 },
          hint: "空中可滞空吟唱！召唤天降核爆+烈焰焦土"
        }
      }
    },
    ice: {
      id: "ice", name: "寒霜", title: "霜月伯爵", color: "#57c4f7", badge: "冰",
      trait: "寒霜叠满100%触发1.25s冰冻（重击碎冰额外+12伤）",
      spells: {
        1: {
          key: "ice_1", name: "寒冰箭", tier: 1, mp: 12, cd: 0.66, castTime: 0,
          behavior: "projectile", speed: 495, range: 470, hitRadius: 16, blastRadius: 30,
          dmg: 13, knock: 95, ultGain: 10, status: { frost: 40 },
          hint: "空中/走位全瞬发！高速冰箭叠加40%寒霜"
        },
        2: {
          key: "ice_2", name: "冰霜龙卷", tier: 2, mp: 26, cd: 3.4, charge: true,
          behavior: "zone", rangeMin: 140, rangeMax: 520, delay: 0.14,
          duration: 2.1, durationMax: 2.8, tickInterval: 0.34, moveSpeed: 46, pull: 54,
          radius: 54, radiusMax: 76, dmg: 6, dmgMax: 10, knock: 32, ultGain: 18, status: { frost: 26 },
          hint: "边跳边蓄力定落点！缓推持续多段伤害并冰冻"
        },
        3: {
          key: "ice_3", name: "绝对零度", tier: 3, mp: 52, cd: 7.5, castTime: 0.54,
          behavior: "zone", range: 250, delay: 0.60, duration: 1.8, tickInterval: 0.45,
          radius: 112, dmg: 26, dotDmg: 9, knock: 165, ultGain: 26, status: { frost: 100 },
          hint: "空中可滞空吟唱！大范围瞬间冰封持续霜裂"
        }
      }
    },
    lightning: {
      id: "lightning", name: "紫雷", title: "雷鸣候爵", color: "#8e9bff", badge: "雷",
      trait: "路径瞬发麻痹打断 + 感电印记（下次雷伤+25%）",
      spells: {
        1: {
          key: "lightning_1", name: "疾电弧", tier: 1, mp: 13, cd: 0.72, castTime: 0,
          behavior: "beam", range: 395, beamHeight: 48,
          dmg: 13, knock: 95, ultGain: 10, status: { shock: 4.0, stun: 0.22 },
          hint: "空中/走位全瞬发！395px整条路径瞬间穿透电击"
        },
        2: {
          key: "lightning_2", name: "雷暴电球", tier: 2, mp: 27, cd: 3.2, charge: true,
          behavior: "projectile", speed: 185, speedMax: 280, rangeMin: 250, rangeMax: 640,
          hitRadius: 22, blastRadius: 64, blastRadiusMax: 90,
          auraTick: 0.30, auraRadius: 68, auraDmg: 7,
          dmg: 20, dmgMax: 36, knock: 160, ultGain: 18, status: { shock: 4.5, stun: 0.28 },
          hint: "边跳边蓄力！缓慢推进沿途放电，撞人终爆"
        },
        3: {
          key: "lightning_3", name: "九霄神雷", tier: 3, mp: 52, cd: 7.4, castTime: 0.52,
          behavior: "zone", range: 265, delay: 0.52, duration: 1.5, tickInterval: 0.46,
          radius: 96, dmg: 22, dotDmg: 14, knock: 200, ultGain: 26, status: { shock: 5.0, stun: 0.45 },
          hint: "空中可滞空吟唱！朝前方召落九霄神雷连劈3道"
        }
      }
    },
    earth: {
      id: "earth", name: "磐岩", title: "岩冠领主", color: "#e8b954", badge: "土",
      trait: "重击眩晕 + 施放2/3阶自带岩石护盾",
      spells: {
        1: {
          key: "earth_1", name: "飞石弹", tier: 1, mp: 12, cd: 0.74, castTime: 0,
          behavior: "projectile", speed: 400, range: 420, hitRadius: 18, blastRadius: 38,
          dmg: 15, knock: 165, ultGain: 11, status: { stun: 0.20 },
          hint: "空中/走位全瞬发！沉重岩弹强力击退+微震晕"
        },
        2: {
          key: "earth_2", name: "陨岩天降", tier: 2, mp: 27, cd: 3.3, charge: true,
          behavior: "zone", rangeMin: 145, rangeMax: 540, delay: 0.52,
          duration: 0.7, tickInterval: 0.7, shieldGain: 18,
          radius: 60, radiusMax: 88, dmg: 26, dmgMax: 44, knock: 225, ultGain: 19, status: { stun: 0.55 },
          hint: "边跳边蓄力定落点！天降重岩砸晕并获18点岩盾"
        },
        3: {
          key: "earth_3", name: "天崩地裂", tier: 3, mp: 52, cd: 7.6, castTime: 0.56,
          behavior: "zone", range: 250, delay: 0.65, duration: 1.4, tickInterval: 0.45,
          shieldGain: 34, radius: 118, dmg: 32, dotDmg: 11, knock: 265, ultGain: 26, status: { stun: 0.70 },
          hint: "空中可滞空吟唱！地刺震波多段爆发并获34点岩盾"
        }
      }
    },
    wind: {
      id: "wind", name: "翠风", title: "疾风子爵", color: "#57e3a4", badge: "风",
      trait: "天生+12%移速、瞬步更短CD、强吹飞压制",
      spells: {
        1: {
          key: "wind_1", name: "风刃斩", tier: 1, mp: 10, cd: 0.56, castTime: 0,
          behavior: "projectile", speed: 530, range: 470, hitRadius: 18, blastRadius: 30,
          dmg: 12, knock: 140, ultGain: 9,
          hint: "空中/走位全瞬发！极速风刃、CD全系最短"
        },
        2: {
          key: "wind_2", name: "狂风连刃", tier: 2, mp: 25, cd: 2.9, charge: true,
          behavior: "multi_projectile", count: 3, countMax: 5, burstDelay: 0.11,
          speed: 455, speedMax: 560, rangeMin: 270, rangeMax: 640,
          hitRadius: 19, blastRadius: 32,
          dmg: 9, dmgMax: 11, knock: 120, ultGain: 18,
          hint: "边跳边蓄力！增加连发道数(3→5道)与射程"
        },
        3: {
          key: "wind_3", name: "暴风天穹", tier: 3, mp: 50, cd: 7.2, castTime: 0.52,
          behavior: "zone", range: 250, delay: 0.50, duration: 2.1, tickInterval: 0.36,
          moveSpeed: 38, radius: 110, dmg: 14, dotDmg: 9, knock: 230, ultGain: 26,
          hint: "空中可滞空吟唱！卷起巨型暴风持续切割吹飞"
        }
      }
    },
    water: {
      id: "water", name: "沧澜", title: "瀚海大公", color: "#45b8ff", badge: "水",
      trait: "潮湿易伤（+15%受击伤害）+ 挑空冲刷",
      spells: {
        1: {
          key: "water_1", name: "水弹术", tier: 1, mp: 12, cd: 0.66, castTime: 0,
          behavior: "projectile", speed: 445, range: 450, hitRadius: 18, blastRadius: 38,
          dmg: 13, knock: 130, ultGain: 10, status: { soaked: 4.0 },
          hint: "空中/走位全瞬发！爆开水花施加潮湿易伤"
        },
        2: {
          key: "water_2", name: "怒涛水柱", tier: 2, mp: 26, cd: 3.1, charge: true,
          behavior: "zone", rangeMin: 140, rangeMax: 530, delay: 0.22,
          duration: 1.5, durationMax: 2.1, tickInterval: 0.36, liftVy: -270,
          radius: 54, radiusMax: 76, dmg: 9, dmgMax: 13, knock: 115, ultGain: 18, status: { soaked: 4.5 },
          hint: "边跳边蓄力远距召唤！高高挑空并持续冲刷"
        },
        3: {
          key: "water_3", name: "沧海海啸", tier: 3, mp: 52, cd: 7.4, castTime: 0.54,
          behavior: "zone", range: 260, delay: 0.68, duration: 1.8, tickInterval: 0.42,
          radius: 122, dmg: 24, dotDmg: 11, knock: 250, ultGain: 26, status: { soaked: 5.5 },
          hint: "空中可滞空吟唱！掀起双巨浪对撞冲刷全场"
        }
      }
    },
    holy: {
      id: "holy", name: "圣光", title: "圣殿枢机", color: "#ffe170", badge: "光",
      trait: "2/3阶自带圣光回血 + 净化全部异常状态",
      spells: {
        1: {
          key: "holy_1", name: "圣光矢", tier: 1, mp: 12, cd: 0.68, castTime: 0,
          behavior: "projectile", speed: 585, range: 540, hitRadius: 15, blastRadius: 28,
          dmg: 13, knock: 100, ultGain: 10,
          hint: "空中/走位全瞬发！全系最快最远圣光穿刺矢"
        },
        2: {
          key: "holy_2", name: "圣光裁决", tier: 2, mp: 27, cd: 3.2, charge: true,
          behavior: "zone", rangeMin: 145, rangeMax: 540, delay: 0.40,
          duration: 0.9, tickInterval: 0.42, heal: 12, healMax: 22, purify: true,
          radius: 58, radiusMax: 84, dmg: 16, dmgMax: 26, knock: 170, ultGain: 18,
          hint: "边跳边蓄力增伤增疗！裁决对手并净化回血"
        },
        3: {
          key: "holy_3", name: "神圣天启", tier: 3, mp: 52, cd: 7.5, castTime: 0.56,
          behavior: "zone", range: 255, delay: 0.78, duration: 1.8, tickInterval: 0.42,
          heal: 28, purify: true, shieldGain: 22, radius: 110, dmg: 20, dotDmg: 10, knock: 215, ultGain: 26,
          hint: "空中可滞空吟唱！降临六翼圣柱大额回血+圣盾"
        }
      }
    },
    shadow: {
      id: "shadow", name: "暗影", title: "虚空亲王", color: "#c078ff", badge: "暗",
      trait: "强力暗影减速(-42%移速) + 虚空吸血 + 黑洞牵引",
      spells: {
        1: {
          key: "shadow_1", name: "暗影弹", tier: 1, mp: 12, cd: 0.66, castTime: 0,
          behavior: "projectile", speed: 430, range: 450, hitRadius: 18, blastRadius: 36,
          dmg: 13, knock: 95, ultGain: 11, status: { slow: 3.0 },
          hint: "空中/走位全瞬发！命中挂3秒强减速"
        },
        2: {
          key: "shadow_2", name: "虚空魔爪", tier: 2, mp: 26, cd: 3.1, charge: true,
          behavior: "zone", rangeMin: 135, rangeMax: 520, delay: 0.25,
          duration: 0.95, tickInterval: 0.42, lifesteal: 0.30,
          radius: 58, radiusMax: 84, dmg: 16, dmgMax: 25, knock: 120, ultGain: 19, status: { slow: 3.5 },
          hint: "边跳边蓄力远距突袭！2段撕裂附带30%吸血"
        },
        3: {
          key: "shadow_3", name: "深渊黑洞", tier: 3, mp: 52, cd: 7.6, castTime: 0.56,
          behavior: "zone", range: 255, delay: 0.50, duration: 2.3, tickInterval: 0.38,
          pull: 175, lifesteal: 0.25, radius: 116, dmg: 12, dotDmg: 9, knock: -90, ultGain: 26, status: { slow: 3.5 },
          hint: "空中可滞空吟唱！展开黑洞吸扯全场并吸血"
        }
      }
    }
  });

  const COSMIC_ULT = Object.freeze({
    key: "cosmic_ult", name: "苍穹星陨断罪", tier: 4, mp: 0, ultCost: 100, cd: 11,
    castTime: 0.68, behavior: "zone", range: 270, delay: 1.05, duration: 2.0, tickInterval: 0.44,
    radius: 138, dmg: 30, dotDmg: 15, knock: 280,
    hint: "超位禁咒！可空中滞空吟唱，朝面朝方向召唤星陨圣裁"
  });

  const VALID_ELEMENTS = new Set(Object.keys(ELEMENT_SPECS));

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, u) { return a + (b - a) * u; }

  function getSpellSpec(elementId, tier) {
    if (tier >= 4) return COSMIC_ULT;
    const el = ELEMENT_SPECS[elementId] || ELEMENT_SPECS.fire;
    return el.spells[tier] || el.spells[1];
  }

  function findSurfaceY(x, fromY) {
    let bestY = WORLD.groundY;
    for (const pl of PLATFORMS) {
      if (x >= pl.x1 - 8 && x <= pl.x2 + 8 && pl.y >= fromY - 24 && pl.y < bestY) {
        bestY = pl.y;
      }
    }
    return bestY;
  }

  function createFighter(user, side, element) {
    const slotIdx = Math.max(0, (Number(side) || 1) - 1);
    const sp = BATTLEFIELD_SPAWNS[slotIdx % BATTLEFIELD_SPAWNS.length];
    return {
      userId: user.userId || `bot_${side}`,
      username: user.username || (side === 1 ? "贵族法师" : "宫廷陪练"),
      side,
      costume: COSTUME_CYCLE[slotIdx % COSTUME_CYCLE.length],
      element: VALID_ELEMENTS.has(element) ? element : (side === 1 ? "fire" : "ice"),
      ready: false,
      kills: 0,
      deaths: 0,
      respawnTimer: 0,
      invulnTimer: 0,
      lastHitById: null,
      _forcePosSeq: 1,
      x: side === 1 ? 260 : (side === 2 ? 1020 : sp.x),
      y: side <= 2 ? WORLD.groundY : sp.y,
      vx: 0, vy: 0,
      facing: side === 1 ? 1 : (side === 2 ? -1 : sp.facing),
      onGround: true,
      jumpsLeft: 2,
      jumpWasHeld: false,
      dropTimer: 0,
      portalCd: 0,
      hp: CONST.BASE_HP, maxHp: CONST.BASE_HP,
      mp: CONST.BASE_MP, maxMp: CONST.BASE_MP,
      shield: 0,
      ult: 0,
      powerBuffTimer: 0,
      state: "idle",
      castTier: 0,
      castElapsed: 0,
      castDuration: 0,
      castCharging: false,
      chargeRatio: 0,
      aimX: side === 1 ? 420 : 860,
      aimY: WORLD.groundY,
      castReleased: false,
      releasePulse: 0,
      quickCastTimer: 0,
      quickCastTier: 0,
      hitTimer: 0,
      dashTimer: 0,
      dashCd: 0,
      burnStacks: 0, burnTimer: 0, burnTick: 0,
      frostMeter: 0, freezeTimer: 0, stunTimer: 0, ccImmuneTimer: 0,
      shockTimer: 0, soakedTimer: 0, slowTimer: 0,
      cds: { 1: 0, 2: 0, 3: 0, 4: 0 },
    };
  }

  function resetFighter(f, spawnPoint) {
    const sp = spawnPoint || { x: f.side === 1 ? 260 : 1020, y: WORLD.groundY, facing: f.side === 1 ? 1 : -1 };
    f.x = sp.x;
    f.y = sp.y;
    f.vx = 0; f.vy = 0;
    f.facing = sp.facing;
    f.onGround = true;
    f.jumpsLeft = 2;
    f.jumpWasHeld = false;
    f.dropTimer = 0;
    f.portalCd = 0;
    f.respawnTimer = 0;
    f.invulnTimer = spawnPoint ? CONST.SPAWN_SHIELD_SEC : 0;
    f.lastHitById = null;
    f._forcePosSeq = (f._forcePosSeq || 0) + 1;
    f.hp = CONST.BASE_HP; f.mp = CONST.BASE_MP; f.shield = 0;
    if (!spawnPoint) f.ult = 0;
    f.powerBuffTimer = 0;
    f.state = "idle";
    f.castTier = 0; f.castElapsed = 0; f.castDuration = 0;
    f.castCharging = false; f.chargeRatio = 0; f.aimX = f.x; f.aimY = sp.y;
    f.castReleased = false; f.releasePulse = 0;
    f.quickCastTimer = 0; f.quickCastTier = 0;
    f.hitTimer = 0; f.dashTimer = 0; f.dashCd = 0;
    f.burnStacks = 0; f.burnTimer = 0; f.burnTick = 0;
    f.frostMeter = 0; f.freezeTimer = 0; f.stunTimer = 0; f.ccImmuneTimer = 0;
    f.shockTimer = 0; f.soakedTimer = 0; f.slowTimer = 0;
    f.cds = { 1: 0, 2: 0, 3: 0, 4: 0 };
  }

  function createBattleState(p1, p2) {
    const list = [p1, p2].filter(Boolean);
    return {
      mode: "duel",
      fighters: list,
      p1,
      p2,
      projectiles: [],
      zones: [],
      delayedBursts: [],
      orb: null,
      orbTimer: ORB_SPAWN.firstDelay,
      orbSeed: 0,
      spawnCursor: 0,
      nextEntityId: 1,
      events: [],
    };
  }

  function createBattlefieldState() {
    return {
      mode: "battlefield",
      fighters: [],
      p1: null,
      p2: null,
      projectiles: [],
      zones: [],
      delayedBursts: [],
      orb: null,
      orbTimer: ORB_SPAWN.firstDelay,
      orbSeed: 0,
      spawnCursor: 0,
      nextEntityId: 1,
      events: [],
    };
  }

  function findFighterById(battle, uid) {
    return battle.fighters.find((f) => f && f.userId === uid) || null;
  }

  function emit(battle, ev) {
    battle.events.push(ev);
  }

  function purifyFighter(battle, f) {
    const hadDebuff = f.burnStacks > 0 || f.freezeTimer > 0 || f.stunTimer > 0 || f.slowTimer > 0 || f.shockTimer > 0 || f.soakedTimer > 0 || f.frostMeter > 0;
    f.burnStacks = 0; f.burnTimer = 0;
    f.frostMeter = 0; f.freezeTimer = 0;
    f.stunTimer = 0; f.shockTimer = 0; f.soakedTimer = 0; f.slowTimer = 0;
    if (hadDebuff) {
      emit(battle, { kind: "status", targetId: f.userId, targetSide: f.side, text: "圣光净化!", color: "#fff2a8", x: f.x, y: f.y - 52 });
    }
  }

  function applyHit(battle, attacker, defender, opts) {
    if (!defender || defender.state === "ko") return { hit: false };
    if (defender.dashTimer > 0 || defender.invulnTimer > 0) {
      if (defender.dashTimer > 0) {
        emit(battle, { kind: "dodge", targetId: defender.userId, targetSide: defender.side, x: defender.x, y: defender.y - 36 });
      }
      return { hit: false, dodged: true };
    }

    let dmg = Number(opts.dmg || 0);
    if (attacker && attacker.powerBuffTimer > 0 && !opts.isDot) {
      dmg = Math.round(dmg * 1.25);
    }

    const element = opts.element || (attacker ? attacker.element : "fire");
    const impactX = opts.impactX !== undefined ? opts.impactX : defender.x;
    const status = opts.status || null;
    let bonusLabel = "";

    if (defender.shockTimer > 0 && element === "lightning") {
      dmg = Math.round(dmg * 1.25);
      defender.shockTimer = 0;
      bonusLabel = "感电爆发!";
    } else if (defender.soakedTimer > 0) {
      dmg = Math.round(dmg * 1.15);
    }
    if (defender.freezeTimer > 0 && dmg >= 16) {
      dmg += 12;
      defender.freezeTimer = 0;
      defender.ccImmuneTimer = CONST.CC_IMMUNITY_SEC;
      bonusLabel = "碎冰重击!";
    }

    let absorbed = 0;
    if (defender.shield > 0 && dmg > 0) {
      absorbed = Math.min(defender.shield, dmg);
      defender.shield -= absorbed;
      dmg -= absorbed;
    }

    if (attacker && attacker.userId !== defender.userId) {
      defender.lastHitById = attacker.userId;
    }

    defender.hp = Math.max(0, defender.hp - dmg);
    if (!opts.isDot) {
      defender.hitTimer = Math.max(defender.hitTimer, 0.20);
      const dir = defender.x >= impactX ? 1 : -1;
      const knock = Number(opts.knock || 0);
      if (knock !== 0) {
        defender.vx = dir * knock;
        defender._forcePosSeq = (defender._forcePosSeq || 0) + 1;
      }
      if (opts.liftVy) {
        defender.vy = opts.liftVy;
        defender.onGround = false;
        defender._forcePosSeq = (defender._forcePosSeq || 0) + 1;
      }
    }

    if (opts.lifesteal && attacker && attacker.hp > 0 && dmg > 0) {
      const heal = Math.max(2, Math.round(dmg * opts.lifesteal));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      emit(battle, { kind: "heal", targetId: attacker.userId, targetSide: attacker.side, amount: heal, text: `+${heal} 汲取`, color: "#d5a3ff", x: attacker.x, y: attacker.y - 44 });
    }

    if (attacker && (opts.tier || 1) < 4) {
      attacker.ult = clamp(attacker.ult + (opts.ultGain || Math.max(3, Math.round(dmg * 0.45))), 0, 100);
    }
    defender.ult = clamp(defender.ult + Math.max(2, Math.round((dmg + absorbed) * 0.42)), 0, 100);

    let interrupted = false;
    if (!opts.isDot && defender.state === "cast" && !defender.castReleased) {
      if (defender.castTier >= 3 || (defender.castCharging && (dmg >= 14 || status?.stun))) {
        interrupted = true;
        defender.state = "hit";
        defender.castTier = 0; defender.castElapsed = 0; defender.castDuration = 0;
        defender.castCharging = false; defender.chargeRatio = 0;
      }
    }

    if (status) {
      if (status.burn) {
        defender.burnStacks = clamp(defender.burnStacks + status.burn, 1, 3);
        defender.burnTimer = 3.5;
        if (defender.burnTick <= 0) defender.burnTick = 0.55;
      }
      if (status.frost && defender.freezeTimer <= 0) {
        defender.frostMeter = clamp(defender.frostMeter + status.frost, 0, 100);
        defender.slowTimer = Math.max(defender.slowTimer, 1.8);
        if (defender.frostMeter >= 100 && defender.ccImmuneTimer <= 0) {
          defender.frostMeter = 0;
          defender.freezeTimer = 1.25;
          defender.ccImmuneTimer = CONST.CC_IMMUNITY_SEC + 1.25;
          defender.vx = 0;
          defender._forcePosSeq = (defender._forcePosSeq || 0) + 1;
          emit(battle, { kind: "status", targetId: defender.userId, targetSide: defender.side, text: "❄ 冰冻定身!", color: "#8ee8ff", x: defender.x, y: defender.y - 54 });
        }
      }
      if (status.shock) defender.shockTimer = Math.max(defender.shockTimer, status.shock);
      if (status.soaked) defender.soakedTimer = Math.max(defender.soakedTimer, status.soaked);
      if (status.slow) defender.slowTimer = Math.max(defender.slowTimer, status.slow);
      if (status.stun && defender.ccImmuneTimer <= 0) {
        defender.stunTimer = Math.max(defender.stunTimer, status.stun);
        defender._forcePosSeq = (defender._forcePosSeq || 0) + 1;
        if (status.stun >= 0.45) defender.ccImmuneTimer = CONST.CC_IMMUNITY_SEC;
        emit(battle, { kind: "status", targetId: defender.userId, targetSide: defender.side, text: "⚡ 麻痹/眩晕!", color: "#ffe07d", x: defender.x, y: defender.y - 52 });
      }
    }

    emit(battle, {
      kind: interrupted ? "interrupt" : (opts.isDot ? "dot_hit" : "hit"),
      targetId: defender.userId,
      targetSide: defender.side,
      dmg, absorbed, bonusLabel, element, tier: opts.tier || 1,
      x: defender.x, y: defender.y - 38,
    });

    // 多人大战场自动击杀计分 + 3秒复活倒计时
    if (battle.mode === "battlefield" && defender.hp <= 0) {
      defender.state = "ko";
      defender.deaths += 1;
      defender.respawnTimer = CONST.RESPAWN_SEC;
      const killer = (attacker && attacker.userId !== defender.userId)
        ? attacker
        : findFighterById(battle, defender.lastHitById);
      if (killer && killer.userId !== defender.userId) {
        killer.kills += 1;
        killer.hp = Math.min(killer.maxHp, killer.hp + 28);
        killer.mp = Math.min(killer.maxMp, killer.mp + 25);
        killer.ult = clamp(killer.ult + 20, 0, 100);
      }
      emit(battle, {
        kind: "bf_kill",
        killerId: killer?.userId || "",
        killerName: killer?.username || "灼烧",
        victimId: defender.userId,
        victimName: defender.username,
        text: killer ? `⚔️ ${killer.username} 击败了 ${defender.username}！` : `🔥 ${defender.username} 倒下了！`
      });
    }

    return { hit: true, dmg, interrupted };
  }

  function spawnProjectile(battle, caster, spell, chargeRatio, yOffset = -30) {
    const u = clamp(chargeRatio || 0, 0, 1);
    const speed = spell.speedMax ? lerp(spell.speed, spell.speedMax, u) : spell.speed;
    const maxRange = spell.rangeMax ? lerp(spell.rangeMin, spell.rangeMax, u) : spell.range;
    const dmg = Math.round(spell.dmgMax ? lerp(spell.dmg, spell.dmgMax, u) : spell.dmg);
    const blastRadius = Math.round(spell.blastRadiusMax ? lerp(spell.blastRadius, spell.blastRadiusMax, u) : (spell.blastRadius || 36));
    const tipX = caster.x + caster.facing * 26;
    const tipY = caster.y + yOffset;

    const proj = {
      id: battle.nextEntityId++,
      ownerId: caster.userId,
      ownerSide: caster.side,
      element: caster.element,
      tier: spell.tier,
      spellKey: spell.key,
      spellName: spell.name,
      x: tipX, y: tipY,
      vx: caster.facing * speed,
      facing: caster.facing,
      startX: tipX,
      maxRange,
      hitRadius: (spell.hitRadius || 18) + u * 6,
      blastRadius,
      dmg,
      knock: spell.knock || 115,
      ultGain: spell.ultGain || 10,
      chargeRatio: u,
      status: spell.status || null,
      auraTick: spell.auraTick || 0,
      auraAcc: 0,
      auraRadius: spell.auraRadius || 0,
      auraDmg: spell.auraDmg || 0,
    };
    battle.projectiles.push(proj);
    emit(battle, {
      kind: "proj_spawn", projId: proj.id, casterId: caster.userId, casterSide: caster.side, element: caster.element,
      tier: spell.tier, spellKey: spell.key, x: Math.round(tipX), y: Math.round(tipY),
      flip: caster.facing < 0, chargeRatio: u,
    });
  }

  // 所有法术 100% 严格按施法者当前朝向 (caster.facing) 释放，绝不自动锁对手！
  function releaseSpell(battle, caster, chargeRatio) {
    const tier = caster.castTier;
    const spell = getSpellSpec(caster.element, tier);
    const u = clamp(chargeRatio || 0, 0, 1);

    caster.castReleased = true;
    caster.castCharging = false;
    caster.releasePulse = 1.0;

    if (spell.purify) purifyFighter(battle, caster);
    if (spell.heal) {
      const healAmt = Math.round(spell.healMax ? lerp(spell.heal, spell.healMax, u) : spell.heal);
      caster.hp = Math.min(caster.maxHp, caster.hp + healAmt);
      emit(battle, { kind: "heal", targetId: caster.userId, targetSide: caster.side, amount: healAmt, text: `+${healAmt} 圣光`, color: "#9dffbe", x: caster.x, y: caster.y - 44 });
    }
    if (spell.shieldGain) {
      const shAmt = Math.round(spell.shieldGain * (1 + u * 0.45));
      caster.shield = Math.min(60, caster.shield + shAmt);
      emit(battle, { kind: "status", targetId: caster.userId, targetSide: caster.side, text: `🛡 +${shAmt} 护盾`, color: "#ffe28a", x: caster.x, y: caster.y - 50 });
    }

    if (spell.behavior === "beam") {
      const tipX = caster.x + caster.facing * 26;
      const beamY = caster.y - 30;
      const endX = clamp(tipX + caster.facing * spell.range, WORLD.minX, WORLD.maxX);
      const minX = Math.min(tipX, endX), maxX = Math.max(tipX, endX);
      emit(battle, {
        kind: "beam_cast", casterId: caster.userId, casterSide: caster.side, element: caster.element, tier, spellKey: spell.key,
        x0: Math.round(tipX), x1: Math.round(endX), y: Math.round(beamY), flip: caster.facing < 0,
      });
      for (const enemy of battle.fighters) {
        if (!enemy || enemy.userId === caster.userId || enemy.state === "ko") continue;
        if (enemy.x >= minX - 16 && enemy.x <= maxX + 16 && Math.abs((enemy.y - 26) - beamY) <= (spell.beamHeight || 48)) {
          applyHit(battle, caster, enemy, {
            dmg: spell.dmg, knock: spell.knock, element: caster.element, tier, ultGain: spell.ultGain, impactX: caster.x, status: spell.status,
          });
        }
      }
      return;
    }

    if (spell.behavior === "projectile") {
      spawnProjectile(battle, caster, spell, u, tier === 2 ? -40 : -30);
      return;
    }

    if (spell.behavior === "multi_projectile") {
      const count = Math.round(lerp(spell.count, spell.countMax || spell.count, u));
      spawnProjectile(battle, caster, spell, u, -34);
      for (let k = 1; k < count; k++) {
        battle.delayedBursts.push({
          casterId: caster.userId, spell, chargeRatio: u, yOffset: -24 - (k % 3) * 10, timer: k * (spell.burstDelay || 0.13),
        });
      }
      return;
    }

    if (spell.behavior === "zone") {
      // 严格按当前朝向向前释放（2阶按蓄力距离，3阶/超位按固定前方射程，绝不锁敌回头！）
      const dist = spell.charge ? lerp(spell.rangeMin, spell.rangeMax, u) : (spell.range || 255);
      const targetX = clamp(caster.x + caster.facing * dist, WORLD.minX + 42, WORLD.maxX - 42);
      const targetY = findSurfaceY(targetX, caster.y);

      const radius = Math.round(spell.radiusMax ? lerp(spell.radius, spell.radiusMax, u) : spell.radius);
      const duration = spell.durationMax ? lerp(spell.duration, spell.durationMax, u) : spell.duration;
      const dmg = Math.round(spell.dmgMax ? lerp(spell.dmg, spell.dmgMax, u) : spell.dmg);
      const dotDmg = Math.round(spell.dotDmg ? spell.dotDmg * (1 + u * 0.45) : dmg);

      const zone = {
        id: battle.nextEntityId++,
        ownerId: caster.userId,
        ownerSide: caster.side,
        element: tier >= 4 ? "cosmic" : caster.element,
        tier,
        spellKey: spell.key,
        spellName: spell.name,
        x: targetX,
        y: targetY,
        flip: caster.facing < 0,
        facing: caster.facing,
        radius,
        delay: spell.delay || 0.2,
        age: 0,
        duration,
        tickInterval: spell.tickInterval || 0.4,
        tickAcc: 0,
        firstHitDone: false,
        moveSpeed: spell.moveSpeed || 0,
        pull: spell.pull || 0,
        liftVy: spell.liftVy || 0,
        dmg, dotDmg,
        knock: spell.knock || 145,
        ultGain: Math.max(4, Math.round((spell.ultGain || 16) / 3)),
        lifesteal: spell.lifesteal || 0,
        status: spell.status || null,
      };
      battle.zones.push(zone);
      emit(battle, {
        kind: "zone_spawn", zoneId: zone.id, casterId: caster.userId, casterSide: caster.side, element: zone.element, tier,
        spellKey: spell.key, x: Math.round(targetX), y: Math.round(targetY), flip: zone.flip, radius, chargeRatio: u,
      });
    }
  }

  function stepFighterStatus(battle, f, dt) {
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.state === "ko") {
      if (battle.mode === "battlefield" && f.respawnTimer > 0) {
        f.respawnTimer = Math.max(0, f.respawnTimer - dt);
        if (f.respawnTimer <= 0) {
          const sp = BATTLEFIELD_SPAWNS[battle.spawnCursor++ % BATTLEFIELD_SPAWNS.length];
          resetFighter(f, sp);
          emit(battle, { kind: "respawn", targetId: f.userId, x: sp.x, y: sp.y, text: `✨ ${f.username} 重返战场!` });
        }
      }
      return;
    }
    if (f.portalCd > 0) f.portalCd = Math.max(0, f.portalCd - dt);
    if (f.dropTimer > 0) f.dropTimer = Math.max(0, f.dropTimer - dt);
    if (f.powerBuffTimer > 0) f.powerBuffTimer = Math.max(0, f.powerBuffTimer - dt);
    if (f.ccImmuneTimer > 0) f.ccImmuneTimer = Math.max(0, f.ccImmuneTimer - dt);
    const damp = (factor) => Math.pow(factor, dt / 0.05);
    if (f.freezeTimer > 0) { f.freezeTimer = Math.max(0, f.freezeTimer - dt); f.vx *= damp(0.7); }
    if (f.stunTimer > 0) { f.stunTimer = Math.max(0, f.stunTimer - dt); f.vx *= damp(0.8); }
    if (f.shockTimer > 0) f.shockTimer = Math.max(0, f.shockTimer - dt);
    if (f.soakedTimer > 0) f.soakedTimer = Math.max(0, f.soakedTimer - dt);
    if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
    if (f.frostMeter > 0 && f.slowTimer <= 0) f.frostMeter = Math.max(0, f.frostMeter - 18 * dt);

    if (f.burnTimer > 0 && f.burnStacks > 0) {
      f.burnTimer = Math.max(0, f.burnTimer - dt);
      f.burnTick -= dt;
      if (f.burnTick <= 0) {
        f.burnTick = 0.55;
        const killer = findFighterById(battle, f.lastHitById);
        applyHit(battle, killer, f, { dmg: f.burnStacks * 3, element: "fire", isDot: true, impactX: f.x });
      }
      if (f.burnTimer <= 0) f.burnStacks = 0;
    }
  }

  function integrateBody(battle, f, dt, gravityScale = 1) {
    const prevY = f.y;
    f.x = clamp(f.x + f.vx * dt, WORLD.minX, WORLD.maxX);

    let inUpdraft = false;
    for (const u of UPDRAFTS) {
      if (f.x >= u.x1 && f.x <= u.x2 && f.y >= u.yTop && f.y <= u.yBot + 4) {
        inUpdraft = true;
        f.onGround = false;
        f.vy = Math.max(-360, f.vy - 1480 * dt);
        if (f.jumpsLeft < 1) f.jumpsLeft = 1;
        break;
      }
    }

    if (f.onGround && f.y < WORLD.groundY - 1) {
      const stillSupported = PLATFORMS.some((pl) => Math.abs(f.y - pl.y) <= 2 && f.x >= pl.x1 - 6 && f.x <= pl.x2 + 6);
      if (!stillSupported) f.onGround = false;
    }

    if (!f.onGround || f.vy !== 0) {
      if (!inUpdraft) {
        f.vy += CONST.GRAVITY * gravityScale * dt;
        if (gravityScale < 0.5 && f.vy > 85) f.vy = 85; // 空中吟唱高阶法术优雅滞空缓降
      }
      f.y += f.vy * dt;

      let landed = false;
      if (f.vy >= 0 && f.dropTimer <= 0) {
        for (const pl of PLATFORMS) {
          if (f.x >= pl.x1 - 6 && f.x <= pl.x2 + 6 && prevY <= pl.y + 4 && f.y >= pl.y) {
            f.y = pl.y; f.vy = 0; f.onGround = true; f.jumpsLeft = 2; landed = true; break;
          }
        }
      }

      if (!landed && f.y >= WORLD.groundY) {
        f.y = WORLD.groundY; f.vy = 0; f.onGround = true; f.jumpsLeft = 2;
      }

      if (f.y < 76) { f.y = 76; if (f.vy < 0) f.vy = 0; }
      if (f.onGround && f.state === "jump") f.state = Math.abs(f.vx) > 8 ? "move" : "idle";
    }
  }

  function tryUsePortal(battle, f) {
    if (f.portalCd > 0 || f.state === "ko" || f.freezeTimer > 0 || f.stunTimer > 0) return false;
    for (const pt of PORTALS) {
      if (Math.abs(f.x - pt.x) <= 28 && Math.abs(f.y - pt.y) <= 26) {
        const dest = PORTALS.find((p2) => p2.id === pt.pairId);
        if (!dest) return false;
        const fromX = f.x, fromY = f.y;
        f.x = dest.x; f.y = dest.y; f.vy = -80; f.onGround = false; f.jumpsLeft = 2;
        f.portalCd = CONST.PORTAL_CD;
        f.facing = dest.x > WORLD.width / 2 ? -1 : 1;
        f._forcePosSeq = (f._forcePosSeq || 0) + 1;
        emit(battle, { kind: "portal", targetId: f.userId, side: f.side, fromX: Math.round(fromX), fromY: Math.round(fromY), toX: Math.round(dest.x), toY: Math.round(dest.y), color: pt.color });
        return true;
      }
    }
    return false;
  }

  function stepFighter(battle, f, inp, dt) {
    if (!f) return;
    f.mp = Math.min(f.maxMp, f.mp + CONST.MP_REGEN * dt);
    if (f.dashCd > 0) f.dashCd = Math.max(0, f.dashCd - dt);
    if (f.hitTimer > 0) f.hitTimer = Math.max(0, f.hitTimer - dt);
    if (f.releasePulse > 0) f.releasePulse = Math.max(0, f.releasePulse - dt * 3.6);
    if (f.quickCastTimer > 0) f.quickCastTimer = Math.max(0, f.quickCastTimer - dt);
    for (const k of [1, 2, 3, 4]) if (f.cds[k] > 0) f.cds[k] = Math.max(0, f.cds[k] - dt);

    stepFighterStatus(battle, f, dt);
    if (f.state === "ko") return;

    const isWind = f.element === "wind";
    const dashCdMax = isWind ? CONST.WIND_DASH_CD : CONST.DASH_CD;
    let moveSpeed = CONST.MOVE_SPEED * (isWind ? CONST.WIND_SPEED_MULT : 1);
    if (f.powerBuffTimer > 0) moveSpeed *= 1.20;
    if (f.slowTimer > 0) moveSpeed *= 0.58;
    if (f.soakedTimer > 0) moveSpeed *= 0.88;

    const jumpJustPressed = !!inp.jumpTap || (!!inp.jump && !f.jumpWasHeld);
    f.jumpWasHeld = !!inp.jump;

    if (f.freezeTimer > 0 || f.stunTimer > 0) {
      f.state = "hit";
      if (f.castCharging) { f.castCharging = false; f.castTier = 0; f.chargeRatio = 0; }
      integrateBody(battle, f, dt);
      return;
    }

    // 客户端本地零延迟移动校验接管（仅限自由行动且未受控/未受击时；速度边界防作弊校验）
    let clientPosApplied = false;
    const cp = inp.clientPos;
    if (cp && f.hitTimer <= 0) {
      const cx = clamp(Number(cp.x), WORLD.minX, WORLD.maxX);
      const cy = clamp(Number(cp.y), 76, WORLD.groundY);
      const maxStep = Math.max(105, CONST.DASH_SPEED * Math.max(dt, 0.05) * 2.6);
      if (Number.isFinite(cx) && Number.isFinite(cy) && Math.hypot(cx - f.x, cy - f.y) <= maxStep) {
        f.x = cx;
        f.y = cy;
        if (Number.isFinite(Number(cp.vx))) f.vx = clamp(Number(cp.vx), -650, 650);
        if (Number.isFinite(Number(cp.vy))) f.vy = clamp(Number(cp.vy), -650, 950);
        f.onGround = !!cp.onGround;
        if (cp.facing === -1 || cp.facing === 1) f.facing = cp.facing;
        clientPosApplied = true;
      }
    }

    if (f.dashTimer > 0) {
      f.dashTimer = Math.max(0, f.dashTimer - dt);
      if (!clientPosApplied) f.x = clamp(f.x + f.vx * dt, WORLD.minX, WORLD.maxX);
      if (f.dashTimer <= 0) { f.vx *= 0.25; f.state = f.onGround ? "idle" : "jump"; }
      return;
    }

    if (inp.interact && tryUsePortal(battle, f)) return;

    if (!clientPosApplied && inp.down && f.onGround && f.y < WORLD.groundY - 2) {
      f.dropTimer = 0.24; f.onGround = false; f.y += 4; f.vy = 60;
    }

    if (f.state === "cast") {
      // 瞬步取消蓄力/收招后摇（让闪避走位极度轻快！）
      if (inp.dash && f.dashCd <= 0 && (f.castCharging || f.castReleased)) {
        const dir = inp.left ? -1 : inp.right ? 1 : f.facing;
        f.facing = dir; f.dashTimer = CONST.DASH_DURATION; f.dashCd = dashCdMax; f.vx = dir * CONST.DASH_SPEED;
        f.state = "dash"; f.castCharging = false; f.castTier = 0; f.castElapsed = 0; f.castDuration = 0; f.castReleased = false; f.chargeRatio = 0;
        return;
      }
      if (f.castCharging) {
        f.castElapsed += dt;
        const u = clamp((f.castElapsed - CONST.CHARGE_MIN) / (CONST.CHARGE_MAX - CONST.CHARGE_MIN), 0, 1);
        f.chargeRatio = u;
        if (!clientPosApplied) {
          const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
          f.vx = moveDir * moveSpeed * 0.78;
          if (moveDir !== 0) f.facing = moveDir; // 蓄力中可自由转向 + 轻快走位！
          // 蓄力中全程允许起跳与二段跳！
          if (jumpJustPressed && f.jumpsLeft > 0) {
            const isSecond = !f.onGround;
            f.vy = isSecond ? CONST.DOUBLE_JUMP_VY : CONST.JUMP_VY;
            f.onGround = false;
            f.jumpsLeft -= 1;
            if (isSecond) {
              emit(battle, { kind: "double_jump", targetId: f.userId, side: f.side, x: Math.round(f.x), y: Math.round(f.y), element: f.element });
            }
          }
        }

        const spell = getSpellSpec(f.element, 2);
        const dist = spell.rangeMax ? lerp(spell.rangeMin, spell.rangeMax, u) : 240;
        f.aimX = clamp(f.x + f.facing * dist, WORLD.minX + 36, WORLD.maxX - 36);
        f.aimY = findSurfaceY(f.aimX, f.y);

        const releasedByPlayer = !inp.holdTier2 && f.castElapsed >= CONST.CHARGE_MIN;
        if (releasedByPlayer || f.castElapsed >= CONST.CHARGE_AUTO_RELEASE) {
          releaseSpell(battle, f, u);
          f.castDuration = f.castElapsed;
        }
        if (!clientPosApplied) integrateBody(battle, f, dt);
        return;
      }

      // 3阶/超位空中滞空吟唱：微移 + 0.22x 优雅缓降
      const hoverCast = !f.castReleased && f.castTier >= 3 && !f.onGround;
      if (!clientPosApplied) {
        const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
        if (f.castTier <= 2) {
          f.vx = moveDir !== 0 ? moveDir * moveSpeed * 0.72 : f.vx * Math.pow(0.86, dt / 0.05);
        } else if (hoverCast) {
          f.vx = moveDir * moveSpeed * 0.45;
        } else {
          f.vx *= Math.pow(0.76, dt / 0.05);
        }
      }
      f.castElapsed += dt;
      if (!f.castReleased && f.castElapsed >= f.castDuration) {
        releaseSpell(battle, f, 0);
      }
      const postCast = f.castTier >= 3 ? 0.16 : 0.10;
      if (f.castReleased && f.castElapsed >= f.castDuration + postCast) {
        f.state = f.onGround ? "idle" : "jump";
        f.castTier = 0; f.castElapsed = 0; f.castDuration = 0; f.castReleased = false; f.chargeRatio = 0;
      }
      if (!clientPosApplied) integrateBody(battle, f, dt, hoverCast ? 0.22 : 1);
      return;
    }

    if (f.hitTimer > 0) {
      f.state = "hit"; f.vx *= Math.pow(0.84, dt / 0.05); integrateBody(battle, f, dt); return;
    }

    if (inp.dash && f.dashCd <= 0) {
      const dir = inp.left ? -1 : inp.right ? 1 : f.facing;
      f.facing = dir; f.dashTimer = CONST.DASH_DURATION; f.dashCd = dashCdMax; f.vx = dir * CONST.DASH_SPEED; f.state = "dash";
      return;
    }

    // 自由朝向：若按着左/右方向键同时施法，先切到该方向，但绝不自动锁定敌人！
    const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    if (moveDir !== 0) f.facing = moveDir;

    const wantTier = Number(inp.castTier) || (inp.holdTier2 ? 2 : 0);
    if (wantTier >= 1 && wantTier <= 4) {
      const spell = getSpellSpec(f.element, wantTier);
      const canAfford = wantTier === 4 ? f.ult >= 100 : f.mp >= spell.mp;
      if (canAfford && f.cds[wantTier] <= 0) {
        if (wantTier === 4) f.ult = 0;
        else f.mp -= spell.mp;
        f.cds[wantTier] = spell.cd;

        // 1阶全系真正零前摇瞬发：空中/跑动/二段跳全可瞬发，零移动打断！
        if (wantTier === 1 || (!spell.charge && !(spell.castTime > 0))) {
          f.castTier = wantTier;
          f.quickCastTimer = 0.22;
          f.quickCastTier = wantTier;
          releaseSpell(battle, f, 0);
          f.castTier = 0;
          f.castReleased = false;
          // 不 return！继续走下面的正常跑动/跳跃逻辑，手感极度轻快！
        } else {
          f.state = "cast";
          f.castTier = wantTier;
          f.castElapsed = 0;
          f.castReleased = false;
          f.chargeRatio = 0;
          if (spell.charge) {
            f.castCharging = true;
            f.castDuration = CONST.CHARGE_MAX;
            f.aimX = clamp(f.x + f.facing * (spell.rangeMin || 150), WORLD.minX + 36, WORLD.maxX - 36);
            f.aimY = findSurfaceY(f.aimX, f.y);
          } else {
            f.castCharging = false;
            f.castDuration = spell.castTime || 0.52;
            if (!f.onGround && f.vy > 0) f.vy *= 0.25; // 空中吟唱立刻切入优雅滞空
          }
          if (!spell.charge) f.vx *= 0.45;
          return;
        }
      }
    }

    if (clientPosApplied) {
      f.state = !f.onGround ? "jump" : (moveDir !== 0 || Math.abs(f.vx) > 8 ? "move" : "idle");
      return;
    }

    f.vx = moveDir * moveSpeed;

    if (jumpJustPressed && f.jumpsLeft > 0) {
      const isSecond = !f.onGround;
      f.vy = isSecond ? CONST.DOUBLE_JUMP_VY : CONST.JUMP_VY;
      f.onGround = false;
      f.jumpsLeft -= 1;
      if (isSecond) {
        emit(battle, { kind: "double_jump", targetId: f.userId, side: f.side, x: Math.round(f.x), y: Math.round(f.y), element: f.element });
      }
    }

    f.state = !f.onGround ? "jump" : (moveDir !== 0 ? "move" : "idle");
    integrateBody(battle, f, dt);
  }

  function stepOrb(battle, dt) {
    if (!battle.orb) {
      battle.orbTimer -= dt;
      if (battle.orbTimer <= 0) {
        const spec = ORB_TYPES[battle.orbSeed % ORB_TYPES.length];
        battle.orbSeed += 1;
        battle.orb = { ...spec, x: ORB_SPAWN.x, y: ORB_SPAWN.y };
        emit(battle, { kind: "orb_spawn", orb: battle.orb, text: `💎 中路高台刷新【${spec.name}】！` });
      }
      return;
    }

    for (const f of battle.fighters) {
      if (!f || f.state === "ko") continue;
      if (Math.hypot(f.x - battle.orb.x, (f.y - 24) - battle.orb.y) <= 28) {
        const orb = battle.orb;
        battle.orb = null;
        battle.orbTimer = ORB_SPAWN.respawnDelay;
        if (orb.type === "mana") {
          f.mp = Math.min(f.maxMp, f.mp + 45);
          f.ult = clamp(f.ult + 25, 0, 100);
          emit(battle, { kind: "status", targetId: f.userId, targetSide: f.side, text: "💎 +45MP +25%奥义!", color: "#6be0ff", x: f.x, y: f.y - 54 });
        } else if (orb.type === "heal") {
          purifyFighter(battle, f);
          f.hp = Math.min(f.maxHp, f.hp + 38);
          emit(battle, { kind: "heal", targetId: f.userId, targetSide: f.side, amount: 38, text: "💛 +38HP 圣愈!", color: "#ffe87a", x: f.x, y: f.y - 52 });
        } else {
          f.powerBuffTimer = 6.0;
          emit(battle, { kind: "status", targetId: f.userId, targetSide: f.side, text: "🟣 狂暴星核 6s!", color: "#e09cff", x: f.x, y: f.y - 54 });
        }
        emit(battle, { kind: "orb_pickup", targetId: f.userId, side: f.side, orbType: orb.type, x: orb.x, y: orb.y });
        break;
      }
    }
  }

  function stepProjectiles(battle, dt) {
    const projs = battle.projectiles;

    for (let i = projs.length - 1; i >= 0; i--) {
      const a = projs[i];
      if (!a || a._dead) continue;
      for (let j = i - 1; j >= 0; j--) {
        const b = projs[j];
        if (!b || b._dead || a.ownerId === b.ownerId) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) <= (a.hitRadius + b.hitRadius) * 0.72) {
          if (a.tier === b.tier) {
            a._dead = true; b._dead = true;
            emit(battle, { kind: "clash", x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), text: "法术抵消!" });
          } else if (a.tier > b.tier) {
            b._dead = true;
            emit(battle, { kind: "clash", x: Math.round(b.x), y: Math.round(b.y), text: "压制穿透!" });
          } else {
            a._dead = true;
            emit(battle, { kind: "clash", x: Math.round(a.x), y: Math.round(a.y), text: "压制穿透!" });
          }
          break;
        }
      }
    }

    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      if (pr._dead) { projs.splice(i, 1); continue; }

      pr.x += pr.vx * dt;
      const traveled = Math.abs(pr.x - pr.startX);
      const attacker = findFighterById(battle, pr.ownerId);

      if (pr.auraTick > 0) {
        pr.auraAcc += dt;
        if (pr.auraAcc >= pr.auraTick) {
          pr.auraAcc = 0;
          for (const defender of battle.fighters) {
            if (!defender || defender.userId === pr.ownerId || defender.state === "ko") continue;
            if (Math.hypot(defender.x - pr.x, (defender.y - 26) - pr.y) <= pr.auraRadius) {
              applyHit(battle, attacker, defender, {
                dmg: pr.auraDmg, knock: 35, element: pr.element, tier: pr.tier,
                impactX: pr.x, isDot: true, status: { shock: 3.0 }
              });
            }
          }
        }
      }

      let hitPillar = false;
      if (pr.tier === 1) {
        for (const pil of PILLARS) {
          if (pr.x >= pil.x1 - 4 && pr.x <= pil.x2 + 4 && pr.y >= pil.yTop - 4 && pr.y <= pil.yBot) {
            hitPillar = true; break;
          }
        }
      }

      let directTarget = null;
      if (!hitPillar) {
        for (const defender of battle.fighters) {
          if (!defender || defender.userId === pr.ownerId || defender.state === "ko") continue;
          const dx = Math.abs(defender.x - pr.x);
          const dy = Math.abs((defender.y - 25) - pr.y);
          if (dx <= pr.hitRadius + 11 && dy <= pr.hitRadius + 22) {
            directTarget = defender; break;
          }
        }
      }

      const outOfRange = traveled >= pr.maxRange || pr.x <= WORLD.minX || pr.x >= WORLD.maxX;

      if (hitPillar || directTarget || outOfRange) {
        const bx = clamp(pr.x, WORLD.minX + 8, WORLD.maxX - 8);
        emit(battle, {
          kind: "proj_explode", projId: pr.id, element: pr.element, tier: pr.tier, spellKey: pr.spellKey,
          x: Math.round(bx), y: Math.round(pr.y), groundY: WORLD.groundY, flip: pr.facing < 0,
          blastRadius: pr.blastRadius, hitTarget: !!directTarget, hitPillar,
        });
        if (!hitPillar) {
          for (const defender of battle.fighters) {
            if (!defender || defender.userId === pr.ownerId || defender.state === "ko") continue;
            const dist = Math.hypot(defender.x - bx, (defender.y - 25) - pr.y);
            if (defender === directTarget || dist <= pr.blastRadius) {
              applyHit(battle, attacker, defender, {
                dmg: pr.dmg, knock: pr.knock, element: pr.element, tier: pr.tier,
                ultGain: pr.ultGain, impactX: bx, status: pr.status,
              });
            }
          }
        }
        projs.splice(i, 1);
      }
    }
  }

  function stepZones(battle, dt) {
    const zones = battle.zones;
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      z.age += dt;
      if (z.moveSpeed && z.age >= z.delay) {
        z.x = clamp(z.x + z.facing * z.moveSpeed * dt, WORLD.minX + 32, WORLD.maxX - 32);
      }

      const attacker = findFighterById(battle, z.ownerId);

      if (z.pull && z.age >= z.delay) {
        for (const defender of battle.fighters) {
          if (!defender || defender.userId === z.ownerId || defender.state === "ko" || defender.dashTimer > 0) continue;
          const dx = z.x - defender.x;
          const dy = Math.abs(z.y - defender.y);
          if (Math.abs(dx) <= z.radius + 55 && Math.abs(dx) > 8 && dy <= 155) {
            defender.x = clamp(defender.x + Math.sign(dx) * z.pull * dt, WORLD.minX, WORLD.maxX);
            defender._forcePosSeq = (defender._forcePosSeq || 0) + 1;
          }
        }
      }

      if (z.age >= z.delay) {
        z.tickAcc += dt;
        const shouldHit = !z.firstHitDone || z.tickAcc >= z.tickInterval;
        if (shouldHit) {
          const isFirst = !z.firstHitDone;
          z.firstHitDone = true;
          z.tickAcc = 0;
          for (const defender of battle.fighters) {
            if (!defender || defender.userId === z.ownerId || defender.state === "ko") continue;
            const dx = Math.abs(defender.x - z.x);
            const dyUp = z.y - defender.y;
            const dyDown = defender.y - z.y;
            const maxH = z.tier >= 3 ? 165 : 96;
            if (dx <= z.radius && dyUp >= -26 && dyUp <= maxH && dyDown <= 44) {
              applyHit(battle, attacker, defender, {
                dmg: isFirst ? z.dmg : z.dotDmg,
                knock: isFirst ? z.knock : (z.knock * 0.35),
                liftVy: z.liftVy || 0,
                element: z.element, tier: z.tier, ultGain: z.ultGain, lifesteal: z.lifesteal,
                impactX: z.x, isDot: !isFirst, status: z.status,
              });
            }
          }
        }
      }

      if (z.age >= z.delay + z.duration) zones.splice(i, 1);
    }
  }

  function stepDelayedBursts(battle, dt) {
    for (let i = battle.delayedBursts.length - 1; i >= 0; i--) {
      const b = battle.delayedBursts[i];
      b.timer -= dt;
      if (b.timer <= 0) {
        battle.delayedBursts.splice(i, 1);
        const caster = findFighterById(battle, b.casterId);
        if (caster && caster.state !== "ko" && caster.freezeTimer <= 0 && caster.stunTimer <= 0) {
          spawnProjectile(battle, caster, b.spell, b.chargeRatio, b.yOffset);
        }
      }
    }
  }

  // 客户端 60/120Hz 零延迟本地移动预测（复用与服务端完全一致的平台/气流/二段跳/穿台/瞬步物理）
  const _predDummyBattle = { events: [] };
  function predictFighterMovement(f, inp, dt) {
    if (!f || f.state === "ko" || dt <= 0) return;
    if (f.dropTimer > 0) f.dropTimer = Math.max(0, f.dropTimer - dt);
    if (f.dashCd > 0) f.dashCd = Math.max(0, f.dashCd - dt);
    if (f.hitTimer > 0) f.hitTimer = Math.max(0, f.hitTimer - dt);
    if (f.quickCastTimer > 0) f.quickCastTimer = Math.max(0, f.quickCastTimer - dt);
    if (f.releasePulse > 0) f.releasePulse = Math.max(0, f.releasePulse - dt * 3.6);
    if (f.freezeTimer > 0) f.freezeTimer = Math.max(0, f.freezeTimer - dt);
    if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - dt);

    const isWind = f.element === "wind";
    const dashCdMax = isWind ? CONST.WIND_DASH_CD : CONST.DASH_CD;
    let moveSpeed = CONST.MOVE_SPEED * (isWind ? CONST.WIND_SPEED_MULT : 1);
    if (f.powerBuffTimer > 0) moveSpeed *= 1.20;
    if (f.slowTimer > 0) moveSpeed *= 0.58;
    if (f.soakedTimer > 0) moveSpeed *= 0.88;

    const jumpJustPressed = !!inp.jumpTap || (!!inp.jump && !f.jumpWasHeld);
    f.jumpWasHeld = !!inp.jump;

    if (f.freezeTimer > 0 || f.stunTimer > 0) {
      f.vx *= Math.pow(f.freezeTimer > 0 ? 0.7 : 0.8, dt / 0.05);
      integrateBody(_predDummyBattle, f, dt);
      return;
    }
    if (f.dashTimer > 0) {
      f.dashTimer = Math.max(0, f.dashTimer - dt);
      f.x = clamp(f.x + f.vx * dt, WORLD.minX, WORLD.maxX);
      if (f.dashTimer <= 0) { f.vx *= 0.25; f.state = f.onGround ? "idle" : "jump"; }
      return;
    }
    if (inp.down && f.onGround && f.y < WORLD.groundY - 2) {
      f.dropTimer = 0.24; f.onGround = false; f.y += 4; f.vy = 60;
    }
    if (f.state === "cast") {
      if (inp.dash && f.dashCd <= 0 && (f.castCharging || f.castReleased)) {
        const dir = inp.left ? -1 : inp.right ? 1 : f.facing;
        f.facing = dir; f.dashTimer = CONST.DASH_DURATION; f.dashCd = dashCdMax; f.vx = dir * CONST.DASH_SPEED;
        f.state = "dash"; f.castCharging = false; f.chargeRatio = 0;
        return;
      }
      if (f.castCharging) {
        const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
        f.vx = moveDir * moveSpeed * 0.78;
        if (moveDir !== 0) f.facing = moveDir;
        if (jumpJustPressed && f.jumpsLeft > 0) {
          const isSecond = !f.onGround;
          f.vy = isSecond ? CONST.DOUBLE_JUMP_VY : CONST.JUMP_VY;
          f.onGround = false;
          f.jumpsLeft -= 1;
        }
        integrateBody(_predDummyBattle, f, dt);
        return;
      }
      const hoverCast = !f.castReleased && f.castTier >= 3 && !f.onGround;
      const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (f.castTier <= 2) {
        f.vx = moveDir !== 0 ? moveDir * moveSpeed * 0.72 : f.vx * Math.pow(0.86, dt / 0.05);
      } else if (hoverCast) {
        f.vx = moveDir * moveSpeed * 0.45;
      } else {
        f.vx *= Math.pow(0.76, dt / 0.05);
      }
      integrateBody(_predDummyBattle, f, dt, hoverCast ? 0.22 : 1);
      return;
    }
    if (f.hitTimer > 0) {
      f.vx *= Math.pow(0.84, dt / 0.05);
      integrateBody(_predDummyBattle, f, dt);
      return;
    }
    if (inp.dash && f.dashCd <= 0) {
      const dir = inp.left ? -1 : inp.right ? 1 : f.facing;
      f.facing = dir; f.dashTimer = CONST.DASH_DURATION; f.dashCd = dashCdMax; f.vx = dir * CONST.DASH_SPEED; f.state = "dash";
      return;
    }
    const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    if (moveDir !== 0) f.facing = moveDir;
    f.vx = moveDir * moveSpeed;

    if (jumpJustPressed && f.jumpsLeft > 0) {
      const isSecond = !f.onGround;
      f.vy = isSecond ? CONST.DOUBLE_JUMP_VY : CONST.JUMP_VY;
      f.onGround = false;
      f.jumpsLeft -= 1;
    }
    f.state = !f.onGround ? "jump" : (moveDir !== 0 ? "move" : "idle");
    integrateBody(_predDummyBattle, f, dt);
  }

  // 多人大战场通用步进：getInput(fighter) 返回该玩家输入
  function stepBattleMany(battle, getInput, dt) {
    stepDelayedBursts(battle, dt);
    for (const f of battle.fighters) {
      if (!f) continue;
      stepFighter(battle, f, getInput(f) || {}, dt);
    }
    stepOrb(battle, dt);
    stepProjectiles(battle, dt);
    stepZones(battle, dt);
  }

  // 向下兼容 1v1 两参数步进
  function stepBattle(battle, inp1, inp2, dt) {
    stepBattleMany(battle, (f) => (f === battle.p1 ? inp1 : inp2), dt);
  }

  return {
    WORLD,
    PLATFORMS,
    PILLARS,
    UPDRAFTS,
    PORTALS,
    BATTLEFIELD_SPAWNS,
    COSTUME_CYCLE,
    ORB_SPAWN,
    ORB_TYPES,
    CONST,
    ELEMENT_SPECS,
    ELEMENT_LIST: Object.values(ELEMENT_SPECS),
    COSMIC_ULT,
    VALID_ELEMENTS,
    getSpellSpec,
    findSurfaceY,
    createFighter,
    resetFighter,
    createBattleState,
    createBattlefieldState,
    stepBattle,
    stepBattleMany,
    predictFighterMovement,
    applyHit,
  };
});
