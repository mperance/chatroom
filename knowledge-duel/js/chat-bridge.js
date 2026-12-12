/* 《脑力守护者：知识卡牌对决》× 聊天室同源 postMessage 传输桥
 * - 独立打开（file:// 或普通页面）：自动静默不干扰
 * - 聊天室嵌入（?embed=chatroom）：无缝对接身份、房间中继、邀请卡、战报、静音与活跃态休眠
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const embedded = new URLSearchParams(location.search).get('embed') === 'chatroom' && window.parent !== window;

  const pending = new Map();
  const reportedResults = new Set();
  let seq = 0;
  let user = null;
  let chatRoomId = 'grp_lobby';

  function post(msg) {
    if (embedded) window.parent.postMessage(msg, location.origin);
  }

  function request(type, fields) {
    const requestId = `duel_${Date.now().toString(36)}_${(++seq).toString(36)}`;
    post({ type, requestId, ...fields });
    return new Promise((resolve) => {
      pending.set(requestId, resolve);
      setTimeout(() => {
        if (!pending.has(requestId)) return;
        pending.delete(requestId);
        resolve({ ok: false, error: '连接聊天室服务器超时，请重试' });
      }, 12000);
    });
  }

  function resolveRequest(requestId, value) {
    const fn = pending.get(requestId);
    if (!fn) return;
    pending.delete(requestId);
    fn(value);
  }

  function reportMatchResult(info) {
    const st = info && info.state;
    const room = info && info.room;
    if (!embedded || !KD.MP?.isHost() || !st || st.phase !== 'gameover') return;
    const key = `${room?.code || st.matchId}:${st.winnerIdx}:${st.round}`;
    if (reportedResults.has(key)) return;
    reportedResults.add(key);

    const winner = st.players[st.winnerIdx];
    post({
      type: 'DUEL_MATCH_RESULT',
      roomCode: room ? room.code : '',
      round: st.round,
      winnerId: winner ? winner.id : '',
      winnerName: winner ? winner.name : '',
      scoreboard: st.players.map((p) => ({
        id: p.id,
        name: p.name,
        side: p.side,
        hpLeft: p.hp,
        dmgDealt: p.stats.dmgDealt,
        correctCount: p.stats.correctCount,
        wrongCount: p.stats.wrongCount
      }))
    });
  }

  window.addEventListener('message', (event) => {
    if (!embedded || event.origin !== location.origin || event.source !== window.parent) return;
    const msg = event.data || {};

    if (msg.type === 'DUEL_INIT') {
      user = msg.user || null;
      chatRoomId = msg.chatRoomId || 'grp_lobby';
      const incomingToken = String(msg.sessionToken || '');
      if (KD.MP && user) KD.MP.setIdentity(user);
      if (user) {
        const role = String(user.role || '').toLowerCase();
        const isTeacher = !!(
          user.isTeacher === true ||
          user.isAdmin === true ||
          user.isSuperAdmin === true ||
          role === 'teacher' ||
          role === 'super_admin' ||
          role === 'admin'
        );
        const normalized = {
          userId: String(user.userId || user.id || user.account || 'chat_user'),
          account: String(user.account || ''),
          username: String(user.username || user.name || '同学').slice(0, 16),
          name: String(user.username || user.name || '同学').slice(0, 16),
          role: role || (isTeacher ? 'teacher' : 'student'),
          isAdmin: isTeacher,
          isSuperAdmin: user.isSuperAdmin === true || role === 'super_admin',
          isTeacher,
          source: 'chatroom-iframe'
        };
        user = normalized;
        if (KD.Auth && KD.Auth.adoptExternalUser) {
          KD.Auth.adoptExternalUser(normalized, incomingToken);
        } else if (KD.Profile && KD.Profile.setAccountIdentity) {
          KD.Profile.setAccountIdentity(normalized);
          if (KD.UI && !KD.Engine?.getState()) KD.UI.renderTitleScreen();
        }
      }
      return;
    }
    if (msg.type === 'DUEL_LOGOUT') {
      user = null;
      if (KD.Auth && KD.Auth.handleExternalLogout) {
        KD.Auth.handleExternalLogout();
      }
      return;
    }
    if (msg.type === 'DUEL_ROOM_LIST') {
      resolveRequest(msg.requestId, { ok: true, rooms: Array.isArray(msg.rooms) ? msg.rooms : [] });
      return;
    }
    if (msg.type === 'DUEL_JOIN_ACK') {
      resolveRequest(msg.requestId, { ok: !!msg.ok, error: msg.error || '' });
      return;
    }
    if (msg.type === 'DUEL_NET_IN') {
      if (KD.MP) KD.MP.handleChatPacket(msg);
      return;
    }
    if (msg.type === 'DUEL_JOIN_ROOM') {
      if (!KD.MP) return;
      const nick = (user && user.name) || '同学';
      KD.MP.joinRoom(msg.roomCode, nick, msg.charId || 'boy_tech').then((res) => {
        if (!res.ok && KD.UI) KD.UI.showToast(res.error);
        else if (KD.UI) KD.UI.renderOnlineLobbyModal();
      });
      return;
    }
    if (msg.type === 'DUEL_PROMOTE_HOST') {
      if (KD.MP) KD.MP.promoteHost(msg.newHostId, msg.roomCode);
      return;
    }
    if (msg.type === 'DUEL_LEAVE_ROOM') {
      if (KD.MP) KD.MP.leaveRoom();
      return;
    }
    if (msg.type === 'DUEL_ROOM_CLOSED') {
      if (KD.MP) KD.MP.resetAfterRemoteClose(msg.reason || '房间已关闭');
      return;
    }
    if (msg.type === 'DUEL_WARNING') {
      if (KD.UI) KD.UI.showToast(msg.message || '同步提示');
      return;
    }
    if (msg.type === 'DUEL_SET_MUTE') {
      if (KD.Audio) KD.Audio.setMute(!!msg.bgmMuted, !!msg.sfxMuted);
      return;
    }
    if (msg.type === 'DUEL_GAME_LOCKED') {
      if (KD.Auth && KD.Auth.setTeacherLocked) {
        KD.Auth.setTeacherLocked(!!msg.locked);
      }
      return;
    }
    if (msg.type === 'DUEL_SET_ACTIVE') {
      const active = !!msg.active;
      if (KD.VFX) {
        if (active) KD.VFX.resume();
        else KD.VFX.pause();
      }
      if (KD.Audio) KD.Audio.setActive(active);
      return;
    }
  });

  KD.ChatBridge = {
    embedded,
    hasRelay: false,
    getUser: () => user,
    getChatRoomId: () => chatRoomId,
    sendState(roomCode, version, summary, payload) {
      post({ type: 'DUEL_NET_OUT', channel: 'state', roomCode, version, summary, payload });
    },
    sendAction(roomCode, payload) {
      post({ type: 'DUEL_NET_OUT', channel: 'action', roomCode, payload });
    },
    async listRooms() {
      const res = await request('DUEL_LIST_ROOMS', {});
      return res.ok ? res.rooms : [];
    },
    joinRoom(roomCode) {
      return request('DUEL_JOIN_REQUEST', { roomCode });
    },
    leaveRoom(roomCode) {
      post({ type: 'DUEL_LEAVE_ROOM', roomCode });
    },
    sendInvite(room) {
      if (!room) return;
      post({
        type: 'DUEL_INVITE_CARD',
        roomCode: room.code,
        hostName: room.seats?.[0]?.name || user?.name || '房主',
        players: (room.seats || []).filter(Boolean).length,
        maxPlayers: 2
      });
    }
  };

  if (KD.MP) {
    KD.MP.on('roomUpdated', reportMatchResult);
  }
  post({ type: 'DUEL_READY' });
})();
