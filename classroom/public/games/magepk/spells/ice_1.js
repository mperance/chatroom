// 寒冰箭 (Ice Shard) — Tier 1 Agile Faceted Ice Lance & Crisp Frost Shatter
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Bits,
  Lights,
  P,
  B,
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
const T_LAUNCH = 0.14;
const T_HIT = 0.44;
const DURATION = 1.24;

const ICE_PAL = [
  "#0e163a",
  "#1a2e72",
  "#2456b2",
  "#3890e0",
  "#60ccf8",
  "#a6f0ff",
  "#e0fcff",
  "#ffffff"
];

export const meta = {
  name: "Ice Shard",
  desc: "A brisk tier-1 ice spell: crystallizes inside a tiny hexagonal frost ring at the caster hand, streaks right as a razor-sharp faceted ice spear trailing snow crystals, and shatters on impact into flying ice shards, a frozen starburst and cold mist.",
  tags: ["ice", "frost", "shard", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: ICE_PAL,
    seed: 14
  }
};

function drawMiniHex(p, cx, cy, rx, ry, spin, col, alpha, maxY = Infinity) {
  if (alpha <= 0.02 || rx < 1) return;
  for (let i = 0; i < 6; i++) {
    const a0 = spin + (i * TAU) / 6;
    const a1 = spin + ((i + 1) * TAU) / 6;
    const y0 = cy + Math.sin(a0) * ry;
    const y1 = cy + Math.sin(a1) * ry;
    if (y0 > maxY && y1 > maxY) continue;
    p.line(cx + Math.cos(a0) * rx, Math.min(maxY, y0), cx + Math.cos(a1) * rx, Math.min(maxY, y1), col, alpha);
  }
}

function drawHorizontalIceSpear(p, tipX, cy, len, hw, C, white, alpha, minX = -152) {
  if (len < 4 || alpha <= 0.02) return;
  const tailX = Math.max(minX + 6, tipX - len);
  const midX = tipX - len * 0.34;
  // Crisp solid cold wake behind spear (clamped strictly inside left border)
  const wakeTipX = Math.max(minX, tailX - len * 0.72);
  const lineTipX = Math.max(minX, tailX - len * 0.95);
  if (tailX - wakeTipX > 3) {
    p.tri(tailX, cy - hw * 0.55, tailX, cy + hw * 0.55, wakeTipX, cy, C[4], alpha);
    p.line(tailX, cy, lineTipX, cy, WHITE, alpha);
  }
  // Air-shear vertical frost ring cutting across the body
  p.line(midX - 3, cy - hw * 1.65, midX - 3, cy + hw * 1.65, C[6], alpha);
  p.line(midX - 5, cy - hw * 1.15, midX - 5, cy + hw * 1.15, C[4], alpha);

  // Dark 1px outline
  p.tri(tipX + 1.5, cy, midX, cy - hw - 1.2, tailX - 1.2, cy, C[0], alpha);
  p.tri(tipX + 1.5, cy, midX, cy + hw + 1.2, tailX - 1.2, cy, C[0], alpha);
  if (white) {
    p.tri(tipX, cy, midX, cy - hw, tailX, cy, WHITE, alpha);
    p.tri(tipX, cy, midX, cy + hw, tailX, cy, WHITE, alpha);
    return;
  }
  // Upper lit cyan-white facet & lower deeper blue facet
  p.tri(tipX, cy, midX, cy - hw, tailX, cy, C[6], alpha);
  p.tri(tipX, cy, midX, cy + hw, tailX, cy, C[3], alpha);
  // Razor central specular ridge
  p.line(tipX, cy, midX, cy - hw, WHITE, alpha);
  p.line(tipX, cy, tailX, cy, WHITE, alpha);
  p.glow(midX, cy, 22, C[4], 0.52 * alpha);
  p.glow(tipX - 2, cy, 10, WHITE, 0.42 * alpha);
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[5], C[3]],
    haze: C[4]
  });
  const bits = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 4;
  const X_MAX = W_CANVAS - OX - 4;
  const Y_MIN = -OY + 4;
  const Y_MAX = H_CANVAS - OY - 4;

  const impactRays = Array.from({ length: 8 }, (_, i) => ({
    a: (i / 8) * TAU + R.range(-0.1, 0.1),
    len: R.range(16, 29)
  }));

  let t = 0;
  let launched = false;
  let hit = false;

  const spearX = (tt) => lerp(START_X + 6, 4, seg(tt, T_LAUNCH, T_HIT) * 0.65 + ease.inQuad(seg(tt, T_LAUNCH, T_HIT)) * 0.35);

  return {
    update(dt) {
      t += dt;

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 26, C[5], 0.72, 0.16);
        for (let i = 0; i < 8; i++) {
          const a = R.range(-1.3, 1.3);
          const sp = R.range(40, 105);
          ps.spawn(P.FLAKE, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.45), WHITE, R.range(0.6, 1.3));
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const sx = spearX(t);
        if (R.chance(85 * dt)) {
          ps.spawn(P.FLAKE, sx - R.range(10, 26), FLIGHT_Y + R.range(-4, 4), -R.range(25, 75), R.range(-20, 20), R.range(0.26, 0.56), R.chance(0.55) ? WHITE : C[6], R.range(0.6, 1.5));
        }
        if (R.chance(45 * dt)) {
          ps.spawn(P.STAR, sx - R.range(6, 22), FLIGHT_Y + R.range(-5, 5), -R.range(12, 30), R.range(-8, 8), R.range(0.18, 0.36), C[6], R.range(0.8, 1.8));
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 62, C[4], 0.92, 0.38);
        lights.add(0, FLIGHT_Y, 28, WHITE, 0.88, 0.1);

        // Crisp flying faceted ice splinters
        for (let i = 0; i < 28; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(72, 225);
          bits.add({
            kind: B.SHARD,
            x: R.range(-3, 3),
            y: FLIGHT_Y + R.range(-3, 3),
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 28,
            g: 0.72,
            drag: 0.48,
            bounce: 0.35,
            life: R.range(0.42, 0.74),
            a: R.range(0, TAU),
            va: R.range(-24, 24),
            s: R.range(1.8, 4.2),
            c: R.pick([WHITE, C[6], C[5]])
          });
        }
        for (let i = 0; i < 20; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(45, 165);
          ps.spawn(P.SPARK, 0, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp - 16, R.range(0.16, 0.42));
        }
        for (let i = 0; i < 18; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(25, 108);
          ps.spawn(P.FLAKE, Math.cos(a) * 4, FLIGHT_Y + Math.sin(a) * 4, Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.42, 0.75), R.chance(0.55) ? WHITE : C[6], R.range(0.8, 1.7));
        }
        for (let i = 0; i < 4; i++) {
          const a = R.range(0, TAU);
          ps.spawn(P.VAPOUR, Math.cos(a) * 5, FLIGHT_Y + Math.sin(a) * 5, Math.cos(a) * R.range(24, 58), Math.sin(a) * R.range(16, 36), R.range(0.32, 0.56), C[5], R.range(3.2, 4.8));
        }
        for (let i = 0; i < 5; i++) {
          ps.spawn(P.STAR, R.range(-16, 16), FLIGHT_Y + R.range(-16, 16), R.range(-10, 10), -R.range(4, 14), R.range(0.28, 0.56), WHITE, R.range(1.2, 2.5));
        }
      }

      ps.update(dt);
      bits.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.34) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
      for (let i = bits.list.length - 1; i >= 0; i--) {
        const b = bits.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          bits.list.splice(i, 1);
        } else if (t > DURATION - 0.34) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      // Cast muzzle crystallization ring
      if (t < T_LAUNCH + 0.16) {
        const intro = smooth(0, 0.06, t);
        const fade = t < T_LAUNCH ? intro : 1 - seg(t, T_LAUNCH, T_LAUNCH + 0.16);
        const r = lerp(4, 12, ease.outCubic(seg(t, 0, T_LAUNCH + 0.12)));
        drawMiniHex(p, START_X, FLIGHT_Y, r * 0.52, r, t * 5, C[5], fade * 0.9);
        if (t < T_LAUNCH) {
          const build = ease.outBack(seg(t, 0, T_LAUNCH), 1.8);
          drawHorizontalIceSpear(p, START_X + 8 * build, FLIGHT_Y, 22 * build, 4.5 * build, C, t > T_LAUNCH - 0.03, intro);
        }
        sparkle(p, START_X, FLIGHT_Y, 9 * fade, WHITE, C[5], 0.55 * fade);
      }

      // Flying razor ice spear
      if (t >= T_LAUNCH && t < T_HIT) {
        drawHorizontalIceSpear(p, spearX(t), FLIGHT_Y, 28, 5.2, C, false, 1);
      }

      // Impact frozen starburst + hexagonal frost ring + speed shards
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.08) {
          const fk = 1 - u / 0.08;
          p.circle(0, FLIGHT_Y, 14 * (0.7 + 0.3 * fk), C[4]);
          p.circle(0, FLIGHT_Y, 9.5, WHITE);
          flare(p, 0, FLIGHT_Y, 36 * fk + 10, 0.95, C);
        }
        const rk = u / 0.28;
        if (rk < 1) {
          const rad = 8 + 28 * ease.outCubic(rk);
          drawMiniHex(p, 0, FLIGHT_Y, rad, rad, rk * 1.4, rk < 0.25 ? WHITE : C[6], 1 - rk, 1);
          p.ring(0, FLIGHT_Y, rad * 0.72, Math.max(1, 2.4 * (1 - rk)), C[4], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad * 0.72 > 1 ? 0 : (1 - rk) * 0.85));
          for (const ray of impactRays) {
            const d0 = 6 + 15 * ease.outQuad(rk);
            const d1 = d0 + ray.len * (1 - rk * 0.7);
            const y0 = FLIGHT_Y + Math.sin(ray.a) * d0;
            const y1 = Math.min(1, FLIGHT_Y + Math.sin(ray.a) * d1);
            if (y0 > 1) continue;
            p.line(Math.cos(ray.a) * d0, y0, Math.cos(ray.a) * d1, y1, (v) => (v > 0.5 ? WHITE : C[5]), (1 - rk) * 0.92);
          }
        }
        if (u < 0.45) {
          p.glow(0, -2, 30, C[4], 0.34 * (1 - u / 0.45));
        }
      }

      bits.draw(p);
      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
