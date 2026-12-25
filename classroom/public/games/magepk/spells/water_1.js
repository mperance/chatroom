// 水系 1 阶 · 水弹术 (Water Bolt) — Tier 1 Glossy Hydro Projectile, Splash Crown & Bouncing Droplets
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  Rng,
  fit,
  flare,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  GRAVITY,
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
const T_HIT = 0.46;
const DURATION = 1.28;

const WATER_PAL = [
  "#081a3c",
  "#0d3272",
  "#1458b0",
  "#1e88dc",
  "#42bcf4",
  "#8ce4ff",
  "#d8f8ff",
  "#ffffff"
];

export const meta = {
  name: "Water Bolt",
  desc: "A lively tier-1 water spell: gathers a glossy specular hydro droplet that shoots right trailing beads of water, bursting on impact into a crisp splash crown, arcing water droplets and rising bubbles.",
  tags: ["water", "hydro", "splash", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: WATER_PAL,
    seed: 17
  }
};

function drawHydroBolt(p, bx, by, rad, isFlying, C, minX) {
  if (rad < 1) return;
  if (isFlying) {
    // Sleek glossy teardrop water tail clamped inside left border
    const tailLen = Math.min(34, Math.max(6, bx - minX - 4));
    for (let d = tailLen; d >= 2; d -= 2) {
      const u = d / tailLen;
      const r = Math.max(1.0, rad * (1 - u * 0.82));
      const sy = by + Math.sin(d * 0.35 - bx * 0.15) * (1.8 * u);
      p.circle(bx - d, sy, r + 0.8, C[1]);
      p.circle(bx - d, sy, r, u < 0.45 ? C[4] : C[3]);
    }
  }
  // Glossy translucent-looking water head with crisp top-left specular crescent
  p.circle(bx, by, rad + 1.1, C[0]);
  p.circle(bx, by, rad, C[2]);
  p.circle(bx - rad * 0.12, by - rad * 0.12, rad * 0.8, C[4]);
  p.circle(bx - rad * 0.25, by - rad * 0.28, rad * 0.45, C[6]);
  p.circle(bx - rad * 0.36, by - rad * 0.36, Math.max(1.2, rad * 0.24), WHITE);
  p.glow(bx, by, rad * 3.4, C[4], 0.48);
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

  // Arcing water droplets with real splash-on-floor physics
  const drops = [];
  const bubbles = [];
  const addDrop = (x, y, vx, vy, s) => drops.push({ x, y, vx, vy, s, life: 0.72, max: 0.72, bounced: false });

  let t = 0;
  let launched = false;
  let hit = false;

  const boltPos = (tt) => {
    const u = seg(tt, T_LAUNCH, T_HIT);
    const k = u * 0.65 + ease.inQuad(u) * 0.35;
    return [lerp(START_X, 0, k), FLIGHT_Y - Math.sin(u * Math.PI) * 6];
  };

  return {
    update(dt) {
      t += dt;

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 26, C[4], 0.68, 0.16);
        for (let i = 0; i < 6; i++) {
          addDrop(START_X, FLIGHT_Y, R.range(-40, 80), -R.range(30, 95), R.range(1.2, 2.2));
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const [bx, by] = boltPos(t);
        if (R.chance(65 * dt)) {
          addDrop(bx - R.range(4, 14), by + R.range(-4, 4), -R.range(18, 65), R.range(-45, 20), R.range(1.0, 2.0));
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 60, C[4], 0.88, 0.36);
        lights.add(0, FLIGHT_Y, 26, WHITE, 0.82, 0.09);

        // Rich arcing water droplets bursting radially
        for (let i = 0; i < 34; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(65, 220);
          addDrop(R.range(-4, 4), FLIGHT_Y + R.range(-4, 4), Math.cos(a) * sp, Math.sin(a) * sp - 42, R.range(1.2, 2.8));
        }
        // Rising glistening bubbles
        for (let i = 0; i < 10; i++) {
          bubbles.push({
            x: R.range(-16, 16),
            y: FLIGHT_Y + R.range(-12, 12),
            vx: R.range(-20, 20),
            vy: -R.range(24, 58),
            r: R.range(1.6, 3.8),
            life: R.range(0.45, 0.78),
            max: 0.78
          });
        }
        for (let i = 0; i < 8; i++) {
          const a = R.range(0, TAU);
          ps.spawn(P.VAPOUR, Math.cos(a) * 5, FLIGHT_Y + Math.sin(a) * 5, Math.cos(a) * R.range(24, 62), Math.sin(a) * R.range(14, 38), R.range(0.32, 0.58), C[6], R.range(3.2, 5.2));
        }
      }

      // Update droplets with mini floor bounce splash
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life -= dt;
        d.vy += GRAVITY * 0.88 * dt;
        d.vx -= d.vx * 0.8 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y >= 0 && d.vy > 0) {
          d.y = -0.5;
          if (!d.bounced && d.vy > 90) {
            d.bounced = true;
            d.vy = -d.vy * 0.34;
            d.vx *= 0.65;
            d.s *= 0.75;
          } else {
            d.life = 0;
          }
        }
        if (d.life <= 0 || d.x < X_MIN || d.x > X_MAX || d.y < Y_MIN || d.y > Y_MAX || t > DURATION - 0.12) {
          drops.splice(i, 1);
        }
      }

      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.life -= dt;
        b.x += (b.vx + Math.sin(t * 14 + i) * 12) * dt;
        b.y += b.vy * dt;
        b.vx *= 1 - 1.5 * dt;
        if (b.life <= 0 || b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || t > DURATION - 0.12) {
          bubbles.splice(i, 1);
        }
      }

      ps.update(dt);
      lights.update(dt);
      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.35) {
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

      // Cast hydro sphere forming
      if (t < T_LAUNCH) {
        const u = seg(t, 0, T_LAUNCH);
        const rad = lerp(2.2, 7.6, ease.outBack(u, 1.7));
        drawHydroBolt(p, START_X, FLIGHT_Y, rad * smooth(0, 0.04, t), false, C, X_MIN);
      }

      // Flying glossy hydro bolt
      if (t >= T_LAUNCH && t < T_HIT) {
        const [bx, by] = boltPos(t);
        drawHydroBolt(p, bx, by, 7.2, true, C, X_MIN);
      }

      // Impact splash crown & dual water rings
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.085) {
          const fk = 1 - u / 0.085;
          p.circle(0, FLIGHT_Y, 14 * fk + 5, C[4]);
          p.circle(0, FLIGHT_Y, 10, WHITE);
          flare(p, 0, FLIGHT_Y, 32 * fk + 8, 0.9, C);
        }
        const rk = u / 0.28;
        if (rk < 1) {
          const rad = 8 + 26 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1.2, 2.8 * (1 - rk)), rk < 0.28 ? WHITE : C[5], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad > 1 ? 0 : 1 - rk));
          // Organic splashing hydro crescents instead of mechanical spikes
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + (i % 2 ? 0.3 : -0.1);
            const a1 = a + 0.42;
            const rArc = rad + (i % 2 ? 4 : 2);
            p.arc(0, FLIGHT_Y, rArc, Math.max(1, 2.6 * (1 - rk)), a, a1, i % 2 === 0 ? WHITE : C[5], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rArc > 1 ? 0 : 1 - rk));
          }
        }
      }

      // Draw arcing water droplets (speed-stretched crisp teardrops)
      for (const d of drops) {
        const a = clamp(d.life / 0.25);
        const sp = Math.hypot(d.vx, d.vy) || 1;
        const ux = d.vx / sp;
        const uy = d.vy / sp;
        const len = Math.min(6, 1 + sp * 0.02);
        p.line(d.x - ux * len, d.y - uy * len, d.x, d.y, C[3], a);
        p.circle(d.x, d.y, Math.max(1, d.s * 0.65), C[5], a);
        p.px(d.x, d.y, WHITE);
      }

      // Draw rising glistening water bubbles
      for (const b of bubbles) {
        const a = clamp(b.life / 0.22);
        p.ring(b.x, b.y, b.r, 1, C[5], a);
        p.px(b.x - b.r * 0.4, b.y - b.r * 0.4, WHITE);
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
