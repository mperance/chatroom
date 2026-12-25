// 光系 2 阶 · 圣光裁决 (Divine Judgment) — Tier 2 Sacred Floor Seal, Descending Holy Beam, Cross Halo & Ascending Stardust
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
  WHITE
} from "../pixelfx-core/index.js";

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 150;
const OY = 168;
const SY = 0.22;

const T_BEAM = 0.48;
const T_END_BEAM = 1.54;
const DURATION = 2.40;

const HOLY_PAL = [
  "#381b07",
  "#743b0b",
  "#b66a14",
  "#e6a424",
  "#ffd24c",
  "#ffea8a",
  "#fff8cc",
  "#ffffff"
];

export const meta = {
  name: "Divine Judgment",
  desc: "A majestic tier-2 holy spell: a spinning sacred cross sigil illuminates the floor before a radiant golden beam of judgment slams down from heaven, wrapped in helical light ribbons and crowned by a blazing holy cross emblem, dissolving into rising golden stardust.",
  tags: ["holy", "light", "beam", "judgment", "pillar", "aoe", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: HOLY_PAL,
    seed: 64
  }
};

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, C[6], C[4], C[2]],
    haze: C[4]
  });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  let t = 0;
  let struck = false;

  function drawSacredSeal(p, near) {
    const fade = smooth(0, 0.18, t) * (1 - smooth(T_END_BEAM + 0.1, DURATION - 0.18, t));
    if (fade <= 0.02) return;
    const hot = t >= T_BEAM && t < T_BEAM + 0.12;
    const rx = lerp(38, 92, ease.outCubic(seg(t, 0, T_BEAM + 0.2)));
    const ry = rx * SY;
    const spin = t * 0.9;
    const keep = (a) => (Math.sin(a) >= 0) === near;

    // Outer double sacred rings
    const steps = 64;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU + spin;
      if (!keep(a)) continue;
      p.dot(Math.cos(a) * rx, Math.sin(a) * ry, hot ? WHITE : near ? C[5] : C[3], fade);
      if (i % 2 === 0) {
        p.dot(Math.cos(a) * (rx * 0.74), Math.sin(a) * (ry * 0.74), hot ? WHITE : near ? C[4] : C[2], fade * 0.9);
      }
    }
    // Inscribed rotating golden 4-point star
    for (let i = 0; i < 4; i++) {
      const a0 = -spin * 0.7 + (i * TAU) / 4;
      const a1 = -spin * 0.7 + ((i + 1) * TAU) / 4;
      if (((Math.sin(a0) + Math.sin(a1)) * 0.5 >= 0) !== near) continue;
      p.line(Math.cos(a0) * rx * 0.92, Math.sin(a0) * ry * 0.92, Math.cos(a1) * rx * 0.92, Math.sin(a1) * ry * 0.92, hot ? WHITE : near ? C[5] : C[3], fade * 0.9);
    }
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Ascending golden motes from sacred floor seal
      if (t < T_BEAM && R.chance(65 * dt)) {
        const x = R.range(-68, 68);
        ps.spawn(P.STAR, x, -2, -x * 0.4, -R.range(45, 115), R.range(0.32, 0.62), R.chance(0.55) ? WHITE : C[5], R.range(1.0, 2.2));
      }

      // Phase 2: Judgment beam hits
      if (!struck && t >= T_BEAM) {
        struck = true;
        lights.add(0, -82, 148, C[4], 0.98, 0.85);
        lights.add(0, -14, 72, WHITE, 0.96, 0.18);

        for (let i = 0; i < 54; i++) {
          const a = -Math.PI * R.range(0.03, 0.97);
          const sp = R.range(95, 295);
          ps.spawn(P.SPARK, R.range(-16, 16), -4, Math.cos(a) * sp, Math.sin(a) * sp - 18, R.range(0.24, 0.62));
        }
        for (let i = 0; i < 24; i++) {
          ps.spawn(P.STAR, R.range(-48, 48), -R.range(8, 138), R.range(-30, 30), -R.range(24, 78), R.range(0.5, 1.05), R.chance(0.55) ? WHITE : C[5], R.range(1.4, 3.2));
        }
      }

      // Phase 2/3: Rising golden stardust & embers around beam
      if (t >= T_BEAM && t < T_END_BEAM + 0.25) {
        if (R.chance(65 * dt)) {
          ps.spawn(P.STAR, R.range(-56, 56), -R.range(4, 145), R.range(-18, 18), -R.range(25, 72), Math.min(R.range(0.45, 0.85), DURATION - 0.1 - t), R.chance(0.55) ? WHITE : C[5], R.range(1.1, 2.6));
        }
        if (R.chance(45 * dt)) {
          ps.spawn(P.EMBER, R.range(-36, 36), -R.range(2, 65), R.range(-24, 24), -R.range(35, 90), Math.min(R.range(0.55, 0.95), DURATION - 0.1 - t), C[5], 1.3);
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
      drawSacredSeal(p, false);
      // Impact golden shockwaves (far half)
      for (const delay of [0, 0.26]) {
        const gk = (t - (T_BEAM + delay)) / 0.52;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 18 + 104 * ease.outCubic(gk), SY, Math.max(2, 6.8 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16 && delay === 0);
        }
      }
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      drawSacredSeal(p, true);

      // Phase 1: Vertical golden targeting preview line
      if (t < T_BEAM) {
        const u = seg(t, 0, T_BEAM);
        const w = lerp(1, 4.5, ease.inQuad(u));
        p.rect(-w / 2, Y_MIN + 2, w, -(Y_MIN + 2), u > 0.78 ? WHITE : C[5], smooth(0, 0.12, t));
        p.glow(0, -68, 42, C[4], 0.32 * u);
      }

      // Phase 2: Radiant Heavenly Beam of Judgment (solid opaque layered core — zero Bayer grid!)
      if (t >= T_BEAM && t < T_END_BEAM + 0.18) {
        const open = ease.outBack(seg(t, T_BEAM, T_BEAM + 0.1), 1.4);
        const close = 1 - ease.inQuad(seg(t, T_END_BEAM - 0.12, T_END_BEAM + 0.18));
        const pulse = 1 + Math.sin(t * 36) * 0.07;
        const hw = 28 * open * close * pulse;
        const topY = Y_MIN + 2;
        const hSpan = -topY;
        const hero = t < T_BEAM + 0.09;

        if (hw > 1) {
          // Layered solid luminous pillar
          p.rect(-hw, topY, hw * 2, hSpan, hero ? C[5] : C[3]);
          p.rect(-hw * 0.78, topY, hw * 1.56, hSpan, hero ? WHITE : C[4]);
          p.rect(-hw * 0.54, topY, hw * 1.08, hSpan, hero ? WHITE : C[6]);
          p.rect(-hw * 0.3, topY, hw * 0.6, hSpan, WHITE);
          // Luminous glow along pillar length
          for (let y = -14; y > topY + 12; y -= 34) {
            p.glow(0, y, hw * 2.8 + 18, C[4], 0.32 * close);
          }

          // Twin ascending golden spiral light ribbons wrapping the pillar
          if (close > 0.25) {
            for (let s = 0; s < 2; s++) {
              let px = 0;
              let py = -4;
              for (let i = 0; i <= 26; i++) {
                const u = i / 26;
                const ang = u * 10 - t * 14 + s * Math.PI;
                const nx = Math.cos(ang) * (hw * 1.38);
                const ny = lerp(-4, topY + 6, u);
                if (i > 0 && Math.sin(ang) >= -0.25) {
                  p.beam(px, py, nx, ny, 2.2 * close, s === 0 ? WHITE : C[5]);
                }
                px = nx;
                py = ny;
              }
            }
          }

          // Radiant Holy Cross Emblem hovering majestically inside upper beam
          const crossY = -104;
          const cScale = open * close;
          const vH = 38 * cScale;
          const hW = 26 * cScale;
          p.beam(0, crossY - vH * 0.65, 0, crossY + vH, 4.5 * cScale, C[4]);
          p.beam(-hW, crossY, hW, crossY, 4.5 * cScale, C[4]);
          p.beam(0, crossY - vH * 0.65, 0, crossY + vH, 2.0 * cScale, WHITE);
          p.beam(-hW, crossY, hW, crossY, 2.0 * cScale, WHITE);
          p.ring(0, crossY, 16 * cScale, 1.8 * cScale, C[6]);
          p.glow(0, crossY, 54 * cScale, WHITE, 0.45 * close);

          // Ground contact perspective radiant pool (flat ellipse instead of sticking-out ball!)
          p.ellipse(0, 0, hw * 1.38, hw * 0.34, C[4]);
          p.ellipse(0, -1, hw * 0.96, hw * 0.24, WHITE);
          // Upward splashing golden light flares at pillar base
          for (const sd of [-1, 1]) {
            p.tri(sd * hw * 0.5, 0, sd * hw * 1.15, 0, sd * hw * 1.45, -18 * open * close, C[5]);
          }
        }

        if (t < T_BEAM + 0.16) {
          const fk = 1 - (t - T_BEAM) / 0.16;
          flare(p, 0, -10, 86 * fk + 16, 1.0, C);
        }
      }

      // Near half of golden shockwaves
      for (const delay of [0, 0.26]) {
        const gk = (t - (T_BEAM + delay)) / 0.52;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 18 + 104 * ease.outCubic(gk), SY, Math.max(2, 6.8 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16 && delay === 0);
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
