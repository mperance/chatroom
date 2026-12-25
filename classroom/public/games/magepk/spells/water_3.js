// 水系 3 阶 · 沧海海啸 (Abyssal Tsunami) — Tier 3 Twin Curling Ocean Tsunami Walls, Colossal Crashing Wave Plume & Torrential Sea Spray
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  Rng,
  fit,
  band,
  flare,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  GRAVITY,
  TAU,
  WHITE
} from "../pixelfx-core/index.js";

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const SY = 0.20;

const T_SURGE = 0.36;
const T_CLASH = 1.16;
const DURATION = 3.25;

const WATER_PAL = [
  "#061634",
  "#0a2c68",
  "#1052a6",
  "#1a82d8",
  "#3eb6f2",
  "#8ae4ff",
  "#daf8ff",
  "#ffffff"
];

export const meta = {
  name: "Abyssal Tsunami",
  desc: "Tier-3 water ultimate: an oceanic tidal sigil swells on the floor as two colossal curling tsunami waves surge inward with jagged foaming crests and slam together at the center, blasting a roaring curved waterfall column and torrential sea rain across the battlefield.",
  tags: ["water", "tsunami", "wave", "ocean", "ultimate", "magic", "aoe", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: WATER_PAL,
    seed: 73
  }
};

// Fast sculpted pixel-art curling tsunami wave (3px scanlines -> < 8ms/f, organic sweeping back curve & jagged spray crest!)
function drawTsunamiWave(p, frontX, h, dir, C, t, scaleW, xLimit) {
  if (h < 6 || scaleW <= 0.05) return;
  const backW = h * 0.78 * scaleW;
  const crestX = frontX + dir * (h * 0.14);
  const crestY = -h;

  for (let y = 0; y <= h; y += 3) {
    const u = y / h;
    // Deep hollow surfer barrel face in front, graceful curved wave swell behind
    const barrel = Math.sin(Math.pow(u, 0.72) * Math.PI) * (h * 0.26);
    const curlTip = u > 0.66 ? Math.pow((u - 0.66) / 0.34, 1.45) * (h * 0.36) : 0;
    const xLead = frontX + dir * (curlTip - barrel * 0.52);
    // Smooth organic bell-curve back slope instead of flat trapezoid
    const swellBack = Math.pow(1 - u, 0.62) * backW * (0.85 + 0.15 * Math.sin(u * 6 - t * 9));
    const xTrail = clamp(frontX - dir * swellBack, -xLimit, xLimit);
    const x0 = Math.min(xLead, xTrail);
    const x1 = Math.max(xLead, xTrail);
    const span = x1 - x0;
    if (span < 2) continue;

    p.rect(x0 - 1.5, -y - 1.5, span + 3, 4, C[0]);
    p.rect(x0, -y - 1.5, span, 4, u < 0.38 ? C[1] : u < 0.72 ? C[2] : C[3]);
    const litW = Math.min(span * 0.45, 24);
    const litX = dir > 0 ? x1 - litW : x0;
    p.rect(litX, -y - 1.5, litW, 4, u > 0.62 ? C[5] : C[4]);
    const rimX = dir > 0 ? x1 - 4 : x0;
    p.rect(rimX, -y - 1.5, 4, 4, u > 0.45 ? WHITE : C[6]);
  }

  // Jagged roaring wave-claw foam curling forward off the wave crest (no round pearls!)
  for (let k = 0; k < 5; k++) {
    const u = k / 4;
    const bx = crestX - dir * (u * 20);
    const by = crestY + u * 8;
    const tipX = bx + dir * (16 + Math.sin(t * 24 + k * 2) * 5);
    const tipY = by + 10 + u * 12;
    p.tri(bx, by - 4, bx - dir * 8, by + 5, tipX, tipY, C[5]);
    p.tri(bx, by - 3, bx - dir * 4, by + 3, tipX, tipY, WHITE);
  }
  // Sweeping floor foam tongue ahead of wave base
  const tipFootX = frontX + dir * 24;
  p.tri(frontX - dir * 16, 0, frontX + dir * 4, -12, tipFootX, 0, WHITE);
  p.glow(frontX, -h * 0.45, 74, C[4], 0.34);
}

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

  const X_MIN = -OX + 6;
  const X_MAX = W_CANVAS - OX - 6;
  const Y_MIN = -OY + 6;
  const Y_MAX = H_CANVAS - OY - 5;

  const drops = [];
  const addDrop = (x, y, vx, vy, s) => drops.push({ x, y, vx, vy, s, life: 1.25, bounced: false });

  // 6 Graceful curved fountain waterfalls arching cleanly inside top canvas border!
  const crashArcs = [
    { side: -1, reach: 132, peak: 148, w: 12 },
    { side: 1,  reach: 132, peak: 148, w: 12 },
    { side: -1, reach: 96,  peak: 128, w: 10 },
    { side: 1,  reach: 96,  peak: 128, w: 10 },
    { side: -1, reach: 58,  peak: 164, w: 13 },
    { side: 1,  reach: 58,  peak: 164, w: 13 }
  ];

  let t = 0;
  let clashed = false;

  const waveX = (tt) => lerp(136, 12, ease.inQuad(seg(tt, T_SURGE, T_CLASH)));
  const waveH = (tt) => lerp(24, 134, ease.outCubic(seg(tt, T_SURGE, T_CLASH)));

  return {
    update(dt) {
      t += dt;

      if (t < T_CLASH && R.chance(48 * dt)) {
        ps.spawn(P.FLAKE, R.range(-132, 132), -2, R.range(-16, 16), -R.range(28, 72), R.range(0.45, 0.85), R.chance(0.5) ? WHITE : C[6], R.range(0.8, 1.7));
      }

      if (t >= T_SURGE && t < T_CLASH) {
        const wx = waveX(t);
        const wh = waveH(t);
        if (R.chance(110 * dt)) {
          for (const side of [-1, 1]) {
            addDrop(side * wx, -wh + R.range(-6, 16), -side * R.range(45, 135), -R.range(35, 115), R.range(1.4, 2.8));
          }
        }
        if (R.chance(45 * dt)) {
          for (const side of [-1, 1]) {
            ps.spawn(P.VAPOUR, side * wx, -R.range(2, 10), -side * R.range(35, 88), -R.range(8, 24), R.range(0.42, 0.78), C[6], R.range(4.5, 7.5));
          }
        }
      }

      if (!clashed && t >= T_CLASH) {
        clashed = true;
        lights.add(0, -88, 165, C[4], 0.98, 0.72);
        lights.add(0, -48, 86, WHITE, 0.96, 0.16);
        lights.add(0, -8, 138, C[5], 0.82, 0.56);

        for (let i = 0; i < 95; i++) {
          const a = -Math.PI * R.range(0.04, 0.96);
          const sp = R.range(115, 360);
          addDrop(R.range(-18, 18), -R.range(8, 45), Math.cos(a) * sp, Math.sin(a) * sp - 42, R.range(1.5, 3.4));
        }
        for (let i = 0; i < 42; i++) {
          const a = -Math.PI * R.range(0.05, 0.95);
          const sp = R.range(110, 315);
          ps.spawn(P.SPARK, R.range(-14, 14), -24, Math.cos(a) * sp, Math.sin(a) * sp - 25, R.range(0.24, 0.6));
        }
        for (let i = 0; i < 16; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          ps.spawn(P.VAPOUR, dir * R.range(10, 36), -R.range(2, 12), dir * R.range(68, 185), -R.range(8, 32), R.range(0.58, 1.05), C[6], R.range(5.2, 8.8));
        }
      }

      if (t > T_CLASH + 0.18 && t < T_CLASH + 0.88 && R.chance(85 * dt)) {
        addDrop(R.range(-115, 115), -R.range(130, 195), R.range(-35, 35), R.range(25, 105), R.range(1.4, 2.6));
      }

      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life -= dt;
        d.vy += GRAVITY * 0.88 * dt;
        d.vx -= d.vx * 0.45 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y >= 0 && d.vy > 0) {
          d.y = -0.5;
          if (!d.bounced && d.vy > 110) {
            d.bounced = true;
            d.vy = -d.vy * 0.28;
            d.vx *= 0.68;
          } else {
            d.life = 0;
          }
        }
        if (d.life <= 0 || d.x < X_MIN || d.x > X_MAX || d.y < Y_MIN || d.y > Y_MAX || t > DURATION - 0.14) {
          drops.splice(i, 1);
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
      // Solid shrinking ocean pool (shrinks smoothly inward — zero Bayer checkerboard!)
      const poolGrow = ease.outCubic(seg(t, 0, T_CLASH + 0.2));
      const poolShrink = 1 - ease.inQuad(seg(t, DURATION - 0.95, DURATION - 0.14));
      const rx = lerp(0, 152, poolGrow) * poolShrink;
      if (rx > 4) {
        p.ellipse(0, 3, rx, rx * SY, C[1]);
        p.ellipse(0, 2, rx * 0.8, rx * 0.8 * SY, C[3]);
        band(p, 0, 2, rx, SY, Math.max(1.8, 4.2 * poolShrink), 0.92, C, (g) => Math.sin(g) < 0, false);
        p.glow(0, 0, rx * 0.85, C[4], 0.3 * poolShrink);
      }

      for (const delay of [0, 0.18]) {
        const gk = (t - (T_CLASH + delay)) / 0.58;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 20 + 146 * ease.outCubic(gk), SY, Math.max(2.4, 9 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16 && delay === 0);
        }
      }
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      const poolGrow = ease.outCubic(seg(t, 0, T_CLASH + 0.2));
      const poolShrink = 1 - ease.inQuad(seg(t, DURATION - 0.95, DURATION - 0.14));
      const rx = lerp(0, 152, poolGrow) * poolShrink;
      if (rx > 4) {
        band(p, 0, 2, rx, SY, Math.max(1.8, 4.2 * poolShrink), 0.92, C, (g) => Math.sin(g) >= 0, false);
      }

      // Phase 2: Twin sculpted curling ocean tsunami walls!
      if (t >= T_SURGE && t < T_CLASH + 0.12) {
        const wx = waveX(Math.min(t, T_CLASH));
        const wh = waveH(Math.min(t, T_CLASH));
        const sc = t < T_CLASH ? ease.outCubic(seg(t, T_SURGE, T_SURGE + 0.2)) : 1 - seg(t, T_CLASH, T_CLASH + 0.12);
        drawTsunamiWave(p, -wx, wh, 1, C, t, sc, 168);
        drawTsunamiWave(p, wx, wh, -1, C, t, sc, 168);
      }

      // Phase 3: Roaring Curved Collision Water Plumes & Foaming Geyser Core (organic breaking ocean crest!)
      if (t >= T_CLASH && t < T_CLASH + 0.96) {
        const u = (t - T_CLASH) / 0.96;
        const hero = u < 0.08;
        const rise = u < 0.32 ? ease.outCubic(u / 0.32) : 1;
        const fall = u < 0.32 ? 0 : ease.inQuad((u - 0.32) / 0.68);
        const wFade = 1 - fall * 0.95;

        // Central surging water spire
        const cH = 152 * rise * (1 - fall * 0.92);
        const cW = 28 * (1 - fall * 0.85);
        if (cH > 8 && cW > 2) {
          p.tri(-cW - 2, 0, cW + 2, 0, 0, -cH, C[0]);
          p.tri(-cW, 0, cW, 0, 0, -cH, hero ? WHITE : C[3]);
          p.tri(-cW * 0.65, 0, cW * 0.45, 0, 0, -cH, hero ? WHITE : C[5]);
          p.line(0, 0, 0, -cH, WHITE);
        }

        // 6 Parabolic curling waterfall jets rendered in 3 seamless passes (zero bamboo segment seams!)
        for (const arc of crashArcs) {
          const headT = clamp(u * 2.4);
          const tailT = clamp((u - 0.26) * 1.45);
          if (tailT >= headT) continue;
          const segs = 14;
          const pts = [];
          for (let i = 0; i <= segs; i++) {
            const s = lerp(tailT, headT, i / segs);
            const x = arc.side * arc.reach * s;
            const y = Math.min(0, Math.max(Y_MIN + 8, -arc.peak * (4 * s * (1 - s * 0.72))));
            pts.push([x, y, Math.max(1.5, arc.w * (1 - s * 0.65) * wFade), s]);
          }
          // Pass 1: Continuous dark ocean outline
          for (let i = 1; i < pts.length; i++) {
            const [ax, ay, wa] = pts[i - 1], [bx, by, wb] = pts[i];
            p.beam(ax, ay, bx, by, (wa + wb) * 0.5 + 2.2, C[0]);
          }
          // Pass 2: Continuous rich hydro blue body
          for (let i = 1; i < pts.length; i++) {
            const [ax, ay, wa] = pts[i - 1], [bx, by, wb] = pts[i];
            p.beam(ax, ay, bx, by, (wa + wb) * 0.5, hero ? WHITE : C[3]);
          }
          // Pass 3: Continuous bright foam ridge & white highlight
          for (let i = 1; i < pts.length; i++) {
            const [ax, ay, wa, sa] = pts[i - 1], [bx, by, wb] = pts[i];
            p.beam(ax, ay, bx, by, (wa + wb) * 0.28, hero ? WHITE : C[5]);
            if (sa < 0.7) p.line(ax, ay, bx, by, WHITE);
          }
        }

        // Roaring white base surge foam
        const fR = 36 * (1 - fall * 0.9);
        if (fR > 3) {
          p.circle(0, -fR * 0.4, fR, hero ? WHITE : C[5]);
          p.circle(0, -fR * 0.5, fR * 0.64, WHITE);
        }
        if (u < 0.14) {
          flare(p, 0, -44, 112 * (1 - u / 0.14) + 22, 0.98, C);
        }
      }

      for (const delay of [0, 0.18]) {
        const gk = (t - (T_CLASH + delay)) / 0.58;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 20 + 146 * ease.outCubic(gk), SY, Math.max(2.4, 9 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16 && delay === 0);
        }
      }

      for (const d of drops) {
        const a = clamp(d.life / 0.28);
        const sp = Math.hypot(d.vx, d.vy) || 1;
        const ux = d.vx / sp;
        const uy = d.vy / sp;
        const len = Math.min(8, 1 + sp * 0.022);
        p.line(d.x - ux * len, d.y - uy * len, d.x, d.y, C[3], a);
        p.circle(d.x, d.y, Math.max(1.2, d.s * 0.62), C[5], a);
        p.px(d.x, d.y, WHITE);
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
