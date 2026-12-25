// 天崩地裂 · 岩渊巨震 (Tectonic Quake — Cataclysmic Stone Spires & Faultline Rupture)
// Tier 3 Earth Ultimate: Anti-gravity levitating rock tremors & glowing magma faultline, jagged asymmetric 9-spire mountain eruption with golden air-ring burst, glowing fissure overload, fiery rock-shatter & dramatic collapse.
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
  clamp,
  smooth,
  seg,
  lerp,
  ease,
  rand,
  TAU,
  WHITE,
  hex,
  mix
} from "../pixelfx-core/index.js";

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const REACH = 148;
const SY = 0.20;

const T_QUAKE1 = 0.06;
const T_ERUPT = 0.60;
const T_CRACK = 1.50;
const T_COLLAPSE = 1.96;
const FALL_DUR = 0.44;
const SINK_DUR = 0.48;
const DURATION = 3.55;

const STONE_PAL = [
  "#140d0c",
  "#261916",
  "#3d2b22",
  "#5a4132",
  "#785a43",
  "#987555",
  "#c29e74",
  "#ecd8b2"
];
const VEIN_GLOW = ["#4a170a", "#a83c14", "#ff8424", "#ffd06c", "#fff5d2"];

export const meta = {
  name: "Tectonic Quake",
  desc: "Tier-3 earth ultimate: violent seismic tremors tear open a glowing magma faultline while boulders levitate off the trembling floor, unleashing an asymmetric mountain ridge of nine towering stratified stone fangs with a golden pressure ring and rolling dust walls, before fiery magma fissures split the spires into collapsing rubble.",
  tags: ["earth", "stone", "quake", "spire", "ultimate", "magic", "aoe", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: STONE_PAL,
    glow: VEIN_GLOW,
    seed: 17
  }
};

function makeStoneShape(R, n = R.int(5, 7)) {
  const pts = [];
  const a0 = R.range(0, TAU);
  const squash = R.range(0.68, 1.0);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + R.range(-0.26, 0.26)) * TAU) / n;
    const r = R.range(0.74, 1.12);
    pts.push([Math.cos(a) * r, Math.sin(a) * r * squash]);
  }
  return pts;
}

const LX = -0.6;
const LY = -0.8;
const inPoly = (V, x, y) => {
  let inside = false;
  for (let i = 0, j = V.length - 1; i < V.length; j = i++) {
    const [xi, yi] = V[i];
    const [xj, yj] = V[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const RMASK = new Uint8Array(64 * 64);
const RFACE = new Int8Array(64 * 64);

function drawFacetRock(p, x, y, s, a, pts, S, alpha = 1, white = false) {
  const n = S.length;
  const top = n - 2;
  if (s < 1.5) {
    p.dot(x, y, S[top - 1], alpha);
    p.dot(x + 1, y, S[top - 3], alpha);
    return;
  }
  // Fast crisp shaded rock path for small pebbles (saves ~60% per-frame rock raster time)
  if (s < 2.65) {
    const r = Math.round(s);
    p.circle(x, y, r + 0.8, S[0], alpha);
    p.circle(x, y, r, white ? WHITE : S[top - 2], alpha);
    p.dot(x - 0.8, y - 0.8, white ? WHITE : S[top], alpha);
    p.dot(x, y - 0.8, white ? WHITE : S[top - 1], alpha);
    return;
  }
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const V = pts.map(([u, v]) => [(u * ca - v * sa) * s, (u * sa + v * ca) * s]);
  const ang = V.map(([vx, vy]) => Math.atan2(vy, vx));
  const lit = V.map(([ax, ay], i) => {
    const [bx, by] = V[(i + 1) % V.length];
    const ex = bx - ax;
    const ey = by - ay;
    const l = Math.hypot(ex, ey) || 1;
    let nx = ey / l;
    let ny = -ex / l;
    if (nx * (ax + bx) + ny * (ay + by) < 0) {
      nx = -nx;
      ny = -ny;
    }
    return nx * LX + ny * LY;
  });
  const rad = Math.ceil(s * 1.25);
  const X0 = Math.floor(x) - rad - 1;
  const Y0 = Math.floor(y) - rad - 1;
  const N = Math.min(62, 2 * rad + 3);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const dx = X0 + i + 0.5 - x;
      const dy = Y0 + j + 0.5 - y;
      const k = j * 64 + i;
      RMASK[k] = inPoly(V, dx, dy) ? 1 : 0;
      if (!RMASK[k]) continue;
      const g = Math.atan2(dy, dx);
      let f = 0;
      for (let q = 0; q < ang.length; q++) {
        const a0 = ang[q];
        const a1 = ang[(q + 1) % ang.length];
        let d = (g - a0) % TAU;
        let span = (a1 - a0) % TAU;
        if (d < 0) d += TAU;
        if (span < 0) span += TAU;
        if (d <= span) {
          f = q;
          break;
        }
      }
      RFACE[k] = f;
    }
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < N && j < N && RMASK[j * 64 + i] === 1;
  for (let j = -1; j <= N; j++) {
    for (let i = -1; i <= N; i++) {
      const X = X0 + i;
      const Y = Y0 + j;
      if (!at(i, j)) {
        if (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1)) p.dot(X, Y, S[0], alpha);
        continue;
      }
      if (white) {
        p.dot(X, Y, WHITE, alpha);
        continue;
      }
      const L = lit[RFACE[j * 64 + i]];
      const edge = !at(i - 1, j) || !at(i + 1, j) || !at(i, j - 1) || !at(i, j + 1);
      let c = L > 0.55 ? S[top] : L > 0.15 ? S[top - 1] : L > -0.3 ? S[top - 2] : S[top - 3];
      if (edge) c = L > 0.3 ? S[top + 1] : L < -0.2 ? S[Math.max(1, top - 4)] : c;
      p.dot(X, Y, c, alpha);
    }
  }
}

const ROWS = 260;
const RL = new Float32Array(ROWS);
const RR = new Float32Array(ROWS);
const RU = new Float32Array(ROWS);

function makeSpikeLook(R) {
  const notches = [];
  const strata = [];
  for (let i = 0, n = R.int(3, 6); i < n; i++) notches.push({ u: R.range(0.1, 0.84), side: R.sign(), d: R.range(1.4, 3.2) });
  for (let i = 0, n = R.int(3, 5); i < n; i++) strata.push(R.range(0.12, 0.84));
  return { notches, strata, slope: R.range(-0.26, 0.26), seed: R.int(1, 9999) };
}

function makeSpikeCrack(R, u0, v0, dir) {
  const pts = [[u0, v0]];
  let u = u0;
  let v = v0;
  for (let i = 0; i < 9; i++) {
    u += R.range(0.035, 0.085);
    v += dir * R.range(0.06, 0.28) + R.range(-0.1, 0.1);
    if (u > 0.94 || Math.abs(v) > 0.98) break;
    pts.push([u, v]);
  }
  return pts;
}

function drawStoneSpire(p, x, base, h, w, lean, sp, S, opts = {}) {
  if (h < 2) return;
  const a = opts.a ?? 1;
  const white = opts.white;
  const glint = opts.glint ?? -1;
  const clip = opts.clip ?? 1;
  const floorY = opts.floor ?? Infinity;
  const half = opts.half ?? 0;

  const hw = (u, side) => {
    let v = (w / 2) * Math.pow(Math.max(0, 1 - u), 0.82) + 0.4;
    for (const n of sp.notches) {
      if (n.side === side && u > n.u && u < n.u + 0.075) v -= n.d * (1 - u * 0.45);
    }
    return Math.max(0, v);
  };

  const Y0 = Math.floor(base - h) - 2;
  const NR = Math.min(ROWS, Math.ceil(base) - Y0 + 2);
  for (let k = 0; k < NR; k++) {
    const u = (base - (Y0 + k + 0.5)) / h;
    RU[k] = u;
    if (u < 0 || u > 1 || Y0 + k + 0.5 > floorY) {
      RL[k] = Infinity;
      RR[k] = -Infinity;
    } else {
      RL[k] = x + lean * u - hw(u, -1);
      RR[k] = x + lean * u + hw(u, 1);
    }
  }

  const inside = (px, py) => {
    const k = py - Y0;
    const fx = px + 0.5;
    if (k < 0 || k >= NR || fx < RL[k] || fx > RR[k]) return false;
    if (clip < 1 && RU[k] > clip + (rand(px, 77) - 0.5) * 0.075) return false;
    if (!half) return true;
    const q = ((fx - RL[k]) / Math.max(0.5, RR[k] - RL[k])) * 2 - 1;
    return half < 0 ? q < -0.16 : q >= -0.16;
  };

  // Scanline-tight loop: only iterate [RL[k]-1 .. RR[k]+1] per row instead of full bounding box (~4x faster!)
  const pyStart = Math.floor(base - h) - 1;
  const pyEnd = Math.ceil(base);
  for (let py = pyStart; py < pyEnd; py++) {
    const k0 = py - Y0;
    if (k0 < 0 || k0 >= NR) continue;
    const l0 = RL[k0];
    const r0 = RR[k0];
    const lPrev = k0 > 0 ? RL[k0 - 1] : Infinity;
    const rPrev = k0 > 0 ? RR[k0 - 1] : -Infinity;
    const lNext = k0 + 1 < NR ? RL[k0 + 1] : Infinity;
    const rNext = k0 + 1 < NR ? RR[k0 + 1] : -Infinity;
    const minL = Math.min(l0, lPrev, lNext);
    const maxR = Math.max(r0, rPrev, rNext);
    if (!Number.isFinite(minL) || !Number.isFinite(maxR)) continue;
    const rowX0 = Math.floor(minL) - 1;
    const rowX1 = Math.ceil(maxR) + 1;
    const u = RU[k0];
    const c = x + lean * u;
    const spanInv = 1 / Math.max(0.5, r0 - l0);

    for (let px = rowX0; px <= rowX1; px++) {
      if (!inside(px, py)) {
        if (py + 0.5 <= floorY && (inside(px - 1, py) || inside(px + 1, py) || inside(px, py + 1) || (inside(px, py - 1) && py < base - 1))) {
          p.dot(px, py, S[0], a);
        }
        continue;
      }
      if (white) {
        p.dot(px, py, WHITE, a);
        continue;
      }
      const fx = px + 0.5;
      let bandIdx = 0;
      let seam = false;
      for (let si = 0; si < sp.strata.length; si++) {
        const d = u * h - sp.strata[si] * h - sp.slope * (fx - c);
        if (d > 0) bandIdx++;
        if (Math.abs(d) < 0.55) seam = true;
      }
      const jog = (rand(bandIdx, sp.seed) - 0.5) * 0.28;
      const q = (fx - l0) * spanInv * 2 - 1;
      const qr = -0.16 + jog;
      let ci;
      if (u > 0.92) ci = q < qr + 0.3 ? 7 : 5;
      else if (Math.abs(q - qr) < Math.max(0.08, 0.65 * spanInv)) ci = 7;
      else if (q < qr) ci = fx - l0 < 1.1 ? 7 : q < -0.52 + jog ? 6 : 5;
      else ci = r0 - fx < 1.1 ? 3 : q < 0.38 + jog ? 4 : 2;
      if (seam && ci < 7) ci -= 1;
      const fleck = rand(px * 7 + 3, py * 13 + 5);
      if (fleck < 0.032) ci = q < qr ? 7 : ci - 1;
      else if (fleck > 0.968) ci -= 1;
      if (glint >= 0 && q < qr + 0.12) {
        const g = Math.abs(u - glint);
        if (g < 0.04) ci = 8;
        else if (g < 0.08) ci = Math.max(ci, 7);
      }
      p.dot(px, py, ci >= 8 ? WHITE : S[clamp(ci, 0, S.length - 1)], a);
    }
  }

  if (opts.cracks && opts.crack > 0) {
    for (const path of opts.cracks) {
      const m = Math.max(1, Math.floor(path.length * opts.crack));
      for (let k = 1; k < m; k++) {
        const [u0, v0] = path[k - 1];
        const [u1, v1] = path[k];
        if (u1 > clip) break;
        const ptAt = (u, v) => [x + lean * u + v * hw(u, v < 0 ? -1 : 1), base - u * h];
        const [ax, ay] = ptAt(u0, v0);
        const [bx, by] = ptAt(u1, v1);
        if (!inside(Math.floor(ax), Math.floor(ay)) || !inside(Math.floor(bx), Math.floor(by))) continue;
        const hot = opts.heat ?? 0;
        const Gl = opts.glowRamp;
        if (hot > 0.06 && Gl) {
          p.line(ax + 1, ay, bx + 1, by, S[0], a);
          p.line(ax, ay, bx, by, hot > 0.7 ? Gl[4] : hot > 0.42 ? Gl[3] : hot > 0.2 ? Gl[2] : Gl[1], a);
          if (k % 2 === 0) p.glow(bx, by, 9, Gl[2], 0.36 * hot);
        } else {
          p.line(ax, ay, bx, by, S[0], a);
          p.dot(bx + 1, by - 1, S[6], a * 0.72);
        }
      }
    }
  }
}

export function create(o) {
  const S = fit(o.palette, 8);
  const DIM = [S[0], S[0], S[1], S[2], S[3], S[4], S[5], S[6]];
  const G = fit(o.glow || VEIN_GLOW, 5);
  const R = new Rng(o.seed);

  const DUST1 = mix(S[6], hex("#9a8b7c"), 0.42);
  const DUST2 = mix(S[5], hex("#6e6058"), 0.42);

  const ps = new Particles({ rng: R, ground: () => 0, sparks: [G[4], G[3], G[2], G[1]] });
  const bits = new Bits({ ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 6;
  const X_MAX = W_CANVAS - OX - 6;
  const Y_MIN = -OY + 6;
  const Y_MAX = H_CANVAS - OY - 5;

  const addRock = (b) => bits.add({ ...b, pts: makeStoneShape(R) });

  // Anti-gravity levitating boulders rising & trembling off the faultline during Phase 1 build-up!
  const levRocks = Array.from({ length: 14 }, (_, i) => {
    const x = lerp(-112, 112, i / 13) + R.range(-8, 8);
    return {
      x,
      maxH: R.range(22, 82) * (1 - 0.35 * (Math.abs(x) / 120)),
      s: R.range(2.6, 5.8),
      a0: R.range(0, TAU),
      va: R.range(-2.6, 2.6),
      pts: makeStoneShape(R),
      tStart: R.range(0.08, 0.28),
      blasted: false
    };
  });

  // Horizontal tectonic faultline running across the floor
  const rift = [];
  for (let x = -REACH; x <= REACH; x += R.range(3, 5.5)) {
    rift.push([x, R.int(0, 3)]);
  }

  // Heaved floor slabs along the faultline
  const slabs = [];
  for (let x = -REACH + 16; x <= REACH - 16; x += R.range(18, 25)) {
    slabs.push({
      x: x + R.range(-3, 3),
      y: 0,
      vy: 0,
      a: 0,
      va: 0,
      rest: true,
      s: R.range(5.8, 8.4),
      side: x < 0 ? -1 : 1,
      pts: [[-1.15, -0.35], [1.1, -0.4], [1.15, 0.38], [-1.05, 0.4]]
    });
  }

  // 9 jagged, organically asymmetric mountain fangs (broken symmetry for raw wild tectonic feel)
  const spireSpecs = [
    { x: -3, H: 150, w: 54, lean: -7, at: T_ERUPT, split: T_COLLAPSE, back: false, main: true },
    { x: -42, H: 112, w: 36, lean: -28, at: T_ERUPT + 0.07, split: T_COLLAPSE - 0.05, back: true },
    { x: 32, H: 92, w: 33, lean: 20, at: T_ERUPT + 0.09, split: T_COLLAPSE + 0.03, back: true },
    { x: -82, H: 78, w: 28, lean: -34, at: T_ERUPT + 0.18, split: T_COLLAPSE + 0.07, back: false },
    { x: 68, H: 104, w: 34, lean: 30, at: T_ERUPT + 0.16, split: T_COLLAPSE + 0.05, back: false },
    { x: -24, H: 52, w: 20, lean: -14, at: T_ERUPT + 0.12, split: T_COLLAPSE - 0.02, back: false },
    { x: 46, H: 46, w: 19, lean: 19, at: T_ERUPT + 0.24, split: T_COLLAPSE + 0.11, back: false },
    { x: -120, H: 58, w: 22, lean: -27, at: T_ERUPT + 0.30, split: T_COLLAPSE + 0.14, back: true },
    { x: 112, H: 64, w: 24, lean: 29, at: T_ERUPT + 0.28, split: T_COLLAPSE + 0.12, back: true }
  ];

  const spires = spireSpecs.map((s) => ({
    ...s,
    look: makeSpikeLook(R),
    cracks: [
      makeSpikeCrack(R, R.range(0.05, 0.18), R.range(-0.6, -0.1), 1),
      makeSpikeCrack(R, R.range(0.24, 0.44), R.range(0.1, 0.6), -1),
      makeSpikeCrack(R, R.range(0.46, 0.64), R.range(-0.4, 0.4), R.sign())
    ],
    up: false,
    split0: false,
    cut: R.range(0.22, 0.30),
    top: 1
  }));

  const JOLTS = [T_QUAKE1, 0.32, T_ERUPT, T_ERUPT + 0.18];
  let t = 0;
  let joltIdx = 0;

  const openReach = () => ease.outCubic(clamp((t - T_QUAKE1) / 0.54)) * REACH;
  const riftGap = (x) =>
    (1 - smooth(T_COLLAPSE + FALL_DUR + 0.1, DURATION - 0.48, t)) *
    (1.2 + 3.6 * (1 - Math.abs(x) / REACH)) *
    (0.48 + 0.52 * smooth(0.3, T_ERUPT + 0.12, t));
  const faultHeat = () =>
    smooth(T_QUAKE1, T_ERUPT, t) * (1 - smooth(T_COLLAPSE + 0.15, DURATION - 0.45, t)) * (0.82 + 0.18 * Math.sin(t * 16));
  const shakeX = () =>
    JOLTS.reduce((acc, tj, i) => (t > tj ? acc + Math.exp(-(t - tj) * 10) * Math.sin((t - tj) * 85) * (2.6 - i * 0.3) : acc), 0);

  const grown = (s) => (t < s.at ? 0 : ease.outBack(clamp((t - s.at) / 0.10), 2.15));
  const splitGap = (s) => smooth(s.split, s.split + 0.12, t) * (s.main ? 6.0 : 3.4);
  const splitTip = (s) => smooth(s.split, s.split + 0.12 + FALL_DUR, t) * 0.16 * s.H;
  const topAt = (s) => lerp(1, s.cut, ease.inQuad(clamp((t - s.split - 0.04) / FALL_DUR)));

  function eruptSpire(s) {
    const k = s.H / 150;
    lights.add(s.x, -s.H * 0.4, 52 * k + 22, WHITE, 0.68 * k + 0.12, 0.11);
    lights.add(s.x, -12, 88 * k + 28, G[2], 0.58 * k, 0.55);

    for (let i = 0; i < Math.round(12 * k) + 3; i++) {
      const a = -Math.PI / 2 + R.range(-1.15, 1.15);
      const sp = R.range(145, 360) * (0.62 + 0.38 * k);
      addRock({
        kind: B.CHUNK,
        x: s.x + R.range(-s.w / 3, s.w / 3),
        y: -R.range(2, 8),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 1,
        drag: 0.34,
        bounce: 0.32,
        life: Math.min(R.range(1.0, 1.65), DURATION - 0.12 - t),
        a: R.range(0, TAU),
        va: R.range(-15, 15),
        s: R.range(2.2, 5.2) * (0.62 + 0.38 * k)
      });
    }
    for (let i = 0; i < Math.round(38 * k) + 10; i++) {
      const u = R.range(-1, 1);
      const a = -Math.PI / 2 + u * 0.95;
      const sp = R.range(95, 320) * (1 - 0.3 * Math.abs(u));
      ps.spawn(P.GRIT, s.x + u * s.w * 0.42, -2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.85, 1.5), R.pick([S[6], S[5], S[4], S[3]]), R.chance(0.42) ? 2 : 1);
    }
    for (let i = 0; i < Math.round(16 * k) + 4; i++) {
      const a = -Math.PI / 2 + R.range(-1.25, 1.25);
      const sp = R.range(145, 355);
      ps.spawn(P.SPARK, s.x + R.range(-6, 6), -R.range(3, 12), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.46));
    }
    for (let i = 0; i < Math.round(8 * k) + 2; i++) {
      const sd = R.sign();
      ps.spawn(P.SMOKE, s.x + sd * R.range(4, 14), -R.range(2, 6), sd * R.range(60, 178) * (0.55 + 0.45 * k), -R.range(4, 22), R.range(0.85, 1.4), R.chance(0.5) ? DUST1 : DUST2, R.range(4.5, 8.2) * (0.65 + 0.35 * k), R.range(0, 0.05), PF.BIG);
    }
    for (let i = 0; i < Math.round(3 * k) + 1; i++) {
      ps.spawn(P.SMOKE, s.x + R.range(-8, 8), -R.range(4, 18), R.range(-22, 22), -R.range(22, 58), R.range(0.95, 1.5), DUST1, R.range(5.5, 9) * k + 2.5, R.range(0.02, 0.1), PF.BIG);
    }
    if (s.main) {
      for (let i = 0; i < 20; i++) {
        ps.spawn(P.GRIT, R.range(-115, 115), -R.range(155, 195), R.range(-22, 22), R.range(15, 75), R.range(1.0, 1.55), R.pick([S[6], S[5], S[4]]), R.chance(0.4) ? 2 : 1, R.range(0.26, 0.88));
      }
    }
  }

  function crumbleBand(s, u0, u1) {
    const gp = splitGap(s);
    const tp = splitTip(s);
    for (const half of [-1, 1]) {
      const u = (u0 + u1) / 2;
      const hw = (s.w / 2) * Math.pow(1 - u, 0.82);
      const x = s.x + s.lean * u + half * (gp / 2 + hw * 0.45 + tp * u);
      const y = -u * s.H;
      if (hw < 1 && half > 0) continue;
      addRock({
        kind: B.CHUNK,
        x,
        y,
        vx: half * R.range(16, 62) + s.lean * 0.55,
        vy: -R.range(6, 66),
        g: 1,
        drag: 0.3,
        bounce: 0.3,
        life: Math.min(R.range(0.85, 1.25), DURATION - 0.12 - t),
        a: R.range(0, TAU),
        va: R.range(-11, 11),
        s: clamp(hw * 0.46, 2.0, 5.6)
      });
      for (let i = 0; i < 2; i++) {
        ps.spawn(P.GRIT, x + R.range(-3, 3), y + R.range(-3, 3), half * R.range(12, 58), -R.range(10, 72), Math.min(R.range(0.7, 1.15), DURATION - 0.12 - t), R.pick([S[6], S[5], S[4]]), R.chance(0.4) ? 2 : 1);
      }
      // Golden tectonic sparks bursting from glowing fissures during shatter
      if (R.chance(0.55)) {
        ps.spawn(P.SPARK, x, y, half * R.range(45, 145), -R.range(35, 130), Math.min(R.range(0.22, 0.5), DURATION - 0.1 - t));
      }
    }
    if (R.chance(0.55)) {
      ps.spawn(P.DUST, s.x + s.lean * u1 + R.range(-6, 6), -u1 * s.H, R.sign() * R.range(18, 52), R.range(16, 56), Math.min(R.range(0.38, 0.65), DURATION - 0.1 - t), DUST1, R.range(3, 5.5));
    }
  }

  function drawOneSpire(p, s, jx) {
    const g = grown(s);
    if (g <= 0.01) return;
    const pal = s.back ? DIM : S;
    if (t < s.split) {
      const white = t - s.at < 0.045 || t > s.split - 0.05;
      const crackAmt = smooth(T_CRACK + (s.main ? 0 : 0.07), s.split - 0.04, t);
      const sw = (t - s.at) * 0.85 - 0.14;
      const glint = sw > 0 && sw % 1.35 < 0.52 ? (sw % 1.35) / 0.52 : -1;
      drawStoneSpire(p, s.x + jx, s.back ? -1 : 0, s.H * g, s.w, s.lean * Math.min(1, g), s.look, pal, {
        white,
        glint,
        cracks: s.cracks,
        crack: crackAmt,
        heat: smooth(T_CRACK, s.split, t),
        glowRamp: G
      });
      return;
    }
    const top = topAt(s);
    const gp = splitGap(s);
    const tp = splitTip(s);
    const sink = smooth(s.split + FALL_DUR, s.split + FALL_DUR + SINK_DUR, t) * s.H * (s.cut + 0.08);
    if (sink >= s.H * (s.cut + 0.06)) return;
    for (const half of [-1, 1]) {
      drawStoneSpire(p, s.x + (half * gp) / 2, sink, s.H, s.w, s.lean + half * tp, s.look, pal, {
        half,
        clip: top,
        floor: 0,
        cracks: s.cracks,
        crack: 1,
        heat: 1 - smooth(s.split, s.split + 0.42, t),
        glowRamp: G
      });
    }
  }

  return {
    update(dt) {
      t += dt;

      // Convert levitating build-up boulders into violent flying debris at T_ERUPT!
      if (t >= T_ERUPT) {
        for (const lr of levRocks) {
          if (lr.blasted) continue;
          lr.blasted = true;
          const u = seg(T_ERUPT, lr.tStart, T_ERUPT);
          const yNow = -lr.maxH * ease.outCubic(u);
          const dir = lr.x >= 0 ? 1 : -1;
          addRock({
            kind: B.CHUNK,
            x: lr.x,
            y: yNow,
            vx: dir * R.range(95, 225) + R.range(-25, 25),
            vy: -R.range(90, 210),
            g: 1,
            drag: 0.34,
            bounce: 0.32,
            life: R.range(1.1, 1.7),
            a: lr.a0 + lr.va * T_ERUPT,
            va: R.range(-18, 18),
            s: lr.s
          });
        }
      }

      // Seismic tremor jolts launching ground slabs & grit
      while (joltIdx < JOLTS.length && t >= JOLTS[joltIdx]) {
        const k = 1 - joltIdx * 0.14;
        const L = openReach() + 14;
        joltIdx++;
        lights.add(0, -4, 96, G[2], 0.58 * k, 0.45);
        for (const sl of slabs) {
          const d = Math.abs(sl.x) / REACH;
          if (Math.abs(sl.x) > L || R.chance(0.22 + d * 0.25)) continue;
          sl.rest = false;
          sl.vy = -R.range(90, 210) * k * (1 - d * 0.4);
          sl.va = sl.side * R.range(3.5, 9.5);
        }
        for (let i = 0; i < Math.round(42 * k); i++) {
          const x = R.range(-L, L);
          const a = -Math.PI / 2 + R.range(-0.65, 0.65);
          const sp = R.range(45, 195) * k;
          ps.spawn(P.GRIT, x, -1, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.55, 1.05), R.pick([S[7], S[6], S[5], S[4]]), R.chance(0.35) ? 2 : 1);
        }
        for (let i = 0; i < Math.round(8 * k); i++) {
          ps.spawn(P.SMOKE, R.range(-L, L) * 0.9, -R.range(1, 5), R.range(-38, 38), -R.range(14, 48) * k, R.range(0.78, 1.25), R.chance(0.5) ? DUST1 : DUST2, R.range(4.5, 8) * k, R.range(0, 0.1), PF.BIG);
        }
      }

      // Pre-eruption upward magma-energy streaks & bubbling grit
      if (t > T_QUAKE1 && t < T_ERUPT && R.chance(72 * dt)) {
        const x = R.range(-1, 1) * openReach();
        ps.spawn(P.STREAK, x, -2, R.range(-10, 10), -R.range(65, 155), R.range(0.18, 0.34), R.chance(0.55) ? G[3] : G[2], 1.1);
      }
      if (t > T_QUAKE1 && t < T_COLLAPSE + 0.25 && R.chance(38 * dt)) {
        const x = R.range(-1, 1) * openReach();
        ps.spawn(P.GRIT, x, -1, R.range(-24, 24), -R.range(28, 95), R.range(0.45, 0.85), R.pick([S[6], S[5]]), 1);
        if (R.chance(0.42)) ps.spawn(P.EMBER, x, -2, R.range(-14, 14), -R.range(28, 68), Math.min(R.range(0.6, 1.1), DURATION - 0.1 - t), G[3], 1.25);
        if (R.chance(0.3)) ps.spawn(P.DUST, x, -1, R.range(-18, 18), -R.range(4, 16), R.range(0.42, 0.72), DUST2, R.range(2.2, 4.2));
      }

      // Spire lifecycles
      for (const s of spires) {
        if (!s.up && t >= s.at) {
          s.up = true;
          eruptSpire(s);
        }
        if (!s.split0 && t >= s.split) {
          s.split0 = true;
          lights.add(s.x, -s.H * 0.5, 45, WHITE, 0.5, 0.1);
          lights.add(s.x, -s.H * 0.4, 72, G[2], 0.55, 0.36);
          ps.spawn(P.STAR, s.x + s.lean * 0.5, -s.H * 0.58, 0, -3, 0.32, G[4], 3.2);
          for (let i = 0; i < 6; i++) {
            ps.spawn(P.EMBER, s.x + R.range(-10, 10), -R.range(18, s.H * 0.8), R.range(-36, 36), -R.range(35, 95), Math.min(R.range(0.55, 1.05), DURATION - 0.1 - t), G[3], 1.3);
          }
        }
        if (t >= s.split) {
          const top = topAt(s);
          while (s.top - top > 0.06 || (top <= s.cut + 1e-6 && s.top > s.cut + 1e-6)) {
            const u1 = s.top;
            const u0 = Math.max(top, s.top - 0.15);
            crumbleBand(s, u0, u1);
            s.top = u0;
            if (u0 <= s.cut + 1e-6) break;
          }
        }
        if (s.up && t < s.split && t > T_CRACK && R.chance(14 * dt)) {
          const u = R.range(0.14, 0.78);
          ps.spawn(P.GRIT, s.x + s.lean * u + R.range(-4, 4), -u * s.H, R.range(-18, 18), -R.range(2, 24), R.range(0.55, 0.95), R.pick([S[6], S[5]]), 1);
          if (R.chance(0.4)) ps.spawn(P.EMBER, s.x + s.lean * u, -u * s.H, R.range(-12, 12), -R.range(20, 50), R.range(0.45, 0.85), G[3], 1.1);
        }
        if (t > s.split + FALL_DUR && t < s.split + FALL_DUR + SINK_DUR * 0.85 && R.chance(16 * dt)) {
          ps.spawn(P.DUST, s.x + R.range(-s.w / 2, s.w / 2), -R.range(1, 3), R.sign() * R.range(24, 68), -R.range(2, 10), Math.min(R.range(0.38, 0.62), DURATION - 0.1 - t), DUST2, R.range(2.5, 4.5));
        }
      }

      // Heaved slabs physics
      for (const sl of slabs) {
        if (sl.rest) continue;
        sl.vy += 950 * dt;
        sl.y += sl.vy * dt;
        sl.a += sl.va * dt;
        if (sl.y >= 0 && sl.vy > 0) {
          sl.y = 0;
          sl.a = clamp(sl.a, -0.48, 0.48);
          if (sl.vy > 170) {
            sl.vy *= -0.24;
            sl.va *= -0.42;
          } else {
            sl.rest = true;
            for (let i = 0; i < 2; i++) {
              ps.spawn(P.DUST, sl.x + R.range(-6, 6), -1, R.sign() * R.range(12, 42), -R.range(2, 14), Math.min(R.range(0.35, 0.58), DURATION - 0.1 - t), DUST2, R.range(2.0, 3.8));
            }
          }
        }
      }

      bits.update(dt);
      for (const b of bits.list) {
        if (b.rest && !b.dusted) {
          b.dusted = true;
          ps.spawn(P.DUST, b.x, -1, R.sign() * R.range(10, 38), -R.range(2, 14), Math.min(R.range(0.3, 0.55), DURATION - 0.1 - t), DUST2, R.range(1.8, 3.2));
        }
      }
      ps.update(dt);
      lights.update(dt);

      // Faster clean rubble fade near end so tail never drags
      for (let i = ps.list.length - 1; i >= 0; i--) {
        const q = ps.list[i];
        if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.62) {
          q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.08 - t));
        }
      }
      for (let i = bits.list.length - 1; i >= 0; i--) {
        const b = bits.list[i];
        if (b.x < X_MIN || b.x > X_MAX || b.y < Y_MIN || b.y > Y_MAX) {
          bits.list.splice(i, 1);
        } else if (t > DURATION - 0.72) {
          b.life = Math.min(b.life, Math.max(0.01, DURATION - 0.12 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      const L = openReach();
      const hk = faultHeat();
      const jx = shakeX();
      const fade = 1 - smooth(DURATION - 0.78, DURATION - 0.14, t);

      // Glowing magma faultline tearing across the floor
      if (t > T_QUAKE1 && fade > 0.02) {
        for (let i = 1; i < rift.length; i++) {
          const [x0, d0] = rift[i - 1];
          const [x1, d1] = rift[i];
          if (Math.abs(x0) > L) continue;
          for (let x = Math.ceil(x0); x < x1; x++) {
            const u = (x - x0) / Math.max(1, x1 - x0);
            const d = Math.round(d0 + (d1 - d0) * u);
            const w = riftGap(x);
            const X = x + jx;
            if (w < 0.45) {
              p.dot(X, d, S[1], fade);
              continue;
            }
            p.dot(X, d - 1, S[6], fade);
            const deep = rand(Math.floor(x / 3), 41) + (w - 1.5) * 0.35;
            const hot = hk * clamp(deep - 0.25, 0, 1) * 1.65;
            for (let y = 0; y < w; y++) {
              const col = y > w * 0.35 && hot > 0.28
                ? (hot > 0.95 && rand(x, Math.floor(t * 14)) < 0.65 ? G[4] : hot > 0.55 ? G[3] : G[2])
                : y > w * 0.35 && hot > 0.08 ? G[1] : S[0];
              p.dot(X, d + y, col, fade);
            }
            p.dot(X, d + Math.ceil(w), S[2], fade);
          }
          if (i % 4 === 0 && hk > 0.05) {
            p.glow(x1 + jx, d1 + 1, 15, G[2], 0.36 * hk * fade * (1 - Math.abs(x1) / (REACH * 1.15)));
          }
        }
      }

      // Ground seismic ring & elevated golden tectonic sonic-ring around main spire (far halves)
      const rk = (t - T_ERUPT) / 0.52;
      if (rk > 0 && rk < 0.92) {
        const rf = clamp((0.92 - rk) / 0.35);
        band(p, 0, 0, 16 + 138 * ease.outCubic(rk), SY, Math.max(2.2, 8.2 * (1 - rk)), rf, [S[3], G[1], G[2], G[3], G[4]], (g) => Math.sin(g) < 0, rk < 0.14);
      }
      const uk = (t - (T_ERUPT + 0.04)) / 0.38;
      if (uk > 0 && uk < 0.9) {
        const uf = clamp((0.9 - uk) / 0.35);
        band(p, -3, -84, 18 + 90 * ease.outCubic(uk), 0.22, Math.max(2.2, 6.8 * (1 - uk)), uf, [G[1], G[2], G[3], G[4], WHITE], (g) => Math.sin(g) < 0, uk < 0.22);
      }

      ps.draw(p, "back");
      for (const s of spires) {
        if (s.back) drawOneSpire(p, s, jx);
      }
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      const jx = shakeX();

      // Phase 1: Anti-gravity levitating boulders trembling in the air before eruption!
      if (t < T_ERUPT) {
        for (const lr of levRocks) {
          if (t < lr.tStart) continue;
          const u = seg(t, lr.tStart, T_ERUPT);
          const y = -lr.maxH * ease.outCubic(u) + Math.sin(t * 48 + lr.a0) * 1.8 * u;
          const x = lr.x + Math.cos(t * 42 + lr.a0) * 1.4 * u + jx * 0.6;
          drawFacetRock(p, x, y, lr.s * smooth(lr.tStart, lr.tStart + 0.1, t), lr.a0 + lr.va * t, lr.pts, S, 1);
          p.glow(x, y, lr.s * 2.4, G[2], 0.28 * u);
        }
      }

      // Pre-eruption trembling earth dome
      if (t < T_ERUPT + 0.02) {
        const k = smooth(0.12, T_ERUPT, t);
        const hm = 16 * k;
        if (hm > 0.8) {
          p.shade(-34, -hm - 2, 34, 1, (x, y, out) => {
            const dx = (x - jx) / 32;
            const dy = y / hm;
            const d = dx * dx + dy * dy;
            if (y > 0.5 || d > 1.15) return;
            out.c = d > 1 ? S[0] : dy < -0.7 ? S[6] : dx < -0.28 ? S[5] : dx > 0.34 ? S[3] : S[4];
          });
          p.glow(0, -hm * 0.5, 42, G[2], 0.42 * k);
        }
      }

      // Near halves of ground seismic ring & elevated golden tectonic sonic ring
      const rk = (t - T_ERUPT) / 0.52;
      if (rk > 0 && rk < 0.92) {
        const rf = clamp((0.92 - rk) / 0.35);
        band(p, 0, 0, 16 + 138 * ease.outCubic(rk), SY, Math.max(2.2, 8.2 * (1 - rk)), rf, [S[3], G[1], G[2], G[3], G[4]], (g) => Math.sin(g) >= 0, rk < 0.14);
      }

      // Heaved floor slabs sinking back cleanly
      const slabSink = smooth(T_COLLAPSE + FALL_DUR, T_COLLAPSE + FALL_DUR + SINK_DUR + 0.1, t);
      if (slabSink < 1) {
        for (const sl of slabs) {
          if (sl.rest && sl.a === 0 && sl.y === 0) continue;
          drawFacetRock(p, sl.x + jx, sl.y - 2 + slabSink * 7, sl.s, sl.a, sl.pts, S, 1 - slabSink);
        }
      }

      // Foreground giant stone spires
      for (const s of spires) {
        if (!s.back) drawOneSpire(p, s, jx);
      }

      // Elevated golden pressure ring (near half wraps around front of main spire!)
      const uk = (t - (T_ERUPT + 0.04)) / 0.38;
      if (uk > 0 && uk < 0.9) {
        const uf = clamp((0.9 - uk) / 0.35);
        band(p, -3, -84, 18 + 90 * ease.outCubic(uk), 0.22, Math.max(2.2, 6.8 * (1 - uk)), uf, [G[1], G[2], G[3], G[4], WHITE], (g) => Math.sin(g) >= 0, uk < 0.22);
      }

      // Glowing magma aura bleeding out of main monolith fissures before collapse
      const mainSp = spires[0];
      const leak = smooth(T_CRACK, T_COLLAPSE, t) * (1 - smooth(T_COLLAPSE, T_COLLAPSE + 0.5, t));
      if (leak > 0.02) {
        p.glowLine(mainSp.x, -6, mainSp.x + mainSp.lean * 0.65, -mainSp.H * 0.68, 32, G[2], 0.38 * leak);
      }

      // Tumbling faceted boulders & stone chunks
      for (const b of bits.list) {
        drawFacetRock(p, b.x, b.y, b.s, b.a, b.pts, S, clamp(b.life / 0.42));
      }

      ps.draw(p, "front");

      // Hero eruption flash at the main monolith apex
      const e = t - mainSp.at;
      if (e > 0 && e < 0.24) {
        const g = ease.outBack(clamp(e / 0.10), 2.15);
        flare(p, mainSp.x + mainSp.lean, -mainSp.H * g, 52 * (1 - e / 0.24), 0.95, G);
        p.glowLine(mainSp.x, 0, mainSp.x + mainSp.lean, -mainSp.H * g, 18, G[3], 0.46 * (1 - e / 0.24));
      }

      lights.draw(p);
    }
  };
}
