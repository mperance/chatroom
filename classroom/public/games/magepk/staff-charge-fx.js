// 贵族魔导杖尖蓄力聚能与释放星爆（由 pixelfx 技能迭代审图定稿，1 pass / 0 warn / 0 fail）
// 螺旋向心聚能、倾斜坍缩法环与电弧颤动技法借鉴 Sprite Fusion 开源 pixel-art-vfx (MIT, Hugo Duprez)。
import {
  PAL, fit, cycle, rng, loopNoise, smooth, ease, clamp, lerp,
  sparkle, flare, bolt, WHITE, TAU,
} from "./pixelfx-core/index.js";

const D = 1.6;
const RINGS = 4;
const RING_LIFE = 0.44;

export const ELEMENT_PALETTES = {
  fire: PAL.fire,
  ice: PAL.ice,
  lightning: PAL.electric,
  earth: PAL.gold,
  wind: PAL.heal,
  water: PAL.water,
  holy: PAL.holy,
  shadow: PAL.arcane,
  cosmic: ["#180c3b", "#3a1c80", "#6e38d6", "#9a5cff", "#6be0ff", "#ffe28a", "#fff7d6", "#ffffff"],
};

const LANDINGS = Array.from({ length: RINGS }, (_, k) => (k * D) / RINGS + RING_LIFE);
function sinceLastRing(tW) {
  let best = D;
  for (let i = 0; i < LANDINGS.length; i++) {
    const d = (((tW - LANDINGS[i]) % D) + D) % D;
    if (d < best) best = d;
  }
  return best;
}

function drawCollapsingRing(p, C, cx, cy, rr, sy, rot, q, overcharged) {
  const n = Math.max(16, Math.ceil(rr * TAU * 1.15));
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const col = q > 0.82 ? WHITE : (overcharged && q > 0.45) ? C[7] : q > 0.5 ? C[6] : C[5];
  const a = Math.min(1, q * 3.2) * (1 - smooth(0.92, 1.0, q) * 0.25);
  for (let j = 0; j < n; j++) {
    const g = (j / n) * TAU;
    const lx = Math.cos(g) * rr, ly = Math.sin(g) * rr * sy;
    const px = cx + lx * cs - ly * sn;
    const py = cy + lx * sn + ly * cs;
    p.dot(px, py, col, a);
    if (j % 8 === 0) p.glow(px, py, 5, C[5], 0.14 * a);
  }
}

function drawInwardStreak(p, x, y, vx, vy, col, tailCol, a, maxLen, lightK) {
  const sp = Math.hypot(vx, vy) || 1;
  const len = clamp(sp * 0.085, 3.2, maxLen);
  const tx = x - (vx / sp) * len;
  const ty = y - (vy / sp) * len;
  p.line(tx, ty, x, y, (u) => (u > 0.78 ? WHITE : u > 0.35 ? col : tailCol), (u) => a * (0.2 + 0.8 * u));
  if (lightK > 0.02) p.light(x, y, col, lightK * a);
}

/**
 * 绘制法杖尖高张力 pixelfx 蓄力聚能动画（局部原点 (0, 0) 为法杖水晶中心）
 */
export function drawStaffChargeFx(p, t, o = {}) {
  const pal = o.palette || ELEMENT_PALETTES[o.element] || PAL.fire;
  const C = fit(pal, 8);
  const k = clamp(o.charge !== undefined ? o.charge : 1.0, 0.08, 1.0);
  const tier = o.tier || 2;
  const S = o.seed || 7;
  const overcharged = k >= 0.94;
  const tierScale = tier >= 4 ? 1.28 : tier >= 3 ? 1.12 : 0.96;

  // 蓄力越高动画脉动略微加速，临近满蓄力紧绷感拉满
  const speedMul = lerp(0.85, 1.32, k);
  const tW = ((((t * speedMul) % D) + D) % D);
  const ph = tW / D;
  const f = Math.floor(tW * 30 + 1e-4) % 48;
  const since = sinceLastRing(tW);
  const swell = (Math.exp(-((since / 0.065) ** 2)) + 0.45 * Math.exp(-((since / 0.16) ** 2))) * (0.45 + 0.55 * k);

  // 高蓄力/满蓄力临界态 1px 高频震颤
  const jitMag = overcharged ? 1.15 : (k > 0.65 || swell > 0.45 ? 0.85 : 0);
  const jx = jitMag > 0 ? ((f & 1) ? jitMag : -jitMag) * 0.8 : 0;
  const jy = jitMag > 0 && ((f >> 1) & 1) ? -0.6 : 0;
  const cx = jx, cy = jy;

  const baseR = lerp(2.2, 6.0, ease.outQuad(k)) * tierScale;
  const r = baseR + 0.45 * Math.sin(ph * TAU * 4) + (0.95 + 0.8 * k) * swell;

  // 1) 向心螺旋能量丝（强吸力视觉）
  const streakCount = Math.round(lerp(22, 56, k) * tierScale);
  const reachMax = lerp(20, 40, k) * tierScale;
  cycle(tW, D, streakCount, S * 5 + 1, (g) => g.range(0.22, 0.34), (age, life, R) => {
    const a0 = R.range(0, TAU);
    const d0 = R.range(reachMax * 0.45, reachMax);
    const spin = R.range(0.7, 1.45) * (R.next() < 0.85 ? 1 : -1);
    const pos = (q) => {
      const a = a0 + spin * q * q;
      const d = d0 * (1 - q * q) + r * 0.82;
      return [Math.cos(a) * d, Math.sin(a) * d];
    };
    const q = age / life;
    const [px, py] = pos(q);
    const [qx, qy] = pos(Math.min(1, q + 0.025));
    const fade = Math.min(1, q * 4.2) * (1 - smooth(0.88, 1, q));
    const col = q > 0.65 ? C[6] : R.chance(0.55) ? C[5] : C[4];
    drawInwardStreak(p, px, py, (qx - px) / (0.025 * life), (qy - py) / (0.025 * life), col, C[3], fade, 11 * tierScale, 0.36 * (1 - smooth(0.62, 0.92, q)));
  });

  // 2) 旋入元素星屑
  const moteCount = Math.round(lerp(10, 24, k));
  cycle(tW, D, moteCount, S * 5 + 2, (g) => g.range(0.38, 0.60), (age, life, R) => {
    const a0 = R.range(0, TAU);
    const d0 = R.range(11, reachMax * 0.72);
    const spin = R.range(1.1, 2.2);
    const q = age / life;
    const a = a0 + spin * q;
    const d = d0 * (1 - ease.inQuad(q)) + r * 0.9;
    const px = Math.cos(a) * d, py = Math.sin(a) * d;
    const al = Math.min(1, q * 3) * (1 - smooth(0.86, 1, q));
    const col = q > 0.78 ? WHITE : R.pick([C[5], C[6]]);
    if (al > 0.12) {
      if (q > 0.55) p.circle(px, py, 0.9, col, al);
      else p.dot(px, py, col, al);
    }
  });

  // 3) 倾斜坍缩脉冲法环
  const ringShapes = [[1, 0], [0.42, 0.6], [1, 0], [0.42, -0.65]];
  for (let i = 0; i < RINGS; i++) {
    if (k < 0.35 && (i & 1)) continue;
    for (const off of [-D, 0]) {
      const q = (tW - (i * D) / RINGS - off) / RING_LIFE;
      if (q < 0 || q >= 1) continue;
      const rr = r + 1.2 + lerp(13, 23, k) * tierScale * (1 - ease.inQuad(q));
      drawCollapsingRing(p, C, cx, cy, rr, ringShapes[i][0], ringShapes[i][1], q, overcharged);
    }
  }

  // 4) 旋转外星轨环 + 满蓄力 4 枚高速公转高能菱晶节点
  const outerR = (r + 4.2 + 2.8 * k) * (overcharged ? 1.08 + 0.06 * Math.sin(ph * TAU * 8) : 1);
  const spinA = ph * TAU * (overcharged ? 4 : 2);
  p.arc(cx, cy, outerR, overcharged ? 1.4 : 1.0, spinA, spinA + 1.85, overcharged ? C[7] : C[5], 0.85 * k);
  p.arc(cx, cy, outerR, overcharged ? 1.4 : 1.0, spinA + Math.PI, spinA + Math.PI + 1.85, overcharged ? C[6] : C[4], 0.80 * k);
  if (overcharged) {
    for (let i = 0; i < 4; i++) {
      const ang = -spinA * 1.5 + (i * TAU) / 4;
      const nx = cx + Math.cos(ang) * (outerR + 2.5);
      const ny = cy + Math.sin(ang) * (outerR + 2.5);
      p.circle(nx, ny, 1.35, WHITE, 0.95);
      p.glow(nx, ny, 7, C[6], 0.45);
    }
  }

  // 5) 八向星芒 + 分层晶体核心
  const rayCount = overcharged ? 8 : 6;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * TAU + ph * TAU * 0.5;
    const noiseAmp = Math.abs(loopNoise(ph, 3, i * 11 + S));
    const len = (1.5 + (3.0 + 4.8 * k) * noiseAmp) * (i % 2 ? 0.68 : 1.0) * tierScale;
    const x0 = cx + Math.cos(a) * (r + 0.8);
    const y0 = cy + Math.sin(a) * (r + 0.8);
    p.line(x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, (u) => (u < 0.35 ? WHITE : u < 0.7 ? C[6] : C[4]), (u) => (u < 0.55 ? 0.95 : 1.55 - u));
  }
  p.circle(cx, cy, r + 1.4, C[2], 0.95);
  p.circle(cx, cy, r + 0.3, C[4], 1);
  p.circle(cx - r * 0.14, cy - r * 0.14, r * 0.76, C[6], 1);
  p.circle(cx, cy, r * (overcharged ? 0.58 : 0.46), WHITE, 1);
  p.px(cx - r * 0.48, cy - r * 0.54, WHITE);

  // 6) 锯齿裂弧跳火
  if (k > 0.30) {
    const w = Math.floor(f / 2);
    const Rw = rng(S, w, 9);
    const arcCount = overcharged ? 3 : (k > 0.68 || swell > 0.35 ? 2 : 1);
    const fresh = (f & 1) === 0 ? 0.95 : 0.55;
    for (let i = 0; i < arcCount; i++) {
      const a = Rw.range(0, TAU);
      const len = Rw.range(5, 11) * (0.65 + 0.65 * k) * tierScale;
      const x0 = cx + Math.cos(a) * (r * 0.85);
      const y0 = cy + Math.sin(a) * (r * 0.85);
      const pts = bolt(Rw, x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, { jag: 0.38, depth: 3 });
      p.polyline(pts, (u) => (u < 0.5 ? WHITE : C[6]), fresh);
    }
  }

  // 7) 微星 + 脉冲着陆十字星芒暴闪
  cycle(tW, D, 6, S * 5 + 4, 0.24, (age, life, R) => {
    const a = R.range(0, TAU);
    const d = R.range(r + 5, r + 14) * tierScale;
    const al = Math.sin((age / life) * Math.PI) * k;
    if (al > 0.12) sparkle(p, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.0 + 2.2 * al, C[6], C[4], 0.4 * al);
  });
  if (since < 0.095 && k > 0.25) {
    const pFlash = 1 - since / 0.095;
    const starL = (8 + 13 * pFlash) * tierScale * (overcharged ? 1.2 : 1);
    p.line(cx - starL, cy, cx + starL, cy, (u) => (Math.abs(u - 0.5) < 0.22 ? WHITE : C[6]), pFlash);
    p.line(cx, cy - starL * 0.85, cx, cy + starL * 0.85, (u) => (Math.abs(u - 0.5) < 0.22 ? WHITE : C[6]), pFlash);
    sparkle(p, cx, cy, (5 + 7 * pFlash) * tierScale, WHITE, C[5], 0.65 * pFlash);
  }

  // 8) 分层加性辉光
  const pulse = 0.85 + 0.15 * Math.sin(ph * TAU * 4) + 0.28 * swell;
  p.glow(cx, cy, (20 + 24 * k) * tierScale, C[4], (0.20 + 0.22 * k) * pulse);
  p.glowRing(cx, cy, r + 2.5, 6.5, C[5], (0.22 + 0.20 * k) * pulse);
  p.glow(cx, cy, r * 1.1, overcharged ? WHITE : C[6], overcharged ? 0.34 : 0.16);
}

/**
 * 施法释放瞬间杖尖星爆（1阶轻快瞬发闪爆 / 2阶满蓄力向前推进超燃星爆！）
 * 局部原点 (0, 0) 为杖尖，已由 p.place(..., flip) 自动镜像朝向。
 */
export function drawStaffReleaseBurst(p, age, o = {}) {
  const dur = o.duration || 0.24;
  if (age < 0 || age >= dur) return;
  const pal = o.palette || ELEMENT_PALETTES[o.element] || PAL.fire;
  const C = fit(pal, 8);
  const sc = o.scale || 1.0;
  const q = clamp(age / dur, 0, 1);
  const e = ease.outCubic(q);

  if (q < 0.24) {
    const h = 1 - q / 0.24;
    p.circle(0, 0, (3.6 + 6.5 * h) * sc, C[5], 0.95);
    p.circle(0, 0, (2.2 + 4.5 * h) * sc, WHITE, 1);
    // 向前方射出的瞬发气浪尖锥（极强前推打击感！）
    p.line(0, 0, (10 + 18 * h) * sc, 0, (u) => (u < 0.5 ? WHITE : C[6]), h);
    p.line(2 * sc, -3 * sc, (11 + 10 * h) * sc, -5 * sc, C[5], h * 0.8);
    p.line(2 * sc, 3 * sc, (11 + 10 * h) * sc, 5 * sc, C[5], h * 0.8);
  }
  if (q < 0.48) {
    const f = 1 - q / 0.48;
    flare(p, 0, 0, (8 + 16 * f) * sc, f * 0.9, C);
  }
  p.ring(0, 0, (3 + 20 * e) * sc, Math.max(1, 2.5 * (1 - q)), q < 0.28 ? WHITE : C[6], 1 - q);
  if (sc >= 0.85) {
    p.ring(0, 0, (2 + 13 * ease.outQuad(Math.min(1, q * 1.35))) * sc, 1, C[4], 0.85 * (1 - q));
  }
  const R = rng(o.seed || 17, 3);
  const nSparks = Math.max(5, Math.round(10 * sc));
  for (let i = 0; i < nSparks; i++) {
    const a = R.range(-1.1, 1.1);
    const sp = R.range(48, 130) * sc;
    const d = sp * e * 0.30;
    const sx = Math.cos(a) * d, sy = Math.sin(a) * d;
    const tx = Math.cos(a) * Math.max(0, d - 5.2 * (1 - q));
    const ty = Math.sin(a) * Math.max(0, d - 5.2 * (1 - q));
    p.line(tx, ty, sx, sy, q < 0.4 ? WHITE : C[5], 1 - q);
  }
  p.glow(0, 0, (16 + 20 * (1 - q)) * sc, C[5], 0.52 * (1 - q));
}
