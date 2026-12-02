/* ===== 混乱大枪战 · 客户端（Canvas 平台枪战 + 快照插值） ===== */
/* 原创 Q 版小人 / 枪械 / 平台绘制；玩法：把对手击退出平台得分，光剑可砍碎子弹 */
const GunGame = (() => {
  'use strict';

  let open = false;
  let selfId = null;
  let arena = { w: 1920, h: 900 };
  let platforms = [];
  let snap = null, prevSnap = null;
  let snapT = 0, prevT = 0;
  let inputTimer = null;
  let msgTimer = null;
  let lastFrame = 0;
  let lastInputAt = 0, lastInputSig = '';
  let lastHudAt = 0;
  let skyGradient = null;

  const keys = { l: false, r: false, fire: false, down: false };
  let mouseX = 0, mouseY = 0, mouseActive = false; // 鼠标瞄准（屏幕坐标）
  let view = { scale: 1, ox: 0, oy: 0 };           // 世界→屏幕变换（渲染时更新）
  const WEAPON_NAMES = { pistol: '手枪', rifle: '步枪', gatling: '加特林', shotgun: '霰弹枪', saber: '光剑', grenade: '手榴弹' };
  const SABER_COLOR = '#7df3ff';
  const GUN_BOOM_R = 140; // 与服务端爆炸半径一致
  const MAX_PARTICLES = 180;
  const particles = [];
  const knownBullets = new Set();
  const saberAnim = new Map();

  let mask, canvas, ctx, boardEl, msgEl, killsEl, livesEl, hpEl, weaponNameEl, weaponAmmoEl;

  function chat() { return window.__chat; }

  function init() {
    mask = document.getElementById('gunMask');
    canvas = document.getElementById('gunCanvas');
    ctx = canvas.getContext('2d');
    boardEl = document.getElementById('gunBoard');
    msgEl = document.getElementById('gunMsg');
    killsEl = document.getElementById('gunKills');
    livesEl = document.getElementById('gunLives');
    hpEl = document.getElementById('gunHp');
    weaponNameEl = document.getElementById('gunWeaponName');
    weaponAmmoEl = document.getElementById('gunAmmo');

    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', (e) => {
      mouseX = e.clientX; mouseY = e.clientY; mouseActive = true;
      if (open) sendInput(); // 瞄准最多等待约 30ms，不再固定等 60ms
    });
    canvas.addEventListener('mousedown', (e) => { if (open && e.button === 0) setKey('fire', true); });
    window.addEventListener('mouseup', () => { if (keys.fire) setKey('fire', false); });
    document.getElementById('gunExit').onclick = () => exit(true);

    // 触屏按钮
    mask.querySelectorAll('[data-tk]').forEach(btn => {
      const k = btn.dataset.tk;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (k === 'jump') jump();
        else setKey(k, true);
      });
      btn.addEventListener('pointerup', () => { if (k !== 'jump') setKey(k, false); });
      btn.addEventListener('pointerleave', () => { if (k !== 'jump') setKey(k, false); });
    });

    requestAnimationFrame(render);
  }

  function resize() {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    skyGradient = null;
  }

  /* ---------- 进出游戏 ---------- */
  function enter() {
    if (window.BallGame && BallGame.isOpen()) BallGame.exit(true);
    if (!open) {
      open = true;
      mask.classList.add('open');
      particles.length = 0;
      knownBullets.clear();
      saberAnim.clear();
      resize();
    }
    chat().send({ type: 'gun-join' });
  }

  function exit(notify) {
    if (!open) return;
    open = false;
    selfId = null;
    snap = prevSnap = null;
    particles.length = 0;
    knownBullets.clear();
    saberAnim.clear();
    mask.classList.remove('open');
    stopInput();
    Object.keys(keys).forEach(k => { keys[k] = false; });
    if (notify) chat().send({ type: 'gun-leave' });
  }

  function toggle() { open ? exit(true) : enter(); }
  function isOpen() { return open; }
  function rejoin() { if (open) chat().send({ type: 'gun-join' }); }

  /* ---------- 输入 ---------- */
  function setKey(k, v) {
    if (keys[k] === v) return;
    keys[k] = v;
    sendInput(true); // 移动、开火变化立即发送
  }
  // 鼠标屏幕坐标 → 世界坐标 → 瞄准弧度
  function currentAim() {
    if (!mouseActive || !snap) return null;
    const meP = snap.players.find(p => p.id === selfId);
    if (!meP) return null;
    const wx = (mouseX - view.ox) / view.scale;
    const wy = (mouseY - view.oy) / view.scale;
    return Math.atan2(wy - (meP.y - 4), wx - meP.x);
  }
  function sendInput(force = false) {
    if (!open || !selfId) return;
    const now = performance.now();
    if (!force && now - lastInputAt < 30) return;
    const aim = currentAim();
    const sig = `${keys.l}${keys.r}${keys.fire}${keys.down}|${aim === null ? '' : aim.toFixed(3)}`;
    // 静止时仅每 120ms 保活一次，减少无变化输入流量
    if (!force && sig === lastInputSig && now - lastInputAt < 120) return;
    chat().send({ type: 'gun-input', l: keys.l, r: keys.r, fire: keys.fire, down: keys.down, aim });
    lastInputAt = now;
    lastInputSig = sig;
  }
  function jump() {
    if (!open || !selfId) return;
    chat().send({ type: 'gun-jump' });
    const meP = snap && snap.players.find(p => p.id === selfId);
    if (meP) spawnDust(meP.x, meP.y + 20);
  }

  function onKeyDown(e) {
    if (!open) return;
    const c = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(c)) e.preventDefault();
    if (c === 'Escape') { exit(true); return; }
    if (c === 'KeyA' || c === 'ArrowLeft') setKey('l', true);
    else if (c === 'KeyD' || c === 'ArrowRight') setKey('r', true);
    else if (c === 'KeyS' || c === 'ArrowDown') setKey('down', true);
    else if (c === 'KeyJ' || c === 'KeyZ') setKey('fire', true);
    else if (!e.repeat && (c === 'KeyW' || c === 'ArrowUp' || c === 'Space' || c === 'KeyK')) jump();
  }
  function onKeyUp(e) {
    if (!open) return;
    const c = e.code;
    if (c === 'KeyA' || c === 'ArrowLeft') setKey('l', false);
    else if (c === 'KeyD' || c === 'ArrowRight') setKey('r', false);
    else if (c === 'KeyS' || c === 'ArrowDown') setKey('down', false);
    else if (c === 'KeyJ' || c === 'KeyZ') setKey('fire', false);
  }

  function startInput() {
    stopInput();
    lastInputAt = 0;
    lastInputSig = '';
    inputTimer = setInterval(sendInput, 50);
  }
  function stopInput() { if (inputTimer) { clearInterval(inputTimer); inputTimer = null; } }

  /* ---------- 服务器消息 ---------- */
  function onMessage(d) {
    switch (d.type) {
      case 'gun-joined':
        selfId = d.selfId;
        arena = d.arena;
        platforms = d.platforms || [];
        startInput();
        break;
      case 'gun-state': {
        const hadSnap = !!snap;
        prevSnap = snap; prevT = snapT;
        snap = d; snapT = performance.now();
        trackEffects(d, hadSnap);
        break;
      }
      case 'gun-event':
        showMsg(d.text);
        break;
      case 'gun-end':
        if (open) { exit(false); chat().toast('🚫 老师已关闭游戏功能'); }
        break;
      case 'games-state':
        if (!d.enabled && open && !chat().isTeacher()) {
          exit(false);
          chat().toast('🚫 老师已关闭游戏功能');
        }
        break;
    }
  }

  function trackEffects(state, hadSnap) {
    const nextBullets = new Set();
    for (const b of state.bullets || []) {
      nextBullets.add(b[0]);
      if (hadSnap && !knownBullets.has(b[0])) spawnMuzzle(b[1], b[2], b[3], b[4]);
    }
    knownBullets.clear();
    for (const id of nextBullets) knownBullets.add(id);

    const present = new Set();
    for (const p of state.players || []) {
      present.add(p.id);
      let anim = saberAnim.get(p.id);
      if (p.sab && (!anim || !anim.active)) {
        anim = { active: true, start: performance.now() };
        saberAnim.set(p.id, anim);
      } else if (anim) anim.active = !!p.sab;
    }
    for (const id of saberAnim.keys()) if (!present.has(id)) saberAnim.delete(id);
  }

  function showMsg(text) {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.classList.add('show');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => msgEl.classList.remove('show'), 2600);
  }

  /* ---------- 轻量粒子（有数量上限，不使用阴影模糊） ---------- */
  function addParticle(p) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
  }
  function spawnMuzzle(x, y, vx, vy) {
    const a = Math.atan2(vy, vx);
    addParticle({ x, y, vx: 0, vy: 0, life: 0.09, max: 0.09, size: 16, color: '#fff1a8', gravity: 0, flash: true });
    for (let i = 0; i < 4; i++) {
      const ang = a + (Math.random() - 0.5) * 0.8;
      const speed = 90 + Math.random() * 160;
      addParticle({ x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life: 0.12, max: 0.12, size: 3, color: '#ffc857', gravity: 0 });
    }
  }
  function spawnDust(x, y) {
    for (let i = 0; i < 6; i++) {
      addParticle({
        x: x + (Math.random() - 0.5) * 22, y,
        vx: (Math.random() - 0.5) * 130, vy: -30 - Math.random() * 70,
        life: 0.38 + Math.random() * 0.12, max: 0.5,
        size: 5 + Math.random() * 5, color: '#aab5cc', gravity: 170
      });
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  function drawParticles() {
    ctx.save();
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.max);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.flash ? 0.7 + alpha * 0.5 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- 低延迟插值 + 短时速度外推 ---------- */
  function lerpPlayers() {
    if (!snap) return [];
    const now = performance.now();
    const renderAt = now - 12; // 只保留 12ms 平滑缓冲，原先会额外落后约 33ms
    const span = Math.max(1, snapT - prevT);
    const alpha = prevSnap ? Math.min(1, Math.max(0, (renderAt - prevT) / span)) : 1;
    const extra = Math.max(0, Math.min(0.04, (renderAt - snapT) / 1000));
    return snap.players.map(p => {
      let x = p.x, y = p.y;
      if (prevSnap && prevSnap.players) {
        const q = prevSnap.players.find(o => o.id === p.id);
        if (q) {
          x = q.x + (p.x - q.x) * alpha;
          y = q.y + (p.y - q.y) * alpha;
        }
      }
      // 最新快照之后的最多 40ms 用速度补齐，不等下一包才动
      if (extra > 0 && Number.isFinite(p.vx) && Number.isFinite(p.vy)) {
        x += p.vx * extra;
        y += p.vy * extra + 1050 * extra * extra; // 与服务端重力 2100 对齐
      }
      return { ...p, x, y };
    });
  }

  /* ---------- 渲染 ---------- */
  function render(now) {
    requestAnimationFrame(render);
    const dt = Math.min(0.05, Math.max(0, ((now || performance.now()) - lastFrame) / 1000));
    lastFrame = now || performance.now();
    if (!open || !ctx) return;
    updateParticles(dt);
    const W = canvas.width, H = canvas.height;

    // 天空渐变只在尺寸变化时重建
    if (!skyGradient) {
      skyGradient = ctx.createLinearGradient(0, 0, 0, H);
      skyGradient.addColorStop(0, '#141a33');
      skyGradient.addColorStop(0.65, '#1b2340');
      skyGradient.addColorStop(1, '#0d1120');
    }
    ctx.fillStyle = skyGradient;
    ctx.fillRect(0, 0, W, H);

    // 整个世界缩放居中（所有人看到同一战场）
    const scale = Math.min(W / arena.w, H / arena.h) * 0.98;
    const ox = (W - arena.w * scale) / 2;
    const oy = (H - arena.h * scale) / 2;
    view = { scale, ox, oy };
    ctx.setTransform(scale, 0, 0, scale, ox, oy);

    // 远景星星（按固定坐标生成，不闪烁）
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let i = 0; i < 40; i++) {
      const sx = (i * 467) % arena.w;
      const sy = (i * 211) % 420;
      ctx.fillRect(sx, sy, 3, 3);
    }

    // 底部危险区提示
    ctx.fillStyle = 'rgba(255,79,110,0.08)';
    ctx.fillRect(0, arena.h - 40, arena.w, 40);
    ctx.strokeStyle = 'rgba(255,79,110,0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([16, 12]);
    ctx.beginPath(); ctx.moveTo(0, arena.h - 40); ctx.lineTo(arena.w, arena.h - 40); ctx.stroke();
    ctx.setLineDash([]);

    // 平台
    for (const pl of platforms) drawPlatform(pl);

    const players = lerpPlayers();
    const elapsed = snap ? Math.min(0.08, (performance.now() - snapT) / 1000) : 0;

    // 子弹：按速度外推，并用双层描边绘制低成本曳光
    if (snap) {
      ctx.lineCap = 'round';
      for (const b of snap.bullets || []) {
        const x = b[1] + b[3] * elapsed;
        const y = b[2] + b[4] * elapsed;
        const speed = Math.max(1, Math.hypot(b[3], b[4]));
        const tail = Math.min(30, speed * 0.026);
        const tx = x - b[3] / speed * tail;
        const ty = y - b[4] / speed * tail;
        ctx.strokeStyle = 'rgba(255,196,61,0.24)';
        ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
        ctx.strokeStyle = '#fff1a8';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
      }

      // 武器箱
      for (const c of snap.crates || []) drawCrate(c[0], c[1]);

      // 手榴弹（按速度外推，黑色弹体 + 引线火花）
      for (const n of snap.nades || []) {
        const x = n[0] + n[2] * elapsed;
        const y = n[1] + n[3] * elapsed;
        ctx.fillStyle = '#20263a';
        ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#8a97b8'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#ffb300';
        ctx.beginPath(); ctx.arc(x + 4, y - 10, 3, 0, Math.PI * 2); ctx.fill();
      }

      // 命中火花：扩散十字 + 中心亮点
      for (const h of snap.hits || []) {
        const t = 1 - h[2] / 220;
        const inner = 4 + t * 9, outer = 12 + t * 18;
        ctx.save();
        ctx.translate(h[0], h[1]);
        ctx.rotate(Math.PI / 4);
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.strokeStyle = '#fff2a8';
        ctx.lineWidth = 4 * (1 - t) + 1;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2;
          ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
          ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        }
        ctx.stroke();
        ctx.fillStyle = '#ff9f43';
        ctx.beginPath(); ctx.arc(0, 0, 6 * (1 - t) + 1, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // 爆炸 / 阵亡：扩散火环
      for (const b of snap.booms || []) {
        const t = 1 - b[2] / 450;
        const r = 24 + t * GUN_BOOM_R;
        ctx.fillStyle = `rgba(255,120,40,${0.4 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(b[0], b[1], r * 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(255,190,80,${1 - t})`;
        ctx.lineWidth = 12 * (1 - t) + 2;
        ctx.beginPath(); ctx.arc(b[0], b[1], r, 0, Math.PI * 2); ctx.stroke();
      }
    }

    drawParticles();

    // 玩家（淘汰的不画）
    for (const p of players) { if (!p.elim) drawPlayer(p); }

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 鼠标准星
    if (mouseActive) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(mouseX, mouseY, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mouseX - 14, mouseY); ctx.lineTo(mouseX - 5, mouseY);
      ctx.moveTo(mouseX + 5, mouseY); ctx.lineTo(mouseX + 14, mouseY);
      ctx.moveTo(mouseX, mouseY - 14); ctx.lineTo(mouseX, mouseY - 5);
      ctx.moveTo(mouseX, mouseY + 5); ctx.lineTo(mouseX, mouseY + 14);
      ctx.stroke();
    }

    // 自己被三条命用完淘汰：观战提示
    const meState = players.find(p => p.id === selfId);
    if (meState && meState.elim) {
      ctx.fillStyle = 'rgba(10,14,26,0.55)';
      ctx.fillRect(0, H / 2 - 60, W, 120);
      ctx.fillStyle = '#ffd66b';
      ctx.font = '800 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('三条命已用完，观战中……新一轮即将开始', W / 2, H / 2);
    }

    // 排行榜与 HUD 10Hz 更新即可，避免每帧排序和重写 DOM
    if (snap && now - lastHudAt >= 100) {
      updateHud(players);
      lastHudAt = now;
    }
  }

  /* ---------- 武器箱（木箱 + 金色问号） ---------- */
  function drawCrate(cx, cy) {
    ctx.fillStyle = 'rgba(255,214,107,0.16)';
    ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createLinearGradient(0, cy - 14, 0, cy + 14);
    g.addColorStop(0, '#a8763e');
    g.addColorStop(1, '#6e4a24');
    ctx.fillStyle = g;
    roundRect(cx - 15, cy - 13, 30, 26, 4);
    ctx.fill();
    ctx.strokeStyle = '#ffd66b';
    ctx.lineWidth = 2;
    roundRect(cx - 15, cy - 13, 30, 26, 4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(60,36,14,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy - 13); ctx.lineTo(cx, cy + 13); ctx.stroke();
    ctx.fillStyle = '#ffe9ad';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx + 7, cy + 1);
  }

  function drawPlatform(pl) {
    const g = ctx.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
    g.addColorStop(0, '#3a4a6b');
    g.addColorStop(1, '#232e49');
    ctx.fillStyle = g;
    roundRect(pl.x, pl.y, pl.w, pl.h, 9);
    ctx.fill();
    ctx.fillStyle = '#6ee7b7';
    roundRect(pl.x, pl.y, pl.w, 6, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let x = pl.x + 18; x < pl.x + pl.w - 10; x += 46) {
      ctx.fillRect(x, pl.y + 12, 4, Math.max(4, pl.h - 20));
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- Q 版小人 + 武器（原创矢量绘制） ---------- */
  function drawPlayer(p) {
    const x = p.x, y = p.y;
    const dir = p.dir || 1;

    if (p.prot) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.arc(x, y - 2, 36, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = '#222a3d';
    ctx.fillRect(x - 10, y + 12, 8, 10);
    ctx.fillRect(x + 2, y + 12, 8, 10);

    ctx.fillStyle = p.color;
    roundRect(x - 13, y - 4, 26, 20, 8);
    ctx.fill();

    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath(); ctx.arc(x, y - 15, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y - 17, 13, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 13, y - 19, 26, 5);

    // 眼睛（瞳孔跟随鼠标瞄准方向）
    const eyeAim = (typeof p.aim === 'number') ? p.aim : (dir > 0 ? 0 : Math.PI);
    const ex = Math.cos(eyeAim) * 1.8, ey = Math.sin(eyeAim) * 1.8;
    for (const off of [-4.5, 4.5]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x + off + dir * 2, y - 14, 3.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c2333';
      ctx.beginPath(); ctx.arc(x + off + dir * 2 + ex, y - 14 + ey, 1.6, 0, Math.PI * 2); ctx.fill();
    }

    const anim = saberAnim.get(p.id);
    const swing = p.sab && anim ? Math.min(1, (performance.now() - anim.start) / 240) : 0;
    drawWeapon(p, x, y, dir, swing);

    ctx.fillStyle = p.id === selfId ? '#8df3c0' : 'rgba(255,255,255,0.88)';
    ctx.font = '600 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(p.name + (p.id === selfId ? '（我）' : ''), x, y - 44);

    // 血条（头顶）
    const bw = 48, bh = 6, bx = x - bw / 2, by = y - 40;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(bx - 1.5, by - 1.5, bw + 3, bh + 3, 4);
    ctx.fill();
    const ratio = Math.max(0, Math.min(1, (p.hp == null ? 100 : p.hp) / 100));
    if (ratio > 0) {
      ctx.fillStyle = ratio > 0.5 ? '#6ee7b7' : ratio > 0.25 ? '#ffd66b' : '#ff6b81';
      roundRect(bx, by, bw * ratio, bh, 3);
      ctx.fill();
    }
  }

  function drawWeapon(p, x, y, dir, swing) {
    const aim = (typeof p.aim === 'number') ? p.aim : (dir > 0 ? 0 : Math.PI);
    const eased = 1 - Math.pow(1 - swing, 3);
    const swingAngle = swing > 0 ? -1.25 + eased * 2.5 : 0;
    const facing = Math.cos(aim) < 0 ? -1 : 1;
    const renderAim = aim + swingAngle * facing;
    const gx = x + Math.cos(aim) * 12, gy = y + 2 + Math.sin(aim) * 8;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(renderAim);
    if (facing < 0) ctx.scale(1, -1); // 朝左时枪身保持正立
    const w = p.w;
    if (w === 'saber') {
      ctx.fillStyle = '#39415a';
      ctx.fillRect(-3, -3, 12, 6);
      if (p.sab) {
        // 宽淡光 + 青色刃 + 白色芯，不用 shadowBlur
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(125,243,255,0.2)';
        ctx.lineWidth = 16;
        ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(62, 0); ctx.stroke();
        ctx.strokeStyle = SABER_COLOR;
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(62, 0); ctx.stroke();
        ctx.strokeStyle = '#f2feff';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(62, 0); ctx.stroke();

        // 弧光跟随剑刃从起点扫到当前角度
        ctx.globalAlpha = 0.58 * (1 - swing * 0.45);
        ctx.strokeStyle = SABER_COLOR;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(0, 0, 62, -1.25 * facing, swingAngle * facing, facing < 0);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = '#5b6685';
        ctx.fillRect(8, -2, 8, 4);
      }
    } else if (w === 'pistol') {
      ctx.fillStyle = '#2b3247';
      ctx.fillRect(0, -5, 20, 9);
      ctx.fillRect(2, 2, 6, 9);
      ctx.fillStyle = '#5b6685';
      ctx.fillRect(14, -4, 8, 5);
    } else if (w === 'rifle') {
      ctx.fillStyle = '#2b3247';
      ctx.fillRect(-6, -4, 38, 8);
      ctx.fillRect(2, 3, 6, 9);
      ctx.fillStyle = '#5b6685';
      ctx.fillRect(28, -3, 14, 5);
      ctx.fillRect(6, -8, 12, 4);
    } else if (w === 'gatling') {
      ctx.fillStyle = '#2b3247';
      ctx.fillRect(-6, -7, 26, 14);
      ctx.fillStyle = '#5b6685';
      for (let i = -1; i <= 1; i++) ctx.fillRect(18, i * 5 - 1.5, 22, 3);
      ctx.fillStyle = '#8a97b8';
      ctx.fillRect(16, -8, 5, 16);
    } else if (w === 'shotgun') {
      ctx.fillStyle = '#4a3a2c';
      ctx.fillRect(-8, -4, 16, 9);
      ctx.fillStyle = '#2b3247';
      ctx.fillRect(6, -5, 32, 10);
      ctx.fillStyle = '#5b6685';
      ctx.fillRect(30, -4, 10, 8);
    } else if (w === 'grenade') {
      ctx.fillStyle = '#20263a';
      ctx.beginPath(); ctx.arc(8, 0, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a97b8'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#5b6685';
      ctx.fillRect(5, -11, 6, 4);
      ctx.fillStyle = '#ffb300';
      ctx.beginPath(); ctx.arc(12, -12, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- HUD ---------- */
  function updateHud(players) {
    const meP = players.find(p => p.id === selfId);
    killsEl.textContent = meP ? meP.kills : 0;
    livesEl.textContent = meP ? `❤×${Math.max(0, meP.lives)}` : '❤×3';
    hpEl.textContent = meP ? meP.hp : 100;
    weaponNameEl.textContent = meP ? (WEAPON_NAMES[meP.w] || meP.w) : '手枪';
    weaponAmmoEl.textContent = meP && meP.ammo !== null && meP.ammo !== undefined ? `× ${meP.ammo}` : '∞';

    const top = [...players].sort((a, b) => (a.elim - b.elim) || b.lives - a.lives || b.kills - a.kills).slice(0, 5);
    boardEl.innerHTML = '<div class="board-title">🏆 击落排行榜（剩余命数）</div>' + top.map((p, i) =>
      `<div class="board-row${p.id === selfId ? ' me' : ''}${p.elim ? ' out' : ''}"><span>${i + 1}. ${escapeHtml(p.name)}${p.elim ? '（观战）' : ''}</span><b>❤×${Math.max(0, p.lives)} · ${p.kills} 杀</b></div>`
    ).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  document.addEventListener('DOMContentLoaded', init);
  return { enter, exit, toggle, isOpen, rejoin, onMessage };
})();
// const 声明不会挂到 window 上，显式暴露给 app.js 使用
window.GunGame = GunGame;
