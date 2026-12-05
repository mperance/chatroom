/* ============================================================================
   深渊尖塔 — 60fps Canvas VFX, 6-Frame Sprite Strip Player, Particles & Arrow
   ============================================================================ */
window.Spire = window.Spire || {};

window.Spire.VFX = (function () {
  let canvas = null;
  let ctx = null;
  let W = 1280, H = 720;
  let running = false;
  let lastTime = 0;
  let theme = 'dungeon'; // 'dungeon' | 'sanctum' | 'title'

  const images = {};
  const strips = [];
  const stamps = [];
  const particles = [];
  const ambient = [];
  let arrow = null; // { x1, y1, x2, y2, valid }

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
    Object.keys(ASSET_LIST).forEach(k => {
      const img = new Image();
      img.src = ASSET_LIST[k];
      images[k] = img;
    });
  }

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    preload();
    resize();
    window.addEventListener('resize', resize);
    seedAmbient();
    if (!running) {
      running = true;
      lastTime = performance.now();
      requestAnimationFrame(loop);
    }
  }

  function resize() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
  }

  function seedAmbient() {
    ambient.length = 0;
    for (let i = 0; i < 42; i++) {
      ambient.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.2 + Math.random() * 2.6,
        vx: (Math.random() - 0.5) * 14,
        vy: -12 - Math.random() * 26,
        alpha: 0.15 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < (count || 16); i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (speed || 180) * (0.35 + Math.random() * 0.85);
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        r: 2 + Math.random() * 4.2,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color
      });
    }
  }

  // Play an animated 6-frame strip or glowing impact stamp at screen coordinates (x, y)
  function playEffect(kind, x, y, scale) {
    const sc = scale || 1.0;
    if (kind === 'fire_slash') {
      strips.push({ img: 'strip_fire_slash', x, y, frames: 6, dur: 0.38, t: 0, size: 280 * sc, additive: true });
      spawnParticles(x, y, '#ff7b1a', 20, 240);
    } else if (kind === 'poison_splash') {
      strips.push({ img: 'strip_poison_splash', x, y, frames: 6, dur: 0.44, t: 0, size: 260 * sc, additive: false });
      spawnParticles(x, y, '#4cd137', 18, 175);
    } else if (kind === 'shadow_burst') {
      strips.push({ img: 'strip_shadow_burst', x, y, frames: 6, dur: 0.42, t: 0, size: 270 * sc, additive: true });
      spawnParticles(x, y, '#a855f7', 20, 210);
    } else if (kind === 'crimson_slash') {
      strips.push({ img: 'strip_crimson_slash', x, y, frames: 6, dur: 0.36, t: 0, size: 285 * sc, additive: false });
      spawnParticles(x, y, '#ff2e4c', 22, 240);
    } else if (kind === 'slash_red') {
      stamps.push({ img: 'impact_slash_red', x, y, dur: 0.28, t: 0, size: 215 * sc, rot: (Math.random() - 0.5) * 0.5, additive: true });
      spawnParticles(x, y, '#ff4757', 14, 190);
    } else if (kind === 'slash_crit') {
      stamps.push({ img: 'impact_slash_crit', x, y, dur: 0.28, t: 0, size: 220 * sc, rot: (Math.random() - 0.5) * 0.5, additive: true });
      spawnParticles(x, y, '#38bdf8', 16, 210);
    } else if (kind === 'shield') {
      stamps.push({ img: 'impact_shield_blue', x, y, dur: 0.42, t: 0, size: 210 * sc, rot: 0, additive: true });
      spawnParticles(x, y, '#60a5fa', 14, 140);
    } else if (kind === 'aura_gold') {
      stamps.push({ img: 'aura_gold', x, y: y + 25, dur: 0.50, t: 0, size: 230 * sc, rot: 0, additive: true });
      spawnParticles(x, y, '#fbbf24', 18, 165);
    } else if (kind === 'aura_green') {
      stamps.push({ img: 'aura_green', x, y: y + 25, dur: 0.50, t: 0, size: 230 * sc, rot: 0, additive: false });
      spawnParticles(x, y, '#2ecc71', 16, 150);
    } else if (kind === 'aura_blue') {
      stamps.push({ img: 'aura_blue', x, y: y + 25, dur: 0.50, t: 0, size: 230 * sc, rot: 0, additive: true });
      spawnParticles(x, y, '#38bdf8', 16, 155);
    } else {
      stamps.push({ img: 'impact_slash_red', x, y, dur: 0.26, t: 0, size: 195 * sc, rot: 0, additive: true });
    }
  }

  function setTargetArrow(data) {
    arrow = data; // null to hide
  }

  function drawTargetArrow(now) {
    if (!arrow) return;
    const { x1, y1, x2, y2, valid } = arrow;
    const cx = (x1 + x2) * 0.5;
    const cy = Math.min(y1, y2) - Math.max(95, Math.abs(x2 - x1) * 0.24);
    const colMain = valid ? '#ff3b3b' : '#f59e0b';
    const colGlow = valid ? 'rgba(255, 59, 59, 0.55)' : 'rgba(245, 158, 11, 0.45)';

    ctx.save();
    const steps = 16;
    const pulse = (now * 0.004) % 1;
    for (let i = 1; i <= steps; i++) {
      const t = Math.min(0.96, (i - 0.5 + pulse * 0.5) / steps);
      const u = 1 - t;
      const px = u * u * x1 + 2 * u * t * cx + t * t * x2;
      const py = u * u * y1 + 2 * u * t * cy + t * t * y2;
      const rad = 4.5 + t * 5.5;
      ctx.beginPath();
      ctx.fillStyle = colGlow;
      ctx.arc(px, py, rad + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = colMain;
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arrowhead tangent at end
    const dx = x2 - cx;
    const dy = y2 - cy;
    const ang = Math.atan2(dy, dx);
    ctx.translate(x2, y2);
    ctx.rotate(ang);
    ctx.shadowColor = colMain;
    ctx.shadowBlur = 16;
    ctx.fillStyle = colMain;
    ctx.strokeStyle = '#140c0c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-18, -15);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-18, 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    ctx.clearRect(0, 0, W, H);

    // 1. Ambient atmospheric embers/mist motes
    for (let i = 0; i < ambient.length; i++) {
      const a = ambient[i];
      a.x += a.vx * dt + Math.sin(now * 0.001 + a.phase) * 8 * dt;
      a.y += a.vy * dt;
      if (a.y < -10) { a.y = H + 10; a.x = Math.random() * W; }
      if (a.x < -10) a.x = W + 10;
      if (a.x > W + 10) a.x = -10;
      const flicker = 0.65 + 0.35 * Math.sin(now * 0.003 + a.phase);
      ctx.save();
      ctx.globalAlpha = a.alpha * flicker;
      if (theme === 'sanctum') {
        ctx.fillStyle = (i % 2 === 0) ? '#f43f5e' : '#a855f7';
      } else if (theme === 'title') {
        ctx.fillStyle = (i % 3 === 0) ? '#c084fc' : '#f97316';
      } else {
        ctx.fillStyle = (i % 3 === 0) ? '#4ade80' : '#fb923c';
      }
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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
      const sc = 0.65 + Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * 0.5;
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
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Targeting Bezier Arrow
    drawTargetArrow(now);

    requestAnimationFrame(loop);
  }

  return { init, setTheme, playEffect, spawnParticles, setTargetArrow };
})();
