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
const { AccountStore, DEFAULT_PASSWORD } = require('./accounts');

/* ---------------- 端口 ---------------- */
function resolvePort() {
  if (process.env.PORT) return Number(process.env.PORT);
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--port' || args[i] === '-p') && args[i + 1]) return Number(args[i + 1]);
    if (args[i].startsWith('--port=')) return Number(args[i].split('=')[1]);
  }
  return 3001;
}
const PORT = resolvePort();
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const accountStore = new AccountStore(DATA_DIR);

/* ---------------- 局域网地址 ---------------- */
function getLanAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) return `http://${net.address}:${PORT}/chat`;
    }
  }
  return `http://localhost:${PORT}/chat`;
}

/* 基于客户端请求头生成对外访问地址，避免云服务器返回内网 IP */
function getChatAddress(req) {
  const host = req && req.headers ? req.headers.host : '';
  if (!host) return getLanAddress();
  const forwardedProto = String((req.headers['x-forwarded-proto'] || '')).split(',')[0].trim();
  const proto = forwardedProto || 'http';
  return `${proto}://${host}/chat`;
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
  if (urlPath === '/legacy' || urlPath === '/legacy/' || urlPath === '/legacy/chat' || urlPath === '/legacy/chat/') urlPath = '/index.html';
  else if (urlPath.startsWith('/legacy/')) urlPath = urlPath.slice('/legacy'.length);
  if (urlPath === '/chat' || urlPath === '/chat/' || urlPath === '/teacher' || urlPath === '/teacher/') urlPath = '/index.html';
  if (urlPath === '/favicon.ico') { res.writeHead(204); res.end(); return; }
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
const GAMES = ['球球大作战', '混乱大枪战', '你画我猜'];
const MAX_HISTORY = 200;
const MAX_NAME = 20;
const MAX_TEXT = 500;
const AVATAR_COLORS = ['#5b8def', '#46a06e', '#e0913d', '#c65b7c', '#8b6fd8', '#3aa7a3', '#d95f4b', '#7a9e43'];
// 去掉不可见控制字符（保留空格与换行），再裁剪长度
const CONTROL_CHARS = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]', 'g');

let nextMsgId = 1;
let gamesEnabled = true; // 游戏总开关（老师控制）
const clients = new Map(); // ws -> 已登录账号对应的在线用户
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
  const id = Number(userId);
  for (const [cws, cu] of clients.entries()) {
    if (cu.id === id) return cws;
  }
  return null;
}

function studentList() {
  return accountStore.listStudents().map(s => ({ ...s, online: !!findWsByUserId(s.id) }));
}

function broadcastStudents() {
  for (const [cws, user] of clients.entries()) {
    if (user.role === 'teacher') sendTo(cws, { type: 'students', students: studentList() });
  }
}

function completeJoin(ws, req, account) {
  // 同一账号的新登录替换旧会话，避免重复 ID 污染游戏和在线列表
  const oldWs = findWsByUserId(account.id);
  if (oldWs && oldWs !== ws) {
    sendTo(oldWs, { type: 'kicked', text: '账号已在其他设备登录' });
    clients.delete(oldWs);
    ballPlayers.delete(account.id);
    gunPlayers.delete(account.id);
    oldWs.close();
  }
  const user = {
    id: account.id, username: account.username, name: account.name,
    color: AVATAR_COLORS[(account.id - 1) % AVATAR_COLORS.length],
    role: account.role, muted: false
  };
  clients.set(ws, user);
  const welcome = {
    type: 'welcome', me: user, rooms: ROOMS, games: GAMES,
    users: userList(), history, gamesEnabled, address: getChatAddress(req)
  };
  if (user.role === 'teacher') welcome.students = studentList();
  if (ws.legacySessionToken) welcome.legacySession = ws.legacySessionToken;
  sendTo(ws, welcome);
  broadcastUsers();
  broadcast({ type: 'system', text: `${user.name}${user.role === 'teacher' ? '（老师）' : ''} 加入了聊天室`, ts: Date.now() });
}

function closeAccountSession(userId, text) {
  const target = findWsByUserId(userId);
  if (target) {
    sendTo(target, { type: 'kicked', text });
    target.close();
  }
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
  for (const [uid, p] of [...gunPlayers.entries()]) {
    if (p.role !== 'teacher') {
      sendTo(p.ws, { type: 'gun-end' });
      gunPlayers.delete(uid);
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

/* ================= 混乱大枪战（服务端权威模拟） ================= */
/* 平台枪战：把对手击退出平台得分；子弹命中累积伤害值，伤害越高被击退越远 */
const GUN_W = 1920, GUN_H = 900;
const GUN_GRAVITY = 2100;
const GUN_MOVE = 340;
const GUN_JUMP = 950;
const GUN_MAX_FALL = 1500;
const GUN_PLATFORMS = [
  { x: 260, y: 780, w: 1400, h: 46 },   // 主平台
  { x: 80, y: 560, w: 380, h: 30 },     // 左右高台
  { x: 1460, y: 560, w: 380, h: 30 },
  { x: 760, y: 520, w: 400, h: 30 },    // 中央高台
  { x: 420, y: 330, w: 300, h: 28 },    // 顶部小台
  { x: 1200, y: 330, w: 300, h: 28 }
];
const GUN_WEAPONS = {
  pistol:  { name: '手枪',   cd: 320, speed: 780, knock: 300, dmg: 16, pellets: 1, spread: 0,    ttl: 1300, ammo: null },
  rifle:   { name: '步枪',   cd: 150, speed: 920, knock: 190, dmg: 10, pellets: 1, spread: 0.02, ttl: 1200, ammo: 40 },
  gatling: { name: '加特林', cd: 75,  speed: 980, knock: 130, dmg: 5,  pellets: 1, spread: 0.07, ttl: 1100, ammo: 90 },
  shotgun: { name: '霰弹枪', cd: 850, speed: 760, knock: 170, dmg: 8,  pellets: 6, spread: 0.26, ttl: 500,  ammo: 12 },
  saber:   { name: '光剑',   cd: 420, melee: true, ammo: 25 },  // 近战：强力击退，挥砍可砍碎范围内的敌方子弹
  grenade: { name: '手榴弹', cd: 900, thrown: true, ammo: 3 }   // 抛物线投掷，落地或撞到平台爆炸，范围伤害
};
const GUN_CRATE_WEAPONS = ['rifle', 'gatling', 'shotgun', 'saber', 'grenade'];
const GUN_CRATE_COUNT = 3;        // 场上常驻武器箱数量
const GUN_CRATE_RESPAWN = 2500;   // 武器箱补充间隔
const GUN_MAX_HP = 100;
const GUN_BOOM_RADIUS = 140;      // 手榴弹爆炸半径

const gunPlayers = new Map(); // userId -> 玩家状态
const gunBullets = [];        // {x,y,vx,vy,owner,w,ttl}
const gunCrates = [];         // 武器箱 {x,y}
const gunNades = [];          // 手榴弹 {x,y,vx,vy,owner,ttl}
const gunBooms = [];          // 爆炸特效 {x,y,ttl}
const gunHits = [];           // 命中火花 {x,y,ttl}
let gunCrateTimer = 0;
let gunRoundResetAt = 0;   // 一轮结束后的重置时间戳
let gunBulletId = 1;

function gunSpawnCrate() {
  const pl = GUN_PLATFORMS[Math.floor(Math.random() * GUN_PLATFORMS.length)];
  gunCrates.push({ x: rand(pl.x + 30, pl.x + pl.w - 30), y: pl.y - 16 });
}

function gunSpawn(p) {
  p.x = rand(500, 1420);
  p.y = 180;
  p.vx = 0; p.vy = 0;
  p.hp = GUN_MAX_HP;
  p.weapon = 'pistol';   // 重生回到初始手枪
  p.ammo = null;
  p.jumps = 2;
  p.onGround = false;
  p.saberUntil = 0;
  p.lastHitBy = null;
  p.lastHitAt = 0;
  p.lastHurtAt = 0;
  p.protectUntil = Date.now() + 2000;
}

function gunBroadcast(payload) {
  const data = JSON.stringify(payload);
  for (const p of gunPlayers.values()) {
    if (p.ws.readyState === p.ws.OPEN) p.ws.send(data);
  }
}

function gunSnapshot() {
  const now = Date.now();
  return {
    type: 'gun-state', ts: now,
    players: [...gunPlayers.values()].map(p => ({
      id: p.id, name: p.name, color: p.color,
      x: Math.round(p.x), y: Math.round(p.y),
      vx: Math.round(p.vx), vy: Math.round(p.vy), dir: p.dir,
      aim: typeof p.aim === 'number' ? Math.round(p.aim * 100) / 100 : null,
      lives: p.lives, elim: p.eliminated,
      kills: p.kills, deaths: p.deaths,
      hp: Math.max(0, Math.round(p.hp)),
      w: p.weapon, ammo: p.ammo, sab: now < p.saberUntil, prot: now < p.protectUntil
    })),
    bullets: gunBullets.map(b => [b.id, Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy)]),
    crates: gunCrates.map(c => [Math.round(c.x), Math.round(c.y)]),
    nades: gunNades.map(n => [Math.round(n.x), Math.round(n.y), Math.round(n.vx), Math.round(n.vy)]),
    booms: gunBooms.map(b => [Math.round(b.x), Math.round(b.y), Math.round(b.ttl)]),
    hits: gunHits.map(h => [Math.round(h.x), Math.round(h.y), Math.round(h.ttl)])
  };
}

function gunHurt(q, attackerId, hpDmg, kx, ky, now) {
  q.hp -= hpDmg;
  q.vx = kx; q.vy = ky;
  q.onGround = false;
  q.lastHitBy = attackerId; q.lastHitAt = now; q.lastHurtAt = now;
  gunHits.push({ x: q.x, y: q.y - 4, ttl: 220 }); // 命中火花
  if (q.hp <= 0) gunKill(q, now, 'hp');
}

function gunExplode(x, y, owner, now) {
  gunBooms.push({ x, y, ttl: 450 });
  for (const q of gunPlayers.values()) {
    if (q.id === owner || q.eliminated || now < q.protectUntil) continue;
    const d = Math.hypot(q.x - x, q.y - y);
    if (d > GUN_BOOM_RADIUS) continue;
    const nx = d > 1 ? (q.x - x) / d : 0;
    const ny = d > 1 ? (q.y - y) / d : -1;
    const power = 1 - d / GUN_BOOM_RADIUS * 0.5; // 越靠近爆心击退越强
    const k = 640 * power;
    gunHurt(q, owner, 45, nx * k, ny * k - 220, now);
  }
}

function gunFire(p, now) {
  const w = GUN_WEAPONS[p.weapon];
  p.nextShot = now + w.cd;
  // 弹药消耗：打光自动回到手枪
  if (p.ammo !== null) {
    if (p.ammo <= 0) { p.weapon = 'pistol'; p.ammo = null; return; }
    p.ammo--;
  }
  if (w.melee) {
    p.saberUntil = now + 240;
    p.saberHits = new Set();
    return;
  }
  if (w.thrown) {
    // 手榴弹：朝瞄准方向抛物线投出
    const a0 = (typeof p.aim === 'number') ? p.aim : (p.dir > 0 ? -0.7 : Math.PI + 0.7);
    gunNades.push({
      x: p.x + Math.cos(a0) * 20, y: p.y - 10,
      vx: Math.cos(a0) * 620 + p.vx * 0.3, vy: Math.sin(a0) * 620 - 160,
      owner: p.id, ttl: 2200
    });
    return;
  }
  // 子弹朝鼠标瞄准方向发射；无瞄准（触屏）时按朝向 / 向下射击
  const baseAng = (typeof p.aim === 'number') ? p.aim
    : p.down ? (p.dir > 0 ? Math.PI / 4 : Math.PI * 3 / 4) : (p.dir > 0 ? 0 : Math.PI);
  for (let i = 0; i < w.pellets; i++) {
    const ang = baseAng + (Math.random() - 0.5) * w.spread * 2;
    gunBullets.push({
      id: gunBulletId++,
      x: p.x + Math.cos(baseAng) * 26, y: p.y - 4 + Math.sin(baseAng) * 26,
      vx: Math.cos(ang) * w.speed, vy: Math.sin(ang) * w.speed,
      owner: p.id, w: p.weapon, ttl: w.ttl
    });
  }
  if (p.ammo !== null && p.ammo <= 0) { p.weapon = 'pistol'; p.ammo = null; }
}

function gunKill(p, now, reason) {
  const killer = p.lastHitBy && now - p.lastHitAt < 6000 ? gunPlayers.get(p.lastHitBy) : null;
  if (killer && killer.id !== p.id) {
    killer.kills++;
    gunBroadcast({ type: 'gun-event', text: reason === 'hp'
      ? `🔫 ${killer.name} 击败了 ${p.name}！（击落 +1）`
      : `🔫 ${killer.name} 把 ${p.name} 击出了平台！（击落 +1）` });
  } else {
    gunBroadcast({ type: 'gun-event', text: reason === 'hp' ? `💥 ${p.name} 阵亡了！` : `💥 ${p.name} 掉出了平台！` });
  }
  p.deaths++;
  p.lives--;
  gunBooms.push({ x: p.x, y: Math.min(p.y, GUN_H), ttl: 450 }); // 阵亡爆裂特效
  if (p.lives > 0) {
    gunBroadcast({ type: 'gun-event', text: `❤️ ${p.name} 还剩 ${p.lives} 条命` });
    gunSpawn(p);
    return;
  }
  // 三条命用完：淘汰观战，稍后自动开新一轮
  p.eliminated = true;
  gunBroadcast({ type: 'gun-event', text: `☠️ ${p.name} 的三条命用完了，进入观战` });
  const alive = [...gunPlayers.values()].filter(q => !q.eliminated);
  if (alive.length === 1 && gunPlayers.size > 1) {
    gunBroadcast({ type: 'gun-event', text: `🏆 ${alive[0].name} 是最后的幸存者！` });
  }
  if (alive.length <= 1) gunRoundResetAt = now + 4000;
}

/* ---- 物理模拟 60Hz：降低输入到运动的等待，不增加快照流量 ---- */
let gunLastTick = Date.now();
const gunTick = setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.06, (now - gunLastTick) / 1000);
  gunLastTick = now;
  if (gunPlayers.size === 0) {
    gunBullets.length = 0;
    gunCrates.length = 0;
    gunNades.length = 0;
    gunBooms.length = 0;
    gunHits.length = 0;
    gunCrateTimer = 0;
    gunRoundResetAt = 0;
    return;
  }

  // 一轮结束：所有人重置为三条命重新开战
  if (gunRoundResetAt && now >= gunRoundResetAt) {
    for (const p of gunPlayers.values()) {
      p.lives = 3;
      p.eliminated = false;
      gunSpawn(p);
    }
    gunRoundResetAt = 0;
    gunBroadcast({ type: 'gun-event', text: '🔄 新一轮开始，每人三条命！' });
  }

  // 武器箱补充（场上保持 N 个，每隔一段时间补一个）
  if (gunCrates.length < GUN_CRATE_COUNT && now >= gunCrateTimer) {
    gunSpawnCrate();
    gunCrateTimer = now + GUN_CRATE_RESPAWN;
  }
  // 爆炸特效衰减
  for (let i = gunBooms.length - 1; i >= 0; i--) {
    gunBooms[i].ttl -= dt * 1000;
    if (gunBooms[i].ttl <= 0) gunBooms.splice(i, 1);
  }
  // 命中火花衰减
  for (let i = gunHits.length - 1; i >= 0; i--) {
    gunHits[i].ttl -= dt * 1000;
    if (gunHits[i].ttl <= 0) gunHits.splice(i, 1);
  }

  for (const p of gunPlayers.values()) {
    if (p.eliminated) continue; // 淘汰玩家观战，不参与模拟
    // 水平移动：输入目标速度 + 击退速度自然衰减
    if (p.aim === null || p.aim === undefined) {
      if (p.l && !p.r) p.dir = -1;
      if (p.r && !p.l) p.dir = 1;
    }
    const target = ((p.r ? 1 : 0) - (p.l ? 1 : 0)) * GUN_MOVE;
    p.vx += (target - p.vx) * Math.min(1, dt * (p.onGround ? 12 : 5));
    // 重力
    p.vy = Math.min(GUN_MAX_FALL, p.vy + GUN_GRAVITY * dt);
    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // 单向平台：只在下落时落到台面
    p.onGround = false;
    if (p.vy >= 0) {
      for (const pl of GUN_PLATFORMS) {
        if (p.x + 14 > pl.x && p.x - 14 < pl.x + pl.w &&
            prevY + 22 <= pl.y + 1 && p.y + 22 >= pl.y) {
          p.y = pl.y - 22;
          p.vy = 0;
          p.onGround = true;
          p.jumps = 2;
          break;
        }
      }
    }

    // 开火（按住连续射击，射速由武器冷却限制）
    if (p.fire && now >= p.nextShot) {
      gunFire(p, now);
    }

    // 脱战 4 秒后缓慢回血
    if (p.hp < GUN_MAX_HP && now - p.lastHurtAt > 4000) {
      p.hp = Math.min(GUN_MAX_HP, p.hp + 14 * dt);
    }

    // 拾取武器箱：随机开出武器（含弹药）
    for (let i = gunCrates.length - 1; i >= 0; i--) {
      const c = gunCrates[i];
      if (Math.abs(c.x - p.x) < 32 && Math.abs(c.y - p.y) < 40) {
        const wId = GUN_CRATE_WEAPONS[Math.floor(Math.random() * GUN_CRATE_WEAPONS.length)];
        p.weapon = wId;
        p.ammo = GUN_WEAPONS[wId].ammo;
        gunCrates.splice(i, 1);
        gunBroadcast({ type: 'gun-event', text: `📦 ${p.name} 从武器箱开出了「${GUN_WEAPONS[wId].name}」！` });
      }
    }

    // 光剑挥砍：击飞近身对手、砍碎范围内的敌方子弹
    if (now < p.saberUntil) {
      for (let i = gunBullets.length - 1; i >= 0; i--) {
        const b = gunBullets[i];
        if (b.owner !== p.id && Math.hypot(b.x - p.x, b.y - p.y) < 105) {
          gunBullets.splice(i, 1);
        }
      }
      for (const q of gunPlayers.values()) {
        if (q.id === p.id || q.eliminated || p.saberHits.has(q.id) || now < q.protectUntil) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) < 105) {
          const dir = q.x >= p.x ? 1 : -1;
          const k = 880; // 光剑强力击退
          gunHurt(q, p.id, 22, dir * k, -k * 0.55, now);
          p.saberHits.add(q.id);
        }
      }
    }

    // 掉出场地 → 阵亡重生
    if (p.y > GUN_H + 60 || p.x < -80 || p.x > GUN_W + 80) {
      gunKill(p, now, 'fall');
    }
  }

  // 手榴弹：抛物线飞行，撞平台 / 落地 / 引信到时爆炸
  for (let i = gunNades.length - 1; i >= 0; i--) {
    const n = gunNades[i];
    n.vy += GUN_GRAVITY * 0.85 * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt;
    n.ttl -= dt * 1000;
    let boom = n.ttl <= 0 || n.y > GUN_H + 40;
    if (!boom) {
      for (const pl of GUN_PLATFORMS) {
        if (n.x > pl.x && n.x < pl.x + pl.w && n.y > pl.y - 4 && n.y < pl.y + pl.h) { boom = true; break; }
      }
    }
    if (boom) {
      if (n.y <= GUN_H + 40) gunExplode(n.x, n.y, n.owner, now);
      gunNades.splice(i, 1);
    }
  }

  // 子弹飞行 / 命中 / 撞平台
  for (let i = gunBullets.length - 1; i >= 0; i--) {
    const b = gunBullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.ttl -= dt * 1000;
    let dead = b.ttl <= 0 || b.x < -40 || b.x > GUN_W + 40 || b.y < -40 || b.y > GUN_H + 60;
    if (!dead) {
      for (const pl of GUN_PLATFORMS) {
        if (b.x > pl.x && b.x < pl.x + pl.w && b.y > pl.y && b.y < pl.y + pl.h) { dead = true; break; }
      }
    }
    if (!dead) {
      for (const q of gunPlayers.values()) {
        if (q.id === b.owner || q.eliminated || now < q.protectUntil) continue;
        if (Math.abs(b.x - q.x) < 20 && Math.abs(b.y - q.y) < 26) {
          const w = GUN_WEAPONS[b.w];
          gunHurt(q, b.owner, w.dmg, (b.vx >= 0 ? 1 : -1) * w.knock, -w.knock * 0.5, now);
          dead = true;
          break;
        }
      }
    }
    if (dead) gunBullets.splice(i, 1);
  }
}, 16);

/* ---- 快照保持 30Hz：控制多人带宽，客户端用速度外推补齐中间帧 ---- */
const gunSnapTimer = setInterval(() => {
  if (gunPlayers.size > 0) gunBroadcast(gunSnapshot());
}, 33);

/* ---------------- 新版账号到经典游戏的一次性票据桥接 ---------------- */
const legacySessions = new Map();
const crypto = require('crypto');
function verifyBridgeTicket(ticket) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ ticket: String(ticket || '') });
    const request = http.request({
      hostname: '127.0.0.1', port: Number(process.env.CLASSROOM_INTERNAL_PORT) || 3102,
      path: '/api/legacy/verify', method: 'POST', timeout: 5000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Legacy-Bridge-Secret': process.env.LEGACY_BRIDGE_SECRET || '' }
    }, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { if (text.length < 16384) text += chunk; });
      response.on('end', () => {
        try {
          const data = JSON.parse(text);
          if (response.statusCode === 200 && data.status === 'ok' && data.account) resolve(data.account);
          else reject(new Error(data.message || '登录票据无效'));
        } catch { reject(new Error('账号服务响应异常')); }
      });
    });
    request.on('timeout', () => request.destroy(new Error('账号服务响应超时')));
    request.on('error', reject);
    request.end(body);
  });
}
function bridgeAccount(profile) {
  const id = crypto.createHash('sha256').update(String(profile.userId)).digest().readUInt32BE(0) % 1000000000 + 1;
  return {
    id, username: profile.account, name: profile.username,
    role: ['teacher', 'super_admin'].includes(profile.role) ? 'teacher' : 'student',
    _bridge: true
  };
}
function issueLegacySession(account) {
  const token = crypto.randomBytes(32).toString('hex');
  legacySessions.set(token, { account, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
  if (legacySessions.size > 1000) {
    for (const [key, value] of legacySessions) {
      if (value.expiresAt < Date.now()) legacySessions.delete(key);
    }
  }
  return token;
}

/* ---------------- WebSocket ---------------- */
const wss = new WebSocketServer({ server, maxPayload: 8192 });

wss.on('connection', (ws, req) => {
  ws.isAlive = true;
  ws.authFailures = 0;
  ws.authBlockedUntil = 0;
  ws.pendingAccountId = null;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const me = clients.get(ws);

    if ((msg.type === 'legacy-ticket' || msg.type === 'legacy-resume') && !me) {
      if (ws.authBusy) return;
      ws.authBusy = true;
      try {
        let account;
        if (msg.type === 'legacy-resume') {
          const saved = legacySessions.get(String(msg.token || ''));
          if (!saved || saved.expiresAt < Date.now()) throw new Error('经典游戏会话已过期，请重新打开');
          account = saved.account;
        } else {
          account = bridgeAccount(await verifyBridgeTicket(msg.ticket));
        }
        ws.legacySessionToken = issueLegacySession(account);
        completeJoin(ws, req, account);
      } catch (err) {
        sendTo(ws, { type: 'join-error', text: err.message || '登录票据无效，请重新打开游戏' });
      } finally {
        ws.authBusy = false;
      }
      return;
    }

    // ---- 独立测试账号登录；云端只接受新版聊天室票据 ----
    if (msg.type === 'join') {
      if (process.env.CHAT_CLOUD_MODE === '1') {
        sendTo(ws, { type: 'join-error', text: '请从新版聊天室的游戏栏进入经典游戏' });
        return;
      }
      if (me || ws.authBusy) return;
      if (Date.now() < ws.authBlockedUntil) {
        sendTo(ws, { type: 'join-error', text: '尝试次数过多，请 30 秒后再试' });
        return;
      }
      ws.authBusy = true;
      try {
        const account = await accountStore.authenticate(msg.username, msg.password);
        if (!account) {
          ws.authFailures++;
          if (ws.authFailures >= 5) {
            ws.authFailures = 0;
            ws.authBlockedUntil = Date.now() + 30000;
          }
          sendTo(ws, { type: 'join-error', text: '账号或密码不正确' });
          return;
        }
        ws.authFailures = 0;
        if (msg.entry === 'teacher' && account.role !== 'teacher') {
          sendTo(ws, { type: 'join-error', text: '该账号不是教师账号，请返回学生端登录' });
          return;
        }
        if (msg.entry === 'student' && account.role !== 'student') {
          sendTo(ws, { type: 'join-error', text: '教师账号请从教师端入口登录' });
          return;
        }
        ws.pendingAccountId = account.id;
        if (account.mustChange) {
          sendTo(ws, { type: 'password-change-required', username: account.username, name: account.name });
          return;
        }
        completeJoin(ws, req, account);
      } catch (err) {
        console.error('登录验证失败：', err.message);
        sendTo(ws, { type: 'join-error', text: '登录服务暂时不可用，请稍后重试' });
      } finally {
        ws.authBusy = false;
      }
      return;
    }

    // ---- 初始密码验证成功后，必须先改成新密码才能进入 ----
    if (msg.type === 'change-password') {
      if (me) return;
      const account = accountStore.byId(ws.pendingAccountId);
      if (!account) {
        sendTo(ws, { type: 'password-change-error', text: '登录状态已失效，请重新登录' });
        return;
      }
      try {
        const updated = await accountStore.setPassword(account.id, msg.newPassword);
        ws.pendingAccountId = null;
        completeJoin(ws, req, updated);
      } catch (err) {
        sendTo(ws, { type: 'password-change-error', text: err.message });
      }
      return;
    }

    if (!me) return; // 未完成登录和首次改密时不允许任何聊天或游戏操作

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

    /* ================= 混乱大枪战 操作 ================= */

    // ---- 进入游戏 ----
    if (msg.type === 'gun-join') {
      if (gunPlayers.has(me.id)) {
        sendTo(ws, { type: 'gun-joined', selfId: me.id, arena: { w: GUN_W, h: GUN_H }, platforms: GUN_PLATFORMS });
        return;
      }
      if (!gamesEnabled && me.role !== 'teacher') {
        sendTo(ws, { type: 'gun-end' });
        sendTo(ws, { type: 'notice', text: '🚫 老师已关闭游戏功能，认真听课哦' });
        return;
      }
      const p = {
        ws, id: me.id, name: me.name, color: me.color, role: me.role,
        x: 0, y: 0, vx: 0, vy: 0, dir: Math.random() < 0.5 ? -1 : 1, aim: null,
        l: false, r: false, fire: false, down: false,
        jumps: 2, onGround: false,
        weapon: 'pistol', ammo: null, nextShot: 0,
        hp: GUN_MAX_HP, lives: 3, eliminated: false,
        kills: 0, deaths: 0,
        protectUntil: 0, saberUntil: 0, saberHits: new Set(),
        lastHitBy: null, lastHitAt: 0, lastHurtAt: 0
      };
      gunSpawn(p);
      gunPlayers.set(me.id, p);
      sendTo(ws, { type: 'gun-joined', selfId: me.id, arena: { w: GUN_W, h: GUN_H }, platforms: GUN_PLATFORMS });
      broadcast({ type: 'system', text: `${me.name} 进入了混乱大枪战 🔫`, ts: Date.now() });
      return;
    }

    // ---- 移动 / 开火状态输入（aim 为鼠标瞄准弧度，触屏可不传）----
    if (msg.type === 'gun-input') {
      const p = gunPlayers.get(me.id);
      if (!p || p.eliminated) return;
      p.l = !!msg.l; p.r = !!msg.r;
      p.fire = !!msg.fire; p.down = !!msg.down;
      if (typeof msg.aim === 'number' && isFinite(msg.aim)) {
        p.aim = Math.max(-Math.PI, Math.min(Math.PI, msg.aim));
        p.dir = Math.cos(p.aim) >= 0 ? 1 : -1; // 朝向跟随瞄准
      } else {
        p.aim = null;
      }
      return;
    }

    // ---- 跳跃（支持二段跳）----
    if (msg.type === 'gun-jump') {
      const p = gunPlayers.get(me.id);
      if (!p || p.eliminated || p.jumps <= 0) return;
      p.vy = -GUN_JUMP;
      p.jumps--;
      p.onGround = false;
      return;
    }

    // 武器只能通过捡武器箱获得，不接受客户端直接切换

    // ---- 离开游戏 ----
    if (msg.type === 'gun-leave') {
      gunPlayers.delete(me.id);
      return;
    }

    // ---- 全屏特效（彩带 / 彩虹 / 点赞 / 火箭）----
    if (msg.type === 'effect') {
      const effect = clip(msg.effect, 20);
      if (!['confetti', 'rainbow', 'like', 'rocket'].includes(effect)) return;
      broadcast({ type: 'effect', effect, from: { id: me.id, name: me.name } });
      return;
    }

    /* ================= 教师端学生账号管理 ================= */
    if (['student-add', 'student-edit', 'student-reset', 'student-delete'].includes(msg.type)) {
      if (me.role !== 'teacher') {
        sendTo(ws, { type: 'notice', text: '⚠️ 只有老师可以管理学生账号' });
        return;
      }
      try {
        let text = '';
        if (msg.type === 'student-add') {
          const student = await accountStore.createStudent(msg.username, msg.name);
          text = `已添加学生「${student.name}」，初始密码为 ${DEFAULT_PASSWORD}`;
        } else if (msg.type === 'student-edit') {
          const student = accountStore.updateStudent(msg.userId, msg.username, msg.name);
          const targetWs = findWsByUserId(student.id);
          const online = targetWs && clients.get(targetWs);
          if (online) {
            online.username = student.username;
            online.name = student.name;
            sendTo(targetWs, { type: 'account-profile', username: student.username, name: student.name });
          }
          const ball = ballPlayers.get(student.id); if (ball) ball.name = student.name;
          const gun = gunPlayers.get(student.id); if (gun) gun.name = student.name;
          broadcastUsers();
          text = `已保存学生「${student.name}」的账号资料`;
        } else if (msg.type === 'student-reset') {
          const student = await accountStore.resetStudentPassword(msg.userId);
          closeAccountSession(student.id, '教师已重置密码，请使用初始密码重新登录');
          text = `已将「${student.name}」的密码重置为 ${DEFAULT_PASSWORD}，下次登录需改密`;
        } else if (msg.type === 'student-delete') {
          const student = accountStore.deleteStudent(msg.userId);
          closeAccountSession(student.id, '教师已删除该学生账号');
          text = `已删除学生「${student.name}」`;
        }
        broadcastStudents();
        sendTo(ws, { type: 'account-action', action: msg.type, text });
      } catch (err) {
        sendTo(ws, { type: 'notice', text: `⚠️ ${err.message}` });
      }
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
    ws.pendingAccountId = null;
    const me = clients.get(ws);
    if (!me) return;
    clients.delete(ws);
    ballPlayers.delete(me.id);
    gunPlayers.delete(me.id);
    broadcastUsers();
    broadcastStudents();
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
  clearInterval(gunTick);
  clearInterval(gunSnapTimer);
});

server.listen(PORT, process.env.CHAT_BIND_HOST || '0.0.0.0', () => {
  console.log(`经典游戏服务已启动：127.0.0.1:${PORT}（球球大作战、混乱大枪战）`);
});

module.exports = { server, wss };
