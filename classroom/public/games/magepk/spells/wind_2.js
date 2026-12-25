// 风系 2 阶 · 狂风连刃 (Gale Barrage) — Tier 2 Triple Escalating Crescent Wind Blades & Cyclone Cut Burst
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  Rng,
  fit,
  band,
  flare,
  sparkle,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  TAU,
  WHITE
} from "../pixelfx-core/index.js";

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 200;
const OY = 166;
const START_X = -150;
const FLIGHT_Y = -56;
const IMPACT_Y = -44;
const SY = 0.22;

const DURATION = 1.85;

const WIND_PAL = [
  "#092226",
  "#114548",
  "#1b7a72",
  "#34b49a",
  "#6ce2be",
  "#b4fae0",
  "#e4fff5",
  "#ffffff"
];

export const meta = {
  name: "Gale Barrage",
  desc: "A furious tier-2 wind spell: a spinning emerald gale ring unleashes three escalating angled crescent wind blades in rapid succession, tearing the target apart with cross-slashing gale arcs and a swirling cyclone shockwave.",
  tags: ["wind", "air", "blade", "barrage", "slash", "projectile", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: WIND_PAL,
    seed: 44
  }
};

function drawRotatedCrescent(p, cx, cy, r, thick, tilt, C, alpha, white = false) {
  if (alpha <= 0.02 || r < 2) return;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const rot = (lx, ly) => [cx + lx * ct - ly * st, cy + lx * st + ly * ct];
  const segs = 22;
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const a0 = lerp(-1.42, 1.42, u0);
    const a1 = lerp(-1.42, 1.42, u1);
    const t0 = Math.pow(Math.sin(u0 * Math.PI), 0.72);
    const t1 = Math.pow(Math.sin(u1 * Math.PI), 0.72);
    const lx0 = Math.cos(a0) * r;
    const ly0 = Math.sin(a0) * (r * 1.32);
    const lx1 = Math.cos(a1) * r;
    const ly1 = Math.sin(a1) * (r * 1.32);
    const [ox0, oy0] = rot(lx0, ly0);
    const [ox1, oy1] = rot(lx1, ly1);
    const [ix0, iy0] = rot(lx0 - thick * t0, ly0);
    const [ix1, iy1] = rot(lx1 - thick * t1, ly1);
    p.tri(ox0, oy0, ox1, oy1, ix0, iy0, white ? WHITE : C[4], alpha);
    p.tri(ox1, oy1, ix1, iy1, ix0, iy0, white ? WHITE : C[3], alpha);
    p.line(ox0, oy0, ox1, oy1, WHITE, alpha);
    p.line(ix0, iy0, ix1, iy1, C[1], alpha);
  }
  p.glow(cx, cy, r * 1.9, C[4], 0.48 * alpha);
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[4], C[2]],
    haze: C[4]
  });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  // 3 escalating wind blades launched in a furious staggered volley
  const blades = [
    { t0: 0.22, tHit: 0.54, sy: FLIGHT_Y - 12, ty: IMPACT_Y - 8, r: 17, thick: 8, tilt: 0.24, slashAng: -0.68, hit: false, launched: false, power: 0.75 },
    { t0: 0.44, tHit: 0.76, sy: FLIGHT_Y + 14, ty: IMPACT_Y + 6, r: 21, thick: 9.5, tilt: -0.26, slashAng: 0.62, hit: false, launched: false, power: 0.88 },
    { t0: 0.70, tHit: 1.06, sy: FLIGHT_Y - 4, ty: IMPACT_Y - 2, r: 30, thick: 13.5, tilt: 0.04, slashAng: -0.2, hit: false, launched: false, power: 1.15, big: true }
  ];

  let t = 0;

  return {
    update(dt) {
      t += dt;

      // Cast wind gathering streaks
      if (t < 0.72 && R.chance(55 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(24, 48);
        const sx = clamp(START_X + Math.cos(a) * dist, X_MIN + 4, X_MAX - 4);
        const sy = clamp(FLIGHT_Y + Math.sin(a) * dist, Y_MIN + 4, -4);
        ps.spawn(P.STREAK, sx, sy, (START_X - sx) * 2.8, (FLIGHT_Y - sy) * 2.8, R.range(0.14, 0.26), R.chance(0.5) ? C[6] : C[4], 1.1);
      }

      for (const b of blades) {
        if (!b.launched && t >= b.t0) {
          b.launched = true;
          lights.add(START_X, b.sy, 38 * b.power, C[4], 0.78, 0.18);
          for (let i = 0; i < 12; i++) {
            const a = R.range(-1.3, 1.3);
            const sp = R.range(55, 160);
            ps.spawn(P.MOTE, START_X, b.sy, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.2, 0.42), R.chance(0.5) ? WHITE : C[5], R.range(0.7, 1.3));
          }
        }

        if (t >= b.t0 && t < b.tHit) {
          const u = seg(t, b.t0, b.tHit);
          const k = u * 0.55 + ease.inQuad(u) * 0.45;
          const bx = lerp(START_X, 0, k);
          const by = lerp(b.sy, b.ty, k);
          if (R.chance(90 * dt)) {
            ps.spawn(P.MOTE, bx - R.range(4, 16), by + R.range(-b.r, b.r), -R.range(40, 115), R.range(-28, 28), R.range(0.22, 0.48), R.chance(0.5) ? C[6] : C[4], R.range(0.8, 1.4));
          }
        }

        if (!b.hit && t >= b.tHit) {
          b.hit = true;
          lights.add(0, b.ty, 86 * b.power, C[4], 0.92, 0.42);
          lights.add(0, b.ty, 38 * b.power, WHITE, 0.92, 0.12);
          const sparkN = b.big ? 62 : 28;
          for (let i = 0; i < sparkN; i++) {
            const a = R.range(0, TAU);
            const sp = R.range(95, b.big ? 295 : 210);
            ps.spawn(P.SPARK, R.range(-6, 6), b.ty + R.range(-8, 8), Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.18, b.big ? 0.58 : 0.42));
          }
          const moteN = b.big ? 30 : 12;
          for (let i = 0; i < moteN; i++) {
            const a = R.range(0, TAU);
            const sp = R.range(45, b.big ? 195 : 130);
            ps.spawn(P.MOTE, R.range(-6, 6), b.ty + R.range(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.36, 0.78), R.chance(0.5) ? WHITE : C[5], R.range(0.8, 1.5));
          }
          const vapN = b.big ? 12 : 4;
          for (let i = 0; i < vapN; i++) {
            const dir = i % 2 === 0 ? 1 : -1;
            ps.spawn(P.VAPOUR, dir * R.range(4, 16), -R.range(1, 5), dir * R.range(58, b.big ? 165 : 115), -R.range(4, 20), R.range(0.42, 0.8), C[5], R.range(3.8, 6.8));
          }
        }
      }

      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.42) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      ps.draw(p, "back");
      // Ground cyclone shockwaves for each impact (far half)
      for (const b of blades) {
        const gk = (t - b.tHit) / (b.big ? 0.5 : 0.34);
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 12 + (b.big ? 104 : 62) * ease.outCubic(gk), SY, Math.max(1.8, (b.big ? 6.8 : 4.2) * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16);
        }
      }
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      // Cast wind vortex portal on the left
      if (t < 0.92) {
        const fade = smooth(0, 0.12, t) * (1 - smooth(0.72, 0.92, t));
        const r = 24 + Math.sin(t * 22) * 3;
        p.arc(START_X, FLIGHT_Y, r, 2.5, t * 8, t * 8 + 4.2, C[5], fade);
        p.arc(START_X, FLIGHT_Y, r * 0.68, 2.0, -t * 10, -t * 10 + 3.8, C[6], fade);
        p.glow(START_X, FLIGHT_Y, 38, C[4], 0.35 * fade);
      }

      // Flying crescent wind blades + muzzle air-rings
      for (const b of blades) {
        if (t >= b.t0 && t < b.t0 + 0.18) {
          const mk = (t - b.t0) / 0.18;
          p.ring(START_X + 6, b.sy, 8 + 18 * ease.outCubic(mk), 2 * (1 - mk), C[6], 1 - mk);
        }
        if (t >= b.t0 && t < b.tHit) {
          const u = seg(t, b.t0, b.tHit);
          const k = u * 0.55 + ease.inQuad(u) * 0.45;
          const bx = lerp(START_X, 0, k);
          const by = lerp(b.sy, b.ty, k);
          const tLen = lerp(12, 54 * b.power, seg(t, b.t0, b.t0 + 0.08));
          for (const s of [-1, 1]) {
            p.line(bx, by + s * (b.r * 0.85), Math.max(X_MIN + 4, bx - tLen), by + s * (b.r * 0.45), C[5], 0.88);
          }
          drawRotatedCrescent(p, bx, by, b.r, b.thick, b.tilt, C, 1);
        }

        // Ground cyclone shockwaves (near half)
        const gk = (t - b.tHit) / (b.big ? 0.5 : 0.34);
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 12 + (b.big ? 104 : 62) * ease.outCubic(gk), SY, Math.max(1.8, (b.big ? 6.8 : 4.2) * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16);
        }

        // Impact razor slash arcs & swirling final cyclone burst
        if (t >= b.tHit) {
          const u = t - b.tHit;
          if (u < 0.085) {
            const fk = 1 - u / 0.085;
            p.circle(0, b.ty, (b.big ? 24 : 14) * fk + 4, WHITE);
            flare(p, 0, b.ty, (b.big ? 68 : 38) * fk + 12, 0.96, C);
          }
          if (u < 0.28) {
            const sk = u / 0.28;
            const len = lerp(14, b.big ? 74 : 46, ease.outCubic(sk));
            const w = Math.max(1, (b.big ? 6.5 : 4.2) * (1 - sk));
            const a = 1 - sk;
            const angs = b.big ? [-0.75, 0.75, 0.05] : [b.slashAng];
            for (const ang of angs) {
              const ca = Math.cos(ang);
              const sa = Math.sin(ang);
              const nx = -sa;
              const ny = ca;
              const x0 = -ca * len;
              const y0 = Math.min(1, b.ty - sa * len);
              const x1 = ca * len;
              const y1 = Math.min(1, b.ty + sa * len);
              p.tri(x0, y0, x1, y1, nx * w, Math.min(1, b.ty + ny * w), sk < 0.32 ? WHITE : C[5], a);
              p.tri(x0, y0, x1, y1, -nx * w, Math.min(1, b.ty - ny * w), C[3], a);
              p.line(x0, y0, x1, y1, WHITE, a);
            }
          }
          if (b.big && u < 0.46) {
            const ck = u / 0.46;
            const rad = 16 + 68 * ease.outCubic(ck);
            for (let k = 0; k < 3; k++) {
              const a0 = t * 14 + (k * TAU) / 3;
              p.arc(0, b.ty, rad * (0.65 + 0.18 * k), Math.max(1.2, 3.8 * (1 - ck)), a0, a0 + 1.45, k === 0 ? WHITE : C[5], (v, ang) => (b.ty + Math.sin(ang) * rad > 1 ? 0 : 1 - ck));
            }
          }
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
