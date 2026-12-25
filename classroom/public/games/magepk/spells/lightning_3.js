// 九霄神雷 · 紫电天罚 (Heavenly Thunder — Cataclysmic Storm Judgment)
// Tier 3 Lightning Ultimate: Sculpted anvil storm clouds, electromagnetic floor sigil, stepped leader, ultra-thick triple-stroke judgment lightning with jagged plasma collar rings & 4 side bolts, Lichtenberg ground fractures & plasma aftermath.
// Pure procedural pixel-art VFX built on patch-gg/pixelfx core runtime.
import {
  Particles,
  Lights,
  P,
  PF,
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
  rand,
  rng,
  TAU,
  WHITE,
  FIRE_RAMP,
  hex,
  mix
} from "../pixelfx-core/index.js";

const W_CANVAS = 360;
const H_CANVAS = 260;
const OX = 180;
const OY = 224;
const CLOUD_Y = -182; // Safely inside top border with sculpted cloud crown room
const REACH = 128;
const SY = 0.21;

const T_LEAD = 0.42;
const STROKES = [
  { t: 0.76, k: 1.0 },
  { t: 1.06, k: 0.88 },
  { t: 1.32, k: 0.68 }
];
const S1 = STROKES[0].t;
const DURATION = 3.45;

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
const PLASMA_SPARKS = ["#ffffff", "#d0fbff", "#78f0ff", "#22b8f0"];
const CLOUD_DARK = hex("#110f22");
const CLOUD_MID = hex("#1e1c3a");
const CLOUD_LIT = hex("#3d3f75");
const SOOT = hex("#0f0b16");
const SOOT2 = hex("#1b1524");
const ASH = hex("#585266");
const STONE = ["#685d7e", "#4b4363", "#322c44"].map(hex);
const FLICK = [1.0, 0.82, 0.36, 0.98, 0.58, 0.86, 0.28];

export const meta = {
  name: "Heavenly Thunder",
  desc: "Tier-3 lightning ultimate: sculpted storm clouds boil overhead with sheet lightning while an electromagnetic sigil charges on the floor; a stepped leader meets an upward streamer, unleashing an ultra-thick triple-stroke judgment bolt collared by plasma shock rings and flanked by four wild side bolts, burning Lichtenberg cracks and flying plasma sparks.",
  tags: ["lightning", "thunder", "storm", "ultimate", "magic", "strike", "aoe", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: VOLT_PAL,
    sparks: PLASMA_SPARKS,
    seed: 31
  }
};

function zigzag(R, x0, y0, x1, y1, jag = 0.24, forks = 0.42, w = 1, depth = 0) {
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
  if (depth < 2) {
    for (let i = 2; i < pts.length - 3; i++) {
      if (R.chance(forks / (1 + depth) / Math.max(4, pts.length / 6))) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[Math.min(pts.length - 1, i + 3)];
        const a = Math.atan2(by - ay, bx - ax) + R.sign() * R.range(0.35, 0.92);
        const l = (L - (i / pts.length) * L) * R.range(0.24, 0.52);
        out.paths.push(...zigzag(R, ax, ay, ax + Math.cos(a) * l, ay + Math.sin(a) * l, jag * 1.08, forks * 0.85, w * 0.52, depth + 1).paths);
      }
    }
  }
  return out;
}

function bend(b, fn) {
  return { paths: b.paths.map((q) => ({ w: q.w, pts: q.pts.map(([x, y]) => fn(x, y)) })) };
}

const GN = 512;
const GHALF = 256;
const GRID = new Uint8Array(GN * GN);
const HIT = [];

function gMark(x, y, lvl) {
  const X = Math.floor(x) + GHALF;
  const Y = Math.floor(y) + GHALF;
  if (X < 0 || Y < 0 || X >= GN || Y >= GN) return;
  const i = Y * GN + X;
  const v = GRID[i];
  if (!v) HIT.push(i);
  if (lvl > v) GRID[i] = lvl;
}

function gStamp(x, y, r, lvl) {
  if (r <= 0.5) return gMark(Math.round(x), Math.round(y), lvl);
  const r2 = r * r;
  for (let py = Math.floor(y - r); py <= Math.ceil(y + r); py++) {
    const dy = py + 0.5 - y;
    for (let px = Math.floor(x - r); px <= Math.ceil(x + r); px++) {
      const dx = px + 0.5 - x;
      if (dx * dx + dy * dy <= r2) gMark(px, py, lvl);
    }
  }
}

function gFlush(p, cols, alphas) {
  for (const i of HIT) {
    const v = GRID[i];
    GRID[i] = 0;
    const x = (i % GN) - GHALF;
    const y = ((i / GN) | 0) - GHALF;
    const a = alphas ? alphas[v - 1] : 1;
    if (a >= 0.98) p.px(x, y, cols[v - 1]);
    else if (a > 0) p.dot(x, y, cols[v - 1], a);
  }
  HIT.length = 0;
}

function walkPts(pts, fn) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const l = Math.max(1, Math.hypot(bx - ax, by - ay));
    for (let d = 0; d <= l; d += 0.6) {
      fn(ax + ((bx - ax) * d) / l, ay + ((by - ay) * d) / l);
    }
  }
}

function drawBoltStroke(p, b, k, C, s = 1, o = {}) {
  if (k <= 0.02) return;
  const lk = o.light ?? 0.45;
  for (const q of b.paths) {
    const trunk = q.w >= 1;
    if (!trunk && k < 0.42) continue;
    const rh = (trunk ? (k > 0.6 ? 2.75 : 2.0) : 1.1) * s;
    const rb = (trunk ? (k > 0.6 ? 1.6 : 1.0) : 0.55) * s;
    walkPts(q.pts, (x, y) => {
      gStamp(x, y, rh, 1);
      gStamp(x, y, rb, trunk ? 3 : 2);
      if (trunk && k > 0.28) {
        if (o.core) gStamp(x, y, o.core, 4);
        else gMark(x, y, 4);
      }
    });
    for (let i = 0; i < q.pts.length - 1; i += 4) {
      if (o.minY === undefined || q.pts[i][1] > o.minY) {
        p.glow(q.pts[i][0], q.pts[i][1], (trunk ? 20 : 9) * s, C[4], lk * k * q.w);
      }
    }
  }
  const a = o.a ?? 1;
  gFlush(p, o.hero ? [C[3], C[6], WHITE, WHITE] : [C[2], C[4], C[5], WHITE], [a, a, a, a]);
}

function drawCrackle(p, b, k, C, glowK = 0.4, a = 1) {
  if (k <= 0.02) return;
  for (const q of b.paths) {
    const thick = q.w >= 1;
    walkPts(q.pts, (x, y) => {
      if (k > 0.35 && (thick || q.w > 0.4)) {
        gMark(x + 1, y, 2);
        gMark(x, y + 1, 2);
      }
      gMark(x, y, thick && k > 0.25 ? 4 : 3);
    });
    for (let i = 0; i < q.pts.length - 1; i += 4) {
      p.glow(q.pts[i][0], q.pts[i][1], (thick ? 10 : 6) * (0.5 + 0.5 * k), C[4], glowK * k * q.w);
    }
  }
  gFlush(p, [C[3], C[5], C[5], WHITE], [a * 0.7, a, a, a]);
}

// Jagged plasma collar ring snapping tightly around the main judgment pillar's actual x path
function drawJaggedCollar(p, R, cx, cy, rx, ry, C, alpha) {
  if (alpha <= 0.05) return;
  const segs = 18;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const g = (i / segs) * TAU;
    const jit = R.range(-2.8, 2.8);
    pts.push([cx + Math.cos(g) * (rx + jit), cy + Math.sin(g) * (ry + jit * 0.35)]);
  }
  drawCrackle(p, { paths: [{ pts, w: 1 }] }, alpha, C, 0.38, alpha);
  // Two wild crackling whips lashing off the collar rim
  for (const side of [-1, 1]) {
    const wx = cx + side * rx;
    drawCrackle(p, zigzag(R, wx, cy, wx + side * R.range(12, 24), cy + R.range(-10, 12), 0.35, 0.15, 0.7, 1), alpha * 0.85, C, 0.25, alpha);
  }
}

function sampleTrunkX(pts, targetY) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if ((y0 <= targetY && y1 >= targetY) || (y0 >= targetY && y1 <= targetY)) {
      const u = Math.abs(y1 - y0) > 1e-4 ? (targetY - y0) / (y1 - y0) : 0;
      return lerp(x0, x1, clamp(u));
    }
  }
  return pts[pts.length - 1][0];
}

function heatCol(T) {
  if (T <= 0.06) return 0;
  return FIRE_RAMP[Math.min(FIRE_RAMP.length - 1, Math.floor((1 - Math.min(1, T)) * (FIRE_RAMP.length - 1)))];
}

function makeLichtenberg(R) {
  const out = [];
  const grow = (x, y, a, len, w, d, depth) => {
    const pts = [[x, y, d]];
    for (let s = 0; s < len; s += 2) {
      a += R.range(-0.32, 0.32);
      x += Math.cos(a) * 2;
      y = clamp(y + Math.sin(a) * 0.55, -2, 12);
      d += 2;
      pts.push([x, y, d]);
      if (depth < 2 && s > 6 && R.chance(0.1)) {
        grow(x, y, a + R.sign() * R.range(0.45, 1.15), (len - s) * R.range(0.32, 0.58), w * 0.58, d, depth + 1);
      }
    }
    out.push({ pts, w });
  };
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const baseA = side > 0 ? R.range(-0.48, 0.55) : Math.PI + R.range(-0.55, 0.48);
    grow(R.range(-4, 4), R.range(-1, 2), baseA, REACH * R.range(0.55, 0.96), 1, 0, 0);
  }
  return out;
}

export function create(o) {
  const C = fit(o.palette, 8);
  const R = new Rng(o.seed);
  const ps = new Particles({ rng: R, ground: () => 0, sparks: o.sparks || PLASMA_SPARKS });
  const hot = new Particles({ rng: R, ground: () => 0 });
  const lights = new Lights();

  const X_MIN = -OX + 6;
  const X_MAX = W_CANVAS - OX - 6;
  const Y_MIN = -OY + 6;
  const Y_MAX = H_CANVAS - OY - 5;

  const clipBolt = (b) => {
    const paths = [];
    for (const q of b.paths) {
      const pts = [];
      for (const pt of q.pts) {
        if (pt[0] < X_MIN + 4 || pt[0] > X_MAX - 4 || pt[1] > 2 || pt[1] < Y_MIN + 4) break;
        pts.push(pt);
      }
      if (q.w >= 1) paths.push({ w: q.w, pts: q.pts.map(([x, y]) => [clamp(x, X_MIN + 4, X_MAX - 4), clamp(y, Y_MIN + 4, 2)]) });
      else if (pts.length > 3) paths.push({ w: q.w, pts });
    }
    return { paths };
  };

  // Massive primary judgment lightning pillar + 2 return-stroke channels
  const X0 = R.range(-14, 14);
  const mainBolt = clipBolt(zigzag(R, X0, CLOUD_Y + 6, 0, -1, 0.14, 0.62, 1, 0));
  const mainTrunk = mainBolt.paths[0].pts;
  const drift = (dx) => (x, y) => [x + dx * Math.sin((Math.PI * (y - CLOUD_Y)) / -CLOUD_Y), y];
  const bolts = [
    mainBolt,
    bend({ paths: [{ pts: mainTrunk, w: 1 }, ...mainBolt.paths.slice(1, 6)] }, drift(3.2)),
    bend({ paths: [{ pts: mainTrunk, w: 1 }] }, drift(-3.5))
  ];

  // 4 flanking wild side bolts splitting from the storm canopy
  const sideTargets = [
    { sx: -54, tx: -112, at: S1 + 0.03 },
    { sx: 54, tx: 112, at: S1 + 0.05 },
    { sx: -32, tx: -66, at: STROKES[1].t + 0.02 },
    { sx: 32, tx: 66, at: STROKES[1].t + 0.04 }
  ].map((s) => ({
    ...s,
    bolt: clipBolt(zigzag(R, s.sx, CLOUD_Y + 12, s.tx, -1, 0.2, 0.45, 1, 0)),
    hit: false
  }));

  // Sculpted cumulonimbus storm canopy with flat dark base & billowing unclipped crown
  const clouds = [];
  for (let i = 0; i < 30; i++) {
    const u = i / 29;
    const x = lerp(-132, 132, u) + R.range(-7, 7);
    const arch = Math.pow(1 - Math.pow((u - 0.5) * 2, 2), 0.75);
    const r = R.range(13, 21) * (0.58 + 0.48 * arch);
    // Keep top edge strictly below Y_MIN + 4 so clouds never clip flat against frame top
    const rawY = CLOUD_Y - arch * 12 + R.range(-4, 8);
    const y = Math.max(Y_MIN + r * 1.15 + 3, rawY);
    clouds.push({ x, y, r, ph: R.range(0, TAU), spd: R.range(1.8, 3.6), arch });
  }

  const tree = makeLichtenberg(R);
  const lastStroke = STROKES[STROKES.length - 1];
  const endChan = bolts[STROKES.length - 1].paths[0].pts;
  const gone = endChan.map(([, y], i) => lastStroke.t + 0.30 + 0.76 * (0.5 * rand(o.seed, i, 5) + 0.5 * (1 - y / CLOUD_Y)));

  let t = 0;
  let struck = -1;

  const flickLevel = (age) => (age < 0 ? 0 : FLICK[Math.floor(age * 30 + 1e-4)] ?? 0);
  const currentStroke = () => {
    for (let i = STROKES.length - 1; i >= 0; i--) {
      if (t >= STROKES[i].t) {
        const a = t - STROKES[i].t;
        return { i, s: STROKES[i], a, k: flickLevel(a) * STROKES[i].k };
      }
    }
    return null;
  };
  const charge = () => Math.pow(clamp(t / S1), 1.45);
  const heatAt = () =>
    struck < 0
      ? 0
      : Math.max(...STROKES.slice(0, struck + 1).map((s) => s.k * Math.pow(clamp(1 - (t - s.t) / 1.6), 1.35)));

  function drawSigil(p, near) {
    const rx = 66;
    const ry = rx * SY;
    const burnt = t > S1 ? t - S1 : -1;
    if (burnt > 0.55) return;
    const rev = clamp(t / 0.24);
    const spin = t * 1.2;
    const a0 = burnt < 0 ? smooth(0, 0.1, t) : burnt < 0.08 ? 1 : 1 - (burnt - 0.08) / 0.47;
    if (a0 <= 0.02) return;
    const hotSig = burnt >= 0 && burnt < 0.08;
    const k = charge();
    const keep = (a) => (Math.sin(a) >= 0) === near;

    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU + spin;
      if (!keep(a) || i / 28 > rev) continue;
      for (const da of [0, 0.055, 0.11]) {
        const x = Math.cos(a + da) * rx;
        const y = Math.sin(a + da) * ry;
        p.dot(x, y, hotSig ? WHITE : near ? (k > 0.65 ? C[6] : C[5]) : k > 0.65 ? C[4] : C[3], a0);
        if (near) p.dot(x, y + 1, hotSig ? C[6] : C[2], a0);
      }
    }
    if (t > 0.18) {
      const aIn = a0 * clamp((t - 0.18) / 0.14);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU - spin * 0.8;
        if (!keep(a)) continue;
        p.dot(Math.cos(a) * (rx * 0.52), Math.sin(a) * (ry * 0.52), hotSig ? WHITE : near ? C[4] : C[2], aIn);
      }
      for (let j = 0; j < 4; j++) {
        const a = -spin * 0.6 + (j * TAU) / 4 + Math.PI / 4;
        if (!keep(a)) continue;
        p.line(
          Math.cos(a) * (rx - 10), Math.sin(a) * (ry - 10 * SY),
          Math.cos(a) * (rx + 10), Math.sin(a) * (ry + 10 * SY),
          hotSig ? WHITE : near ? C[6] : C[4], aIn
        );
      }
    }
    if (near && burnt < 0) {
      const pulse = 0.6 + 0.4 * Math.sin(t * (14 + 34 * k));
      p.circle(0, 0, (2 + 2.6 * k) * a0, k > 0.5 ? WHITE : C[6]);
      p.glow(0, -2, 22 + 28 * k, C[5], (0.32 + 0.48 * k * pulse) * a0);
    }
  }

  function drawStormClouds(p) {
    const fadeIn = smooth(0, 0.32, t);
    const fadeOut = 1 - smooth(DURATION - 0.92, DURATION - 0.14, t);
    const aCloud = fadeIn * fadeOut;
    if (aCloud <= 0.02) return;

    const s = currentStroke();
    const sheet = s && s.k > 0 ? s.k : t > 0.24 && t < S1 ? 0.38 * Math.pow(Math.max(0, Math.sin(t * 22)), 6) : 0;

    // Back dark anvil canopy
    for (const c of clouds) {
      const dx = Math.sin(t * c.spd + c.ph) * 2.5;
      const dy = Math.cos(t * c.spd * 0.8 + c.ph) * 1.2;
      p.disc(c.x + dx, c.y + dy, c.r * 1.1, CLOUD_DARK, aCloud * 0.82);
    }
    // Mid billowing body & electric underbelly
    for (const c of clouds) {
      const dx = Math.sin(t * c.spd + c.ph) * 2.5;
      const dy = Math.cos(t * c.spd * 0.8 + c.ph) * 1.2;
      const dist0 = Math.abs(c.x) / 138;
      const litCol = sheet > 0.14 ? mix(CLOUD_MID, C[4], clamp((1 - dist0 * 0.68) * sheet * 0.88)) : CLOUD_MID;
      p.disc(c.x + dx, c.y + dy - 1.5, c.r * 0.82, litCol, aCloud * 0.74);
      if (sheet > 0.1) {
        const rimA = clamp((1 - dist0 * 0.78) * sheet) * aCloud * 0.72;
        if (rimA > 0.04) {
          p.disc(c.x + dx, c.y + dy + c.r * 0.32, c.r * 0.56, mix(CLOUD_LIT, C[6], sheet * 0.85), rimA);
        }
      }
    }
    p.glow(0, CLOUD_Y + 8, 135, sheet > 0.4 ? C[5] : C[3], (0.22 + 0.7 * sheet) * aCloud);
  }

  return {
    update(dt) {
      t += dt;

      // Phase 1: Charge motes pulled into floor sigil
      if (t < S1 && R.chance(65 * dt)) {
        const a = R.range(0, TAU);
        const dist = R.range(36, 98);
        const sx = Math.cos(a) * dist;
        const sy = Math.min(-3, Math.sin(a) * dist * 0.42 - 14);
        ps.spawn(P.STREAK, sx, sy, -sx * 2.7, (-4 - sy) * 2.7, R.range(0.16, 0.28), R.chance(0.5) ? C[6] : C[4], 1.05);
      }

      // Main triple strokes
      for (const [i, s] of STROKES.entries()) {
        if (struck >= i || t < s.t) continue;
        struck = i;
        const k = s.k;
        lights.add(0, -82, 162, C[4], 0.92 * k, 0.48);
        lights.add(0, -6, 68, WHITE, 0.96 * k, 0.15);
        lights.add(0, CLOUD_Y + 14, 132, C[5], 0.76 * k, 0.32);

        for (let j = 0; j < Math.round(76 * k); j++) {
          const a = -Math.PI / 2 + R.range(-1.38, 1.38);
          const sp = R.range(125, 360) * (0.65 + 0.35 * k);
          ps.spawn(P.SPARK, R.range(-5, 5), -3, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.62));
        }
        for (let j = 0; j < Math.round(20 * k); j++) {
          const a = -Math.PI / 2 + R.range(-1.25, 1.25);
          const sp = R.range(85, 245);
          hot.spawn(P.SPARK, R.range(-4, 4), -2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.45, 0.9));
        }
        for (let j = 0; j < Math.round(9 * k); j++) {
          hot.spawn(P.EMBER, R.range(-14, 14), -3, R.range(-40, 40), -R.range(38, 98), R.range(0.7, 1.28));
        }
        for (let j = 0; j < Math.round(24 * k); j++) {
          const a = -Math.PI / 2 + R.range(-1.15, 1.15);
          const sp = R.range(60, 220);
          ps.spawn(P.GRIT, R.range(-6, 6), -2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.85, 1.35), R.pick(STONE), R.chance(0.4) ? 2 : 1);
        }
        for (let j = 0; j < Math.round(12 * k); j++) {
          const dir = j % 2 === 0 ? 1 : -1;
          ps.spawn(P.SMOKE, dir * R.range(4, 16), -R.range(2, 6), dir * R.range(55, 155), -R.range(6, 28), R.range(0.82, 1.38), mix(ASH, C[2], 0.25), R.range(4.5, 8), R.range(0, 0.08), PF.BIG);
        }
      }

      // Flanking wild side bolts impacting surrounding floor
      for (const sb of sideTargets) {
        if (!sb.hit && t >= sb.at) {
          sb.hit = true;
          lights.add(sb.tx, -12, 66, C[5], 0.74, 0.28);
          lights.add(sb.tx, -4, 32, WHITE, 0.8, 0.1);
          for (let j = 0; j < 24; j++) {
            const a = -Math.PI / 2 + R.range(-1.3, 1.3);
            const sp = R.range(85, 255);
            ps.spawn(P.SPARK, sb.tx + R.range(-3, 3), -2, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.48));
          }
          for (let j = 0; j < 5; j++) {
            ps.spawn(P.DUST, sb.tx + R.range(-4, 4), -2, R.range(-65, 65), -R.range(6, 22), R.range(0.42, 0.8), mix(ASH, C[2], 0.2), R.range(2.5, 4.5));
          }
        }
      }

      // Scorched ozone smoke rising after strikes
      if (struck >= 0 && t < 2.15 && R.chance(9 * dt)) {
        ps.spawn(P.SMOKE, R.range(-16, 16), -3, R.range(-8, 8), -R.range(14, 28), Math.min(R.range(0.85, 1.25), DURATION - 0.1 - t), 0, R.range(3, 5.5));
      }

      // Cooling ionized channel breaking into falling plasma motes
      for (let i = 0; i < gone.length - 1; i++) {
        if (gone[i] <= t && gone[i] > t - dt && rand(o.seed, i, 6) < 0.58) {
          const [x, y] = endChan[i];
          ps.spawn(P.MOTE, x, y, R.range(-15, 15), R.range(8, 30), Math.min(R.range(0.38, 0.72), DURATION - 0.1 - t), R.chance(0.5) ? C[6] : C[4], R.range(0.65, 1.15));
        }
      }

      ps.update(dt);
      hot.update(dt);
      lights.update(dt);

      for (const sys of [ps, hot]) {
        for (let i = sys.list.length - 1; i >= 0; i--) {
          const q = sys.list[i];
          if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
            sys.list.splice(i, 1);
          } else if (t > DURATION - 0.42) {
            q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.05 - t));
          }
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;

      drawStormClouds(p);
      drawSigil(p, false);

      // Crisp electromagnetic shockwave rings (disappear cleanly before dithering into sparse dots)
      for (const s of STROKES) {
        const uk = (t - s.t) / 0.34;
        if (uk > 0 && uk < 0.85) {
          const fade = clamp((0.85 - uk) / 0.35);
          band(p, 0, 0, 14 + 124 * ease.outCubic(uk), SY, Math.max(2.0, 7.5 * (1 - uk) * s.k), fade * s.k, C, (g) => Math.sin(g) < 0, uk < 0.18);
        }
      }

      // Lichtenberg floor fractures: electrified white-blue -> fiery ember -> cooling soot
      if (struck >= 0) {
        const s = currentStroke();
        const front = REACH * ease.outCubic(clamp((t - S1) / 0.32));
        const T0 = heatAt();
        const fade = 1 - smooth(DURATION - 0.92, DURATION - 0.14, t);
        const elec = s && s.a < 0.18 ? s.s.k * (1 - s.a / 0.18) : 0;

        for (const br of tree) {
          for (const [x, y, d] of br.pts) {
            if (d > front) break;
            const q = d / REACH;
            const n = rand(Math.round(x * 2), Math.round(y * 2), 9);
            const fresh = d > front - 8 && front < REACH;
            const T = T0 * (1.18 - q) * (br.w < 1 ? 0.78 : 1) - n * 0.24;
            const col = fresh || (elec > 0.25 && n < 0.88) ? (q < 0.52 ? WHITE : C[6]) : heatCol(T) || SOOT2;
            p.dot(x, y + 1, SOOT, fade);
            p.dot(x, y, col, fade);
            if ((fresh || elec > 0.28) && (Math.round(d) & 7) === 0) {
              p.glow(x, y, 9, C[5], 0.4 * fade);
            } else if (T > 0.22 && (Math.round(d) & 7) === 0) {
              p.glow(x, y, 6, col, 0.22 * T * fade);
            }
          }
        }
        // Central scorch pit
        const rx = 30;
        const ry = 5.5;
        for (let y = -1; y <= 5; y++) {
          for (let x = -rx; x <= rx; x++) {
            const d = Math.hypot(x / rx, y / ry);
            if (d > 1) continue;
            const n = rand(x * 19 + y, 41);
            const T = T0 * (1.28 - d) - n * 0.32;
            const col = T > 0.08 ? heatCol(T) : d < 0.55 ? SOOT : SOOT2;
            p.dot(x, y, col, fade * (T > 0.08 ? 1 : 1 - d * 0.4));
          }
        }
        if (T0 > 0.04) p.glow(0, -2, 48, heatCol(0.55) || C[4], 0.34 * T0 * fade);
      }

      ps.draw(p, "back");
      hot.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;
      const s = currentStroke();
      const f = Math.floor(t * 30 + 1e-4);
      const k = charge();

      drawSigil(p, true);

      // Near half of ground electromagnetic shockwaves
      for (const st of STROKES) {
        const uk = (t - st.t) / 0.34;
        if (uk > 0 && uk < 0.85) {
          const fade = clamp((0.85 - uk) / 0.35);
          band(p, 0, 0, 14 + 124 * ease.outCubic(uk), SY, Math.max(2.0, 7.5 * (1 - uk) * st.k), fade * st.k, C, (g) => Math.sin(g) >= 0, uk < 0.18);
        }
      }

      // Sheet lightning flickering inside the storm cloud deck
      if (t > 0.16 && t < DURATION - 0.9) {
        const rCloud = rng(o.seed, 43, Math.floor(t * 15));
        if ((s && s.k > 0.25) || rCloud.chance(t < S1 ? 0.58 : 0.3)) {
          const cx0 = rCloud.range(-104, 42);
          const cy0 = CLOUD_Y + rCloud.range(-10, 8);
          const cx1 = cx0 + rCloud.range(40, 94);
          const cy1 = cy0 + rCloud.range(-8, 12);
          drawCrackle(p, zigzag(rCloud, cx0, cy0, cx1, cy1, 0.25, 0.22, 0.75, 1), 0.78, C, 0.38, 0.92);
        }
      }

      // Phase 1: Static crackles rising from floor sigil
      if (t > 0.12 && t < S1) {
        const r = rng(o.seed, 61, f);
        for (let i = 0; i < Math.round(2 + 7 * k); i++) {
          const a = r.range(0, TAU);
          const x = Math.cos(a) * 66;
          const y = Math.sin(a) * 66 * SY;
          drawCrackle(p, zigzag(r, x, y, x + r.range(-5, 5), y - r.range(9, 24) * (0.5 + k), 0.42, 0.2, 0.8, 1), 0.5 + 0.45 * k, C, 0.34);
        }
      }

      // Stepped leader probing down from storm cloud + upward streamer rising from sigil
      if (t >= T_LEAD && t < S1) {
        const u = clamp((t - T_LEAD) / (S1 - T_LEAD));
        const steps = 9;
        const st = Math.min(steps, Math.floor(u * steps) + 1);
        const fresh = 1 - ((u * steps) % 1);
        const meetY = -36;
        const reachY = CLOUD_Y + (meetY - CLOUD_Y) * Math.pow(st / steps, 1.15);
        const prevY = CLOUD_Y + (meetY - CLOUD_Y) * Math.pow((st - 1) / steps, 1.15);
        for (const q of mainBolt.paths) {
          const tk = q.w >= 1;
          for (let i = 0; i < q.pts.length - 1; i++) {
            const [ax, ay] = q.pts[i];
            const [bx, by] = q.pts[i + 1];
            if (by > reachY) {
              if (ay <= reachY && i > 0) {
                p.circle(ax, ay, 1.8, WHITE);
                p.glow(ax, ay, 11, C[5], 0.58 * fresh + 0.2);
              }
              break;
            }
            const young = by > prevY;
            p.line(ax, ay, bx, by, young ? (fresh > 0.35 ? (tk ? WHITE : C[6]) : C[4]) : tk ? C[3] : C[2]);
          }
        }
        if (t > T_LEAD + 0.16) {
          const h = -meetY * ease.outQuad(seg(t, T_LEAD + 0.16, S1));
          const r = rng(o.seed, 77, f);
          const up = zigzag(r, 0, -1, r.range(-4, 4), -Math.max(5, h), 0.32, 0.25, 0.9, 1);
          drawCrackle(p, up, 0.94, C, 0.46);
          const tip = up.paths[0].pts[up.paths[0].pts.length - 1];
          p.circle(tip[0], tip[1], 1.9, WHITE);
          p.glow(tip[0], tip[1], 15, C[5], 0.6);
        }
      }

      // Main triple heavenly strokes + jagged plasma collar rings + cooling channel
      const next = STROKES.find((q) => q.t > t);
      if (next && next !== STROKES[0] && t > next.t - 0.06) {
        const tr = bolts[STROKES.indexOf(next)].paths[0].pts;
        const u = (t - (next.t - 0.06)) / 0.06;
        const i1 = Math.floor(u * tr.length);
        for (let i = 0; i < tr.length - 1; i++) {
          p.line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], i >= i1 - 14 && i <= i1 ? WHITE : C[3]);
        }
      } else if (s && s.k > 0) {
        const hero = s.i === 0 && s.a < 0.07;
        // Ultra-thick centerpiece judgment pillar (clearly dominates the side bolts)
        drawBoltStroke(p, bolts[s.i], s.k, C, s.i === 0 ? 2.95 : s.i === 1 ? 2.25 : 1.75, {
          hero,
          core: s.k > 0.5 ? (hero ? 3.2 : s.i === 0 ? 2.3 : 1.5) : 0.9,
          minY: CLOUD_Y + 8
        });

        // 3 jagged electromagnetic collar rings surging down the central judgment bolt (locked to trunk X!)
        if (s.i <= 1 && s.k > 0.52 && s.a < 0.22) {
          const rCol = rng(o.seed, 121 + s.i * 11, f);
          const ck = 1 - s.a / 0.22;
          const trunkPts = bolts[s.i].paths[0].pts;
          for (let c = 0; c < 3; c++) {
            const cy = lerp(CLOUD_Y + 30, -18, ((s.a * 4.4 + c / 3) % 1));
            const cx = sampleTrunkX(trunkPts, cy);
            const rx = 20 + 14 * (1 - ck) + c * 4;
            drawJaggedCollar(p, rCol, cx, cy, rx, rx * 0.25, C, ck * 0.92);
          }
        }

        // Explosive upward ground plasma flare & core sphere
        const rCore = (12 + (hero ? 9 : 0)) * s.k;
        p.circle(0, -3, rCore + 5, C[2]);
        p.circle(0, -3, rCore + 2, C[5]);
        p.circle(0, -3, rCore * 0.68, WHITE);
        if (s.a < 0.1) {
          flare(p, 0, -6, (108 - s.i * 18) * (1 - s.a / 0.1), 0.98, C);
        }
        p.glow(0, -28, 128, C[3], 0.56 * s.k);
        p.glow(0, -4, 48, WHITE, 0.5 * s.k);
      } else if (s) {
        const crumble = s.i === STROKES.length - 1;
        const cool = clamp((s.a - 0.24) / 0.44);
        const tr = bolts[s.i].paths[0].pts;
        for (let i = 0; i < tr.length - 1; i++) {
          if (crumble && t >= gone[i]) continue;
          const h = crumble ? 1 - clamp((t - lastStroke.t - 0.24) / Math.max(0.05, gone[i] - lastStroke.t - 0.24)) : 1 - cool;
          p.line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], h > 0.7 ? C[6] : h > 0.4 ? C[4] : h > 0.15 ? C[3] : C[2]);
          if (i % 6 === 0 && h > 0.3) p.glow(tr[i][0], tr[i][1], 8, C[4], 0.16 * h);
        }
      }

      // Flanking wild side bolts (noticeably slimmer than the massive center pillar)
      for (const sb of sideTargets) {
        const age = t - sb.at;
        if (age < 0 || age > 0.24) continue;
        const sk = flickLevel(age) * 0.82;
        if (sk > 0.05) {
          drawBoltStroke(p, sb.bolt, sk, C, 1.05, { core: sk > 0.55 ? 0.75 : 0, minY: CLOUD_Y + 10 });
          if (age < 0.08) {
            sparkle(p, sb.tx, -3, 15 * (1 - age / 0.08), WHITE, C[5], 0.68);
          }
        }
      }

      // Ground electric arcs racing along Lichtenberg cracks
      if (s && s.a < 0.4) {
        const r = rng(o.seed, 91, f);
        const run = s.i === 0 ? REACH * ease.outCubic(clamp(s.a / 0.32)) : REACH * clamp(s.a / 0.22);
        for (const br of tree) {
          if (br.w < 1 || r.next() < 0.35) continue;
          const i1 = br.pts.findIndex(([, , d]) => d > run);
          const j1 = i1 < 0 ? br.pts.length : i1;
          const j0 = Math.max(0, j1 - r.int(6, 12));
          const pts = br.pts.slice(j0, j1).map(([x, y]) => [x + r.range(-1, 1), y - 2 - r.range(0, 4)]);
          if (pts.length > 1) {
            drawCrackle(p, { paths: [{ pts, w: 1 }] }, 0.92 * (1 - s.a / 0.4) + 0.08, C, 0.36);
          }
        }
      }

      // Post-strike residual plasma arcs snapping around crater
      if (t > lastStroke.t + 0.25 && t < DURATION - 0.82) {
        const rf = rng(o.seed, 107, Math.floor(t * 16));
        const fade = 1 - seg(t, lastStroke.t + 0.25, DURATION - 0.82);
        if (rf.chance(0.68 * fade)) {
          const ex = rf.range(-42, 42);
          drawCrackle(p, zigzag(rf, 0, -3, ex, -rf.range(12, 42), 0.38, 0.15, 0.8, 1), 0.82 * fade, C, 0.32, fade);
        }
      }

      ps.draw(p, "front");
      hot.draw(p, "front");
      lights.draw(p);
    }
  };
}
