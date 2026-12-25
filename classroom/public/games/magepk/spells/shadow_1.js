// 暗影 1 阶 · 暗影弹 (Shadow Bolt) — Tier 1 Wraithlike Void Orb, Dark Miasma Trail & Implosion Pop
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
  rng,
  TAU,
  WHITE,
  hex
} from "../pixelfx-core/index.js";

const W_CANVAS = 220;
const H_CANVAS = 120;
const OX = 160;
const OY = 88;
const START_X = -114;
const FLIGHT_Y = -30;

const T_LAUNCH = 0.13;
const T_HIT = 0.45;
const DURATION = 1.08;

const SHADOW_PAL = [
  "#090412",
  "#1e0a36",
  "#42126e",
  "#7820b8",
  "#b43ee8",
  "#e278ff",
  "#f6c4ff",
  "#ffffff"
];
const VOID_BLACK = hex("#07030d");
const MIASMA = hex("#26103a");

export const meta = {
  name: "Shadow Bolt",
  desc: "A sinister tier-1 shadow spell: a dark void core rimmed in violet-magenta flame weaves right trailing sinister smoke and crackling dark wisps, briefly imploding on impact before erupting into dark miasma and magenta sparks.",
  tags: ["shadow", "dark", "void", "projectile", "magic", "spell", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: SHADOW_PAL,
    seed: 23
  }
};

function drawShadowOrb(p, bx, by, rad, isFlying, C, t, minX) {
  if (rad < 1) return;
  if (isFlying) {
    // Twin eerie weaving violet-black shadow tendrils trailing left
    const tLen = Math.min(36, Math.max(8, bx - minX - 4));
    for (let s = 0; s < 2; s++) {
      let px = bx - 2;
      let py = by;
      for (let d = 4; d <= tLen; d += 4) {
        const u = d / tLen;
        const nx = bx - d;
        const ny = by + Math.sin(t * 32 - d * 0.26 + s * Math.PI) * (4.5 * Math.sin(u * Math.PI));
        p.beam(px, py, nx, ny, Math.max(1.2, 4.4 * (1 - u * 0.75)), u < 0.4 ? C[4] : C[2]);
        if (s === 0 && u < 0.6) p.line(px, py, nx, ny, C[6]);
        px = nx;
        py = ny;
      }
    }
  }
  // Signature shadow look: bright glowing magenta-violet outer corona around an INKY BLACK void heart!
  p.circle(bx, by, rad + 2.2, C[3]);
  p.circle(bx, by, rad + 0.8, C[5]);
  p.circle(bx, by, rad * 0.76, VOID_BLACK);
  p.circle(bx + rad * 0.16, by - rad * 0.16, Math.max(1.1, rad * 0.28), C[6]);
  p.glow(bx, by, rad * 3.5, C[4], 0.56);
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

  const X_MIN = -OX + 4;
  const X_MAX = W_CANVAS - OX - 4;
  const Y_MIN = -OY + 4;
  const Y_MAX = H_CANVAS - OY - 4;

  let t = 0;
  let launched = false;
  let hit = false;

  const orbPos = (tt) => {
    const u = seg(tt, T_LAUNCH, T_HIT);
    const k = u * 0.65 + ease.inQuad(u) * 0.35;
    return [lerp(START_X, 0, k), FLIGHT_Y + Math.sin(u * TAU) * 5];
  };

  return {
    update(dt) {
      t += dt;

      if (!launched && t >= T_LAUNCH) {
        launched = true;
        lights.add(START_X, FLIGHT_Y, 28, C[4], 0.72, 0.16);
        for (let i = 0; i < 8; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(35, 95);
          ps.spawn(P.MOTE, START_X, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.38), C[5], R.range(0.7, 1.3));
        }
      }

      if (t >= T_LAUNCH && t < T_HIT) {
        const [bx, by] = orbPos(t);
        if (R.chance(70 * dt)) {
          ps.spawn(P.SMOKE, bx - R.range(4, 14), by + R.range(-4, 4), -R.range(18, 55), R.range(-18, 14), R.range(0.28, 0.56), MIASMA, R.range(3.2, 5.4));
        }
        if (R.chance(55 * dt)) {
          ps.spawn(P.MOTE, bx - R.range(4, 12), by + R.range(-5, 5), -R.range(25, 78), R.range(-30, 30), R.range(0.2, 0.44), R.chance(0.5) ? C[6] : C[4], R.range(0.7, 1.3));
        }
      }

      if (!hit && t >= T_HIT) {
        hit = true;
        lights.add(0, FLIGHT_Y, 64, C[4], 0.94, 0.4);
        lights.add(0, FLIGHT_Y, 28, WHITE, 0.85, 0.1);

        for (let i = 0; i < 36; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(70, 220);
          ps.spawn(P.SPARK, R.range(-3, 3), FLIGHT_Y + R.range(-3, 3), Math.cos(a) * sp, Math.sin(a) * sp - 18, R.range(0.18, 0.48));
        }
        for (let i = 0; i < 16; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(35, 130);
          ps.spawn(P.MOTE, 0, FLIGHT_Y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.32, 0.64), R.chance(0.5) ? C[6] : C[4], R.range(0.8, 1.4));
        }
        for (let i = 0; i < 10; i++) {
          const a = R.range(0, TAU);
          ps.spawn(P.SMOKE, Math.cos(a) * 6, FLIGHT_Y + Math.sin(a) * 5, Math.cos(a) * R.range(24, 72), Math.sin(a) * R.range(16, 48) - 10, R.range(0.45, 0.78), MIASMA, R.range(4.5, 7.6));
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

      // Cast dark orb materializing
      if (t < T_LAUNCH) {
        const u = seg(t, 0, T_LAUNCH);
        drawShadowOrb(p, START_X, FLIGHT_Y, lerp(2, 7.2, ease.outBack(u, 1.6)) * smooth(0, 0.04, t), false, C, t, X_MIN);
      }

      // Flying sinister shadow bolt
      if (t >= T_LAUNCH && t < T_HIT) {
        const [bx, by] = orbPos(t);
        drawShadowOrb(p, bx, by, 7.2, true, C, t, X_MIN);
      }

      // Impact: black-hearted void blast + magenta-violet shock rings + eerie jagged void spikes
      if (t >= T_HIT) {
        const u = t - T_HIT;
        if (u < 0.1) {
          const fk = 1 - u / 0.1;
          p.circle(0, FLIGHT_Y, 17 * fk + 5, C[4]);
          p.circle(0, FLIGHT_Y, 13 * fk + 3, C[6]);
          p.circle(0, FLIGHT_Y, 9 * fk + 2, u < 0.04 ? WHITE : VOID_BLACK);
          flare(p, 0, FLIGHT_Y, 36 * fk + 8, 0.94, C);
        }
        const rk = u / 0.3;
        if (rk < 1) {
          const rad = 8 + 29 * ease.outCubic(rk);
          p.ring(0, FLIGHT_Y, rad, Math.max(1.2, 3.0 * (1 - rk)), rk < 0.25 ? C[6] : C[4], (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad > 1 ? 0 : 1 - rk));
          p.ring(0, FLIGHT_Y, rad * 0.72, Math.max(1, 2.2 * (1 - rk)), VOID_BLACK, (v, ang) => (FLIGHT_Y + Math.sin(ang) * rad * 0.72 > 1 ? 0 : (1 - rk) * 0.9));
        }
        // Eerie dark tendrils whipping out briefly
        if (u < 0.28) {
          const rf = rng(o.seed, 51, Math.floor(t * 20));
          const a = 1 - u / 0.28;
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * TAU + rf.range(-0.2, 0.2);
            const l = rf.range(14, 28) * (0.4 + 0.6 * (1 - a));
            const ex = Math.cos(ang) * l;
            const ey = Math.min(1, FLIGHT_Y + Math.sin(ang) * l);
            p.beam(0, FLIGHT_Y, ex, ey, 2.2 * a, C[2], a);
            p.line(0, FLIGHT_Y, ex, ey, C[5], a);
          }
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
