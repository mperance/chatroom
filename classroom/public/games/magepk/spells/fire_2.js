// 大火球术 (Great Fireball) — Tier 2 Charged Heavy Flame Orb, Twin-Tail Comet & Blazing Ground Blast
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Bits,
  Lights,
  Blazes,
  P,
  PF,
  B,
  Rng,
  fit,
  band,
  flare,
  sparkle,
  bolt,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  noise2,
  rand,
  TAU,
  WHITE,
  hex,
  mix,
  scale
} from "../pixelfx-core/index.js";

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 200;
const OY = 166;
const START_X = -154;
const START_Y = -62;
const IMPACT_Y = -16;
const SY = 0.24;

const T_LAUNCH = 0.46;
const T_HIT = 0.88;
const DURATION = 2.55;

const FIRE_PAL = [
  "#3d0d0a",
  "#851a12",
  "#c92817",
  "#f05218",
  "#ff8824",
  "#ffc438",
  "#ffe875",
  "#ffffff"
];
const OUTLINE = hex("#180f1a");
const SOOT = hex("#0f0b14");

export const meta = {
  name: "Great Fireball",
  desc: "A heavy tier-2 fireball: charges inside a spinning flame ring, blasts right as a massive churning twin-tail orb, and detonates into a blazing shockwave blast with flying rock chunks, burning brands, and scorched earth.",
  tags: ["fire", "fireball", "great", "projectile", "explosion", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: FIRE_PAL,
    stone: "#544864",
    seed: 23
  }
};

function drawRingFast(p, cx, cy, rx, ry, col, alpha = 1, tilt = 0) {
  const steps = Math.max(28, Math.ceil(Math.max(rx, ry) * 6));
  const ct = tilt ? Math.cos(tilt) : 1;
  const st = tilt ? Math.sin(tilt) : 0;
  for (let i = 0; i < steps; i++) {
    const g = (i / steps) * TAU;
    const lx = Math.cos(g) * rx;
    const ly = Math.sin(g) * ry;
    const x = cx + lx * ct - ly * st;
    const y = cy + lx * st + ly * ct;
    if (alpha >= 0.98) p.px(x, y, typeof col === "function" ? col(g) : col);
    else p.dot(x, y, typeof col === "function" ? col(g) : col, alpha);
  }
}

export function create(o) {
  const F = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const s0 = hex(o.stone || "#544864");
  const st = [scale(s0, 0.55), s0, mix(scale(s0, 1.35), WHITE, 0.12)];
  const dustCol = mix(s0, F[2], 0.2);

  let blazes;
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, F[6], F[4], F[2]],
    onLand: (x, y) => {
      if (t < DURATION - 1.0 && Math.abs(x) < 92) {
        blazes.add(x, y - 0.25, R.range(0.55, 0.95), R.range(0.45, 0.72));
      }
    }
  });
  blazes = new Blazes(ps);
  const rocks = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  const impactRays = Array.from({ length: 16 }, (_, i) => ({
    a: -Math.PI * (0.04 + (i / 15) * 0.92) + R.range(-0.05, 0.05),
    len: R.range(36, 76)
  }));

  // 7 glowing floor cracks radiating from the great fireball crater
  const cracks = Array.from({ length: 7 }, (_, i) => {
    const a = 0.1 + (i / 6) * (Math.PI - 0.2) + R.range(-0.09, 0.09);
    const L = R.range(42, 76) * (Math.abs(Math.sin(a)) > 0.65 ? 0.55 : 1);
    return {
      pts: bolt(R, 0, 0, Math.cos(a) * L, Math.sin(a) * L, { jag: 0.28, depth: 3 }).map(([x, z]) => [x, z * SY]),
      L
    };
  });

  let t = 0;
  let launched = false;
  let hit = false;
  let secondPop = false;

  const flightPos = (tt) => {
    const u = seg(tt, T_LAUNCH, T_HIT);
    const k = u * 0.65 + ease.inQuad(u) * 0.35;
    return [lerp(START_X, 0, k), lerp(START_Y, IMPACT_Y, k) - Math.sin(u * Math.PI) * 10];
  };

  function drawBurningOrb(p, cx, cy, rad, isFlying) {
    // Boiling solar plasma head
    const rOuter = rad + 2;
    p.shade(cx - rOuter - 2, cy - rOuter - 2, cx + rOuter + 2, cy + rOuter + 2, (x, y, out) => {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const stretch = isFlying ? 1 + 0.38 * Math.pow(Math.max(0, -Math.cos(ang)), 2) : 1;
      const wobble = 1.6 * noise2(Math.cos(ang) * 2.4 + t * 7, Math.sin(ang) * 2.4 - t * 6, o.seed);
      const rim = rad * stretch + wobble;
      if (d > rim) return;
      const swirl = noise2(dx * 0.16 - t * 8, dy * 0.16 + t * 5, o.seed + 9) * 0.25;
      const heat = 1 - d / rim + swirl + (isFlying && dx > 0 ? 0.14 : 0);
      out.c = heat > 0.72 ? WHITE : heat > 0.54 ? F[6] : heat > 0.36 ? F[5] : heat > 0.2 ? F[3] : F[1];
    });
    p.glow(cx, cy, rad * 3.1, F[4], 0.58);
    p.glow(cx, cy, rad * 1.3, WHITE, 0.42);
  }

  function drawScorch(p) {
    if (t < T_HIT) return;
    const age = t - T_HIT;
    const fade = 1 - smooth(DURATION - 0.85, DURATION - 0.12, t);
    if (fade <= 0.02) return;
    const rx = 56 * Math.min(1, age / 0.08);
    const ry = 6;
    for (let y = -1; y <= 3; y++) {
      for (let x = Math.floor(-rx); x <= Math.ceil(rx); x++) {
        const d = Math.hypot(x / rx, y / ry);
        if (d > 1) continue;
        const n = rand(x * 31 + y, o.seed + 5);
        const heat = Math.pow(clamp(1 - age / 1.35), 1.35) * (1.2 - d) - n * 0.32;
        if (heat > 0.07) {
          const ci = clamp(Math.floor(heat * 7), 1, 7);
          p.dot(x, y, F[ci], fade);
        } else {
          p.dot(x, y, SOOT, (1 - d * 0.7) * fade);
        }
      }
    }
    const hGlow = clamp(1 - age / 1.2) * fade;
    if (hGlow > 0.02) p.glow(0, 0, 48, F[3], 0.4 * hGlow);
    // Glowing radial magma floor cracks
    const grow = ease.outCubic(seg(t, T_HIT, T_HIT + 0.12));
    for (const c of cracks) {
      const n = Math.max(1, Math.round((c.pts.length - 1) * grow));
      for (let i = 0; i < n; i++) {
        const [x0, y0] = c.pts[i];
        const [x1, y1] = c.pts[i + 1];
        const d = Math.hypot(x0, y0 / SY) / c.L;
        const heat = clamp(1 - age / 1.35 - d * 0.4);
        if (heat <= 0.04) continue;
        p.line(x0, y0, x1, y1, heat > 0.72 ? WHITE : heat > 0.45 ? F[5] : F[3], fade * clamp(heat * 3));
      }
    }
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Charge gathering into flame ring
      if (t < T_LAUNCH && R.chance(55 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(26, 56);
        const sx = clamp(START_X + Math.cos(a) * dist, X_MIN + 4, X_MAX - 4);
        const sy = clamp(START_Y + Math.sin(a) * dist, Y_MIN + 4, Y_MAX - 4);
        ps.spawn(P.STREAK, sx, sy, (START_X - sx) * 3.1, (START_Y - sy) * 3.1, R.range(0.16, 0.3), R.chance(0.5) ? F[6] : F[4], 1.1);
      }

      // Launch burst
      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, START_Y, 54, F[5], 0.85, 0.25);
        for (let i = 0; i < 24; i++) {
          const a = R.range(-1.4, 1.4);
          const sp = R.range(60, 170);
          ps.spawn(P.SPARK, START_X, START_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.42));
        }
      }

      // Phase 2: Heavy blazing flight wake
      if (t >= T_LAUNCH && t < T_HIT) {
        const [bx, by] = flightPos(t);
        if (R.chance(120 * dt)) {
          ps.spawn(P.FIRE, bx - R.range(6, 18), by + R.range(-7, 7), -R.range(35, 95), R.range(-30, 22), R.range(0.24, 0.52), 0, R.range(4.5, 8), 0, R.chance(0.55) ? PF.SMOKES | PF.BIG : 0);
        }
        if (R.chance(85 * dt)) {
          ps.spawn(P.SPARK, bx - R.range(4, 14), by + R.range(-8, 8), -R.range(50, 150), R.range(-65, 55), R.range(0.18, 0.44));
        }
        if (R.chance(40 * dt)) {
          ps.spawn(P.EMBER, bx - R.range(6, 18), by + R.range(-7, 7), -R.range(20, 60), R.range(-35, 15), R.range(0.45, 0.85), F[4]);
        }
      }

      // Phase 3: Blazing Ground Impact Blast
      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, -32, 115, F[4], 1.0, 0.75);
        lights.add(0, -18, 56, WHITE, 0.95, 0.14);

        // Rolling multi-layer fire core & rising fireball column
        for (let i = 0; i < 36; i++) {
          const a = -Math.PI * R.range(0.02, 0.98);
          const sp = R.range(45, 185);
          ps.spawn(P.FIRE, R.range(-8, 8), IMPACT_Y + R.range(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp * 0.82 - 28, R.range(0.42, 0.92), 0, R.range(5.5, 10.5), 0, R.chance(0.52) ? PF.SMOKES | PF.BIG : 0);
        }
        for (let i = 0; i < 10; i++) {
          ps.spawn(P.FIRE, R.range(-9, 9), IMPACT_Y, R.range(-18, 18), -R.range(95, 185), R.range(0.55, 0.95), 0, R.range(6.5, 9.5), R.range(0, 0.1), PF.SMOKES | PF.BIG);
        }
        // Dark lit smoke billowing upward & outward dust surge
        for (let i = 0; i < 16; i++) {
          const a = R.range(-Math.PI, 0);
          ps.spawn(P.SMOKE, Math.cos(a) * 14, IMPACT_Y - R.range(4, 16), Math.cos(a) * R.range(18, 56), -R.range(28, 92), R.range(1.0, 1.55), 0, R.range(7, 11), R.range(0.1, 0.35), PF.BIG);
        }
        for (let i = 0; i < 16; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.SMOKE, dir * R.range(6, 18), -R.range(1, 5), dir * R.range(75, 165), -R.range(4, 16), R.range(0.75, 1.25), dustCol, R.range(5, 8.5), R.range(0, 0.06), PF.BIG);
        }
        // Sparks, embers, burning brands, and rock chunks
        for (let i = 0; i < 95; i++) {
          const a = -Math.PI * R.range(0.02, 0.98);
          const sp = R.range(110, 310);
          ps.spawn(P.SPARK, R.range(-6, 6), IMPACT_Y, Math.cos(a) * sp, Math.sin(a) * sp - 35, R.range(0.24, 0.72));
        }
        for (let i = 0; i < 32; i++) {
          const a = -Math.PI * R.range(0.05, 0.95);
          const sp = R.range(35, 130);
          ps.spawn(P.EMBER, R.range(-10, 10), IMPACT_Y, Math.cos(a) * sp, Math.sin(a) * sp - 55, R.range(0.75, 1.45), F[4]);
        }
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + R.range(-1.15, 1.15);
          const sp = R.range(120, 220);
          ps.spawn(P.BRAND, 0, IMPACT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.5, 0.95));
        }
        for (let i = 0; i < 16; i++) {
          const a = -Math.PI / 2 + R.range(-1.1, 1.1);
          const sp = R.range(110, 250);
          rocks.add({
            kind: B.CHUNK,
            x: R.range(-8, 8),
            y: -3,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            g: 1,
            drag: 0.35,
            bounce: 0.32,
            life: R.range(0.9, 1.45),
            a: R.range(0, TAU),
            va: R.range(-16, 16),
            s: R.int(1, 3)
          });
        }
      }

      if (!secondPop && t >= T_HIT + 0.15) {
        secondPop = true;
        lights.add(0, -44, 72, F[5], 0.7, 0.35);
        for (let i = 0; i < 14; i++) {
          const a = R.range(-Math.PI, 0);
          const sp = R.range(30, 115);
          ps.spawn(P.FIRE, R.range(-10, 10), -38, Math.cos(a) * sp, Math.sin(a) * sp - 35, R.range(0.4, 0.85), 0, R.range(5, 9), 0, PF.SMOKES | PF.BIG);
        }
      }

      rocks.update(dt);
      blazes.update(dt);
      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.45) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.06 - t));
        }
      }
      for (let i = rocks.list.length - 1; i >= 0; i--) {
        const b = rocks.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          rocks.list.splice(i, 1);
        } else if (t > DURATION - 0.45) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.06 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      drawScorch(p);
      ps.draw(p, "back");
      blazes.drawBack(p);
      // Far half of ground shockwave ring
      const k = (t - T_HIT) / 0.5;
      if (k > 0 && k < 1) {
        band(p, 0, 0, 10 + 96 * ease.outCubic(k), SY, Math.max(1.2, 4.5 * (1 - k)), 1.15 - k, [F[2], F[4], F[6], WHITE], (g) => Math.sin(g) < 0, k < 0.14);
      }
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      // Phase 1: Spinning flame ring + swelling heavy magma orb
      if (t < T_LAUNCH) {
        const u = seg(t, 0, T_LAUNCH);
        const rad = lerp(3, 13.5, ease.outBack(u, 1.5)) + Math.sin(t * 36) * 0.8;
        const ringR = lerp(28, 17, ease.inOutCubic(u));
        drawRingFast(p, START_X, START_Y, ringR * 0.55, ringR, (g) => (Math.sin(g * 3 + t * 14) > 0.5 ? WHITE : F[5]), 0.9 * smooth(0, 0.08, t), -0.15);
        drawBurningOrb(p, START_X, START_Y, rad, false);
        if (u > 0.72) {
          sparkle(p, START_X, START_Y, 18 * ((u - 0.72) / 0.28), WHITE, F[5], 0.8);
        }
      }

      // Muzzle blast ring right after launch
      if (t >= T_LAUNCH && t < T_LAUNCH + 0.24) {
        const mk = (t - T_LAUNCH) / 0.24;
        drawRingFast(p, START_X + 6, START_Y, 5 + 8 * mk, 12 + 22 * ease.outCubic(mk), mk < 0.35 ? WHITE : F[5], 1 - mk);
      }

      // Phase 2: Flying heavy twin-tail fireball
      if (t >= T_LAUNCH && t < T_HIT) {
        const [bx, by] = flightPos(t);
        // Twin counter-weaving fire ribbons trailing left
        const tailLen = 58;
        for (let s = 0; s < 2; s++) {
          let px = bx - 4;
          let py = by;
          for (let d = 4; d <= tailLen; d += 4) {
            const u = d / tailLen;
            const nx = bx - d;
            const ny = by + Math.sin(t * 28 - d * 0.18 + s * Math.PI) * (7.5 * Math.sin(u * Math.PI));
            p.beam(px, py, nx, ny, Math.max(1, 5.2 * (1 - u * 0.8)), u < 0.3 ? F[6] : u < 0.65 ? F[4] : F[2], 1 - u * 0.65);
            px = nx;
            py = ny;
          }
        }
        // Swept-back solar corona tongues peeling off the orb's nose + air pressure ring
        for (const side of [-1, 1]) {
          for (let j = 0; j < 2; j++) {
            const len = 18 + j * 9 + Math.sin(t * 40 + side * 2 + j) * 4;
            const sy = by + side * (11 + j * 3);
            p.beam(bx + 3, sy, bx - len, sy + side * (4 + j * 3), 2.5 - j * 0.6, j === 0 ? F[5] : F[3], 0.88);
          }
        }
        drawRingFast(p, bx + 5, by, 5, 16, F[6], 0.7);
        drawBurningOrb(p, bx, by, 14.5, true);
      }

      // Phase 3: Impact Hero Flash, Dual Shock Rings & Speed Rays
      if (t >= T_HIT) {
        const u = t - T_HIT;
        // Near half of ground shockwave
        const gk = u / 0.5;
        if (gk < 1) {
          band(p, 0, 0, 10 + 96 * ease.outCubic(gk), SY, Math.max(1.2, 4.5 * (1 - gk)), 1.15 - gk, [F[2], F[4], F[6], WHITE], (g) => Math.sin(g) >= 0, gk < 0.14);
        }
        // Hero flash dome
        if (u < 0.09) {
          const fk = 1 - u / 0.09;
          p.circle(0, IMPACT_Y, 34 * (0.75 + 0.25 * fk), F[2]);
          p.circle(0, IMPACT_Y, 28, F[5]);
          p.circle(0, IMPACT_Y, 20, WHITE);
          flare(p, 0, IMPACT_Y, 68 * fk + 16, 0.95, [F[3], F[5], WHITE]);
        }
        // Expanding air shockwave ring + radial blast rays
        const rk = u / 0.42;
        if (rk < 1) {
          const rad = 16 + 74 * ease.outCubic(rk);
          p.ring(0, IMPACT_Y, rad, Math.max(1, 3 * (1 - rk)), rk < 0.25 ? WHITE : F[5], (v, ang) => (IMPACT_Y + Math.sin(ang) * rad > 2 ? 0 : 1 - rk));
        }
        const rayK = u / 0.28;
        if (rayK < 1) {
          for (const ray of impactRays) {
            const d0 = 14 + 34 * ease.outQuad(rayK);
            const d1 = d0 + ray.len * (1 - rayK * 0.65);
            const y0 = IMPACT_Y + Math.sin(ray.a) * d0;
            const y1 = Math.min(0, IMPACT_Y + Math.sin(ray.a) * d1);
            if (y0 > 0) continue;
            p.line(Math.cos(ray.a) * d0, y0, Math.cos(ray.a) * d1, y1, (v) => (v > 0.6 ? WHITE : F[5]), (1 - rayK) * 0.92);
          }
        }
      }

      // Tumbling rock chunks
      for (const b of rocks.list) {
        const r = 0.8 + b.s * 0.7;
        const fade = clamp(b.life / 0.4);
        p.circle(b.x, b.y, r + 0.7, OUTLINE, fade);
        p.circle(b.x, b.y, r, b.s > 2 ? st[2] : st[1], fade);
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
