/* 深渊尖塔 × 聊天室：同源 postMessage 传输桥。 */
(function () {
  const embedded = new URLSearchParams(location.search).get('embed') === 'chatroom' && window.parent !== window;
  const pending = new Map();
  const reportedResults = new Set();
  let seq = 0;
  let user = null;
  let chatRoomId = 'grp_lobby';
  let MP = null;

  function post(msg) {
    if (embedded) window.parent.postMessage(msg, location.origin);
  }

  function request(type, fields) {
    const requestId = `spire_${Date.now().toString(36)}_${(++seq).toString(36)}`;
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
    const resolve = pending.get(requestId);
    if (!resolve) return;
    pending.delete(requestId);
    resolve(value);
  }

  function reportResult(room) {
    if (!MP?.isHost() || !room || (room.phase !== 'victory' && room.phase !== 'gameover')) return;
    const key = `${room.code}:${room.phase}:${room.winnerId || ''}:${room.floor || 0}`;
    if (reportedResults.has(key)) return;
    reportedResults.add(key);
    post({
      type: 'SPIRE_MATCH_RESULT',
      roomCode: room.code,
      mode: room.mode,
      victory: room.phase === 'victory',
      floor: room.floor || 0,
      winnerId: room.winnerId || null,
      scoreboard: (room.players || []).map(p => ({
        id: p.id,
        name: p.name,
        heroId: p.heroId,
        dmgDealt: p.dmgDealt || 0,
        hpLeft: p.hp || 0
      }))
    });
  }

  window.addEventListener('message', event => {
    if (!embedded || event.origin !== location.origin || event.source !== window.parent) return;
    const msg = event.data || {};
    if (msg.type === 'SPIRE_INIT') {
      user = msg.user || null;
      chatRoomId = msg.chatRoomId || 'grp_lobby';
      if (MP && user) MP.setIdentity(user);
      return;
    }
    if (msg.type === 'SPIRE_ROOM_LIST') {
      resolveRequest(msg.requestId, { ok: true, rooms: msg.rooms || [] });
      return;
    }
    if (msg.type === 'SPIRE_JOIN_ACK') {
      resolveRequest(msg.requestId, { ok: !!msg.ok, error: msg.error || '' });
      return;
    }
    if (msg.type === 'SPIRE_NET_IN') {
      if (MP) MP.handleChatPacket(msg);
      return;
    }
    if (msg.type === 'SPIRE_JOIN_ROOM') {
      if (!MP) return;
      if (window.Spire.MpUI?.activateRoomView) window.Spire.MpUI.activateRoomView();
      const name = user?.name || '尖塔队友';
      MP.joinRoom(msg.roomCode, name, msg.heroId || 'hunter').then(res => {
        if (!res.ok && window.Spire.UI) window.Spire.UI.showToast(res.error);
      });
      return;
    }
    if (msg.type === 'SPIRE_PROMOTE_HOST') {
      if (MP) MP.promoteHost(msg.newHostId, msg.roomCode);
      return;
    }
    if (msg.type === 'SPIRE_LEAVE_ROOM') {
      if (MP) MP.leaveRoom();
      return;
    }
    if (msg.type === 'SPIRE_ROOM_CLOSED') {
      if (MP) MP.resetAfterRemoteClose(msg.reason || '房间已关闭');
      return;
    }
    if (msg.type === 'SPIRE_WARNING') {
      if (window.Spire.UI) window.Spire.UI.showToast(msg.message || '同步失败');
      return;
    }
    if (msg.type === 'SPIRE_SET_MUTE') {
      const Audio = window.Spire.Audio;
      if (!Audio) return;
      if (!!msg.bgmMuted !== Audio.isBgmMuted()) Audio.toggleBgm();
      if (!!msg.sfxMuted !== Audio.isSfxMuted()) Audio.toggleSfx();
      return;
    }
    if (msg.type === 'SPIRE_SET_ACTIVE') {
      const VFX = window.Spire.VFX;
      if (VFX) {
        if (msg.active) VFX.resume();
        else VFX.pause();
      }
      return;
    }
  });

  window.Spire.ChatBridge = {
    embedded,
    start(mp) {
      MP = mp;
      if (user) MP.setIdentity(user);
      MP.on('roomUpdated', reportResult);
      post({ type: 'SPIRE_READY' });
    },
    getUser: () => user,
    getChatRoomId: () => chatRoomId,
    sendState(roomCode, version, summary, payload) {
      post({ type: 'SPIRE_NET_OUT', channel: 'state', roomCode, version, summary, payload });
    },
    sendEvent(roomCode, payload) {
      post({ type: 'SPIRE_NET_OUT', channel: 'event', roomCode, payload });
    },
    sendAction(roomCode, payload) {
      post({ type: 'SPIRE_NET_OUT', channel: 'action', roomCode, payload });
    },
    async listRooms() {
      const res = await request('SPIRE_LIST_ROOMS', {});
      return res.ok ? res.rooms : [];
    },
    joinRoom(roomCode) { return request('SPIRE_JOIN_REQUEST', { roomCode }); },
    leaveRoom(roomCode) { post({ type: 'SPIRE_LEAVE_ROOM', roomCode }); },
    sendInvite(room) {
      if (!room) return;
      post({
        type: 'SPIRE_INVITE_CARD',
        roomCode: room.code,
        hostName: room.players?.[0]?.name || user?.name || '房主',
        mode: room.mode,
        players: room.players?.length || 1,
        maxPlayers: 4
      });
    }
  };

  if (window.Spire.MP) window.Spire.ChatBridge.start(window.Spire.MP);
})();
