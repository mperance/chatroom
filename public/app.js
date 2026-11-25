/* ===== 穹狼 · 局域网聊天室 前端逻辑 ===== */
(() => {
  'use strict';

  /* ---------- DOM ---------- */
  const $ = (id) => document.getElementById(id);
  const joinMask = $('joinMask'), joinName = $('joinName'), joinPwd = $('joinPwd'), joinBtn = $('joinBtn'), joinStatus = $('joinStatus');
  const roomListEl = $('roomList'), userListEl = $('userList'), onlineCountEl = $('onlineCount');
  const messagesEl = $('messages'), input = $('input'), sendBtn = $('sendBtn'), counter = $('counter');
  const chatTitle = $('chatTitle'), chatSub = $('chatSub');
  const connPill = $('connPill'), toastEl = $('toast'), fxLayer = $('fxLayer');
  const emojiPanel = $('emojiPanel'), composer = $('composer');

  /* ---------- 状态 ---------- */
  let ws = null;
  let me = null;
  let rooms = [];
  let users = [];
  let gamesEnabled = true;
  // 当前频道：{ kind: 'room', id } 或 { kind: 'dm', userId, name }
  let current = { kind: 'room', id: 'hall' };
  const dmPeers = new Map(); // userId -> [msg]
  const roomMsgs = { hall: [], study: [] }; // 客户端房间消息缓存
  let reconnectTimer = null;

  const EMOJIS = '😀 😁 😂 🤣 😃 😄 😅 😆 😉 😊 😋 😎 😍 😘 🥰 😜 🤪 🤔 🤨 😴 😷 🤯 🥳 😤 😭 😱 🙃 🙂 🙌 👍 👎 👏 🙏 💪 🤝 ✌️ 👌 🔮 🔫 🎨 🚀 🌈 🎉 ❤️ 💔 ⭐ 🔥 💯 ✅ ❓ ❗ 🌹 🍉 🍔 ⚽ 🏀 🎮 📚 ✏️ 💡 🎁'.split(' ');
  const GAME_ICONS = { '球球大作战': '🔮', '平台枪战': '🔫', '你画我猜': '🎨' };
  const BALL_GAME = '球球大作战';

  const isTeacher = () => me && me.role === 'teacher';

  /* ---------- 工具 ---------- */
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }
  const fmtTime = (ts) => {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const avatarChar = (name) => (name || '?').trim().charAt(0).toUpperCase();
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- 对游戏模块暴露的接口 ---------- */
  window.__chat = {
    send: (payload) => send(payload),
    toast,
    isTeacher,
    gamesEnabled: () => gamesEnabled,
    me: () => me
  };

  /* ---------- WebSocket ---------- */
  function connect(name, password) {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'join', name, password: password || '' }));
    };
    ws.onmessage = (ev) => {
      let data;
      try { data = JSON.parse(ev.data); } catch { return; }
      handleMessage(data);
    };
    ws.onclose = () => {
      setConn(false);
      if (me && !me._kicked) {
        joinStatus.textContent = '连接已断开，正在重连…';
        joinMask.classList.remove('hidden');
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => connect(me.name, me._pwd), 1500);
      } else if (!me) {
        joinBtn.disabled = false;
      }
    };
    ws.onerror = () => { ws.close(); };
  }

  function setConn(online) {
    connPill.classList.toggle('off', !online);
    connPill.innerHTML = online ? '<i class="dot"></i>在线' : '<i class="dot"></i>离线';
  }

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  /* ---------- 消息处理 ---------- */
  function handleMessage(data) {
    // 游戏相关消息转给球球大作战模块
    if (window.BallGame && (data.type.startsWith('game-') || data.type === 'games-state')) {
      BallGame.onMessage(data);
    }

    switch (data.type) {
      case 'join-error':
        joinStatus.textContent = data.text || '加入失败';
        joinBtn.disabled = false;
        break;

      case 'welcome':
        me = data.me;
        me._pwd = joinPwd.value; // 断线重连用
        rooms = data.rooms;
        users = data.users;
        gamesEnabled = data.gamesEnabled;
        $('meName').textContent = me.name + (isTeacher() ? '（老师）' : '');
        $('meAvatar').textContent = avatarChar(me.name);
        $('meAvatar').style.background = me.color;
        $('addrUrl').textContent = data.address.replace(/^https?:\/\//, '');
        $('addrUrlTop').textContent = data.address.replace(/^https?:\/\//, '');
        joinMask.classList.add('hidden');
        setConn(true);
        Object.keys(data.history || {}).forEach(rid => { roomMsgs[rid] = data.history[rid]; });
        renderRooms();
        renderUsers();
        renderGameState();
        renderTeacherToggle();
        reloadMessages();
        updateHeader();
        input.focus();
        // 断线重连后自动回到游戏
        if (window.BallGame && BallGame.isOpen()) BallGame.rejoin();
        break;

      case 'users':
        users = data.users;
        renderUsers();
        updateHeader();
        break;

      case 'chat':
        // 私聊：存入私聊缓存，若不在当前私聊窗口则提示
        if (data.msg.to) {
          const peerId = data.msg.from.id === me.id ? data.msg.to : data.msg.from.id;
          if (!dmPeers.has(peerId)) dmPeers.set(peerId, []);
          dmPeers.get(peerId).push(data.msg);
          if (current.kind === 'dm' && current.userId === peerId) {
            appendMessage(data.msg);
          } else if (data.msg.from.id !== me.id) {
            toast(`💌 ${data.msg.from.name} 给你发来私聊`);
          }
          break;
        }
        if (roomMsgs[data.msg.room]) roomMsgs[data.msg.room].push(data.msg);
        if (current.kind === 'room' && data.msg.room === current.id) {
          appendMessage(data.msg);
        }
        break;

      case 'game-invite':
        if (current.kind === 'room' && data.room === current.id) {
          appendGameInvite(data);
        }
        break;

      case 'system':
        if (current.kind === 'room') appendSystem(data.text, data.ts);
        break;

      case 'effect':
        playEffect(data.effect);
        if (current.kind === 'room') {
          const names = { confetti: '彩带', rainbow: '彩虹', like: '点赞', rocket: '火箭' };
          appendSystem(`${data.from.name} 放了一波「${names[data.effect] || data.effect}」`, Date.now());
        }
        break;

      case 'notice':
        toast(data.text);
        break;

      case 'muted':
        composer.classList.toggle('muted', data.muted);
        toast(data.muted ? '🔇 你已被老师禁言' : '🔊 老师已解除你的禁言');
        break;

      case 'games-state':
        gamesEnabled = data.enabled;
        renderGameState();
        renderTeacherToggle();
        break;

      case 'kicked':
        me._kicked = true;
        joinStatus.textContent = '你已被老师移出聊天室';
        joinBtn.disabled = false;
        joinMask.classList.remove('hidden');
        break;
    }
  }

  /* ---------- 渲染 ---------- */
  function renderRooms() {
    roomListEl.innerHTML = '';
    rooms.forEach(r => {
      const btn = document.createElement('button');
      btn.className = 'side-item' + (current.kind === 'room' && current.id === r.id ? ' active' : '');
      btn.innerHTML = `<i>#</i><div class="side-item-text"><b>${r.name}</b><span>${r.desc}</span></div>`;
      btn.onclick = () => {
        current = { kind: 'room', id: r.id };
        renderRooms(); renderUsers(); reloadMessages(); updateHeader();
      };
      roomListEl.appendChild(btn);
    });
  }

  function renderUsers() {
    onlineCountEl.textContent = `${users.length} 人在线`;
    userListEl.innerHTML = '';
    users.forEach(u => {
      const row = document.createElement('button');
      row.className = 'user-row';
      const isMe = me && u.id === me.id;
      const active = current.kind === 'dm' && current.userId === u.id;
      if (active) row.style.background = 'var(--panel-2)';

      const roleBadge = u.role === 'teacher' ? '<span class="role-badge">老师</span>' : '';
      const mutedBadge = u.muted ? '<span class="muted-badge">🔇 已禁言</span>' : '';
      // 老师可以看到对学生的管理按钮
      const adminBtns = (isTeacher() && u.role !== 'teacher') ? `
        <span class="admin-actions">
          <button class="admin-btn" data-act="mute">${u.muted ? '解禁' : '禁言'}</button>
          <button class="admin-btn danger" data-act="kick">下线</button>
        </span>` : '';

      row.innerHTML = `
        <div class="avatar" style="background:${u.color}">${avatarChar(u.name)}</div>
        <div class="user-info">
          <div class="user-name">${escapeHtml(u.name)}${isMe ? '（我）' : ''}${roleBadge}${mutedBadge}</div>
          <div class="user-status"><i class="dot"></i>在线 · ${u.muted ? '禁言中' : '准备就绪'}</div>
        </div>${adminBtns}`;

      // 管理按钮事件（阻止冒泡触发私聊）
      row.querySelectorAll('.admin-btn').forEach(b => {
        b.onclick = (e) => {
          e.stopPropagation();
          if (b.dataset.act === 'mute') {
            send({ type: 'mute', userId: u.id, muted: !u.muted });
            toast(u.muted ? `已请求解除 ${u.name} 的禁言` : `已请求禁言 ${u.name}`);
          } else if (b.dataset.act === 'kick') {
            send({ type: 'kick', userId: u.id });
            toast(`已请求将 ${u.name} 移出聊天室`);
          }
        };
      });

      if (!isMe) {
        row.onclick = () => {
          current = { kind: 'dm', userId: u.id, name: u.name };
          renderRooms(); renderUsers(); reloadMessages(); updateHeader();
        };
      }
      userListEl.appendChild(row);
    });
  }

  function updateHeader() {
    if (current.kind === 'room') {
      const r = rooms.find(x => x.id === current.id);
      chatTitle.textContent = `# ${r ? r.name : ''}`;
      chatSub.textContent = `全员在线 · ${users.length} 人在线 · ${r ? r.desc : ''}`;
    } else {
      chatTitle.textContent = `💌 私聊 · ${current.name}`;
      chatSub.textContent = '私聊消息只有你们两人可见';
    }
  }

  // 老师专属：游戏总开关按钮
  function renderTeacherToggle() {
    let btn = $('gameToggle');
    if (!isTeacher()) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'gameToggle';
      btn.className = 'game-toggle';
      btn.onclick = () => send({ type: 'games', enabled: !gamesEnabled });
      document.querySelector('.chat-actions').prepend(btn);
    }
    btn.classList.toggle('off', !gamesEnabled);
    btn.textContent = gamesEnabled ? '🎮 游戏：已开启' : '🚫 游戏：已禁止';
  }

  // 游戏入口可用状态（学生端受总开关限制）
  function renderGameState() {
    const disabled = !gamesEnabled && !isTeacher();
    document.querySelectorAll('[data-game]').forEach(b => b.classList.toggle('disabled', disabled));
    const rail = $('railGameBtn');
    if (rail) rail.classList.toggle('disabled', disabled);
  }

  function reloadMessages() {
    messagesEl.innerHTML = '';
    if (current.kind === 'dm') {
      (dmPeers.get(current.userId) || []).forEach(m => appendMessage(m, false));
    } else {
      (roomMsgs[current.id] || []).forEach(m => appendMessage(m, false));
    }
    scrollBottom(true);
  }

  function appendMessage(m, scroll = true) {
    const own = me && m.from.id === me.id;
    const div = document.createElement('div');
    div.className = 'msg' + (own ? ' own' : '');
    const privTag = m.to ? '<span class="msg-private-tag">私聊</span>' : '';
    const roleTag = m.from.role === 'teacher' ? '<span class="role-badge">老师</span>' : '';
    div.innerHTML = `
      <div class="avatar" style="background:${m.from.color}">${avatarChar(m.from.name)}</div>
      <div class="msg-body">
        <div class="msg-meta">${privTag}<span class="msg-name" style="color:${m.from.color}">${escapeHtml(m.from.name)}</span>${roleTag}<span>${fmtTime(m.ts)}</span></div>
        <div class="msg-bubble">${escapeHtml(m.text)}</div>
      </div>`;
    messagesEl.appendChild(div);
    if (scroll) scrollBottom();
  }

  function appendGameInvite(d) {
    const div = document.createElement('div');
    div.className = 'msg-game';
    div.innerHTML = `${GAME_ICONS[d.game] || '🎮'} <b>${escapeHtml(d.from.name)}</b> 发起了「${escapeHtml(d.game)}」，想玩的一起！
      <span class="msg-game-time">${fmtTime(d.ts)}</span>`;
    messagesEl.appendChild(div);
    scrollBottom();
  }

  function appendSystem(text, ts) {
    const div = document.createElement('div');
    div.className = 'msg-system';
    div.textContent = `${fmtTime(ts)}  ${text}`;
    messagesEl.appendChild(div);
    scrollBottom();
  }

  function scrollBottom(force) {
    const nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 160;
    if (force || nearBottom) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  /* ---------- 发送 ---------- */
  function sendChat() {
    const text = input.value.trim();
    if (!text) return;
    const payload = { type: 'chat', text };
    if (current.kind === 'dm') payload.to = current.userId;
    else payload.room = current.id;
    send(payload);
    input.value = '';
    counter.textContent = '0 / 500';
    input.style.height = 'auto';
    input.focus();
  }

  sendBtn.onclick = sendChat;
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
  });
  input.addEventListener('input', () => {
    counter.textContent = `${input.value.length} / 500`;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  });

  /* ---------- 表情面板 ---------- */
  EMOJIS.forEach(e => {
    const b = document.createElement('button');
    b.textContent = e;
    b.onclick = () => {
      input.value += e;
      input.dispatchEvent(new Event('input'));
      input.focus();
    };
    emojiPanel.appendChild(b);
  });
  $('emojiBtn').onclick = (e) => { e.stopPropagation(); emojiPanel.classList.toggle('open'); };
  document.addEventListener('click', (e) => {
    if (!emojiPanel.contains(e.target)) emojiPanel.classList.remove('open');
  });

  /* ---------- 特效 ---------- */
  document.querySelectorAll('[data-effect]').forEach(btn => {
    btn.onclick = () => send({ type: 'effect', effect: btn.dataset.effect });
  });

  function playEffect(effect) {
    if (effect === 'confetti') {
      const colors = ['#f44336', '#ff9800', '#ffeb3b', '#4caf50', '#2196f3', '#9c27b0', '#fff'];
      for (let i = 0; i < 80; i++) {
        const c = document.createElement('div');
        c.className = 'fx-confetti';
        c.style.left = Math.random() * 100 + 'vw';
        c.style.background = colors[i % colors.length];
        c.style.animationDuration = (1.8 + Math.random() * 1.6) + 's';
        c.style.animationDelay = Math.random() * 0.5 + 's';
        fxLayer.appendChild(c);
        setTimeout(() => c.remove(), 4200);
      }
    } else if (effect === 'rainbow') {
      const r = document.createElement('div');
      r.className = 'fx-rainbow';
      fxLayer.appendChild(r);
      setTimeout(() => r.remove(), 2500);
    } else if (effect === 'rocket') {
      for (let i = 0; i < 3; i++) {
        const r = document.createElement('div');
        r.className = 'fx-rocket';
        r.textContent = '🚀';
        r.style.left = (25 + i * 22 + Math.random() * 8) + 'vw';
        r.style.animationDelay = (i * 0.22) + 's';
        fxLayer.appendChild(r);
        setTimeout(() => r.remove(), 3400);
      }
    } else if (effect === 'like') {
      const icons = ['👍', '❤️', '👏', '🎉'];
      for (let i = 0; i < 10; i++) {
        const l = document.createElement('div');
        l.className = 'fx-like';
        l.textContent = icons[i % icons.length];
        l.style.left = (55 + Math.random() * 40) + 'vw';
        l.style.animationDelay = (Math.random() * 0.8) + 's';
        fxLayer.appendChild(l);
        setTimeout(() => l.remove(), 3000);
      }
    }
  }

  /* ---------- 游戏入口 ---------- */
  function openGameEntry(game) {
    // 球球大作战是真正的联机游戏：直接打开游戏画面
    if (game === BALL_GAME) {
      if (!gamesEnabled && !isTeacher()) {
        toast('🚫 老师已关闭游戏功能，认真听课哦');
        return;
      }
      if (window.BallGame) BallGame.toggle();
      return;
    }
    // 其余游戏：发送邀请到当前频道
    if (!gamesEnabled && !isTeacher()) {
      toast('🚫 老师已关闭游戏功能，认真听课哦');
      return;
    }
    if (current.kind === 'dm') {
      send({ type: 'chat', to: current.userId, text: `${GAME_ICONS[game] || '🎮'} 邀请你一起玩「${game}」，来吗？` });
      toast('已向对方发出游戏邀请');
    } else {
      send({ type: 'game', game, room: current.id });
    }
  }
  document.querySelectorAll('[data-game]').forEach(btn => {
    btn.onclick = () => openGameEntry(btn.dataset.game);
  });
  $('railGameBtn').onclick = () => openGameEntry(BALL_GAME);

  /* ---------- 复制地址 ---------- */
  function copyAddress() {
    const addr = $('addrUrl').textContent;
    if (!addr || addr === '--') { toast('地址还未获取到'); return; }
    const full = location.protocol + '//' + addr;
    (navigator.clipboard ? navigator.clipboard.writeText(full) : Promise.reject())
      .then(() => toast('✅ 访问地址已复制，发给同学吧'))
      .catch(() => {
        const ta = document.createElement('textarea');
        ta.value = full; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); toast('✅ 访问地址已复制'); }
        catch { toast('复制失败，请手动复制：' + full); }
        ta.remove();
      });
  }
  $('copyAddr').onclick = copyAddress;
  $('copyAddrTop').onclick = copyAddress;

  /* ---------- 敬请期待 ---------- */
  document.querySelectorAll('[data-soon]').forEach(b => {
    b.onclick = () => toast('🚧 该功能即将上线，敬请期待');
  });
  $('helpBtn').onclick = () => toast('点「球球大作战」直接开战；老师凭口令登录后可禁言、踢人、开关游戏');

  /* ---------- 加入 ---------- */
  joinName.value = `同学-${Math.floor(1000 + Math.random() * 9000)}`;
  joinBtn.onclick = () => {
    const name = joinName.value.trim();
    if (!name) { joinStatus.textContent = '请先输入昵称'; return; }
    joinBtn.disabled = true;
    joinStatus.textContent = '正在连接…';
    connect(name, joinPwd.value);
  };
  joinName.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinBtn.onclick(); });
  joinPwd.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinBtn.onclick(); });
  joinName.select();
})();
