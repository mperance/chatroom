/* ==========================================================================
 * 混乱大枪战 (Gun Mayhem) 共享核心：物理、地图、武器、帽子与常量
 * Node 服务端与浏览器客户端共用同一套确定性物理参数与步进函数，保证零延迟手感一致。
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
    width: 1280,
    height: 720,
    blastLeft: -105,
    blastRight: 1385,
    blastTop: -165,
    blastBottom: 815
  });

  const PHYSICS = Object.freeze({
    playerW: 28,
    playerH: 42,
    moveSpeed: 330,
    groundAccel: 3500,
    groundFriction: 2800,
    iceAccel: 1180,
    iceFriction: 340,
    airAccel: 2100,
    airDrag: 1.4,
    gravityUp: 1480,
    gravityDown: 1920,
    maxFallSpeed: 790,
    jumpSpeed: 605,
    doubleJumpSpeed: 565,
    jumpCutFactor: 0.58,
    jumpCutThreshold: -210,
    maxAirJumps: 1,
    coyoteMs: 115,
    jumpBufferMs: 125,
    dropThroughMs: 220,
    knockGroundDecay: 0.035,
    knockIceDecay: 0.36,
    knockAirDecay: 0.24,
    knockCounterAccel: 340,
    maxKnockSpeed: 1350,
    stunSpeedThreshold: 440,
    maxLives: 3,
    totalRounds: 5,
    grenadeMax: 3,
    grenadeRegenMs: 5200,
    grenadeCooldownMs: 520,
    grenadeFuseMs: 1120,
    grenadeSpeedX: 500,
    grenadeSpeedY: -390,
    grenadeGravity: 1120,
    grenadeBounce: 0.56,
    grenadeRadius: 134,
    grenadeKnockX: 930,
    grenadeKnockY: -390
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

  const WEAPONS = Object.freeze({
    pistol: Object.freeze({
      id: "pistol",
      label: "经典手枪",
      short: "手枪",
      ammo: -1,
      maxAmmo: -1,
      cooldownMs: 225,
      kind: "bullet",
      pellets: 1,
      spread: 0.015,
      speed: 1120,
      lifetimeMs: 1150,
      knockX: 300,
      knockY: -120,
      recoil: 80,
      shake: 0.14,
      hitstopMs: 0,
      color: "#fde68a",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_tracer",
      weight: 0
    }),
    smg: Object.freeze({
      id: "smg",
      label: "疾风冲锋枪",
      short: "冲锋枪",
      ammo: 38,
      maxAmmo: 38,
      cooldownMs: 82,
      kind: "bullet",
      pellets: 1,
      spread: 0.075,
      speed: 1220,
      lifetimeMs: 950,
      knockX: 220,
      knockY: -72,
      recoil: 58,
      shake: 0.1,
      hitstopMs: 0,
      color: "#67e8f9",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_tracer",
      weight: 22
    }),
    shotgun: Object.freeze({
      id: "shotgun",
      label: "双管霰弹枪",
      short: "霰弹枪",
      ammo: 8,
      maxAmmo: 8,
      cooldownMs: 510,
      kind: "bullet",
      pellets: 6,
      spread: 0.24,
      speed: 1060,
      lifetimeMs: 420,
      knockX: 175,
      knockY: -155,
      recoil: 330,
      shake: 0.42,
      hitstopMs: 22,
      color: "#fb923c",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_tracer",
      weight: 20
    }),
    sniper: Object.freeze({
      id: "sniper",
      label: "巴雷特重狙",
      short: "重狙",
      ammo: 5,
      maxAmmo: 5,
      cooldownMs: 760,
      kind: "hitscan",
      range: 1180,
      knockX: 1020,
      knockY: -290,
      recoil: 420,
      shake: 0.62,
      hitstopMs: 36,
      color: "#fef08a",
      muzzleVfx: "beam_sniper",
      projVfx: "",
      weight: 16
    }),
    minigun: Object.freeze({
      id: "minigun",
      label: "加特林机枪",
      short: "加特林",
      ammo: 60,
      maxAmmo: 60,
      cooldownMs: 65,
      kind: "bullet",
      pellets: 1,
      spread: 0.095,
      speed: 1260,
      lifetimeMs: 1000,
      knockX: 255,
      knockY: -65,
      recoil: 135,
      shake: 0.16,
      hitstopMs: 0,
      color: "#fbbf24",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_tracer",
      weight: 15
    }),
    rocket: Object.freeze({
      id: "rocket",
      label: "RPG 火箭筒",
      short: "火箭筒",
      ammo: 4,
      maxAmmo: 4,
      cooldownMs: 690,
      kind: "rocket",
      speed: 790,
      lifetimeMs: 2100,
      blastRadius: 132,
      knockX: 940,
      knockY: -360,
      recoil: 290,
      shake: 0.56,
      hitstopMs: 30,
      color: "#fb923c",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_rocket",
      blastVfx: "blast_rocket",
      weight: 16
    }),
    flamer: Object.freeze({
      id: "flamer",
      label: "烈焰喷火器",
      short: "喷火器",
      ammo: 42,
      maxAmmo: 42,
      cooldownMs: 75,
      kind: "flame",
      pellets: 1,
      spread: 0.15,
      speed: 560,
      lifetimeMs: 380,
      knockX: 265,
      knockY: -160,
      recoil: 52,
      shake: 0.11,
      hitstopMs: 0,
      color: "#f97316",
      muzzleVfx: "muzzle_flamer",
      projVfx: "",
      weight: 15
    }),
    laser: Object.freeze({
      id: "laser",
      label: "激光脉冲步枪",
      short: "激光枪",
      ammo: 18,
      maxAmmo: 18,
      cooldownMs: 175,
      kind: "bullet",
      pellets: 1,
      spread: 0.012,
      speed: 1520,
      lifetimeMs: 1000,
      knockX: 445,
      knockY: -125,
      recoil: 68,
      shake: 0.2,
      hitstopMs: 0,
      color: "#38bdf8",
      muzzleVfx: "muzzle_smg",
      projVfx: "proj_laser",
      weight: 17
    }),
    plasma: Object.freeze({
      id: "plasma",
      label: "等离子重炮",
      short: "等离子",
      ammo: 5,
      maxAmmo: 5,
      cooldownMs: 600,
      kind: "plasma",
      speed: 670,
      lifetimeMs: 2000,
      blastRadius: 142,
      knockX: 1000,
      knockY: -340,
      recoil: 240,
      shake: 0.54,
      hitstopMs: 28,
      color: "#c084fc",
      muzzleVfx: "muzzle_pistol",
      projVfx: "proj_plasma",
      blastVfx: "blast_plasma",
      weight: 13
    }),
    nuke: Object.freeze({
      id: "nuke",
      label: "核爆终结炮",
      short: "核爆炮",
      ammo: 2,
      maxAmmo: 2,
      cooldownMs: 920,
      kind: "nuke",
      speed: 560,
      lifetimeMs: 2200,
      blastRadius: 215,
      knockX: 1260,
      knockY: -470,
      recoil: 400,
      shake: 0.85,
      hitstopMs: 48,
      color: "#facc15",
      muzzleVfx: "muzzle_shotgun",
      projVfx: "proj_rocket",
      blastVfx: "blast_nuke",
      weight: 6
    })
  });

  const BUFFS = Object.freeze({
    star:   { id: "star",   label: "无敌金星", durationMs: 6000, color: "#facc15" },
    shield: { id: "shield", label: "能量护盾", charges: 3,       color: "#38bdf8" },
    power:  { id: "power",  label: "超级击飞", durationMs: 8500, color: "#fb7185" },
    smoke:  { id: "smoke",  label: "战术烟幕", durationMs: 4500, color: "#cbd5e1" },
    life:   { id: "life",   label: "急救+1命", durationMs: 0,    color: "#4ade80" }
  });

  const MAPS = Object.freeze({
    sky_island: Object.freeze({
      id: "sky_island",
      name: "天空浮岛",
      badge: "☁️ 天空浮岛",
      desc: "经典三层浮空木石台 · 标准摩擦",
      theme: "sky",
      platforms: Object.freeze([
        { x: 255, y: 550, w: 770, h: 24, style: "stone", ice: false },
        { x: 92,  y: 432, w: 268, h: 20, style: "wood",  ice: false },
        { x: 920, y: 432, w: 268, h: 20, style: "wood",  ice: false },
        { x: 455, y: 358, w: 370, h: 20, style: "wood",  ice: false },
        { x: 215, y: 242, w: 238, h: 18, style: "wood",  ice: false },
        { x: 827, y: 242, w: 238, h: 18, style: "wood",  ice: false },
        { x: 540, y: 158, w: 200, h: 16, style: "gold",  ice: false }
      ]),
      bouncePads: Object.freeze([]),
      spawns: Object.freeze([
        { x: 350, y: 470 }, { x: 900, y: 470 },
        { x: 626, y: 280 }, { x: 185, y: 350 },
        { x: 1045, y: 350 }, { x: 315, y: 160 },
        { x: 935, y: 160 }, { x: 626, y: 78 }
      ]),
      crateAnchors: Object.freeze([
        { x: 440, y: 550 }, { x: 840, y: 550 }, { x: 640, y: 550 },
        { x: 225, y: 432 }, { x: 1055, y: 432 },
        { x: 640, y: 358 }, { x: 335, y: 242 }, { x: 945, y: 242 },
        { x: 640, y: 158 }
      ])
    }),
    frost_peak: Object.freeze({
      id: "frost_peak",
      name: "极地冰台",
      badge: "❄️ 极地冰台",
      desc: "极光夜空冰面打滑 · 击退滑行翻倍",
      theme: "frost",
      platforms: Object.freeze([
        { x: 145, y: 565, w: 365, h: 22, style: "ice", ice: true },
        { x: 770, y: 565, w: 365, h: 22, style: "ice", ice: true },
        { x: 365, y: 442, w: 550, h: 22, style: "ice", ice: true },
        { x: 108, y: 318, w: 254, h: 20, style: "ice", ice: true },
        { x: 918, y: 318, w: 254, h: 20, style: "ice", ice: true },
        { x: 455, y: 205, w: 370, h: 20, style: "ice", ice: true }
      ]),
      bouncePads: Object.freeze([]),
      spawns: Object.freeze([
        { x: 260, y: 485 }, { x: 980, y: 485 },
        { x: 520, y: 360 }, { x: 740, y: 360 },
        { x: 215, y: 235 }, { x: 1030, y: 235 },
        { x: 555, y: 120 }, { x: 710, y: 120 }
      ]),
      crateAnchors: Object.freeze([
        { x: 325, y: 565 }, { x: 955, y: 565 },
        { x: 510, y: 442 }, { x: 770, y: 442 },
        { x: 235, y: 318 }, { x: 1045, y: 318 },
        { x: 640, y: 205 }
      ])
    }),
    mech_factory: Object.freeze({
      id: "mech_factory",
      name: "机械跳台",
      badge: "⚙️ 机械跳台",
      desc: "蒸汽空岛双弹跳板 · 空中绝杀反打",
      theme: "mech",
      platforms: Object.freeze([
        { x: 320, y: 566, w: 640, h: 24, style: "steel",  ice: false },
        { x: 90,  y: 496, w: 175, h: 20, style: "hazard", ice: false },
        { x: 1015, y: 496, w: 175, h: 20, style: "hazard", ice: false },
        { x: 235, y: 376, w: 265, h: 20, style: "steel",  ice: false },
        { x: 780, y: 376, w: 265, h: 20, style: "steel",  ice: false },
        { x: 425, y: 248, w: 430, h: 20, style: "hazard", ice: false }
      ]),
      bouncePads: Object.freeze([
        { id: "pad_l", x: 144, y: 484, w: 68, h: 12, boostVy: -875 },
        { id: "pad_r", x: 1068, y: 484, w: 68, h: 12, boostVy: -875 }
      ]),
      spawns: Object.freeze([
        { x: 435, y: 485 }, { x: 815, y: 485 },
        { x: 335, y: 295 }, { x: 915, y: 295 },
        { x: 550, y: 165 }, { x: 715, y: 165 },
        { x: 165, y: 405 }, { x: 1085, y: 405 }
      ]),
      crateAnchors: Object.freeze([
        { x: 470, y: 566 }, { x: 810, y: 566 }, { x: 640, y: 566 },
        { x: 365, y: 376 }, { x: 915, y: 376 },
        { x: 530, y: 248 }, { x: 750, y: 248 }
      ])
    })
  });

  const MAP_ORDER = Object.freeze(["sky_island", "frost_peak", "mech_factory"]);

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
   * 返回事件标记对象：{ jumped, doubleJumped, landed, bounced, droppedThrough }
   */
  function stepFighterPhysics(p, input, map, dt) {
    const events = {
      jumped: false,
      doubleJumped: false,
      landed: false,
      bounced: false,
      droppedThrough: false,
      landImpactVy: 0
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
      p.vy = Math.max(p.vy || 0, 110);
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
        // 二段跳时略微衰减致命水平击飞并允许瞬间反拉回场！
        if (move !== 0 && Math.sign(p.kvx || 0) === -move) {
          p.kvx *= 0.65;
          p.vx = move * PHYSICS.moveSpeed * 0.85;
        }
        events.doubleJumped = true;
      }
    }

    // 3. 松开跳跃键实现可变跳高（轻点小跳 / 长按大跳）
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

    // 5. 位置积分 + 单向平台落地检测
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
        if (footRight <= plat.x || footLeft >= plat.x + plat.w) continue;
        if (oldBottom <= plat.y + 4 && nextY + PHYSICS.playerH >= plat.y) {
          if (!landedPlatform || plat.y < landedPlatform.y) {
            landedPlatform = plat;
          }
        }
      }
    }

    if (landedPlatform) {
      const impactVy = p.vy;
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
    } else {
      p.y = nextY;
      if (prevGrounded) {
        p.grounded = false;
        p.onIce = false;
        p.coyoteMs = PHYSICS.coyoteMs;
      }
    }

    // 6. 弹跳板检测（机械跳台地图）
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
          bottom <= pad.y + pad.h + 14
        ) {
          p.y = pad.y - PHYSICS.playerH;
          p.vy = pad.boostVy || -860;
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
    if (cy > WORLD.blastBottom) return { edge: "bottom", x: clamp(cx, 50, WORLD.width - 50), y: WORLD.height - 6 };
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
