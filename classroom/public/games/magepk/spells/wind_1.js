// 风系 1 阶 · 风刃斩 (Wind Blade) — Tier 1 Razor Crescent Wind Slash & Cross Air-Cut Pop
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  Rng,
  fit,
  flare,
  sparkle,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  TAU,
  WHITE,
  hex
} from "../pixelfx-core/index.js";

const W_CANVAS = 220;
const H_CANVAS = 120;
const OX = 160;
const OY = 88;
const START_X = -114;
const FLIGHT_Y = -30;

const T_LAUNCH = 0.10;
const T_HIT = 0.38;
const DURATION = 0.96;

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
  name: "Wind Blade",
  desc: "A brisk tier-1 wind spell: snaps into a razor crescent air blade trailing jade slipstreams and whirling wind motes, slicing into the target with a crisp X-cross air cut and swirling gale sparks.",
  tags: ["wind", "air", "blade", "slash", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: WIND_PAL,
    seed: 14
  }
};

function drawCrescentBlade(p, cx, cy, r, thickness, C, alpha, white = false) {
  if (alpha <= 0.02 || r < 2) return;
  const segs = 20;
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const a0 = lerp(-1.38, 1.38, u0);
    const a1 = lerp(-1.38, 1.38, u1);
    const taper0 = Math.pow(Math.sin(u0 * Math.PI), 0.72);
    const taper1 = Math.pow(Math.sin(u1 * Math.PI), 0.72);
    // Razor curved sickle crescent (swept-back horns!)
    const ox0 = cx + Math.cos(a0) * r;
    const oy0 = cy + Math.sin(a0) * (r * 1.28);
    const ox1 = cx + Math.cos(a1) * r;
    const oy1 = cy + Math.sin(a1) * (r * 1.28);
    const ix0 = ox0 - thickness * taper0;
    const iy0 = oy0;
    const ix1 = ox1 - thickness * taper1;
    const iy1 = oy1;
    p.tri(ox0, oy0, ox1, oy1, ix0, iy0, white ? WHITE : C[4], alpha);
    p.tri(ox1, oy1, ix1, iy1, ix0, iy0, white ? WHITE : C[3], alpha);
    p.line(ox0, oy0, ox1, oy1, WHITE, alpha);
    p.line(ox0 - 1.3 * taper0, oy0, ox1 - 1.3 * taper1, oy1, white ? WHITE : C[6], alpha);
    p.line(ix0, iy0, ix1, iy1, C[1], alpha);
  }
  p.glow(cx + r * 0.45, cy, r * 1.8, C[4], 0.48 * alpha);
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

  const X_MIN = -OX + 4;
  const X_MAX = W_CANVAS - OX - 4;
  const Y_MIN = -OY + 4;
  const Y_MAX = H_CANVAS - OY - 4;

  let t = 0;
  let launched = false;
  let hit = false;

  const bladeX = (tt) => lerp(START_X, 0, seg(tt, T_LAUNCH, T_HIT) * 0.55 + ease.inQuad(seg(tt, T_LAUNCH, T_HIT)) * 0.45);

  return {
    update(dt) {
      t += dt;

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 26, C[4], 0.72, 0.16);
        for (let i = 0; i < 10; i++) {
          const a = R.range(-1.2, 1.2);
          const sp = R.range(50, 125);
          ps.spawn(P.MOTE, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.36), R.chance(0.5) ? WHITE : C[5], R.range(0.7, 1.2));
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const bx = bladeX(t);
        if (R.chance(85 * dt)) {
          ps.spawn(P.MOTE, bx - R.range(4, 14), FLIGHT_Y + R.range(-12, 12), -R.range(35, 95), R.range(-24, 24), R.range(0.22, 0.48), R.chance(0.5) ? C[6] : C[4], R.range(0.7, 1.3));
        }
        if (R.chance(40 * dt)) {
          ps.spawn(P.FLAKE, bx - R.range(2, 10), FLIGHT_Y + R.range(-14, 14), -R.range(20, 60), R.range(-30, 15), R.range(0.35, 0.65), C[5], R.range(0.8, 1.6));
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 64, C[4], 0.92, 0.34);
        lights.add(0, FLIGHT_Y, 28, WHITE, 0.9, 0.09);

        for (let i = 0; i < 34; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(75, 225);
          ps.spawn(P.SPARK, R.range(-3, 3), FLIGHT_Y + R.range(-4, 4), Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.16, 0.44));
        }
        for (let i = 0; i < 18; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(38, 145);
          ps.spawn(P.MOTE, 0, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.32, 0.62), R.chance(0.5) ? WHITE : C[5], R.range(0.7, 1.4));
        }
        for (let i = 0; i < 6; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.VAPOUR, dir * R.range(2, 10), -R.range(1, 5), dir * R.range(42, 108), -R.range(4, 14), R.range(0.35, 0.62), C[5], R.range(3.2, 5.2));
        }
      }

      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.32) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      // Cast wind swirl
      if (t < T_LAUNCH + 0.14) {
        const intro = smooth(0, 0.05, t);
        const fade = t < T_LAUNCH ? intro : 1 - seg(t, T_LAUNCH, T_LAUNCH + 0.14);
        const r = lerp(4, 15, ease.outCubic(seg(t, 0, T_LAUNCH + 0.12)));
        p.arc(START_X, FLIGHT_Y, r, 2.2, -1.6 + t * 12, 1.6 + t * 12, C[5], fade);
        if (t < T_LAUNCH) {
          drawCrescentBlade(p, START_X, FLIGHT_Y, lerp(5, 14, seg(t, 0, T_LAUNCH)), 5, C, intro, t > T_LAUNCH - 0.025);
        }
      }

      // Flying razor crescent blade + twin curling jade slipstreams
      if (t >= T_LAUNCH && t < T_HIT) {
        const bx = bladeX(t);
        const trailLen = lerp(8, 42, seg(t, T_LAUNCH, T_LAUNCH + 0.08));
        for (const s of [-1, 1]) {
          let px = bx + 2;
          let py = FLIGHT_Y + s * 14;
          for (let d = 5; d <= trailLen; d += 5) {
            const nx = Math.max(X_MIN + 4, bx + 2 - d);
            const ny = FLIGHT_Y + s * (14 - d * 0.22) + Math.sin(t * 42 - d * 0.28 + s) * 2.5;
            p.line(px, py, nx, ny, d < trailLen * 0.5 ? C[6] : C[3], 1 - (d / trailLen) * 0.7);
            px = nx;
            py = ny;
          }
        }
        drawCrescentBlade(p, bx, FLIGHT_Y, 15, 7.5, C, 1);
      }

      // Impact crisp X-cross air cut + ground-clipped wind ring
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.08) {
          const fk = 1 - u / 0.08;
          p.circle(0, FLIGHT_Y, 12 * fk + 4, WHITE);
          flare(p, 0, FLIGHT_Y, 34 * fk + 8, 0.95, C);
        }
        // Razor X-cross wind slashes slicing diagonally across impact point
        if (u < 0.24) {
          const sk = u / 0.24;
          const len = lerp(10, 34, ease.outCubic(sk));
          const w = Math.max(0.8, 3.8 * (1 - sk));
          const a = 1 - sk;
          for (const ang of [-0.72, 0.72]) {
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const nx = -sa;
            const ny = ca;
            const x0 = -ca * len;
            const y0 = Math.min(1, FLIGHT_Y - sa * len);
            const x1 = ca * len;
            const y1 = Math.min(1, FLIGHT_Y + sa * len);
            p.tri(x0, y0, x1, y1, nx * w, FLIGHT_Y + ny * w, sk < 0.35 ? WHITE : C[5], a);
            p.tri(x0, y0, x1, y1, -nx * w, FLIGHT_Y - ny * w, C[4], a);
            p.line(x0, y0, x1, y1, WHITE, a);
          }
        }
        const rk = u / 0.28;
        if (rk < 1) {
          const rad = 8 + 28 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1, 2.4 * (1 - rk)), rk < 0.25 ? WHITE : C[5], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad > 1 ? 0 : 1 - rk));
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
