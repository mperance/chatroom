// 超位魔法 · 苍穹星陨断罪 (Super-Tier Magic: Celestial Cataclysm)
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Bits,
  Lights,
  P,
  PF,
  B,
  Rng,
  fit,
  band,
  flare,
  sparkle,
  crystal,
  bolt,
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  noise2,
  fract,
  TAU,
  WHITE,
  hex,
  mix,
  scale
} from "../pixelfx-core/index.js";

// Canvas & timeline constants
const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const SKY_Y = -182;
const TOP = -218;
const SY = 0.25;

// Tightened, punchier 5-phase choreography (4.25s = 128 frames @ 30fps, zero wasted empty tail)
const T_CIRCLE_END = 0.72;
const T_RUNES_START = 0.32;
const T_RUNES_END = 0.92;
const T_SKY_OPEN = 0.28;
const T_IMPLODE = 1.24;
const T_IMPACT = 1.52;
const T_FLASH_END = 1.60;
const T_BREAK = 3.02;
const T_GONE = 3.92;
const DURATION = 4.25;

// Geometry radii
const R_OUT = 134;
const R_MID = 116;
const R_IN = 80;
const R_RUNE = 98;
const N_RUNES = 12;
const COL_W = 26;

// Cosmic Super-Tier Palettes: void violet -> royal arcane -> electric cyan -> celestial gold -> pure white
const DEFAULT_PALETTE = [
  "#100624",
  "#2a0f5c",
  "#581c9c",
  "#7e3af2",
  "#22d3ee",
  "#99f6ff",
  "#fef08a",
  "#ffffff"
];
const DEFAULT_GOLD = [
  "#381705",
  "#78350f",
  "#c26d0a",
  "#f59e0b",
  "#fde047",
  "#fef9c3",
  "#ffffff"
];

export const meta = {
  name: "Super-Tier Cataclysm",
  desc: "Triple counter-rotating celestial arrays and a 3D sky armillary sphere ignite 12 runes, tear open an orbital void rift, and slam a multi-layered double-helix astral pillar into the earth with crystal monoliths, shock domes, secondary star pillars, and shattering stardust.",
  tags: ["arcane", "holy", "super-tier", "ultimate", "magic", "circle", "beam", "explosion", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: DEFAULT_PALETTE,
    gold: DEFAULT_GOLD,
    stone: "#564c68",
    seed: 42
  }
};

// --- Portable high-speed helpers ---
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[((Math.floor(y) & 3) << 2) | (Math.floor(x) & 3)];
const CROSS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const OUTLINE = hex("#140b22");

const SIGILS = [
  ["..#..", ".#.#.", "#.#.#", "..#..", ".###.", "..#..", ".#.#."],
  ["#...#", ".#.#.", "..#..", ".###.", "..#..", ".#.#.", "#...#"],
  ["#....", "##...", "#.#..", "#..#.", "#.#..", "##...", "#...."],
  ["..#..", "#.#.#", ".###.", "..#..", "..#..", ".#.#.", "#...#"],
  ["#.#.#", "#.#.#", "#####", "..#..", "..#..", "..#..", ".###."],
  ["#...#", "##.##", "#.#.#", "#...#", "#.#.#", "##.##", "#...#"],
  ["..#..", ".#.#.", "#...#", ".#.#.", "..#..", "..#..", "..#.."],
  ["#..#.", "#.#..", "##...", "#....", "##...", "#.#..", "#..#."]
];

function drawSigil(p, i, x, y, c, a = 1, edge = 0) {
  const g = SIGILS[((i % SIGILS.length) + SIGILS.length) % SIGILS.length];
  const X = Math.round(x) - 2;
  const Y = Math.round(y) - 3;
  if (edge) {
    for (const [dx, dy] of CROSS) p.sprite(g, {}, X + dx, Y + dy, { tint: edge, a });
  }
  p.sprite(g, {}, X, Y, { tint: c, a });
}

// Fast parametric tilted ellipse ring (30x faster than full-box p.shade, supports arbitrary 2D tilt!)
function drawFastRing(p, cx, cy, r, sy, c, a = 1, keep = null, tilt = 0, doubleThick = false) {
  if (r < 1) return;
  const fc = typeof c === "function";
  const fa = typeof a === "function";
  const steps = Math.max(32, Math.ceil(r * 6.4));
  const cosT = tilt ? Math.cos(tilt) : 1;
  const sinT = tilt ? Math.sin(tilt) : 0;
  for (let i = 0; i < steps; i++) {
    const g = (i / steps) * TAU;
    if (keep && !keep(g)) continue;
    const al = fa ? a(g) : a;
    if (al <= 0.02) continue;
    const col = fc ? c(g) : c;
    const lx = Math.cos(g) * r;
    const ly = Math.sin(g) * r * sy;
    const x = cx + lx * cosT - ly * sinT;
    const y = cy + lx * sinT + ly * cosT;
    if (al >= 0.98) p.px(x, y, col);
    else p.dot(x, y, col, al);
    if (doubleThick) {
      if (al >= 0.98) p.px(x, y + 1, col);
      else p.dot(x, y + 1, col, al * 0.75);
    }
  }
}

function makeArcPaths(r, x0, y0, x1, y1, jag = 0.34, forkCount = 2) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  const depth = Math.max(2, Math.min(5, Math.round(Math.log2(Math.max(4, L) / 2.2))));
  const main = bolt(r, x0, y0, x1, y1, { jag, depth });
  const paths = [{ pts: main, w: 1 }];
  for (let k = 0; k < forkCount && main.length > 4; k++) {
    const idx = 1 + Math.floor(r.next() * (main.length - 2));
    const [x, y] = main[idx];
    const [px, py] = main[idx - 1];
    const ang = Math.atan2(y - py, x - px) + (r.next() < 0.5 ? -1 : 1) * (0.45 + r.next() * 0.65);
    const len = L * 0.42 * (0.45 + 0.55 * r.next()) * (1 - idx / main.length);
    if (len > 4) {
      paths.push({
        pts: bolt(r, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, { jag: jag * 1.15, depth: Math.max(1, depth - 2) }),
        w: 0.55
      });
    }
  }
  return paths;
}

function drawArcPaths(p, paths, cols, k = 1, glowK = 0.36) {
  if (k <= 0.02) return;
  for (const path of paths) {
    for (let i = 0; i < path.pts.length - 1; i++) {
      const [ax, ay] = path.pts[i];
      const [bx, by] = path.pts[i + 1];
      p.line(ax, ay, bx, by, path.w >= 1 && k > 0.25 ? cols.core : cols.body, k);
      if (k > 0.35 && path.w >= 1) {
        p.line(ax + 1, ay, bx + 1, by, cols.body, k * 0.72);
      }
      if (i % 3 === 0) {
        p.glow(ax, ay, (path.w >= 1 ? 9 : 5) * (0.5 + 0.5 * k), cols.glow, glowK * k * path.w);
      }
    }
  }
}

function drawPolygonPlane(p, cx, cy, r, sy, sides, rot, c, a, far, drawPct = 1) {
  if (drawPct <= 0 || a <= 0.02) return;
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const ang = rot + (i * TAU) / sides;
    pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }
  const totalEdges = sides * drawPct;
  for (let i = 0; i < sides; i++) {
    const segPct = clamp(totalEdges - i);
    if (segPct <= 0) continue;
    const p0 = pts[i];
    const p1 = pts[(i + 1) % sides];
    let u0 = 0;
    let u1 = segPct;
    const v0 = p0[1];
    const v1 = p1[1];
    if ((v0 < 0) !== (v1 < 0)) {
      const uc = v0 / (v0 - v1);
      if ((v0 < 0) === far) u1 = Math.min(u1, uc);
      else u0 = uc;
    } else if ((v0 < 0) !== far) {
      continue;
    }
    if (u1 <= u0) continue;
    const xa = cx + p0[0] + (p1[0] - p0[0]) * u0;
    const ya = cy + (v0 + (v1 - v0) * u0) * sy;
    const xb = cx + p0[0] + (p1[0] - p0[0]) * u1;
    const yb = cy + (v0 + (v1 - v0) * u1) * sy;
    p.line(xa, ya, xb, yb, c, a);
  }
}

function drawRockChip(p, b, st) {
  const r = 0.9 + b.s * 0.7;
  const fade = clamp(b.life / 0.4);
  const x = Math.round(b.x);
  const y = Math.round(b.y);
  p.circle(x, y, r + 0.7, OUTLINE, fade);
  p.circle(x, y, r, b.s > 2 ? st[3] : st[2], fade);
  p.px(x - 1, y - 1, st[3]);
}

export function create(o) {
  const C = fit(o.palette, 8);
  const G = fit(o.gold || DEFAULT_GOLD, 7);
  const R = new Rng(o.seed);
  const s0 = hex(o.stone || "#564c68");
  const st = [scale(s0, 0.5), scale(s0, 0.8), s0, mix(scale(s0, 1.45), WHITE, 0.14)];
  const dustCol = mix(s0, C[3], 0.28);

  const ps = new Particles({
    rng: R,
    ground: () => 0,
    sparks: [WHITE, G[5], C[5], C[3]],
    haze: C[4]
  });
  const chips = new Bits({ ground: () => 0 });
  const lights = new Lights();

  // Internal high-contrast vertical energy strands (bright + dark void striations)
  const strands = Array.from({ length: 14 }, (_, idx) => ({
    o: R.range(-0.88, 0.88),
    w: R.range(0.035, 0.085),
    f: R.range(2.6, 6.0),
    ph: R.range(0, TAU),
    dark: idx % 4 === 0
  }));

  // 12 radial molten-arcane floor cracks
  const cracks = Array.from({ length: 12 }, (_, i) => {
    const a = 0.05 + (i / 11) * (Math.PI - 0.1) + R.range(-0.07, 0.07);
    const L = R.range(76, 140) * (Math.abs(Math.sin(a)) > 0.65 ? 0.55 : 1.0);
    const pts = bolt(R, 0, 0, Math.cos(a) * L, Math.sin(a) * L, { jag: 0.28, depth: 4 }).map(([x, z]) => [x, z * SY]);
    const mid = pts[Math.floor(pts.length * 0.52)];
    const fork = pts.length > 5
      ? bolt(
          R,
          mid[0],
          mid[1],
          mid[0] + Math.cos(a + R.sign() * 0.65) * L * 0.36,
          mid[1] + Math.sin(a + R.sign() * 0.65) * L * 0.36 * SY,
          { jag: 0.32, depth: 3 }
        )
      : null;
    return { pts, fork, L, cool: R.range(1.9, 2.35) };
  });

  // 6 Erupting Astral Crystal Monoliths bursting outward around the ground circle at impact!
  const monoliths = [
    { x: -102, y: -4, h: 46, w: 8, lean: -0.34, delay: 0.04, back: true, ramp: [C[1], C[2], C[3], C[4], C[5], WHITE] },
    { x: 106, y: -5, h: 48, w: 8, lean: 0.34, delay: 0.06, back: true, ramp: [C[1], C[2], C[3], C[4], C[5], WHITE] },
    { x: -66, y: -12, h: 36, w: 6, lean: -0.22, delay: 0.09, back: true, ramp: [G[1], G[2], G[3], G[4], G[5], WHITE] },
    { x: 68, y: -11, h: 38, w: 6, lean: 0.24, delay: 0.08, back: true, ramp: [G[1], G[2], G[3], G[4], G[5], WHITE] },
    { x: -84, y: 12, h: 40, w: 7, lean: -0.28, delay: 0.11, back: false, ramp: [C[1], C[2], C[3], C[4], C[5], WHITE] },
    { x: 86, y: 11, h: 42, w: 7, lean: 0.28, delay: 0.10, back: false, ramp: [C[1], C[2], C[3], C[4], C[5], WHITE] }
  ];

  // 4 Secondary satellite star-pillars with pre-telegraph floor sigils
  const subBursts = [
    { warn: T_IMPACT + 0.08, t: T_IMPACT + 0.28, x: -94, y: 2, fired: false, r: 44 },
    { warn: T_IMPACT + 0.24, t: T_IMPACT + 0.44, x: 96, y: 3, fired: false, r: 46 },
    { warn: T_IMPACT + 0.42, t: T_IMPACT + 0.62, x: -56, y: 14, fired: false, r: 40 },
    { warn: T_IMPACT + 0.58, t: T_IMPACT + 0.78, x: 58, y: -9, fired: false, r: 42 }
  ];

  // Impact radial speed-burst rays (for explosive anime punch!)
  const impactRays = Array.from({ length: 24 }, (_, i) => ({
    a: -Math.PI * (0.04 + (i / 23) * 0.92) + R.range(-0.04, 0.04),
    r0: R.range(24, 48),
    len: R.range(60, 145),
    gold: i % 2 === 0
  }));

  // Cosmic sky accretion spiral arms around the rift
  const riftArms = Array.from({ length: 18 }, (_, i) => ({
    a0: (i / 18) * TAU,
    r: R.range(26, 78),
    sp: R.range(2.2, 4.5),
    col: i % 3 === 0 ? G[5] : i % 2 === 0 ? C[5] : C[3]
  }));

  const X_MIN = -OX + 5;
  const X_MAX = W_CANVAS - OX - 5;
  const Y_MIN = -OY + 5;
  const Y_MAX = H_CANVAS - OY - 5;

  let t = 0;
  let impacted = false;
  let shattered = false;
  const runeLitAt = (k) => T_RUNES_START + (k / (N_RUNES - 1)) * (T_RUNES_END - T_RUNES_START);
  const runeOutAt = (k) => T_BREAK + 0.1 + k * 0.055;
  const runeExploded = new Array(N_RUNES).fill(false);

  function arrayIntensity() {
    if (t < T_RUNES_START) return 0.75 * smooth(0, 0.12, t);
    if (t < T_IMPACT) return 0.75 + 0.55 * smooth(T_RUNES_START, T_IMPACT, t);
    if (t < T_FLASH_END + 0.1) return 1.4;
    if (t < T_BREAK) return 1.05;
    return 1.05 * (1 - smooth(T_BREAK, T_GONE, t));
  }

  function triggerMainImpact() {
    lights.add(0, -90, 150, C[4], 0.95, 0.85);
    lights.add(0, -16, 125, G[5], 0.95, 0.65);
    lights.add(0, -10, 72, WHITE, 0.9, 0.18);

    // Massive upward & radial spark storm
    for (let i = 0; i < 140; i++) {
      const a = -Math.PI * R.range(0.02, 0.98);
      const sp = R.range(130, 410);
      ps.spawn(P.SPARK, R.range(-18, 18), -R.range(0, 12), Math.cos(a) * sp, Math.sin(a) * sp - 40, R.range(0.32, 0.95));
    }
    // Radiant stardust crosses exploding skyward
    for (let i = 0; i < 48; i++) {
      const a = -Math.PI * R.range(0.05, 0.95);
      const sp = R.range(80, 260);
      ps.spawn(P.STAR, R.range(-20, 20), -R.range(2, 24), Math.cos(a) * sp, Math.sin(a) * sp - 25, R.range(0.5, 1.25), R.chance(0.45) ? WHITE : R.chance(0.5) ? G[5] : C[5], R.range(1.2, 2.9));
    }
    // Flying shattered earth chunks
    for (let i = 0; i < 28; i++) {
      const a = -Math.PI / 2 + R.range(-1.25, 1.25);
      const sp = R.range(110, 300);
      chips.add({
        kind: B.CHUNK,
        x: R.range(-20, 20),
        y: -2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 1,
        drag: 0.35,
        bounce: 0.32,
        life: R.range(1.0, 1.7),
        a: R.range(0, TAU),
        va: R.range(-15, 15),
        s: R.int(1, 3)
      });
    }
    // Roaring luminous dust & arcane shock-clouds surging left & right along floor
    for (let i = 0; i < 42; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const fast = i < 26;
      const sp = fast ? R.range(150, 320) : R.range(55, 145);
      ps.spawn(
        P.SMOKE,
        dir * R.range(10, 28),
        -R.range(1, 9),
        dir * sp,
        -R.range(5, 28),
        R.range(0.85, 1.5),
        mix(dustCol, fast ? C[4] : G[3], 0.3),
        fast ? R.range(5.5, 9) : R.range(7.5, 12),
        R.range(0, 0.08),
        PF.BIG
      );
    }
    // Rising luminous embers across the entire array
    for (let i = 0; i < 44; i++) {
      const x = R.range(-124, 124);
      ps.spawn(P.EMBER, x, R.range(-6, 6), R.range(-18, 18), -R.range(30, 105), R.range(0.8, 1.6), R.chance(0.5) ? G[4] : C[5]);
    }
  }

  function triggerSubBurst(sb) {
    lights.add(sb.x, sb.y - 38, 70, G[5], 0.78, 0.42);
    for (let i = 0; i < 30; i++) {
      const a = -Math.PI * R.range(0.06, 0.94);
      const sp = R.range(70, 210);
      ps.spawn(P.SPARK, sb.x + R.range(-5, 5), sb.y - 2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.62));
    }
    for (let i = 0; i < 12; i++) {
      ps.spawn(P.STAR, sb.x + R.range(-9, 9), sb.y - R.range(4, 52), R.range(-40, 40), -R.range(25, 85), R.range(0.38, 0.8), R.chance(0.5) ? WHITE : G[5], R.range(1.1, 2.4));
    }
    for (let i = 0; i < 7; i++) {
      const dir = R.sign();
      ps.spawn(P.SMOKE, sb.x + dir * 4, sb.y - 2, dir * R.range(45, 110), -R.range(6, 20), R.range(0.55, 0.95), mix(dustCol, G[3], 0.3), R.range(4.5, 7.5), 0, PF.BIG);
    }
  }

  function drawMagicArray(p, cx, cy, rOut, rMid, rIn, sy, rotBase, openStart, openEnd, far, isSky) {
    if (t < openStart || t >= T_GONE) return;
    const grow = ease.outCubic(seg(t, openStart, openEnd));
    const lvl = arrayIntensity();
    const fade = t < T_BREAK ? 1 : 1 - smooth(T_BREAK, T_GONE, t);
    const a = clamp(fade * 1.2);
    if (a <= 0.04) return;

    const keep = far ? (g) => Math.sin(g) < 0 : (g) => Math.sin(g) >= 0;
    const hot = t >= T_IMPACT && t < T_FLASH_END + 0.1;
    const colOuter = hot ? WHITE : isSky ? G[5] : C[5];
    const colInner = hot ? WHITE : isSky ? C[5] : G[4];

    const spinSpeed = t > T_RUNES_START ? (t - T_RUNES_START) * 5 + Math.pow(Math.max(0, t - T_RUNES_START), 2) * 3.5 : t * 2.5;
    const chaser = (g) => [0, TAU / 3, (2 * TAU) / 3].some((off) => Math.abs(Math.atan2(Math.sin(g - spinSpeed - off), Math.cos(g - spinSpeed - off))) < 0.24);

    drawFastRing(p, cx, cy, rOut * grow, sy, (g) => (chaser(g) ? WHITE : colOuter), a, keep, 0, !isSky);
    drawFastRing(p, cx, cy, rMid * grow, sy, colInner, a * 0.88, keep, 0, false);
    drawFastRing(p, cx, cy, rIn * grow, sy, hot ? WHITE : C[6], a * 0.92, keep, 0, false);

    // Radial clock-ticks between outer & mid rings
    const tickCount = isSky ? 24 : 36;
    for (let j = 0; j < tickCount; j++) {
      const g = rotBase * 0.45 + (j / tickCount) * TAU;
      if ((Math.sin(g) < 0) !== far) continue;
      const c1 = Math.cos(g);
      const s1 = Math.sin(g);
      p.line(cx + c1 * rMid * grow, cy + s1 * rMid * grow * sy, cx + c1 * rOut * grow, cy + s1 * rOut * grow * sy, j % 3 === 0 ? WHITE : colOuter, a * (j % 2 ? 0.55 : 0.95));
    }

    // Counter-rotating hexagram + inner diamond
    const polyPct = seg(t, openStart + 0.08, openEnd + 0.14);
    drawPolygonPlane(p, cx, cy, rIn * grow, sy, 3, rotBase, colInner, a, far, polyPct);
    drawPolygonPlane(p, cx, cy, rIn * grow, sy, 3, rotBase + Math.PI, colInner, a, far, polyPct);
    drawPolygonPlane(p, cx, cy, rIn * 0.72 * grow, sy, 4, -rotBase * 1.45, hot ? WHITE : C[5], a * 0.82, far, polyPct);

    if (!far) {
      p.glow(cx, cy, rOut * 0.55 * grow, isSky ? G[4] : C[3], (0.18 + 0.18 * lvl) * a);
    }
  }

  // 3D Celestial Armillary Gyroscope + Cosmic Sky Void Rift + Diagonal God-Rays
  function drawSkyPortal(p, far) {
    if (t < T_SKY_OPEN || t > T_GONE) return;
    const open = ease.outCubic(seg(t, T_SKY_OPEN, T_SKY_OPEN + 0.55));
    const fade = t < T_BREAK ? 1 : 1 - smooth(T_BREAK, T_GONE, t);
    if (fade <= 0.03) return;

    // 1. Diagonal heavenly god-rays fanning down from the sky rift (drawn in back layer)
    if (far) {
      const rayA = (t < T_IMPACT ? 0.28 * open : 0.48) * fade;
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const spread = i * 32 + Math.sin(t * 2.5 + i) * 5;
        const x1 = clamp(spread * 1.15, X_MIN + 8, X_MAX - 8);
        const y1 = -16 + Math.abs(i) * 4;
        p.line(i * 6, SKY_Y, x1, y1, (u) => (u < 0.25 ? WHITE : i % 2 === 0 ? G[5] : C[5]), (u) => (1 - u) * rayA);
        p.line(i * 6 + 1, SKY_Y, x1 + 2, y1, C[3], (u) => (1 - u) * rayA * 0.55);
      }
    }

    // 2. Twin tilted 3D Armillary Gyroscope Rings orbiting the sky rift!
    const keep = far ? (g) => Math.sin(g) < 0 : (g) => Math.sin(g) >= 0;
    const armR = (t >= T_IMPACT ? 62 : 44 + 14 * open) * (0.65 + 0.35 * fade);
    const spin1 = t * 3.8;
    const spin2 = -t * 4.4;
    drawFastRing(
      p,
      0,
      SKY_Y,
      armR,
      0.34,
      (g) => (Math.sin(g * 3 + spin1) > 0.72 ? WHITE : G[5]),
      0.92 * open * fade,
      keep,
      0.46 + Math.sin(t * 1.8) * 0.08,
      false
    );
    drawFastRing(
      p,
      0,
      SKY_Y,
      armR * 0.92,
      0.34,
      (g) => (Math.sin(g * 3 + spin2) > 0.72 ? WHITE : C[5]),
      0.92 * open * fade,
      keep,
      -0.46 - Math.sin(t * 1.8) * 0.08,
      false
    );

    if (far) return;

    // 3. Cosmic Dark-Violet Rift Disc + Swirling Accretion Arms + Singularity Core
    const riftRx = (t >= T_IMPACT ? 54 : lerp(8, 34, open)) * fade;
    const riftRy = Math.max(3, riftRx * 0.28);
    if (riftRx > 3) {
      // Deep void abyss center ringed with blazing cyan-gold rim so the beam erupts OUT OF SPACE!
      p.ellipse(0, SKY_Y, riftRx + 3, riftRy + 2, C[3], 0.85 * fade);
      p.ellipse(0, SKY_Y, riftRx, riftRy, C[0], 0.92 * fade);
      drawFastRing(p, 0, SKY_Y, riftRx + 1, 0.28, G[5], fade);
      // Swirling accretion streaks drawn into the rift
      for (const arm of riftArms) {
        const ang = arm.a0 + t * arm.sp;
        const rNow = arm.r * (t < T_IMPACT ? 1 - 0.55 * seg(t, T_IMPLODE, T_IMPACT) : 1.05) * open;
        const x0 = Math.cos(ang) * rNow;
        const y0 = SKY_Y + Math.sin(ang) * rNow * 0.28;
        const x1 = Math.cos(ang + 0.32) * (rNow * 0.76);
        const y1 = SKY_Y + Math.sin(ang + 0.32) * (rNow * 0.76) * 0.28;
        p.line(x0, y0, x1, y1, arm.col, 0.8 * fade);
      }
    }

    if (t < T_IMPACT) {
      const charge = seg(t, T_SKY_OPEN, T_IMPLODE);
      const impl = seg(t, T_IMPLODE, T_IMPACT);
      const r = t < T_IMPLODE
        ? lerp(3, 17, ease.outCubic(charge)) + Math.sin(t * 30) * 1.2
        : lerp(17, 5, ease.inCubic(impl));
      p.circle(0, SKY_Y, r + 4, C[3], 0.85);
      p.circle(0, SKY_Y, r + 1.5, C[5]);
      p.circle(0, SKY_Y, Math.max(2, r * 0.65), WHITE);
      if (impl > 0) {
        flare(p, 0, SKY_Y, 28 + 46 * impl, 0.9, [C[3], C[5], G[5], WHITE]);
        const beamY = lerp(SKY_Y, 0, ease.inCubic(impl));
        p.line(0, SKY_Y, 0, beamY, WHITE, 1);
        p.line(-1, SKY_Y, -1, beamY, C[5], 0.75);
        p.line(1, SKY_Y, 1, beamY, C[5], 0.75);
        p.glowLine(0, SKY_Y, 0, beamY, 10, C[5], 0.45 * impl);
      }
      p.glow(0, SKY_Y, 28 + 32 * charge, C[4], 0.55);
    } else {
      // Blazing portal crown capping the top of the colossal pillar cleanly (NO flat canvas cutoff!)
      const crownFade = 1 - smooth(T_BREAK, T_BREAK + 0.5, t);
      if (crownFade > 0.02) {
        flare(p, 0, SKY_Y + 2, 58 * crownFade, 0.75 * crownFade, [C[3], C[5], G[5], WHITE]);
        p.ellipse(0, SKY_Y + 2, 34 * crownFade, 10 * crownFade, WHITE, crownFade);
        p.glow(0, SKY_Y + 2, 62 * crownFade, G[5], 0.55 * crownFade);
      }
    }
  }

  function drawGroundRunes(p, far) {
    const lvl = arrayIntensity();
    for (let k = 0; k < N_RUNES; k++) {
      const g = -Math.PI / 2 + ((k + 0.5) * TAU) / N_RUNES + t * 0.38;
      if ((Math.sin(g) < 0) !== far) continue;
      const x = Math.cos(g) * R_RUNE;
      const y0 = Math.sin(g) * R_RUNE * SY;
      const lit = t - runeLitAt(k);
      const gone = clamp((t - runeOutAt(k)) / 0.25);
      if (t < 0.2 || gone >= 1) continue;
      if (lit < 0) {
        drawSigil(p, k, x, y0 - 2, C[3], 0.78);
        continue;
      }
      const rise = 11 * ease.outBack(clamp(lit / 0.22), 2.2) + (t > T_IMPACT ? 7 * ease.outCubic(seg(t, T_IMPACT, T_IMPACT + 0.26)) : 0);
      const bob = Math.sin(t * 6.5 + k * 0.9) * 1.6;
      const y = y0 - 2 - rise + bob;
      const hot = lit < 0.08 || (t >= T_IMPACT && t < T_FLASH_END + 0.1);
      drawSigil(p, k, x, y, hot ? WHITE : G[5], 1 - gone, hot ? G[4] : C[1]);
      if (lit < 0.14) {
        sparkle(p, x, y, 7.5 * (1 - lit / 0.14) + 1.5, WHITE, G[5], 0.65);
      }
      p.glow(x, y, 10, G[4], (0.3 + 0.22 * lvl) * (1 - gone));
    }
  }

  function drawMonoliths(p, isBack) {
    if (t < T_IMPACT || t > T_GONE - 0.1) return;
    for (const m of monoliths) {
      if (m.back !== isBack) continue;
      const u = t - (T_IMPACT + m.delay);
      if (u <= 0) continue;
      const pop = ease.outBack(clamp(u / 0.16), 1.8);
      const shatterFade = t < T_BREAK + 0.08 ? 1 : 1 - smooth(T_BREAK + 0.08, T_BREAK + 0.55, t);
      if (shatterFade <= 0.02) continue;
      const h = m.h * pop * (0.4 + 0.6 * shatterFade);
      const w = m.w * (0.5 + 0.5 * shatterFade);
      const hot = u < 0.11;
      const glint = clamp(1 - Math.abs(fract(t * 1.4 + m.x * 0.02) - 0.5) * 6);
      crystal(p, m.x, m.y, h, w, m.lean, m.ramp, {
        a: shatterFade,
        white: hot ? 1 : 0,
        glint: glint * 0.7
      });
      if (hot) {
        sparkle(p, m.x + m.lean * h, m.y - h, 8 * (1 - u / 0.11) + 2, WHITE, C[5], 0.6);
      }
      p.glow(m.x, m.y - h * 0.45, 16, m.ramp[3], 0.3 * shatterFade);
    }
  }

  // 6 Radiant Seraphic Astral Wings unfurling symmetrically left & right from the sky portal at impact!
  const drawAstralWings = (p) => {
    if (t < T_IMPACT - 0.02 || t > T_BREAK + 0.55) return;
    const unfurl = ease.outBack(seg(t, T_IMPACT - 0.02, T_IMPACT + 0.26), 1.45);
    const fade = t < T_BREAK ? 1 : 1 - smooth(T_BREAK, T_BREAK + 0.55, t);
    if (unfurl <= 0.01 || fade <= 0.02) return;

    const wingDefs = [
      { ang: -0.02, len: 132, arch: -24, w: 6.5, gold: true },
      { ang: 0.18, len: 120, arch: -13, w: 5.5, gold: false },
      { ang: 0.42, len: 96, arch: -5, w: 4.5, gold: true }
    ];
    for (const side of [-1, 1]) {
      for (let wi = 0; wi < wingDefs.length; wi++) {
        const wd = wingDefs[wi];
        const delayUnfurl = clamp((unfurl - wi * 0.08) / (1 - wi * 0.08));
        if (delayUnfurl <= 0.01) continue;
        const flap = Math.sin(t * 5.2 + wi * 0.85) * 4.5;
        const xStart = side * 26;
        const yStart = SKY_Y + 12 + wi * 9;
        const reach = wd.len * delayUnfurl;
        const steps = 22;
        const colMain = wd.gold ? G[5] : C[5];
        const colMid = wd.gold ? G[4] : C[4];
        const colEdge = wd.gold ? G[2] : C[2];
        const glintPos = fract(t * 1.9 - wi * 0.28);

        let px = xStart;
        let py = yStart;
        for (let s = 1; s <= steps; s++) {
          const u = s / steps;
          const x = clamp(xStart + side * Math.cos(wd.ang) * reach * u, X_MIN + 4, X_MAX - 4);
          const curve = Math.sin(u * Math.PI) * (wd.arch + flap * u);
          const y = clamp(yStart + Math.sin(wd.ang) * reach * u + curve, Y_MIN + 4, -22);
          const thick = Math.max(1, wd.w * Math.sin(u * Math.PI * 0.92 + 0.15) * (1 - u * 0.45));
          const isGlint = Math.abs(u - glintPos) < 0.09;
          p.beam(px, py, x, y, thick + 2, colEdge, 0.55 * fade);
          p.beam(px, py, x, y, thick, isGlint ? WHITE : colMid, 0.92 * fade);
          p.line(px, py - 1, x, y - 1, isGlint || u < 0.35 ? WHITE : colMain, fade);
          // Secondary feather barbs sweeping downward off each wing rib
          if (s % 4 === 0 && u > 0.22 && u < 0.88) {
            const barbLen = (16 + 10 * (1 - u)) * delayUnfurl;
            const bx = clamp(x + side * barbLen * 0.35, X_MIN + 4, X_MAX - 4);
            const by = clamp(y + barbLen * 0.85, Y_MIN + 4, -18);
            p.line(x, y, bx, by, (v) => (v < 0.35 ? colMain : colEdge), (v) => (1 - v) * 0.82 * fade);
          }
          if (s % 7 === 0) {
            p.glow(x, y, 13, colMid, 0.26 * fade);
          }
          px = x;
          py = y;
        }
        if (delayUnfurl > 0.7) {
          sparkle(p, px, py, 5 * fade, WHITE, colMain, 0.5 * fade);
        }
      }
    }
  };

  // High-contrast multi-layered Colossal Astral Pillar (originating cleanly from SKY_Y portal!)
  function drawColossalPillar(p) {
    if (t < T_IMPACT || t > T_BREAK + 0.65) return;
    const u = t - T_IMPACT;
    const brk = clamp((t - T_BREAK) / 0.52);
    const fade = 1 - smooth(T_BREAK + 0.26, T_BREAK + 0.62, t);
    if (fade <= 0.01) return;

    const slam = ease.outExpo(clamp(u / 0.055));
    const botY = Math.round(lerp(SKY_Y + 12, 4, slam));
    const pulseW = 1 + 0.48 * Math.exp(-u * 8) + 0.09 * Math.sin(u * 34);
    const w = t < T_BREAK ? COL_W * pulseW : COL_W * (1 - ease.outCubic(brk) * 0.88);
    const white = u < 0.072;
    // Rich 6-step contrast ramp: razor white spine -> blazing gold sleeve -> electric cyan -> royal purple -> deep indigo edge!
    const COL = [WHITE, G[5], G[4], C[5], C[3], C[1]];

    for (let y = botY; y >= SKY_Y + 2; y--) {
      const h = -y;
      const distTop = Math.max(0, y - SKY_Y);
      const baseFlare = 1 + 0.95 * Math.exp(-Math.max(0, h) / 14);
      const topPinch = 1 + 0.44 * Math.exp(-distTop / 10);
      const ww = w * baseFlare * topPinch;
      const shockWave = fract(h * 0.02 + u * 4.4) < 0.08 ? 1 : 0;

      const x0 = Math.max(X_MIN, Math.floor(-ww * 1.24));
      const x1 = Math.min(X_MAX, Math.ceil(ww * 1.24));
      for (let x = x0; x <= x1; x++) {
        const q = Math.abs(x + 0.5) / ww;
        if (q > 1.24) continue;
        if (brk > 0 && noise2(x * 0.24, h * 0.09 - (t - T_BREAK) * 8.5, o.seed) * 0.5 + 0.5 < brk * 1.32 - 0.12) continue;

        let lv = q < 0.17 ? 0 : q < 0.34 ? 1 : q < 0.48 ? 2 : q < 0.68 ? 3 : q < 0.90 ? 4 : 5;
        for (const s of strands) {
          if (Math.abs((x + 0.5) / ww - s.o - 0.07 * Math.sin(t * s.f + s.ph)) < s.w) {
            lv = s.dark ? Math.min(5, lv + 1) : Math.max(0, lv - 1);
          }
        }
        lv = white ? 0 : Math.max(0, lv - shockWave);
        const a = (q < 0.92 ? 1 : (1.24 - q) / 0.32) * fade;
        if (a <= bayer(x, y) * (q < 0.72 ? 0.15 : 1)) continue;
        p.px(x, y, COL[lv]);
      }
      if ((h & 15) === 0 && h < 174) {
        p.glow(0, y, Math.min(70, ww * 1.6), C[3], 0.21 * fade);
      }
    }

    // Roaring plasma eruption crown at the base of the pillar!
    const crownW = w * (2.1 + 0.3 * Math.sin(u * 26));
    p.ellipse(0, -2, crownW, crownW * 0.22, G[4], 0.85 * fade);
    p.ellipse(0, -3, crownW * 0.68, crownW * 0.15, WHITE, 0.92 * fade);
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * (0.08 + (i / 9) * 0.84) + Math.sin(u * 14 + i * 2.1) * 0.08;
      const l = (18 + 14 * fract(i * 0.37 + u * 2.2)) * fade;
      const sx = Math.cos(ang) * (w * 0.9);
      const sy = -2 + Math.sin(ang) * 4;
      p.line(sx, sy, sx + Math.cos(ang) * l, sy + Math.sin(ang) * l, (v) => (v < 0.45 ? WHITE : i % 2 ? G[5] : C[5]), (v) => (1 - v) * fade);
    }

    // Impact crown & fiery base glow (kept controlled so colors read vividly!)
    p.glow(0, -6, 66 * fade, G[4], 0.5 * fade);
    p.glow(0, -90, 82 * fade, C[3], 0.18 * fade);
  }

  // Bold Twin Counter-Twisting Double-Helix Plasma Ribbons + Orbiting Star-Orbs (3D back/front split)
  function drawHelixRibbons(p, far) {
    if (t < T_IMPACT + 0.03 || t > T_BREAK + 0.34) return;
    const u = t - T_IMPACT;
    const fade = 1 - smooth(T_BREAK, T_BREAK + 0.34, t);
    if (fade <= 0.02) return;

    for (let strand = 0; strand < 2; strand++) {
      const colMain = strand === 0 ? G[5] : C[5];
      const colEdge = strand === 0 ? G[3] : C[3];
      const phaseOff = strand * Math.PI;
      for (let y = 0; y >= SKY_Y + 6; y -= 2) {
        const ang = y * 0.068 + u * 11.5 + phaseOff;
        const isFar = Math.sin(ang) < 0;
        if (isFar !== far) continue;
        const rad = COL_W * (1.45 + 0.4 * Math.sin(y * 0.028 - u * 5.2)) * (1 + 0.25 * Math.exp(-Math.max(0, -y) / 26));
        const rx = Math.cos(ang) * rad;
        const rxNext = Math.cos(ang + 0.14) * rad;
        p.beam(rx, y, rxNext, y - 2, isFar ? 2.5 : 4.5, isFar ? colEdge : colMain, fade * (isFar ? 0.72 : 0.95));
        if (!isFar) {
          p.line(rx, y, rxNext, y - 2, WHITE, fade * 0.85);
          if (-y % 28 === 0) {
            sparkle(p, rx, y, 4.5, WHITE, colMain, 0.55 * fade);
          }
        }
      }
    }

    // 7 Orbital Mach-Rings slamming down the colossal pillar
    for (let i = 0; i < 7; i++) {
      const k = (u - i * 0.19) / 0.62;
      if (k < 0 || k > 1) continue;
      const yc = lerp(SKY_Y + 12, -3, ease.inQuad(k));
      const rx = COL_W * (1.65 + 0.85 * k);
      drawFastRing(
        p,
        0,
        yc,
        rx,
        0.25,
        k < 0.22 || k > 0.82 ? WHITE : i % 2 === 0 ? G[5] : C[5],
        (1 - k * 0.55) * fade,
        far ? (g) => Math.sin(g) < 0 : (g) => Math.sin(g) >= 0,
        0,
        true
      );
    }
  }

  function drawCracks(p) {
    if (t < T_IMPACT) return;
    const grow = ease.outCubic(seg(t, T_IMPACT, T_IMPACT + 0.12));
    for (const c of cracks) {
      for (const path of c.fork ? [c.pts, c.fork] : [c.pts]) {
        const n = Math.max(1, Math.round((path.length - 1) * grow));
        for (let i = 0; i < n; i++) {
          const [x0, y0] = path[i];
          const [x1, y1] = path[i + 1];
          const d = Math.hypot(x0, y0 / SY) / c.L;
          const heat = clamp(1 - (t - T_IMPACT) / c.cool - d * 0.42);
          if (heat <= 0) continue;
          const col = heat > 0.8 ? WHITE : heat > 0.6 ? G[5] : heat > 0.4 ? C[5] : heat > 0.24 ? C[3] : C[1];
          const alpha = heat < 0.15 ? heat / 0.15 : 1;
          p.line(x0, y0, x1, y1, col, alpha);
          if (d < 0.58 && path === c.pts) {
            p.line(x0, y0 + 1, x1, y1 + 1, heat > 0.5 ? G[4] : C[2], alpha);
          }
          if (i % 3 === 0) p.glow(x0, y0, 11, heat > 0.55 ? G[4] : C[4], 0.36 * heat);
        }
      }
    }
    const h = clamp(1 - (t - T_IMPACT) / 2.1);
    if (h > 0) {
      p.ellipse(0, 0, 28 * (0.6 + 0.4 * h), 28 * SY * (0.6 + 0.4 * h), h > 0.65 ? WHITE : h > 0.35 ? G[5] : C[4], clamp(h * 2.5));
      p.glow(0, 0, 40, G[4], 0.42 * h);
    }
  }

  function drawSubBurstPillars(p) {
    for (const sb of subBursts) {
      // Pre-telegraph mini golden rune ring right before each satellite orbital spear!
      if (t >= sb.warn && t < sb.t) {
        const wK = seg(t, sb.warn, sb.t);
        drawFastRing(p, sb.x, sb.y, lerp(24, 10, ease.inCubic(wK)), SY, G[5], 0.92);
        sparkle(p, sb.x, sb.y - 2, 5 + 4 * wK, WHITE, G[5], 0.5);
      }
      if (t < sb.t || t > sb.t + 0.62) continue;
      const k = (t - sb.t) / 0.62;
      const w = 13 * (1 - ease.outCubic(k));
      const topY = Math.max(SKY_Y + 10, sb.y - 160 * ease.outExpo(clamp(k * 5.2)));
      if (w >= 0.8) {
        // Tapered heavenly spear beam (pointed at top, flared at ground impact, zero blocky cutoff!)
        const segs = 14;
        for (let s = 0; s < segs; s++) {
          const u0 = s / segs;
          const u1 = (s + 1) / segs;
          const y0 = lerp(topY, sb.y, u0);
          const y1 = lerp(topY, sb.y, u1);
          const taper = u0 < 0.28 ? u0 / 0.28 : 1 + 0.45 * Math.pow(Math.max(0, u0 - 0.72) / 0.28, 2);
          const sw = Math.max(1, w * taper);
          p.beam(sb.x, y0, sb.x, y1, sw, (u, v) => (k < 0.15 || v < 0.35 ? WHITE : v < 0.72 ? G[5] : C[4]), (1 - k * 0.82) * Math.min(1, u1 * 3));
        }
        p.ellipse(sb.x, sb.y, w * 1.4, w * 1.4 * SY, k < 0.3 ? WHITE : G[5], 1 - k * 0.8);
        p.glowLine(sb.x, topY + 20, sb.x, sb.y, w * 1.5 + 5, G[4], 0.42 * (1 - k));
      }
      if (k < 0.26) {
        flare(p, sb.x, sb.y - 4, 30 * (1 - k / 0.26), 0.85, [C[4], G[5], WHITE]);
      }
      band(p, sb.x, sb.y, 5 + sb.r * ease.outCubic(k), SY, Math.max(1, 3.5 * (1 - k)), 1 - k, [C[3], G[4], G[5], WHITE]);
    }
  }

  function drawLightningArcs(p) {
    const activeCharge = t > T_RUNES_START + 0.25 && t < T_IMPACT;
    const activeClimax = t >= T_IMPACT && t < T_BREAK + 0.12;
    if (!activeCharge && !activeClimax) return;

    const tick = Math.floor(t * 20);
    const arcRng = new Rng(o.seed * 73 + tick * 131);
    const cols = { core: WHITE, body: C[5], halo: C[3], glow: C[4] };
    const goldCols = { core: WHITE, body: G[5], halo: G[3], glow: G[4] };

    if (activeCharge) {
      const k = smooth(T_RUNES_START + 0.25, T_IMPACT, t);
      const count = 2 + Math.floor(k * 4);
      for (let i = 0; i < count; i++) {
        const ang = arcRng.range(0, TAU);
        const gx = Math.cos(ang) * R_RUNE;
        const gy = Math.sin(ang) * R_RUNE * SY;
        const paths = makeArcPaths(arcRng, gx, gy, arcRng.range(-12, 12), SKY_Y + arcRng.range(-6, 6), 0.32, 1);
        drawArcPaths(p, paths, i % 2 === 0 ? cols : goldCols, 0.8 * k, 0.32);
      }
    } else if (activeClimax) {
      const fade = 1 - smooth(T_BREAK - 0.15, T_BREAK + 0.12, t);
      for (let i = 0; i < 5; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const yStart = arcRng.range(SKY_Y + 6, -32);
        const yEnd = yStart + arcRng.range(24, 76);
        const xEnd = side * arcRng.range(54, 132);
        const paths = makeArcPaths(arcRng, side * COL_W * 0.72, yStart, xEnd, Math.min(0, yEnd), 0.36, 2);
        drawArcPaths(p, paths, i % 2 === 0 ? cols : goldCols, 0.88 * fade, 0.36);
      }
    }
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1 & 2: Swirling inward energy streaks & rising stars from the very start
      if (t < T_IMPACT && R.chance(58 * dt)) {
        const ang = R.range(0, TAU);
        const dist = R.range(85, 165);
        const toSky = R.chance(0.6);
        const tx = 0;
        const ty = toSky ? SKY_Y : -4;
        const sx = clamp(Math.cos(ang) * dist, X_MIN + 4, X_MAX - 4);
        const sy = clamp((toSky ? -155 : -12) + Math.sin(ang) * dist * 0.45, Y_MIN + 4, Y_MAX - 4);
        const vx = (tx - sx) * 2.35;
        const vy = (ty - sy) * 2.35;
        ps.spawn(P.STREAK, sx, sy, vx, vy, R.range(0.2, 0.4), R.chance(0.5) ? G[5] : C[5], 1.15);
      }

      if (t > T_RUNES_START && t < T_IMPACT && R.chance(30 * dt)) {
        const ang = R.range(0, TAU);
        const r = R.range(28, R_OUT);
        ps.spawn(P.STAR, Math.cos(ang) * r, Math.sin(ang) * r * SY - 2, R.range(-8, 8), -R.range(28, 72), R.range(0.35, 0.75), R.chance(0.5) ? WHITE : G[5], R.range(0.8, 1.9));
      }

      if (!impacted && t >= T_IMPACT) {
        impacted = true;
        triggerMainImpact();
      }

      for (const sb of subBursts) {
        if (!sb.fired && t >= sb.t) {
          sb.fired = true;
          triggerSubBurst(sb);
        }
      }

      if (t >= T_IMPACT && t < T_BREAK) {
        if (R.chance(95 * dt)) {
          const dir = R.sign();
          const y = -R.range(4, 178);
          ps.spawn(P.SPARK, dir * R.range(10, COL_W * 1.2), y, dir * R.range(75, 225), -R.range(22, 115), R.range(0.24, 0.62));
        }
        if (R.chance(44 * dt)) {
          const c = R.pick(cracks);
          const pt = R.pick(c.pts);
          ps.spawn(P.EMBER, pt[0], pt[1] - 1, R.range(-16, 16), -R.range(28, 76), R.range(0.45, 0.95), R.chance(0.5) ? G[5] : C[5]);
        }
      }

      // Phase 4: Grand stardust supernova burst on breakup!
      if (!shattered && t >= T_BREAK) {
        shattered = true;
        lights.add(0, -95, 130, C[5], 0.8, 0.55);
        for (let i = 0; i < 82; i++) {
          const y = -R.range(8, 182);
          const dir = R.sign();
          ps.spawn(P.STAR, R.range(-COL_W * 1.1, COL_W * 1.1), y, dir * R.range(38, 165), -R.range(12, 72), R.range(0.45, 1.05), R.chance(0.45) ? WHITE : R.chance(0.5) ? G[5] : C[5], R.range(1.1, 2.7));
        }
        for (let m of monoliths) {
          for (let j = 0; j < 7; j++) {
            const a = -Math.PI * R.range(0.1, 0.9);
            ps.spawn(P.SPARK, m.x + R.range(-4, 4), m.y - R.range(4, m.h * 0.7), Math.cos(a) * R.range(40, 120), Math.sin(a) * R.range(40, 120), R.range(0.25, 0.55));
          }
        }
      }

      for (let k = 0; k < N_RUNES; k++) {
        if (!runeExploded[k] && t >= runeOutAt(k)) {
          runeExploded[k] = true;
          const g = -Math.PI / 2 + ((k + 0.5) * TAU) / N_RUNES + t * 0.38;
          const rx = Math.cos(g) * R_RUNE;
          const ry = Math.sin(g) * R_RUNE * SY - 14;
          for (let j = 0; j < 7; j++) {
            const a = R.range(0, TAU);
            ps.spawn(P.SPARK, rx, ry, Math.cos(a) * R.range(35, 105), Math.sin(a) * R.range(35, 105) - 22, R.range(0.2, 0.48));
          }
        }
      }

      chips.update(dt);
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
      for (let i = chips.list.length - 1; i >= 0; i--) {
        const b = chips.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          chips.list.splice(i, 1);
        } else if (t > DURATION - 0.5) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.08 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.04) return;
      drawCracks(p);
      drawMagicArray(p, 0, 0, R_OUT, R_MID, R_IN, SY, t * 0.75, 0.0, T_CIRCLE_END, true, false);
      drawMagicArray(p, 0, -90, 76, 64, 46, 0.24, -t * 1.2, T_SKY_OPEN + 0.14, T_IMPLODE, true, false);
      drawMagicArray(p, 0, SKY_Y, 108, 94, 66, 0.22, t * 0.95, T_SKY_OPEN, T_IMPLODE - 0.08, true, true);
      drawAstralWings(p);
      drawSkyPortal(p, true);
      drawGroundRunes(p, true);
      drawMonoliths(p, true);

      // Far halves of 4 staggered ground shockwave rings
      for (let i = 0; i < 4; i++) {
        const k = (t - (T_IMPACT + i * 0.13)) / 0.64;
        if (k > 0 && k < 1) {
          const rad = 10 + 158 * ease.outCubic(k);
          const rampCol = i % 2 === 0 ? [C[2], C[4], C[5], WHITE] : [G[2], G[4], G[5], WHITE];
          band(p, 0, 0, rad, SY * 0.92, Math.max(1.2, (6.5 - i) * (1 - k)), 1.15 - k, rampCol, (g) => Math.sin(g) < 0, k < 0.14);
        }
      }

      drawHelixRibbons(p, true);
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.04) return;

      // Opening star-seed flash at t=0 so frame 0 already bursts with life!
      if (t < 0.25) {
        const k = 1 - t / 0.25;
        sparkle(p, 0, -2, 16 * k + 3, WHITE, G[5], 0.75 * k);
        p.glow(0, -2, 26 * k + 8, C[5], 0.55 * k);
      }

      // Blinding white-hot hero flash frames at impact! (fast layered glow instead of full-canvas shade)
      if (t >= T_IMPACT && t < T_FLASH_END) {
        p.glow(0, -70, 170, WHITE, 0.95);
        p.glow(0, -20, 130, G[5], 0.85);
        p.circle(0, -34, 52, WHITE);
        flare(p, 0, -24, 152, 1.0, [C[4], G[5], WHITE]);
      }

      drawColossalPillar(p);
      drawHelixRibbons(p, false);
      drawSubBurstPillars(p);
      drawSkyPortal(p, false);

      // Near halves of triple magic arrays, runes, and foreground crystal monoliths
      drawMagicArray(p, 0, 0, R_OUT, R_MID, R_IN, SY, t * 0.75, 0.0, T_CIRCLE_END, false, false);
      drawMagicArray(p, 0, -90, 76, 64, 46, 0.24, -t * 1.2, T_SKY_OPEN + 0.14, T_IMPLODE, false, false);
      drawMagicArray(p, 0, SKY_Y, 108, 94, 66, 0.22, t * 0.95, T_SKY_OPEN, T_IMPLODE - 0.08, false, true);
      drawGroundRunes(p, false);
      drawMonoliths(p, false);

      // Near halves of 4 staggered ground shockwaves
      for (let i = 0; i < 4; i++) {
        const k = (t - (T_IMPACT + i * 0.13)) / 0.64;
        if (k > 0 && k < 1) {
          const rad = 10 + 158 * ease.outCubic(k);
          const rampCol = i % 2 === 0 ? [C[2], C[4], C[5], WHITE] : [G[2], G[4], G[5], WHITE];
          band(p, 0, 0, rad, SY * 0.92, Math.max(1.2, (6.5 - i) * (1 - k)), 1.15 - k, rampCol, (g) => Math.sin(g) >= 0, k < 0.14);
        }
      }

      // Impact anime speed-burst rays blasting outward!
      const rayK = (t - T_IMPACT) / 0.34;
      if (rayK > 0 && rayK < 1) {
        for (const r of impactRays) {
          const d0 = r.r0 + 90 * ease.outQuad(rayK);
          const d1 = d0 + r.len * (1 - rayK * 0.65);
          const x0 = Math.cos(r.a) * d0;
          const y0 = -16 + Math.sin(r.a) * d0;
          const x1 = clamp(Math.cos(r.a) * d1, X_MIN + 3, X_MAX - 3);
          const y1 = clamp(-16 + Math.sin(r.a) * d1, Y_MIN + 3, 0);
          if (y0 > 0) continue;
          p.line(x0, y0, x1, y1, (u) => (u > 0.65 ? WHITE : r.gold ? G[5] : C[5]), (1 - rayK) * 0.95);
        }
      }

      // Double-shell glowing atmospheric shockwave dome!
      const domeK = (t - T_IMPACT) / 0.72;
      if (domeK > 0 && domeK < 1) {
        const rOuter = 26 + 188 * ease.outCubic(domeK);
        const rInner = Math.max(8, rOuter - 12 * (1 - domeK * 0.4));
        const cy = -18;
        const drawDomeArc = (rad, col, alpha, thick) => {
          const steps = Math.ceil(rad * 3.6);
          for (let i = 0; i <= steps; i++) {
            const ang = -Math.PI + (i / steps) * Math.PI;
            const x = Math.cos(ang) * rad;
            const y = cy + Math.sin(ang) * rad;
            if (y > 2 || Math.abs(x) > OX - 5 || y < -OY + 5) continue;
            p.dot(x, y, col, alpha);
            if (thick) p.dot(x, y + 1, col, alpha * 0.75);
          }
        };
        drawDomeArc(rOuter, domeK < 0.25 ? WHITE : C[5], (1.05 - domeK), true);
        drawDomeArc(rInner, G[4], (0.85 - domeK * 0.85), false);
      }

      // Breakup supernova expanding ring!
      const brkK = (t - T_BREAK) / 0.55;
      if (brkK > 0 && brkK < 1) {
        band(p, 0, -90, 12 + 128 * ease.outCubic(brkK), 0.28, Math.max(1, 4 * (1 - brkK)), 1 - brkK, [C[2], C[4], G[5], WHITE]);
      }

      drawLightningArcs(p);
      for (const b of chips.list) drawRockChip(p, b, st);
      ps.draw(p, "front");

      // Fast exponential impact warm-cyan afterglow
      if (t >= T_IMPACT && t < T_IMPACT + 0.8) {
        const w = Math.exp(-(t - T_IMPACT) / 0.2);
        p.glow(0, -48, 155, G[5], 0.52 * w);
      }
      lights.draw(p);
    }
  };
}
