/**
 * 穹狼上课聊天室 · 服务端
 * Node.js 内置 http 提供静态文件服务，ws 提供 WebSocket 通信。
 * 启动：npm start  （可用 --port xxxx 或环境变量 PORT 指定端口，默认 3001）
 *
 * 老师权限：加入时填写老师口令（环境变量 TEACHER_PASSWORD，默认 teacher666）
 * 老师可以：禁言/解禁学生、强制学生下线、全局开启/禁止游戏
 *
 * 内置联机游戏「球球大作战」：服务端权威模拟（20Hz 模拟 / 10Hz 快照广播）
 * 玩法：大球吃小球；道具拾取入库按需使用：⭐体积翻倍(+200积分)、⚡加速、💣缩小弹
 * 积分与质量分离：积分无上限，吃掉对手获得对方全部积分
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');

/* ---------------- 端口 ---------------- */
function resolvePort() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--port' || args[i] === '-p') && args[i + 1]) return Number(args[i + 1]);
    if (args[i].startsWith('--port=')) return Number(args[i].split('=')[1]);
  }
  if (process.env.PORT) return Number(process.env.PORT);
  return 3001;
}
const PORT = resolvePort();
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || 'teacher666';

/* ---------------- 局域网地址 ---------------- */
function getLanAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) return `http://${net.address}:${PORT}`;
    }
  }
  return `http://localhost:${PORT}`;
}

/* ---------------- 静态文件 ---------------- */
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not Found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache' // 禁止缓存，保证页面脚本始终最新
    });
    res.end(data);
  });
});

/* ---------------- 聊天室状态 ---------------- */
const ROOMS = [
  { id: 'hall',  name: '局域网全员大厅', desc: '欢迎在这里聊天' },
  { id: 'study', name: '学习小组',       desc: '讨论作业与问题' }
];
const GAMES = ['球球大作战', '平台枪战', '你画我猜'];
const MAX_HISTORY = 200;
const MAX_NAME = 20;
const MAX_TEXT = 500;
const AVATAR_COLORS = ['#5b8def', '#46a06e', '#e0913d', '#c65b7c', '#8b6fd8', '#3aa7a3', '#d95f4b', '#7a9e43'];
// 去掉不可见控制字符（保留空格与换行），再裁剪长度
const CONTROL_CHARS = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]', 'g');

let nextUserId = 1;
let nextMsgId = 1;
let gamesEnabled = true; // 游戏总开关（老师控制）
const clients = new Map(); // ws -> {id, name, color, role, muted}
const history = { hall: [], study: [] }; // 公共房间消息历史（私聊不入库）

const clip = (s, n) => String(s == null ? '' : s).replace(CONTROL_CHARS, '').trim().slice(0, n);
const rand = (a, b) => a + Math.random() * (b - a);

function userList() {
  return [...clients.values()].map(u => ({
    id: u.id, name: u.name, color: u.color, role: u.role, muted: u.muted
  }));
}

function broadcast(payload) {
  const data = JSON.stringify(payload);
  for (const ws of clients.keys()) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

function broadcastUsers() {
  broadcast({ type: 'users', users: userList() });
}

function sendTo(ws, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

function findWsByUserId(userId) {
  for (const [cws, cu] of clients.entries()) {
    if (cu.id === userId) return cws;
  }
  return null;
}

/* ================= 球球大作战（服务端权威模拟） ================= */
const BALL_W = 2400, BALL_H = 1600;       // 场地尺寸
const BALL_FOOD = 140;                     // 常驻食物数量
const BALL_POWERUPS = 6;                   // 常驻道具数量
const BALL_START_MASS = 10;
const BALL_MAX_MASS = 800;
const SHOT_SPEED = 460;
const SHOT_TTL = 900;                      // 缩小弹射程（毫秒）
const BOOST_MS = 5000;                     // 加速持续时长
const GROW_SCORE = 200;                    // 使用体积翻倍获得的积分
const POWERUP_KINDS = ['grow', 'boost', 'ammo'];
const POWERUP_NAMES = { grow: '体积翻倍⭐', boost: '加速⚡', ammo: '缩小弹💣' };

const ballPlayers = new Map(); // userId -> {ws,id,name,color,role,x,y,mass,score,dx,dy,inv,boostUntil,protectUntil}
const ballFoods = [];          // {x,y,m} 普通食物与被分裂出的小球
const ballPowerups = [];       // {x,y,kind}
const ballShots = [];          // {x,y,vx,vy,ttl,owner}

const ballRadius = (m) => 8 * Math.sqrt(m);

function spawnFood(m) {
  ballFoods.push({ x: rand(30, BALL_W - 30), y: rand(30, BALL_H - 30), m: m || rand(0.5, 1) });
}
function spawnPowerup() {
  ballPowerups.push({
    x: rand(60, BALL_W - 60),
    y: rand(60, BALL_H - 60),
    kind: POWERUP_KINDS[Math.floor(Math.random() * POWERUP_KINDS.length)]
  });
}
for (let i = 0; i < BALL_FOOD; i++) spawnFood();
for (let i = 0; i < BALL_POWERUPS; i++) spawnPowerup();

function ballSpeed(p) {
  // 大球减速放缓（指数 0.15）：最大球约 72% 基础速度；
  // 开加速 ×1.8 后约 285 px/s，能追上最小球的 220 px/s
  const r = ballRadius(p.mass);
  let s = 220 * Math.pow(ballRadius(BALL_START_MASS) / r, 0.15);
  if (Date.now() < p.boostUntil) s *= 1.8;
  return s;
}

function ballBroadcast(payload) {
  const data = JSON.stringify(payload);
  for (const p of ballPlayers.values()) {
    if (p.ws.readyState === p.ws.OPEN) p.ws.send(data);
  }
}

function ballSnapshot() {
  const now = Date.now();
  return {
    type: 'game-state',
    arena: { w: BALL_W, h: BALL_H },
    players: [...ballPlayers.values()].map(p => ({
      id: p.id, name: p.name, color: p.color,
      x: Math.round(p.x), y: Math.round(p.y),
      r: Math.round(ballRadius(p.mass)), mass: Math.round(p.mass),
      score: Math.round(p.score),
      inv: { g: p.inv.grow, b: p.inv.boost, a: p.inv.ammo },
      boost: now < p.boostUntil, prot: now < p.protectUntil
    })),
    foods: ballFoods.map(f => [Math.round(f.x), Math.round(f.y), Math.round(f.m * 10) / 10]),
    powerups: ballPowerups.map(u => [Math.round(u.x), Math.round(u.y), u.kind]),
    shots: ballShots.map(s => [Math.round(s.x), Math.round(s.y)])
  };
}

function kickStudentsFromGame() {
  for (const [uid, p] of [...ballPlayers.entries()]) {
    if (p.role !== 'teacher') {
      sendTo(p.ws, { type: 'game-end' });
      ballPlayers.delete(uid);
    }
  }
}

/* ---- 模拟循环 20Hz ---- */
let lastTick = Date.now();
const ballTick = setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTick) / 1000);
  lastTick = now;
  if (ballPlayers.size === 0) return;

  // 移动玩家
  for (const p of ballPlayers.values()) {
    const sp = ballSpeed(p) * dt;
    p.x += p.dx * sp;
    p.y += p.dy * sp;
    const r = ballRadius(p.mass);
    p.x = Math.max(r, Math.min(BALL_W - r, p.x));
    p.y = Math.max(r, Math.min(BALL_H - r, p.y));
  }

  // 吃食物（同时获得少量积分）
  for (const p of ballPlayers.values()) {
    const r = ballRadius(p.mass);
    for (let i = ballFoods.length - 1; i >= 0; i--) {
      const f = ballFoods[i];
      if (Math.hypot(f.x - p.x, f.y - p.y) < r) {
        p.mass = Math.min(BALL_MAX_MASS, p.mass + f.m);
        p.score += f.m;
        ballFoods.splice(i, 1);
        spawnFood();
      }
    }
  }

  // 拾取道具 → 存入道具栏（不立即生效，按需使用）
  for (const p of ballPlayers.values()) {
    const r = ballRadius(p.mass);
    for (let i = ballPowerups.length - 1; i >= 0; i--) {
      const u = ballPowerups[i];
      if (Math.hypot(u.x - p.x, u.y - p.y) < r + 6) {
        p.inv[u.kind] += 1;
        ballPowerups.splice(i, 1);
        spawnPowerup();
        ballBroadcast({ type: 'game-event', text: `${p.name} 拾取了「${POWERUP_NAMES[u.kind]}」` });
      }
    }
  }

  // 缩小弹飞行与命中
  for (let i = ballShots.length - 1; i >= 0; i--) {
    const s = ballShots[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.ttl -= dt * 1000;
    let consumed = false;
    for (const p of ballPlayers.values()) {
      if (p.id === s.owner || now < p.protectUntil) continue;
      if (Math.hypot(s.x - p.x, s.y - p.y) < ballRadius(p.mass)) {
        consumed = true;
        // 对方变小，失去的质量分裂成可吃的小球
        const lost = p.mass * 0.35;
        p.mass -= lost;
        const n = 5;
        for (let k = 0; k < n; k++) {
          const ang = Math.random() * Math.PI * 2;
          const d = ballRadius(p.mass) + rand(10, 60);
          ballFoods.push({
            x: Math.max(10, Math.min(BALL_W - 10, p.x + Math.cos(ang) * d)),
            y: Math.max(10, Math.min(BALL_H - 10, p.y + Math.sin(ang) * d)),
            m: lost / n
          });
        }
        const shooter = ballPlayers.get(s.owner);
        ballBroadcast({ type: 'game-event', text: `💣 ${shooter ? shooter.name : '?'} 的缩小弹命中 ${p.name}，对方分裂成了小球！` });
        break;
      }
    }
    if (consumed || s.ttl <= 0 || s.x < 0 || s.x > BALL_W || s.y < 0 || s.y > BALL_H) {
      ballShots.splice(i, 1);
    }
  }

  // 大球吃小球：吃掉对手获得对方全部积分
  const ps = [...ballPlayers.values()];
  for (let i = 0; i < ps.length; i++) {
    for (let j = 0; j < ps.length; j++) {
      if (i === j) continue;
      const a = ps[i], b = ps[j];
      if (now < b.protectUntil) continue;
      const ra = ballRadius(a.mass), rb = ballRadius(b.mass);
      if (ra > rb * 1.15 && Math.hypot(a.x - b.x, a.y - b.y) < ra - rb * 0.2) {
        a.mass = Math.min(BALL_MAX_MASS, a.mass + b.mass * 0.85);
        const gain = Math.round(b.score);
        a.score += gain;
        b.score = 0;
        b.mass = BALL_START_MASS;
        b.x = rand(100, BALL_W - 100);
        b.y = rand(100, BALL_H - 100);
        b.inv = { grow: 0, boost: 0, ammo: 0 };
        b.boostUntil = 0;
        b.protectUntil = now + 3000;
        ballBroadcast({ type: 'game-event', text: `🔮 ${a.name} 吃掉了 ${b.name}，获得 ${gain} 积分！` });
      }
    }
  }
}, 50);

/* ---- 快照广播 10Hz ---- */
const ballSnapTimer = setInterval(() => {
  if (ballPlayers.size > 0) ballBroadcast(ballSnapshot());
}, 100);

/* ---------------- WebSocket ---------------- */
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const me = clients.get(ws);

    // ---- 加入聊天室（可带老师口令）----
    if (msg.type === 'join') {
      if (me) return;
      const pwd = typeof msg.password === 'string' ? msg.password : '';
      if (pwd && pwd !== TEACHER_PASSWORD) {
        sendTo(ws, { type: 'join-error', text: '老师口令不正确' });
        return;
      }
      const name = clip(msg.name, MAX_NAME) || `同学-${Math.floor(1000 + Math.random() * 9000)}`;
      const role = pwd && pwd === TEACHER_PASSWORD ? 'teacher' : 'student';
      const user = {
        id: nextUserId++,
        name,
        color: AVATAR_COLORS[(nextUserId - 2) % AVATAR_COLORS.length],
        role,
        muted: false
      };
      clients.set(ws, user);
      sendTo(ws, {
        type: 'welcome',
        me: user,
        rooms: ROOMS,
        games: GAMES,
        users: userList(),
        history,
        gamesEnabled,
        address: getLanAddress()
      });
      broadcastUsers();
      broadcast({ type: 'system', text: `${user.name}${role === 'teacher' ? '（老师）' : ''} 加入了聊天室`, ts: Date.now() });
      return;
    }

    if (!me) return; // 未加入不允许操作

    // ---- 聊天消息（房间 / 私聊）----
    if (msg.type === 'chat') {
      if (me.muted) {
        sendTo(ws, { type: 'notice', text: '🔇 你已被老师禁言，暂时不能发言' });
        return;
      }
      const text = clip(msg.text, MAX_TEXT);
      if (!text) return;
      const packet = {
        type: 'chat',
        msg: {
          id: nextMsgId++,
          from: { id: me.id, name: me.name, color: me.color, role: me.role },
          text,
          ts: Date.now()
        }
      };
      // 私聊：只发给对方和自己
      if (msg.to) {
        packet.msg.to = msg.to;
        for (const [cws, cu] of clients.entries()) {
          if ((cu.id === msg.to || cws === ws) && cws.readyState === cws.OPEN) {
            cws.send(JSON.stringify(packet));
          }
        }
        return;
      }
      // 房间消息
      const room = ROOMS.some(r => r.id === msg.room) ? msg.room : 'hall';
      packet.msg.room = room;
      history[room].push(packet.msg);
      if (history[room].length > MAX_HISTORY) history[room].shift();
      broadcast(packet);
      return;
    }

    // ---- 发起游戏邀请（平台枪战 / 你画我猜等，受老师总开关控制）----
    if (msg.type === 'game') {
      const game = GAMES.includes(msg.game) ? msg.game : null;
      if (!game) return;
      if (!gamesEnabled && me.role !== 'teacher') {
        sendTo(ws, { type: 'notice', text: '🚫 老师已关闭游戏功能，认真听课哦' });
        return;
      }
      if (me.muted) {
        sendTo(ws, { type: 'notice', text: '🔇 你已被老师禁言，暂时不能发起游戏' });
        return;
      }
      const room = ROOMS.some(r => r.id === msg.room) ? msg.room : 'hall';
      broadcast({ type: 'game-invite', from: { id: me.id, name: me.name, color: me.color, role: me.role }, game, room, ts: Date.now() });
      return;
    }

    /* ================= 球球大作战 操作 ================= */

    // ---- 进入游戏 ----
    if (msg.type === 'game-join') {
      if (ballPlayers.has(me.id)) {
        sendTo(ws, { type: 'game-joined', arena: { w: BALL_W, h: BALL_H }, selfId: me.id });
        return;
      }
      if (!gamesEnabled && me.role !== 'teacher') {
        sendTo(ws, { type: 'game-end' });
        sendTo(ws, { type: 'notice', text: '🚫 老师已关闭游戏功能，认真听课哦' });
        return;
      }
      ballPlayers.set(me.id, {
        ws, id: me.id, name: me.name, color: me.color, role: me.role,
        x: rand(100, BALL_W - 100), y: rand(100, BALL_H - 100),
        mass: BALL_START_MASS, score: 0, dx: 0, dy: 0,
        inv: { grow: 0, boost: 0, ammo: 0 },
        boostUntil: 0, protectUntil: Date.now() + 3000
      });
      sendTo(ws, { type: 'game-joined', arena: { w: BALL_W, h: BALL_H }, selfId: me.id });
      broadcast({ type: 'system', text: `${me.name} 进入了球球大作战 🔮`, ts: Date.now() });
      return;
    }

    // ---- 方向输入 ----
    if (msg.type === 'game-input') {
      const p = ballPlayers.get(me.id);
      if (!p) return;
      const dx = Number(msg.dx), dy = Number(msg.dy);
      const len = Math.hypot(dx, dy);
      if (len > 0.001) { p.dx = dx / len; p.dy = dy / len; }
      else { p.dx = 0; p.dy = 0; }
      return;
    }

    // ---- 使用道具（体积翻倍 / 加速）----
    if (msg.type === 'game-use') {
      const p = ballPlayers.get(me.id);
      if (!p) return;
      const now = Date.now();
      if (msg.item === 'grow' && p.inv.grow > 0) {
        p.inv.grow--;
        p.mass = Math.min(BALL_MAX_MASS, p.mass * 2);
        p.score += GROW_SCORE; // 质量到顶也照拿积分
        ballBroadcast({ type: 'game-event', text: `⭐ ${p.name} 使用了「体积翻倍」，+${GROW_SCORE} 积分！` });
      } else if (msg.item === 'boost' && p.inv.boost > 0) {
        p.inv.boost--;
        p.boostUntil = now + BOOST_MS;
        ballBroadcast({ type: 'game-event', text: `⚡ ${p.name} 使用了「加速」！` });
      }
      return;
    }

    // ---- 发射缩小弹 ----
    if (msg.type === 'game-fire') {
      const p = ballPlayers.get(me.id);
      if (!p || p.inv.ammo <= 0) return;
      p.inv.ammo--;
      let dirx = p.dx, diry = p.dy;
      if (Math.hypot(dirx, diry) < 0.001) { dirx = 1; diry = 0; }
      const r = ballRadius(p.mass);
      ballShots.push({
        x: p.x + dirx * (r + 10),
        y: p.y + diry * (r + 10),
        vx: dirx * SHOT_SPEED, vy: diry * SHOT_SPEED,
        ttl: SHOT_TTL, owner: me.id
      });
      return;
    }

    // ---- 离开游戏 ----
    if (msg.type === 'game-leave') {
      ballPlayers.delete(me.id);
      return;
    }

    // ---- 全屏特效（彩带 / 彩虹 / 点赞 / 火箭）----
    if (msg.type === 'effect') {
      const effect = clip(msg.effect, 20);
      if (!['confetti', 'rainbow', 'like', 'rocket'].includes(effect)) return;
      broadcast({ type: 'effect', effect, from: { id: me.id, name: me.name } });
      return;
    }

    /* ================= 老师管理操作 ================= */
    if (msg.type === 'mute' || msg.type === 'kick' || msg.type === 'games') {
      if (me.role !== 'teacher') {
        sendTo(ws, { type: 'notice', text: '⚠️ 只有老师可以进行管理操作' });
        return;
      }

      // ---- 禁言 / 解禁 ----
      if (msg.type === 'mute') {
        const targetWs = findWsByUserId(msg.userId);
        const target = targetWs && clients.get(targetWs);
        if (!target) return;
        if (target.role === 'teacher') {
          sendTo(ws, { type: 'notice', text: '⚠️ 不能对老师进行禁言' });
          return;
        }
        target.muted = !!msg.muted;
        sendTo(targetWs, { type: 'muted', muted: target.muted });
        broadcastUsers();
        broadcast({
          type: 'system',
          text: target.muted ? `${target.name} 已被老师禁言` : `${target.name} 已被老师解除禁言`,
          ts: Date.now()
        });
        return;
      }

      // ---- 强制下线 ----
      if (msg.type === 'kick') {
        const targetWs = findWsByUserId(msg.userId);
        const target = targetWs && clients.get(targetWs);
        if (!target) return;
        if (target.role === 'teacher') {
          sendTo(ws, { type: 'notice', text: '⚠️ 不能将老师移出聊天室' });
          return;
        }
        sendTo(targetWs, { type: 'kicked' });
        broadcast({ type: 'system', text: `${target.name} 已被老师移出聊天室`, ts: Date.now() });
        targetWs.close(); // close 事件里会做用户列表与游戏清理
        return;
      }

      // ---- 游戏总开关 ----
      if (msg.type === 'games') {
        gamesEnabled = !!msg.enabled;
        if (!gamesEnabled) kickStudentsFromGame();
        broadcast({ type: 'games-state', enabled: gamesEnabled });
        broadcast({
          type: 'system',
          text: gamesEnabled ? '老师已开启游戏功能 🎮' : '老师已关闭游戏功能，请专心听课 📚',
          ts: Date.now()
        });
        return;
      }
    }
  });

  ws.on('close', () => {
    const me = clients.get(ws);
    if (!me) return;
    clients.delete(ws);
    ballPlayers.delete(me.id);
    broadcastUsers();
    broadcast({ type: 'system', text: `${me.name} 离开了聊天室`, ts: Date.now() });
  });
});

// 心跳检测，清理断开的连接
const heartbeat = setInterval(() => {
  for (const ws of clients.keys()) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);
wss.on('close', () => {
  clearInterval(heartbeat);
  clearInterval(ballTick);
  clearInterval(ballSnapTimer);
});

server.listen(PORT, () => {
  console.log('穹狼上课聊天室已启动：');
  console.log(`  本机访问   http://localhost:${PORT}`);
  console.log(`  局域网访问 ${getLanAddress()}`);
  console.log(`  老师口令   ${TEACHER_PASSWORD}（可用环境变量 TEACHER_PASSWORD 修改）`);
  console.log('  内置游戏   球球大作战（道具入库按需使用 · 积分无上限）');
});
