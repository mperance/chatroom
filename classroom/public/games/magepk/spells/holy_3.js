// 光系 3 阶 · 神圣天启 (Seraphic Apocalypse) — Tier 3 Grand Cathedral Seal, 3 Descending Holy Spears, 6 Golden Angelic Wings, Colossal Sacred Pillar & Starfall Blessing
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

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const SY = 0.20;

const T_SPEARS = 0.42;
const T_PILLAR = 0.86;
const T_NOVA = 2.48;
const DURATION = 3.75;

const HOLY_PAL = [
  "#381b07",
  "#763d0b",
  "#ba6e14",
  "#eba826",
  "#ffd450",
  "#ffec8f",
  "#fff9d2",
  "#ffffff"
];

export const meta = {
  name: "Seraphic Apocalypse",
  desc: "Tier-3 holy ultimate: a grand cathedral light seal and overhead golden halo open the heavens; three radiant spears pierce the ground before a colossal pillar of sacred light descends flanked by six sweeping golden seraphic wings, culminating in a golden supernova and blessing starfall.",
  tags: ["holy", "light", "seraph", "wings", "ultimate", "magic", "aoe", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: HOLY_PAL,
    seed: 77
  }
};

// Sweeping majestic layered golden seraphic wing (swept-back broad radiant feather blades — no comb sticks!)
function drawGoldenWing(p, side, yBase, spanX, archY, openK, C, fade) {
  if (openK <= 0.04 || fade <= 0.02) return;
  const segs = 14;
  const reachX = spanX * openK;
  const reachY = archY * openK;
  const spine = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const nx = side * (16 + reachX * Math.pow(u, 0.88));
    const ny = Math.max(-208, yBase - reachY * Math.sin(u * Math.PI * 0.78) + u * u * 18);
    spine.push([nx, ny, u]);
  }
  // Pass 1: Broad swept-back radiant feather plumes layered cleanly along the wing arch
  for (let i = 2; i <= segs; i++) {
    const [x0, y0, u] = spine[i - 1];
    const [x1, y1] = spine[i];
    const fLen = (16 + Math.sin(u * Math.PI) * 26) * openK;
    const tipX = x1 - side * (fLen * 0.42);
    const tipY = Math.min(-6, y1 + fLen * 0.92);
    p.tri(x0, y0, x1, y1, tipX, tipY, u < 0.55 ? C[4] : C[5], fade);
    p.line(x1, y1, tipX, tipY, C[6], fade);
  }
  // Pass 2: Glowing golden-white leading wing bone arch
  for (let i = 1; i <= segs; i++) {
    const [ax, ay] = spine[i - 1];
    const [bx, by, u] = spine[i];
    const w = Math.max(1.4, (7.2 * (1 - u * 0.72)) * openK);
    p.beam(ax, ay, bx, by, w + 1.8, C[3], fade);
    p.beam(ax, ay, bx, by, w, C[6], fade);
    p.line(ax, ay, bx, by, WHITE, fade);
    if (i % 4 === 0) p.glow(bx, by, 24, C[4], 0.28 * fade);
  }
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

  // 3 sacred golden spears stabbing down before the grand apocalypse pillar
  const spears = [
    { sx: -96, sy: -188, ex: -82, ey: 0, t0: T_SPEARS, tHit: T_SPEARS + 0.22, hit: false },
    { sx: 96, sy: -188, ex: 82, ey: 0, t0: T_SPEARS + 0.08, tHit: T_SPEARS + 0.30, hit: false },
    { sx: 0, sy: -196, ex: 0, ey: 0, t0: T_SPEARS + 0.16, tHit: T_SPEARS + 0.36, hit: false }
  ];

  // 3 pairs (6 wings) of golden seraphic wings unfurling cleanly inside canvas bounds
  const wingSpecs = [
    { y: -116, span: 138, arch: 62, delay: 0.04 },
    { y: -88, span: 122, arch: 44, delay: 0.10 },
    { y: -62, span: 98, arch: 26, delay: 0.16 }
  ];

  let t = 0;
  let pillarHit = false;
  let novaDone = false;

  function drawCathedralSeal(p, near) {
    const fade = smooth(0, 0.22, t) * (1 - smooth(T_NOVA + 0.2, DURATION - 0.18, t));
    if (fade <= 0.02) return;
    const hot = (t >= T_PILLAR && t < T_PILLAR + 0.12) || (t >= T_NOVA && t < T_NOVA + 0.1);
    const rx = lerp(52, 144, ease.outCubic(seg(t, 0, T_PILLAR + 0.2)));
    const ry = rx * SY;
    const spin = t * 0.72;
    const keep = (a) => (Math.sin(a) >= 0) === near;

    const steps = 80;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU + spin;
      if (!keep(a)) continue;
      p.dot(Math.cos(a) * rx, Math.sin(a) * ry, hot ? WHITE : near ? C[5] : C[3], fade);
      if (i % 2 === 0) {
        p.dot(Math.cos(a) * (rx * 0.78), Math.sin(a) * (ry * 0.78), hot ? WHITE : near ? C[4] : C[2], fade);
      }
      if (i % 10 === 0) {
        p.dot(Math.cos(a) * rx, Math.sin(a) * ry - 1, WHITE, fade);
      }
    }
    // Inscribed golden 6-pointed star (2 triangles)
    for (const off of [0, Math.PI / 3]) {
      for (let i = 0; i < 3; i++) {
        const a0 = -spin * 0.55 + off + (i * TAU) / 3;
        const a1 = -spin * 0.55 + off + ((i + 1) * TAU) / 3;
        if (((Math.sin(a0) + Math.sin(a1)) * 0.5 >= 0) !== near) continue;
        p.line(Math.cos(a0) * rx * 0.9, Math.sin(a0) * ry * 0.9, Math.cos(a1) * rx * 0.9, Math.sin(a1) * ry * 0.9, hot ? WHITE : near ? C[5] : C[3], fade * 0.88);
      }
    }
  }

  return {
    update(dt) {
      t += dt;

      // Ascending golden blessing motes during buildup
      if (t < T_PILLAR && R.chance(85 * dt)) {
        const x = R.range(-128, 128);
        ps.spawn(P.STAR, x, -2, -x * 0.35, -R.range(48, 130), R.range(0.35, 0.7), R.chance(0.55) ? WHITE : C[5], R.range(1.1, 2.5));
      }

      // 3 Spear strikes
      for (const sp of spears) {
        if (!sp.hit && t >= sp.tHit) {
          sp.hit = true;
          lights.add(sp.ex, -16, 78, WHITE, 0.85, 0.16);
          lights.add(sp.ex, -24, 110, C[4], 0.76, 0.44);
          for (let i = 0; i < 22; i++) {
            const a = -Math.PI * R.range(0.05, 0.95);
            const spd = R.range(85, 240);
            ps.spawn(P.SPARK, sp.ex, -4, Math.cos(a) * spd, Math.sin(a) * spd, R.range(0.2, 0.52));
          }
        }
      }

      // Grand Pillar descent
      if (!pillarHit && t >= T_PILLAR) {
        pillarHit = true;
        lights.add(0, -104, 175, C[4], 1.0, 1.0);
        lights.add(0, -18, 96, WHITE, 0.98, 0.22);
        for (let i = 0; i < 72; i++) {
          const a = -Math.PI * R.range(0.03, 0.97);
          const spd = R.range(115, 340);
          ps.spawn(P.SPARK, R.range(-24, 24), -4, Math.cos(a) * spd, Math.sin(a) * spd - 22, R.range(0.24, 0.68));
        }
      }

      // Continuous sacred starlight rising around pillar & wings
      if (t >= T_PILLAR && t < T_NOVA) {
        if (R.chance(85 * dt)) {
          ps.spawn(P.STAR, R.range(-132, 132), -R.range(6, 178), R.range(-22, 22), -R.range(24, 72), R.range(0.45, 0.95), R.chance(0.55) ? WHITE : C[5], R.range(1.2, 3.0));
        }
        if (R.chance(50 * dt)) {
          ps.spawn(P.EMBER, R.range(-78, 78), -R.range(4, 120), R.range(-24, 24), -R.range(36, 95), R.range(0.55, 1.05), C[5], 1.3);
        }
      }

      // Final Golden Supernova & Blessing Starfall
      if (!novaDone && t >= T_NOVA) {
        novaDone = true;
        lights.add(0, -96, 178, C[4], 1.0, 0.72);
        lights.add(0, -96, 86, WHITE, 0.98, 0.18);
        for (let i = 0; i < 78; i++) {
          const a = R.range(0, TAU);
          const spd = R.range(95, 330);
          ps.spawn(P.SPARK, R.range(-16, 16), -96 + R.range(-16, 16), Math.cos(a) * spd, Math.sin(a) * spd - 20, R.range(0.24, 0.68));
        }
        for (let i = 0; i < 52; i++) {
          ps.spawn(P.STAR, R.range(-148, 148), -R.range(40, 200), R.range(-18, 18), R.range(16, 56), Math.min(R.range(0.65, 1.15), DURATION - 0.1 - t), R.chance(0.55) ? WHITE : C[5], R.range(1.3, 3.0));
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
      drawCathedralSeal(p, false);

      // Overhead celestial golden ring portal in the sky
      const skyFade = smooth(0.08, 0.36, t) * (1 - smooth(T_NOVA + 0.12, DURATION - 0.25, t));
      if (skyFade > 0.02) {
        const rx = lerp(34, 96, ease.outCubic(seg(t, 0.08, T_PILLAR)));
        band(p, 0, -186, rx, 0.22, 4.8, skyFade * 0.92, C, () => true, t >= T_PILLAR && t < T_PILLAR + 0.12);
        p.glow(0, -186, 86, C[4], 0.42 * skyFade);
      }

      // Ground shockwaves (far half)
      for (const t0 of [T_PILLAR, T_NOVA]) {
        const gk = (t - t0) / 0.56;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 20 + 148 * ease.outCubic(gk), SY, Math.max(2.4, 9 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16);
        }
      }

      // 6 Sweeping Seraphic Angelic Golden Wings unfurling behind the pillar!
      if (t >= T_PILLAR && t < T_NOVA + 0.24) {
        const wingFade = t < T_NOVA ? 1 : 1 - seg(t, T_NOVA, T_NOVA + 0.24);
        for (const ws of wingSpecs) {
          const openK = ease.outBack(seg(t, T_PILLAR + ws.delay, T_PILLAR + ws.delay + 0.32), 1.35);
          const flap = Math.sin(t * 4.5 + ws.delay * 12) * 5;
          for (const side of [-1, 1]) {
            drawGoldenWing(p, side, ws.y, ws.span, ws.arch + flap, openK, C, wingFade);
          }
        }
      }

      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      drawCathedralSeal(p, true);

      // 3 Descending Radiant Holy Spears
      for (const sp of spears) {
        if (t < sp.t0 || t > T_PILLAR + 0.18) continue;
        const u = seg(t, sp.t0, sp.tHit);
        const k = ease.inQuad(u);
        const curX = lerp(sp.sx, sp.ex, k);
        const curY = lerp(sp.sy, sp.ey, k);
        const fade = t <= T_PILLAR ? 1 : 1 - seg(t, T_PILLAR, T_PILLAR + 0.18);
        const dx = sp.ex - sp.sx;
        const dy = sp.ey - sp.sy;
        const dl = Math.hypot(dx, dy) || 1;
        const ux = dx / dl;
        const uy = dy / dl;
        const tailX = curX - ux * 64;
        const tailY = Math.max(Y_MIN + 4, curY - uy * 64);
        p.beam(tailX, tailY, curX, curY, 5.2, C[3], fade);
        p.beam(tailX, tailY, curX, curY, 2.8, C[6], fade);
        p.line(tailX, tailY, curX, curY, WHITE, fade);
        if (t >= sp.tHit && t < sp.tHit + 0.16) {
          flare(p, sp.ex, -6, 44 * (1 - (t - sp.tHit) / 0.16), 0.92, C);
        }
      }

      // Colossal Sacred Apocalypse Pillar
      if (t >= T_PILLAR && t < T_NOVA + 0.18) {
        const open = ease.outBack(seg(t, T_PILLAR, T_PILLAR + 0.11), 1.3);
        const close = 1 - ease.inQuad(seg(t, T_NOVA - 0.08, T_NOVA + 0.18));
        const pulse = 1 + Math.sin(t * 32) * 0.06;
        const hw = 40 * open * close * pulse;
        const topY = -188;
        const hSpan = -topY;
        const hero = t < T_PILLAR + 0.095 || (t >= T_NOVA && t < T_NOVA + 0.08);

        if (hw > 1.2) {
          p.rect(-hw, topY, hw * 2, hSpan, hero ? C[5] : C[3]);
          p.rect(-hw * 0.78, topY, hw * 1.56, hSpan, hero ? WHITE : C[4]);
          p.rect(-hw * 0.56, topY, hw * 1.12, hSpan, hero ? WHITE : C[6]);
          p.rect(-hw * 0.34, topY, hw * 0.68, hSpan, WHITE);

          // Twin intertwined golden helix ribbons spiraling up the cathedral pillar
          for (let s = 0; s < 2; s++) {
            let px = 0;
            let py = -4;
            for (let i = 0; i <= 28; i++) {
              const u = i / 28;
              const ang = u * 11 - t * 13 + s * Math.PI;
              const nx = Math.cos(ang) * (hw * 1.32);
              const ny = lerp(-4, topY + 6, u);
              if (i > 0 && Math.sin(ang) >= -0.25) {
                p.beam(px, py, nx, ny, 2.8 * close, s === 0 ? WHITE : C[5]);
              }
              px = nx;
              py = ny;
            }
          }

          // Grand glowing cross-star halo hovering over the pillar heart
          const cy = -104;
          const sc = open * close;
          p.beam(0, cy - 42 * sc, 0, cy + 56 * sc, 5.5 * sc, C[4]);
          p.beam(-34 * sc, cy, 34 * sc, cy, 5.5 * sc, C[4]);
          p.beam(0, cy - 42 * sc, 0, cy + 56 * sc, 2.5 * sc, WHITE);
          p.beam(-34 * sc, cy, 34 * sc, cy, 2.5 * sc, WHITE);
          p.ring(0, cy, 22 * sc, 2.2 * sc, WHITE);
          // Perspective flat radiant base pool + upward light flames
          p.ellipse(0, 0, hw * 1.42, hw * 0.32, C[4]);
          p.ellipse(0, -1, hw * 1.0, hw * 0.22, WHITE);
          for (const sd of [-1, 1]) {
            p.tri(sd * hw * 0.55, 0, sd * hw * 1.2, 0, sd * hw * 1.55, -26 * open * close, C[5]);
          }
          for (let y = -18; y > topY + 12; y -= 40) {
            p.glow(0, y, hw * 2.6 + 24, C[4], 0.34 * close);
          }
        }
        if (t < T_PILLAR + 0.16) {
          flare(p, 0, -14, 118 * (1 - (t - T_PILLAR) / 0.16) + 18, 1.0, C);
        }
      }

      // Final Golden Supernova Ring (clamped strictly inside top border!)
      if (t >= T_NOVA && t < T_NOVA + 0.44) {
        const u = (t - T_NOVA) / 0.44;
        if (u < 0.24) {
          const fk = 1 - u / 0.24;
          p.circle(0, -96, 36 * fk + 14, C[5]);
          p.circle(0, -96, 24, WHITE);
          flare(p, 0, -96, 120 * fk + 24, 1.0, C);
        }
        const fadeR = clamp((0.88 - u) / 0.36);
        if (fadeR > 0.04) {
          const rad = 22 + 94 * ease.outCubic(u);
          p.ring(0, -96, rad, Math.max(2, 5.2 * (1 - u)), u < 0.25 ? WHITE : C[5], (v, ang) => (-96 + Math.sin(ang) * rad > 1 ? 0 : fadeR));
          p.ring(0, -96, rad * 0.72, Math.max(1.4, 3.2 * (1 - u)), C[4], (v, ang) => (-96 + Math.sin(ang) * rad * 0.72 > 1 ? 0 : fadeR * 0.85));
        }
      }

      // Ground shockwaves (near half)
      for (const t0 of [T_PILLAR, T_NOVA]) {
        const gk = (t - t0) / 0.56;
        if (gk > 0 && gk < 0.88) {
          const gf = clamp((0.88 - gk) / 0.34);
          band(p, 0, 0, 20 + 148 * ease.outCubic(gk), SY, Math.max(2.4, 9 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16);
        }
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
