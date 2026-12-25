// 风系 3 阶 · 暴风天穹 (Tempest Cataclysm) — Tier 3 Sky-Piercing Double-Helix Super Cyclone, Orbiting Wind Scythes, Storm Cloud Vortex & Gale Nova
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
  TAU,
  WHITE,
  hex,
  mix
} from "../pixelfx-core/index.js";

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const SY = 0.20;

const T_ERUPT = 0.48;
const T_NOVA = 2.18;
const DURATION = 3.15;

const WIND_PAL = [
  "#071e22",
  "#0f4045",
  "#19726c",
  "#2eae94",
  "#66deb8",
  "#b0fae0",
  "#e4fff5",
  "#ffffff"
];
const CLOUD_DARK = hex("#102229");
const CLOUD_MID = hex("#1c3d45");

export const meta = {
  name: "Tempest Cataclysm",
  desc: "Tier-3 wind ultimate: an emerald gale sigil pulls furious winds inward before a sky-piercing double-helix tempest erupts to a boiling storm crown, ringed by 12 orbiting crescent wind scythes and surging storm ribbons, culminating in an explosive sky-wide gale nova.",
  tags: ["wind", "tempest", "tornado", "storm", "ultimate", "magic", "aoe", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: WIND_PAL,
    seed: 61
  }
};

function drawWindScythe(p, x, y, r, thick, tilt, C, alpha) {
  if (alpha <= 0.04) return;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const rot = (lx, ly) => [x + lx * ct - ly * st, y + lx * st + ly * ct];
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const a0 = lerp(-1.15, 1.15, u0);
    const a1 = lerp(-1.15, 1.15, u1);
    const t0 = Math.sin(u0 * Math.PI);
    const t1 = Math.sin(u1 * Math.PI);
    const lx0 = Math.cos(a0) * r;
    const ly0 = Math.sin(a0) * r;
    const lx1 = Math.cos(a1) * r;
    const ly1 = Math.sin(a1) * r;
    const [ox0, oy0] = rot(lx0, ly0);
    const [ox1, oy1] = rot(lx1, ly1);
    const [ix0, iy0] = rot(lx0 - thick * t0, ly0);
    const [ix1, iy1] = rot(lx1 - thick * t1, ly1);
    p.tri(ox0, oy0, ox1, oy1, ix0, iy0, C[5], alpha);
    p.line(ox0, oy0, ox1, oy1, WHITE, alpha);
    p.line(ix0, iy0, ix1, iy1, C[2], alpha);
  }
}

export function create(o) {
  const C = fit(o.palette, 8);
  const DIM = [C[0], C[0], C[1], C[2], C[3], C[4], C[5], C[6]];
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[4], C[2]],
    haze: C[4]
  });
  const lights = new Lights();

  const X_MIN = -OX + 6;
  const X_MAX = W_CANVAS - OX - 6;
  const Y_MIN = -OY + 6;
  const Y_MAX = H_CANVAS - OY - 5;

  // 18 spinning tempest ribbon tiers climbing to top cloud crown
  const tiers = Array.from({ length: 18 }, (_, i) => {
    const u = i / 17;
    return {
      u,
      baseR: lerp(18, 92, Math.pow(u, 1.45)),
      spd: lerp(13.5, 5.8, u),
      ph: i * 1.05 + R.range(-0.25, 0.25)
    };
  });

  // 12 razor crescent wind scythes whipping around front & back of the super cyclone
  const scythes = Array.from({ length: 12 }, (_, i) => ({
    u: lerp(0.12, 0.88, i / 11),
    ph: (i / 12) * TAU + R.range(-0.2, 0.2),
    spd: R.range(7.2, 11.2),
    r: R.range(8.5, 14.5),
    thick: R.range(3.5, 5.5)
  }));

  // Sculpted vortex cloud canopy at top (strictly unclipped below Y_MIN + 4)
  const clouds = Array.from({ length: 24 }, (_, i) => {
    const u = i / 23;
    const x = lerp(-124, 124, u) + R.range(-6, 6);
    const arch = Math.pow(1 - Math.pow((u - 0.5) * 2, 2), 0.75);
    const r = R.range(12, 20) * (0.6 + 0.45 * arch);
    const y = Math.max(Y_MIN + r * 1.15 + 3, -184 - arch * 10 + R.range(-3, 7));
    return { x, y, r, ph: R.range(0, TAU), spd: R.range(2.4, 4.4) };
  });

  let t = 0;
  let erupted = false;
  let novaDone = false;

  const colH = (tt) => {
    if (tt < T_ERUPT) return 0;
    if (tt < T_NOVA) return 188 * ease.outCubic(seg(tt, T_ERUPT, T_ERUPT + 0.34));
    return 188;
  };
  const centerX = (u, tt) => Math.sin(u * 4.5 - tt * 6.8) * (7 + 10 * u);

  function drawCycloneHalf(p, back) {
    if (t < T_ERUPT || t >= T_NOVA + 0.18) return;
    const hNow = colH(t);
    const fade = t < T_NOVA ? smooth(T_ERUPT, T_ERUPT + 0.16, t) : 1 - seg(t, T_NOVA, T_NOVA + 0.18);
    const swell = t < T_NOVA ? 1 : 1 + 0.52 * ease.outCubic(seg(t, T_NOVA, T_NOVA + 0.18));
    const hot = t >= T_NOVA && t < T_NOVA + 0.08;

    // Seamless mist throat + upper cloud vortex (back pass)
    if (back && hNow > 14) {
      for (let i = 0; i < 24; i++) {
        const u = i / 23;
        const cy = -u * hNow - 4;
        const cx = centerX(u, t);
        const r = lerp(8, 30, Math.pow(u, 1.35)) * swell;
        p.disc(cx, cy, r, hot ? WHITE : u < 0.4 ? C[5] : C[3], (0.14 + 0.08 * (1 - u * 0.35)) * fade);
        if (i % 5 === 0) p.glow(cx, cy, r * 2.2, C[4], 0.18 * fade);
      }
      // Swirling vortex cloud deck overhead
      const cA = smooth(T_ERUPT + 0.1, T_ERUPT + 0.42, t) * fade;
      if (cA > 0.02) {
        for (const c of clouds) {
          const dx = Math.sin(t * c.spd + c.ph) * 4;
          p.disc(c.x + dx, c.y, c.r * 1.08, CLOUD_DARK, cA * 0.72);
        }
        for (const c of clouds) {
          const dx = Math.sin(t * c.spd + c.ph) * 4;
          p.disc(c.x + dx, c.y + 3, c.r * 0.72, hot ? C[5] : mix(CLOUD_MID, C[3], 0.35), cA * 0.62);
        }
      }
    }

    // Twin dramatic helical plasma-wind ribbons spiraling all the way up
    for (let h = 0; h < 2; h++) {
      let px = 0;
      let py = -4;
      let prevDrawn = false;
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const ang = u * 11 - t * 14 + h * Math.PI;
        const isBack = Math.sin(ang) < 0;
        const rad = lerp(16, 76, Math.pow(u, 1.35)) * swell;
        const nx = centerX(u, t) + Math.cos(ang) * rad;
        const ny = -u * hNow - 4 + Math.sin(ang) * rad * 0.22;
        if (i > 0 && isBack === back && prevDrawn) {
          p.beam(px, py, nx, ny, back ? 1.8 : 3.2, hot ? WHITE : back ? C[3] : C[6], fade);
          if (!back) p.line(px, py, nx, ny, WHITE, fade);
        }
        px = nx;
        py = ny;
        prevDrawn = isBack === back;
      }
    }

    // Stacked high-speed emerald wind bands
    for (const tr of tiers) {
      const y = -tr.u * hNow - 3;
      if (y > -1) continue;
      const cx = centerX(tr.u, t);
      const rx = tr.baseR * swell;
      const ry = rx * 0.24;
      const spin = t * tr.spd + tr.ph;
      const segs = 28;
      for (let i = 0; i < segs; i++) {
        const g0 = spin + (i / segs) * TAU;
        const g1 = spin + ((i + 1) / segs) * TAU;
        if ((Math.sin((g0 + g1) * 0.5) < 0) !== back) continue;
        const wave = Math.sin(g0 * 2 + tr.ph);
        if (wave < -0.25) continue;
        const x0 = cx + Math.cos(g0) * rx;
        const y0 = y + Math.sin(g0) * ry;
        const x1 = cx + Math.cos(g1) * rx;
        const y1 = y + Math.sin(g1) * ry;
        const col = hot ? WHITE : back ? (wave > 0.35 ? C[4] : C[2]) : (wave > 0.45 ? WHITE : C[6]);
        p.line(x0, y0, x1, y1, col, fade);
        if (!back && wave > 0.2) p.line(x0, y0 + 1, x1, y1 + 1, C[4], fade);
      }
    }

    // 12 Orbiting razor wind scythes
    for (const sc of scythes) {
      const y = -sc.u * hNow - 8;
      if (y > -6) continue;
      const cx = centerX(sc.u, t);
      const r = lerp(28, 108, Math.pow(sc.u, 1.3)) * swell;
      const ang = t * sc.spd + sc.ph;
      if ((Math.sin(ang) < 0) !== back) continue;
      const sx = cx + Math.cos(ang) * r;
      const sy = y + Math.sin(ang) * r * 0.24;
      const tilt = Math.atan2(Math.cos(ang) * 0.24, -Math.sin(ang));
      drawWindScythe(p, sx, sy, sc.r, sc.thick, tilt, back ? DIM : C, fade);
    }
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Inward rushing winds into ground sigil
      if (t < T_ERUPT && R.chance(95 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(52, 148);
        const sx = Math.cos(a) * dist;
        const sy = Math.min(-3, Math.sin(a) * dist * 0.35 - 12);
        ps.spawn(P.STREAK, sx, sy, -sx * 2.8, (-10 - sy) * 2.8, R.range(0.16, 0.3), R.chance(0.55) ? C[6] : C[4], 1.15);
      }

      if (!erupted && t >= T_ERUPT) {
        erupted = true;
        lights.add(0, -64, 145, C[4], 0.92, 0.55);
        lights.add(0, -14, 72, WHITE, 0.9, 0.14);
        for (let i = 0; i < 42; i++) {
          const a = -Math.PI * R.range(0.05, 0.95);
          const sp = R.range(115, 310);
          ps.spawn(P.SPARK, R.range(-12, 12), -4, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.55));
        }
      }

      // Phase 2: Active cyclone shedding rising wind motes & ground dust
      if (t >= T_ERUPT && t < T_NOVA) {
        const hNow = colH(t);
        if (R.chance(95 * dt)) {
          const u = R.range(0.05, 0.96);
          const r = lerp(22, 95, Math.pow(u, 1.35));
          const a = R.range(0, TAU);
          ps.spawn(P.MOTE, centerX(u, t) + Math.cos(a) * r, -u * hNow - 4, -Math.sin(a) * R.range(55, 145), -R.range(24, 78), R.range(0.38, 0.72), R.chance(0.5) ? WHITE : C[5], R.range(0.7, 1.4));
        }
        if (R.chance(55 * dt)) {
          const dir = R.sign();
          ps.spawn(P.VAPOUR, dir * R.range(8, 34), -R.range(1, 6), dir * R.range(36, 98), -R.range(8, 28), R.range(0.42, 0.78), C[5], R.range(4.2, 7.2));
        }
      }

      // Phase 3: Sky-wide Gale Nova detonation
      if (!novaDone && t >= T_NOVA) {
        novaDone = true;
        lights.add(0, -88, 162, C[4], 1.0, 0.65);
        lights.add(0, -88, 76, WHITE, 0.96, 0.16);
        lights.add(0, -10, 130, C[5], 0.8, 0.52);

        for (let i = 0; i < 82; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(115, 345);
          ps.spawn(P.SPARK, R.range(-22, 22), -R.range(14, 165), Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.24, 0.68));
        }
        for (let i = 0; i < 48; i++) {
          const a = R.range(0, TAU);
          const sp = R.range(65, 240);
          ps.spawn(P.MOTE, R.range(-26, 26), -R.range(16, 168), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.42, 0.88), R.chance(0.55) ? WHITE : C[5], R.range(0.9, 1.6));
        }
        for (let i = 0; i < 16; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.VAPOUR, dir * R.range(10, 36), -R.range(2, 10), dir * R.range(72, 185), -R.range(6, 28), R.range(0.55, 0.95), C[6], R.range(5.2, 8.8));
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
      // Floor gale sigil + shockwaves (far half)
      if (t < T_NOVA + 0.12) {
        const fade = smooth(0, 0.14, t) * (1 - seg(t, T_NOVA, T_NOVA + 0.12));
        const rx = lerp(42, 128, ease.outCubic(seg(t, 0, T_ERUPT + 0.25)));
        band(p, 0, 0, rx, SY, 4.5, fade * 0.88, C, (g) => Math.sin(g) < 0, t >= T_ERUPT && t < T_ERUPT + 0.1);
      }
      const nk = (t - T_NOVA) / 0.52;
      if (nk > 0 && nk < 0.88) {
        const nf = clamp((0.88 - nk) / 0.34);
        band(p, 0, 0, 18 + 142 * ease.outCubic(nk), SY, Math.max(2.2, 8.5 * (1 - nk)), nf, C, (g) => Math.sin(g) < 0, nk < 0.16);
      }
      drawCycloneHalf(p, true);
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      if (t < T_NOVA + 0.12) {
        const fade = smooth(0, 0.14, t) * (1 - seg(t, T_NOVA, T_NOVA + 0.12));
        const rx = lerp(42, 128, ease.outCubic(seg(t, 0, T_ERUPT + 0.25)));
        band(p, 0, 0, rx, SY, 4.5, fade * 0.88, C, (g) => Math.sin(g) >= 0, t >= T_ERUPT && t < T_ERUPT + 0.1);
        p.glow(0, -4, 68, C[4], 0.38 * fade);
      }
      const nk = (t - T_NOVA) / 0.52;
      if (nk > 0 && nk < 0.88) {
        const nf = clamp((0.88 - nk) / 0.34);
        band(p, 0, 0, 18 + 142 * ease.outCubic(nk), SY, Math.max(2.2, 8.5 * (1 - nk)), nf, C, (g) => Math.sin(g) >= 0, nk < 0.16);
      }

      drawCycloneHalf(p, false);

      // Eruption flash & Nova sky-burst wind blades
      if (t >= T_ERUPT && t < T_ERUPT + 0.22) {
        const fk = 1 - (t - T_ERUPT) / 0.22;
        flare(p, 0, -24, 72 * fk + 14, 0.95, C);
      }
      if (t >= T_NOVA && t < T_NOVA + 0.48) {
        const u = (t - T_NOVA) / 0.48;
        if (u < 0.24) {
          const fk = 1 - u / 0.24;
          p.circle(0, -88, 34 * fk + 12, C[5]);
          p.circle(0, -88, 22, WHITE);
          flare(p, 0, -88, 114 * fk + 22, 1.0, C);
        }
        // Fierce spiraling radial wind-slash shock arcs & flying crescent blades (no rigid bubble outline!)
        const fadeR = clamp((0.88 - u) / 0.36);
        if (fadeR > 0.04) {
          for (let ringIdx = 0; ringIdx < 3; ringIdx++) {
            const rad = (24 + 118 * ease.outCubic(u)) * (0.62 + ringIdx * 0.22);
            for (let k = 0; k < 3; k++) {
              const a0 = t * (9 - ringIdx * 2) + (k * TAU) / 3 + ringIdx * 0.7;
              p.arc(0, -88, rad, Math.max(1.4, (4.8 - ringIdx) * (1 - u)), a0, a0 + 1.25, ringIdx === 0 && u < 0.28 ? WHITE : C[5 - ringIdx], (v, ang) => (-88 + Math.sin(ang) * rad > 1 ? 0 : fadeR));
            }
          }
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * TAU + 0.18 + u * 0.6;
            const dist = 24 + 126 * ease.outCubic(u);
            const sx = Math.cos(ang) * dist;
            const sy = -88 + Math.sin(ang) * dist;
            if (sy > -6 || Math.abs(sx) > 158 || sy < Y_MIN + 14) continue;
            drawWindScythe(p, sx, sy, 15 * (1 - u * 0.25), 6.0 * (1 - u * 0.35), ang, C, fadeR);
          }
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
