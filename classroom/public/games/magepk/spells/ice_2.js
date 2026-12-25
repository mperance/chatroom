// 冰霜龙卷 (Frost Vortex) — Tier 2 Swirling Blizzard Tornado, Orbiting Ice Blades & Cold Burst
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Bits,
  Lights,
  P,
  B,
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
  TAU,
  WHITE
} from "../pixelfx-core/index.js";

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 150;
const OY = 168;
const SY = 0.22;

const T_RISE = 0.36;    // Tornado fully formed
const T_BURST = 1.62;   // Vortex peaks & explodes outward in a frost ring
const DURATION = 2.55;

const ICE_PAL = [
  "#0e163a",
  "#1a2e72",
  "#2456b2",
  "#3890e0",
  "#60ccf8",
  "#a6f0ff",
  "#e0fcff",
  "#ffffff"
];

export const meta = {
  name: "Frost Vortex",
  desc: "A sweeping tier-2 ice spell: freezing gales twist up from the floor into a roaring leaning blizzard funnel ringed by fast icy wind ribbons and orbiting razor ice blades, then detonates in a crisp burst of snow, shards and cold mist.",
  tags: ["ice", "frost", "vortex", "tornado", "blizzard", "aoe", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: ICE_PAL,
    seed: 42
  }
};

function drawIceDiamond(p, x, y, len, wid, ang, C, alpha) {
  if (alpha <= 0.04) return;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const nx = -sa;
  const ny = ca;
  const tipX = x + ca * len;
  const tipY = y + sa * len;
  const tailX = x - ca * len;
  const tailY = y - sa * len;
  const lx = x + nx * wid;
  const ly = y + ny * wid;
  const rx = x - nx * wid;
  const ry = y - ny * wid;
  // Dark crisp rim
  p.line(tipX, tipY, lx, ly, C[0], alpha);
  p.line(lx, ly, tailX, tailY, C[0], alpha);
  p.line(tailX, tailY, rx, ry, C[0], alpha);
  p.line(rx, ry, tipX, tipY, C[0], alpha);
  // Lit upper & shaded lower facet
  p.tri(tipX, tipY, lx, ly, tailX, tailY, C[6], alpha);
  p.tri(tipX, tipY, rx, ry, tailX, tailY, C[3], alpha);
  p.line(tipX, tipY, tailX, tailY, WHITE, alpha);
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[5], C[3]],
    haze: C[4]
  });
  const bits = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  // Stacked wind-ribbon tiers forming the swirling funnel
  const tiers = Array.from({ length: 14 }, (_, i) => {
    const u = i / 13;
    return {
      u,
      baseR: lerp(12, 54, Math.pow(u, 1.35)),
      spd: lerp(12.5, 6.2, u),
      ph: i * 1.15 + R.range(-0.3, 0.3),
      thick: lerp(2.2, 3.8, u)
    };
  });

  // 10 orbiting faceted ice blades whipping around front & back of the tornado
  const blades = Array.from({ length: 10 }, (_, i) => ({
    u: lerp(0.14, 0.92, i / 9),
    ph: (i / 10) * TAU + R.range(-0.2, 0.2),
    spd: R.range(7.2, 10.5),
    len: R.range(5.5, 9.5),
    wid: R.range(2.2, 3.4)
  }));

  let t = 0;
  let burstDone = false;

  const funnelH = (tt) => {
    if (tt < T_BURST) return 132 * ease.outCubic(seg(tt, 0, T_RISE));
    return 132 * (1 + 0.12 * seg(tt, T_BURST, T_BURST + 0.14));
  };

  const centerX = (u, tt) => Math.sin(u * 4.2 - tt * 6.5) * (6 + 9 * u) + u * 8;

  function drawFunnelHalf(p, back) {
    if (t >= T_BURST + 0.14) return;
    const hNow = funnelH(t);
    const intro = smooth(0, 0.14, t);
    const fade = t < T_BURST ? intro : 1 - seg(t, T_BURST, T_BURST + 0.14);
    const swell = t < T_BURST ? 1 : 1 + 0.45 * ease.outCubic(seg(t, T_BURST, T_BURST + 0.14));
    const hot = t >= T_BURST && t < T_BURST + 0.07;

    // Seamless tapering funnel mist core (22 densely overlapped flattened ovals — zero bead bubbles!)
    if (back && hNow > 12) {
      for (let i = 0; i < 22; i++) {
        const u = i / 21;
        const cy = -u * hNow - 4;
        const cx = centerX(u, t);
        const r = lerp(5.5, 22, Math.pow(u, 1.35)) * swell;
        const col = hot ? WHITE : u < 0.35 ? C[5] : u < 0.72 ? C[4] : C[3];
        p.disc(cx, cy, r, col, (0.14 + 0.08 * (1 - u * 0.4)) * fade);
        if (i % 4 === 0) p.glow(cx, cy, r * 2.1, C[4], 0.18 * fade);
      }
      // Flared swirling frost cloud crown at top of funnel
      const topX = centerX(1, t);
      const topY = -hNow - 4;
      for (let c = -2; c <= 2; c++) {
        const cx = topX + c * 15 * swell + Math.sin(t * 5 + c) * 3;
        const cy = topY + Math.abs(c) * 3;
        p.disc(cx, cy, (14 - Math.abs(c) * 2) * swell, hot ? WHITE : C[3], 0.22 * fade);
      }
    }

    // Crisp multi-thickness spinning ice-wind ribbons
    for (const tr of tiers) {
      const y = -tr.u * hNow - 2;
      if (y > -1) continue;
      const cx = centerX(tr.u, t);
      const rx = tr.baseR * swell;
      const ry = rx * 0.26;
      const spin = t * tr.spd + tr.ph;
      const segs = 30;
      for (let i = 0; i < segs; i++) {
        const g0 = spin + (i / segs) * TAU;
        const g1 = spin + ((i + 1) / segs) * TAU;
        const midS = Math.sin((g0 + g1) * 0.5);
        if ((midS < 0) !== back) continue;
        const arcWave = Math.sin(g0 * 2 + tr.ph);
        if (arcWave < -0.3) continue;
        const x0 = cx + Math.cos(g0) * rx;
        const y0 = y + Math.sin(g0) * ry;
        const x1 = cx + Math.cos(g1) * rx;
        const y1 = y + Math.sin(g1) * ry;
        const col = hot ? WHITE : back ? (arcWave > 0.35 ? C[4] : C[2]) : (arcWave > 0.4 ? WHITE : arcWave > 0.0 ? C[6] : C[5]);
        p.line(x0, y0, x1, y1, col, fade);
        if (!back && arcWave > 0.12) {
          p.line(x0, y0 + 1, x1, y1 + 1, C[5], fade);
          if (arcWave > 0.55) p.line(x0, y0 - 1, x1, y1 - 1, C[4], fade);
        }
      }
    }

    // Orbiting faceted ice blades
    for (const bl of blades) {
      const y = -bl.u * hNow - 6;
      if (y > -4) continue;
      const cx = centerX(bl.u, t);
      const r = lerp(18, 62, Math.pow(bl.u, 1.25)) * swell;
      const ang = t * bl.spd + bl.ph;
      const isBack = Math.sin(ang) < 0;
      if (isBack !== back) continue;
      const bx = cx + Math.cos(ang) * r;
      const by = y + Math.sin(ang) * r * 0.28;
      const tilt = Math.atan2(Math.cos(ang) * 0.28, -Math.sin(ang));
      drawIceDiamond(p, bx, by, bl.len, bl.wid, tilt, back ? [C[0], C[0], C[1], C[2], C[3], C[4], C[5], C[6]] : C, fade);
    }
  }

  return {
    update(dt) {
      t += dt;

      // Active blizzard swirling phase
      if (t < T_BURST) {
        const hNow = funnelH(t);
        if (R.chance(75 * dt)) {
          const side = R.sign();
          ps.spawn(P.VAPOUR, side * R.range(4, 24), -R.range(1, 5), side * R.range(24, 72), -R.range(6, 22), R.range(0.38, 0.72), C[6], R.range(3.5, 6.2));
        }
        if (R.chance(85 * dt)) {
          const u = R.range(0.05, 0.98);
          const r = lerp(14, 58, Math.pow(u, 1.3));
          const a = R.range(0, TAU);
          const x = centerX(u, t) + Math.cos(a) * r;
          const y = -u * hNow - 4;
          ps.spawn(P.FLAKE, x, y, -Math.sin(a) * R.range(45, 115), -R.range(18, 55), R.range(0.45, 0.85), R.chance(0.55) ? WHITE : C[6], R.range(0.7, 1.7));
        }
        if (R.chance(28 * dt)) {
          const u = R.range(0.15, 0.92);
          ps.spawn(P.STAR, centerX(u, t) + R.range(-28, 28), -u * hNow, R.range(-16, 16), -R.range(8, 24), R.range(0.24, 0.48), WHITE, R.range(1.2, 2.5));
        }
      }

      // Climax burst: vortex collapses & blasts out ice shards + snow storm
      if (!burstDone && t >= T_BURST) {
        burstDone = true;
        lights.add(0, -68, 125, C[4], 0.95, 0.55);
        lights.add(0, -68, 56, WHITE, 0.92, 0.14);
        lights.add(0, -6, 95, C[5], 0.7, 0.45);

        for (let i = 0; i < 38; i++) {
          const hFrac = R.range(0.08, 0.92);
          const a = R.range(-Math.PI, 0.25);
          const sp = R.range(95, 275);
          bits.add({
            kind: B.SHARD,
            x: centerX(hFrac, t) + R.range(-18, 18),
            y: -hFrac * 134,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 18,
            g: 0.75,
            drag: 0.48,
            bounce: 0.35,
            life: R.range(0.55, 0.88),
            a: R.range(0, TAU),
            va: R.range(-24, 24),
            s: R.range(2.0, 4.4),
            c: R.pick([WHITE, C[6], C[5]])
          });
        }
        for (let i = 0; i < 36; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(55, 210);
          ps.spawn(P.FLAKE, R.range(-24, 24), -R.range(16, 126), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.55, 0.92), R.chance(0.55) ? WHITE : C[6], R.range(0.8, 1.8));
        }
        for (let i = 0; i < 24; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(85, 240);
          ps.spawn(P.SPARK, R.range(-18, 18), -R.range(18, 118), Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.2, 0.5));
        }
        for (let i = 0; i < 12; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.VAPOUR, dir * R.range(8, 28), -R.range(2, 12), dir * R.range(60, 145), -R.range(6, 26), R.range(0.48, 0.85), C[6], R.range(4.5, 7.5));
        }
      }

      ps.update(dt);
      bits.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const q = ps.list[i];
        if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.42) {
          q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
      for (let i = bits.list.length - 1; i >= 0; i--) {
        const b = bits.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          bits.list.splice(i, 1);
        } else if (t > DURATION - 0.42) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      // Floor base wind ring (far half)
      if (t < T_BURST + 0.08) {
        const fade = smooth(0, 0.14, t) * (1 - seg(t, T_BURST, T_BURST + 0.08));
        const r = 28 + 10 * Math.sin(t * 9);
        band(p, 0, 0, r, SY, 4.2, fade * 0.9, C, (g) => Math.sin(g) < 0, false);
      }
      // Burst ground shockwave (far half)
      const bk = (t - T_BURST) / 0.44;
      if (bk > 0 && bk < 0.9) {
        const bf = clamp((0.9 - bk) / 0.35);
        band(p, 0, 0, 16 + 108 * ease.outCubic(bk), SY, Math.max(2, 7 * (1 - bk)), bf, C, (g) => Math.sin(g) < 0, bk < 0.16);
      }
      drawFunnelHalf(p, true);
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      if (t < T_BURST + 0.08) {
        const fade = smooth(0, 0.14, t) * (1 - seg(t, T_BURST, T_BURST + 0.08));
        const r = 28 + 10 * Math.sin(t * 9);
        band(p, 0, 0, r, SY, 4.2, fade * 0.9, C, (g) => Math.sin(g) >= 0, false);
        p.glow(0, -4, 48, C[4], 0.36 * fade);
      }
      const bk = (t - T_BURST) / 0.44;
      if (bk > 0 && bk < 0.9) {
        const bf = clamp((0.9 - bk) / 0.35);
        band(p, 0, 0, 16 + 108 * ease.outCubic(bk), SY, Math.max(2, 7 * (1 - bk)), bf, C, (g) => Math.sin(g) >= 0, bk < 0.16);
      }

      drawFunnelHalf(p, false);

      // Climax flash & thick dual mid-air freezing burst rings (clamped cleanly above floor)
      if (t >= T_BURST && t < T_BURST + 0.34) {
        const u = (t - T_BURST) / 0.34;
        if (u < 0.26) {
          const fk = 1 - u / 0.26;
          p.circle(4, -66, 28 * (0.7 + 0.3 * fk), C[5]);
          p.circle(4, -66, 18, WHITE);
          flare(p, 4, -66, 78 * fk + 18, 0.98, C);
        }
        const airR = 20 + 78 * ease.outCubic(u);
        const fadeR = clamp((0.88 - u) / 0.38);
        if (fadeR > 0.04) {
          p.ring(4, -66, airR, Math.max(1.8, 4.4 * (1 - u)), u < 0.28 ? WHITE : C[5], (v, ang) => (-66 + Math.sin(ang) * airR > 1 ? 0 : fadeR));
          p.ring(4, -66, airR * 0.72, Math.max(1.2, 2.8 * (1 - u)), C[4], (v, ang) => (-66 + Math.sin(ang) * airR * 0.72 > 1 ? 0 : fadeR * 0.85));
        }
      }

      bits.draw(p);
      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
