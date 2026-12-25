// 光系 1 阶 · 圣光矢 (Holy Arrow) — Tier 1 Radiant Golden Light Arrow, Starburst Halo & Floating Motes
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
  WHITE
} from "../pixelfx-core/index.js";

const W_CANVAS = 220;
const H_CANVAS = 120;
const OX = 160;
const OY = 88;
const START_X = -114;
const FLIGHT_Y = -30;

const T_LAUNCH = 0.12;
const T_HIT = 0.40;
const DURATION = 1.00;

const HOLY_PAL = [
  "#3a1c08",
  "#783e0c",
  "#b86c14",
  "#e6a424",
  "#ffd24d",
  "#ffea8a",
  "#fff8cc",
  "#ffffff"
];

export const meta = {
  name: "Holy Arrow",
  desc: "A radiant tier-1 holy spell: a crisp golden starburst seal forms at the caster hand and fires a winged arrow of pure light trailing golden sparkles, erupting on impact into a holy cross flare and ascending star motes.",
  tags: ["holy", "light", "arrow", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: HOLY_PAL,
    seed: 20
  }
};

function drawHolyArrow(p, tipX, cy, len, C, alpha, minX) {
  if (len < 4 || alpha <= 0.02) return;
  const tailX = Math.max(minX + 6, tipX - len);
  const headBase = tipX - 9;
  const wakeX = Math.max(minX + 4, tailX - 18);
  // Crisp radiant golden slipstream tail (solid triangles + white core line, zero checkerboard)
  if (tailX - wakeX > 3) {
    p.tri(tailX, cy - 2.6, tailX, cy + 2.6, wakeX, cy, C[4], alpha);
    p.line(tailX, cy, wakeX, cy, WHITE, alpha);
  }
  // Golden feathered fletching wings at the arrow tail
  for (const s of [-1, 1]) {
    p.tri(tailX + 7, cy, tailX - 2, cy + s * 6.5, tailX + 2, cy, C[5], alpha);
    p.line(tailX + 7, cy, tailX - 2, cy + s * 6.5, WHITE, alpha);
  }
  // Arrow shaft
  p.beam(tailX, cy, tipX - 2, cy, 2.6, C[3], alpha);
  p.beam(tailX, cy, tipX - 1, cy, 1.4, C[6], alpha);
  p.line(tailX, cy, tipX, cy, WHITE, alpha);
  // Diamond holy spearhead
  p.tri(tipX + 1.5, cy, headBase, cy - 5.5, headBase + 2, cy, C[1], alpha);
  p.tri(tipX + 1.5, cy, headBase, cy + 5.5, headBase + 2, cy, C[1], alpha);
  p.tri(tipX, cy, headBase + 1, cy - 4.2, headBase + 3, cy, C[6], alpha);
  p.tri(tipX, cy, headBase + 1, cy + 4.2, headBase + 3, cy, C[4], alpha);
  p.line(tipX, cy, headBase + 1, cy, WHITE, alpha);
  p.glow(tipX - 6, cy, 24, C[4], 0.56 * alpha);
  p.glow(tipX, cy, 10, WHITE, 0.48 * alpha);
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

  const arrowX = (tt) => lerp(START_X + 8, 4, seg(tt, T_LAUNCH, T_HIT) * 0.6 + ease.inQuad(seg(tt, T_LAUNCH, T_HIT)) * 0.4);

  return {
    update(dt) {
      t += dt;

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 28, C[4], 0.72, 0.16);
        for (let i = 0; i < 8; i++) {
          const a = R.range(-1.3, 1.3);
          const sp = R.range(35, 95);
          ps.spawn(P.STAR, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.45), WHITE, R.range(1.0, 2.0));
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const ax = arrowX(t);
        if (R.chance(85 * dt)) {
          ps.spawn(P.STAR, ax - R.range(8, 28), FLIGHT_Y + R.range(-5, 5), -R.range(14, 48), R.range(-16, 16), R.range(0.24, 0.52), R.chance(0.55) ? WHITE : C[5], R.range(1.0, 2.2));
        }
        if (R.chance(50 * dt)) {
          ps.spawn(P.MOTE, ax - R.range(6, 22), FLIGHT_Y + R.range(-4, 4), -R.range(24, 70), R.range(-20, 20), R.range(0.18, 0.36), C[5], R.range(0.7, 1.2));
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 68, C[4], 0.94, 0.4);
        lights.add(0, FLIGHT_Y, 32, WHITE, 0.92, 0.12);

        for (let i = 0; i < 32; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(65, 210);
          ps.spawn(P.SPARK, R.range(-3, 3), FLIGHT_Y + R.range(-3, 3), Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.18, 0.48));
        }
        for (let i = 0; i < 18; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(25, 115);
          ps.spawn(P.STAR, Math.cos(a) * 4, FLIGHT_Y + Math.sin(a) * 4, Math.cos(a) * sp, Math.sin(a) * sp - 24, R.range(0.38, 0.72), R.chance(0.55) ? WHITE : C[5], R.range(1.2, 2.8));
        }
        for (let i = 0; i < 12; i++) {
          ps.spawn(P.EMBER, R.range(-18, 18), FLIGHT_Y + R.range(-12, 12), R.range(-18, 18), -R.range(22, 65), R.range(0.42, 0.76), C[5], 1.2);
        }
      }

      ps.update(dt);
      lights.update(dt);
      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.34) {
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

      // Cast golden halo seal
      if (t < T_LAUNCH + 0.16) {
        const intro = smooth(0, 0.05, t);
        const fade = t < T_LAUNCH ? intro : 1 - seg(t, T_LAUNCH, T_LAUNCH + 0.16);
        const r = lerp(4, 14, ease.outCubic(seg(t, 0, T_LAUNCH + 0.12)));
        p.ring(START_X, FLIGHT_Y, r, 1.5, C[5], fade);
        sparkle(p, START_X, FLIGHT_Y, 11 * fade, WHITE, C[4], 0.6 * fade);
        if (t < T_LAUNCH) {
          drawHolyArrow(p, START_X + 8 * seg(t, 0, T_LAUNCH), FLIGHT_Y, 22 * seg(t, 0, T_LAUNCH), C, intro, X_MIN);
        }
      }

      // Flying radiant holy arrow
      if (t >= T_LAUNCH && t < T_HIT) {
        drawHolyArrow(p, arrowX(t), FLIGHT_Y, 28, C, 1, X_MIN);
      }

      // Impact holy cross flare & radiant double halo rings
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.1) {
          const fk = 1 - u / 0.1;
          p.circle(0, FLIGHT_Y, 15 * fk + 4, C[4]);
          p.circle(0, FLIGHT_Y, 10, WHITE);
          flare(p, 0, FLIGHT_Y, 42 * fk + 12, 1.0, C);
        }
        // Crisp holy cross emblem flaring brightly on impact
        if (u < 0.3) {
          const ck = u / 0.3;
          const a = 1 - ck;
          const vLen = lerp(12, 32, ease.outCubic(ck));
          const hLen = lerp(10, 26, ease.outCubic(ck));
          const w = Math.max(1, 3.6 * (1 - ck));
          p.beam(0, Math.min(1, FLIGHT_Y + vLen * 0.72), 0, FLIGHT_Y - vLen, w, C[4], a);
          p.beam(-hLen, FLIGHT_Y, hLen, FLIGHT_Y, w, C[4], a);
          p.line(0, Math.min(1, FLIGHT_Y + vLen * 0.72), 0, FLIGHT_Y - vLen, WHITE, a);
          p.line(-hLen, FLIGHT_Y, hLen, FLIGHT_Y, WHITE, a);
        }
        const rk = u / 0.32;
        if (rk < 1) {
          const rad = 8 + 29 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1, 2.4 * (1 - rk)), rk < 0.28 ? WHITE : C[5], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad > 1 ? 0 : 1 - rk));
          p.ring(0, FLIGHT_Y, rad * 0.62, Math.max(1, 1.8 * (1 - rk)), C[4], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad * 0.62 > 1 ? 0 : (1 - rk) * 0.85));
        }
        if (u < 0.45) {
          p.glow(0, -2, 34, C[4], 0.36 * (1 - u / 0.45));
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
