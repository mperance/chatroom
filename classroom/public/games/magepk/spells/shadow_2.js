// 暗影 2 阶 · 虚空魔爪 (Void Claws) — Tier 2 Twin Cross-Rending Shadow Claw Gashes, Space Rift & Dark Miasma Burst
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
  TAU,
  WHITE,
  hex
} from "../pixelfx-core/index.js";

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 150;
const OY = 168;
const CENTER_Y = -62;
const SY = 0.22;

const T_CLAW1 = 0.36;   // First 3-finger savage shadow claw slashes down-right
const T_CLAW2 = 0.72;   // Second counter 3-finger claw tears down-left -> X-rift bursts!
const T_RIFT_END = 1.48;
const DURATION = 2.28;

const SHADOW_PAL = [
  "#080310",
  "#1d0935",
  "#42126e",
  "#7a1fb8",
  "#b83ee8",
  "#e67cff",
  "#f8c8ff",
  "#ffffff"
];
const VOID_BLACK = hex("#06020b");
const MIASMA = hex("#260f3a");

export const meta = {
  name: "Void Claws",
  desc: "A brutal tier-2 shadow spell: dark mist pools under the target before two massive triple-bladed void claws cross-rend the air in rapid succession, tearing open a crackling magenta-black spatial rift that bursts into dark miasma and sparks.",
  tags: ["shadow", "dark", "claw", "slash", "void", "rift", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: SHADOW_PAL,
    seed: 68
  }
};

// Curved savage shadow claw gash: 3 separate full-path passes so black core NEVER segments into zipper beads!
function drawClawGash(p, x0, y0, x1, y1, bow, maxW, prog, fade, C, hero) {
  if (prog <= 0.02 || fade <= 0.02) return;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dl = Math.hypot(dx, dy) || 1;
  const nx = -dy / dl;
  const ny = dx / dl;
  const segs = 18;
  const steps = Math.max(1, Math.floor(segs * prog));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / segs;
    pts.push([
      lerp(x0, x1, u) + nx * Math.sin(u * Math.PI) * bow,
      Math.min(1, lerp(y0, y1, u) + ny * Math.sin(u * Math.PI) * bow),
      Math.max(1, maxW * Math.sin(u * Math.PI) * (0.45 + 0.55 * fade))
    ]);
  }
  // Pass 1: Continuous outer vivid magenta-violet aura
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay, wa] = pts[i];
    const [bx, by, wb] = pts[i + 1];
    const w = (wa + wb) * 0.5;
    p.beam(ax, ay, bx, by, w + 3.6, hero ? WHITE : C[4], fade);
    if (i % 4 === 0) p.glow(ax, ay, 18, C[4], 0.34 * fade);
  }
  // Pass 2: Continuous bright inner neon edge
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay, wa] = pts[i];
    const [bx, by, wb] = pts[i + 1];
    const w = (wa + wb) * 0.5;
    p.beam(ax, ay, bx, by, w + 1.4, hero ? WHITE : C[6], fade);
  }
  // Pass 3: Continuous sleek inky-black void core!
  if (!hero) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, wa] = pts[i];
      const [bx, by, wb] = pts[i + 1];
      const w = (wa + wb) * 0.5;
      if (w > 1.6) p.beam(ax, ay, bx, by, w * 0.65, VOID_BLACK, fade);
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

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  // Two savage 3-finger cross-slashing shadow claw sets
  const clawSets = [
    {
      at: T_CLAW1,
      hit: false,
      marks: [
        { x0: -68, y0: CENTER_Y - 56, x1: 54, y1: CENTER_Y + 40, bow: -14, w: 6.5 },
        { x0: -52, y0: CENTER_Y - 68, x1: 72, y1: CENTER_Y + 32, bow: -18, w: 9.0 },
        { x0: -78, y0: CENTER_Y - 36, x1: 40, y1: CENTER_Y + 54, bow: -10, w: 5.8 }
      ]
    },
    {
      at: T_CLAW2,
      hit: false,
      marks: [
        { x0: 68, y0: CENTER_Y - 56, x1: -54, y1: CENTER_Y + 40, bow: 14, w: 7.0 },
        { x0: 52, y0: CENTER_Y - 68, x1: -72, y1: CENTER_Y + 32, bow: 18, w: 9.8 },
        { x0: 78, y0: CENTER_Y - 36, x1: -40, y1: CENTER_Y + 54, bow: 10, w: 6.2 }
      ]
    }
  ];

  let t = 0;
  let riftBurst = false;

  return {
    update(dt) {
      t += dt;

      // Phase 1: Dark miasma & shadow streaks gathering into center
      if (t < T_CLAW1 && R.chance(70 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(42, 92);
        const sx = Math.cos(a) * dist;
        const sy = clamp(CENTER_Y + Math.sin(a) * dist * 0.65, Y_MIN + 6, -4);
        ps.spawn(P.STREAK, sx, sy, -sx * 2.8, (CENTER_Y - sy) * 2.8, R.range(0.14, 0.28), R.chance(0.5) ? C[5] : C[3], 1.15);
      }

      // Trigger claw slash bursts
      for (const cs of clawSets) {
        if (!cs.hit && t >= cs.at) {
          cs.hit = true;
          lights.add(0, CENTER_Y, 108, C[4], 0.94, 0.42);
          lights.add(0, CENTER_Y, 46, WHITE, 0.88, 0.1);
          for (let i = 0; i < 42; i++) {
            const a = R.range(0, TAU);
            const sp = R.range(95, 285);
            ps.spawn(P.SPARK, R.range(-18, 18), CENTER_Y + R.range(-18, 18), Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.18, 0.54));
          }
          for (let i = 0; i < 10; i++) {
            const a = R.range(0, TAU);
            ps.spawn(P.SMOKE, Math.cos(a) * 14, CENTER_Y + Math.sin(a) * 12, Math.cos(a) * R.range(28, 86), Math.sin(a) * R.range(18, 54) - 12, R.range(0.65, 1.15), MIASMA, R.range(5.5, 9.5), 0, PF.BIG);
          }
        }
      }

      // Final spatial rift shatter
      if (!riftBurst && t >= T_RIFT_END) {
        riftBurst = true;
        lights.add(0, CENTER_Y, 118, C[4], 0.95, 0.48);
        lights.add(0, CENTER_Y, 52, WHITE, 0.9, 0.12);
        for (let i = 0; i < 48; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(85, 260);
          ps.spawn(P.SPARK, R.range(-10, 10), CENTER_Y + R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.22, 0.58));
        }
        for (let i = 0; i < 24; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(45, 165);
          ps.spawn(P.MOTE, 0, CENTER_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.38, 0.72), R.chance(0.5) ? C[6] : C[4], R.range(0.8, 1.4));
        }
      }

      ps.update(dt);
      lights.update(dt);
      for (let i = ps.list.length - 1; i >= 0; i--) {
        const q = ps.list[i];
        if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.42) {
          q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      // Solid shrinking dark shadow pool (shrinks cleanly — zero Bayer checkerboard!)
      const poolGrow = ease.outCubic(seg(t, 0, T_CLAW2 + 0.15));
      const poolShrink = 1 - ease.inQuad(seg(t, T_RIFT_END + 0.08, DURATION - 0.14));
      const rx = lerp(0, 94, poolGrow) * poolShrink;
      if (rx > 4) {
        p.ellipse(0, 1, rx, rx * SY, VOID_BLACK);
        band(p, 0, 1, rx, SY, Math.max(1.6, 3.6 * poolShrink), 0.9, C, (g) => Math.sin(g) < 0, false);
        p.glow(0, -2, rx * 0.85, C[3], 0.34 * poolShrink);
      }
      // Shockwaves on claw hits & rift burst (far half)
      for (const t0 of [T_CLAW1, T_CLAW2, T_RIFT_END]) {
        const gk = (t - t0) / 0.44;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 14 + 98 * ease.outCubic(gk), SY, Math.max(2, 6.2 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.14);
        }
      }
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      const poolGrow = ease.outCubic(seg(t, 0, T_CLAW2 + 0.15));
      const poolShrink = 1 - ease.inQuad(seg(t, T_RIFT_END + 0.08, DURATION - 0.14));
      const rx = lerp(0, 94, poolGrow) * poolShrink;
      if (rx > 4) {
        band(p, 0, 1, rx, SY, Math.max(1.6, 3.6 * poolShrink), 0.9, C, (g) => Math.sin(g) >= 0, false);
      }

      // Draw both sets of savage shadow claw gashes lingering as glowing dark spatial scars!
      for (const cs of clawSets) {
        if (t < cs.at || t > T_RIFT_END + 0.14) continue;
        const prog = ease.outCubic(seg(t, cs.at, cs.at + 0.11));
        const fade = t < T_RIFT_END - 0.05 ? 1 - 0.2 * seg(t, cs.at + 0.25, T_RIFT_END - 0.05) : 1 - seg(t, T_RIFT_END - 0.05, T_RIFT_END + 0.14);
        const hero = t < cs.at + 0.055 || (t >= T_RIFT_END - 0.04 && t < T_RIFT_END + 0.04);
        for (const m of cs.marks) {
          drawClawGash(p, m.x0, m.y0, m.x1, m.y1, m.bow, m.w, prog, fade, C, hero);
        }
        if (t < cs.at + 0.1) {
          flare(p, 0, CENTER_Y, 64 * (1 - (t - cs.at) / 0.1) + 12, 0.95, C);
        }
      }

      // Central spatial rift shatter flash & dark ring
      if (t >= T_RIFT_END && t < T_RIFT_END + 0.36) {
        const u = (t - T_RIFT_END) / 0.36;
        if (u < 0.24) {
          const fk = 1 - u / 0.24;
          p.circle(0, CENTER_Y, 28 * fk + 8, C[5]);
          p.circle(0, CENTER_Y, 18 * fk + 4, u < 0.08 ? WHITE : VOID_BLACK);
          flare(p, 0, CENTER_Y, 82 * fk + 16, 1.0, C);
        }
        const fadeR = clamp((0.88 - u) / 0.36);
        if (fadeR > 0.04) {
          const rad = 16 + 82 * ease.outCubic(u);
          p.ring(0, CENTER_Y, rad, Math.max(1.8, 4.4 * (1 - u)), u < 0.24 ? WHITE : C[5], (v, ang) => (CENTER_Y + Math.sin(ang) * rad > 1 ? 0 : fadeR));
        }
      }

      for (const t0 of [T_CLAW1, T_CLAW2, T_RIFT_END]) {
        const gk = (t - t0) / 0.44;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 14 + 98 * ease.outCubic(gk), SY, Math.max(2, 6.2 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.14);
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
