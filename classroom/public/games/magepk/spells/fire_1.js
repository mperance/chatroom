// 小火球术 (Small Fireball) — Tier 1 Agile Fire Bolt & Crisp Pop
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  PF,
  Rng,
  fit,
  flare,
  sparkle,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  noise2,
  TAU,
  WHITE,
  hex,
  mix
} from "../pixelfx-core/index.js";

const W_CANVAS = 220;
const H_CANVAS = 120;
const OX = 160;
const OY = 88;
const START_X = -132;
const FLIGHT_Y = -30;
const T_LAUNCH = 0.10;
const T_HIT = 0.44;
const DURATION = 1.30;

const FIRE_PAL = [
  "#3d0f0d",
  "#8a1c14",
  "#cc2b18",
  "#f25c19",
  "#ff8e29",
  "#ffc83d",
  "#ffe878",
  "#ffffff"
];

export const meta = {
  name: "Small Fireball",
  desc: "A brisk tier-1 fireball: ignites with a crisp spark at the caster hand, streaks right as a compact white-hot comet trailing embers, and pops into a lively burst of flame and sparks.",
  tags: ["fire", "fireball", "small", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: FIRE_PAL,
    seed: 11
  }
};

export function create(o) {
  const F = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const smokeCol = mix(hex("#453d4f"), F[1], 0.25);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, F[6], F[4], F[2]]
  });
  const lights = new Lights();

  const X_MIN = -OX + 4;
  const X_MAX = W_CANVAS - OX - 4;
  const Y_MIN = -OY + 4;
  const Y_MAX = H_CANVAS - OY - 4;

  // Starburst impact petals (sharp comic-pixel punch!)
  const impactRays = Array.from({ length: 10 }, (_, i) => ({
    a: (i / 10) * TAU + R.range(-0.14, 0.14),
    len: R.range(16, 30)
  }));

  let t = 0;
  let launched = false;
  let hit = false;

  const ballX = (tt) => lerp(START_X, 0, ease.inQuad(seg(tt, T_LAUNCH, T_HIT)) * 0.3 + seg(tt, T_LAUNCH, T_HIT) * 0.7);
  const ballY = (tt) => FLIGHT_Y + Math.sin(seg(tt, T_LAUNCH, T_HIT) * Math.PI) * -4;

  function drawFireBolt(p, bx, by) {
    // Sleek fiery teardrop tail streaming left behind the head
    const tailLen = 30 + Math.sin(t * 44) * 3.5;
    for (let dx = 0; dx <= tailLen; dx += 1.4) {
      const u = dx / tailLen;
      const sway = Math.sin(t * 38 - dx * 0.28) * (2.2 * u);
      const r = Math.max(0.8, 5.8 * (1 - u * 0.88));
      const col = u < 0.22 ? F[6] : u < 0.5 ? F[4] : u < 0.78 ? F[3] : F[1];
      p.circle(bx - dx, by + sway, r, col, 1 - u * 0.52);
    }
    // Licking corona flame tongues peeling back off the nose
    for (const side of [-1, 1]) {
      const lick = 11 + Math.sin(t * 48 + side * 2) * 2.5;
      p.line(bx + 2, by + side * 4.5, bx - lick, by + side * (6.2 + Math.sin(t * 34 + side) * 1.4), (u) => (u < 0.4 ? F[6] : F[3]), (u) => 1 - u * 0.75);
    }
    // Churning white-hot comet head
    p.circle(bx, by, 6.6, F[2]);
    p.circle(bx + 0.5, by, 5.2, F[4]);
    p.circle(bx + 1.2, by, 3.8, F[6]);
    p.circle(bx + 1.8, by, 2.4, WHITE);

    // Tight warm light halo
    p.glow(bx, by, 28, F[4], 0.58);
    p.glow(bx + 1, by, 11, WHITE, 0.45);
    p.glowLine(bx - 4, by, bx - 28, by, 9, F[3], 0.28);
  }

  return {
    update(dt) {
      t += dt;

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 26, F[5], 0.7, 0.16);
        for (let i = 0; i < 10; i++) {
          const a = R.range(-1.2, 1.2);
          const sp = R.range(45, 110);
          ps.spawn(P.SPARK, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.12, 0.26));
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const bx = ballX(t);
        const by = ballY(t);
        if (R.chance(75 * dt)) {
          ps.spawn(P.FIRE, bx - R.range(3, 10), by + R.range(-2.5, 2.5), -R.range(25, 70), R.range(-22, 16), R.range(0.14, 0.3), 0, R.range(2.2, 4.2), 0, R.chance(0.4) ? PF.SMOKES : 0);
        }
        if (R.chance(55 * dt)) {
          ps.spawn(P.SPARK, bx - R.range(2, 8), by + R.range(-3, 3), -R.range(40, 110), R.range(-45, 35), R.range(0.14, 0.32));
        }
        if (R.chance(30 * dt)) {
          ps.spawn(P.EMBER, bx - R.range(4, 12), by + R.range(-3, 3), -R.range(15, 45), R.range(-25, 15), R.range(0.3, 0.55), F[4]);
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 58, F[4], 0.9, 0.36);
        lights.add(0, FLIGHT_Y, 26, WHITE, 0.85, 0.09);

        // Crisp radial fire pop
        for (let i = 0; i < 16; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(35, 115);
          ps.spawn(P.FIRE, Math.cos(a) * 3, FLIGHT_Y + Math.sin(a) * 3, Math.cos(a) * sp, Math.sin(a) * sp - 18, R.range(0.24, 0.52), 0, R.range(3.5, 6.5), 0, R.chance(0.5) ? PF.SMOKES : 0);
        }
        for (let i = 0; i < 42; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(70, 210);
          ps.spawn(P.SPARK, R.range(-3, 3), FLIGHT_Y + R.range(-3, 3), Math.cos(a) * sp, Math.sin(a) * sp - 25, R.range(0.16, 0.45));
        }
        for (let i = 0; i < 14; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(25, 85);
          ps.spawn(P.EMBER, Math.cos(a) * 5, FLIGHT_Y + Math.sin(a) * 5, Math.cos(a) * sp, Math.sin(a) * sp - 35, R.range(0.4, 0.78), F[4]);
        }
        for (let i = 0; i < 7; i++) {
          const a = R.range(-Math.PI, 0);
          ps.spawn(P.SMOKE, Math.cos(a) * 6, FLIGHT_Y + Math.sin(a) * 5, Math.cos(a) * R.range(12, 36), -R.range(18, 46), R.range(0.55, 0.85), smokeCol, R.range(4, 6.5), R.range(0.05, 0.16));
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

      // Muzzle ignition spark at caster hand
      if (t < T_LAUNCH + 0.12) {
        const u = seg(t, 0, T_LAUNCH);
        const fade = t < T_LAUNCH ? u : 1 - seg(t, T_LAUNCH, T_LAUNCH + 0.12);
        const r = lerp(2, 7.5, ease.outBack(u, 1.8)) * (t < T_LAUNCH ? 1 : fade);
        p.circle(START_X, FLIGHT_Y, r + 1.5, F[3], fade);
        p.circle(START_X, FLIGHT_Y, r * 0.65, WHITE, fade);
        sparkle(p, START_X, FLIGHT_Y, 10 * fade + 2, WHITE, F[5], 0.65 * fade);
      }

      // Flying firebolt
      if (t >= T_LAUNCH && t < T_HIT) {
        drawFireBolt(p, ballX(t), ballY(t));
      }

      // Crisp impact hero flash + shock ring + speed rays
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.075) {
          const fk = 1 - u / 0.075;
          p.circle(0, FLIGHT_Y, 16 * (0.7 + 0.3 * fk), F[3]);
          p.circle(0, FLIGHT_Y, 12.5, F[6]);
          p.circle(0, FLIGHT_Y, 9, WHITE);
          flare(p, 0, FLIGHT_Y, 34 * fk + 8, 0.9, [F[3], F[5], WHITE]);
        }
        const rk = u / 0.26;
        if (rk < 1) {
          const rad = 8 + 32 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1, 2.8 * (1 - rk)), rk < 0.28 ? WHITE : F[5], 1 - rk);
          p.ring(0, FLIGHT_Y, Math.max(4, rad * 0.65), Math.max(1, 2.2 * (1 - rk)), F[3], (1 - rk) * 0.85);
          for (const ray of impactRays) {
            const d0 = 6 + 15 * ease.outQuad(rk);
            const d1 = d0 + ray.len * (1 - rk * 0.72);
            p.line(
              Math.cos(ray.a) * d0,
              FLIGHT_Y + Math.sin(ray.a) * d0,
              Math.cos(ray.a) * d1,
              FLIGHT_Y + Math.sin(ray.a) * d1,
              (v) => (v > 0.6 ? WHITE : F[5]),
              (1 - rk) * 0.9
            );
          }
        }
        // Subtle floor light reflection underneath the air pop
        if (u < 0.45) {
          p.glow(0, -2, 32, F[4], 0.35 * (1 - u / 0.45));
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
