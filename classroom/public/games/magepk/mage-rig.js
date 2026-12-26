// 贵族大魔法师即时格斗渲染引擎（浏览器纯 JS / Canvas 2D，支持走跳瞬发1阶、边跳边蓄力2阶 + pixelfx 高张力蓄力星爆）
import { hex, ease, clamp, lerp, TAU, Rng } from "./pixelfx-core/index.js";
import { drawStaffChargeFx, drawStaffReleaseBurst, ELEMENT_PALETTES } from "./staff-charge-fx.js?v=8";

// 两套贵族礼服配色（P1 皇家午夜蓝金袍 / P2 宫廷绯紫金袍，1v1 对战清晰区分）
export const MAGE_COSTUMES = {
  royal: {
    ink: hex("#110d1f"),
    robeD: hex("#181f3d"),
    robeM: hex("#263366"),
    robeL: hex("#3b4f94"),
    robeH: hex("#5e78c7"),
    capeOutD: hex("#141933"),
    capeOutM: hex("#202a54"),
    capeOutL: hex("#32427d"),
    cloakD: hex("#451329"),
    cloakM: hex("#732142"),
    cloakL: hex("#a63760"),
    goldD: hex("#8a5d1c"),
    goldM: hex("#c9942e"),
    goldL: hex("#f2cb61"),
    goldH: hex("#fff4b8"),
    skinD: hex("#c49378"),
    skinM: hex("#ecc2a6"),
    skinL: hex("#ffe0c8"),
    hairD: hex("#7c87a6"),
    hairM: hex("#bac5de"),
    hairL: hex("#eef3ff"),
    gloveD: hex("#9ca5bd"),
    gloveM: hex("#dde3f2"),
    gloveL: hex("#ffffff"),
    staffD: hex("#3b211a"),
    staffM: hex("#663b2a"),
    staffL: hex("#945a40"),
    eye: hex("#1a152e"),
  },
  crimson: {
    ink: hex("#140b18"),
    robeD: hex("#361327"),
    robeM: hex("#591f40"),
    robeL: hex("#80305d"),
    robeH: hex("#b04a82"),
    capeOutD: hex("#240d1d"),
    capeOutM: hex("#3d1631"),
    capeOutL: hex("#5c244a"),
    cloakD: hex("#181e3b"),
    cloakM: hex("#273566"),
    cloakL: hex("#42589c"),
    goldD: hex("#8a5d1c"),
    goldM: hex("#c9942e"),
    goldL: hex("#f2cb61"),
    goldH: hex("#fff4b8"),
    skinD: hex("#c49378"),
    skinM: hex("#ecc2a6"),
    skinL: hex("#ffe0c8"),
    hairD: hex("#947c5e"),
    hairM: hex("#d9be8c"),
    hairL: hex("#fff0c4"),
    gloveD: hex("#9ca5bd"),
    gloveM: hex("#dde3f2"),
    gloveL: hex("#ffffff"),
    staffD: hex("#2d1f36"),
    staffM: hex("#523a63"),
    staffL: hex("#7f5e96"),
    eye: hex("#1a152e"),
  },
  emerald: {
    ink: hex("#0c1412"),
    robeD: hex("#102e25"),
    robeM: hex("#1b4d3e"),
    robeL: hex("#2c735c"),
    robeH: hex("#4ba384"),
    capeOutD: hex("#0d211b"),
    capeOutM: hex("#15362c"),
    capeOutL: hex("#225445"),
    cloakD: hex("#2b1c47"),
    cloakM: hex("#452d70"),
    cloakL: hex("#6644a3"),
    goldD: hex("#8a5d1c"),
    goldM: hex("#c9942e"),
    goldL: hex("#f2cb61"),
    goldH: hex("#fff4b8"),
    skinD: hex("#c49378"),
    skinM: hex("#ecc2a6"),
    skinL: hex("#ffe0c8"),
    hairD: hex("#3b2824"),
    hairM: hex("#66433b"),
    hairL: hex("#99695c"),
    gloveD: hex("#9ca5bd"),
    gloveM: hex("#dde3f2"),
    gloveL: hex("#ffffff"),
    staffD: hex("#332215"),
    staffM: hex("#5e3e24"),
    staffL: hex("#8c603a"),
    eye: hex("#1a152e"),
  },
  ivory: {
    ink: hex("#141224"),
    robeD: hex("#6d7591"),
    robeM: hex("#a8b2cc"),
    robeL: hex("#d4dcf0"),
    robeH: hex("#f5f8ff"),
    capeOutD: hex("#1a244a"),
    capeOutM: hex("#283973"),
    capeOutL: hex("#3d57a8"),
    cloakD: hex("#54182e"),
    cloakM: hex("#85284a"),
    cloakL: hex("#b83e69"),
    goldD: hex("#8a5d1c"),
    goldM: hex("#c9942e"),
    goldL: hex("#f2cb61"),
    goldH: hex("#fff4b8"),
    skinD: hex("#c49378"),
    skinM: hex("#ecc2a6"),
    skinL: hex("#ffe0c8"),
    hairD: hex("#8c733d"),
    hairM: hex("#d4b461"),
    hairL: hex("#fff0a8"),
    gloveD: hex("#9ca5bd"),
    gloveM: hex("#dde3f2"),
    gloveL: hex("#ffffff"),
    staffD: hex("#473b24"),
    staffM: hex("#876e3b"),
    staffL: hex("#c7a65a"),
    eye: hex("#1a152e"),
  },
};

export const ELEMENT_THEMES = {
  cosmic: {
    c: ["#1f1148", "#4d28a6", "#8c52ff", "#6ae2ff", "#ffe596", "#ffffff"].map(hex),
    rune: hex("#ffd76e"),
    ring: hex("#70d8ff"),
  },
  fire: {
    c: ["#59120c", "#b82d14", "#f0681f", "#ffb738", "#fff09c", "#ffffff"].map(hex),
    rune: hex("#ffae33"),
    ring: hex("#ff6224"),
  },
  ice: {
    c: ["#123059", "#2466a8", "#4cb5eb", "#99e4ff", "#dbf7ff", "#ffffff"].map(hex),
    rune: hex("#a6ebff"),
    ring: hex("#57c4f7"),
  },
  lightning: {
    c: ["#221859", "#4a38b8", "#7582ff", "#9ce0ff", "#e8fbff", "#ffffff"].map(hex),
    rune: hex("#a8e6ff"),
    ring: hex("#7a8cff"),
  },
  earth: {
    c: ["#3b2412", "#754b22", "#b87e35", "#e8b954", "#ffe49e", "#ffffff"].map(hex),
    rune: hex("#ebb84b"),
    ring: hex("#c78a32"),
  },
  wind: {
    c: ["#103d2e", "#207858", "#46ba88", "#8ef0be", "#d6ffea", "#ffffff"].map(hex),
    rune: hex("#8cf5c2"),
    ring: hex("#49c48d"),
  },
  water: {
    c: ["#0d2b57", "#1a5ba3", "#329be0", "#7ad7ff", "#cff4ff", "#ffffff"].map(hex),
    rune: hex("#85dcff"),
    ring: hex("#38a8eb"),
  },
  holy: {
    c: ["#664212", "#b88224", "#edc14c", "#ffe68a", "#fff9d6", "#ffffff"].map(hex),
    rune: hex("#ffe680"),
    ring: hex("#f7ca4f"),
  },
  shadow: {
    c: ["#170b2b", "#3d186e", "#7634bd", "#b86eff", "#e6c4ff", "#ffffff"].map(hex),
    rune: hex("#c27dff"),
    ring: hex("#7e38cc"),
  },
};

function solveArm2D(sx, sy, tx, ty, l1, l2, bendSign = 1) {
  let dx = tx - sx, dy = ty - sy;
  let d = Math.hypot(dx, dy) || 1e-4;
  const maxD = l1 + l2 - 0.1;
  if (d > maxD) {
    dx = (dx / d) * maxD;
    dy = (dy / d) * maxD;
    d = maxD;
  }
  const minD = Math.abs(l1 - l2) + 0.2;
  if (d < minD) d = minD;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / d, uy = dy / d;
  const px = -uy * bendSign, py = ux * bendSign;
  return { ex: sx + ux * a + px * h, ey: sy + uy * a + py * h, hx: sx + dx, hy: sy + dy };
}

function drawSeg(px, x0, y0, x1, y1, r, col) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist * 0.95));
  const r2 = r * r;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const cx = x0 + (x1 - x0) * u;
    const cy = y0 + (y1 - y0) * u;
    const ix0 = Math.floor(cx - r), ix1 = Math.ceil(cx + r);
    const iy0 = Math.floor(cy - r), iy1 = Math.ceil(cy + r);
    for (let y = iy0; y <= iy1; y++) {
      for (let x = ix0; x <= ix1; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= r2) px(x, y, col);
      }
    }
  }
}

function drawOval(px, cx, cy, rx, ry, col) {
  const ix0 = Math.floor(cx - rx), ix1 = Math.ceil(cx + rx);
  const iy0 = Math.floor(cy - ry), iy1 = Math.ceil(cy + ry);
  for (let y = iy0; y <= iy1; y++) {
    const ny = (y - cy) / ry;
    const ny2 = ny * ny;
    if (ny2 > 1) continue;
    for (let x = ix0; x <= ix1; x++) {
      const nx = (x - cx) / rx;
      if (nx * nx + ny2 <= 1) px(x, y, col);
    }
  }
}

function fillScan(px, yTop, yBot, boundsFn, colorFn) {
  const y0 = Math.round(yTop), y1 = Math.round(yBot);
  const span = Math.max(1, y1 - y0);
  for (let y = y0; y <= y1; y++) {
    const v = (y - y0) / span;
    const [lx, rx] = boundsFn(v, y);
    const ix0 = Math.round(lx), ix1 = Math.round(rx);
    if (ix1 < ix0) continue;
    const w = Math.max(1, ix1 - ix0);
    for (let x = ix0; x <= ix1; x++) {
      const u = (x - ix0) / w;
      const col = colorFn(u, v, x, y);
      if (col) px(x, y, col);
    }
  }
}

const BUF_W = 140, BUF_H = 128, OX = 56, OY = 104;
const bufCol = new Uint32Array(BUF_W * BUF_H);
const touchedIdx = [];

function clearBuf() {
  for (let i = 0; i < touchedIdx.length; i++) bufCol[touchedIdx[i]] = 0;
  touchedIdx.length = 0;
}

function setBufPx(lx, ly, col) {
  const x = Math.round(lx) + OX;
  const y = Math.round(ly) + OY;
  if (x < 1 || y < 1 || x >= BUF_W - 1 || y >= BUF_H - 1) return;
  const idx = y * BUF_W + x;
  if (bufCol[idx] === 0) touchedIdx.push(idx);
  bufCol[idx] = col;
}

/**
 * 根据即时格斗角色状态计算端庄贵族法师姿态
 * fighter: { state, vx, vy, onGround, animTime, castTier, castProgress, castReleased, hitFlash, ko }
 */
export function computeFighterPose(fighter, clock) {
  const {
    state = "idle",
    vx = 0,
    vy = 0,
    onGround = true,
    castTier = 1,
    castProgress = 0,
    castCharging = false,
    chargeRatio = 0,
    castReleased = false,
    releasePulse = 0,
    quickCastTimer = 0,
    quickCastTier = 0,
    hitTimer = 0,
    dashTimer = 0,
  } = fighter;

  const speedAbs = Math.abs(vx);
  const moving = onGround && speedAbs > 8 && (state === "move" || (state === "cast" && castCharging));
  const breath = Math.sin(clock * 3.1) * 0.45;
  const stride = moving ? Math.sin(clock * 12.2) : 0;
  const strideBob = moving ? Math.abs(Math.sin(clock * 12.2)) * -1.4 : 0;

  let handX = 8.5, handY = -22.5;
  let staffAng = -1.36;
  let offHandX = -3.5, offHandY = -22.5;
  let lean = 0;
  let liftY = strideBob;
  let capeFlutter = moving ? 0.85 : 0.12;
  let headTilt = 0;
  let charge = 0;
  let aura = 0;
  let crouch = 0;

  if (state === "ko") {
    // 端庄单膝跪地战败（不狼狈躺平）
    crouch = 9.5;
    lean = 2.6;
    headTilt = 2.2;
    handX = 7.5;
    handY = -14.5;
    staffAng = -1.48;
    offHandX = -1.5;
    offHandY = -14.0;
    capeFlutter = 0.05;
  } else if (hitTimer > 0) {
    // 受击微退护身
    const k = clamp(hitTimer / 0.25, 0, 1);
    lean = -2.4 * k;
    headTilt = -1.4 * k;
    handX = 5.5 - 2.0 * k;
    handY = -23.5;
    staffAng = -1.68;
    offHandX = -6.0;
    offHandY = -25.0;
    capeFlutter = 0.9 * k;
  } else if (dashTimer > 0) {
    // 魔导瞬步优雅前掠
    lean = 3.2;
    liftY = -2.2;
    handX = 11.5;
    handY = -24.0;
    staffAng = -0.78;
    offHandX = -6.5;
    offHandY = -22.0;
    capeFlutter = 1.65;
  } else if (state === "cast") {
    const u = clamp(castProgress, 0, 1);
    const rp = clamp(releasePulse, 0, 1);
    if (castTier === 1) {
      // 1阶：端庄平举前指，仅法杖前端小蓄力
      const act = castReleased ? 1 : ease.outQuad(Math.min(1, u * 1.4));
      handX = lerp(8.5, 11.5, act) + rp * 2.4;
      handY = lerp(-22.5, -24.0, act) + rp * 0.5;
      staffAng = lerp(-1.36, -0.32 + rp * 0.14, act);
      offHandX = lerp(-3.5, -5.2, act);
      offHandY = lerp(-22.5, -24.5, act);
      lean = lerp(0, 1.1, act) + rp * 0.6;
      capeFlutter = 0.5 + rp * 0.7;
      charge = castReleased ? rp * 0.6 : clamp(u * 1.25, 0.15, 1);
    } else if (castTier === 2) {
      // 2阶：优雅斜举法杖，仅法杖前端小蓄力（支持长按蓄力，蓄力越久杖尖越亮且可微步走位）
      const act = castReleased ? 1 : ease.outQuad(Math.min(1, Math.max(u * 1.4, chargeRatio + 0.35)));
      const ch = clamp(chargeRatio, 0, 1);
      if (!castReleased) {
        handX = lerp(8.5, 11.8 + ch * 1.6, act);
        handY = lerp(-22.5, -30.5 - ch * 2.5, act);
        staffAng = lerp(-1.36, -0.82 - ch * 0.16, act);
        offHandX = lerp(-3.5, -1.2, act);
        offHandY = lerp(-22.5, -26.2, act);
        lean = lerp(0, 0.5 + ch * 0.6, act);
        headTilt = -0.5 * act;
        charge = castCharging ? clamp(0.38 + ch * 0.85, 0.38, 1.25) : clamp(u * 1.2, 0.2, 1);
      } else {
        handX = 13.4 + rp * 2.4;
        handY = -27.5 + rp * 0.8;
        staffAng = -0.42 + rp * 0.18;
        offHandX = -4.5;
        offHandY = -24.2;
        lean = 1.6 + rp * 0.5;
        charge = rp * 0.5;
      }
      capeFlutter = 0.75 + ch * 0.65 + rp * 0.9;
    } else {
      // 3阶 & 超位：高举法杖吟唱 + 脚下贵族魔法阵 + 绕身元素星辉
      const isCosmic = castTier >= 4;
      const act = ease.outQuad(Math.min(1, u * 1.5));
      if (!castReleased) {
        handX = lerp(8.5, 10.2, act);
        handY = lerp(-22.5, -34.2, act);
        staffAng = lerp(-1.36, -1.48, act);
        offHandX = lerp(-3.5, -7.4, act);
        offHandY = lerp(-22.5, -28.8, act);
        lean = -0.5 * act;
        headTilt = -0.9 * act;
        if (isCosmic) liftY = -2.8 * act - Math.sin(clock * 5) * 0.6 * act;
        charge = clamp(u * 1.25, 0.2, 1);
        aura = clamp(u * 1.5, 0.2, 1);
      } else {
        handX = 14.2 + rp * 2.0;
        handY = -28.5 + rp * 0.5;
        staffAng = -0.42 + rp * 0.14;
        offHandX = -5.5;
        offHandY = -24.6;
        lean = 1.6 + rp * 0.5;
        charge = rp * 0.55;
        aura = clamp(rp * 1.15, 0, 1);
      }
      capeFlutter = 1.15 + rp * 0.8;
    }
  } else if (!onGround) {
    // 空中优雅凌空姿
    lean = clamp(vx / 180, -1, 1) * 1.6;
    handX = 9.5;
    handY = -24.5 + clamp(vy / 240, -1, 1) * 2.0;
    staffAng = -1.18 + clamp(vy / 300, -0.3, 0.3);
    offHandX = -5.5;
    offHandY = -25.5;
    capeFlutter = 1.25;
  } else if (moving) {
    // 端庄优雅移动（绝不驼背摇晃）
    lean = 1.6;
    handX = 9.8 + stride * 1.2;
    handY = -22.8 + stride * 0.5;
    staffAng = -1.16 + stride * 0.08;
    offHandX = -4.2 - stride * 1.4;
    offHandY = -22.4 - stride * 0.4;
    capeFlutter = 0.95;
  }

  // 1阶轻快瞬发上半身叠加姿态（不打断跑动/跳跃/二段跳动作，挥杖利落弹出！）
  let burstAge = -1;
  let burstScale = 0.72;
  if (quickCastTimer > 0 && state !== "cast" && state !== "ko" && hitTimer <= 0) {
    const qk = clamp(quickCastTimer / 0.22, 0, 1);
    const snap = ease.outCubic(qk);
    handX = lerp(handX, 13.8, snap);
    handY = lerp(handY, -24.8, snap);
    staffAng = lerp(staffAng, -0.22, snap);
    offHandX = lerp(offHandX, -5.8, snap);
    lean += 0.9 * snap;
    capeFlutter = Math.max(capeFlutter, 1.0 * snap);
    burstAge = 0.22 - quickCastTimer;
    burstScale = 0.72;
  } else if (state === "cast" && castReleased && releasePulse > 0.05) {
    burstAge = (1 - releasePulse) * 0.28;
    burstScale = castTier >= 4 ? 1.38 : castTier >= 3 ? 1.18 : 0.95 + chargeRatio * 0.38;
  }

  const STAFF_TOP_LEN = 22.5;
  const STAFF_BOT_LEN = 20.5;
  const gx = handX;
  const gy = handY + liftY + crouch + breath * 0.35;
  const tipX = gx + Math.cos(staffAng) * STAFF_TOP_LEN;
  const tipY = gy + Math.sin(staffAng) * STAFF_TOP_LEN;

  return {
    breath,
    handX: gx,
    handY: gy,
    staffAng,
    staffTopLen: STAFF_TOP_LEN,
    staffBotLen: STAFF_BOT_LEN,
    tipX,
    tipY,
    offHandX,
    offHandY: offHandY + liftY + crouch + breath * 0.35,
    lean,
    liftY: liftY + crouch,
    crouch,
    stride,
    capeFlutter,
    headTilt,
    charge,
    chargeRatio: clamp(chargeRatio, 0, 1),
    castCharging,
    burstAge,
    burstScale,
    aura,
    castTier,
    hitFlash: hitTimer > 0.12,
    t: clock,
  };
}

/**
 * 绘制贵族大魔法师本体与法杖（通过 p.place(x, y, flip) 自动支持左右朝向）
 */
export function drawFighterMage(p, pose, element = "fire", costumeKey = "royal", alpha = 1) {
  const MAGE = MAGE_COSTUMES[costumeKey] || MAGE_COSTUMES.royal;
  const theme = ELEMENT_THEMES[element] || ELEMENT_THEMES.fire;
  const C = theme.c;
  const {
    breath, handX, handY, staffAng, staffTopLen, staffBotLen,
    tipX, tipY, offHandX, offHandY, lean, liftY, crouch, stride,
    capeFlutter, headTilt, charge, aura, hitFlash, t,
  } = pose;

  clearBuf();

  const by = liftY + breath * 0.3;
  const headCx = 0.6 + lean * 1.1;
  const headCy = -37.0 + by + headTilt * 0.7;
  const shBackX = -3.2 + lean * 0.6, shBackY = -30.5 + by;
  const shFrontX = 3.6 + lean * 0.8, shFrontY = -30.2 + by;
  const wavePhase = t * 5.2;

  // 1) 后端长披风
  fillScan(
    (x, y, col) => setBufPx(x, y, col),
    -31 + by,
    Math.min(-1, -2 + by),
    (v) => {
      const flare = Math.pow(v, 1.15) * (5.6 + capeFlutter * 6.0);
      const sway = Math.sin(wavePhase - v * 2.8) * (0.45 + capeFlutter * 1.35) * v;
      return [-5.2 - flare - sway + lean * (1 - v) * 0.5, 1.8 + v * 1.4 + lean * (1 - v) * 0.4];
    },
    (u, v) => {
      if (v > 0.92) return MAGE.goldM;
      if (u > 0.56) return u > 0.84 ? MAGE.cloakL : (v > 0.65 ? MAGE.cloakD : MAGE.cloakM);
      const fold = Math.sin(u * 9 - v * 2.8 + capeFlutter * 1.8);
      return u < 0.22 ? MAGE.capeOutL : (fold > 0.35 ? MAGE.capeOutM : MAGE.capeOutD);
    }
  );

  // 2) 副手
  const offArm = solveArm2D(shBackX, shBackY, offHandX, offHandY, 6.8, 6.5, 1);
  drawSeg(setBufPx, shBackX, shBackY, offArm.ex, offArm.ey, 2.3, MAGE.robeD);
  drawSeg(setBufPx, offArm.ex, offArm.ey, offArm.hx, offArm.hy, 2.5, MAGE.robeM);
  drawSeg(setBufPx, offArm.ex - 0.5, offArm.ey + 1.8, offArm.hx - 0.5, offArm.hy + 1.6, 1.1, MAGE.robeD);
  setBufPx(offArm.hx - 1, offArm.hy + 1, MAGE.goldM);
  setBufPx(offArm.hx, offArm.hy + 1, MAGE.goldL);
  drawOval(setBufPx, offArm.hx, offArm.hy, 1.5, 1.4, MAGE.gloveM);
  setBufPx(offArm.hx - 0.5, offArm.hy - 0.5, MAGE.gloveL);

  // 3) 曳地皇家法袍（移动时下摆有优雅步幅微荡）
  fillScan(
    (x, y, col) => setBufPx(x, y, col),
    -32 + by,
    Math.min(-1, -1 + by - crouch * 0.15),
    (v) => {
      const halfW = v < 0.36
        ? lerp(5.4, 4.1, v / 0.36)
        : lerp(4.1, 8.2 + Math.abs(stride) * 1.1, Math.pow((v - 0.36) / 0.64, 1.15));
      const cx = lerp(lean * 0.9, 0.3 + stride * 1.4, v);
      const sway = v > 0.45 ? Math.sin(wavePhase - v * 2.5) * (0.25 + capeFlutter * 0.5) * (v - 0.45) : 0;
      return [cx - halfW - sway * 0.7, cx + halfW - sway * 0.2];
    },
    (u, v) => {
      if (v > 0.94) return MAGE.robeD;
      if (v > 0.87) return u < 0.35 ? MAGE.goldL : u > 0.75 ? MAGE.goldD : MAGE.goldM;
      if (v > 0.33 && v < 0.41) {
        if (Math.abs(u - 0.62) < 0.14) return C[3];
        return u < 0.4 ? MAGE.goldL : u > 0.75 ? MAGE.goldD : MAGE.goldM;
      }
      if (Math.abs(u - 0.62) < 0.095) return u < 0.60 ? MAGE.goldL : MAGE.goldM;
      if (Math.abs(u - 0.62) < 0.155 && v > 0.41) return MAGE.cloakM;
      if (u < 0.24) return v < 0.5 ? MAGE.robeH : MAGE.robeL;
      if (u < 0.52) return MAGE.robeM;
      if (u > 0.82) return MAGE.robeD;
      return (v > 0.52 && Math.abs(u - 0.35) < 0.08) ? MAGE.robeL : MAGE.robeM;
    }
  );

  // 4) 贵族短披肩 + 宫廷白领巾 + 宝石胸针
  fillScan(
    (x, y, col) => setBufPx(x, y, col),
    -33 + by,
    -24.5 + by,
    (v) => {
      const cx = lean * 0.9;
      const hw = lerp(4.2, 6.8, ease.outQuad(v));
      return [cx - hw, cx + hw * 0.95];
    },
    (u, v) => {
      if (v > 0.84) return u < 0.45 ? MAGE.goldL : MAGE.goldM;
      if (v < 0.22 && u > 0.15 && u < 0.85) return MAGE.cloakL;
      if (u < 0.30) return MAGE.robeH;
      if (u < 0.68) return MAGE.robeL;
      return MAGE.robeD;
    }
  );
  const bx = Math.round(1.6 + lean * 0.9), byp = Math.round(-29.8 + by);
  setBufPx(bx, byp + 1, MAGE.gloveL); setBufPx(bx + 1, byp + 1, MAGE.gloveM);
  setBufPx(bx, byp + 2, MAGE.gloveL); setBufPx(bx + 1, byp + 2, MAGE.gloveM);
  setBufPx(bx, byp + 3, MAGE.gloveM);
  setBufPx(bx, byp, C[4]); setBufPx(bx - 1, byp, MAGE.goldL); setBufPx(bx + 1, byp, MAGE.goldM);

  // 5) 头部 + 银白贵族长发 + 宽檐金带尖顶法师帽
  fillScan(
    (x, y, col) => setBufPx(x, y, col),
    headCy - 2.5,
    headCy + 8.5,
    (v) => {
      const sway = Math.sin(wavePhase - v * 2.5) * (0.35 + capeFlutter * 1.1) * v;
      return [headCx - 5.2 - v * 1.3 - sway, headCx - 1.2 - sway * 0.4];
    },
    (u, v) => (u < 0.35 ? MAGE.hairL : v > 0.65 ? MAGE.hairD : MAGE.hairM)
  );
  drawOval(setBufPx, headCx + 0.5, headCy + 0.2, 3.5, 3.7, MAGE.skinM);
  drawOval(setBufPx, headCx + 1.3, headCy - 0.1, 2.1, 2.5, MAGE.skinL);
  setBufPx(headCx + 0.6, headCy + 3.2, MAGE.skinD);
  setBufPx(headCx + 1.6, headCy + 2.8, MAGE.skinD);
  for (let dy = -2; dy <= 5; dy++) {
    setBufPx(headCx - 2.4, headCy + dy, dy < 1 ? MAGE.hairL : MAGE.hairM);
    setBufPx(headCx - 1.4, headCy + dy - 0.5, dy < 2 ? MAGE.hairM : MAGE.hairD);
  }
  const eyeCol = (aura > 0.35 || charge > 0.65) ? C[3] : MAGE.eye;
  setBufPx(headCx + 1.1, headCy + 0.1, eyeCol); setBufPx(headCx + 1.1, headCy + 0.9, MAGE.eye);
  setBufPx(headCx + 3.0, headCy + 0.1, eyeCol); setBufPx(headCx + 3.0, headCy + 0.9, MAGE.eye);

  fillScan(
    (x, y, col) => setBufPx(x, y, col),
    headCy - 5.2,
    headCy - 2.0,
    (v) => {
      const arch = Math.sin(v * Math.PI);
      return [headCx - 8.8 - arch * 1.4, headCx + 8.6 + arch * 1.2];
    },
    (u, v) => {
      if (v > 0.72) return MAGE.robeD;
      if (v > 0.45 && (u < 0.08 || u > 0.92)) return MAGE.goldM;
      return u < 0.36 ? MAGE.robeH : u < 0.72 ? MAGE.robeM : MAGE.robeD;
    }
  );
  fillScan(
    (x, y, col) => setBufPx(x, y, col),
    headCy - 14.5,
    headCy - 4.4,
    (v) => {
      const bend = Math.pow(1 - v, 1.8) * -5.2;
      const hw = lerp(0.8, 5.1, Math.pow(v, 0.82));
      return [headCx + bend - hw, headCx + bend + hw];
    },
    (u, v) => {
      if (v > 0.80) {
        if (Math.abs(u - 0.62) < 0.16) return C[4];
        return u < 0.35 ? MAGE.goldL : u > 0.78 ? MAGE.goldD : MAGE.goldM;
      }
      return u < 0.32 ? MAGE.robeH : u < 0.68 ? MAGE.robeL : MAGE.robeD;
    }
  );

  // 6) 皇家魔导法杖
  const ux = Math.cos(staffAng), uy = Math.sin(staffAng);
  const nx = -uy, ny = ux;
  const buttX = handX - ux * staffBotLen, buttY = handY - uy * staffBotLen;
  const headBaseX = handX + ux * (staffTopLen - 4.8), headBaseY = handY + uy * (staffTopLen - 4.8);
  drawSeg(setBufPx, buttX, buttY, headBaseX, headBaseY, 1.15, MAGE.staffD);
  drawSeg(setBufPx, buttX + nx * 0.4, buttY + ny * 0.4, headBaseX + nx * 0.4, headBaseY + ny * 0.4, 0.65, MAGE.staffL);
  drawOval(setBufPx, buttX, buttY, 1.5, 1.5, MAGE.goldM);
  const ring1X = handX + ux * 7.5, ring1Y = handY + uy * 7.5;
  drawSeg(setBufPx, ring1X - nx * 1.6, ring1Y - ny * 1.6, ring1X + nx * 1.6, ring1Y + ny * 1.6, 0.9, MAGE.goldL);
  drawSeg(setBufPx, headBaseX - nx * 2.4, headBaseY - ny * 2.4, headBaseX + nx * 2.4, headBaseY + ny * 2.4, 1.0, MAGE.goldM);
  drawSeg(setBufPx, headBaseX - nx * 1.8, headBaseY - ny * 1.8, headBaseX + nx * 1.8, headBaseY + ny * 1.8, 0.7, MAGE.goldH);

  for (const side of [-1, 1]) {
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      const fwd = -3.8 + u * 8.2;
      const lat = side * (1.8 + Math.sin(u * Math.PI * 0.85) * 3.1);
      const px = tipX + ux * fwd + nx * lat;
      const py = tipY + uy * fwd + ny * lat;
      setBufPx(px, py, u > 0.6 ? MAGE.goldH : side < 0 ? MAGE.goldL : MAGE.goldM);
      setBufPx(px - ux * 0.7, py - uy * 0.7, MAGE.goldD);
    }
  }

  const gemHot = clamp(charge * 0.9 + aura * 0.5, 0, 1);
  drawOval(setBufPx, tipX, tipY, 2.3, 2.3, C[2]);
  drawOval(setBufPx, tipX - 0.3, tipY - 0.4, 1.5, 1.5, gemHot > 0.45 ? C[4] : C[3]);
  setBufPx(tipX - 0.5, tipY - 0.6, gemHot > 0.25 ? C[5] : C[4]);

  // 7) 前景主手
  const mainArm = solveArm2D(shFrontX, shFrontY, handX, handY, 7.2, 7.0, 1);
  drawSeg(setBufPx, shFrontX, shFrontY, mainArm.ex, mainArm.ey, 2.4, MAGE.robeL);
  drawSeg(setBufPx, mainArm.ex, mainArm.ey, mainArm.hx, mainArm.hy, 2.6, MAGE.robeL);
  drawSeg(setBufPx, mainArm.ex, mainArm.ey + 1.6, mainArm.hx - 0.5, mainArm.hy + 1.8, 1.3, MAGE.robeM);
  const cuffX = lerp(mainArm.ex, mainArm.hx, 0.78), cuffY = lerp(mainArm.ey, mainArm.hy, 0.78);
  drawOval(setBufPx, cuffX, cuffY + 0.5, 1.9, 1.9, MAGE.goldL);
  drawOval(setBufPx, mainArm.hx, mainArm.hy, 1.65, 1.65, MAGE.gloveM);
  setBufPx(mainArm.hx - 0.5, mainArm.hy - 0.6, MAGE.gloveL);

  // 8) 单轮 1px 深墨描边 + 输出（受击瞬间闪白）
  const baseLen = touchedIdx.length;
  for (let i = 0; i < baseLen; i++) {
    const idx = touchedIdx[i];
    if (bufCol[idx - 1] === 0) { bufCol[idx - 1] = MAGE.ink; touchedIdx.push(idx - 1); }
    if (bufCol[idx + 1] === 0) { bufCol[idx + 1] = MAGE.ink; touchedIdx.push(idx + 1); }
    if (bufCol[idx - BUF_W] === 0) { bufCol[idx - BUF_W] = MAGE.ink; touchedIdx.push(idx - BUF_W); }
    if (bufCol[idx + BUF_W] === 0) { bufCol[idx + BUF_W] = MAGE.ink; touchedIdx.push(idx + BUF_W); }
  }
  const flashCol = hex("#ffffff");
  for (let i = 0; i < touchedIdx.length; i++) {
    const idx = touchedIdx[i];
    const col = (hitFlash && bufCol[idx] !== MAGE.ink) ? flashCol : bufCol[idx];
    if (alpha >= 0.99) p.px((idx % BUF_W) - OX, ((idx / BUF_W) | 0) - OY, col);
    else p.dot((idx % BUF_W) - OX, ((idx / BUF_W) | 0) - OY, col, alpha);
  }

  if (alpha >= 0.99) {
    p.glow(tipX, tipY, 8 + gemHot * 8, C[3], 0.22 + gemHot * 0.35);
  }
}

export function drawFighterStaffCharge(p, pose, element = "fire", seed = 1) {
  const tier = pose.castTier || 1;
  const elKey = tier >= 4 ? "cosmic" : element;
  const pal = ELEMENT_PALETTES[elKey] || ELEMENT_PALETTES.fire;
  const { tipX, tipY, t, charge, castCharging, chargeRatio, burstAge, burstScale } = pose;

  const prevTx = p.tx, prevTy = p.ty, prevFx = p.fx;
  const tipWorldX = prevTx + tipX * prevFx;
  const tipWorldY = prevTy + tipY;
  const flip = prevFx < 0;

  // 1) 蓄力聚能：调用由 pixelfx 精修过检的螺旋能量丝 + 倾斜坍缩法环 + 满蓄力过载电弧！
  if (charge > 0.03) {
    const level = castCharging ? clamp(0.18 + chargeRatio * 0.82, 0.18, 1.0) : clamp(charge, 0.22, 1.0);
    p.place(tipWorldX, tipWorldY, flip);
    drawStaffChargeFx(p, t, { palette: pal, charge: level, tier: Math.max(2, tier), seed });
  }

  // 2) 瞬发/释放瞬间杖尖星爆与向前推进气浪！
  if (burstAge >= 0 && burstAge < 0.26) {
    p.place(tipWorldX, tipWorldY, flip);
    drawStaffReleaseBurst(p, burstAge, { palette: pal, scale: burstScale || 0.9, duration: 0.26, seed: seed + 13 });
  }

  // 还原父级角色坐标变换
  p.place(prevTx, prevTy, flip);
}

export function drawFighterNobleAuraBack(p, pose, element = "fire", seed = 1) {
  const a = pose.aura;
  const tier = pose.castTier || 1;
  if (a <= 0.02 || tier < 3) return;
  const isCosmic = tier >= 4;
  const theme = ELEMENT_THEMES[isCosmic ? "cosmic" : element] || ELEMENT_THEMES.fire;
  const C = theme.c;
  const { t } = pose;
  const scale = ease.outCubic(a);
  const rx = (isCosmic ? 31 : 25) * scale;
  const ry = rx * 0.27;
  const spin = t * 1.45;
  const goldL = hex("#f2cb61");

  p.glow(0, -1, rx * 1.25, theme.ring, (isCosmic ? 0.30 : 0.24) * a);

  const segs = 26;
  const drawEllipseRing = (erx, ery, col) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
      p.line(Math.cos(a0) * erx, Math.sin(a0) * ery, Math.cos(a1) * erx, Math.sin(a1) * ery, col, 0.9 * a);
    }
  };
  drawEllipseRing(rx, ry, C[2]);
  drawEllipseRing(rx * 0.78, ry * 0.78, theme.rune);
  if (isCosmic) drawEllipseRing(rx * 1.14, ry * 1.14, goldL);

  const pts = isCosmic ? 6 : 4;
  for (let i = 0; i < pts; i++) {
    const ang = spin + (i / pts) * TAU;
    const ang2 = spin + ((i + 2) / pts) * TAU;
    p.line(Math.cos(ang) * rx * 0.78, Math.sin(ang) * ry * 0.78, Math.cos(ang2) * rx * 0.78, Math.sin(ang2) * ry * 0.78, C[3], 0.55 * a);
    p.circle(Math.cos(ang) * rx, Math.sin(ang) * ry, 1.1, C[5], 0.9 * a);
  }

  const cy = -28 + pose.liftY;
  if (isCosmic) {
    const hr = 18 * scale;
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * TAU + t * 0.9, a1 = ((i + 1) / 24) * TAU + t * 0.9;
      p.line(Math.cos(a0) * hr, cy + Math.sin(a0) * hr, Math.cos(a1) * hr, cy + Math.sin(a1) * hr, goldL, 0.62 * a);
    }
    for (let i = 0; i < 4; i++) {
      const ang = -t * 1.2 + (i * TAU) / 4;
      p.circle(Math.cos(ang) * hr, cy + Math.sin(ang) * hr, 1.3, C[5], 0.92 * a);
    }
  } else {
    const hr = 15 * scale;
    p.arc(0, cy, hr, 1.0, -t * 1.1, -t * 1.1 + 1.8, C[3], 0.45 * a);
    p.arc(0, cy, hr, 1.0, -t * 1.1 + Math.PI, -t * 1.1 + Math.PI + 1.8, C[2], 0.42 * a);
  }
}

export function drawFighterNobleAuraFront(p, pose, element = "fire", seed = 1) {
  const a = pose.aura;
  const tier = pose.castTier || 1;
  if (a <= 0.02 || tier < 3) return;
  const isCosmic = tier >= 4;
  const theme = ELEMENT_THEMES[isCosmic ? "cosmic" : element] || ELEMENT_THEMES.fire;
  const C = theme.c;
  const { t } = pose;
  const rx = (isCosmic ? 31 : 25) * ease.outCubic(a);
  const R = new Rng(seed * 53 + 19);
  const nFront = isCosmic ? 10 : 8;
  for (let i = 0; i < nFront; i++) {
    const ang = R.range(0, TAU) + t * 1.65;
    if (Math.sin(ang) < 0) continue;
    const life = (t * 0.92 + R.next()) % 1;
    const rad = lerp(rx * 0.86, rx * 0.62, life);
    const px = Math.cos(ang) * rad;
    const py = -life * (isCosmic ? 50 : 42);
    if (Math.abs(px) < 7 && py < -28 && py > -44) continue;
    const al = Math.sin(life * Math.PI) * a;
    if (al > 0.18) {
      if (life > 0.62) p.circle(px, py, 1.05, C[5], al);
      else p.dot(px, py, theme.rune, al);
    }
  }
}
