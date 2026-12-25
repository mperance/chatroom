// 暗影 3 阶 · 深渊黑洞 (Abyssal Singularity) — Tier 3 Gravitational Black Hole, 3D Tilted Accretion Disk, Inward Matter Vortex, Void Lightning & Collapse Supernova
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  PF,
  Rng,
  fit,
  band,
  flare,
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

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const BH_Y = -108;
const SY = 0.20;

const T_OPEN = 0.38;     // Singularity opens & begins violent gravitational pull
const T_CRIT = 2.26;     // Critical inward compression flash
const T_COLLAPSE = 2.42; // Abyssal supernova detonation!
const DURATION = 3.70;

const SHADOW_PAL = [
  "#07020e",
  "#1c0834",
  "#421072",
  "#7a1ec0",
  "#ba3ef0",
  "#eb80ff",
  "#f9ccff",
  "#ffffff"
];
const VOID_BLACK = hex("#030106");
const MIASMA = hex("#240d38");

export const meta = {
  name: "Abyssal Singularity",
  desc: "Tier-3 shadow ultimate: a forbidden void sigil tears open an inky black gravitational singularity ringed by a tilted spinning magenta-violet accretion disk that violently pulls glowing matter, debris and void arcs inward before collapsing into an abyssal supernova.",
  tags: ["shadow", "dark", "black-hole", "singularity", "void", "ultimate", "magic", "aoe", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: SHADOW_PAL,
    seed: 88
  }
};

function zigzag(R, x0, y0, x1, y1, jag = 0.26, w = 1) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  let pts = [[x0, y0], [x1, y1]];
  let off = L * jag;
  while (pts.length < 2 + L / 6) {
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
  return pts;
}

function drawVoidArc(p, pts, k, C, thick = 1.6) {
  if (k <= 0.04) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    p.beam(ax, ay, bx, by, (thick + 1.4) * k, C[2]);
    p.beam(ax, ay, bx, by, thick * k, C[5]);
    p.line(ax, ay, bx, by, WHITE);
    if (i % 4 === 0) p.glow(ax, ay, 14, C[4], 0.3 * k);
  }
}

// Fast parametric tilted 3D accretion disk half (back = far half behind event horizon, front = near half wrapping in front!)
function drawAccretionHalf(p, cx, cy, rx, ry, tilt, spin, C, fade, back, hot) {
  if (rx < 4 || fade <= 0.02) return;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const rings = 7;
  for (let rIdx = 0; rIdx < rings; rIdx++) {
    const u = rIdx / (rings - 1);
    const rxi = rx * (0.48 + u * 0.56);
    const ryi = ry * (0.48 + u * 0.56);
    const segs = 44;
    const baseCol = hot ? WHITE : u < 0.25 ? C[6] : u < 0.55 ? C[5] : u < 0.8 ? C[4] : C[2];
    for (let i = 0; i < segs; i++) {
      const g0 = (i / segs) * TAU + spin * (1.35 - u * 0.5);
      const g1 = ((i + 1) / segs) * TAU + spin * (1.35 - u * 0.5);
      const midS = Math.sin((g0 + g1) * 0.5);
      if ((midS < 0) !== back) continue;
      // Spiral brightness bands across the spinning accretion disk
      const swirl = Math.sin(g0 * 3 + rIdx * 1.4);
      const col = swirl > 0.55 && u < 0.65 ? WHITE : swirl < -0.4 && u > 0.35 ? C[1] : baseCol;
      const lx0 = Math.cos(g0) * rxi;
      const ly0 = Math.sin(g0) * ryi;
      const lx1 = Math.cos(g1) * rxi;
      const ly1 = Math.sin(g1) * ryi;
      p.beam(
        cx + lx0 * ct - ly0 * st, cy + lx0 * st + ly0 * ct,
        cx + lx1 * ct - ly1 * st, cy + lx1 * st + ly1 * ct,
        u < 0.3 ? 2.8 : 2.0, col, fade
      );
    }
  }
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[4], C[2]],
    haze: C[3]
  });
  const lights = new Lights();

  const X_MIN = -OX + 6;
  const X_MAX = W_CANVAS - OX - 6;
  const Y_MIN = -OY + 6;
  const Y_MAX = H_CANVAS - OY - 5;

  // Spiraling trapped matter orbs being sucked violently into the event horizon
  const matter = Array.from({ length: 22 }, (_, i) => ({
    a0: (i / 22) * TAU + R.range(-0.2, 0.2),
    r0: R.range(78, 152),
    spd: R.range(2.6, 4.8),
    ph: R.next(),
    s: R.range(1.6, 3.6)
  }));

  // 8 jagged abyssal collapse bolts radiating on supernova detonation
  const collapseBolts = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * TAU + R.range(-0.15, 0.15);
    const L = R.range(92, 138);
    const ex = clamp(Math.cos(a) * L, X_MIN + 10, X_MAX - 10);
    const ey = clamp(BH_Y + Math.sin(a) * L, Y_MIN + 10, 0);
    return zigzag(R, 0, BH_Y, ex, ey, 0.26, 1);
  });

  let t = 0;
  let opened = false;
  let collapsed = false;

  const bhRadius = (tt) => {
    if (tt < T_OPEN) return 28 * ease.outBack(seg(tt, 0, T_OPEN), 1.3);
    if (tt < T_CRIT) return 28 + 6 * seg(tt, T_OPEN, T_CRIT) + Math.sin(tt * 24) * 1.4;
    if (tt < T_COLLAPSE) return lerp(34, 8, ease.inQuad(seg(tt, T_CRIT, T_COLLAPSE)));
    return 0;
  };

  function drawVoidSigil(p, near) {
    const fade = smooth(0, 0.2, t) * (1 - smooth(T_COLLAPSE + 0.12, DURATION - 0.2, t));
    if (fade <= 0.02) return;
    const hot = t >= T_COLLAPSE && t < T_COLLAPSE + 0.1;
    const rx = lerp(44, 144, ease.outCubic(seg(t, 0, T_OPEN + 0.3)));
    const ry = rx * SY;
    const spin = -t * 1.05;
    const keep = (a) => (Math.sin(a) >= 0) === near;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU + spin;
      if (!keep(a)) continue;
      p.dot(Math.cos(a) * rx, Math.sin(a) * ry, hot ? WHITE : near ? C[5] : C[3], fade);
      if (i % 3 === 0) p.dot(Math.cos(a) * (rx * 0.65), Math.sin(a) * (ry * 0.65), hot ? WHITE : near ? C[4] : C[2], fade * 0.9);
    }
  }

  return {
    update(dt) {
      t += dt;

      if (!opened && t >= T_OPEN) {
        opened = true;
        lights.add(0, BH_Y, 138, C[4], 0.9, 0.55);
      }

      // Phase 1 & 2: Violent gravitational pull sucking streaks, ground debris & dark smoke inward!
      if (t < T_COLLAPSE) {
        if (R.chance(125 * dt)) {
          const a = R.range(0, TAU);
          const dist = R.range(64, 152);
          const sx = clamp(Math.cos(a) * dist, X_MIN + 6, X_MAX - 6);
          const sy = clamp(BH_Y + Math.sin(a) * dist * 0.72, Y_MIN + 6, -2);
          const dx = -sx;
          const dy = BH_Y - sy;
          const l = Math.hypot(dx, dy) || 1;
          const sp = dist * 2.4;
          ps.spawn(P.STREAK, sx, sy, (dx / l) * sp, (dy / l) * sp, R.range(0.18, 0.36), R.chance(0.5) ? C[6] : C[4], 1.15);
        }
        if (R.chance(38 * dt)) {
          const gx = R.range(-128, 128);
          ps.spawn(P.MOTE, gx, -2, -gx * 1.4, -R.range(95, 195), R.range(0.32, 0.58), R.chance(0.5) ? C[5] : C[3], R.range(0.8, 1.4));
        }
        if (R.chance(24 * dt)) {
          const a = R.range(0, TAU);
          const dist = R.range(52, 108);
          const sx = Math.cos(a) * dist;
          const sy = clamp(BH_Y + Math.sin(a) * dist * 0.65, Y_MIN + 10, -8);
          ps.spawn(P.SMOKE, sx, sy, -sx * 1.1, (BH_Y - sy) * 1.1, R.range(0.4, 0.75), MIASMA, R.range(4.5, 8));
        }
      }

      // Phase 3: Abyssal Supernova Detonation!
      if (!collapsed && t >= T_COLLAPSE) {
        collapsed = true;
        lights.add(0, BH_Y, 178, C[4], 1.0, 0.8);
        lights.add(0, BH_Y, 88, WHITE, 0.98, 0.18);
        lights.add(0, -10, 138, C[3], 0.82, 0.55);

        for (let i = 0; i < 96; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(115, 355);
          ps.spawn(P.SPARK, R.range(-10, 10), BH_Y + R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.24, 0.72));
        }
        for (let i = 0; i < 42; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(55, 225);
          ps.spawn(P.MOTE, 0, BH_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.45, 0.95), R.chance(0.55) ? C[6] : C[4], R.range(0.9, 1.6));
        }
        for (let i = 0; i < 18; i++) {
          const a = R.range(0, TAU);
          ps.spawn(P.SMOKE, Math.cos(a) * 18, BH_Y + Math.sin(a) * 14, Math.cos(a) * R.range(48, 155), Math.sin(a) * R.range(32, 115), R.range(0.65, 1.15), MIASMA, R.range(6.5, 11), 0, PF.BIG);
        }
      }

      ps.update(dt);
      lights.update(dt);
      for (let i = ps.list.length - 1; i >= 0; i--) {
        const q = ps.list[i];
        if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.45) {
          q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      drawVoidSigil(p, false);

      // Far half of tilted 3D gravitational accretion disk (behind the black sphere!)
      if (t < T_COLLAPSE) {
        const r = bhRadius(t);
        const diskScale = ease.outCubic(seg(t, 0.06, T_OPEN + 0.25)) * (t < T_CRIT ? 1 : lerp(1, 0.35, seg(t, T_CRIT, T_COLLAPSE)));
        drawAccretionHalf(p, 0, BH_Y, 118 * diskScale, 32 * diskScale, -0.24, t * 4.2, C, smooth(0.04, 0.18, t), true, t >= T_CRIT + 0.06);
        // Gravitational lensing upper halo bending light over the black hole top!
        if (r > 6) {
          p.ring(0, BH_Y, r + 4.2, 2.2, C[5]);
          p.ring(0, BH_Y, r + 6.5, 1.6, C[3]);
          p.glow(0, BH_Y, r * 3.4, C[4], 0.52);
        }
      }

      // Collapse shockwave on floor (far half)
      const gk = (t - T_COLLAPSE) / 0.56;
      if (gk > 0 && gk < 0.88) {
        const gf = clamp((0.88 - gk) / 0.34);
        band(p, 0, 0, 20 + 148 * ease.outCubic(gk), SY, Math.max(2.4, 9.2 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16);
      }

      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      drawVoidSigil(p, true);

      // Active Black Hole Event Horizon + Near Accretion Disk + Spiraling Matter Orbs
      if (t < T_COLLAPSE) {
        const r = bhRadius(t);
        const intro = smooth(0, 0.16, t);
        const diskScale = ease.outCubic(seg(t, 0.06, T_OPEN + 0.25)) * (t < T_CRIT ? 1 : lerp(1, 0.35, seg(t, T_CRIT, T_COLLAPSE)));
        const hot = t >= T_CRIT + 0.06;

        // Trapped matter chunks spiraling inward into the void (faded in cleanly after t = 0)
        if (intro > 0.05 && t < T_CRIT + 0.08) {
          for (const m of matter) {
            const cyc = (t * 0.72 + m.ph) % 1;
            const dist = lerp(m.r0, r * 0.6, ease.inQuad(cyc));
            const ang = m.a0 + t * m.spd + cyc * 4.2;
            const mx = Math.cos(ang) * dist;
            const my = BH_Y + Math.sin(ang) * dist * 0.62;
            if (my > -4 || Math.abs(mx) > 168 || my < Y_MIN + 6) continue;
            p.circle(mx, my, m.s * (1 - cyc * 0.45) * intro, C[5], intro);
            if (intro > 0.25) p.px(mx, my, WHITE);
          }
        }

        // Solid pitch-black event horizon core with blazing white-magenta photon ring!
        if (r > 1.5) {
          p.circle(0, BH_Y, r + 2.5, hot ? WHITE : C[5]);
          p.circle(0, BH_Y, r + 1.0, WHITE);
          p.circle(0, BH_Y, r, hot ? WHITE : VOID_BLACK);
        }

        // Near half of 3D accretion disk sweeping cleanly IN FRONT OF the pitch-black sphere!
        drawAccretionHalf(p, 0, BH_Y, 118 * diskScale, 32 * diskScale, -0.24, t * 4.2, C, intro, false, hot);

        // Occasional jagged gravitational lightning arcing from ground up into the singularity
        if (t > T_OPEN && t < T_CRIT) {
          const rf = rng(o.seed, 77, Math.floor(t * 16));
          if (rf.chance(0.58)) {
            const gx = rf.range(-92, 92);
            drawVoidArc(p, zigzag(rf, gx, -2, rf.range(-14, 14), BH_Y + r, 0.26, 1), 0.85, C, 1.3);
          }
        }

        if (t >= T_CRIT) {
          const ck = seg(t, T_CRIT, T_COLLAPSE);
          flare(p, 0, BH_Y, 92 * ck + 16, 1.0, C);
        }
      }

      // Phase 3: Abyssal Supernova Detonation + 8 Void Rift Bolts + Black-Hearted Shock Dome!
      if (t >= T_COLLAPSE && t < T_COLLAPSE + 0.5) {
        const u = (t - T_COLLAPSE) / 0.5;
        if (u < 0.24) {
          const fk = 1 - u / 0.24;
          p.circle(0, BH_Y, 44 * fk + 14, C[4]);
          p.circle(0, BH_Y, 32 * fk + 8, C[6]);
          p.circle(0, BH_Y, 22 * fk + 5, u < 0.08 ? WHITE : VOID_BLACK);
          flare(p, 0, BH_Y, 132 * fk + 24, 1.0, C);
        }
        const fadeR = clamp((0.88 - u) / 0.36);
        if (fadeR > 0.04) {
          const rad = 20 + 84 * ease.outCubic(u);
          p.ring(0, BH_Y, rad, Math.max(2.2, 6.0 * (1 - u)), u < 0.22 ? WHITE : C[5], (v, ang) => (BH_Y + Math.sin(ang) * rad > 1 ? 0 : fadeR));
          p.ring(0, BH_Y, rad * 0.78, Math.max(1.6, 3.8 * (1 - u)), VOID_BLACK, (v, ang) => (BH_Y + Math.sin(ang) * rad * 0.78 > 1 ? 0 : fadeR * 0.92));
        }
        if (u < 0.55) {
          const bk = 1 - u / 0.55;
          for (const pts of collapseBolts) {
            drawVoidArc(p, pts, bk, C, u < 0.14 ? 2.1 : 1.3);
          }
        }
      }

      const gk = (t - T_COLLAPSE) / 0.56;
      if (gk > 0 && gk < 0.88) {
        const gf = clamp((0.88 - gk) / 0.34);
        band(p, 0, 0, 20 + 148 * ease.outCubic(gk), SY, Math.max(2.4, 9.2 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16);
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
