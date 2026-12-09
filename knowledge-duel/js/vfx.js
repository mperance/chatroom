/* 《脑力守护者：知识卡牌对决》按需休眠 Canvas 魔法特效 & 拖拽瞄准箭线系统
 * 性能优化特性：
 * 1. 无动画且无拖拽时自动停止 rAF 循环（空闲 0% CPU）
 * 2. 支持 ⚡流畅 / ✨画质 模式切换（自动限 DPR、粒子数与帧率）
 * 3. 支持 pause()/resume() 联动聊天室舞台开关及页面可见性
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  let canvas = null;
  let ctx = null;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let rafId = 0;
  let paused = false;
  let perfMode = 'quality'; // 'quality' | 'fast'
  let lastFrameTs = 0;

  const particles = [];
  const projectiles = [];
  const rings = [];
  const lightningBolts = [];
  const shatters = [];
  let dragArrow = null; // { sx, sy, ex, ey, color, valid, label }

  function readSavedPerf() {
    try {
      const saved = localStorage.getItem('kd_perf_mode');
      if (saved === 'fast' || saved === 'quality') perfMode = saved;
    } catch (_e) {}
  }

  function resize() {
    if (!canvas) return;
    const maxDpr = perfMode === 'fast' ? 1.0 : 1.5;
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function init() {
    readSavedPerf();
    canvas = document.getElementById('vfx-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause();
      else resume();
    });
  }

  function hasWork() {
    return (
      !!dragArrow ||
      particles.length > 0 ||
      projectiles.length > 0 ||
      rings.length > 0 ||
      lightningBolts.length > 0 ||
      shatters.length > 0
    );
  }

  function ensureRunning() {
    if (paused || rafId || !ctx) return;
    lastFrameTs = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (ctx) ctx.clearRect(0, 0, w, h);
  }

  function scaleCount(n) {
    return perfMode === 'fast' ? Math.max(4, Math.round(n * 0.52)) : n;
  }

  function spawnParticles(x, y, opts) {
    const count = scaleCount(opts.count || 20);
    const colors = opts.colors || ['#38bdf8', '#fde047', '#ffffff'];
    for (let i = 0; i < count; i += 1) {
      const ang = opts.angle != null
        ? opts.angle + (Math.random() - 0.5) * (opts.spread || 1.2)
        : Math.random() * Math.PI * 2;
      const spd = (opts.speedMin || 70) + Math.random() * ((opts.speedMax || 260) - (opts.speedMin || 70));
      particles.push({
        x: x + (Math.random() - 0.5) * (opts.jitter || 16),
        y: y + (Math.random() - 0.5) * (opts.jitter || 16),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + (opts.vyBias || 0),
        gravity: opts.gravity != null ? opts.gravity : 240,
        size: (opts.sizeMin || 3) + Math.random() * ((opts.sizeMax || 7) - (opts.sizeMin || 3)),
        life: 0,
        maxLife: (opts.lifeMin || 0.35) + Math.random() * ((opts.lifeMax || 0.75) - (opts.lifeMin || 0.35)),
        color: colors[i % colors.length],
        shape: opts.shape || 'circle'
      });
    }
    if (particles.length > 260) particles.splice(0, particles.length - 260);
    ensureRunning();
  }

  function spawnRing(x, y, color, maxRadius, duration) {
    rings.push({
      x,
      y,
      color: color || '#38bdf8',
      maxRadius: maxRadius || 95,
      life: 0,
      maxLife: duration || 0.45
    });
    ensureRunning();
  }

  function playSpellProjectile(fromPt, toPt, subject, onImpact) {
    const palette = subject === 'Math'
      ? { main: '#456f9e', glow: '#89accf', burst: ['#456f9e', '#89accf', '#e5b858', '#f6ebd4'], shape: 'diamond' }
      : subject === 'Chinese'
        ? { main: '#c44b35', glow: '#e08943', burst: ['#c44b35', '#e08943', '#2b2118', '#f6ebd4'], shape: 'circle' }
        : { main: '#4f824b', glow: '#8db87e', burst: ['#4f824b', '#d9a441', '#8db87e', '#f6ebd4'], shape: 'diamond' };

    if (subject === 'English') {
      // 语法闪电：瞬发锯齿雷电弧 + 冲击爆裂
      const pts = [];
      const steps = 9;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const bx = fromPt.x + (toPt.x - fromPt.x) * t;
        const by = fromPt.y + (toPt.y - fromPt.y) * t - Math.sin(t * Math.PI) * 35;
        const off = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 44;
        pts.push({ x: bx + off * 0.4, y: by + off });
      }
      lightningBolts.push({ pts, life: 0, maxLife: 0.36, color: palette.main });
      spawnRing(toPt.x, toPt.y, palette.main, 110, 0.44);
      spawnParticles(toPt.x, toPt.y, {
        count: 34, colors: palette.burst, speedMin: 90, speedMax: 340, gravity: 120, shape: 'diamond'
      });
      ensureRunning();
      if (typeof onImpact === 'function') setTimeout(onImpact, 110);
      return;
    }

    const ctrlX = (fromPt.x + toPt.x) * 0.5;
    const ctrlY = Math.min(fromPt.y, toPt.y) - 95;
    projectiles.push({
      sx: fromPt.x,
      sy: fromPt.y,
      cx: ctrlX,
      cy: ctrlY,
      ex: toPt.x,
      ey: toPt.y,
      t: 0,
      duration: 0.36,
      palette,
      onImpact
    });
    ensureRunning();
  }

  function playShieldBurst(pt) {
    spawnRing(pt.x, pt.y, '#456f9e', 105, 0.48);
    spawnParticles(pt.x, pt.y, {
      count: 22,
      colors: ['#456f9e', '#89accf', '#f3e6cc', '#d89d38'],
      speedMin: 55,
      speedMax: 190,
      gravity: -30,
      shape: 'diamond'
    });
  }

  function playHealBurst(pt) {
    spawnRing(pt.x, pt.y, '#4f824b', 98, 0.48);
    spawnParticles(pt.x, pt.y, {
      count: 24,
      colors: ['#4f824b', '#8db87e', '#e5b858', '#faf3e3'],
      speedMin: 35,
      speedMax: 145,
      vyBias: -120,
      gravity: -50,
      sizeMin: 4,
      sizeMax: 8
    });
  }

  function playFizzleAsh(pt) {
    spawnParticles(pt.x, pt.y, {
      count: 22,
      colors: ['#5c4b3b', '#8a7662', '#c8b498', '#c45b39'],
      speedMin: 35,
      speedMax: 130,
      vyBias: -70,
      gravity: 65,
      lifeMin: 0.45,
      lifeMax: 0.9
    });
  }

  function playVictoryConfetti() {
    const cx = w * 0.5;
    const cy = h * 0.28;
    spawnParticles(cx, cy, {
      count: 64,
      colors: ['#c44b35', '#456f9e', '#d99a32', '#4f824b', '#f3e6cc'],
      speedMin: 110,
      speedMax: 390,
      vyBias: -135,
      gravity: 340,
      sizeMin: 5,
      sizeMax: 9,
      lifeMin: 0.9,
      lifeMax: 1.65,
      shape: 'diamond'
    });
  }

  // 实时抢答打断专属：手绘全屏碎屏特效（放射裂纹蛛网 + 飞溅碎片 + 红蓝能量对撞爆裂）
  function playShatterInterrupt(pt) {
    const cx = (pt && pt.x) || w * 0.5;
    const cy = (pt && pt.y) || h * 0.45;
    const rays = [];
    const rayCount = perfMode === 'fast' ? 10 : 16;
    const maxLen = Math.hypot(w, h) * 0.62;
    for (let i = 0; i < rayCount; i += 1) {
      const baseAng = (Math.PI * 2 * i) / rayCount + (Math.random() - 0.5) * 0.25;
      const pts = [{ x: cx, y: cy }];
      const segs = 5;
      let curX = cx;
      let curY = cy;
      for (let s = 1; s <= segs; s += 1) {
        const step = (maxLen / segs) * (0.65 + Math.random() * 0.55);
        const a = baseAng + (Math.random() - 0.5) * 0.22;
        curX += Math.cos(a) * step;
        curY += Math.sin(a) * step;
        pts.push({ x: curX, y: curY });
      }
      rays.push(pts);
    }

    const shards = [];
    const shardCount = perfMode === 'fast' ? 18 : 34;
    const shardColors = ['#f6ebd2', '#d7e5f2', '#f1cbc0', '#f4ca64', '#ffffff'];
    for (let i = 0; i < shardCount; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 140 + Math.random() * 380;
      const sz = 10 + Math.random() * 20;
      shards.push({
        x: cx + (Math.random() - 0.5) * 160,
        y: cy + (Math.random() - 0.5) * 120,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 12,
        sz,
        skew: 0.45 + Math.random() * 0.55,
        color: shardColors[i % shardColors.length]
      });
    }

    shatters.push({ cx, cy, rays, shards, life: 0, maxLife: 1.25 });
    spawnRing(cx, cy, '#c44b35', 220, 0.52);
    spawnRing(cx, cy, '#456f9e', 170, 0.42);
    spawnParticles(cx, cy, {
      count: 42,
      colors: ['#c44b35', '#456f9e', '#f5cb62', '#fff9eb', '#2b2118'],
      speedMin: 120,
      speedMax: 420,
      vyBias: -40,
      gravity: 220,
      sizeMin: 4,
      sizeMax: 9,
      lifeMin: 0.55,
      lifeMax: 1.15,
      shape: 'diamond'
    });
    ensureRunning();
  }

  function setDragArrow(arrow) {
    dragArrow = arrow;
    if (dragArrow) ensureRunning();
    else if (!hasWork()) stopLoop();
  }

  function drawDragArrow(a, now) {
    const dx = a.ex - a.sx;
    const dy = a.ey - a.sy;
    const dist = Math.hypot(dx, dy);
    if (dist < 16) return;

    const cx = (a.sx + a.ex) * 0.5;
    const cy = Math.min(a.sy, a.ey) - Math.min(130, dist * 0.34);
    const col = a.valid ? (a.color || '#c44b35') : '#6f5a46';

    ctx.save();
    ctx.lineCap = 'round';

    // 外层手绘深棕墨线描边
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.quadraticCurveTo(cx, cy, a.ex, a.ey);
    ctx.strokeStyle = '#2b2118';
    ctx.lineWidth = a.valid ? 10 : 7;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -(now * 0.07);
    ctx.stroke();

    // 内层水彩主色虚线
    ctx.strokeStyle = col;
    ctx.lineWidth = a.valid ? 5.5 : 3.5;
    ctx.stroke();
    ctx.setLineDash([]);

    const ang = Math.atan2(a.ey - cy, a.ex - cx);
    const headLen = a.valid ? 20 : 15;
    ctx.fillStyle = col;
    ctx.strokeStyle = '#2b2118';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(a.ex, a.ey);
    ctx.lineTo(a.ex - headLen * Math.cos(ang - 0.45), a.ey - headLen * Math.sin(ang - 0.45));
    ctx.lineTo(a.ex - headLen * Math.cos(ang + 0.45), a.ey - headLen * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (a.valid) {
      const pulse = 24 + Math.sin(now * 0.012) * 4;
      ctx.beginPath();
      ctx.arc(a.ex, a.ey, pulse, 0, Math.PI * 2);
      ctx.strokeStyle = '#2b2118';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = '#f3c86b';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  function loop(now) {
    if (paused) {
      rafId = 0;
      return;
    }
    const minInterval = perfMode === 'fast' ? 32 : 14;
    if (now - lastFrameTs < minInterval) {
      rafId = requestAnimationFrame(loop);
      return;
    }
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTs) / 1000));
    lastFrameTs = now;

    ctx.clearRect(0, 0, w, h);

    // 1. 抛射法术弹道
    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const p = projectiles[i];
      p.t += dt / p.duration;
      const t = Math.min(1, p.t);
      const inv = 1 - t;
      const x = inv * inv * p.sx + 2 * inv * t * p.cx + t * t * p.ex;
      const y = inv * inv * p.sy + 2 * inv * t * p.cy + t * t * p.ey;

      // 拖尾粒子
      particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 40,
        vy: (Math.random() - 0.5) * 40,
        gravity: 20,
        size: 5 + Math.random() * 4,
        life: 0,
        maxLife: 0.22,
        color: p.palette.glow,
        shape: p.palette.shape
      });

      ctx.save();
      ctx.shadowColor = p.palette.main;
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.palette.main;
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.globalAlpha = 0.45;
      ctx.fill();
      ctx.restore();

      if (p.t >= 1) {
        spawnRing(p.ex, p.ey, p.palette.main, 118, 0.45);
        spawnParticles(p.ex, p.ey, {
          count: 34,
          colors: p.palette.burst,
          speedMin: 90,
          speedMax: 340,
          gravity: 160,
          shape: p.palette.shape
        });
        const cb = p.onImpact;
        projectiles.splice(i, 1);
        if (typeof cb === 'function') cb();
      }
    }

    // 2. 闪电弧
    for (let i = lightningBolts.length - 1; i >= 0; i -= 1) {
      const b = lightningBolts[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        lightningBolts.splice(i, 1);
        continue;
      }
      const alpha = 1 - b.life / b.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 18;
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      b.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    // 3. 扩散冲击环
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const r = rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        rings.splice(i, 1);
        continue;
      }
      const p = r.life / r.maxLife;
      const rad = 16 + r.maxRadius * (1 - Math.pow(1 - p, 2));
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 5 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. 粒子更新与绘制
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const pt = particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const a = 1 - pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      if (pt.shape === 'diamond') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(Math.PI / 4 + pt.life * 4);
        const s = pt.size * (0.5 + a * 0.6);
        ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.4 + a * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. 碎屏裂纹与飞溅碎片（实时打断高潮特效）
    for (let i = shatters.length - 1; i >= 0; i -= 1) {
      const sh = shatters[i];
      sh.life += dt;
      const t = sh.life / sh.maxLife;
      if (t >= 1) { shatters.splice(i, 1); continue; }

      const crackAlpha = t < 0.15 ? (t / 0.15) : Math.max(0, 1 - (t - 0.15) / 0.85);
      ctx.save();
      // 瞬时冲击闪白
      if (t < 0.14) {
        ctx.fillStyle = `rgba(255, 248, 232, ${(0.42 * (1 - t / 0.14)).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }

      // 手绘放射状碎屏墨线 + 亮白裂纹高光
      ctx.globalAlpha = crackAlpha;
      sh.rays.forEach((pts) => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = 4.2;
        ctx.lineJoin = 'miter';
        ctx.stroke();
        ctx.strokeStyle = '#fff9eb';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      });

      // 飞散多边形碎屏玻璃/纸片
      sh.shards.forEach((sd) => {
        sd.vy += 420 * dt;
        sd.x += sd.vx * dt;
        sd.y += sd.vy * dt;
        sd.rot += sd.vrot * dt;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t * 0.95);
        ctx.translate(sd.x, sd.y);
        ctx.rotate(sd.rot);
        ctx.beginPath();
        ctx.moveTo(0, -sd.sz * 0.7);
        ctx.lineTo(sd.sz * 0.65, sd.sz * 0.1);
        ctx.lineTo(-sd.sz * sd.skew * 0.4, sd.sz * 0.7);
        ctx.lineTo(-sd.sz * 0.55, -sd.sz * 0.1);
        ctx.closePath();
        ctx.fillStyle = sd.color;
        ctx.fill();
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      });
      ctx.restore();
    }

    // 6. 拖拽瞄准箭线
    if (dragArrow) drawDragArrow(dragArrow, now);

    if (hasWork()) {
      rafId = requestAnimationFrame(loop);
    } else {
      rafId = 0;
    }
  }

  function pause() {
    paused = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function resume() {
    paused = false;
    resize();
    if (hasWork()) ensureRunning();
  }

  function togglePerfMode() {
    perfMode = perfMode === 'quality' ? 'fast' : 'quality';
    try {
      localStorage.setItem('kd_perf_mode', perfMode);
    } catch (_e) {}
    resize();
    return perfMode;
  }

  KD.VFX = {
    init,
    pause,
    resume,
    setDragArrow,
    playSpellProjectile,
    playShieldBurst,
    playHealBurst,
    playFizzleAsh,
    playVictoryConfetti,
    playShatterInterrupt,
    getPerfMode: () => perfMode,
    togglePerfMode
  };
})();
