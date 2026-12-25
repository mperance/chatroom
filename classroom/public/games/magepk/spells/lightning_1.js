// 疾电弧 (Spark Bolt) — Tier 1 Instant High-Voltage Lightning Spear & Electric Overload Pop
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
  rng,
  TAU,
  WHITE,
  hex
} from "../pixelfx-core/index.js";

const W_CANVAS = 220;
const H_CANVAS = 120;
const OX = 160;
const OY = 88;
const START_X = -132;
const FLIGHT_Y = -30;

const T_SNAP = 0.13; // Instant discharge connects across the gap!
const T_DIE = 0.40;  // Main arc snaps & leaves crackling impact overload
const DURATION = 0.90;

const VOLT_PAL = [
  "#120934",
  "#281878",
  "#4830cc",
  "#5a66f4",
  "#58acff",
  "#a2e2ff",
  "#e6f9ff",
  "#ffffff"
];
const PLASMA = ["#ffffff", "#d0fbff", "#78f0ff", "#20b8f0"];
const OZONE = hex("#4c4c6a");

export const meta = {
  name: "Spark Bolt",
  desc: "A snappy tier-1 lightning spell: a crackling orb builds at the caster hand and snaps across as a jagged high-voltage bolt with wild micro-forks, overloading the impact point into a starburst of arcs, bouncing plasma sparks and ozone haze.",
  tags: ["lightning", "electric", "spark", "bolt", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: VOLT_PAL,
    sparks: PLASMA,
    seed: 22
  }
};

function zigzag(R, x0, y0, x1, y1, jag = 0.24, forks = 0.45, w = 1, depth = 0) {
  const out = { paths: [] };
  const L = Math.hypot(x1 - x0, y1 - y0);
  let pts = [[x0, y0], [x1, y1]];
  let off = L * jag;
  while (pts.length < 2 + L / 4) {
    const nxt = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const o = R.range(-off, off);
      nxt.push([(ax + bx) / 2 + (-(by - ay) / l) * o, (ay + by) / 2 + ((bx - ax) / l) * o], [bx, by]);
    }
    pts = nxt;
    off *= 0.52;
  }
  out.paths.push({ pts, w });
  if (depth < 1) {
    for (let i = 2; i < pts.length - 3; i++) {
      if (R.chance(forks / Math.max(4, pts.length / 5))) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[Math.min(pts.length - 1, i + 2)];
        const a = Math.atan2(by - ay, bx - ax) + R.sign() * R.range(0.45, 1.0);
        const l = R.range(10, 24);
        out.paths.push(...zigzag(R, ax, ay, ax + Math.cos(a) * l, ay + Math.sin(a) * l, jag * 1.1, 0, w * 0.55, depth + 1).paths);
      }
    }
  }
  return out;
}

function drawBoltQuick(p, b, k, C, thick = 1.6, hero = false) {
  if (k <= 0.04) return;
  for (const q of b.paths) {
    const trunk = q.w >= 1;
    for (let i = 0; i < q.pts.length - 1; i++) {
      const [ax, ay] = q.pts[i];
      const [bx, by] = q.pts[i + 1];
      if (trunk) {
        p.beam(ax, ay, bx, by, (thick + 1.4) * k, hero ? C[4] : C[2]);
        p.beam(ax, ay, bx, by, thick * k, hero ? WHITE : C[5]);
        p.line(ax, ay, bx, by, WHITE);
      } else if (k > 0.35) {
        p.line(ax, ay + 1, bx, by + 1, C[3]);
        p.line(ax, ay, bx, by, k > 0.65 ? C[6] : C[4]);
      }
      if (i % 3 === 0) {
        p.glow(ax, ay, trunk ? 14 : 7, C[4], (trunk ? 0.34 : 0.16) * k);
      }
    }
  }
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: o.sparks || PLASMA
  });
  const lights = new Lights();

  const X_MIN = -OX + 4;
  const X_MAX = W_CANVAS - OX - 4;
  const Y_MIN = -OY + 4;
  const Y_MAX = H_CANVAS - OY - 4;

  let t = 0;
  let snapped = false;
  let secondZap = false;

  return {
    update(dt) {
      t += dt;

      if (!snapped && t >= T_SNAP) {
        snapped = true;
        lights.add(START_X, FLIGHT_Y, 34, C[5], 0.78, 0.18);
        lights.add(0, FLIGHT_Y, 68, C[4], 0.95, 0.36);
        lights.add(0, FLIGHT_Y, 32, WHITE, 0.92, 0.1);

        // Sparks spraying along bolt & bursting at impact target
        for (let i = 0; i < 46; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(85, 245);
          ps.spawn(P.SPARK, R.range(-4, 4), FLIGHT_Y + R.range(-4, 4), Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.16, 0.48));
        }
        for (let i = 0; i < 14; i++) {
          const bx = R.range(START_X + 10, -8);
          ps.spawn(P.SPARK, bx, FLIGHT_Y + R.range(-6, 6), R.range(-40, 80), R.range(-75, 55), R.range(0.14, 0.34));
        }
        for (let i = 0; i < 14; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(35, 115);
          ps.spawn(P.MOTE, 0, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.28, 0.56), R.chance(0.55) ? C[6] : C[4], R.range(0.7, 1.3));
        }
        for (let i = 0; i < 6; i++) {
          ps.spawn(P.SMOKE, R.range(-6, 6), FLIGHT_Y + R.range(-5, 5), R.range(-24, 24), -R.range(12, 34), R.range(0.45, 0.72), OZONE, R.range(3.2, 5.2), R.range(0.05, 0.14));
        }
      }

      if (!secondZap && t >= T_SNAP + 0.13) {
        secondZap = true;
        lights.add(0, FLIGHT_Y, 44, C[5], 0.7, 0.2);
        for (let i = 0; i < 16; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(60, 170);
          ps.spawn(P.SPARK, 0, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.14, 0.36));
        }
      }

      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.3) {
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
      const f = Math.floor(t * 30 + 1e-4);

      // Phase 1: Snappy finger-tip charge orb & darting micro-arcs
      if (t < T_SNAP) {
        const k = seg(t, 0, T_SNAP);
        const intro = smooth(0, 0.04, t);
        const r = lerp(2.5, 7.5, ease.outBack(k, 1.7));
        p.circle(START_X, FLIGHT_Y, r + 1.5, C[3], intro);
        p.circle(START_X, FLIGHT_Y, r * 0.72, WHITE, intro);
        p.glow(START_X, FLIGHT_Y, 22, C[4], 0.55 * intro);
        const rf = rng(o.seed, 13, f);
        for (let i = 0; i < 3; i++) {
          const a = rf.range(0, TAU);
          const L = rf.range(8, 17);
          drawBoltQuick(p, zigzag(rf, START_X, FLIGHT_Y, START_X + Math.cos(a) * L, FLIGHT_Y + Math.sin(a) * L, 0.35, 0, 0.8, 1), 0.85 * intro, C, 0.9);
        }
      }

      // Phase 2: Main horizontal crackling bolt with flicker & fast travelling surge
      if (t >= T_SNAP && t < T_DIE) {
        const age = t - T_SNAP;
        const u = age / (T_DIE - T_SNAP);
        const flick = u < 0.14 ? 1.0 : u < 0.28 ? 0.52 : u < 0.52 ? 0.92 : Math.max(0, 1 - (u - 0.52) / 0.48);
        const rf = rng(o.seed, 37, Math.floor(t * 24));
        const b = zigzag(rf, START_X, FLIGHT_Y, 0, FLIGHT_Y, 0.15, 0.65, 1, 0);
        const hero = age < 0.065;
        drawBoltQuick(p, b, flick, C, hero ? 2.4 : 1.75, hero);

        // Twin quick secondary whip arcs racing along the channel during peak
        if (flick > 0.62) {
          const b2 = zigzag(rf, START_X + 6, FLIGHT_Y, 0, FLIGHT_Y, 0.24, 0.25, 0.7, 1);
          drawBoltQuick(p, b2, flick * 0.75, C, 0.95, false);
        }
        // Muzzle kick flash
        if (age < 0.12) {
          sparkle(p, START_X, FLIGHT_Y, 12 * (1 - age / 0.12), WHITE, C[5], 0.6);
        }
      }

      // Phase 3: Impact overload sphere, starburst flare & residual hopping target zaps
      if (t >= T_SNAP) {
        const u = t - T_SNAP;
        if (u < 0.09) {
          const fk = 1 - u / 0.09;
          p.circle(0, FLIGHT_Y, 16 * (0.72 + 0.28 * fk), C[3]);
          p.circle(0, FLIGHT_Y, 11, WHITE);
          flare(p, 0, FLIGHT_Y, 38 * fk + 10, 0.98, C);
        }
        const rk = u / 0.24;
        if (rk < 1) {
          const rad = 7 + 28 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1, 2.6 * (1 - rk)), rk < 0.28 ? WHITE : C[5], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad > 1 ? 0 : 1 - rk));
        }
        // Wild crackling plasma arcs whipping around the hit point & grounding horizontally along floor
        if (u < 0.48) {
          const fade = 1 - u / 0.48;
          const rz = rng(o.seed, 71, Math.floor(t * 20));
          const cnt = u < 0.24 ? 4 : 2;
          for (let i = 0; i < cnt; i++) {
            const a = rz.range(0, TAU);
            const len = rz.range(14, 29) * (0.55 + 0.45 * fade);
            const tx = clamp(Math.cos(a) * len, X_MIN + 6, X_MAX - 6);
            const ty = clamp(FLIGHT_Y + Math.sin(a) * len, Y_MIN + 6, 0);
            drawBoltQuick(p, zigzag(rz, 0, FLIGHT_Y, tx, ty, 0.34, 0.2, 0.85, 1), fade, C, 1.0);
          }
          // Grounding arc snapping down to floor & skidding along ground surface
          if (u < 0.34 && rz.chance(0.8)) {
            const gx = rz.range(-10, 10);
            drawBoltQuick(p, zigzag(rz, 0, FLIGHT_Y, gx, 0, 0.28, 0.2, 0.9, 1), fade, C, 1.2);
            drawBoltQuick(p, zigzag(rz, gx, -1, gx + rz.sign() * rz.range(14, 24), -1, 0.22, 0, 0.75, 1), fade * 0.85, C, 0.85);
            p.glow(gx, -2, 28, C[4], 0.45 * fade);
          }
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
