/* ============================================================================
   深渊尖塔 — Performance-Optimized Canvas VFX Engine
   - DPR capped at 1.25x (4x fewer pixels on Retina/scaled Windows laptops)
   - Adaptive FPS: 60fps during combat VFX/drag, 20fps idle ambient, 0fps when hidden/perfMode
   - Lazy VFX image loading + clean pause()/resume()/destroy() for SPA chatroom exit
   ============================================================================ */
window.Spire = window.Spire || {};

window.Spire.VFX = (function () {
  let canvas = null;
  let ctx = null;
  let W = 1280, H = 720;
  let running = false;
  let paused = false;
  let perfMode = false;
  let rafId = null;
  let lastTime = 0;
  let lastIdleDraw = 0;
  let clearedWhileIdle = false;
  let preloaded = false;
  let theme = 'dungeon';

  const images = {};
  const strips = [];
  const stamps = [];
  const particles = [];
  const ambient = [];
  let arrow = null;

  const ASSET_LIST = {
    strip_fire_slash:    'assets/vfx/strip_fire_slash.png',
    strip_poison_splash: 'assets/vfx/strip_poison_splash.png',
    strip_shadow_burst:  'assets/vfx/strip_shadow_burst.png',
    strip_crimson_slash: 'assets/vfx/strip_crimson_slash.png',
    impact_slash_red:    'assets/vfx/impact_slash_red.png',
    impact_slash_crit:   'assets/vfx/impact_slash_crit.png',
    impact_shield_blue:  'assets/vfx/impact_shield_blue.png',
    impact_poison_cloud: 'assets/vfx/impact_poison_cloud.png',
    aura_blue:           'assets/vfx/aura_blue.png',
    aura_green:          'assets/vfx/aura_green.png',
    aura_gold:           'assets/vfx/aura_gold.png'
  };

  function preload() {
    if (preloaded) return;
    preloaded = true;
    Object.keys(ASSET_LIST).forEach(k => {
      const img = new Image();
      img.decoding = 'async';
      img.src = ASSET_LIST[k];
      images[k] = img;
    });
  }

  function ensureImg(k) {
    if (!images[k] && ASSET_LIST[k]) {
      const img = new Image();
      img.decoding = 'async';
      img.src = ASSET_LIST[k];
      images[k] = img;
    }
    return images[k];
  }

  function onVisChange() {
    if (document.hidden) pause();
    else resume();
  }

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    // Restore saved perfMode preference
    try { perfMode = localStorage.getItem('spire_perf_mode') === '1'; } catch (e) {}
    document.body.classList.toggle('perf-mode', perfMode);

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisChange);
    seedAmbient();

    // Defer VFX sheet preloading until browser is idle (keeps initial load super fast!)
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => preload(), { timeout: 2200 });
    } else {
      setTimeout(preload, 1600);
    }

    if (!running) {
      running = true;
      paused = false;
      lastTime = performance.now();
      scheduleNext();
    }
  }

  function scheduleNext() {
    if (!running || paused || rafId !== null) return;
    rafId = requestAnimationFrame(loop);
  }

  function pause() {
    paused = true;
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
  }

  function resume() {
    if (!running) return;
    paused = false;
    lastTime = performance.now();
    scheduleNext();
  }

  function destroy() {
    running = false;
    pause();
    strips.length = 0; stamps.length = 0; particles.length = 0; arrow = null;
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisChange);
    if (ctx) ctx.clearRect(0, 0, W, H);
  }

  function setPerfMode(enabled) {
    perfMode = !!enabled;
    document.body.classList.toggle('perf-mode', perfMode);
    try { localStorage.setItem('spire_perf_mode', perfMode ? '1' : '0'); } catch (e) {}
    if (perfMode && ctx && strips.length === 0 && stamps.length === 0 && particles.length === 0 && !arrow) {
      ctx.clearRect(0, 0, W, H);
      clearedWhileIdle = true;
    } else {
      clearedWhileIdle = false;
      scheduleNext();
    }
    return perfMode;
  }

  function isPerfMode() { return perfMode; }

  function resize() {
    if (!canvas) return;
    // Cap DPR at 1.25x for massive GPU fill-rate savings on 150%-200% Windows displays
    const dpr = Math.min(window.devicePixelRatio || 1, perfMode ? 1.0 : 1.25);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setTheme(t) {
    theme = t || 'dungeon';
    if (t === 'dungeon' || t === 'sanctum') preload();
  }

  function seedAmbient() {
    ambient.length = 0;
    const count = 18; // Lean atmospheric motes (down from 42!)
    for (let i = 0; i < count; i++) {
      ambient.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.3 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 12,
        vy: -11 - Math.random() * 22,
        alpha: 0.18 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function spawnParticles(x, y, color, count, speed) {
    const n = perfMode ? Math.max(4, Math.floor((count || 14) * 0.45)) : Math.min(18, count || 14);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (speed || 175) * (0.35 + Math.random() * 0.85);
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 42,
        r: 2 + Math.random() * 3.8,
        life: 0.32 + Math.random() * 0.30,
        maxLife: 0.62,
        color
      });
    }
    clearedWhileIdle = false;
    scheduleNext();
  }

  function playEffect(kind, x, y, scale) {
    const sc = scale || 1.0;
    clearedWhileIdle = false;
    if (kind === 'fire_slash') {
      ensureImg('strip_fire_slash');
      strips.push({ img: 'strip_fire_slash', x, y, frames: 6, dur: 0.36, t: 0, size: 265 * sc, additive: true });
      spawnParticles(x, y, '#ff7b1a', 14, 220);
    } else if (kind === 'poison_splash') {
      ensureImg('strip_poison_splash');
      strips.push({ img: 'strip_poison_splash', x, y, frames: 6, dur: 0.42, t: 0, size: 250 * sc, additive: false });
      spawnParticles(x, y, '#4cd137', 12, 165);
    } else if (kind === 'shadow_burst') {
      ensureImg('strip_shadow_burst');
      strips.push({ img: 'strip_shadow_burst', x, y, frames: 6, dur: 0.40, t: 0, size: 255 * sc, additive: true });
      spawnParticles(x, y, '#a855f7', 14, 195);
    } else if (kind === 'crimson_slash') {
      ensureImg('strip_crimson_slash');
      strips.push({ img: 'strip_crimson_slash', x, y, frames: 6, dur: 0.35, t: 0, size: 270 * sc, additive: false });
      spawnParticles(x, y, '#ff2e4c', 14, 220);
    } else if (kind === 'slash_red') {
      ensureImg('impact_slash_red');
      stamps.push({ img: 'impact_slash_red', x, y, dur: 0.26, t: 0, size: 205 * sc, rot: (Math.random() - 0.5) * 0.5, additive: true });
      spawnParticles(x, y, '#ff4757', 10, 180);
    } else if (kind === 'slash_crit') {
      ensureImg('impact_slash_crit');
      stamps.push({ img: 'impact_slash_crit', x, y, dur: 0.26, t: 0, size: 210 * sc, rot: (Math.random() - 0.5) * 0.5, additive: true });
      spawnParticles(x, y, '#38bdf8', 12, 195);
    } else if (kind === 'shield') {
      ensureImg('impact_shield_blue');
      stamps.push({ img: 'impact_shield_blue', x, y, dur: 0.38, t: 0, size: 200 * sc, rot: 0, additive: true });
      spawnParticles(x, y, '#60a5fa', 10, 130);
    } else if (kind === 'aura_gold') {
      ensureImg('aura_gold');
      stamps.push({ img: 'aura_gold', x, y: y + 22, dur: 0.46, t: 0, size: 215 * sc, rot: 0, additive: true });
      spawnParticles(x, y, '#fbbf24', 12, 155);
    } else if (kind === 'aura_green') {
      ensureImg('aura_green');
      stamps.push({ img: 'aura_green', x, y: y + 22, dur: 0.46, t: 0, size: 215 * sc, rot: 0, additive: false });
      spawnParticles(x, y, '#2ecc71', 10, 145);
    } else if (kind === 'aura_blue') {
      ensureImg('aura_blue');
      stamps.push({ img: 'aura_blue', x, y: y + 22, dur: 0.46, t: 0, size: 215 * sc, rot: 0, additive: true });
      spawnParticles(x, y, '#38bdf8', 10, 145);
    } else {
      ensureImg('impact_slash_red');
      stamps.push({ img: 'impact_slash_red', x, y, dur: 0.25, t: 0, size: 190 * sc, rot: 0, additive: true });
    }
    scheduleNext();
  }

  function setTargetArrow(data) {
    arrow = data;
    if (data) {
      clearedWhileIdle = false;
      scheduleNext();
    }
  }

  function drawTargetArrow(now) {
    if (!arrow) return;
    const { x1, y1, x2, y2, valid } = arrow;
    const cx = (x1 + x2) * 0.5;
    const cy = Math.min(y1, y2) - Math.max(95, Math.abs(x2 - x1) * 0.24);
    const colMain = valid ? '#ff3b3b' : '#f59e0b';
    const colGlow = valid ? 'rgba(255, 59, 59, 0.45)' : 'rgba(245, 158, 11, 0.38)';

    ctx.save();
    const steps = 14;
    const pulse = (now * 0.004) % 1;
    for (let i = 1; i <= steps; i++) {
      const t = Math.min(0.96, (i - 0.5 + pulse * 0.5) / steps);
      const u = 1 - t;
      const px = u * u * x1 + 2 * u * t * cx + t * t * x2;
      const py = u * u * y1 + 2 * u * t * cy + t * t * y2;
      const rad = 4.5 + t * 5;
      ctx.beginPath();
      ctx.fillStyle = colGlow;
      ctx.arc(px, py, rad + 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = colMain;
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const ang = Math.atan2(y2 - cy, x2 - cx);
    ctx.translate(x2, y2);
    ctx.rotate(ang);
    ctx.fillStyle = colMain;
    ctx.strokeStyle = '#140c0c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-18, -14);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-18, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function loop(now) {
    rafId = null;
    if (!running || paused) return;

    const hasActive = (strips.length > 0 || stamps.length > 0 || particles.length > 0 || !!arrow);

    // Performance mode sleeps completely at 0% CPU when no VFX or targeting arrow is active!
    if (!hasActive && perfMode) {
      if (!clearedWhileIdle && ctx) {
        ctx.clearRect(0, 0, W, H);
        clearedWhileIdle = true;
      }
      return; // Will auto-wake on next playEffect / setTargetArrow!
    }

    // Idle ambient mode throttles cleanly to 20 FPS (3x less GPU work!)
    if (!hasActive && (now - lastIdleDraw) < 50) {
      scheduleNext();
      return;
    }

    const dt = Math.min(0.06, (now - lastTime) / 1000);
    lastTime = now;
    if (!hasActive) lastIdleDraw = now;

    ctx.clearRect(0, 0, W, H);

    // 1. Ambient atmospheric motes (skipped in perfMode)
    if (!perfMode) {
      for (let i = 0; i < ambient.length; i++) {
        const a = ambient[i];
        a.x += a.vx * dt + Math.sin(now * 0.001 + a.phase) * 7 * dt;
        a.y += a.vy * dt;
        if (a.y < -10) { a.y = H + 10; a.x = Math.random() * W; }
        if (a.x < -10) a.x = W + 10;
        if (a.x > W + 10) a.x = -10;
        ctx.globalAlpha = a.alpha * (0.68 + 0.32 * Math.sin(now * 0.003 + a.phase));
        ctx.fillStyle = theme === 'sanctum'
          ? (i % 2 === 0 ? '#f43f5e' : '#a855f7')
          : (theme === 'title' ? (i % 3 === 0 ? '#c084fc' : '#f97316') : (i % 3 === 0 ? '#4ade80' : '#fb923c'));
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 2. 6-frame animated sprite strips
    for (let i = strips.length - 1; i >= 0; i--) {
      const s = strips[i];
      s.t += dt;
      if (s.t >= s.dur) { strips.splice(i, 1); continue; }
      const img = images[s.img];
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      const fIdx = Math.min(s.frames - 1, Math.floor((s.t / s.dur) * s.frames));
      const fw = img.naturalWidth / s.frames;
      const fh = img.naturalHeight;
      ctx.save();
      if (s.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(img, fIdx * fw, 0, fw, fh, s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
      ctx.restore();
    }

    // 3. Impact / Aura stamps
    for (let i = stamps.length - 1; i >= 0; i--) {
      const s = stamps[i];
      s.t += dt;
      if (s.t >= s.dur) { stamps.splice(i, 1); continue; }
      const img = images[s.img];
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      const p = s.t / s.dur;
      const sc = 0.65 + Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * 0.48;
      const alpha = p < 0.55 ? 1 : (1 - (p - 0.55) / 0.45);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      if (s.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      const sz = s.size * sc;
      ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }

    // 4. Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Targeting Bezier Arrow
    drawTargetArrow(now);

    scheduleNext();
  }

  return {
    init, setTheme, playEffect, spawnParticles, setTargetArrow,
    pause, resume, destroy, setPerfMode, isPerfMode
  };
})();
