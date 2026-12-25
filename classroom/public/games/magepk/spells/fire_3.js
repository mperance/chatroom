// 炎爆术 (Pyroblast) — Tier 3 Apocalyptic Solar Inferno, Molten Ritual Ring, Chain Detonations & Lava Crater
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Bits,
  Lights,
  Blazes,
  P,
  PF,
  B,
  Rng,
  fit,
  band,
  flare,
  sparkle,
  bolt,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  noise2,
  rand,
  fract,
  TAU,
  WHITE,
  hex,
  mix,
  scale
} from "../pixelfx-core/index.js";

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const SUN_Y = -148;
const SY = 0.25;

// 4-phase apocalyptic choreography (4.05s = 122 frames @ 30fps, zero wasted empty tail)
const T_COMPRESS = 1.02;
const T_DROP = 1.20;
const T_IMPACT = 1.44;
const T_FLASH_END = 1.54;
const T_CRATER_COOL = 3.32;
const DURATION = 4.05;

const PYRO_PAL = [
  "#260608",
  "#630d10",
  "#a81912",
  "#df3814",
  "#ff6b1a",
  "#ffad2e",
  "#ffe470",
  "#ffffff"
];
const OUTLINE = hex("#160a14");
const SOOT = hex("#0f0a12");

export const meta = {
  name: "Pyroblast",
  desc: "An apocalyptic tier-3 pyroblast: a molten ritual array condenses a massive churning mini-sun with solar prominences and orbital flame rings overhead, compresses, and slams into the earth in a blinding chain-detonation inferno with lava geysers, cracking molten earth, shock domes, and rising embers.",
  tags: ["fire", "pyroblast", "ultimate", "explosion", "lava", "sun", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: PYRO_PAL,
    stone: "#524359",
    seed: 77
  }
};

function drawRingFast(p, cx, cy, r, sy, c, a = 1, keep = null, tilt = 0, thick = false) {
  if (r < 1) return;
  const fc = typeof c === "function";
  const fa = typeof a === "function";
  const steps = Math.max(32, Math.ceil(r * 6.2));
  const ct = tilt ? Math.cos(tilt) : 1;
  const st = tilt ? Math.sin(tilt) : 0;
  for (let i = 0; i < steps; i++) {
    const g = (i / steps) * TAU;
    if (keep && !keep(g)) continue;
    const al = fa ? a(g) : a;
    if (al <= 0.02) continue;
    const col = fc ? c(g) : c;
    const lx = Math.cos(g) * r;
    const ly = Math.sin(g) * r * sy;
    const x = cx + lx * ct - ly * st;
    const y = cy + lx * st + ly * ct;
    if (al >= 0.98) p.px(x, y, col);
    else p.dot(x, y, col, al);
    if (thick) p.dot(x, y + 1, col, al * 0.78);
  }
}

export function create(o) {
  const F = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const s0 = hex(o.stone || "#524359");
  const st = [scale(s0, 0.5), s0, mix(scale(s0, 1.38), WHITE, 0.14)];
  const dustCol = mix(s0, F[2], 0.34);

  let blazes;
  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, F[6], F[5], F[3]],
    onLand: (x, y) => {
      if (t < DURATION - 1.2 && Math.abs(x) < 142) {
        blazes.add(x, y - 0.25, R.range(0.8, 1.45), R.range(0.55, 0.95));
      }
    }
  });
  blazes = new Blazes(ps);
  const rocks = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  // 12 Deep Molten Lava Cracks radiating across the floor
  const cracks = Array.from({ length: 12 }, (_, i) => {
    const a = 0.04 + (i / 11) * (Math.PI - 0.08) + R.range(-0.07, 0.07);
    const L = R.range(80, 146) * (Math.abs(Math.sin(a)) > 0.65 ? 0.56 : 1.0);
    const pts = bolt(R, 0, 0, Math.cos(a) * L, Math.sin(a) * L, { jag: 0.3, depth: 4 }).map(([x, z]) => [x, z * SY]);
    const mid = pts[Math.floor(pts.length * 0.5)];
    const fork = pts.length > 5
      ? bolt(
          R,
          mid[0],
          mid[1],
          mid[0] + Math.cos(a + R.sign() * 0.68) * L * 0.36,
          mid[1] + Math.sin(a + R.sign() * 0.68) * L * 0.36 * SY,
          { jag: 0.32, depth: 3 }
        )
      : null;
    return { pts, fork, L, cool: R.range(1.9, 2.5) };
  });

  // 10 whipping solar prominence arcs around the giant overhead pyroblast sun
  const prominences = Array.from({ length: 10 }, (_, i) => ({
    a0: (i / 10) * TAU,
    sp: R.range(1.6, 3.2) * (i % 2 ? 1 : -1),
    len: R.range(14, 24),
    curl: R.range(0.5, 0.95) * (i % 2 ? 1 : -1)
  }));

  // Staggered chain-detonation beats climbing into the sky + 4 dramatic curved lava geyser arcs!
  const chainBlasts = [
    { t: T_IMPACT + 0.12, x: -38, y: -46, r: 30, fired: false },
    { t: T_IMPACT + 0.22, x: 40, y: -56, r: 30, fired: false },
    { t: T_IMPACT + 0.34, x: 0, y: -112, r: 42, fired: false },
    { t: T_IMPACT + 0.48, x: 0, y: -156, r: 38, fired: false }
  ];
  const geysers = [
    { t: T_IMPACT + 0.16, x: -96, y: 2, h: 112, lean: -28, fired: false },
    { t: T_IMPACT + 0.24, x: 98, y: 3, h: 118, lean: 28, fired: false },
    { t: T_IMPACT + 0.36, x: -62, y: 12, h: 96, lean: -16, fired: false },
    { t: T_IMPACT + 0.44, x: 64, y: -8, h: 102, lean: 16, fired: false }
  ];

  // 26 radial explosion blast rays
  const blastRays = Array.from({ length: 26 }, (_, i) => ({
    a: -Math.PI * (0.03 + (i / 25) * 0.94) + R.range(-0.04, 0.04),
    r0: R.range(24, 52),
    len: R.range(68, 150)
  }));

  let t = 0;
  let impacted = false;

  const sunPosY = (tt) => {
    if (tt < T_DROP) return SUN_Y + Math.sin(tt * 9) * 2.5;
    const u = seg(tt, T_DROP, T_IMPACT);
    return lerp(SUN_Y, -14, ease.inCubic(u));
  };

  const sunRadius = (tt) => {
    if (tt < T_COMPRESS) return lerp(4, 34, ease.outCubic(seg(tt, 0, T_COMPRESS))) + Math.sin(tt * 24) * 1.4;
    if (tt < T_DROP) return lerp(34, 21, ease.inOutQuad(seg(tt, T_COMPRESS, T_DROP)));
    return lerp(21, 36, ease.outQuad(seg(tt, T_DROP, T_IMPACT)));
  };

  function triggerMainImpact() {
    lights.add(0, -68, 175, F[4], 1.15, 1.15);
    lights.add(0, -24, 120, F[6], 1.0, 0.7);
    lights.add(0, -18, 76, WHITE, 1.0, 0.22);

    // Massive dome of roaring fire puffs + towering volcanic central inferno column reaching y = -195!
    for (let i = 0; i < 66; i++) {
      const a = -Math.PI * R.range(0.01, 0.99);
      const d = R.range(4, 30);
      const sp = R.range(60, 265);
      ps.spawn(P.FIRE, Math.cos(a) * d, -14 + Math.sin(a) * d * 0.7, Math.cos(a) * sp, Math.sin(a) * sp * 0.85 - 50, R.range(0.55, 1.2), 0, R.range(8, 15), 0, R.chance(0.55) ? PF.SMOKES | PF.BIG : 0);
    }
    for (let i = 0; i < 30; i++) {
      ps.spawn(P.FIRE, R.range(-22, 22), -12, R.range(-36, 36), -R.range(180, 390), R.range(0.68, 1.25), 0, R.range(10, 16.5), R.range(0, 0.14), PF.SMOKES | PF.BIG);
    }
    // High rolling mushroom-inferno cap billowing across the sky!
    for (let i = 0; i < 30; i++) {
      const a = R.range(-Math.PI, 0);
      ps.spawn(P.SMOKE, Math.cos(a) * 34, -R.range(48, 115), Math.cos(a) * R.range(42, 118), -R.range(65, 170), R.range(1.2, 1.9), 0, R.range(11, 17), R.range(0.14, 0.4), PF.BIG);
    }
    for (let i = 0; i < 38; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const fast = i < 22;
      ps.spawn(P.SMOKE, dir * R.range(10, 30), -R.range(1, 8), dir * (fast ? R.range(145, 310) : R.range(55, 135)), -R.range(4, 24), R.range(1.1, 1.8), dustCol, fast ? R.range(6.5, 10.5) : R.range(8.5, 13), R.range(0, 0.08), PF.BIG);
    }
    // 145 blazing sparks, 56 rising embers, 12 burning firebombs, 28 heated rock chunks
    for (let i = 0; i < 145; i++) {
      const a = -Math.PI * R.range(0.02, 0.98);
      const sp = R.range(135, 420);
      ps.spawn(P.SPARK, R.range(-16, 16), -R.range(2, 18), Math.cos(a) * sp, Math.sin(a) * sp - 45, R.range(0.32, 0.95));
    }
    for (let i = 0; i < 56; i++) {
      const a = -Math.PI * R.range(0.04, 0.96);
      const sp = R.range(40, 175);
      ps.spawn(P.EMBER, R.range(-22, 22), -R.range(4, 24), Math.cos(a) * sp, Math.sin(a) * sp - 80, R.range(1.1, 2.2), R.chance(0.5) ? F[5] : F[3]);
    }
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + R.range(-1.25, 1.25);
      const sp = R.range(150, 290);
      ps.spawn(P.BRAND, 0, -14, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.6, 1.25));
    }
    for (let i = 0; i < 28; i++) {
      const a = -Math.PI / 2 + R.range(-1.2, 1.2);
      const sp = R.range(130, 320);
      rocks.add({
        kind: B.CHUNK,
        x: R.range(-16, 16),
        y: -4,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 1,
        drag: 0.34,
        bounce: 0.32,
        life: R.range(1.2, 2.0),
        a: R.range(0, TAU),
        va: R.range(-16, 16),
        s: R.int(1, 3),
        hot: R.chance(0.55)
      });
    }
  }

  function triggerChainBlast(cb) {
    lights.add(cb.x, cb.y, 90, F[5], 0.85, 0.55);
    for (let i = 0; i < 24; i++) {
      const a = R.range(0, TAU);
      const sp = R.range(35, 145);
      ps.spawn(P.FIRE, cb.x + Math.cos(a) * 6, cb.y + Math.sin(a) * 6, Math.cos(a) * sp, Math.sin(a) * sp - 35, R.range(0.45, 0.95), 0, R.range(6.5, 11.5), 0, R.chance(0.55) ? PF.SMOKES | PF.BIG : 0);
    }
    for (let i = 0; i < 32; i++) {
      const a = R.range(0, TAU);
      const sp = R.range(80, 230);
      ps.spawn(P.SPARK, cb.x, cb.y, Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.24, 0.65));
    }
  }

  function triggerGeyser(gz) {
    lights.add(gz.x, gz.y - 44, 68, F[5], 0.8, 0.45);
    for (let i = 0; i < 16; i++) {
      ps.spawn(P.FIRE, gz.x + R.range(-6, 6), gz.y - 2, R.range(-20, 20), -R.range(90, 210), R.range(0.4, 0.8), 0, R.range(5, 8.5), 0, R.chance(0.5) ? PF.SMOKES | PF.BIG : 0);
    }
    for (let i = 0; i < 22; i++) {
      const a = -Math.PI / 2 + R.range(-0.6, 0.6);
      const sp = R.range(90, 220);
      ps.spawn(P.SPARK, gz.x, gz.y - 2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.25, 0.65));
    }
  }

  // Draw the giant churning overhead Solar Pyroblast Orb + Solar Prominence Tongues!
  function drawGiantSun(p, sy, rad) {
    // Whipping solar prominence loops curling out of the sun's rim
    for (const pr of prominences) {
      const a = pr.a0 + t * pr.sp;
      const reach = (rad + pr.len * (0.7 + 0.3 * Math.sin(t * 9 + pr.a0 * 2))) * (t > T_COMPRESS && t < T_DROP ? 0.72 : 1);
      let px = Math.cos(a) * (rad * 0.85);
      let py = sy + Math.sin(a) * (rad * 0.85);
      for (let s = 1; s <= 6; s++) {
        const u = s / 6;
        const ang = a + pr.curl * u;
        const rNow = lerp(rad * 0.85, reach, u);
        const nx = Math.cos(ang) * rNow;
        const ny = sy + Math.sin(ang) * rNow;
        p.beam(px, py, nx, ny, Math.max(1, 5.2 * (1 - u * 0.78)), u < 0.3 ? F[6] : u < 0.68 ? F[4] : F[2], 1 - u * 0.45);
        px = nx;
        py = ny;
      }
    }

    // Boiling plasma sun disc with turbulent granulation & blazing white heart
    const rBox = Math.ceil(rad + 5);
    p.shade(-rBox, sy - rBox, rBox, sy + rBox, (x, y, out) => {
      const dx = x;
      const dy = y - sy;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const wob = 2.4 * noise2(Math.cos(ang) * 2.8 + t * 5.5, Math.sin(ang) * 2.8 - t * 4.8, o.seed);
      const rim = rad + wob;
      if (d > rim) return;
      const turb = noise2(dx * 0.11 + t * 4, dy * 0.11 - t * 5, o.seed + 19) * 0.28;
      const hot = 1 - d / rim + turb + (t >= T_COMPRESS && t < T_DROP ? 0.2 : 0);
      out.c = hot > 0.7 ? WHITE : hot > 0.54 ? F[6] : hot > 0.38 ? F[5] : hot > 0.24 ? F[4] : hot > 0.12 ? F[2] : F[1];
    });

    p.glow(0, sy, rad * 2.6, F[4], 0.62);
    p.glow(0, sy, rad * 1.15, WHITE, 0.45);
  }

  function drawMoltenArray(p, far) {
    if (t > T_CRATER_COOL + 0.3) return;
    const grow = ease.outCubic(seg(t, 0, 0.58));
    const fade = t < T_IMPACT ? 1 : 1 - smooth(T_IMPACT + 0.8, T_CRATER_COOL + 0.25, t);
    if (fade <= 0.03) return;
    const keep = far ? (g) => Math.sin(g) < 0 : (g) => Math.sin(g) >= 0;
    const hot = t >= T_COMPRESS && t < T_FLASH_END + 0.12;
    const spin = t * 3.6;

    drawRingFast(p, 0, 0, 126 * grow, SY, (g) => (Math.sin(g * 4 + spin) > 0.65 || hot ? WHITE : F[5]), fade, keep, 0, true);
    drawRingFast(p, 0, 0, 108 * grow, SY, F[4], fade * 0.9, keep);
    drawRingFast(p, 0, 0, 74 * grow, SY, hot ? WHITE : F[6], fade * 0.92, keep);

    // 24 fiery radial ticks around the ritual circle
    for (let i = 0; i < 24; i++) {
      const g = (i / 24) * TAU + t * 0.45;
      if ((Math.sin(g) < 0) !== far) continue;
      p.line(Math.cos(g) * 108 * grow, Math.sin(g) * 108 * grow * SY, Math.cos(g) * 126 * grow, Math.sin(g) * 126 * grow * SY, i % 3 === 0 ? WHITE : F[5], fade * 0.9);
    }

    // Counter-rotating blazing star pentagram/hexagram lines on the floor
    for (let tri = 0; tri < 2; tri++) {
      const off = tri * Math.PI + t * (tri === 0 ? 0.65 : -0.65);
      for (let k = 0; k < 3; k++) {
        const a0 = off + (k * TAU) / 3;
        const a1 = off + ((k + 1) * TAU) / 3;
        const p0 = [Math.cos(a0) * 74 * grow, Math.sin(a0) * 74 * grow];
        const p1 = [Math.cos(a1) * 74 * grow, Math.sin(a1) * 74 * grow];
        if ((p0[1] < 0) === far || (p1[1] < 0) === far) {
          p.line(p0[0], p0[1] * SY, p1[0], p1[1] * SY, hot ? WHITE : F[5], fade * 0.85);
        }
      }
    }
    if (!far) p.glow(0, 0, 90 * grow, F[3], 0.28 * fade);
  }

  function drawLavaCracks(p) {
    if (t < T_IMPACT) return;
    const grow = ease.outCubic(seg(t, T_IMPACT, T_IMPACT + 0.14));
    for (const c of cracks) {
      for (const path of c.fork ? [c.pts, c.fork] : [c.pts]) {
        const n = Math.max(1, Math.round((path.length - 1) * grow));
        for (let i = 0; i < n; i++) {
          const [x0, y0] = path[i];
          const [x1, y1] = path[i + 1];
          const d = Math.hypot(x0, y0 / SY) / c.L;
          const heat = clamp(1 - (t - T_IMPACT) / c.cool - d * 0.38);
          if (heat <= 0) continue;
          const col = heat > 0.8 ? WHITE : heat > 0.6 ? F[6] : heat > 0.42 ? F[5] : heat > 0.25 ? F[3] : F[1];
          const a = heat < 0.16 ? heat / 0.16 : 1;
          p.line(x0, y0, x1, y1, col, a);
          if (d < 0.6 && path === c.pts) p.line(x0, y0 + 1, x1, y1 + 1, heat > 0.5 ? F[4] : F[1], a);
          if (i % 3 === 0) p.glow(x0, y0, 12, F[4], 0.4 * heat);
        }
      }
    }
    // Scorched molten crater pool cooling slowly to soot then vanishing
    const age = t - T_IMPACT;
    const endFade = 1 - smooth(DURATION - 0.85, DURATION - 0.1, t);
    if (endFade <= 0.02) return;
    const rx = 74 * Math.min(1, age / 0.1);
    const ry = 10;
    for (let y = -2; y <= 4; y++) {
      for (let x = Math.floor(-rx); x <= Math.ceil(rx); x++) {
        const d = Math.hypot(x / rx, y / ry);
        if (d > 1) continue;
        const n = rand(x * 31 + y, o.seed + 7);
        const heat = Math.pow(clamp(1 - age / 2.2), 1.35) * (1.2 - d) - n * 0.3;
        if (heat > 0.06) {
          p.dot(x, y, F[clamp(Math.floor(heat * 7), 1, 7)], endFade);
        } else {
          p.dot(x, y, SOOT, (1 - d * 0.65) * endFade);
        }
      }
    }
    p.glow(0, 0, 68, F[3], 0.45 * clamp(1 - age / 2.1) * endFade);
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Ripping upward fire streams & embers straight into the giant overhead sun!
      if (t < T_DROP) {
        if (R.chance(72 * dt)) {
          const ang = R.range(0, TAU);
          const dist = R.range(72, 155);
          const sx = clamp(Math.cos(ang) * dist, X_MIN + 4, X_MAX - 4);
          const sy = clamp(SUN_Y + 45 + Math.sin(ang) * dist * 0.55, Y_MIN + 4, -2);
          ps.spawn(P.STREAK, sx, sy, -sx * 2.5, (SUN_Y - sy) * 2.5, R.range(0.22, 0.42), R.chance(0.5) ? F[6] : F[4], 1.25);
        }
        if (R.chance(48 * dt)) {
          const x = R.range(-115, 115);
          ps.spawn(P.FIRE, x, -2, -x * 0.7, -R.range(45, 120), R.range(0.32, 0.65), 0, R.range(2.5, 5), 0, 0);
        }
        if (R.chance(38 * dt)) {
          const x = R.range(-120, 120);
          ps.spawn(P.EMBER, x, -2, -x * 0.4, -R.range(55, 130), R.range(0.45, 0.85), F[5]);
        }
      }

      // Phase 2: Giant sun plunging downward trailing tight sparks & swept fiery puffs
      if (t >= T_DROP && t < T_IMPACT) {
        const sy = sunPosY(t);
        if (R.chance(120 * dt)) {
          ps.spawn(P.SPARK, R.range(-28, 28), sy - R.range(0, 14), R.range(-140, 140), -R.range(80, 210), R.range(0.16, 0.38));
        }
        if (R.chance(70 * dt)) {
          ps.spawn(P.FIRE, R.range(-18, 18), sy - R.range(14, 30), R.range(-35, 35), -R.range(45, 110), R.range(0.18, 0.34), 0, R.range(5, 9), 0, 0);
        }
        if (R.chance(45 * dt)) {
          ps.spawn(P.EMBER, R.range(-24, 24), sy - 10, R.range(-45, 45), -R.range(40, 110), R.range(0.32, 0.6), F[5]);
        }
      }

      // Phase 3: Main Impact + Chain Detonations + Perimeter Lava Geysers!
      if (!impacted && t >= T_IMPACT) {
        impacted = true;
        triggerMainImpact();
      }
      for (const cb of chainBlasts) {
        if (!cb.fired && t >= cb.t) {
          cb.fired = true;
          triggerChainBlast(cb);
        }
      }
      for (const gz of geysers) {
        if (!gz.fired && t >= gz.t) {
          gz.fired = true;
          triggerGeyser(gz);
        }
      }

      // Continuous inferno fire column & crack embers during climax
      if (t >= T_IMPACT && t < T_IMPACT + 1.55) {
        const heatK = 1 - (t - T_IMPACT) / 1.55;
        if (R.chance(55 * heatK * dt)) {
          ps.spawn(P.FIRE, R.range(-26, 26), -R.range(4, 28), R.range(-28, 28), -R.range(75, 175), R.range(0.45, 0.95), 0, R.range(6.5, 12), 0, PF.SMOKES | PF.BIG);
        }
        if (R.chance(40 * heatK * dt)) {
          const c = R.pick(cracks);
          const pt = R.pick(c.pts);
          ps.spawn(P.EMBER, pt[0], pt[1] - 1, R.range(-18, 18), -R.range(30, 85), R.range(0.55, 1.1), F[5]);
        }
      }

      rocks.update(dt);
      blazes.update(dt);
      ps.update(dt);
      lights.update(dt);

      for (let i = ps.list.length - 1; i >= 0; i--) {
        const pt = ps.list[i];
        if (pt.x < X_MIN || pt.x > X_MAX || pt.y < Y_MIN || pt.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.5) {
          pt.life = Math.min(pt.life, Math.max(0.01, DURATION - 0.08 - t));
        }
      }
      for (let i = rocks.list.length - 1; i >= 0; i--) {
        const b = rocks.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          rocks.list.splice(i, 1);
        } else if (t > DURATION - 0.5) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.08 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.04) return;
      drawLavaCracks(p);
      drawMoltenArray(p, true);

      // Far halves of twin tilted orbital flame rings spinning around the overhead sun!
      if (t < T_IMPACT) {
        const sy = sunPosY(t);
        const rr = sunRadius(t) * 1.65;
        drawRingFast(p, 0, sy, rr, 0.34, F[5], 0.9, (g) => Math.sin(g) < 0, 0.42 + t * 0.4);
        drawRingFast(p, 0, sy, rr * 0.92, 0.34, F[6], 0.85, (g) => Math.sin(g) < 0, -0.42 - t * 0.45);
      }

      // Far halves of 3 staggered fiery ground shockwaves
      for (let i = 0; i < 3; i++) {
        const k = (t - (T_IMPACT + i * 0.14)) / 0.68;
        if (k > 0 && k < 1) {
          band(p, 0, 0, 12 + 162 * ease.outCubic(k), SY * 0.92, Math.max(1.4, (7 - i * 1.2) * (1 - k)), 1.15 - k, [F[1], F[3], F[5], WHITE], (g) => Math.sin(g) < 0, k < 0.15);
        }
      }

      ps.draw(p, "back");
      blazes.drawBack(p);
    },

    draw(p) {
      if (t >= DURATION - 0.04) return;

      // Phase 1 & 2: Giant Solar Pyroblast Orb + Near Orbital Flame Rings + Plunge Speed Lines
      if (t < T_IMPACT) {
        const sy = sunPosY(t);
        const rad = sunRadius(t);
        if (t >= T_DROP) {
          // Crisp solid-color tapered comet flame blades behind the plunging sun (zero checkerboard dither!)
          const u = seg(t, T_DROP, T_IMPACT);
          const wakeH = Math.min(120, sy - (Y_MIN + 10));
          const blades = [
            { ox: 0, w: rad * 1.15, h: wakeH, col: F[2] },
            { ox: 0, w: rad * 0.84, h: wakeH * 0.85, col: F[4] },
            { ox: 0, w: rad * 0.52, h: wakeH * 0.65, col: F[6] },
            { ox: -rad * 0.55, w: rad * 0.36, h: wakeH * 0.72, col: F[3] },
            { ox: rad * 0.55, w: rad * 0.36, h: wakeH * 0.72, col: F[3] }
          ];
          for (const bl of blades) {
            const topY = Math.max(Y_MIN + 6, sy - bl.h);
            p.tri(bl.ox - bl.w * 0.5, sy - 4, bl.ox + bl.w * 0.5, sy - 4, bl.ox + Math.sin(t * 32 + bl.ox) * 3, topY, bl.col);
          }
          for (let i = -3; i <= 3; i++) {
            const x = i * 11;
            const yTop = Math.max(Y_MIN + 6, sy - 110 * u);
            p.line(x, yTop, x, sy - rad * 0.3, (v) => (v > 0.62 ? WHITE : v > 0.28 ? F[5] : F[3]), (v) => v * 0.9);
          }
        }
        drawGiantSun(p, sy, rad);
        const rr = rad * 1.65;
        drawRingFast(p, 0, sy, rr, 0.34, (g) => (Math.sin(g * 3 + t * 10) > 0.6 ? WHITE : F[5]), 0.95, (g) => Math.sin(g) >= 0, 0.42 + t * 0.4, true);
        drawRingFast(p, 0, sy, rr * 0.92, 0.34, (g) => (Math.sin(g * 3 - t * 11) > 0.6 ? WHITE : F[6]), 0.9, (g) => Math.sin(g) >= 0, -0.42 - t * 0.45);

        // Compression blinding flare right before plunging!
        if (t >= T_COMPRESS && t < T_DROP) {
          const ck = seg(t, T_COMPRESS, T_DROP);
          flare(p, 0, sy, 32 + 54 * ck, 0.95, [F[3], F[5], WHITE]);
        }
      }

      drawMoltenArray(p, false);

      // Phase 3: Impact Hero Flash + Expanding Blazing Solar Fire-Dome + Shockwaves + Geysers!
      if (t >= T_IMPACT) {
        const u = t - T_IMPACT;

        // Near halves of 3 ground shockwaves
        for (let i = 0; i < 3; i++) {
          const k = (t - (T_IMPACT + i * 0.14)) / 0.68;
          if (k > 0 && k < 1) {
            band(p, 0, 0, 12 + 162 * ease.outCubic(k), SY * 0.92, Math.max(1.4, (7 - i * 1.2) * (1 - k)), 1.15 - k, [F[1], F[3], F[5], WHITE], (g) => Math.sin(g) >= 0, k < 0.15);
          }
        }

        // Blinding White-Gold Hero Flash Frames + Giant Hemisphere Fire Dome!
        if (u < 0.11) {
          const fk = 1 - u / 0.11;
          p.glow(0, -64, 172, WHITE, 0.95 * fk);
          p.glow(0, -28, 145, F[5], 0.9 * fk);
          const domeR = lerp(44, 72, 1 - fk);
          p.circle(0, -14, domeR + 4, F[3], 0.95);
          p.circle(0, -14, domeR, F[6], 0.95);
          p.circle(0, -14, domeR * 0.72, WHITE);
          flare(p, 0, -24, 155 * fk + 28, 1.0, [F[3], F[5], WHITE]);
        }

        // Expanding double-shell Atmospheric Heat Shockwave Dome
        const domeK = u / 0.72;
        if (domeK < 1) {
          const rOuter = 30 + 186 * ease.outCubic(domeK);
          const rInner = Math.max(10, rOuter - 14 * (1 - domeK * 0.35));
          const drawDome = (rad, col, al, thick) => {
            const steps = Math.ceil(rad * 3.5);
            for (let i = 0; i <= steps; i++) {
              const ang = -Math.PI + (i / steps) * Math.PI;
              const x = Math.cos(ang) * rad;
              const y = -12 + Math.sin(ang) * rad;
              if (y > 2 || Math.abs(x) > OX - 5 || y < -OY + 5) continue;
              p.dot(x, y, col, al);
              if (thick) p.dot(x, y + 1, col, al * 0.75);
            }
          };
          drawDome(rOuter, domeK < 0.28 ? WHITE : F[5], 1.05 - domeK, true);
          drawDome(rInner, F[3], (0.85 - domeK * 0.85), false);
        }

        // 26 Explosive radial speed lines
        const rayK = u / 0.34;
        if (rayK < 1) {
          for (const ray of blastRays) {
            const d0 = ray.r0 + 88 * ease.outQuad(rayK);
            const d1 = d0 + ray.len * (1 - rayK * 0.65);
            const y0 = -14 + Math.sin(ray.a) * d0;
            const y1 = clamp(-14 + Math.sin(ray.a) * d1, Y_MIN + 3, 0);
            if (y0 > 0) continue;
            p.line(Math.cos(ray.a) * d0, y0, clamp(Math.cos(ray.a) * d1, X_MIN + 3, X_MAX - 3), y1, (v) => (v > 0.62 ? WHITE : F[5]), (1 - rayK) * 0.95);
          }
        }

        // Chain detonation air flash rings
        for (const cb of chainBlasts) {
          const ck = (t - cb.t) / 0.36;
          if (ck > 0 && ck < 1) {
            if (ck < 0.2) {
              p.circle(cb.x, cb.y, cb.r * (0.65 + 0.35 * (1 - ck / 0.2)), F[5]);
              p.circle(cb.x, cb.y, cb.r * 0.55, WHITE);
            }
            p.ring(cb.x, cb.y, cb.r * (0.6 + 1.8 * ease.outCubic(ck)), Math.max(1, 2.8 * (1 - ck)), ck < 0.3 ? WHITE : F[5], 1 - ck);
          }
        }

        // Mid-air volcanic shockwave ring & warm inner column glow (real P.FIRE/P.SMOKE forms the organic stem!)
        const midK = (u - 0.16) / 0.52;
        if (midK > 0 && midK < 1) {
          band(p, 0, -108, 18 + 116 * ease.outCubic(midK), 0.24, Math.max(1.2, 4.5 * (1 - midK)), 1 - midK, [F[2], F[4], F[6], WHITE]);
        }
        if (u < 0.85) {
          p.glowLine(0, -165 * ease.outExpo(clamp(u / 0.2)), 0, -12, 34, F[4], 0.4 * (1 - u / 0.85));
        }

        // Pyroclastic volcanic lightning crackling inside the inferno cloud!
        if (u > 0.08 && u < 1.15) {
          const lFade = 1 - smooth(0.75, 1.15, u);
          const lr = new Rng(o.seed * 53 + Math.floor(t * 18) * 97);
          for (let i = 0; i < 3; i++) {
            const x0 = lr.range(-36, 36);
            const y0 = lr.range(-155, -70);
            const x1 = x0 + lr.range(-55, 55);
            const y1 = y0 + lr.range(24, 64);
            const pts = bolt(lr, x0, y0, clamp(x1, X_MIN + 8, X_MAX - 8), clamp(y1, Y_MIN + 8, -10), { jag: 0.36, depth: 3 });
            for (let k = 0; k < pts.length - 1; k++) {
              p.line(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], k % 2 === 0 ? WHITE : F[6], 0.9 * lFade);
              p.line(pts[k][0] + 1, pts[k][1], pts[k + 1][0] + 1, pts[k + 1][1], F[4], 0.55 * lFade);
            }
          }
        }

        // 4 Curved Organic Lava Geyser Plumes erupting outward!
        for (const gz of geysers) {
          const gk = (t - gz.t) / 0.72;
          if (gk > 0 && gk < 1) {
            const w = 15 * (1 - ease.outCubic(gk));
            const curH = gz.h * ease.outExpo(clamp(gk * 4.2));
            if (w >= 1) {
              let px = gz.x;
              let py = gz.y;
              for (let s = 1; s <= 10; s++) {
                const q = s / 10;
                const nx = clamp(gz.x + gz.lean * q * q + Math.sin(q * 8 - gk * 14) * 3, X_MIN + 6, X_MAX - 6);
                const ny = Math.max(Y_MIN + 8, gz.y - curH * q);
                const sw = Math.max(1.2, w * (1 - q * 0.78) * (q < 0.25 ? 1.3 : 1));
                p.beam(px, py, nx, ny, sw + 2, F[2], (1 - gk * 0.8) * 0.8);
                p.beam(px, py, nx, ny, sw, q < 0.35 && gk < 0.35 ? WHITE : q < 0.65 ? F[5] : F[3], (1 - gk * 0.75));
                px = nx;
                py = ny;
              }
              p.glow(gz.x + gz.lean * 0.3, gz.y - curH * 0.4, 24, F[4], 0.42 * (1 - gk));
            }
            band(p, gz.x, gz.y, 5 + 38 * ease.outCubic(gk), SY, Math.max(1, 3.5 * (1 - gk)), 1 - gk, [F[2], F[4], F[6], WHITE]);
          }
        }
      }

      // Tumbling magma-heated rock chunks
      for (const b of rocks.list) {
        const r = 0.9 + b.s * 0.7;
        const fade = clamp(b.life / 0.4);
        p.circle(b.x, b.y, r + 0.7, OUTLINE, fade);
        p.circle(b.x, b.y, r, b.hot && b.life > 0.7 ? F[4] : b.s > 2 ? st[2] : st[1], fade);
        if (b.hot && b.life > 0.7) p.px(b.x - 1, b.y - 1, F[6]);
      }

      ps.draw(p, "front");
      if (t >= T_IMPACT && t < T_IMPACT + 0.9) {
        p.glow(0, -56, 165, F[4], 0.52 * Math.exp(-(t - T_IMPACT) / 0.25));
      }
      lights.draw(p);
    }
  };
}
