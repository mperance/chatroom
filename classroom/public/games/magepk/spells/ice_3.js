// 极寒冰封 · 绝对零度 (Absolute Zero — Glacial Cataclysm)
// Tier 3 Ice Ultimate: Hexagonal frost array, swirling blizzard core, 5 plunging glacial lances, asymmetric multi-tier crystal cathedral, undulating northern aurora & cascading mass shatter.
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Bits,
  Lights,
  P,
  PF,
  B,
  Rng,
  fit,
  crystal,
  band,
  flare,
  sparkle,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  rand,
  TAU,
  WHITE,
  hex,
  mix
} from "../pixelfx-core/index.js";

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const REACH = 152;
const SY = 0.21;
const CORE_Y = -98;

const T_DET = 0.68;      // Core collapses & releases absolute zero shockwave
const T_SPREAD = 0.56;   // Frost wave sweeps outward raising the crystal cathedral
const T_SHATTER = 2.34;  // Mass crystal flash & shatter into tumbling ice shards
const DURATION = 3.75;

const ICE_PAL = [
  "#0d1538",
  "#192b6c",
  "#2252aa",
  "#3488dc",
  "#5cc8f6",
  "#9eeeff",
  "#dcfbff",
  "#ffffff"
];

export const meta = {
  name: "Absolute Zero",
  desc: "Tier-3 ice ultimate: a spinning hexagonal frost sigil and floating snowflake core gather freezing gales, five massive ice lances plunge from the sky as an asymmetric glacial crystal cathedral erupts across the floor, shimmers beneath waving northern aurora, then explodes in a storm of faceted ice shards.",
  tags: ["ice", "frost", "glacial", "ultimate", "magic", "aoe", "crystal", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: ICE_PAL,
    auroraA: "#42f5d4",
    auroraB: "#8264ff",
    seed: 19
  }
};

function drawThickRing(p, cx, cy, rx, ry, thick, colOuter, colInner, alpha = 1) {
  if (alpha <= 0.02 || rx <= 1) return;
  const steps = Math.max(44, Math.ceil(Math.max(rx, ry) * 5));
  for (let i = 0; i < steps; i++) {
    const g = (i / steps) * TAU;
    const ca = Math.cos(g);
    const sa = Math.sin(g);
    for (let o = 0; o < thick; o += 0.8) {
      const rxi = Math.max(1, rx - o);
      const ryi = Math.max(1, ry - o * (ry / rx));
      const c = o < thick * 0.45 ? colInner : colOuter;
      const a = alpha * (1 - (o / thick) * 0.55);
      if (a >= 0.96) p.px(cx + ca * rxi, cy + sa * ryi, c);
      else p.dot(cx + ca * rxi, cy + sa * ryi, c, a);
    }
  }
}

function drawSnowflake(p, C, x, y, L, spin, alpha, kGlow) {
  if (L < 1 || alpha <= 0.02) return;
  for (let i = 0; i < 6; i++) {
    const a = spin + (i * TAU) / 6;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    p.line(x, y, x + ca * L, y + sa * L, (u) => (u < 0.48 ? WHITE : u < 0.78 ? C[6] : C[4]), alpha);
    if (L > 4.5) {
      for (const frac of [0.48, 0.76]) {
        const bx = x + ca * L * frac;
        const by = y + sa * L * frac;
        const bl = L * (frac < 0.6 ? 0.38 : 0.25);
        for (const s of [-1, 1]) {
          const ba = a + s * 0.92;
          p.line(bx, by, bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl, C[5], alpha * 0.94);
        }
      }
    }
  }
  p.circle(x, y, Math.max(1.5, L * 0.16), WHITE, alpha);
  p.glow(x, y, 16 + L * 2.4, C[5], (0.35 + 0.58 * kGlow) * alpha);
}

// Faceted plunging ice lance with trailing frost wake & sonic air ring
function drawIceLance(p, tipX, tipY, dirX, dirY, len, halfW, C, white, alpha, progress) {
  if (len < 4 || alpha <= 0.02) return;
  const nx = -dirY;
  const ny = dirX;
  const tailX = tipX - dirX * len;
  const tailY = tipY - dirY * len;
  const midX = tipX - dirX * len * 0.26;
  const midY = tipY - dirY * len * 0.26;
  const leftX = midX + nx * halfW;
  const leftY = midY + ny * halfW;
  const rightX = midX - nx * halfW;
  const rightY = midY - ny * halfW;
  const oL = midX + nx * (halfW + 1.3);
  const oLY = midY + ny * (halfW + 1.3);
  const oR = midX - nx * (halfW + 1.3);
  const oRY = midY - ny * (halfW + 1.3);

  // High-speed solid frost slipstream wake (zero Bayer checkerboard!)
  if (progress > 0 && progress < 1) {
    const wLen = Math.min(len * 0.72, Math.max(8, (tailY - (-OY + 10)) / Math.max(0.25, dirY)));
    const tipWakeX = tailX - dirX * wLen;
    const tipWakeY = tailY - dirY * wLen;
    const bLx = tailX + nx * (halfW * 0.55);
    const bLy = tailY + ny * (halfW * 0.55);
    const bRx = tailX - nx * (halfW * 0.55);
    const bRy = tailY - ny * (halfW * 0.55);
    p.tri(bLx, bLy, bRx, bRy, tipWakeX, tipWakeY, C[4], alpha);
    p.line(tailX, tailY, tipWakeX, tipWakeY, WHITE, alpha);
    // Air-shear diamond ring near mid-body
    const rx = midX - dirX * 4;
    const ry = midY - dirY * 4;
    p.line(rx + nx * (halfW * 1.75), ry + ny * (halfW * 1.75), rx - nx * (halfW * 1.75), ry - ny * (halfW * 1.75), WHITE, alpha);
    p.line(rx + nx * (halfW * 1.35) - dirX * 2, ry + ny * (halfW * 1.35) - dirY * 2, rx - nx * (halfW * 1.35) - dirX * 2, ry - ny * (halfW * 1.35) - dirY * 2, C[5], alpha);
  }

  // Dark crystal outline
  p.tri(tipX + dirX * 1.5, tipY + dirY * 1.5, oL, oLY, tailX - dirX * 1.5, tailY - dirY * 1.5, C[0], alpha);
  p.tri(tipX + dirX * 1.5, tipY + dirY * 1.5, oR, oRY, tailX - dirX * 1.5, tailY - dirY * 1.5, C[0], alpha);
  if (white) {
    p.tri(tipX, tipY, leftX, leftY, tailX, tailY, WHITE, alpha);
    p.tri(tipX, tipY, rightX, rightY, tailX, tailY, WHITE, alpha);
    return;
  }
  // Lit left face + deep right face + razor white ridge
  p.tri(tipX, tipY, leftX, leftY, tailX, tailY, C[5], alpha);
  p.tri(tipX, tipY, rightX, rightY, tailX, tailY, C[2], alpha);
  p.line(tipX, tipY, leftX, leftY, C[6], alpha);
  p.line(tipX, tipY, tailX, tailY, WHITE, alpha);
  p.line(tipX, tipY, midX, midY, WHITE, alpha);
  p.glow(midX, midY, halfW * 3.8 + 12, C[4], 0.45 * alpha);
}

// Jagged frost crust on the floor with icy tufts & sub-surface dither bloom
function drawFloorFrost(p, C, reachNow, alpha, frontEdge, seed) {
  if (reachNow <= 2 || alpha <= 0.02) return;
  const xMax = Math.floor(reachNow);
  for (let x = -xMax; x <= xMax; x++) {
    const d = Math.abs(x);
    const q = d / REACH;
    const k = clamp((alpha * 1.18 - q * 0.95) / 0.18);
    if (k <= 0.02) continue;
    const h = rand(x, seed + 17);
    const fresh = frontEdge > 0 && d > frontEdge - 5;
    const tuft = h < 0.48 ? Math.round((1 + rand(x, seed + 5) * 4.5) * (1 - q * 0.55)) : 0;
    const depth = (5 + rand(x, seed + 11) * 6.5) * (1 - q * 0.45);
    p.dot(x, 0, fresh || h < 0.28 ? WHITE : C[6], k);
    for (let j = 1; j <= tuft; j++) {
      p.dot(x, -j, j === tuft ? WHITE : C[5], k);
    }
    if (tuft > 2 && rand(x, seed + 9) < 0.5) {
      p.dot(x + (rand(x, seed + 3) < 0.5 ? -1 : 1), -tuft + 1, C[6], k);
    }
    for (let j = 1; j <= depth; j++) {
      const v = j / depth;
      const col = rand(x * 31 + j, seed + 7) < 0.08 ? WHITE : v < 0.26 ? C[6] : v < 0.58 ? C[5] : C[3];
      p.dot(x, j, col, k * (1.05 - v) * (fresh ? 1.25 : 0.92));
    }
  }
}

export function create(o) {
  const C = fit(o.palette, 8);
  const DIM = [C[0], C[0], C[1], C[2], C[3], C[4], C[5], C[6]];
  const AURORA_A = hex(o.auroraA || "#42f5d4");
  const AURORA_B = hex(o.auroraB || "#8264ff");
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[5], C[3]],
    haze: C[4]
  });
  const bits = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 6;
  const Y_MAX = H_CANVAS - OY - 5;

  const front = (tt) => (tt < T_DET ? 0 : REACH * (1 - Math.pow(1 - clamp((tt - T_DET) / T_SPREAD), 3)));
  const reachedAt = (d) => T_DET + T_SPREAD * (1 - Math.cbrt(1 - Math.min(0.999, d / REACH)));

  // 5 dramatic glacial lances raining down in staggered barrage (strictly inside top frame)
  const lances = [
    { startX: -12, startY: -176, endX: 0, endY: 1, len: 68, hw: 12.5, t0: T_DET - 0.04, tHit: T_DET + 0.14, hit: false },
    { startX: -106, startY: -168, endX: -48, endY: 0, len: 52, hw: 8.5, t0: T_DET + 0.05, tHit: T_DET + 0.22, hit: false },
    { startX: 108, startY: -168, endX: 52, endY: 0, len: 52, hw: 8.5, t0: T_DET + 0.09, tHit: T_DET + 0.26, hit: false },
    { startX: -146, startY: -162, endX: -98, endY: 0, len: 42, hw: 6.5, t0: T_DET + 0.16, tHit: T_DET + 0.34, hit: false },
    { startX: 146, startY: -162, endX: 96, endY: 0, len: 42, hw: 6.5, t0: T_DET + 0.20, tHit: T_DET + 0.38, hit: false }
  ];

  // Asymmetric glacial crystal cathedral: towering central throne + staggered natural spikes
  const sites = [
    {
      x: 0, d: 0, h: 126, back: false, t0: T_DET + 0.14, up: false, shattered: false,
      shatterAt: T_SHATTER + 0.08, phase: R.next(), isMain: true,
      parts: [
        { dx: -17, h: 74, w: 19, lean: -18 },
        { dx: 16, h: 66, w: 18, lean: 17 },
        { dx: 0, h: 126, w: 32, lean: -3 }
      ]
    }
  ];

  const TIERS = [
    { q: [0.16, 0.32], h: [64, 92], w: [18, 24], n: 2, kids: 2 },
    { q: [0.36, 0.60], h: [42, 68], w: [13, 18], n: 2, kids: 1 },
    { q: [0.64, 0.91], h: [22, 40], w: [8, 12], n: 3, kids: 0 }
  ];
  for (const side of [-1, 1]) {
    TIERS.forEach((tier, ti) => {
      for (let i = 0; i < tier.n; i++) {
        const q = tier.q[0] + ((tier.q[1] - tier.q[0]) * (i + R.range(0.18, 0.82))) / tier.n;
        const h = R.range(tier.h[0], tier.h[1]) * (side < 0 && ti === 0 ? 1.06 : 1);
        const w = R.range(tier.w[0], tier.w[1]);
        const parts = [{ dx: 0, h, w, lean: side * h * R.range(0.15, 0.34) }];
        for (let k = 0; k < tier.kids; k++) {
          const s = k % 2 ? -side : side;
          const kh = h * R.range(0.42, 0.66);
          parts.unshift({ dx: s * R.range(0.32, 0.54) * w, h: kh, w: w * 0.62, lean: s * kh * R.range(0.32, 0.58) });
        }
        const d = q * REACH;
        sites.push({
          x: side * d,
          d,
          h,
          back: (i + ti + (side > 0 ? 1 : 0)) % 2 === 1,
          t0: reachedAt(d) + R.range(0, 0.035),
          up: false,
          shattered: false,
          // Outer crystals shatter slightly before the central throne explodes dramatically
          shatterAt: T_SHATTER + (1 - q) * 0.08 + q * 0.2 + R.range(0, 0.04),
          phase: R.next(),
          parts
        });
      }
    });
  }

  // Waving northern aurora ribbons curving gracefully behind the ice cathedral
  const auroras = Array.from({ length: 6 }, (_, i) => ({
    x: lerp(-124, 124, i / 5) + R.range(-10, 10),
    w: R.range(12, 22),
    h: R.range(115, 178),
    amp: R.range(10, 20),
    ph: R.range(0, TAU),
    tint: i % 2 === 0 ? AURORA_A : AURORA_B
  }));

  let t = 0;
  let released = false;

  function drawHexSigil(p, near) {
    if (t > T_SHATTER + 0.35) return;
    const rev = ease.outCubic(seg(t, 0, 0.3));
    const fade = smooth(0, 0.14, t) * (1 - smooth(T_SHATTER - 0.15, T_SHATTER + 0.32, t));
    if (fade <= 0.02) return;
    const hot = t >= T_DET && t < T_DET + 0.12;
    const spin = t * (t < T_DET ? 1.25 : 0.34);
    const rx = lerp(52, 138, ease.outCubic(seg(t, 0, T_DET + 0.25)));
    const ry = rx * SY;
    const keep = (a) => (Math.sin(a) >= 0) === near;

    const steps = 72;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU + spin;
      if (!keep(a) || i / steps > rev) continue;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      p.dot(x, y, hot ? WHITE : near ? C[5] : C[3], fade * 0.92);
      if (i % 6 === 0) p.dot(x, y - 1, WHITE, fade * 0.92);
    }
    if (rev > 0.28) {
      const starA = smooth(0.28, 0.56, t) * fade * 0.85;
      for (const offset of [0, Math.PI / 3]) {
        for (let i = 0; i < 3; i++) {
          const a0 = -spin * 0.72 + offset + (i * TAU) / 3;
          const a1 = -spin * 0.72 + offset + ((i + 1) * TAU) / 3;
          const midSin = (Math.sin(a0) + Math.sin(a1)) * 0.5;
          if ((midSin >= 0) !== near) continue;
          p.line(
            Math.cos(a0) * rx * 0.88, Math.sin(a0) * ry * 0.88,
            Math.cos(a1) * rx * 0.88, Math.sin(a1) * ry * 0.88,
            hot ? WHITE : near ? C[4] : C[2], starA
          );
        }
      }
    }
  }

  function drawCrystals(p, back) {
    for (const s of sites) {
      if (!s.up || s.back !== back || s.shattered) continue;
      const g = ease.outBack(clamp((t - s.t0) / 0.11), 2.5);
      const flashPreShatter = t >= s.shatterAt - 0.065;
      const white = t < s.t0 + 0.04 || flashPreShatter;
      const sw = (((t - s.t0) * 0.9 + s.phase * 3) % 1.45) / 0.45;
      const ramp = back ? DIM : C;
      for (const q of s.parts) {
        crystal(p, s.x + q.dx, back ? -2 : 0, q.h * g, q.w, q.lean * g, ramp, {
          white,
          glint: sw <= 1 ? sw : -1
        });
      }
      if (!white && t > T_SHATTER - 0.55 && s.h > 34) {
        const crackAmt = seg(t, T_SHATTER - 0.55, s.shatterAt - 0.07);
        const hNow = s.h * g;
        p.line(s.x - 2, -hNow * 0.24, s.x + 3, -hNow * (0.24 + 0.44 * crackAmt), C[0], crackAmt * 0.85);
        p.line(s.x + 1, -hNow * 0.38, s.x - 4, -hNow * (0.38 + 0.3 * crackAmt), WHITE, crackAmt * 0.8);
      }
    }
  }

  function drawFrostRing(p, back) {
    if (t < T_DET) return;
    const u = clamp((t - T_DET) / (T_SPREAD + 0.18));
    if (u >= 1) return;
    band(
      p, 0, 0, front(t) + 4, SY,
      Math.max(2.4, 13 * Math.pow(1 - u, 0.72)),
      u < 0.72 ? 1 : (1 - u) / 0.28,
      C,
      (g) => (Math.sin(g) < 0) === back,
      t - T_DET < 0.1
    );
    if (!back) {
      for (const side of [-1, 1]) {
        p.glow(side * (front(t) + 2), -3, 30, C[5], 0.58 * (1 - u));
      }
    }
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Freezing gusts spiraling inward to the floating snowflake core
      if (t < T_DET - 0.04) {
        if (R.chance(95 * dt)) {
          const a = R.range(0, TAU);
          const dist = R.range(38, 128);
          const sx = clamp(Math.cos(a) * dist, X_MIN + 6, X_MAX - 6);
          const sy = clamp(CORE_Y + Math.sin(a) * dist * 0.72, Y_MIN + 6, -4);
          const dx = -sx;
          const dy = CORE_Y - sy;
          const l = Math.hypot(dx, dy) || 1;
          const sp = dist * 2.7;
          ps.spawn(P.STREAK, sx, sy, (dx / l) * sp, (dy / l) * sp, R.range(0.18, 0.32), R.chance(0.55) ? C[6] : C[4], 1.15);
        }
        if (R.chance(32 * dt)) {
          const s = R.sign();
          ps.spawn(P.VAPOUR, s * R.range(45, 132), -R.range(1, 5), -s * R.range(58, 118), -R.range(1, 7), R.range(0.42, 0.72), C[6], R.range(3.5, 5.5));
        }
      }

      // Phase 2: Absolute zero core release
      if (!released && t >= T_DET) {
        released = true;
        lights.add(0, CORE_Y, 152, C[4], 0.95, 0.65);
        lights.add(0, CORE_Y, 76, WHITE, 0.94, 0.14);
        lights.add(0, -18, 126, C[5], 0.75, 0.62);

        for (let i = 0; i < 42; i++) {
          const a = R.range(-Math.PI, 0.25);
          const sp = R.range(115, 315);
          bits.add({
            kind: B.SHARD,
            x: R.range(-8, 8),
            y: CORE_Y + R.range(-6, 6),
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            g: 0.65,
            drag: 0.54,
            bounce: 0.34,
            life: R.range(0.9, 1.48),
            a: R.range(0, TAU),
            va: R.range(-22, 22),
            s: R.range(2.0, 4.6),
            c: R.pick([WHITE, C[6], C[5]])
          });
        }
        for (let i = 0; i < 36; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(58, 225);
          ps.spawn(P.FLAKE, 0, CORE_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(1.1, 1.8), R.chance(0.55) ? WHITE : C[6], R.range(0.7, 1.8));
        }
      }

      // 5 glacial lances impacting floor
      for (const ln of lances) {
        if (t >= ln.t0 && t < ln.tHit && R.chance(85 * dt)) {
          const u = seg(t, ln.t0, ln.tHit);
          const lx = lerp(ln.startX, ln.endX, ease.inQuad(u));
          const ly = lerp(ln.startY, ln.endY, ease.inQuad(u));
          ps.spawn(P.FLAKE, lx + R.range(-6, 6), ly - R.range(4, 22), R.range(-28, 28), -R.range(12, 48), R.range(0.38, 0.8), WHITE, R.range(0.7, 1.6));
        }
        if (!ln.hit && t >= ln.tHit) {
          ln.hit = true;
          lights.add(ln.endX, -14, 72, WHITE, 0.82, 0.14);
          lights.add(ln.endX, -22, 112, C[5], 0.72, 0.45);
          for (let i = 0; i < 16; i++) {
            const a = -Math.PI * R.range(0.05, 0.95);
            const sp = R.range(95, 255);
            bits.add({
              kind: B.SHARD,
              x: ln.endX + R.range(-6, 6),
              y: -3,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              g: 0.85,
              drag: 0.45,
              bounce: 0.35,
              life: R.range(0.8, 1.35),
              a: R.range(0, TAU),
              va: R.range(-20, 20),
              s: R.range(1.8, 4.2),
              c: R.pick([WHITE, C[6], C[5]])
            });
          }
          for (let i = 0; i < 6; i++) {
            const dir = i % 2 === 0 ? 1 : -1;
            ps.spawn(P.VAPOUR, ln.endX + dir * R.range(4, 14), -R.range(2, 6), dir * R.range(60, 148), -R.range(4, 18), R.range(0.55, 0.98), C[6], R.range(4.0, 6.8));
          }
        }
      }

      // Spreading frost front kicking up cold mist & snow
      const fr = front(t);
      if (t > T_DET && t < T_DET + T_SPREAD) {
        if (R.chance(85 * dt)) {
          for (const side of [-1, 1]) {
            ps.spawn(P.VAPOUR, side * fr + R.range(-4, 4), -R.range(1, 6), side * R.range(24, 92), -R.range(3, 18), R.range(0.55, 0.95), R.chance(0.65) ? C[6] : C[5], R.range(3.5, 6.2));
          }
        }
        if (R.chance(60 * dt)) {
          const side = R.sign();
          ps.spawn(P.FLAKE, side * fr, -3, side * R.range(15, 68), -R.range(35, 108), R.range(0.95, 1.6), R.chance(0.55) ? WHITE : C[6], R.range(0.7, 1.5));
        }
      }

      // Individual crystal eruptions & cascading mass shatter
      for (const s of sites) {
        if (!s.up && t >= s.t0) {
          s.up = true;
          const cnt = 3 + Math.round(s.h / 14);
          for (let i = 0; i < cnt; i++) {
            const a = -Math.PI / 2 + R.range(-1.25, 1.25);
            const sp = R.range(78, 228) * (0.55 + s.h / 120);
            bits.add({
              kind: B.SHARD,
              x: s.x + R.range(-5, 5),
              y: -2,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              g: 0.82,
              drag: 0.52,
              bounce: 0.34,
              life: R.range(0.85, 1.45),
              a: R.range(0, TAU),
              va: R.range(-19, 19),
              s: R.range(1.6, 3.8),
              c: R.pick([WHITE, C[6], C[5]])
            });
          }
          ps.spawn(P.VAPOUR, s.x, -2, R.range(-36, 36), -R.range(4, 14), R.range(0.5, 0.88), C[6], R.range(3.2, 5.2));
          if (s.h > 28) {
            ps.spawn(P.STAR, s.x + R.range(-5, 5), -R.range(10, s.h * 0.85), 0, -4, R.range(0.32, 0.65), WHITE, R.range(1.6, 3.4));
          }
        }

        if (!s.shattered && t >= s.shatterAt) {
          s.shattered = true;
          lights.add(s.x, -s.h * 0.45, 45 + s.h * 0.45, WHITE, s.isMain ? 0.88 : 0.58, 0.14);
          lights.add(s.x, -s.h * 0.35, 72 + s.h * 0.48, C[4], s.isMain ? 0.65 : 0.42, 0.42);
          const burstN = Math.max(7, Math.round(s.h / 6.5));
          for (let i = 0; i < burstN; i++) {
            const hFrac = R.range(0.1, 0.96);
            const a = -Math.PI / 2 + R.range(-1.42, 1.42);
            const sp = R.range(75, 275);
            bits.add({
              kind: B.SHARD,
              x: s.x + R.range(-8, 8),
              y: -s.h * hFrac,
              vx: Math.cos(a) * sp + (s.x > 0 ? 28 : s.x < 0 ? -28 : 0),
              vy: Math.sin(a) * sp - 28,
              g: 0.78,
              drag: 0.44,
              bounce: 0.36,
              life: Math.min(R.range(0.75, 1.2), DURATION - 0.08 - t),
              a: R.range(0, TAU),
              va: R.range(-25, 25),
              s: R.range(2.2, 5.0),
              c: R.pick([WHITE, C[6], C[5], C[4]])
            });
          }
          // Subtle soft cold mist (kept restrained so shattered shards read razor-sharp)
          for (let i = 0; i < (s.isMain ? 4 : 2); i++) {
            ps.spawn(P.VAPOUR, s.x + R.range(-10, 10), -R.range(6, s.h * 0.65), R.range(-55, 55), -R.range(6, 26), Math.min(R.range(0.55, 0.92), DURATION - 0.08 - t), R.chance(0.5) ? C[6] : C[5], R.range(3.5, 6.2));
          }
          for (let i = 0; i < 6; i++) {
            ps.spawn(P.SPARK, s.x + R.range(-6, 6), -R.range(8, s.h * 0.8), R.range(-135, 135), -R.range(48, 165), Math.min(R.range(0.24, 0.52), DURATION - 0.08 - t));
          }
          for (let i = 0; i < 3; i++) {
            ps.spawn(P.STAR, s.x + R.range(-10, 10), -R.range(10, s.h * 0.85), R.range(-18, 18), -R.range(6, 22), Math.min(R.range(0.4, 0.82), DURATION - 0.08 - t), WHITE, R.range(1.6, 3.2));
          }
        }
      }

      // Phase 3: Blizzard snowfall & crystal glints while frozen
      if (t > T_DET + 0.22 && t < T_SHATTER + 0.45) {
        if (R.chance(44 * dt)) {
          const s = R.pick(sites);
          if (s.up && !s.shattered) {
            ps.spawn(P.STAR, s.x + R.range(-7, 7), -R.range(6, s.h * 0.92), 0, -4, R.range(0.28, 0.58), R.chance(0.55) ? WHITE : C[6], R.range(1.2, 2.9));
          }
        }
        if (R.chance(52 * dt)) {
          ps.spawn(P.FLAKE, R.range(-REACH, REACH), -R.range(120, 205), R.range(-30, 30), R.range(18, 50), Math.min(R.range(0.9, 1.4), DURATION - 0.12 - t), R.chance(0.55) ? WHITE : C[6], R.range(0.8, 1.8));
        }
      }

      ps.update(dt);
      bits.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const q = ps.list[i];
        if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.45) {
          q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
      for (let i = bits.list.length - 1; i >= 0; i--) {
        const b = bits.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          bits.list.splice(i, 1);
        } else if (t > DURATION - 0.45) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;

      // Undulating curved northern aurora curtains behind the glacial cathedral
      const auroraFade = smooth(T_DET + 0.12, T_DET + 0.52, t) * (1 - smooth(T_SHATTER + 0.05, T_SHATTER + 0.68, t));
      if (auroraFade > 0.02) {
        for (const a of auroras) {
          const segs = 6;
          let px = a.x;
          let py = -12;
          for (let s = 1; s <= segs; s++) {
            const u = s / segs;
            const nx = a.x + Math.sin(u * 4.2 + t * 2.6 + a.ph) * (a.amp * 1.25) * u;
            const ny = -12 - u * a.h;
            const w = a.w * (1.15 - u * 0.45);
            const kFade = Math.sin(u * Math.PI) * auroraFade * 0.19;
            const col = mix(C[4], a.tint, u * 0.72);
            p.glowLine(px, py, nx, ny, w, col, kFade);
            px = nx;
            py = ny;
          }
        }
      }

      // Ground frost crust
      const frostOut = 1 - smooth(T_SHATTER + 0.32, DURATION - 0.2, t);
      if (t > T_DET && frostOut > 0.02) {
        drawFloorFrost(p, C, Math.max(16, front(t) + 2), frostOut, front(t), o.seed);
      }

      drawHexSigil(p, false);
      drawFrostRing(p, true);
      drawCrystals(p, true);
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      drawHexSigil(p, true);
      drawFrostRing(p, false);
      drawCrystals(p, false);

      // Phase 1: Floating spinning snowflake core with smoothly fading-in orbiting ice diamonds
      if (t < T_DET) {
        const k = t / T_DET;
        const intro = smooth(0, 0.16, t);
        const beat = 1 + 0.22 * Math.exp(-((t - T_DET * 0.58) ** 2) / 0.0025) + 0.36 * Math.exp(-((t - T_DET * 0.88) ** 2) / 0.002);
        const L = (5 + 21 * ease.outCubic(k)) * beat;
        drawSnowflake(p, C, 0, CORE_Y, L, t * 3.9, intro, k);
        const haloR = lerp(46, 22, ease.inQuad(k));
        drawThickRing(p, 0, CORE_Y, haloR, haloR * 0.48, 2.0, C[4], C[6], 0.82 * intro);
        for (let i = 0; i < 6; i++) {
          const ang = -t * 4.4 + (i * TAU) / 6;
          const ox = Math.cos(ang) * haloR;
          const oy = CORE_Y + Math.sin(ang) * haloR * 0.48;
          const rNode = 2.4 * intro;
          if (rNode > 0.6) {
            p.circle(ox, oy, rNode, C[6], intro);
            p.px(ox, oy, WHITE);
            p.glow(ox, oy, 8, C[5], 0.4 * k * intro);
          }
        }
      }

      // Phase 2: Detonation hero flash & thick freezing air shockwave
      if (t >= T_DET && t < T_DET + 0.36) {
        const u = (t - T_DET) / 0.36;
        if (t < T_DET + 0.09) {
          const fk = 1 - (t - T_DET) / 0.09;
          p.circle(0, CORE_Y, 32 * (0.7 + 0.3 * fk), C[5]);
          p.circle(0, CORE_Y, 22, WHITE);
          flare(p, 0, CORE_Y, 96 * fk + 26, 1.0, C);
          p.glow(0, CORE_Y, 128, WHITE, 0.8 * fk);
        }
        const airR = 20 + 108 * ease.outCubic(u);
        drawThickRing(p, 0, CORE_Y, airR, airR * 0.82, Math.max(1.2, 4.2 * (1 - u)), C[4], u < 0.3 ? WHITE : C[6], (1 - u) * 0.92);
      }

      // Five giant plunging glacial lances
      for (const ln of lances) {
        if (t < ln.t0 || t > ln.tHit + 0.16) continue;
        const u = seg(t, ln.t0, ln.tHit);
        const k = ease.inQuad(u);
        const dx = ln.endX - ln.startX;
        const dy = ln.endY - ln.startY;
        const dist = Math.hypot(dx, dy) || 1;
        const dirX = dx / dist;
        const dirY = dy / dist;
        if (t <= ln.tHit) {
          const tipX = lerp(ln.startX, ln.endX, k);
          const tipY = lerp(ln.startY, ln.endY, k);
          drawIceLance(p, tipX, tipY, dirX, dirY, ln.len, ln.hw, C, false, 1, u);
        } else {
          const fade = 1 - (t - ln.tHit) / 0.16;
          drawIceLance(p, ln.endX, ln.endY, dirX, dirY, ln.len * (0.58 + 0.42 * fade), ln.hw, C, fade > 0.55, fade, 1);
          if (fade > 0.42) {
            flare(p, ln.endX, -8, 46 * fade, fade, C);
          }
        }
      }

      // Mass shatter shockwave & grand frost-star flare
      if (t >= T_SHATTER && t < T_SHATTER + 0.38) {
        const sk = (t - T_SHATTER) / 0.38;
        if (sk < 0.32) {
          const fk = 1 - sk / 0.32;
          flare(p, 0, -56, 108 * fk, 0.96, C);
          drawSnowflake(p, C, 0, -56, 36 * ease.outCubic(1 - fk), t * 2.5, fk, fk);
        }
        drawThickRing(p, 0, -52, 24 + 124 * ease.outCubic(sk), 18 + 76 * ease.outCubic(sk), Math.max(1.2, 4.5 * (1 - sk)), C[4], sk < 0.25 ? WHITE : C[6], (1 - sk) * 0.92);
      }

      // Cold ground luminescence while frozen
      if (t > T_DET) {
        const gGlow = (1 - smooth(T_SHATTER + 0.1, DURATION - 0.38, t)) * (0.85 + 0.15 * Math.sin(t * 3.5));
        if (gGlow > 0.02) {
          const frNow = front(t);
          for (let i = -3; i <= 3; i++) {
            p.glow((i / 3.2) * frNow, -6, 38, C[4], 0.18 * gGlow);
          }
        }
      }

      bits.draw(p);
      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
