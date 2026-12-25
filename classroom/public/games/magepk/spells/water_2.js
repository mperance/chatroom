// 水系 2 阶 · 怒涛水柱 (Hydro Geyser) — Tier 2 Pressurized Spiral Water Pillar, Cascading Foam Canopy & Splash Pool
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

const W_CANVAS = 300;
const H_CANVAS = 200;
const OX = 150;
const OY = 168;
const SY = 0.22;

const T_ERUPT = 0.38;
const T_DROP = 1.48;
const DURATION = 2.38;

const WATER_PAL = [
  "#07193a",
  "#0c3272",
  "#135cb4",
  "#1d8ae0",
  "#42bcf6",
  "#8ee6ff",
  "#dcf9ff",
  "#ffffff"
];

export const meta = {
  name: "Hydro Geyser",
  desc: "A surging tier-2 water spell: a bubbling tide pool forms on the floor before a pressurized spiral water geyser blasts skyward into a foaming umbrella crown, raining arcing waterfalls and bouncing droplets back into rippling pools.",
  tags: ["water", "geyser", "pillar", "splash", "aoe", "magic", "spell", "ground", "one-shot"],
  size: [W_CANVAS, H_CANVAS],
  origin: [OX, OY],
  duration: DURATION,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: WATER_PAL,
    seed: 55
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

  const drops = [];
  const ripples = [];
  const addDrop = (x, y, vx, vy, s) => drops.push({ x, y, vx, vy, s, life: 1.0, bounced: false });

  let t = 0;
  let erupted = false;

  const geyserH = (tt) => {
    if (tt < T_ERUPT) return 0;
    if (tt < T_DROP) return 132 * ease.outBack(seg(tt, T_ERUPT, T_ERUPT + 0.22), 1.3);
    return 132 * (1 - ease.inQuad(seg(tt, T_DROP, T_DROP + 0.34)));
  };

  const geyserW = (tt) => {
    if (tt < T_ERUPT) return 0;
    if (tt < T_DROP) return 18 + Math.sin(tt * 28) * 1.5;
    return 18 * (1 - seg(tt, T_DROP, T_DROP + 0.34));
  };

  return {
    update(dt) {
      t += dt;

      // Phase 1: Bubbling ground pool ripples
      if (t < T_ERUPT && R.chance(24 * dt)) {
        ripples.push({ x: R.range(-28, 28), r: 3, maxR: R.range(16, 36), life: 0.38, max: 0.38 });
        addDrop(R.range(-22, 22), -2, R.range(-30, 30), -R.range(45, 115), R.range(1.2, 2.2));
      }

      if (!erupted && t >= T_ERUPT) {
        erupted = true;
        lights.add(0, -68, 125, C[4], 0.92, 0.58);
        lights.add(0, -14, 62, WHITE, 0.88, 0.14);
        for (let i = 0; i < 42; i++) {
          const a = -Math.PI / 2 + R.range(-0.95, 0.95);
          const sp = R.range(135, 315);
          addDrop(R.range(-12, 12), -6, Math.cos(a) * sp, Math.sin(a) * sp, R.range(1.5, 3.0));
        }
      }

      // Phase 2: Continuous waterfall droplets cascading off the umbrella foam crown!
      if (t >= T_ERUPT + 0.08 && t < T_DROP + 0.12) {
        const hNow = geyserH(t);
        if (R.chance(140 * dt)) {
          const side = R.sign();
          addDrop(
            side * R.range(8, 28),
            -hNow + R.range(-8, 12),
            side * R.range(52, 148),
            -R.range(18, 92),
            R.range(1.4, 3.0)
          );
        }
        if (R.chance(40 * dt)) {
          const side = R.sign();
          ps.spawn(P.VAPOUR, side * R.range(10, 26), -R.range(2, 8), side * R.range(38, 95), -R.range(8, 24), R.range(0.38, 0.72), C[6], R.range(4, 7.2));
        }
      }

      // Update falling droplets & spawn floor ripples when they splash down
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life -= dt;
        d.vy += GRAVITY * 0.92 * dt;
        d.vx -= d.vx * 0.5 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y >= 0 && d.vy > 0) {
          d.y = -0.5;
          if (!d.bounced && d.vy > 110) {
            d.bounced = true;
            d.vy = -d.vy * 0.28;
            d.vx *= 0.65;
            if (R.chance(0.28) && ripples.length < 18) {
              ripples.push({ x: d.x, r: 2, maxR: R.range(10, 22), life: 0.34, max: 0.34 });
            }
          } else {
            d.life = 0;
          }
        }
        if (d.life <= 0 || d.x < X_MIN || d.x > X_MAX || d.y < Y_MIN || d.y > Y_MAX || t > DURATION - 0.12) {
          drops.splice(i, 1);
        }
      }

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.life -= dt;
        if (rp.life <= 0) ripples.splice(i, 1);
      }

      ps.update(dt);
      lights.update(dt);
      for (let i = ps.list.length - 1; i >= 0; i--) {
        const q = ps.list[i];
        if (q.x < X_MIN || q.x > X_MAX || q.y < Y_MIN || q.y > Y_MAX) {
          ps.list.splice(i, 1);
        } else if (t > DURATION - 0.4) {
          q.life = Math.min(q.life, Math.max(0.01, DURATION - 0.05 - t));
        }
      }
    },

    drawBack(p) {
      if (t >= DURATION - 0.03) return;
      // Solid shrinking water pool on the ground (shrinks away cleanly — zero Bayer checkerboard!)
      const poolGrow = ease.outCubic(seg(t, 0, T_ERUPT + 0.3));
      const poolShrink = 1 - ease.inQuad(seg(t, T_DROP + 0.16, DURATION - 0.12));
      const rx = lerp(0, 92, poolGrow) * poolShrink;
      if (rx > 3) {
        p.ellipse(0, 2, rx, rx * SY, C[1]);
        p.ellipse(0, 1, rx * 0.78, rx * 0.78 * SY, C[3]);
        band(p, 0, 1, rx, SY, Math.max(1.5, 3.2 * poolShrink), 0.92, C, (g) => Math.sin(g) < 0, false);
        p.glow(0, 0, rx * 0.9, C[4], 0.28 * poolShrink);
      }
      // Eruption ground tide shockwave (far half)
      const gk = (t - T_ERUPT) / 0.48;
      if (gk > 0 && gk < 0.88) {
        const gf = clamp((0.88 - gk) / 0.34);
        band(p, 0, 0, 16 + 106 * ease.outCubic(gk), SY, Math.max(2, 7 * (1 - gk)), gf, C, (g) => Math.sin(g) < 0, gk < 0.16);
      }
      ps.draw(p, "back");
    },

    draw(p) {
      if (t >= DURATION - 0.03) return;

      // Ground pool rim & droplet splash ripples (near half)
      const poolGrow = ease.outCubic(seg(t, 0, T_ERUPT + 0.3));
      const poolShrink = 1 - ease.inQuad(seg(t, T_DROP + 0.16, DURATION - 0.12));
      const rx = lerp(0, 92, poolGrow) * poolShrink;
      if (rx > 3) {
        band(p, 0, 1, rx, SY, Math.max(1.5, 3.2 * poolShrink), 0.92, C, (g) => Math.sin(g) >= 0, false);
      }
      for (const rp of ripples) {
        const u = 1 - rp.life / rp.max;
        const r = lerp(rp.r, rp.maxR, ease.outCubic(u));
        band(p, rp.x, 1, r, SY, 1.5, 1 - u, C, () => true, false);
      }
      const gk = (t - T_ERUPT) / 0.48;
      if (gk > 0 && gk < 0.88) {
        const gf = clamp((0.88 - gk) / 0.34);
        band(p, 0, 0, 16 + 106 * ease.outCubic(gk), SY, Math.max(2, 7 * (1 - gk)), gf, C, (g) => Math.sin(g) >= 0, gk < 0.16);
      }

      // Main pressurized vertical water geyser column (solid opaque pixel shading — zero Bayer grid!)
      const hNow = geyserH(t);
      const wNow = geyserW(t);
      if (hNow > 4 && wNow > 1.5) {
        const hero = t >= T_ERUPT && t < T_ERUPT + 0.075;
        // Layered vertical column strips from outer dark rim -> blue body -> cyan lit side -> white core
        for (let y = 0; y <= hNow; y += 2) {
          const u = y / Math.max(1, hNow);
          const flair = 1 + 0.42 * Math.pow(u, 2.4) + 0.25 * Math.pow(1 - u, 3);
          const wobble = Math.sin(u * 9 - t * 22) * 2.2;
          const hw = wNow * flair;
          const cy = -y;
          p.rect(wobble - hw - 1.5, cy - 1, (hw + 1.5) * 2, 3, C[0]);
          p.rect(wobble - hw, cy - 1, hw * 2, 3, hero ? WHITE : C[2]);
          p.rect(wobble - hw * 0.82, cy - 1, hw * 1.35, 3, hero ? WHITE : C[4]);
          p.rect(wobble - hw * 0.55, cy - 1, hw * 0.65, 3, hero ? WHITE : C[6]);
          p.rect(wobble - hw * 0.28, cy - 1, hw * 0.24, 3, WHITE);
        }

        // Spiraling white-cyan hydro ribbons racing upward around the geyser
        for (let s = 0; s < 2; s++) {
          let px = 0;
          let py = 0;
          let drawSeg = false;
          for (let i = 0; i <= 24; i++) {
            const u = i / 24;
            const ang = u * 9.5 - t * 18 + s * Math.PI;
            const front = Math.sin(ang) >= -0.15;
            const hw = wNow * (1.18 + 0.45 * Math.pow(u, 2.2));
            const nx = Math.cos(ang) * hw;
            const ny = -u * hNow;
            if (i > 0 && front && drawSeg) {
              p.beam(px, py, nx, ny, 2.2, s === 0 ? WHITE : C[6]);
            }
            px = nx;
            py = ny;
            drawSeg = front;
          }
        }

        // Dynamic wild water-burst crown: jagged upward spray plumes + 4 curved cascading fountain jets (no mushroom cap!)
        const topY = -hNow;
        const sc = wNow / 18;
        // 5 Jagged upward churning spray spikes at geyser summit
        for (let k = -2; k <= 2; k++) {
          const phase = t * 24 + k * 1.9;
          const baseX = k * 7.5 * sc;
          const spH = (20 - Math.abs(k) * 4 + Math.sin(phase) * 5) * sc;
          const tipX = baseX + k * 7 * sc + Math.cos(phase) * 3;
          const tipY = Math.max(Y_MIN + 6, topY - spH);
          const bw = 5.5 * sc;
          p.tri(baseX - bw, topY + 6, baseX + bw, topY + 6, tipX, tipY, C[4]);
          p.tri(baseX - bw * 0.6, topY + 5, baseX + bw * 0.4, topY + 5, tipX, tipY, WHITE);
        }
        // 4 Curved arcing fountain water curtains pouring outward from the summit!
        for (const side of [-1, 1]) {
          for (let j = 0; j < 2; j++) {
            let px = side * (8 + j * 4) * sc;
            let py = topY + 4;
            const reach = (38 + j * 22) * sc;
            for (let s = 1; s <= 10; s++) {
              const u = s / 10;
              const nx = side * (8 + j * 4 + reach * u);
              const ny = Math.min(-2, topY + 4 - Math.sin(u * Math.PI * 0.55) * (14 - j * 4) + u * u * (hNow * 0.72));
              const bw = Math.max(1.2, (4.2 - j * 1.0) * (1 - u * 0.65) * sc);
              p.beam(px, py, nx, ny, bw + 1.2, C[3]);
              p.beam(px, py, nx, ny, bw * 0.65, u < 0.55 ? WHITE : C[6]);
              px = nx;
              py = ny;
            }
          }
        }
        // Wild splashing base surge horns flaring outwards along floor
        for (const side of [-1, 1]) {
          const sx = side * (wNow * 1.05);
          const tipX = side * (wNow * 2.1 + Math.sin(t * 26 + side) * 4);
          const tipY = -(18 + Math.cos(t * 22 + side) * 4) * sc;
          p.tri(sx - side * 8, 0, sx + side * 6, 0, tipX, tipY, C[4]);
          p.tri(sx - side * 4, 0, sx + side * 3, 0, tipX, tipY, WHITE);
        }
        p.glow(0, -hNow * 0.5, 68, C[4], 0.4);
      }

      if (t >= T_ERUPT && t < T_ERUPT + 0.14) {
        const fk = 1 - (t - T_ERUPT) / 0.14;
        flare(p, 0, -18, 56 * fk + 10, 0.95, C);
      }

      // Cascading arcing water droplets
      for (const d of drops) {
        const a = clamp(d.life / 0.25);
        const sp = Math.hypot(d.vx, d.vy) || 1;
        const ux = d.vx / sp;
        const uy = d.vy / sp;
        const len = Math.min(7, 1 + sp * 0.022);
        p.line(d.x - ux * len, d.y - uy * len, d.x, d.y, C[3], a);
        p.circle(d.x, d.y, Math.max(1.1, d.s * 0.62), C[5], a);
        p.px(d.x, d.y, WHITE);
      }

      ps.draw(p, "front");
      lights.draw(p);
    }
  };
}
