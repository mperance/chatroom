// 雷暴电球 (Thunder Orb) — Tier 2 Crackling Ball Lightning, Ground-Zapping Flight & Plasma Dome Detonation
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  Rng,
  fit,
  band,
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

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 200;
const OY = 166;
const START_X = -152;
const FLIGHT_Y = -58;
const IMPACT_Y = -36;
const SY = 0.23;

const T_LAUNCH = 0.42;
const T_DET = 1.14;
const DURATION = 2.15;

const VOLT_PAL = [
  "#110830",
  "#261672",
  "#462ec8",
  "#5a62f2",
  "#58aaff",
  "#9ee0ff",
  "#e4f8ff",
  "#ffffff"
];
const PLASMA = ["#ffffff", "#d0fbff", "#78f0ff", "#22b8f0"];
const OZONE = hex("#4c4a6b");

export const meta = {
  name: "Thunder Orb",
  desc: "A heavy tier-2 lightning spell: twin spinning electrode rings compress a crackling plasma orb that glides right while lashing the ground with live grounding bolts, then overloads into a violet-cyan plasma dome firing six forked arcs into the earth.",
  tags: ["lightning", "electric", "orb", "ball-lightning", "projectile", "explosion", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: VOLT_PAL,
    sparks: PLASMA,
    seed: 51
  }
};

function zigzag(R, x0, y0, x1, y1, jag = 0.26, forks = 0.35, w = 1, depth = 0) {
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
        const a = Math.atan2(by - ay, bx - ax) + R.sign() * R.range(0.45, 0.95);
        const l = R.range(10, 26);
        out.paths.push(...zigzag(R, ax, ay, ax + Math.cos(a) * l, ay + Math.sin(a) * l, jag * 1.1, 0, w * 0.55, depth + 1).paths);
      }
    }
  }
  return out;
}

function drawBolt(p, b, k, C, thick = 1.6, hero = false) {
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
      } else if (k > 0.38) {
        p.line(ax, ay + 1, bx, by + 1, C[3]);
        p.line(ax, ay, bx, by, k > 0.65 ? C[6] : C[4]);
      }
      if (i % 4 === 0) {
        p.glow(ax, ay, trunk ? 13 : 7, C[4], (trunk ? 0.3 : 0.14) * k);
      }
    }
  }
}

function drawRingFast(p, cx, cy, rx, ry, col, alpha = 1, tilt = 0) {
  if (alpha <= 0.02 || rx <= 1) return;
  const steps = Math.max(32, Math.ceil(Math.max(rx, ry) * 5));
  const ct = tilt ? Math.cos(tilt) : 1;
  const st = tilt ? Math.sin(tilt) : 0;
  for (let i = 0; i < steps; i++) {
    const g = (i / steps) * TAU;
    const lx = Math.cos(g) * rx;
    const ly = Math.sin(g) * ry;
    const x = cx + lx * ct - ly * st;
    const y = cy + lx * st + ly * ct;
    const c = typeof col === "function" ? col(g) : col;
    if (alpha >= 0.98) p.px(x, y, c);
    else p.dot(x, y, c, alpha);
  }
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({ rng: R, ground: () => 0, sparks: o.sparks || PLASMA });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  // 6 dramatic radial lightning targets radiating out on detonation
  const detBolts = [
    { tx: -84, ty: 0 },
    { tx: -42, ty: 0 },
    { tx: 0, ty: 0 },
    { tx: 42, ty: 0 },
    { tx: 84, ty: 0 },
    { tx: -62, ty: -92 },
    { tx: 62, ty: -92 }
  ].map((d) => ({
    ...d,
    bolt: zigzag(R, 0, IMPACT_Y, d.tx, d.ty, 0.22, 0.45, 1, 0)
  }));

  let t = 0;
  let launched = false;
  let detonated = false;
  let zapTimer = 0;

  const orbPos = (tt) => {
    const u = seg(tt, T_LAUNCH, T_DET);
    const x = lerp(START_X, 0, u * 0.78 + ease.inOutQuad(u) * 0.22);
    const y = lerp(FLIGHT_Y, IMPACT_Y, u) + Math.sin(u * TAU * 1.5) * 8;
    return [x, y];
  };

  function drawPlasmaOrb(p, cx, cy, rad, Rframe) {
    if (rad < 0.8) return;
    // Layered crackling plasma sphere
    p.circle(cx, cy, rad + 2.5, C[2]);
    p.circle(cx, cy, rad + 0.8, C[4]);
    p.circle(cx, cy, rad * 0.78, C[6]);
    p.circle(cx, cy, rad * 0.52, WHITE);
    // Twin tilted spinning plasma corona orbits
    drawRingFast(p, cx, cy, rad * 1.48, rad * 0.55, (g) => (Math.sin(g * 4 + t * 18) > 0.35 ? WHITE : C[5]), 0.92, t * 4.2);
    drawRingFast(p, cx, cy, rad * 1.48, rad * 0.55, (g) => (Math.cos(g * 4 - t * 16) > 0.35 ? C[6] : C[4]), 0.88, -t * 3.6 + 1.1);
    // Surface arcs whipping around the sphere
    for (let i = 0; i < 3; i++) {
      const a = Rframe.range(0, TAU);
      const a2 = a + Rframe.range(0.8, 1.8);
      const r1 = rad * 1.15;
      drawBolt(p, zigzag(Rframe, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a2) * r1, cy + Math.sin(a2) * r1, 0.32, 0, 0.8, 1), 0.9, C, 0.95);
    }
    p.glow(cx, cy, rad * 3.6, C[4], 0.62);
    p.glow(cx, cy, rad * 1.5, WHITE, 0.45);
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Charge sparks drawn in
      if (t < T_LAUNCH && R.chance(60 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(24, 52);
        const sx = clamp(START_X + Math.cos(a) * dist, X_MIN + 4, X_MAX - 4);
        const sy = clamp(FLIGHT_Y + Math.sin(a) * dist, Y_MIN + 4, -4);
        ps.spawn(P.STREAK, sx, sy, (START_X - sx) * 3.0, (FLIGHT_Y - sy) * 3.0, R.range(0.14, 0.26), R.chance(0.5) ? C[6] : C[4], 1.1);
      }

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 54, C[5], 0.85, 0.22);
        for (let i = 0; i < 20; i++) {
          const a = R.range(-1.4, 1.4);
          const sp = R.range(60, 170);
          ps.spawn(P.SPARK, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.16, 0.38));
        }
      }

      // Phase 2: Gliding ball lightning trailing motes & zapping the ground periodically
      if (t >= T_LAUNCH && t < T_DET) {
        const [ox, oy] = orbPos(t);
        if (R.chance(70 * dt)) {
          ps.spawn(P.MOTE, ox + R.range(-8, 8), oy + R.range(-8, 8), -R.range(20, 65), R.range(-30, 30), R.range(0.26, 0.55), R.chance(0.55) ? C[6] : C[4], R.range(0.7, 1.3));
        }
        zapTimer += dt;
        if (zapTimer >= 0.14) {
          zapTimer = 0;
          const gx = ox + R.range(-14, 14);
          lights.add(gx, -4, 34, C[5], 0.68, 0.14);
          for (let i = 0; i < 10; i++) {
            const a = -Math.PI * R.range(0.08, 0.92);
            const sp = R.range(70, 180);
            ps.spawn(P.SPARK, gx, -2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.15, 0.38));
          }
        }
      }

      // Phase 3: Plasma Overload Detonation
      if (!detonated && t >= T_DET) {
        detonated = true;
        lights.add(0, IMPACT_Y, 132, C[4], 1.0, 0.65);
        lights.add(0, IMPACT_Y, 64, WHITE, 0.96, 0.16);
        lights.add(0, -6, 108, C[5], 0.78, 0.5);

        for (let i = 0; i < 88; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(105, 315);
          ps.spawn(P.SPARK, R.range(-6, 6), IMPACT_Y + R.range(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.22, 0.68));
        }
        for (let i = 0; i < 34; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(45, 185);
          ps.spawn(P.MOTE, 0, IMPACT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.45, 0.92), R.chance(0.55) ? WHITE : C[5], R.range(0.8, 1.5));
        }
        // Impact sparks where the 5 ground bolts land
        for (const db of detBolts) {
          if (db.ty >= 0) {
            for (let j = 0; j < 8; j++) {
              const a = -Math.PI * R.range(0.1, 0.9);
              const sp = R.range(60, 165);
              ps.spawn(P.SPARK, db.tx, -2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.45));
            }
          }
        }
        for (let i = 0; i < 10; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.SMOKE, dir * R.range(6, 20), -R.range(2, 10), dir * R.range(45, 125), -R.range(10, 32), R.range(0.65, 1.1), OZONE, R.range(4.5, 7.8));
        }
      }

      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.42) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      ps.draw(p, "back");
      // Ground shockwave (far half)
      const gk = (t - T_DET) / 0.48;
      if (gk > 0 && gk < 0.88) {
        const gf = clamp((0.88 - gk) / 0.34);
        band(p, 0, 0, 12 + 104 * ease.outCubic(gk), SY, Math.max(2, 6.8 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16);
      }
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      const rf = rng(o.seed, 29, Math.floor(t * 24));

      // Phase 1: Electrode rings charging the orb
      if (t < T_LAUNCH) {
        const u = seg(t, 0, T_LAUNCH);
        const intro = smooth(0, 0.08, t);
        const rad = lerp(3, 12.5, ease.outBack(u, 1.5)) + Math.sin(t * 40) * 0.8;
        const ringR = lerp(30, 17, ease.inOutCubic(u));
        drawRingFast(p, START_X, FLIGHT_Y, ringR * 0.52, ringR, C[5], 0.88 * intro, -0.15);
        drawPlasmaOrb(p, START_X, FLIGHT_Y, rad * intro, rf);
      }

      // Phase 2: Gliding ball lightning with continuous live grounding bolts lashing the floor
      if (t >= T_LAUNCH && t < T_DET) {
        const [ox, oy] = orbPos(t);
        // Trailing jagged arc tail
        drawBolt(p, zigzag(rf, ox - 8, oy, Math.max(X_MIN + 8, ox - 56), oy + rf.range(-8, 8), 0.22, 0.25, 0.85, 1), 0.85, C, 1.15);
        drawPlasmaOrb(p, ox, oy, 13.5 + Math.sin(t * 36) * 1.0, rf);
        // Continuous live grounding whip snapping down to floor beneath the orb
        const gx = ox + Math.sin(Math.floor(t * 10) * 7.3) * 16;
        drawBolt(p, zigzag(rf, ox, oy + 8, gx, 0, 0.26, 0.35, 1, 0), 0.92, C, 1.35);
        p.circle(gx, -1, 3.2, WHITE);
        p.glow(gx, -2, 26, C[5], 0.58);
      }

      // Phase 3: Plasma Dome Detonation + 7 forked bolts + dual shockwaves
      if (t >= T_DET) {
        const u = t - T_DET;
        const gk = u / 0.48;
        if (gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 12 + 104 * ease.outCubic(gk), SY, Math.max(2, 6.8 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16);
        }

        // Swelling translucent plasma shell (crisp double rim + glowing core)
        if (u < 0.38) {
          const pk = u / 0.38;
          const domeR = lerp(14, 72, ease.outCubic(pk));
          if (u < 0.09) {
            const fk = 1 - u / 0.09;
            p.circle(0, IMPACT_Y, 34 * (0.75 + 0.25 * fk), C[3]);
            p.circle(0, IMPACT_Y, 24, WHITE);
            flare(p, 0, IMPACT_Y, 74 * fk + 18, 1.0, C);
          }
          p.disc(0, IMPACT_Y, domeR * 0.92, C[3], 0.22 * (1 - pk));
          p.ring(0, IMPACT_Y, domeR, Math.max(1.5, 4.2 * (1 - pk)), pk < 0.24 ? WHITE : C[5], (v, ang) => (IMPACT_Y + Math.sin(ang) * domeR > 1 ? 0 : 1 - pk));
          p.ring(0, IMPACT_Y, domeR * 0.72, Math.max(1, 2.5 * (1 - pk)), C[4], (v, ang) => (IMPACT_Y + Math.sin(ang) * domeR * 0.72 > 1 ? 0 : (1 - pk) * 0.85));
        }

        // 7 wild forked plasma bolts firing out to ground & sky (bolder impact punch)
        if (u < 0.36) {
          const bk = 1 - u / 0.36;
          const flick = u < 0.08 ? 1.0 : u < 0.16 ? 0.58 : bk;
          for (const db of detBolts) {
            const isCenter = db.tx === 0 && db.ty === 0;
            drawBolt(p, db.bolt, flick, C, (u < 0.08 ? 2.2 : 1.55) * (isCenter ? 1.4 : 1), u < 0.075);
          }
        }

        // Residual snapping aftershock arcs around crater
        if (u >= 0.30 && u < 0.78) {
          const af = 1 - (u - 0.30) / 0.48;
          if (rf.chance(0.78 * af)) {
            const ex = rf.range(-56, 56);
            drawBolt(p, zigzag(rf, 0, IMPACT_Y + 12, ex, 0, 0.32, 0.2, 0.85, 1), af * 0.85, C, 1.05);
          }
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
