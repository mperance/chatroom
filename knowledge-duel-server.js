/* 《脑力守护者：知识卡牌对决》零依赖局域网 HTTP + WebSocket 1v1 联机服务器
 * 运行方式：node lan-server.js（默认端口 3088，可通过环境变量 PORT 修改）
 * 支持同一 Wi-Fi / 局域网内电脑、平板、手机浏览器直接访问并跨设备 1v1 联机对战！
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT) || 3088;
const STATIC_ROOT = path.join(__dirname, 'knowledge-duel');
const CHATROOM_URL = String(process.env.CHATROOM_URL || 'https://777easyrent.cn').replace(/\/+$/, '');
const PUBLIC_CHATROOM_URL = String(process.env.PUBLIC_CHATROOM_URL || '').replace(/\/+$/, '');
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 128 * 1024; // 128 KB 单包安全上限
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function getDisplayChatroomUrl(req) {
  if (PUBLIC_CHATROOM_URL) return PUBLIC_CHATROOM_URL;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(CHATROOM_URL) && req && req.headers && req.headers.host) {
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    return `${proto}://${req.headers.host}`;
  }
  return CHATROOM_URL;
}

function getForwardedClientIp(req) {
  const xff = String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  if (xff) return xff;
  const xri = String((req && req.headers && req.headers['x-real-ip']) || '').trim();
  if (xri) return xri;
  const raw = String((req && req.socket && req.socket.remoteAddress) || '').trim();
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

// 服务器端已验证的聊天室会话表（防止前端伪造老师权限）
const authSessions = new Map(); // kdToken -> { user, createdAt, expiresAt }
let teacherLocked = false;

function isLoopbackRemote(req) {
  const raw = String((req && req.socket && req.socket.remoteAddress) || '').trim();
  return raw === '127.0.0.1' || raw === '::1' || raw === '::ffff:127.0.0.1';
}

function setTeacherLockState(locked) {
  const next = !!locked;
  teacherLocked = next;
  if (next) {
    // 立即终止并清空所有进行中的 1v1 联机房间
    for (const [code, r] of Array.from(rooms.entries())) {
      rooms.delete(code);
      if (r.host) {
        r.host.roomCode = null;
        sendJson(r.host, { type: 'room_closed', roomCode: code, reason: '老师已暂停《知识大乱斗》' });
      }
      if (r.guest) {
        r.guest.roomCode = null;
        sendJson(r.guest, { type: 'room_closed', roomCode: code, reason: '老师已暂停《知识大乱斗》' });
      }
    }
  }
  for (const c of clients) {
    if (!c.closed) {
      sendJson(c, {
        type: 'teacher_locked',
        locked: next,
        message: next ? '老师已暂停《知识大乱斗》' : '老师已重新开放《知识大乱斗》'
      });
    }
  }
}

function sendJsonRes(res, statusCode, obj) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function readJsonBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) {
        req.destroy();
        reject(new Error('请求体过大'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_e) {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function extractKdToken(req) {
  const auth = String(req.headers.authorization || '');
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return String(req.headers['x-kd-token'] || '').trim();
}

function getVerifiedSession(token) {
  if (!token) return null;
  const sess = authSessions.get(token);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    authSessions.delete(token);
    return null;
  }
  return sess;
}

function callChatroomApi(apiPath, method, options = {}) {
  return new Promise((resolve, reject) => {
    let targetUrl;
    try {
      targetUrl = new URL(`${CHATROOM_URL}${apiPath}`);
    } catch (_e) {
      reject(new Error('聊天室认证地址配置无效'));
      return;
    }
    const payload = options.body !== undefined ? JSON.stringify(options.body) : '';
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'KnowledgeDuel-Auth-Bridge/4.0'
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (options.bearerToken) {
      headers.Authorization = `Bearer ${options.bearerToken}`;
    }
    if (options.forwardedFor) {
      headers['X-Forwarded-For'] = options.forwardedFor;
    }

    const lib = targetUrl.protocol === 'https:' ? https : http;
    const req = lib.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: method || 'GET',
        headers,
        timeout: 10000
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch (_e) {}
          resolve({ status: res.statusCode || 500, json, text });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('连接聊天室服务器超时，请检查网络连接'));
    });
    req.on('error', (err) => {
      reject(new Error(`无法连接聊天室服务器 (${CHATROOM_URL})：${err.message}`));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function verifyWithChatroomServer(account, password, forwardedFor) {
  // 优先调用非踢出式 /api/auth/verify，避免打断用户在云课堂标签页的实时连接
  const verifyRes = await callChatroomApi('/api/auth/verify', 'POST', {
    body: { account, password },
    forwardedFor
  });
  if (verifyRes.status !== 404) return verifyRes;
  // 兼容旧版尚未部署 /api/auth/verify 的聊天室服务端
  return callChatroomApi('/api/auth/login', 'POST', {
    body: { account, password },
    forwardedFor
  });
}

function verifyChatroomSessionToken(chatSessionToken, forwardedFor) {
  return callChatroomApi('/api/auth/me', 'GET', {
    bearerToken: chatSessionToken,
    forwardedFor
  });
}

function createVerifiedKdSession(self, fallbackAccount, displayChatroomUrl, source) {
  const role = String(self.role || 'student');
  const isTeacher = role === 'teacher' || role === 'super_admin' || self.isAdmin === true || self.isSuperAdmin === true;
  const verifiedUser = {
    userId: String(self.userId || self.account || fallbackAccount || 'user'),
    account: String(self.account || fallbackAccount || ''),
    username: String(self.username || self.account || fallbackAccount || '同学').slice(0, 16),
    name: String(self.username || self.account || fallbackAccount || '同学').slice(0, 16),
    role,
    isAdmin: isTeacher,
    isSuperAdmin: role === 'super_admin' || self.isSuperAdmin === true,
    isTeacher,
    source: source || 'chatroom-server',
    chatroomUrl: displayChatroomUrl
  };

  const kdToken = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  authSessions.set(kdToken, {
    user: verifiedUser,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS
  });
  return { token: kdToken, user: verifiedUser };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

// ===== 轻量 RFC6455 WebSocket 编解码 =====
function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function sendJson(client, obj) {
  if (!client || client.closed || !client.socket || client.socket.destroyed) return;
  try {
    const buf = Buffer.from(JSON.stringify(obj), 'utf8');
    client.socket.write(encodeWsFrame(0x1, buf));
  } catch (_e) {}
}

function sendPong(client, payloadBuf) {
  if (!client || client.closed || !client.socket || client.socket.destroyed) return;
  try {
    client.socket.write(encodeWsFrame(0xA, payloadBuf || Buffer.alloc(0)));
  } catch (_e) {}
}

// ===== 房间管理 =====
const rooms = new Map(); // code -> { code, host, guest, hostName, started, createdAt }
const clients = new Set();

function listPublicRooms() {
  const out = [];
  rooms.forEach((r) => {
    out.push({
      code: r.code,
      hostName: r.hostName,
      players: (r.host ? 1 : 0) + (r.guest ? 1 : 0),
      maxPlayers: 2,
      started: !!r.started
    });
  });
  return out;
}

function detachClientFromRoom(client, reason) {
  if (!client || !client.roomCode) return;
  const code = client.roomCode;
  client.roomCode = null;
  const r = rooms.get(code);
  if (!r) return;

  if (r.host === client) {
    if (r.guest) {
      r.guest.roomCode = null;
      sendJson(r.guest, { type: 'room_closed', roomCode: code, reason: reason || '房主已离开，房间关闭' });
    }
    rooms.delete(code);
    return;
  }

  if (r.guest === client) {
    r.guest = null;
    if (r.host) {
      sendJson(r.host, {
        type: 'net_in',
        channel: 'action',
        roomCode: code,
        payload: { kind: 'leave', senderId: client.clientId }
      });
    }
  }
}

function handleWsMessage(client, rawText) {
  let msg = null;
  try { msg = JSON.parse(rawText); } catch (_e) { return; }
  if (!msg || typeof msg !== 'object') return;

  const type = String(msg.type || '');
  if (type === 'hello') {
    client.clientId = String(msg.clientId || client.id).slice(0, 48);
    client.name = String(msg.name || '同学').slice(0, 16);
    return;
  }

  if (type === 'list_rooms') {
    sendJson(client, { type: 'room_list', requestId: msg.requestId, rooms: teacherLocked ? [] : listPublicRooms() });
    return;
  }

  if (type === 'join_room') {
    if (teacherLocked) {
      sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: false, error: '老师已暂停《知识大乱斗》' });
      sendJson(client, { type: 'teacher_locked', locked: true, message: '老师已暂停《知识大乱斗》' });
      return;
    }
    const code = String(msg.roomCode || '').trim();
    if (!/^\d{4,6}$/.test(code)) {
      sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: false, error: '房间号必须是 4-6 位数字' });
      return;
    }

    detachClientFromRoom(client, '切换房间');

    if (msg.create) {
      if (rooms.has(code)) {
        sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: false, error: '该房号已存在，请重试' });
        return;
      }
      const hostName = String(msg.hostName || client.name || '房主').slice(0, 16);
      client.name = hostName;
      client.roomCode = code;
      rooms.set(code, {
        code,
        host: client,
        guest: null,
        hostName,
        started: false,
        createdAt: Date.now()
      });
      sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: true, isHost: true });
      return;
    }

    const r = rooms.get(code);
    if (!r) {
      sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: false, error: `未找到房间 #${code}` });
      return;
    }
    if (r.started) {
      sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: false, error: '该房间已开始对战' });
      return;
    }
    if (r.guest && r.guest !== client) {
      sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: false, error: '房间已满（2/2 人）' });
      return;
    }

    client.name = String(msg.name || client.name || '挑战者').slice(0, 16);
    client.roomCode = code;
    r.guest = client;
    sendJson(client, { type: 'join_ack', requestId: msg.requestId, ok: true, isHost: false });
    return;
  }

  if (type === 'leave_room') {
    detachClientFromRoom(client, '房主主动离开房间');
    return;
  }

  if (type === 'INTERRUPT') {
    if (teacherLocked) {
      sendJson(client, { type: 'teacher_locked', locked: true, message: '老师已暂停《知识大乱斗》' });
      return;
    }
    const code = String(msg.roomCode || client.roomCode || '').trim();
    const r = rooms.get(code);
    if (r && r.guest === client && r.host) {
      sendJson(r.host, {
        type: 'net_in',
        channel: 'action',
        roomCode: code,
        payload: {
          kind: 'INTERRUPT',
          senderId: msg.senderId || client.clientId,
          answerVal: msg.answerVal,
          questionSeq: msg.questionSeq
        }
      });
    }
    return;
  }

  if (type === 'net_out') {
    if (teacherLocked) {
      sendJson(client, { type: 'teacher_locked', locked: true, message: '老师已暂停《知识大乱斗》' });
      return;
    }
    const code = String(msg.roomCode || client.roomCode || '').trim();
    const r = rooms.get(code);
    if (!r) return;

    if (msg.channel === 'state' && r.host === client) {
      if (msg.summary) {
        if (typeof msg.summary.hostName === 'string') r.hostName = msg.summary.hostName.slice(0, 16);
        r.started = !!msg.summary.started;
      }
      if (r.guest) {
        sendJson(r.guest, {
          type: 'net_in',
          channel: 'state',
          roomCode: code,
          version: msg.version,
          payload: msg.payload
        });
      }
      return;
    }

    if (msg.channel === 'action' && r.guest === client) {
      if (r.host) {
        sendJson(r.host, {
          type: 'net_in',
          channel: 'action',
          roomCode: code,
          payload: msg.payload
        });
      }
    }
  }
}

function attachWsClient(socket) {
  const client = {
    id: `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    clientId: '',
    name: '同学',
    socket,
    roomCode: null,
    closed: false,
    buf: Buffer.alloc(0),
    fragChunks: [],
    fragOpcode: 0
  };
  clients.add(client);
  if (teacherLocked) {
    sendJson(client, { type: 'teacher_locked', locked: true, message: '老师已暂停《知识大乱斗》' });
  }

  function cleanup() {
    if (client.closed) return;
    client.closed = true;
    clients.delete(client);
    detachClientFromRoom(client, '连接断开');
    try { socket.destroy(); } catch (_e) {}
  }

  socket.on('data', (chunk) => {
    if (client.closed) return;
    client.buf = Buffer.concat([client.buf, chunk]);
    if (client.buf.length > MAX_PAYLOAD_BYTES * 2) {
      cleanup();
      return;
    }

    while (client.buf.length >= 2) {
      const b0 = client.buf[0];
      const b1 = client.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (client.buf.length < 4) return;
        payloadLen = client.buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (client.buf.length < 10) return;
        const big = client.buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_PAYLOAD_BYTES)) { cleanup(); return; }
        payloadLen = Number(big);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) { cleanup(); return; }
      const totalNeed = offset + (masked ? 4 : 0) + payloadLen;
      if (client.buf.length < totalNeed) return;

      let maskKey = null;
      if (masked) {
        maskKey = client.buf.subarray(offset, offset + 4);
        offset += 4;
      }
      const payload = Buffer.from(client.buf.subarray(offset, offset + payloadLen));
      client.buf = client.buf.subarray(offset + payloadLen);

      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i += 1) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x8) { // Close
        cleanup();
        return;
      }
      if (opcode === 0x9) { // Ping
        sendPong(client, payload);
        continue;
      }
      if (opcode === 0xA) { // Pong
        continue;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        client.fragOpcode = opcode;
        client.fragChunks = [payload];
      } else if (opcode === 0x0) {
        client.fragChunks.push(payload);
      }

      if (fin && client.fragOpcode === 0x1) {
        const full = Buffer.concat(client.fragChunks);
        client.fragChunks = [];
        client.fragOpcode = 0;
        if (full.length <= MAX_PAYLOAD_BYTES) {
          handleWsMessage(client, full.toString('utf8'));
        }
      }
    }
  });

  socket.on('close', cleanup);
  socket.on('error', cleanup);
}

// ===== HTTP 静态资源服务 + 聊天室账号认证代理 + 健康检查 =====
const server = http.createServer(async (req, res) => {
  const rawUrlPath = (req.url || '/').split('?')[0];
  const urlPath = rawUrlPath.startsWith('/knowledge-duel/')
    ? rawUrlPath.slice('/knowledge-duel'.length)
    : (rawUrlPath === '/knowledge-duel' ? '/' : rawUrlPath);
  const displayChatroomUrl = getDisplayChatroomUrl(req);

  if (urlPath === '/health') {
    sendJsonRes(res, 200, {
      ok: true,
      game: 'knowledge-duel',
      chatroomUrl: displayChatroomUrl,
      teacherLocked,
      rooms: rooms.size,
      clients: clients.size,
      activeSessions: authSessions.size
    });
    return;
  }

  if (urlPath === '/internal/game-lock' && req.method === 'POST') {
    if (!isLoopbackRemote(req)) {
      sendJsonRes(res, 403, { ok: false, error: 'FORBIDDEN' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      setTeacherLockState(!!body.locked);
      sendJsonRes(res, 200, { ok: true, locked: teacherLocked, rooms: rooms.size, clients: clients.size });
    } catch (err) {
      sendJsonRes(res, 400, { ok: false, error: err.message || 'INVALID_BODY' });
    }
    return;
  }

  if (urlPath === '/api/chatroom/config' && req.method === 'GET') {
    sendJsonRes(res, 200, { ok: true, chatroomUrl: displayChatroomUrl, authRequired: true });
    return;
  }

  if (urlPath === '/api/chatroom/session' && req.method === 'GET') {
    const token = extractKdToken(req);
    const sess = getVerifiedSession(token);
    if (!sess) {
      sendJsonRes(res, 401, { ok: false, error: '未登录或会话已过期，请登录聊天室账号' });
      return;
    }
    sendJsonRes(res, 200, { ok: true, user: sess.user, chatroomUrl: displayChatroomUrl });
    return;
  }

  if (urlPath === '/api/chatroom/logout' && req.method === 'POST') {
    const token = extractKdToken(req);
    if (token) authSessions.delete(token);
    sendJsonRes(res, 200, { ok: true });
    return;
  }

  if (urlPath === '/api/chatroom/sso' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const chatToken = String(body.chatSessionToken || extractKdToken(req) || '').trim();
      if (!chatToken) {
        sendJsonRes(res, 400, { ok: false, error: '缺少云课堂会话令牌' });
        return;
      }
      const upstream = await verifyChatroomSessionToken(chatToken, getForwardedClientIp(req));
      const data = upstream.json;
      if (upstream.status !== 200 || !data || data.status !== 'ok' || !data.self) {
        sendJsonRes(res, 401, {
          ok: false,
          code: (data && data.code) || 'SSO_UNAUTHORIZED',
          error: (data && data.message) || '云课堂登录态已过期，请重新登录'
        });
        return;
      }
      const issued = createVerifiedKdSession(data.self, '', displayChatroomUrl, 'chatroom-sso');
      sendJsonRes(res, 200, { ok: true, token: issued.token, user: issued.user });
    } catch (err) {
      sendJsonRes(res, 502, { ok: false, error: err.message || '云课堂认证服务暂不可用' });
    }
    return;
  }

  if (urlPath === '/api/chatroom/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const account = String(body.account || '').trim();
      const password = String(body.password || '');
      if (!account || !password) {
        sendJsonRes(res, 400, { ok: false, error: '请输入聊天室账号和密码' });
        return;
      }

      const upstream = await verifyWithChatroomServer(account, password, getForwardedClientIp(req));
      const data = upstream.json;
      if (upstream.status !== 200 || !data || data.status !== 'ok' || !data.self) {
        const msg = (data && data.message) || `聊天室账号校验失败（HTTP ${upstream.status}）`;
        sendJsonRes(res, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 401, {
          ok: false,
          code: (data && data.code) || 'AUTH_FAILED',
          error: msg
        });
        return;
      }

      const issued = createVerifiedKdSession(data.self, account, displayChatroomUrl, 'chatroom-server');
      sendJsonRes(res, 200, { ok: true, token: issued.token, user: issued.user });
    } catch (err) {
      sendJsonRes(res, 502, { ok: false, error: err.message || '聊天室认证服务暂不可用' });
    }
    return;
  }

  let rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
  const full = path.resolve(STATIC_ROOT, rel);
  if (!full.startsWith(STATIC_ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = path.extname(full).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  };
  res.writeHead(200, headers);
  fs.createReadStream(full).pipe(res);
});

server.on('upgrade', (req, socket) => {
  const urlPath = (req.url || '').split('?')[0];
  const key = req.headers['sec-websocket-key'];
  if ((urlPath !== '/ws' && urlPath !== '/knowledge-duel/ws') || !key) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  attachWsClient(socket);
});

// 定期清理超时空房与过期会话
setInterval(() => {
  const now = Date.now();
  rooms.forEach((r, code) => {
    if (!r.host || r.host.closed || now - r.createdAt > 6 * 3600 * 1000) {
      rooms.delete(code);
    }
  });
  authSessions.forEach((s, tok) => {
    if (now > s.expiresAt) authSessions.delete(tok);
  });
}, 60000);

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((info) => {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
        ips.push({ name, ip: info.address });
      }
    });
  });
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('======================================================');
  console.log('  《脑力守护者：知识卡牌对决》局域网联机服务器已启动！');
  console.log(`  本机访问：http://127.0.0.1:${PORT}/`);
  getLanIps().forEach(({ name, ip }) => {
    console.log(`  局域网访问 (${name})：http://${ip}:${PORT}/`);
  });
  console.log(`  聊天室账号认证对接：${CHATROOM_URL}`);
  console.log('======================================================');
});
