/* Sprite-Sheet VFX Manager for BROSTRIKE using pixelfx-rendered animations + 500-slot ParticlePool.
 * Combines 20 pre-rendered pixelfx MIT sprite sheets (assets/vfx/manifest.json) with
 * Trauma quadratic screen shake, ambient canyon/jungle embers, and 2-frame local Bayer pulses.
 */
(() => {
  "use strict";

  const PAL = window.BroStrikePalette;
  const SIM = window.BroStrikeSim;

  interface VfxManifestEntry {
    sourceId: string;
    file: string;
    fw: number;
    fh: number;
    cols: number;
    rows: number;
    count: number;
    fps: number;
    loop: boolean;
    pivotX: number;
    pivotY: number;
  }

  interface LoadedVfxEffect {
    meta: VfxManifestEntry;
    img: HTMLImageElement;
    loaded: boolean;
    ax: number;
    ay: number;
    baseScale: number;
  }

  interface ActiveEffect {
    key: string;
    x: number;
    y: number;
    flip: boolean;
    scale: number;
    age: number;
    maxAge: number;
  }

  interface LocalHighlight {
    x: number;
    y: number;
    r: number;
    frames: number;
  }

  // Calibrated world-space anchors (in sheet pixels) and visual pixel scales for BROSTRIKE (16px tiles, 270p view)
  const EFFECT_CALIBRATION: Record<string, { ax?: number; ay?: number; scale: number }> = {
    small_explosion:  { ax: 103, ay: 128, scale: 0.34 },
    dirt_explosion:   { ax: 126, ay: 126, scale: 0.35 },
    barrel_explosion: { ax: 130, ay: 132, scale: 0.40 },
    big_explosion:    { ax: 152, ay: 170, scale: 0.44 },
    cartoon_pow:      { ax: 70,  ay: 65,  scale: 0.30 },
    muzzle_smg:       { ax: 2,   ay: 11.5, scale: 0.42 },
    muzzle_shotgun:   { ax: 6,   ay: 21.5, scale: 0.36 },
    muzzle_pistol:    { ax: 5,   ay: 10,  scale: 0.40 },
    flamethrower:     { ax: 8,   ay: 46,  scale: 0.42 },
    bullet_impact:    { ax: 80,  ay: 29,  scale: 0.30 },
    hit_spark:        { ax: 14,  ay: 30,  scale: 0.30 },
    sword_slash:      { ax: 31,  ay: 56,  scale: 0.44 },
    poof:             { ax: 38,  ay: 54,  scale: 0.36 },
    burning:          { ax: 12,  ay: 52,  scale: 0.38 },
    flare:            { ax: 55,  ay: 95,  scale: 0.34 },
    respawn_beam:     { ax: 42,  ay: 136, scale: 0.56 },
    boss_zap:         { ax: 71,  ay: 32,  scale: 0.44 },
    ground_slam:      { ax: 114, ay: 102, scale: 0.36 },
    rocket_flame:     { ax: 191, ay: 16,  scale: 0.30 },
    fireball_proj:    { ax: 90,  ay: 15,  scale: 0.34 },
    nuke_explosion:   { ax: 198, ay: 281, scale: 0.42 },
    emp_blast:        { ax: 76,  ay: 68,  scale: 0.44 },
    warp_flash:       { ax: 93,  ay: 128, scale: 0.42 },
    parry_flash:      { ax: 83,  ay: 74,  scale: 0.32 },
  };

  const pool = window.BroStrikeParticles.createPool();
  const effects = new Map<string, LoadedVfxEffect>();
  const active: ActiveEffect[] = [];
  const highlights: LocalHighlight[] = [];

  const motes: Array<{ x: number; y: number; vx: number; vy: number; size: number; color: string }> = [];
  for (let i = 0; i < 48; i++) {
    motes.push({
      x: (i * 73) % 920,
      y: (i * 41) % 480,
      vx: -10 - (i % 4) * 5,
      vy: 3 + (i % 3) * 2,
      size: i % 5 === 0 ? 2 : 1,
      color: i % 3 === 0 ? "#ffe787" : (i % 3 === 1 ? "#ff8c2b" : "#d9a273"),
    });
  }

  let trauma = 0;
  let shakeTime = 0;
  let manifestLoaded = false;

  function ensureManifest(): void {
    if (manifestLoaded) return;
    manifestLoaded = true;
    PAL.loadJson<{ effects?: Record<string, VfxManifestEntry> }>("assets/vfx/manifest.json", (data) => {
      const map = data && data.effects ? data.effects : {};
      for (const key of Object.keys(map)) {
        const meta = map[key];
        const cal = EFFECT_CALIBRATION[key] || { scale: 0.36 };
        const entry: LoadedVfxEffect = {
          meta,
          img: null as any,
          loaded: false,
          ax: cal.ax !== undefined ? cal.ax : meta.pivotX,
          ay: cal.ay !== undefined ? cal.ay : meta.pivotY,
          baseScale: cal.scale,
        };
        effects.set(key, entry);
        entry.img = PAL.loadImage(`assets/vfx/${meta.file}`, () => {
          entry.loaded = true;
        });
      }
    });
  }

  ensureManifest();

  function clear(): void {
    pool.clear();
    active.length = 0;
    highlights.length = 0;
    trauma = 0;
  }

  function addTrauma(amount: number): void {
    trauma = Math.min(1.0, Math.max(0, trauma + amount));
  }

  function spawnSheet(key: string, x: number, y: number, flip = false, scaleOverride?: number, fpsBoost = 1): void {
    ensureManifest();
    const eff = effects.get(key);
    const cal = EFFECT_CALIBRATION[key];
    const scale = scaleOverride !== undefined ? scaleOverride : (eff ? eff.baseScale : (cal ? cal.scale : 0.36));
    const maxAge = eff
      ? Math.max(0.14, eff.meta.count / Math.max(12, eff.meta.fps * fpsBoost))
      : 0.42;
    if (active.length > 96) active.shift();
    active.push({ key, x, y, flip, scale, age: 0, maxAge });
  }

  function triggerEffect(key: string, x: number, y: number, flip = false, scale?: number): void {
    spawnSheet(key, x, y, flip, scale, 1);
  }

  function triggerMuzzle(x: number, y: number, flip: boolean, kind: string): void {
    const key =
      kind === "flamethrower" ? "flamethrower"
        : kind === "muzzle_shotgun" ? "muzzle_shotgun"
        : kind === "muzzle_pistol" ? "muzzle_pistol"
        : "muzzle_smg";
    spawnSheet(key, x, y, flip, undefined, key === "flamethrower" ? 1.5 : 1.15);
    if (highlights.length > 16) highlights.shift();
    highlights.push({ x, y, r: key === "muzzle_shotgun" ? 26 : 18, frames: 2 });
  }

  function triggerExplosion(x: number, y: number, radius: number, isBig: boolean): void {
    const r = radius || 36;
    let key = "small_explosion";
    let scale = Math.max(0.28, Math.min(0.46, r / 96));
    if (r >= 54) {
      key = "nuke_explosion";
      scale = Math.max(0.38, Math.min(0.56, r / 120));
    } else if (r >= 46) {
      key = "big_explosion";
      scale = Math.max(0.38, Math.min(0.54, r / 112));
    } else if (isBig || r >= 36) {
      key = "barrel_explosion";
      scale = Math.max(0.35, Math.min(0.48, r / 95));
    } else if (r >= 26) {
      key = ((Math.round(x + y) & 1) === 0) ? "dirt_explosion" : "small_explosion";
      scale = Math.max(0.30, Math.min(0.42, r / 92));
    }
    spawnSheet(key, x, y, false, scale, 1);
    pool.spawnDust(x, y, "stone", r >= 54 ? 22 : (isBig ? 14 : 7));
    pool.spawnSparks(x, y, r >= 54 ? 20 : (isBig ? 14 : 7), 0);

    if (highlights.length > 16) highlights.shift();
    highlights.push({ x, y, r: Math.min(76, r * 1.3), frames: r >= 54 ? 3 : 2 });
    if (isBig) addTrauma(r >= 54 ? 0.36 : 0.25);
  }

  function triggerSlash(x: number, y: number, flip: boolean): void {
    spawnSheet("sword_slash", x, y, flip, undefined, 1.15);
  }

  function triggerImpact(x: number, y: number, kind = "spark", flip = false): void {
    if (kind === "pow" || kind === "cartoon_pow") {
      spawnSheet("cartoon_pow", x, y, flip, undefined, 1.1);
      pool.spawnSparks(x, y, 8, 0);
    } else if (kind === "bullet_impact") {
      spawnSheet("bullet_impact", x, y, flip, undefined, 1.2);
      pool.spawnSparks(x, y, 4, 0);
    } else {
      spawnSheet("hit_spark", x, y, flip, undefined, 1.25);
      pool.spawnSparks(x, y, 5, 0);
    }
  }

  function triggerBeam(x: number, y: number): void {
    spawnSheet("respawn_beam", x, y, false, undefined, 1);
    if (highlights.length > 16) highlights.shift();
    highlights.push({ x, y: y - 16, r: 22, frames: 3 });
  }

  function drawFrame(
    ctx: CanvasRenderingContext2D,
    eff: LoadedVfxEffect,
    frameIdx: number,
    sx: number,
    sy: number,
    flip: boolean,
    scale: number
  ): void {
    if (!eff.loaded || !eff.img || eff.meta.count <= 0) return;
    const f = ((frameIdx % eff.meta.count) + eff.meta.count) % eff.meta.count;
    const col = f % eff.meta.cols;
    const row = Math.floor(f / eff.meta.cols);
    const dw = Math.max(1, Math.round(eff.meta.fw * scale));
    const dh = Math.max(1, Math.round(eff.meta.fh * scale));
    const ox = Math.round(eff.ax * scale);
    const oy = Math.round(eff.ay * scale);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(sx), Math.round(sy));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(
      eff.img,
      col * eff.meta.fw,
      row * eff.meta.fh,
      eff.meta.fw,
      eff.meta.fh,
      -ox,
      -oy,
      dw,
      dh
    );
    ctx.restore();
  }

  function drawLoopEffect(
    ctx: CanvasRenderingContext2D,
    key: string,
    sx: number,
    sy: number,
    flip: boolean,
    time: number
  ): boolean {
    ensureManifest();
    const eff = effects.get(key);
    if (!eff || !eff.loaded) return false;
    const frameIdx = Math.floor(time * eff.meta.fps);
    drawFrame(ctx, eff, frameIdx, sx, sy, flip, eff.baseScale);
    return true;
  }

  function update(dt: number, st: any, camX: number, camY: number, viewW: number, viewH: number): void {
    ensureManifest();
    shakeTime += dt;
    if (trauma > 0) trauma = Math.max(0, trauma - dt * 1.85);

    const isSolidAt = st
      ? (wx: number, wy: number) => {
          const tx = Math.floor(wx / SIM.TILE);
          const ty = Math.floor(wy / SIM.TILE);
          const t = SIM.getTile(st, tx, ty);
          return SIM.isSolidTile(t) || t === SIM.T_WOOD_BRIDGE;
        }
      : undefined;
    pool.update(dt, isSolidAt);

    for (let i = active.length - 1; i >= 0; i--) {
      active[i].age += dt;
      if (active[i].age >= active[i].maxAge) {
        active[i] = active[active.length - 1];
        active.pop();
      }
    }
    for (let i = highlights.length - 1; i >= 0; i--) {
      highlights[i].frames -= 1;
      if (highlights[i].frames <= 0) {
        highlights[i] = highlights[highlights.length - 1];
        highlights.pop();
      }
    }

    for (const m of motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < camX - 16) m.x = camX + viewW + 12;
      if (m.x > camX + viewW + 16) m.x = camX - 12;
      if (m.y < camY - 12) m.y = camY + viewH + 8;
      if (m.y > camY + viewH + 12) m.y = camY - 8;
    }
  }

  function getShakeTransform(time: number): { ox: number; oy: number; angle: number } {
    const pow = trauma * trauma;
    if (pow <= 0.001) return { ox: 0, oy: 0, angle: 0 };
    return {
      ox: Math.round(Math.sin(time * 47.3) * 10 * pow),
      oy: Math.round(Math.cos(time * 53.7) * 8 * pow),
      angle: Math.sin(time * 39.1) * 0.028 * pow,
    };
  }

  function renderLocalHighlights(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    for (const h of highlights) {
      const sx = Math.round(h.x - camX);
      const sy = Math.round(h.y - camY);
      PAL.fillBayerCircle(ctx, sx, sy, h.r, "rgba(255, 231, 135, 0.28)", 6);
    }
  }

  function renderWorldVfx(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void {
    // 1. Render 500-slot physical particle pool (shell casings, rock debris, sparks)
    pool.render(ctx, camX, camY, viewW, viewH);

    // 2. Render active pixelfx sprite-sheet animations
    for (const item of active) {
      const eff = effects.get(item.key);
      if (!eff || !eff.loaded) continue;
      const sx = item.x - camX;
      const sy = item.y - camY;
      if (sx < -160 || sx > viewW + 160 || sy < -160 || sy > viewH + 160) continue;
      const frameIdx = Math.min(eff.meta.count - 1, Math.floor((item.age / item.maxAge) * eff.meta.count));
      drawFrame(ctx, eff, frameIdx, sx, sy, item.flip, item.scale);
    }
  }

  function renderAmbientParticles(ctx: CanvasRenderingContext2D, camX: number, camY: number, _viewW: number, _viewH: number): void {
    for (const m of motes) {
      const sx = Math.round(m.x - camX);
      const sy = Math.round(m.y - camY);
      ctx.fillStyle = m.color;
      ctx.fillRect(sx, sy, m.size, m.size);
    }
  }

  window.BroStrikeVFXManager = {
    pool,
    get trauma() {
      return trauma;
    },
    clear,
    addTrauma,
    triggerMuzzle,
    triggerExplosion,
    triggerSlash,
    triggerImpact,
    triggerBeam,
    triggerEffect,
    drawLoopEffect,
    update,
    getShakeTransform,
    renderWorldVfx,
    renderLocalHighlights,
    renderAmbientParticles,
  };
})();
