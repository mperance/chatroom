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
  let students = [];
  let gamesEnabled = true;
  // 当前频道：{ kind: 'room', id } 或 { kind: 'dm', userId, name }
  let current = { kind: 'room', id: 'hall' };
  const dmPeers = new Map(); // userId -> [msg]
  const roomMsgs = { hall: [], study: [] }; // 客户端房间消息缓存
  let reconnectTimer = null;

  const EMOJIS = '😀 😁 😂 🤣 😃 😄 😅 😆 😉 😊 😋 😎 😍 😘 🥰 😜 🤪 🤔 🤨 😴 😷 🤯 🥳 😤 😭 😱 🙃 🙂 🙌 👍 👎 👏 🙏 💪 🤝 ✌️ 👌 🔮 🔫 🎨 🚀 🌈 🎉 ❤️ 💔 ⭐ 🔥 💯 ✅ ❓ ❗ 🌹 🍉 🍔 ⚽ 🏀 🎮 📚 ✏️ 💡 🎁'.split(' ');
  const GAME_ICONS = { '球球大作战': '🔮', '混乱大枪战': '🔫', '你画我猜': '🎨' };
  const BALL_GAME = '球球大作战';
  const GUN_GAME = '混乱大枪战';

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
  function connect(username, password, resumeToken) {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    if (ws) {
      const old = ws;
      old.onclose = null; old.onerror = null;
      if (old.readyState === WebSocket.OPEN || old.readyState === WebSocket.CONNECTING) old.close();
    }
    const legacyMode = location.pathname.startsWith('/legacy/');
    ws = new WebSocket(`${proto}://${location.host}${legacyMode ? '/legacy-ws' : ''}`);

    ws.onopen = () => {
      if (legacyMode) {
        const ticket = new URLSearchParams(location.search).get('ticket') || window.__legacyTicket;
        const token = resumeToken || (me && me._legacySession);
        ws.send(JSON.stringify(token ? { type: 'legacy-resume', token } : { type: 'legacy-ticket', ticket }));
      } else {
        ws.send(JSON.stringify({ type: 'join', username, password: password || '', entry: teacherEntry ? 'teacher' : 'student' }));
      }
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
        reconnectTimer = setTimeout(() => legacyMode ? connect(null, null, me._legacySession) : connect(me.username, me._pwd), 1500);
      } else {
        $('pwdMask').hidden = true;
        joinMask.classList.remove('hidden');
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
    // 混乱大枪战消息转给枪战模块
    if (window.GunGame && (data.type.startsWith('gun-') || data.type === 'games-state')) {
      GunGame.onMessage(data);
    }

    switch (data.type) {
      case 'join-error':
        joinStatus.textContent = data.text || '登录失败';
        joinBtn.disabled = false;
        break;

      case 'password-change-required':
        $('pwdMask').hidden = false;
        $('pwdChangeStatus').textContent = '';
        $('newPwd').value = '';
        $('newPwdConfirm').value = '';
        $('changePwdBtn').disabled = false;
        joinStatus.textContent = '';
        $('newPwd').focus();
        break;

      case 'password-change-error':
        $('pwdChangeStatus').textContent = data.text || '修改失败';
        $('changePwdBtn').disabled = false;
        break;

      case 'welcome':
        me = data.me;
        me._pwd = joinPwd.value; // 断线重连用；首次改密成功时这里已是新密码
        me._legacySession = data.legacySession || me._legacySession;
        me._kicked = false;
        rooms = data.rooms;
        users = data.users;
        students = data.students || [];
        gamesEnabled = data.gamesEnabled;
        $('meName').textContent = me.name + (isTeacher() ? '（老师）' : '');
        $('meAvatar').textContent = avatarChar(me.name);
        $('meAvatar').style.background = me.color;
        $('addrUrl').textContent = data.address.replace(/^https?:\/\//, '');
        $('addrUrlTop').textContent = data.address.replace(/^https?:\/\//, '');
        $('pwdMask').hidden = true;
        joinMask.classList.add('hidden');
        joinBtn.disabled = false;
        setConn(true);
        Object.keys(data.history || {}).forEach(rid => { roomMsgs[rid] = data.history[rid]; });
        renderRooms();
        renderUsers();
        renderGameState();
        renderTeacherToggle();
        renderStudents();
        reloadMessages();
        updateHeader();
        input.focus();
        // 断线重连后自动回到游戏
        if (window.BallGame && BallGame.isOpen()) BallGame.rejoin();
        if (window.GunGame && GunGame.isOpen()) GunGame.rejoin();
        if (location.pathname.startsWith('/legacy/')) {
          const requestedGame = new URLSearchParams(location.search).get('game');
          setTimeout(() => {
            if (requestedGame === 'ball') BallGame.enter();
            if (requestedGame === 'gun') GunGame.enter();
          }, 0);
        }
        break;

      case 'account-profile':
        if (me) {
          me.username = data.username;
          me.name = data.name;
          $('meName').textContent = me.name;
          $('meAvatar').textContent = avatarChar(me.name);
        }
        break;

      case 'users':
        users = data.users;
        renderUsers();
        updateHeader();
        break;

      case 'students':
        students = data.students || [];
        renderStudents();
        break;

      case 'account-action':
        toast(data.text);
        if (data.action === 'student-add') {
          $('addStudentUsername').value = '';
          $('addStudentName').value = '';
          $('addStudentUsername').focus();
        }
        if (data.action === 'student-edit') $('studentEditMask').hidden = true;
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
        if (me) me._kicked = true;
        if (window.BallGame && BallGame.isOpen()) BallGame.exit(false);
        if (window.GunGame && GunGame.isOpen()) GunGame.exit(false);
        $('pwdMask').hidden = true;
        $('studentMgrMask').hidden = true;
        $('studentEditMask').hidden = true;
        joinStatus.textContent = data.text || '你已被教师移出聊天室';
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

  // 老师专属：游戏总开关 + 学生账号管理入口
  function renderTeacherToggle() {
    let btn = $('gameToggle');
    $('studentMgrBtn').hidden = !isTeacher();
    if (!isTeacher()) {
      if (btn) btn.remove();
      $('studentMgrMask').hidden = true;
      $('studentEditMask').hidden = true;
      return;
    }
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

  function renderStudents() {
    const list = $('studentList');
    if (!list) return;
    list.innerHTML = '';
    if (!students.length) {
      list.innerHTML = '<div class="student-empty">还没有学生账号，请在上方添加。</div>';
      return;
    }
    students.forEach(s => {
      const row = document.createElement('div');
      row.className = 'student-row';
      const stateClass = s.online ? 'online' : s.mustChange ? 'pending' : '';
      const stateText = s.online ? '● 在线' : s.mustChange ? '待首次改密' : '未在线';
      row.innerHTML = `
        <div class="student-identity"><b>${escapeHtml(s.name)}</b><span>账号：${escapeHtml(s.username)}</span></div>
        <span class="student-state ${stateClass}">${stateText}</span>
        <div class="student-actions">
          <button class="student-action" data-act="edit">编辑</button>
          <button class="student-action" data-act="reset">重置密码</button>
          <button class="student-action danger" data-act="delete">删除</button>
        </div>`;
      row.querySelectorAll('.student-action').forEach(btn => {
        btn.onclick = () => {
          if (btn.dataset.act === 'edit') {
            $('editStudentId').value = s.id;
            $('editStudentUsername').value = s.username;
            $('editStudentName').value = s.name;
            $('studentEditMask').hidden = false;
            $('editStudentName').focus();
          } else if (btn.dataset.act === 'reset') {
            if (confirm(`确定将 ${s.name} 的密码重置为 123456 吗？该生会被迫下线。`)) {
              send({ type: 'student-reset', userId: s.id });
            }
          } else if (btn.dataset.act === 'delete') {
            if (confirm(`确定永久删除学生 ${s.name}（${s.username}）吗？`)) {
              send({ type: 'student-delete', userId: s.id });
            }
          }
        };
      });
      list.appendChild(row);
    });
  }

  $('studentMgrBtn').onclick = () => { renderStudents(); $('studentMgrMask').hidden = false; };
  $('closeStudentMgr').onclick = () => { $('studentMgrMask').hidden = true; };
  $('closeStudentEdit').onclick = () => { $('studentEditMask').hidden = true; };
  $('addStudentBtn').onclick = () => {
    const username = $('addStudentUsername').value.trim();
    const name = $('addStudentName').value.trim();
    if (!username || !name) { toast('请输入学生账号和姓名'); return; }
    send({ type: 'student-add', username, name });
  };
  $('saveStudentBtn').onclick = () => {
    const userId = Number($('editStudentId').value);
    const username = $('editStudentUsername').value.trim();
    const name = $('editStudentName').value.trim();
    if (!username || !name) { toast('账号和姓名不能为空'); return; }
    send({ type: 'student-edit', userId, username, name });
  };
  [$('addStudentUsername'), $('addStudentName')].forEach(el => {
    el.addEventListener('keydown', e => { if (e.key === 'Enter') $('addStudentBtn').click(); });
  });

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
    // 球球大作战 / 混乱大枪战是真正的联机游戏：直接打开游戏画面
    if (game === BALL_GAME || game === GUN_GAME) {
      if (!gamesEnabled && !isTeacher()) {
        toast('🚫 老师已关闭游戏功能，认真听课哦');
        return;
      }
      if (game === BALL_GAME) {
        if (window.GunGame && GunGame.isOpen()) GunGame.exit(true);
        if (window.BallGame) BallGame.toggle();
      } else {
        if (window.BallGame && BallGame.isOpen()) BallGame.exit(true);
        if (window.GunGame) GunGame.toggle();
      }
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
  $('helpBtn').onclick = () => toast('学生使用教师分配的账号登录；教师端可管理学生、禁言、踢人和开关游戏');

  /* ---------- 账号登录：学生端 / 独立教师端 ---------- */
  const teacherEntry = /^\/teacher\/?$/.test(location.pathname);
  const entryLink = $('entryLink');

  if (teacherEntry) {
    document.title = '椰子老师 · 教师端登录';
    $('joinTitle').textContent = '椰子老师 · 教师端登录';
    $('joinHint').textContent = '使用教师账号密码进入课堂管理';
    joinName.value = 'yezi';
    joinPwd.value = '';
    joinBtn.textContent = '登录教师端';
    entryLink.href = '/chat';
    entryLink.textContent = '返回学生端';
    joinPwd.focus();
  } else {
    joinName.value = '';
    joinPwd.value = '';
    joinName.focus();
  }

  if (location.pathname.startsWith('/legacy/')) {
    const params = new URLSearchParams(location.search);
    window.__legacyTicket = params.get('ticket') || '';
    const game = params.get('game') === 'gun' ? 'gun' : 'ball';
    history.replaceState(null, '', `/legacy/chat?game=${game}`);
    document.title = game === 'gun' ? '混乱大枪战' : '球球大作战';
    $('joinTitle').textContent = `正在进入${game === 'gun' ? '混乱大枪战' : '球球大作战'}…`;
    $('joinHint').textContent = '正在使用新版聊天室账号验证身份';
    joinName.hidden = true;
    joinPwd.hidden = true;
    joinBtn.hidden = true;
    entryLink.hidden = true;
    joinStatus.textContent = '请稍候';
    connect(null, null);
  }

  joinBtn.onclick = () => {
    const username = joinName.value.trim();
    const password = joinPwd.value;
    if (!username) { joinStatus.textContent = '请输入账号'; joinName.focus(); return; }
    if (!password) { joinStatus.textContent = '请输入密码'; joinPwd.focus(); return; }
    me = null; // 主动重新登录时清除旧会话状态
    joinBtn.disabled = true;
    joinStatus.textContent = '正在验证账号…';
    connect(username, password);
  };
  joinName.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinBtn.onclick(); });
  joinPwd.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinBtn.onclick(); });

  function submitPasswordChange() {
    const password = $('newPwd').value;
    const confirmation = $('newPwdConfirm').value;
    if (password.length < 6 || password.length > 64) {
      $('pwdChangeStatus').textContent = '密码长度需为 6～64 位'; return;
    }
    if (password === '123456') {
      $('pwdChangeStatus').textContent = '不能继续使用初始密码 123456'; return;
    }
    if (password !== confirmation) {
      $('pwdChangeStatus').textContent = '两次输入的新密码不一致'; return;
    }
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      $('pwdChangeStatus').textContent = '连接已断开，请重新登录'; return;
    }
    $('changePwdBtn').disabled = true;
    $('pwdChangeStatus').textContent = '正在保存…';
    joinPwd.value = password; // 改密成功后的 welcome 会保存它用于断线重连
    send({ type: 'change-password', newPassword: password });
  }
  $('changePwdBtn').onclick = submitPasswordChange;
  $('newPwd').addEventListener('keydown', e => { if (e.key === 'Enter') $('newPwdConfirm').focus(); });
  $('newPwdConfirm').addEventListener('keydown', e => { if (e.key === 'Enter') submitPasswordChange(); });
})();
