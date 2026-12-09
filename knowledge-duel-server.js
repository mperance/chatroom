/* 《脑力守护者：知识卡牌对决》零依赖局域网 HTTP + WebSocket 1v1 联机服务器
 * 运行方式：node lan-server.js（默认端口 3088，可通过环境变量 PORT 修改）
 * 支持同一 Wi-Fi / 局域网内电脑、平板、手机浏览器直接访问并跨设备 1v1 联机对战！
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT) || 3088;
const STATIC_ROOT = path.join(__dirname, 'knowledge-duel');
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 128 * 1024; // 128 KB 单包安全上限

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
    sendJson(client, { type: 'room_list', requestId: msg.requestId, rooms: listPublicRooms() });
    return;
  }

  if (type === 'join_room') {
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

// ===== HTTP 静态资源服务 + 健康检查 =====
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, game: 'knowledge-duel', rooms: rooms.size, clients: clients.size }));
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

// 定期清理超时空房
setInterval(() => {
  const now = Date.now();
  rooms.forEach((r, code) => {
    if (!r.host || r.host.closed || now - r.createdAt > 6 * 3600 * 1000) {
      rooms.delete(code);
    }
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
  console.log('======================================================');
});
