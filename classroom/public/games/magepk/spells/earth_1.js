// 飞石弹 (Rock Toss) — Tier 1 Spinning Faceted Boulder Projectile & Crunchy Shatter Impact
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
  flare,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  TAU,
  WHITE,
  hex,
  mix
} from "../pixelfx-core/index.js";

const W_CANVAS = 220;
const H_CANVAS = 120;
const OX = 160;
const OY = 88;
const START_X = -114;
const FLIGHT_Y = -28;

const T_LAUNCH = 0.16;
const T_HIT = 0.46;
const DURATION = 1.32;

const STONE_PAL = [
  "#140d0c",
  "#261916",
  "#3d2b22",
  "#5a4132",
  "#785a43",
  "#987555",
  "#c29e74",
  "#ecd8b2"
];
const GLOW_PAL = ["#4a170a", "#a83c14", "#ff8424", "#ffd06c", "#fff5d2"];

export const meta = {
  name: "Rock Toss",
  desc: "A punchy tier-1 earth spell: tears a jagged spinning rock chunk out of a dust puff, hurls it right trailing gravel and wind streaks, and smashes it into tumbling stone shards, flying grit and warm dust clouds.",
  tags: ["earth", "stone", "rock", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: STONE_PAL,
    glow: GLOW_PAL,
    seed: 29
  }
};

function makeStoneShape(R, n = R.int(5, 7)) {
  const pts = [];
  const a0 = R.range(0, TAU);
  const squash = R.range(0.72, 1.0);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + R.range(-0.24, 0.24)) * TAU) / n;
    const r = R.range(0.76, 1.12);
    pts.push([Math.cos(a) * r, Math.sin(a) * r * squash]);
  }
  return pts;
}

const LX = -0.6;
const LY = -0.8;
const inPoly = (V, x, y) => {
  let inside = false;
  for (let i = 0, j = V.length - 1; i < V.length; j = i++) {
    const [xi, yi] = V[i];
    const [xj, yj] = V[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const RMASK = new Uint8Array(64 * 64);
const RFACE = new Int8Array(64 * 64);

function drawFacetRock(p, x, y, s, a, pts, S, alpha = 1, white = false) {
  const n = S.length;
  const top = n - 2;
  if (s < 1.5) {
    p.dot(x, y, S[top - 1], alpha);
    p.dot(x + 1, y, S[top - 3], alpha);
    return;
  }
  if (s < 2.6) {
    const r = Math.round(s);
    p.circle(x, y, r + 0.7, S[0], alpha);
    p.circle(x, y, r, white ? WHITE : S[top - 2], alpha);
    p.dot(x - 0.8, y - 0.8, white ? WHITE : S[top], alpha);
    return;
  }
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const V = pts.map(([u, v]) => [(u * ca - v * sa) * s, (u * sa + v * ca) * s]);
  const ang = V.map(([vx, vy]) => Math.atan2(vy, vx));
  const lit = V.map(([ax, ay], i) => {
    const [bx, by] = V[(i + 1) % V.length];
    const ex = bx - ax;
    const ey = by - ay;
    const l = Math.hypot(ex, ey) || 1;
    let nx = ey / l;
    let ny = -ex / l;
    if (nx * (ax + bx) + ny * (ay + by) < 0) {
      nx = -nx;
      ny = -ny;
    }
    return nx * LX + ny * LY;
  });
  const rad = Math.ceil(s * 1.25);
  const X0 = Math.floor(x) - rad - 1;
  const Y0 = Math.floor(y) - rad - 1;
  const N = Math.min(62, 2 * rad + 3);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const dx = X0 + i + 0.5 - x;
      const dy = Y0 + j + 0.5 - y;
      const k = j * 64 + i;
      RMASK[k] = inPoly(V, dx, dy) ? 1 : 0;
      if (!RMASK[k]) continue;
      const g = Math.atan2(dy, dx);
      let f = 0;
      for (let q = 0; q < ang.length; q++) {
        const a0 = ang[q];
        const a1 = ang[(q + 1) % ang.length];
        let d = (g - a0) % TAU;
        let span = (a1 - a0) % TAU;
        if (d < 0) d += TAU;
        if (span < 0) span += TAU;
        if (d <= span) {
          f = q;
          break;
        }
      }
      RFACE[k] = f;
    }
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < N && j < N && RMASK[j * 64 + i] === 1;
  for (let j = -1; j <= N; j++) {
    for (let i = -1; i <= N; i++) {
      const X = X0 + i;
      const Y = Y0 + j;
      if (!at(i, j)) {
        if (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1)) p.dot(X, Y, S[0], alpha);
        continue;
      }
      if (white) {
        p.dot(X, Y, WHITE, alpha);
        continue;
      }
      const L = lit[RFACE[j * 64 + i]];
      const edge = !at(i - 1, j) || !at(i + 1, j) || !at(i, j - 1) || !at(i, j + 1);
      let c = L > 0.55 ? S[top] : L > 0.15 ? S[top - 1] : L > -0.3 ? S[top - 2] : S[top - 3];
      if (edge) c = L > 0.3 ? S[top + 1] : L < -0.2 ? S[Math.max(1, top - 4)] : c;
      p.dot(X, Y, c, alpha);
    }
  }
}

export function create(o) {
  const S = fit(o.palette, 8);
  const G = fit(o.glow || GLOW_PAL, 5);
  const R = new Rng(o.seed);
  const DUST1 = mix(S[6], hex("#988878"), 0.42);
  const DUST2 = mix(S[5], hex("#6c5e54"), 0.42);

  const ps = new Particles({ rng: R, ground: () => 0, sparks: [G[4], G[3], G[2], G[1]] });
  const bits = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 4;
  const X_MAX = W_CANVAS - OX - 4;
  const Y_MIN = -OY + 4;
  const Y_MAX = H_CANVAS - OY - 4;

  const mainRockPts = makeStoneShape(R, 7);
  const impactRays = Array.from({ length: 10 }, (_, i) => ({
    a: (i / 10) * TAU + R.range(-0.14, 0.14),
    len: R.range(16, 28)
  }));

  let t = 0;
  let lifted = false;
  let launched = false;
  let hit = false;

  const rockPos = (tt) => {
    const u = seg(tt, T_LAUNCH, T_HIT);
    const k = u * 0.65 + ease.inQuad(u) * 0.35;
    return [lerp(START_X, 0, k), FLIGHT_Y - Math.sin(u * Math.PI) * 8];
  };

  return {
    update(dt) {
      t += dt;

      if (!lifted && t >= 0.02) {
        lifted = true;
        for (let i = 0; i < 6; i++) {
          ps.spawn(P.DUST, START_X + R.range(-6, 6), -2, R.range(-30, 30), -R.range(12, 34), R.range(0.35, 0.6), DUST1, R.range(2.5, 4.5));
        }
        for (let i = 0; i < 10; i++) {
          ps.spawn(P.GRIT, START_X + R.range(-6, 6), -1, R.range(-35, 35), -R.range(45, 110), R.range(0.4, 0.72), R.pick([S[6], S[5], S[4]]), 1);
        }
      }

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 24, G[2], 0.58, 0.15);
        for (let i = 0; i < 8; i++) {
          const a = R.range(-1.1, 1.1);
          const sp = R.range(45, 115);
          ps.spawn(P.GRIT, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.28, 0.56), R.pick([S[7], S[5], S[4]]), 1);
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const [rx, ry] = rockPos(t);
        if (R.chance(85 * dt)) {
          ps.spawn(P.GRIT, rx - R.range(4, 12), ry + R.range(-5, 5), -R.range(25, 70), R.range(-35, 25), R.range(0.28, 0.58), R.pick([S[6], S[5], S[4]]), R.chance(0.35) ? 2 : 1);
        }
        if (R.chance(48 * dt)) {
          ps.spawn(P.DUST, rx - R.range(6, 14), ry + R.range(-4, 4), -R.range(20, 55), R.range(-12, 12), R.range(0.26, 0.48), DUST1, R.range(2.5, 4.4));
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 54, G[2], 0.85, 0.34);
        lights.add(0, FLIGHT_Y, 26, WHITE, 0.88, 0.09);

        // Crunchy shattered rock chunks bouncing & settling on floor
        for (let i = 0; i < 14; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(75, 210);
          bits.add({
            kind: B.CHUNK,
            x: R.range(-4, 4),
            y: FLIGHT_Y + R.range(-4, 4),
            vx: Math.cos(a) * sp + 15,
            vy: Math.sin(a) * sp - 42,
            g: 1,
            drag: 0.36,
            bounce: 0.35,
            life: R.range(0.55, 0.85),
            a: R.range(0, TAU),
            va: R.range(-18, 18),
            s: R.range(1.8, 4.2),
            pts: makeStoneShape(R)
          });
        }
        for (let i = 0; i < 34; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(75, 235);
          ps.spawn(P.GRIT, R.range(-4, 4), FLIGHT_Y + R.range(-4, 4), Math.cos(a) * sp, Math.sin(a) * sp - 30, R.range(0.4, 0.78), R.pick([S[7], S[6], S[5], S[4]]), R.chance(0.4) ? 2 : 1);
        }
        for (let i = 0; i < 16; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(90, 220);
          ps.spawn(P.SPARK, 0, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.14, 0.36));
        }
        for (let i = 0; i < 9; i++) {
          const a = R.range(0, TAU);
          ps.spawn(P.SMOKE, Math.cos(a) * 6, FLIGHT_Y + Math.sin(a) * 5, Math.cos(a) * R.range(24, 72), Math.sin(a) * R.range(16, 46) - 10, R.range(0.52, 0.82), R.chance(0.5) ? DUST1 : DUST2, R.range(4.2, 7.0), R.range(0, 0.08), PF.BIG);
        }
      }

      bits.update(dt);
      for (const b of bits.list) {
        if (b.rest && !b.dusted) {
          b.dusted = true;
          ps.spawn(P.DUST, b.x, -1, R.sign() * R.range(10, 32), -R.range(4, 14), Math.min(R.range(0.25, 0.45), DURATION - 0.08 - t), DUST2, R.range(1.8, 3.0));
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
      for (let i = bits.list.length - 1; i >= 0; i--) {
        const b = bits.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          bits.list.splice(i, 1);
        } else if (t > DURATION - 0.38) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.06 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      // Phase 1: Ripping rock up from earth & cocking back
      if (t < T_LAUNCH) {
        const u = seg(t, 0, T_LAUNCH);
        const y = lerp(-4, FLIGHT_Y, ease.outBack(u, 1.5));
        const s = lerp(3.5, 8.8, ease.outCubic(u));
        drawFacetRock(p, START_X, y, s, u * 4, mainRockPts, S, smooth(0, 0.04, t), u > 0.85);
        p.glow(START_X, y, 16, G[2], 0.38 * u);
      }

      // Phase 2: Fast spinning boulder projectile with crisp wind streaks (clamped cleanly inside frame)
      if (t >= T_LAUNCH && t < T_HIT) {
        const [rx, ry] = rockPos(t);
        const streakLen = lerp(8, 34, seg(t, T_LAUNCH, T_LAUNCH + 0.08));
        const xEnd1 = Math.max(X_MIN + 4, rx - streakLen);
        const xEnd2 = Math.max(X_MIN + 4, rx - streakLen * 1.15);
        p.line(rx - 4, ry - 7, xEnd1, ry - 4, S[6], 0.85);
        p.line(rx - 4, ry + 7, xEnd1, ry + 4, S[5], 0.85);
        p.line(rx - 6, ry, xEnd2, ry, G[3], 0.92);
        drawFacetRock(p, rx, ry, 9.2, t * 20, mainRockPts, S, 1);
        p.glow(rx, ry, 20, G[2], 0.36);
      }

      // Phase 3: Crunchy impact hero flash + ground-clipped seismic shock ring + speed lines
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.08) {
          const fk = 1 - u / 0.08;
          p.circle(0, FLIGHT_Y, 15 * (0.7 + 0.3 * fk), G[2]);
          p.circle(0, FLIGHT_Y, 10, WHITE);
          flare(p, 0, FLIGHT_Y, 34 * fk + 8, 0.92, G);
        }
        const rk = u / 0.25;
        if (rk < 1) {
          const rad = 8 + 27 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1, 2.8 * (1 - rk)), rk < 0.25 ? WHITE : G[3], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad > 1 ? 0 : 1 - rk));
          for (const ray of impactRays) {
            const d0 = 6 + 14 * ease.outQuad(rk);
            const d1 = d0 + ray.len * (1 - rk * 0.72);
            const y0 = FLIGHT_Y + Math.sin(ray.a) * d0;
            const y1 = Math.min(1, FLIGHT_Y + Math.sin(ray.a) * d1);
            if (y0 > 1) continue;
            p.line(Math.cos(ray.a) * d0, y0, Math.cos(ray.a) * d1, y1, (v) => (v > 0.55 ? WHITE : G[3]), (1 - rk) * 0.9);
          }
        }
      }

      for (const b of bits.list) {
        drawFacetRock(p, b.x, b.y, b.s, b.a, b.pts, S, clamp(b.life / 0.32));
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
