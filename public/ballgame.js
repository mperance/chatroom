/* ===== 球球大作战 · 客户端（Canvas 渲染 + 快照插值） ===== */
const BallGame = (() => {
  'use strict';

  let open = false;
  let selfId = null;
  let arena = { w: 2400, h: 1600 };
  let snap = null, prevSnap = null;   // 最近两份快照（用于插值）
  let snapT = 0, prevT = 0;
  let mouseX = window.innerWidth / 2, mouseY = window.innerHeight / 2;
  let inputTimer = null;
  let msgTimer = null;

  const KIND_ICON = { grow: '⭐', boost: '⚡', ammo: '💣' };
  const FOOD_COLORS = ['#ff6b6b', '#f7b731', '#20bf6b', '#45aaf2', '#8854d0', '#0fb9b1', '#fd9644'];

  let mask, canvas, ctx, hudMass, hudScore, invGrow, invBoost, invAmmo, hudBoost, boardEl, msgEl;

  function chat() { return window.__chat; }

  function init() {
    mask = document.getElementById('gameMask');
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    hudMass = document.getElementById('gameMass');
    hudScore = document.getElementById('gameScore');
    invGrow = document.getElementById('invGrow');
    invBoost = document.getElementById('invBoost');
    invAmmo = document.getElementById('invAmmo');
    hudBoost = document.getElementById('gameBoost');
    boardEl = document.getElementById('gameBoard');
    msgEl = document.getElementById('gameMsg');

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', (e) => { mouseX = e.clientX; mouseY = e.clientY; });
    canvas.addEventListener('click', fire);
    window.addEventListener('keydown', (e) => {
      if (!open) return;
      if (e.code === 'Space') { e.preventDefault(); fire(); }
      else if (e.key === 'q' || e.key === 'Q') useItem('grow');
      else if (e.key === 'e' || e.key === 'E') useItem('boost');
      else if (e.key === 'Escape') exit(true);
    });
    document.getElementById('gameExit').onclick = () => exit(true);

    requestAnimationFrame(render);
  }

  function resize() {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  /* ---------- 进出游戏 ---------- */
  function enter() {
    if (!open) {
      open = true;
      mask.classList.add('open');
      resize();
    }
    chat().send({ type: 'game-join' });
  }

  function exit(notify) {
    if (!open) return;
    open = false;
    selfId = null;
    snap = prevSnap = null;
    mask.classList.remove('open');
    stopInput();
    if (notify) chat().send({ type: 'game-leave' });
  }

  function toggle() { open ? exit(true) : enter(); }
  function isOpen() { return open; }
  function rejoin() { if (open) chat().send({ type: 'game-join' }); }

  /* ---------- 输入 ---------- */
  function startInput() {
    stopInput();
    inputTimer = setInterval(() => {
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      const dx = mouseX - cx, dy = mouseY - cy;
      if (Math.hypot(dx, dy) < 8) {
        chat().send({ type: 'game-input', dx: 0, dy: 0 });
      } else {
        chat().send({ type: 'game-input', dx, dy });
      }
    }, 60);
  }
  function stopInput() { if (inputTimer) { clearInterval(inputTimer); inputTimer = null; } }
  function fire() { if (open && selfId) chat().send({ type: 'game-fire' }); }
  function useItem(item) { if (open && selfId) chat().send({ type: 'game-use', item }); }

  /* ---------- 服务器消息 ---------- */
  function onMessage(d) {
    switch (d.type) {
      case 'game-joined':
        selfId = d.selfId;
        arena = d.arena;
        startInput();
        break;
      case 'game-state':
        prevSnap = snap; prevT = snapT;
        snap = d; snapT = performance.now();
        break;
      case 'game-event':
        showMsg(d.text);
        break;
      case 'game-end':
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

  function showMsg(text) {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.classList.add('show');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => msgEl.classList.remove('show'), 2600);
  }

  /* ---------- 插值 ---------- */
  function lerpPlayers() {
    if (!snap) return [];
    const now = performance.now();
    const alpha = prevSnap ? Math.min(1.15, Math.max(0, (now - snapT) / Math.max(1, snapT - prevT))) : 0;
    return snap.players.map(p => {
      if (!prevSnap || !prevSnap.players) return p;
      const q = prevSnap.players.find(o => o.id === p.id);
      if (!q) return p;
      return { ...p, x: q.x + (p.x - q.x) * alpha, y: q.y + (p.y - q.y) * alpha };
    });
  }

  /* ---------- 渲染 ---------- */
  function render() {
    requestAnimationFrame(render);
    if (!open || !ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#181c21';
    ctx.fillRect(0, 0, W, H);

    const players = lerpPlayers();
    const meP = players.find(p => p.id === selfId);
    // 相机跟随自己；未进入时看向场地中心
    const camX = meP ? meP.x : arena.w / 2;
    const camY = meP ? meP.y : arena.h / 2;
    const ox = W / 2 - camX, oy = H / 2 - camY;

    // 网格背景
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    const grid = 80;
    const startX = ((-camX % grid) + grid) % grid + (W / 2 % 0);
    for (let x = (ox % grid + grid) % grid; x < W; x += grid) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = (oy % grid + grid) % grid; y < H; y += grid) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // 场地边界
    ctx.strokeStyle = '#46a06e';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox, oy, arena.w, arena.h);

    if (snap) {
      // 食物
      for (const f of snap.foods) {
        const [fx, fy, fm] = f;
        const fr = Math.min(14, 3 + fm * 2.5);
        ctx.fillStyle = FOOD_COLORS[(Math.abs(fx * 7 + fy * 13) | 0) % FOOD_COLORS.length];
        ctx.beginPath();
        ctx.arc(fx + ox, fy + oy, fr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 道具（矢量图标：⭐黄星 / ⚡黄闪电 / 💣炸弹）
      for (const u of snap.powerups) {
        const [ux, uy, kind] = u;
        drawPowerup(ux + ox, uy + oy, kind);
      }

      // 缩小弹
      for (const s of snap.shots) {
        ctx.fillStyle = '#ff4757';
        ctx.shadowColor = '#ff4757';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(s[0] + ox, s[1] + oy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // 玩家（从小到大画，大球在上层）
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sorted = [...players].sort((a, b) => a.r - b.r);
      for (const p of sorted) {
        const px = p.x + ox, py = p.y + oy;
        const grad = ctx.createRadialGradient(px - p.r * 0.3, py - p.r * 0.3, p.r * 0.15, px, py, p.r);
        grad.addColorStop(0, lighten(p.color));
        grad.addColorStop(1, p.color);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();

        if (p.prot) {
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (p.id === selfId) {
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        ctx.fillStyle = '#fff';
        ctx.font = `600 ${Math.max(12, Math.min(22, p.r * 0.42))}px sans-serif`;
        ctx.fillText(p.name, px, py - (p.r > 26 ? 6 : 0));
        if (p.r > 26) {
          ctx.font = `11px sans-serif`;
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.fillText(String(p.mass), px, py + 12);
        }
      }

      updateHud(players);
    }
  }

  function lighten(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, (n >> 16) + 60);
    const g = Math.min(255, ((n >> 8) & 255) + 60);
    const b = Math.min(255, (n & 255) + 60);
    return `rgb(${r},${g},${b})`;
  }

  /* ---------- 道具矢量图标 ---------- */
  function drawPowerup(px, py, kind) {
    // 光晕底圈
    const glow = { grow: 'rgba(255,215,64,0.22)', boost: 'rgba(255,238,0,0.20)', ammo: 'rgba(255,82,82,0.22)' };
    ctx.fillStyle = glow[kind] || 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(px, py, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (kind === 'grow') drawStarIcon(px, py, 11, '#ffd740');
    else if (kind === 'boost') drawLightningIcon(px, py, 1, '#ffee00');
    else drawBombIcon(px, py, 9);
  }

  // 黄色五角星（体积翻倍）
  function drawStarIcon(cx, cy, R, color) {
    const inner = R * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? R : inner;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,0,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 黄色小闪电（加速）
  function drawLightningIcon(cx, cy, scale, color) {
    const pts = [[3, -11], [-5, 1.5], [-0.5, 1.5], [-3, 11], [6, -2], [1, -2]];
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const px = cx + x * scale, py = cy + y * scale;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,120,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 炸弹（缩小弹）
  function drawBombIcon(cx, cy, r) {
    // 引线火花
    ctx.strokeStyle = '#c9a86a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.55, cy - r * 0.75);
    ctx.quadraticCurveTo(cx + r * 1.1, cy - r * 1.4, cx + r * 0.6, cy - r * 1.7);
    ctx.stroke();
    ctx.fillStyle = '#ffb300';
    ctx.beginPath(); ctx.arc(cx + r * 0.6, cy - r * 1.7, 2.2, 0, Math.PI * 2); ctx.fill();
    // 引信座
    ctx.fillStyle = '#777';
    ctx.fillRect(cx + r * 0.15, cy - r * 1.05, r * 0.7, r * 0.4);
    // 弹体
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.15, cx, cy, r);
    g.addColorStop(0, '#5a5a5a');
    g.addColorStop(1, '#161616');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(cx - r * 0.35, cy - r * 0.4, r * 0.18, 0, Math.PI * 2); ctx.fill();
  }

  function updateHud(players) {
    const meP = players.find(p => p.id === selfId);
    hudMass.textContent = meP ? meP.mass : '-';
    hudScore.textContent = meP ? meP.score : '-';
    invGrow.textContent = meP ? meP.inv.g : 0;
    invBoost.textContent = meP ? meP.inv.b : 0;
    invAmmo.textContent = meP ? meP.inv.a : 0;
    hudBoost.style.display = meP && meP.boost ? 'inline-block' : 'none';

    const top = [...players].sort((a, b) => b.score - a.score).slice(0, 5);
    boardEl.innerHTML = '<div class="board-title">🏆 积分排行榜</div>' + top.map((p, i) =>
      `<div class="board-row${p.id === selfId ? ' me' : ''}"><span>${i + 1}. ${escapeHtml(p.name)}</span><b>${p.score}</b></div>`
    ).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  document.addEventListener('DOMContentLoaded', init);
  return { enter, exit, toggle, isOpen, rejoin, onMessage };
})();
// const 声明不会挂到 window 上，显式暴露给 app.js 使用
window.BallGame = BallGame;
