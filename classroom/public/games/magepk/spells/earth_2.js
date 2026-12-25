// 陨岩天降 (Meteor Boulder) — Tier 2 Magma-Veined Giant Sky Boulder Drop, Crater Shatter & Dust Wave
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
  band,
  flare,
  bolt,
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

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 176;
const OY = 166;
const START_X = -86;
const START_Y = -114;
const SY = 0.23;

const T_DROP = 0.42;
const T_HIT = 0.82;
const DURATION = 2.40;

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
  name: "Meteor Boulder",
  desc: "A heavy tier-2 earth spell: a magma-veined giant boulder materializes inside an overhead gravity seal, plunges diagonally trailing rock debris and golden wind streaks, and smashes into the floor to shatter into bouncing chunks, radial glowing fissures and billowing dust waves.",
  tags: ["earth", "stone", "boulder", "meteor", "impact", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: STONE_PAL,
    glow: GLOW_PAL,
    seed: 37
  }
};

function makeStoneShape(R, n = R.int(5, 7)) {
  const pts = [];
  const a0 = R.range(0, TAU);
  const squash = R.range(0.74, 1.0);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + R.range(-0.22, 0.22)) * TAU) / n;
    const r = R.range(0.78, 1.12);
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

function drawFacetRock(p, x, y, s, a, pts, S, alpha = 1, white = false, veinGlow = null) {
  const n = S.length;
  const top = n - 2;
  if (s < 1.5) {
    p.dot(x, y, S[top - 1], alpha);
    p.dot(x + 1, y, S[top - 3], alpha);
    return;
  }
  if (s < 2.6 && !veinGlow) {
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
      const fIdx = RFACE[j * 64 + i];
      const L = lit[fIdx];
      const edge = !at(i - 1, j) || !at(i + 1, j) || !at(i, j - 1) || !at(i, j + 1);
      // Glowing magma seams between facets on the giant meteor boulder
      const seam = veinGlow && !edge && ((i + 1 < N && RFACE[j * 64 + i + 1] !== fIdx) || (j + 1 < N && RFACE[(j + 1) * 64 + i] !== fIdx));
      if (seam) {
        p.dot(X, Y, veinGlow, alpha);
        continue;
      }
      let c = L > 0.55 ? S[top] : L > 0.15 ? S[top - 1] : L > -0.3 ? S[top - 2] : S[top - 3];
      if (edge) c = L > 0.3 ? S[top + 1] : L < -0.2 ? S[Math.max(1, top - 4)] : c;
      p.dot(X, Y, c, alpha);
    }
  }
}

function drawRingFast(p, cx, cy, rx, ry, col, alpha = 1) {
  if (alpha <= 0.02 || rx <= 1) return;
  const steps = Math.max(36, Math.ceil(Math.max(rx, ry) * 5));
  for (let i = 0; i < steps; i++) {
    const g = (i / steps) * TAU;
    const x = cx + Math.cos(g) * rx;
    const y = cy + Math.sin(g) * ry;
    const c = typeof col === "function" ? col(g) : col;
    if (alpha >= 0.98) p.px(x, y, c);
    else p.dot(x, y, c, alpha);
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

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  // Rugged 10-sided craggy meteor silhouette
  const giantPts = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * TAU + R.range(-0.18, 0.18);
    const r = (i % 2 === 0 ? R.range(0.92, 1.15) : R.range(0.72, 0.94));
    return [Math.cos(a) * r, Math.sin(a) * r * 0.9];
  });

  // 7 radial ground cracks radiating from the meteor impact crater
  const cracks = Array.from({ length: 7 }, (_, i) => {
    const a = 0.08 + (i / 6) * (Math.PI - 0.16) + R.range(-0.08, 0.08);
    const L = R.range(48, 88) * (Math.abs(Math.sin(a)) > 0.65 ? 0.56 : 1);
    return {
      pts: bolt(R, 0, 0, Math.cos(a) * L, Math.sin(a) * L, { jag: 0.28, depth: 3 }).map(([x, z]) => [x, z * SY]),
      L
    };
  });

  // 2 upturned floor slabs kicked up at the crater rim
  const craterSlabs = [-1, 1].map((sd) => ({
    sd,
    x: sd * 24,
    pts: [[-1.15, -0.35], [1.1, -0.4], [1.15, 0.36], [-1.05, 0.4]],
    s: 7.5,
    a: sd * 0.52
  }));

  const impactRays = Array.from({ length: 14 }, (_, i) => ({
    a: -Math.PI * (0.04 + (i / 13) * 0.92) + R.range(-0.05, 0.05),
    len: R.range(38, 74)
  }));

  let t = 0;
  let hit = false;

  const meteorPos = (tt) => {
    const u = seg(tt, T_DROP, T_HIT);
    const k = ease.inQuad(u);
    return [lerp(START_X, 0, k), lerp(START_Y, -12, k)];
  };

  return {
    update(dt) {
      t += dt;

      // Phase 1: Overhead rock chunks drawn into the coalescing meteor
      if (t < T_DROP && R.chance(60 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(28, 56);
        const sx = clamp(START_X + Math.cos(a) * dist, X_MIN + 4, X_MAX - 4);
        const sy = clamp(START_Y + Math.sin(a) * dist, Y_MIN + 4, -8);
        ps.spawn(P.STREAK, sx, sy, (START_X - sx) * 2.8, (START_Y - sy) * 2.8, R.range(0.16, 0.3), R.chance(0.55) ? G[3] : S[6], 1.1);
      }

      // Phase 2: Diagonal meteor plunge shedding gravel & golden embers
      if (t >= T_DROP && t < T_HIT) {
        const [mx, my] = meteorPos(t);
        if (R.chance(110 * dt)) {
          ps.spawn(P.GRIT, mx + R.range(-12, 12), my + R.range(-12, 12), R.range(-50, 20), R.range(-75, -15), R.range(0.35, 0.72), R.pick([S[7], S[6], S[5], S[4]]), R.chance(0.42) ? 2 : 1);
        }
        if (R.chance(65 * dt)) {
          ps.spawn(P.DUST, mx - R.range(6, 18), my - R.range(6, 18), R.range(-35, 10), -R.range(20, 60), R.range(0.38, 0.7), DUST1, R.range(4.2, 7.2));
        }
        if (R.chance(60 * dt)) {
          ps.spawn(P.SPARK, mx + R.range(-8, 8), my + R.range(-8, 8), R.range(-80, 35), -R.range(40, 120), R.range(0.18, 0.44));
        }
      }

      // Phase 3: Heavy ground impact shatter
      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, -24, 122, G[2], 0.96, 0.65);
        lights.add(0, -14, 58, WHITE, 0.95, 0.14);

        // Large & medium tumbling faceted boulder debris
        for (let i = 0; i < 24; i++) {
          const a = -Math.PI * R.range(0.06, 0.94);
          const sp = R.range(115, 290);
          bits.add({
            kind: B.CHUNK,
            x: R.range(-12, 12),
            y: -R.range(4, 14),
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 25,
            g: 1,
            drag: 0.34,
            bounce: 0.34,
            life: R.range(0.95, 1.48),
            a: R.range(0, TAU),
            va: R.range(-16, 16),
            s: R.range(2.2, 6.2),
            pts: makeStoneShape(R)
          });
        }
        // Dense gravel & golden shock sparks
        for (let i = 0; i < 65; i++) {
          const a = -Math.PI * R.range(0.03, 0.97);
          const sp = R.range(85, 310);
          ps.spawn(P.GRIT, R.range(-10, 10), -3, Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.65, 1.35), R.pick([S[7], S[6], S[5], S[4]]), R.chance(0.42) ? 2 : 1);
        }
        for (let i = 0; i < 42; i++) {
          const a = -Math.PI * R.range(0.04, 0.96);
          const sp = R.range(120, 320);
          ps.spawn(P.SPARK, R.range(-8, 8), -8, Math.cos(a) * sp, Math.sin(a) * sp - 28, R.range(0.2, 0.56));
        }
        // Billowing central dust column & horizontal sweeping dust waves
        for (let i = 0; i < 14; i++) {
          ps.spawn(P.SMOKE, R.range(-14, 14), -R.range(4, 18), R.range(-36, 36), -R.range(38, 102), R.range(0.95, 1.48), R.chance(0.5) ? DUST1 : DUST2, R.range(6.5, 11), R.range(0, 0.14), PF.BIG);
        }
        for (let i = 0; i < 16; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.SMOKE, dir * R.range(8, 22), -R.range(1, 5), dir * R.range(72, 172), -R.range(4, 18), R.range(0.75, 1.28), R.chance(0.5) ? DUST1 : DUST2, R.range(5, 8.8), R.range(0, 0.06), PF.BIG);
        }
      }

      bits.update(dt);
      for (const b of bits.list) {
        if (b.rest && !b.dusted) {
          b.dusted = true;
          ps.spawn(P.DUST, b.x, -1, R.sign() * R.range(10, 38), -R.range(2, 14), Math.min(R.range(0.3, 0.55), DURATION - 0.1 - t), DUST2, R.range(2.0, 3.6));
        }
      }
      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.45) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
      for (let i = bits.list.length - 1; i >= 0; i--) {
        const b = bits.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          bits.list.splice(i, 1);
        } else if (t > DURATION - 0.48) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.06 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      // Glowing radial crater cracks
      if (t >= T_HIT) {
        const age = t - T_HIT;
        const fade = 1 - smooth(DURATION - 0.78, DURATION - 0.12, t);
        const grow = ease.outCubic(seg(t, T_HIT, T_HIT + 0.12));
        if (fade > 0.02) {
          for (const c of cracks) {
            const n = Math.max(1, Math.round((c.pts.length - 1) * grow));
            for (let i = 0; i < n; i++) {
              const [x0, y0] = c.pts[i];
              const [x1, y1] = c.pts[i + 1];
              const d = Math.hypot(x0, y0 / SY) / c.L;
              const heat = clamp(1 - age / 1.35 - d * 0.35);
              p.line(x0, y0 + 1, x1, y1 + 1, S[0], fade);
              p.line(x0, y0, x1, y1, heat > 0.65 ? G[4] : heat > 0.35 ? G[3] : heat > 0.12 ? G[2] : S[2], fade);
            }
          }
          const hGlow = clamp(1 - age / 1.15) * fade;
          if (hGlow > 0.02) p.glow(0, -2, 54, G[2], 0.42 * hGlow);
        }
      }

      // Ground seismic ring (far half)
      const gk = (t - T_HIT) / 0.5;
      if (gk > 0 && gk < 0.88) {
        const gf = clamp((0.88 - gk) / 0.34);
        band(p, 0, 0, 14 + 104 * ease.outCubic(gk), SY, Math.max(2, 7.2 * (1 - gk)), gf, [S[3], G[1], G[2], G[3], G[4]], (g) => Math.sin(g) < 0, gk < 0.16);
      }

      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      const shakeX = t >= T_HIT && t < T_HIT + 0.3 ? Math.exp(-(t - T_HIT) * 12) * Math.sin((t - T_HIT) * 90) * 2.4 : 0;

      // Phase 1: Overhead gravity rune ring & giant magma-veined boulder coalescing
      if (t < T_DROP) {
        const u = seg(t, 0, T_DROP);
        const intro = smooth(0, 0.1, t);
        const s = lerp(5, 22, ease.outBack(u, 1.35));
        const ringR = lerp(38, 25, ease.inOutCubic(u));
        drawRingFast(p, START_X, START_Y - 12, ringR, ringR * 0.32, (g) => (Math.sin(g * 4 + t * 12) > 0.4 ? G[4] : G[2]), 0.88 * intro);
        drawFacetRock(p, START_X, START_Y + Math.sin(t * 34) * 1.4, s, t * 2.8, giantPts, S, intro, u > 0.9, G[3]);
        p.glow(START_X, START_Y, 44, G[2], 0.48 * u);
      }

      // Phase 2: Giant plummeting meteor boulder with solid clamped re-entry wake & fiery bow shock
      if (t >= T_DROP && t < T_HIT) {
        const [mx, my] = meteorPos(t);
        const dx = 0 - START_X;
        const dy = -12 - START_Y;
        const dl = Math.hypot(dx, dy) || 1;
        const ux = dx / dl;
        const uy = dy / dl;
        const nx = -uy;
        const ny = ux;
        const dropK = seg(t, T_DROP, T_DROP + 0.14);
        const maxSafeLen = Math.max(12, (my - (Y_MIN + 6)) / Math.max(0.2, uy));
        const wakeLen = Math.min(maxSafeLen, lerp(18, 58, dropK));
        const innerLen = Math.min(maxSafeLen * 0.85, wakeLen * 0.78);
        const tailX = mx - ux * wakeLen;
        const tailY = my - uy * wakeLen;
        p.tri(mx + nx * 18, my + ny * 18, mx - nx * 18, my - ny * 18, tailX, tailY, G[1]);
        p.tri(mx + nx * 11, my + ny * 11, mx - nx * 11, my - ny * 11, mx - ux * innerLen, my - uy * innerLen, G[2]);
        p.line(mx + nx * 20, my + ny * 20, tailX + nx * 5, tailY + ny * 5, G[3]);
        p.line(mx - nx * 20, my - ny * 20, tailX - nx * 5, tailY - ny * 5, G[3]);
        // Curved incandescent bow-shock arc ahead of the plunging meteor nose
        const noseAng = Math.atan2(uy, ux);
        p.arc(mx, my, 25, 2.6, noseAng - 0.85, noseAng + 0.85, G[4], 0.92);
        p.arc(mx, my, 27, 1.5, noseAng - 0.62, noseAng + 0.62, WHITE, 0.9);
        drawFacetRock(p, mx, my, 23, t * 7.5, giantPts, S, 1, false, G[3]);
        p.glow(mx, my, 56, G[2], 0.62);
      }

      // Phase 3: Crater impact flash, slabs & shockwaves
      if (t >= T_HIT) {
        const u = t - T_HIT;
        const gk = u / 0.5;
        if (gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 14 + 104 * ease.outCubic(gk), SY, Math.max(2, 7.2 * (1 - gk)), gf, [S[3], G[1], G[2], G[3], G[4]], (g) => Math.sin(g) >= 0, gk < 0.16);
        }
        // Upturned crater rim slabs sinking smoothly at the end
        const slabFade = 1 - smooth(DURATION - 0.65, DURATION - 0.14, t);
        if (slabFade > 0.02) {
          const pop = ease.outBack(clamp(u / 0.1), 1.9);
          for (const sl of craterSlabs) {
            drawFacetRock(p, sl.x + shakeX, -2 + (1 - slabFade) * 6, sl.s * Math.min(1, pop), sl.a * pop, sl.pts, S, slabFade, u < 0.045);
          }
        }
        if (u < 0.095) {
          const fk = 1 - u / 0.095;
          p.circle(0, -14, 34 * (0.75 + 0.25 * fk), G[1]);
          p.circle(0, -14, 24, G[3]);
          p.circle(0, -14, 16, WHITE);
          flare(p, 0, -14, 72 * fk + 18, 0.98, G);
        }
        const rk = u / 0.36;
        if (rk < 1) {
          const rad = 16 + 76 * ease.outCubic(rk);
          p.ring(0, -14, rad, Math.max(1.2, 3.2 * (1 - rk)), rk < 0.24 ? WHITE : G[3], (v, ang) => (-14 + Math.sin(ang) * rad > 2 ? 0 : 1 - rk));
          for (const ray of impactRays) {
            const d0 = 14 + 30 * ease.outQuad(rk);
            const d1 = d0 + ray.len * (1 - rk * 0.68);
            const y0 = -14 + Math.sin(ray.a) * d0;
            const y1 = Math.min(0, -14 + Math.sin(ray.a) * d1);
            if (y0 > 0) continue;
            p.line(Math.cos(ray.a) * d0, y0, Math.cos(ray.a) * d1, y1, (v) => (v > 0.55 ? WHITE : G[3]), (1 - rk) * 0.9);
          }
        }
      }

      for (const b of bits.list) {
        drawFacetRock(p, b.x, b.y, b.s, b.a, b.pts, S, clamp(b.life / 0.4));
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
