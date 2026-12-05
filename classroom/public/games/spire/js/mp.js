/* ============================================================================
   深渊尖塔 — 4-Player Multiplayer Engine (LAN Server + Local Multi-Tab + AI Bots)
   Supports: 2~4P Co-op Spire Raid (Shared Scroll Map) & 2~4P PvP Arena (VS Mode)
   ============================================================================ */
window.Spire = window.Spire || {};

window.Spire.MP = (function () {
  const DATA = window.Spire.DATA;
  const MapGen = window.Spire.MapGen;
  const Audio = window.Spire.Audio;

  const TURN_DURATION_SEC = 45;
  const BC_NAME = 'spire_mp_channel_v1';
  const LS_PREFIX = 'spire_mp_room_';
  const LS_LIST_KEY = 'spire_mp_room_list';

  // Local client identity（聊天室嵌入时由 SPIRE_INIT 注入真实账号）
  let myId = 'p_' + Math.random().toString(36).slice(2, 9);
  let myName = '暗黑契约者';
  let transport = 'local'; // 'lan' | 'local' | 'chatroom'
  let serverInfo = { online: false, lanIp: '', port: 8765 };

  let isHost = false;
  let roomCode = null;
  let room = null;
  let lastVersion = 0;
  let lastEvSeq = 0;
  let lastActSeq = 0;
  let pollTimer = null;
  let timerTick = null;
  let localTurnEndsAt = 0;
  let bc = null;

  function applyRemoteState(nextRoom, version) {
    lastVersion = version;
    room = nextRoom;
    if (room && room.phase === 'combat' && room.turnPhase === 'players') {
      localTurnEndsAt = Date.now() + Math.max(0, Number(room.turnSecLeft) || 0) * 1000;
    } else {
      localTurnEndsAt = 0;
    }
    emit('roomUpdated', room);
  }

  const listeners = {};
  function on(evt, fn) {
    if (!listeners[evt]) listeners[evt] = [];
    listeners[evt].push(fn);
  }
  function emit(evt, payload) {
    (listeners[evt] || []).forEach(fn => fn(payload));
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function randInt(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a; }

  // Serialize card minimally for crisp JSON sync across LAN
  let _cid = 1;
  function makeCard(cardId, upgraded) {
    const def = DATA.CARDS[cardId];
    const c = {
      uid: 'mc_' + (_cid++) + '_' + Math.random().toString(36).slice(2, 5),
      id: def.id,
      upgraded: !!upgraded
    };
    return c;
  }

  // Hydrate minimal card to full display object (with .desc fn & .frame!)
  function hydrateCard(mc) {
    const inst = DATA.createCard(mc.id, mc.upgraded);
    inst.uid = mc.uid;
    return inst;
  }

  function createPlayerObj(id, name, heroId, seat, isBot) {
    const h = DATA.HEROES[heroId] || DATA.HEROES.warrior;
    return {
      id,
      name: name || ('玩家 ' + (seat + 1)),
      seat,
      isBot: !!isBot,
      heroId: h.id,
      avatar: h.avatar,
      sprite: h.sprite,
      color: h.color,
      ready: !!isBot,
      hp: h.maxHp,
      maxHp: h.maxHp,
      gold: 80,
      block: 0,
      energy: h.energy,
      maxEnergy: h.energy,
      status: { strength: 0, dexterity: 0, vulnerable: 0, weak: 0, poison: 0, flameBarrier: 0, demonForm: 0, noxiousFumes: 0, blur: 0, nextTurnEnergy: 0 },
      deck: h.starterDeck.map(cid => makeCard(cid, false)),
      hand: [],
      drawPile: [],
      discardPile: [],
      exhaustPile: [],
      attacksPlayed: 0,
      turnDone: false,
      downed: false,
      mapVote: null,
      rewardChoices: [],
      rewardDone: false,
      restDone: false,
      dmgDealt: 0
    };
  }

  // ==================== TRANSPORT DETECTION & SYNC ====================
  async function detectServer() {
    if (window.Spire.ChatBridge?.embedded) {
      transport = 'chatroom';
      serverInfo = { online: true, lanIp: location.host, port: location.port || (location.protocol === 'https:' ? 443 : 80) };
      emit('serverStatus', serverInfo);
      return serverInfo;
    }
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      try {
        const res = await fetch('/api/ping', { cache: 'no-store' });
        if (res.ok) {
          const j = await res.json();
          if (j && j.ok) {
            transport = 'lan';
            serverInfo = { online: true, lanIp: j.lanIp || location.hostname, port: j.port || location.port || 8765 };
            emit('serverStatus', serverInfo);
            return serverInfo;
          }
        }
      } catch (e) {}
    }
    transport = 'local';
    serverInfo = { online: false, lanIp: '', port: 8765 };
    initLocalChannel();
    emit('serverStatus', serverInfo);
    return serverInfo;
  }

  function initLocalChannel() {
    if (bc) return;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(BC_NAME);
        bc.onmessage = (ev) => handleLocalMessage(ev.data);
      }
    } catch (e) {}
    // Fallback cross-tab storage event (works on file:// in all browsers!)
    window.addEventListener('storage', (ev) => {
      if (!roomCode) return;
      if (ev.key === LS_PREFIX + roomCode && ev.newValue && !isHost) {
        try {
          const parsed = JSON.parse(ev.newValue);
          if (parsed && parsed.version > lastVersion) {
            applyRemoteState(parsed.state, parsed.version);
          }
        } catch (e) {}
      }
      if (ev.key === LS_PREFIX + roomCode + '_ev' && ev.newValue) {
        try {
          const pkt = JSON.parse(ev.newValue);
          if (pkt && pkt.seq > lastEvSeq) {
            lastEvSeq = pkt.seq;
            dispatchRemoteEvent(pkt.data);
          }
        } catch (e) {}
      }
      if (ev.key === LS_PREFIX + roomCode + '_act' && ev.newValue && isHost) {
        try {
          const pkt = JSON.parse(ev.newValue);
          if (pkt && pkt.seq > lastActSeq) {
            lastActSeq = pkt.seq;
            handleHostAction(pkt.data);
          }
        } catch (e) {}
      }
    });
  }

  function handleLocalMessage(msg) {
    if (!msg || !roomCode || msg.code !== roomCode) return;
    if (msg.kind === 'state' && !isHost) {
      if (msg.version > lastVersion) {
        applyRemoteState(msg.state, msg.version);
      }
    } else if (msg.kind === 'action' && isHost) {
      handleHostAction(msg.data);
    } else if (msg.kind === 'event') {
      dispatchRemoteEvent(msg.data);
    }
  }

  function makeSummary(r) {
    const hostP = r.players[0];
    return {
      code: r.code,
      hostName: hostP ? hostP.name : '房主',
      mode: r.mode,
      players: r.players.length,
      started: r.phase !== 'lobby',
      updatedAt: Date.now()
    };
  }

  async function pushRoomState() {
    if (!isHost || !room) return;
    if (room.phase === 'combat' && room.turnPhase === 'players' && room.turnEndsAt) {
      room.turnSecLeft = Math.max(0, Math.ceil((room.turnEndsAt - Date.now()) / 1000));
    }
    lastVersion++;
    const summary = makeSummary(room);
    if (transport === 'chatroom') {
      window.Spire.ChatBridge.sendState(room.code, lastVersion, summary, room);
    } else if (transport === 'lan') {
      try {
        await fetch(`/api/room/push?code=${encodeURIComponent(room.code)}&summary=${encodeURIComponent(JSON.stringify(summary))}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(room)
        });
      } catch (e) {}
    } else {
      try {
        localStorage.setItem(LS_PREFIX + room.code, JSON.stringify({ version: lastVersion, state: room }));
        const list = JSON.parse(localStorage.getItem(LS_LIST_KEY) || '{}');
        list[room.code] = summary;
        localStorage.setItem(LS_LIST_KEY, JSON.stringify(list));
      } catch (e) {}
      if (bc) bc.postMessage({ code: room.code, kind: 'state', version: lastVersion, state: room });
    }
    emit('roomUpdated', room);
  }

  async function sendEvent(evData) {
    if (!roomCode) return;
    dispatchRemoteEvent(evData);
    if (transport === 'chatroom') {
      window.Spire.ChatBridge.sendEvent(roomCode, evData);
    } else if (transport === 'lan') {
      try {
        await fetch(`/api/room/event?code=${encodeURIComponent(roomCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(evData)
        });
      } catch (e) {}
    } else {
      const seq = Date.now() + Math.random();
      if (bc) bc.postMessage({ code: roomCode, kind: 'event', data: evData });
      try { localStorage.setItem(LS_PREFIX + roomCode + '_ev', JSON.stringify({ seq, data: evData })); } catch (e) {}
    }
  }

  async function sendAction(actionData) {
    if (!roomCode) return;
    if (isHost) {
      handleHostAction(actionData);
      return;
    }
    if (transport === 'chatroom') {
      window.Spire.ChatBridge.sendAction(roomCode, actionData);
    } else if (transport === 'lan') {
      try {
        await fetch(`/api/room/action?code=${encodeURIComponent(roomCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(actionData)
        });
      } catch (e) {}
    } else {
      const seq = Date.now() + Math.random();
      if (bc) bc.postMessage({ code: roomCode, kind: 'action', data: actionData });
      try { localStorage.setItem(LS_PREFIX + roomCode + '_act', JSON.stringify({ seq, data: actionData })); } catch (e) {}
    }
  }

  function dispatchRemoteEvent(ev) {
    if (!ev) return;
    if (ev.type === 'emote') {
      Audio.play('buff');
      emit('emote', ev);
    } else if (ev.type === 'vfx') {
      if (ev.sfx) Audio.play(ev.sfx);
      emit('mpVfx', ev);
    } else if (ev.type === 'popup') {
      emit('mpPopup', ev);
    }
  }

  function startLoops() {
    stopLoops();
    if (transport === 'lan') {
      pollTimer = setInterval(pollLan, 320);
    }
    // Lightweight 1s local clock (updates ONLY timer badge DOM, ZERO network broadcast!)
    timerTick = setInterval(onSecondTick, 1000);
  }

  function stopLoops() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (timerTick) { clearInterval(timerTick); timerTick = null; }
  }

  function destroy() {
    stopLoops();
    if (bc) { try { bc.close(); } catch (e) {} bc = null; }
    room = null; roomCode = null; isHost = false; localTurnEndsAt = 0;
  }

  async function pollLan() {
    if (!roomCode || transport !== 'lan') return;
    try {
      const url = `/api/room/poll?code=${encodeURIComponent(roomCode)}&sinceEv=${lastEvSeq}&sinceAct=${lastActSeq}&clientVer=${lastVersion}&host=${isHost ? '1' : '0'}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok || data.unchanged) return;

      if (!isHost && data.state && data.version > lastVersion) {
        applyRemoteState(data.state, data.version);
      }

      if (data.events && data.events.length) {
        data.events.forEach(item => {
          if (item.seq > lastEvSeq) {
            lastEvSeq = item.seq;
            // Avoid replaying own locally dispatched emote twice
            if (item.data && item.data.senderId !== myId) {
              dispatchRemoteEvent(item.data);
            }
          }
        });
      }

      if (isHost && data.actions && data.actions.length) {
        data.actions.forEach(item => {
          if (item.seq > lastActSeq) {
            lastActSeq = item.seq;
            handleHostAction(item.data);
          }
        });
      }
    } catch (e) {}
  }

  // ==================== ROOM PUBLIC API ====================
  async function listRooms() {
    if (transport === 'chatroom') {
      return window.Spire.ChatBridge.listRooms();
    }
    if (transport === 'lan') {
      try {
        const res = await fetch('/api/rooms', { cache: 'no-store' });
        const j = await res.json();
        return j.ok ? (j.rooms || []) : [];
      } catch (e) { return []; }
    } else {
      try {
        const list = JSON.parse(localStorage.getItem(LS_LIST_KEY) || '{}');
        const cutoff = Date.now() - 10 * 60 * 1000;
        return Object.values(list).filter(r => r && r.updatedAt > cutoff);
      } catch (e) { return []; }
    }
  }

  async function createRoom(name, heroId, mode) {
    myName = (name || '深渊旅人').trim().slice(0, 12);
    isHost = true;
    roomCode = String(randInt(1000, 9999));
    lastVersion = 0; lastEvSeq = 0; lastActSeq = 0;

    const hostP = createPlayerObj(myId, myName, heroId || 'warrior', 0, false);
    hostP.ready = true;
    room = {
      code: roomCode,
      hostId: myId,
      mode: mode || 'coop', // 'coop' | 'pvp'
      phase: 'lobby',
      act: 1,
      floor: 0,
      map: null,
      currentNodeId: null,
      players: [hostP],
      enemies: [],
      turn: 0,
      turnPhase: 'players',
      turnSecLeft: TURN_DURATION_SEC,
      turnEndsAt: 0,
      bg: 'assets/bg/bg_dungeon.jpg',
      feed: [`房主「${myName}」创建了房间 #${roomCode}`],
      winnerId: null,
      combatNodeType: 'combat'
    };

    if (transport === 'chatroom') {
      await pushRoomState();
      window.Spire.ChatBridge.sendInvite(room);
    } else if (transport === 'lan') {
      const summary = makeSummary(room);
      await fetch(`/api/room/create?code=${encodeURIComponent(roomCode)}&hostId=${encodeURIComponent(myId)}&summary=${encodeURIComponent(JSON.stringify(summary))}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(room)
      });
    } else {
      initLocalChannel();
      await pushRoomState();
    }

    startLoops();
    emit('roomUpdated', room);
    return roomCode;
  }

  async function joinRoom(code, name, heroId) {
    const clean = String(code || '').trim();
    if (!clean) return { ok: false, error: '请输入 4 位房间号' };
    myName = (name || '尖塔队友').trim().slice(0, 12);
    isHost = false;
    roomCode = clean;
    room = null;
    lastVersion = 0; lastEvSeq = 0; lastActSeq = 0;

    if (transport === 'chatroom') {
      const res = await window.Spire.ChatBridge.joinRoom(clean);
      if (!res.ok || !room) {
        roomCode = null;
        room = null;
        return { ok: false, error: res.error || '房间不存在或无法加入' };
      }
    } else if (transport === 'lan') {
      try {
        const res = await fetch(`/api/room/poll?code=${encodeURIComponent(clean)}&sinceEv=0&sinceAct=0&host=0`);
        if (!res.ok) { roomCode = null; return { ok: false, error: '未找到该房间，请检查房间号' }; }
        const data = await res.json();
        if (!data.ok || !data.state) { roomCode = null; return { ok: false, error: '房间不存在' }; }
        if (data.state.players.length >= 4) { roomCode = null; return { ok: false, error: '房间已满（4/4人）' }; }
        if (data.state.phase !== 'lobby') { roomCode = null; return { ok: false, error: '该房间已开始游戏' }; }
        room = data.state;
        lastVersion = data.version;
      } catch (e) { roomCode = null; return { ok: false, error: '连接服务器失败' }; }
    } else {
      initLocalChannel();
      const raw = localStorage.getItem(LS_PREFIX + clean);
      if (!raw) { roomCode = null; return { ok: false, error: '未在本机标签页中找到该房间' }; }
      const parsed = JSON.parse(raw);
      if (!parsed.state) { roomCode = null; return { ok: false, error: '房间数据无效' }; }
      if (parsed.state.players.length >= 4) { roomCode = null; return { ok: false, error: '房间已满（4/4人）' }; }
      room = parsed.state;
      lastVersion = parsed.version;
    }

    startLoops();
    if (!room.players.some(p => p.id === myId)) {
      await sendAction({ type: 'join', playerId: myId, name: myName, heroId: heroId || 'hunter' });
    }
    emit('roomUpdated', room);
    return { ok: true };
  }

  async function leaveRoom() {
    if (roomCode) {
      if (transport === 'chatroom') {
        window.Spire.ChatBridge.leaveRoom(roomCode);
      } else if (isHost) {
        if (transport === 'lan') {
          fetch(`/api/room/close?code=${encodeURIComponent(roomCode)}`, { method: 'POST' }).catch(() => {});
        } else {
          try {
            localStorage.removeItem(LS_PREFIX + roomCode);
            const list = JSON.parse(localStorage.getItem(LS_LIST_KEY) || '{}');
            delete list[roomCode];
            localStorage.setItem(LS_LIST_KEY, JSON.stringify(list));
          } catch (e) {}
        }
      } else {
        await sendAction({ type: 'leave', playerId: myId });
      }
    }
    stopLoops();
    room = null;
    roomCode = null;
    isHost = false;
    localTurnEndsAt = 0;
    emit('roomLeft');
  }

  // ==================== PLAYER ACTIONS (CALLED BY UI) ====================
  function setMode(mode) { if (isHost && room && room.phase === 'lobby') { room.mode = mode; pushRoomState(); } }
  function selectHero(heroId) { sendAction({ type: 'select_hero', playerId: myId, heroId }); }
  function toggleReady() { sendAction({ type: 'toggle_ready', playerId: myId }); }
  function addBot() {
    if (!isHost || !room || room.phase !== 'lobby' || room.players.length >= 4) return;
    const used = new Set(room.players.map(p => p.heroId));
    const order = ['warrior', 'hunter', 'warlock', 'paladin'];
    const heroId = order.find(h => !used.has(h)) || order[room.players.length % 4];
    const botNames = { warrior: '铁卫·AI', hunter: '游侠·AI', warlock: '术士·AI', paladin: '圣骑·AI' };
    const bot = createPlayerObj('bot_' + Math.random().toString(36).slice(2, 7), botNames[heroId], heroId, room.players.length, true);
    room.players.push(bot);
    addFeed(`AI 队友「${bot.name}」加入了队伍！`);
    pushRoomState();
  }
  function removePlayer(pid) {
    if (!isHost || !room || room.phase !== 'lobby' || pid === myId) return;
    room.players = room.players.filter(p => p.id !== pid);
    room.players.forEach((p, idx) => p.seat = idx);
    pushRoomState();
  }
  function startMatch() {
    if (!isHost || !room || room.phase !== 'lobby') return;
    if (room.mode === 'pvp' && room.players.length < 2) {
      emit('toast', '竞技场对战至少需要 2 名玩家（可点击「+ 添加AI」补位）！');
      return;
    }
    // Reset all players to fresh starter stats/decks
    room.players.forEach((p, idx) => {
      const fresh = createPlayerObj(p.id, p.name, p.heroId, idx, p.isBot);
      Object.assign(p, fresh);
    });
    room.act = 1;
    room.floor = 0;
    room.winnerId = null;
    room.phase = 'vs_splash';
    addFeed(room.mode === 'coop' ? '四人小队集结完毕，进军深渊尖塔！' : '尖塔竞技场开启，决战时刻到来！');
    Audio.play('power');
    pushRoomState();

    setTimeout(() => {
      if (!room || room.phase !== 'vs_splash') return;
      if (room.mode === 'coop') {
        room.map = MapGen.generateActMap(1);
        room.currentNodeId = null;
        room.phase = 'map';
        pushRoomState();
      } else {
        startPvpCombat();
      }
    }, 2200);
  }

  function voteMapNode(nodeId) { sendAction({ type: 'map_vote', playerId: myId, nodeId }); }
  function hostConfirmMapNode(nodeId) { if (isHost) enterCoopNode(nodeId); }
  function playCard(cardUid, targetId) { sendAction({ type: 'play_card', playerId: myId, cardUid, targetId }); }
  function endTurn() { sendAction({ type: 'end_turn', playerId: myId }); }
  function pickRewardCard(cardUid) { sendAction({ type: 'reward_pick', playerId: myId, cardUid }); }
  function skipReward() { sendAction({ type: 'reward_skip', playerId: myId }); }
  function doRestChoice(choice, cardUid) { sendAction({ type: 'rest_choice', playerId: myId, choice, cardUid }); }
  function sendEmote(emoteId) {
    if (!room) return;
    const me = room.players.find(p => p.id === myId);
    const em = DATA.EMOTES.find(e => e.id === emoteId);
    if (!me || !em) return;
    sendEvent({ type: 'emote', senderId: myId, playerId: myId, playerName: me.name, emoteId: em.id, icon: em.icon, label: em.label });
  }

  function addFeed(msg) {
    if (!room) return;
    room.feed.push(msg);
    if (room.feed.length > 30) room.feed.shift();
  }

  // ==================== HOST AUTHORITATIVE LOGIC ====================
  function handleHostAction(act) {
    if (!isHost || !room || !act) return;
    if (act.type === 'join') {
      if (room.phase !== 'lobby' || room.players.length >= 4) return;
      if (room.players.some(p => p.id === act.playerId)) return;
      const p = createPlayerObj(act.playerId, act.name, act.heroId || 'hunter', room.players.length, false);
      room.players.push(p);
      addFeed(`「${p.name}」加入了房间！`);
      Audio.play('buff');
      pushRoomState();
      return;
    }
    if (act.type === 'leave') {
      room.players = room.players.filter(p => p.id !== act.playerId);
      room.players.forEach((p, idx) => p.seat = idx);
      pushRoomState();
      return;
    }
    const p = room.players.find(x => x.id === act.playerId);
    if (!p) return;

    if (act.type === 'select_hero' && room.phase === 'lobby') {
      const h = DATA.HEROES[act.heroId];
      if (!h) return;
      p.heroId = h.id; p.avatar = h.avatar; p.sprite = h.sprite; p.color = h.color;
      p.hp = h.maxHp; p.maxHp = h.maxHp;
      p.deck = h.starterDeck.map(cid => makeCard(cid, false));
      pushRoomState();
    } else if (act.type === 'toggle_ready' && room.phase === 'lobby') {
      p.ready = !p.ready;
      pushRoomState();
    } else if (act.type === 'map_vote' && room.phase === 'map') {
      const reach = getReachableNodeIds();
      if (!reach.has(act.nodeId)) return;
      p.mapVote = act.nodeId;
      // Bots follow majority or host vote cleanly
      room.players.filter(x => x.isBot).forEach(b => b.mapVote = act.nodeId);
      const humans = room.players.filter(x => !x.isBot);
      const allVoted = humans.every(x => !!x.mapVote);
      if (allVoted) {
        // Count votes -> pick highest voted node!
        const tally = {};
        humans.forEach(x => { tally[x.mapVote] = (tally[x.mapVote] || 0) + 1; });
        const best = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
        enterCoopNode(best);
        return;
      }
      pushRoomState();
    } else if (act.type === 'play_card' && room.phase === 'combat' && room.turnPhase === 'players') {
      executePlayerCard(p, act.cardUid, act.targetId);
    } else if (act.type === 'end_turn' && room.phase === 'combat' && room.turnPhase === 'players') {
      if (p.downed || p.turnDone) return;
      p.turnDone = true;
      addFeed(`「${p.name}」结束回合`);
      checkAllPlayersTurnDone();
    } else if (act.type === 'reward_pick' && room.phase === 'reward') {
      if (p.rewardDone) return;
      const chosen = p.rewardChoices.find(c => c.uid === act.cardUid);
      if (chosen) p.deck.push(makeCard(chosen.id, chosen.upgraded));
      p.rewardDone = true;
      checkAllRewardDone();
    } else if (act.type === 'reward_skip' && room.phase === 'reward') {
      p.rewardDone = true;
      checkAllRewardDone();
    } else if (act.type === 'rest_choice' && room.phase === 'rest') {
      if (p.restDone) return;
      if (act.choice === 'heal') {
        const amt = Math.round(p.maxHp * 0.35);
        p.hp = Math.min(p.maxHp, p.hp + amt);
        p.downed = false;
        addFeed(`「${p.name}」在营火旁回复了 ${amt} 生命`);
      } else if (act.choice === 'upgrade' && act.cardUid) {
        const idx = p.deck.findIndex(c => c.uid === act.cardUid);
        if (idx >= 0 && !p.deck[idx].upgraded && DATA.CARDS[p.deck[idx].id].upgrade) {
          p.deck[idx].upgraded = true;
          addFeed(`「${p.name}」锻造强化了「${DATA.CARDS[p.deck[idx].id].name}+」`);
        }
      }
      p.restDone = true;
      checkAllRestDone();
    }
  }

  // ==================== MAP HELPERS (CO-OP) ====================
  function findMapNode(nodeId) {
    if (!room || !room.map) return null;
    for (const row of room.map.rows) {
      for (const n of row) if (n.id === nodeId) return n;
    }
    return null;
  }

  function getReachableNodeIds() {
    if (!room || !room.map) return new Set();
    if (!room.currentNodeId) return new Set(room.map.rows[0].map(n => n.id));
    const cur = findMapNode(room.currentNodeId);
    return new Set(cur ? cur.next : []);
  }

  function enterCoopNode(nodeId) {
    const node = findMapNode(nodeId);
    if (!node) return;
    node.visited = true;
    room.currentNodeId = node.id;
    room.floor = node.floor;
    room.players.forEach(p => p.mapVote = null);

    if (node.type === 'combat' || node.type === 'elite' || node.type === 'boss') {
      startCoopCombat(node.type);
    } else if (node.type === 'rest') {
      room.phase = 'rest';
      room.players.forEach(p => {
        p.restDone = p.isBot;
        if (p.isBot) {
          p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.35));
          p.downed = false;
        }
      });
      addFeed('全队抵达营火休整处！');
      pushRoomState();
    } else if (node.type === 'chest' || node.type === 'shop' || node.type === 'event' || node.type === 'altar') {
      // Instant party-wide boon + card draft reward so 4 players stay seamlessly synchronized!
      const goldGain = node.type === 'chest' ? 75 : 45;
      const healGain = (node.type === 'event' || node.type === 'altar') ? 14 : 8;
      room.players.forEach(p => {
        p.gold += goldGain;
        p.hp = Math.min(p.maxHp, p.hp + healGain);
        p.downed = false;
      });
      addFeed(`全队探索「${MapGen.NODE_META[node.type].label}」：全员 +${goldGain} 金币、回复 ${healGain} 生命并挑选新卡牌！`);
      openCoopReward(node.type);
    }
  }

  // ==================== CO-OP & PVP COMBAT ====================
  let _eUid = 1;
  function spawnScaledEnemy(enemyId, partyCount) {
    const def = DATA.ENEMIES[enemyId];
    const mult = partyCount === 1 ? 1.0 : (partyCount === 2 ? 1.7 : (partyCount === 3 ? 2.3 : 2.9));
    const hp = Math.round(randInt(def.hpMin, def.hpMax) * mult);
    return {
      uid: 'me_' + (_eUid++),
      id: def.id,
      name: def.name,
      tier: def.tier,
      sprite: def.sprite,
      scale: def.scale || 1.0,
      hp, maxHp: hp, block: 0,
      status: { strength: 0, vulnerable: 0, weak: 0, poison: 0 },
      intent: null,
      targetPlayerId: null,
      dead: false
    };
  }

  function resetPlayerForCombat(p) {
    p.block = p.heroId === 'paladin' ? 10 : 0;
    p.status = { strength: 0, dexterity: 0, vulnerable: 0, weak: 0, poison: 0, flameBarrier: 0, demonForm: 0, noxiousFumes: 0, blur: 0, nextTurnEnergy: 0 };
    p.drawPile = shuffle(p.deck.map(c => makeCard(c.id, c.upgraded)));
    p.hand = [];
    p.discardPile = [];
    p.exhaustPile = [];
    p.turnDone = p.downed;
    p.attacksPlayed = 0;
  }

  function startCoopCombat(nodeType) {
    const act = room.act;
    let key = 'act1_easy';
    if (act === 1) {
      if (nodeType === 'boss') key = 'act1_boss';
      else if (nodeType === 'elite') key = 'act1_elite';
      else if (room.floor <= 3) key = 'act1_easy';
      else key = 'act1_normal';
    } else {
      if (nodeType === 'boss') key = 'act2_boss';
      else if (nodeType === 'elite') key = 'act2_elite';
      else key = 'act2_normal';
    }
    const pool = DATA.ENCOUNTERS[key];
    const ids = pool[Math.floor(Math.random() * pool.length)];

    room.combatNodeType = nodeType;
    room.bg = (act === 2 || nodeType === 'boss') ? 'assets/bg/bg_boss_sanctum.jpg' : 'assets/bg/bg_dungeon.jpg';
    room.enemies = ids.map(id => spawnScaledEnemy(id, room.players.length));
    room.players.forEach(p => {
      if (p.downed || p.hp <= 0) { p.hp = Math.round(p.maxHp * 0.35); p.downed = false; }
      resetPlayerForCombat(p);
    });
    room.turn = 0;
    room.phase = 'combat';
    addFeed(`遭遇强敌：${room.enemies.map(e => e.name).join('、')}！`);
    startSimultaneousTurn();
  }

  function startPvpCombat() {
    room.combatNodeType = 'pvp';
    room.bg = 'assets/bg/bg_boss_sanctum.jpg';
    room.enemies = [];
    room.players.forEach(p => {
      p.hp = p.maxHp;
      p.downed = false;
      resetPlayerForCombat(p);
    });
    room.turn = 0;
    room.phase = 'combat';
    addFeed('尖塔大乱斗开始！最后存活的契约者将夺得深渊王冠！');
    startSimultaneousTurn();
  }

  function drawForPlayer(p, count) {
    for (let i = 0; i < count; i++) {
      if (p.hand.length >= 10) break;
      if (p.drawPile.length === 0) {
        if (p.discardPile.length === 0) break;
        p.drawPile = shuffle(p.discardPile);
        p.discardPile = [];
      }
      p.hand.push(p.drawPile.pop());
    }
  }

  function startSimultaneousTurn() {
    room.turn++;
    room.turnPhase = 'players';
    room.turnSecLeft = TURN_DURATION_SEC;
    room.turnEndsAt = Date.now() + TURN_DURATION_SEC * 1000;
    localTurnEndsAt = room.turnEndsAt;

    // PvP Arena escalating power: every turn gives 1 bonus card + every 3 turns +1 max energy!
    const pvpBonusEnergy = (room.mode === 'pvp') ? Math.min(3, Math.floor((room.turn - 1) / 3)) : 0;

    room.players.forEach(p => {
      if (p.downed || p.hp <= 0) { p.turnDone = true; return; }
      p.turnDone = false;
      p.attacksPlayed = 0;

      if (p.status.blur > 0) p.status.blur--;
      else if (room.turn > 1) p.block = 0;
      p.status.flameBarrier = 0;

      // PvP poison tick at start of turn
      if (room.mode === 'pvp' && p.status.poison > 0) {
        const pd = p.status.poison;
        p.status.poison = Math.max(0, p.status.poison - 1);
        p.hp = Math.max(0, p.hp - pd);
        sendEvent({ type: 'vfx', senderId: myId, kind: 'poison_splash', targetId: p.id, sfx: 'poison' });
        sendEvent({ type: 'popup', senderId: myId, targetId: p.id, text: '-' + pd, kind: 'poison' });
        if (p.hp <= 0) {
          p.downed = true; p.turnDone = true;
          addFeed(`「${p.name}」毒发倒下！`);
        }
      }

      if (p.downed) return;

      const baseE = DATA.HEROES[p.heroId].energy + pvpBonusEnergy;
      p.maxEnergy = baseE;
      p.energy = baseE + p.status.nextTurnEnergy + (room.turn === 1 && p.heroId === 'warlock' ? 1 : 0);
      p.status.nextTurnEnergy = 0;

      if (p.status.demonForm > 0) p.status.strength += p.status.demonForm;
      if (p.status.noxiousFumes > 0 && room.mode === 'coop') {
        room.enemies.forEach(e => { if (!e.dead) e.status.poison += p.status.noxiousFumes; });
      }

      // PvP: add 1 random class card to discard each turn after turn 1 so battles get wild!
      if (room.mode === 'pvp' && room.turn > 1) {
        const pool = DATA.getCardPool(p.heroId);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        p.discardPile.push(makeCard(pick.id, room.turn >= 5));
      }

      const drawN = 5 + (room.turn === 1 && p.heroId === 'hunter' ? 2 : 0);
      drawForPlayer(p, drawN);
    });

    // Roll enemy intents & target specific alive players in Co-op!
    if (room.mode === 'coop') {
      const alivePlayers = room.players.filter(p => !p.downed && p.hp > 0);
      room.enemies.forEach((e, idx) => {
        if (e.dead || e.hp <= 0) return;
        const def = DATA.ENEMIES[e.id];
        e.intent = def.ai(e, room.turn, { enemies: room.enemies });
        // Boss heavy turns hit ALL players, normal turns aim at rotating/random hero!
        if (e.tier === 'boss' && room.turn % 2 === 0 && e.intent && e.intent.damage) {
          e.targetPlayerId = 'all';
        } else if (alivePlayers.length > 0) {
          e.targetPlayerId = alivePlayers[(room.turn + idx) % alivePlayers.length].id;
        }
      });
    }

    if (checkCombatOutcome()) return;
    pushRoomState();
    scheduleBotsForTurn();
  }

  function calcCardDmg(p, card, targetUnit) {
    let base = card.damage || 0;
    if (card.damageEqualsBlock) base += p.block;
    let val = base + p.status.strength * (card.strMult || 1);
    if (p.status.weak > 0) val = Math.floor(val * 0.75);
    if (targetUnit) {
      if (card.executeDouble && targetUnit.hp < targetUnit.maxHp * 0.5) val *= 2;
      if (targetUnit.status && targetUnit.status.vulnerable > 0) val = Math.floor(val * 1.5);
    }
    return Math.max(0, val);
  }

  function executePlayerCard(p, cardUid, targetId) {
    if (p.downed || p.turnDone) return;
    const idx = p.hand.findIndex(c => c.uid === cardUid);
    if (idx === -1) return;
    const card = hydrateCard(p.hand[idx]);
    if (card.unplayable || card.cost < 0 || card.cost > p.energy) return;

    // Resolve targets (Enemies in Co-op, Rival Players in PvP!)
    const validTargets = room.mode === 'coop'
      ? room.enemies.filter(e => !e.dead && e.hp > 0)
      : room.players.filter(x => x.id !== p.id && !x.downed && x.hp > 0);

    let target = null;
    if (card.target === 'enemy') {
      target = validTargets.find(t => (t.uid || t.id) === targetId);
      if (!target) {
        if (validTargets.length >= 1) target = validTargets[0];
        else return;
      }
    }

    p.energy -= card.cost;
    p.hand.splice(idx, 1);
    const prevAttacks = p.attacksPlayed;
    if (card.type === 'attack') p.attacksPlayed++;

    if (card.hpLoss) p.hp = Math.max(1, p.hp - card.hpLoss);

    // Self & Team Block
    if (card.block) {
      const blk = Math.max(0, card.block + p.status.dexterity);
      p.block += blk;
      sendEvent({ type: 'popup', senderId: myId, targetId: p.id, text: '+' + blk + ' 格挡', kind: 'block' });
      if (!card.damage) sendEvent({ type: 'vfx', senderId: myId, kind: card.vfx || 'shield', targetId: p.id, sfx: card.sfx || 'shield' });
    }
    if (card.teamBlock && room.mode === 'coop') {
      room.players.forEach(ally => {
        if (ally.id !== p.id && !ally.downed) {
          ally.block += card.teamBlock;
          sendEvent({ type: 'popup', senderId: myId, targetId: ally.id, text: `+${card.teamBlock} 护盾`, kind: 'block' });
        }
      });
    }

    // Damage
    if (card.damage !== undefined) {
      const hits = card.finisher ? Math.max(1, prevAttacks) : (card.hits || 1);
      const tList = card.target === 'all' ? validTargets : (target ? [target] : []);
      for (let h = 0; h < hits; h++) {
        tList.forEach(t => {
          if ((t.dead || t.downed) || t.hp <= 0) return;
          let dmg = calcCardDmg(p, card, t);
          if (!card.pierceBlock && t.block > 0) {
            const bl = Math.min(t.block, dmg);
            t.block -= bl;
            dmg -= bl;
          }
          t.hp = Math.max(0, t.hp - dmg);
          p.dmgDealt += dmg;
          const tid = t.uid || t.id;
          sendEvent({ type: 'vfx', senderId: myId, kind: card.vfx || 'slash_red', targetId: tid, sfx: h === 0 ? (card.sfx || 'slash') : 'impact_light' });
          sendEvent({ type: 'popup', senderId: myId, targetId: tid, text: dmg > 0 ? ('-' + dmg) : '格挡!', kind: dmg > 0 ? 'damage' : 'block', heavy: dmg >= 14 });
          if (t.hp <= 0) {
            if (room.mode === 'coop') {
              t.dead = true;
              sendEvent({ type: 'vfx', senderId: myId, kind: 'shadow_burst', targetId: tid, sfx: 'enemy_death' });
              addFeed(`「${p.name}」击杀了 ${t.name}！`);
            } else {
              t.downed = true; t.turnDone = true;
              sendEvent({ type: 'vfx', senderId: myId, kind: 'shadow_burst', targetId: tid, sfx: 'enemy_death' });
              addFeed(`「${p.name}」击败了「${t.name}」！`);
            }
          }
        });
      }
      addFeed(`「${p.name}」打出【${card.name}】`);
    } else {
      addFeed(`「${p.name}」施放【${card.name}】`);
    }

    // Debuffs
    const dTargets = card.target === 'all' ? validTargets : (target ? [target] : []);
    dTargets.forEach(t => {
      if (t.dead || t.downed) return;
      const tid = t.uid || t.id;
      if (card.vulnerable) { t.status.vulnerable += card.vulnerable; sendEvent({ type: 'popup', senderId: myId, targetId: tid, text: `+${card.vulnerable} 易伤`, kind: 'debuff' }); }
      if (card.weak) { t.status.weak += card.weak; sendEvent({ type: 'popup', senderId: myId, targetId: tid, text: `+${card.weak} 虚弱`, kind: 'debuff' }); }
      if (card.poison) {
        t.status.poison += card.poison;
        sendEvent({ type: 'popup', senderId: myId, targetId: tid, text: `+${card.poison} 中毒`, kind: 'poison' });
        if (!card.damage) sendEvent({ type: 'vfx', senderId: myId, kind: 'poison_splash', targetId: tid, sfx: 'poison' });
      }
      if (card.poisonMult && t.status.poison > 0) {
        t.status.poison *= card.poisonMult;
        sendEvent({ type: 'popup', senderId: myId, targetId: tid, text: `剧毒 ×${card.poisonMult}!`, kind: 'poison' });
        sendEvent({ type: 'vfx', senderId: myId, kind: 'poison_splash', targetId: tid, sfx: 'poison' });
      }
    });

    // Self & Team Heals / Buffs / Energy / Draw / Shivs
    if (card.heal) {
      const h = Math.min(p.maxHp - p.hp, card.heal);
      p.hp += h;
      if (h > 0) sendEvent({ type: 'popup', senderId: myId, targetId: p.id, text: '+' + h, kind: 'heal' });
    }
    if (card.teamHeal && room.mode === 'coop') {
      room.players.forEach(ally => {
        if (ally.id !== p.id) {
          if (ally.downed) {
            ally.downed = false;
            ally.hp = Math.min(ally.maxHp, card.teamHeal + 8);
            addFeed(`✨「${p.name}」用圣光救起了「${ally.name}」！`);
          } else {
            ally.hp = Math.min(ally.maxHp, ally.hp + card.teamHeal);
          }
          sendEvent({ type: 'popup', senderId: myId, targetId: ally.id, text: '+' + card.teamHeal, kind: 'heal' });
        }
      });
      sendEvent({ type: 'vfx', senderId: myId, kind: 'aura_gold', targetId: p.id, sfx: 'heal' });
    }
    if (card.strength) p.status.strength += card.strength;
    if (card.teamStrength && room.mode === 'coop') {
      room.players.forEach(ally => { if (ally.id !== p.id && !ally.downed) ally.status.strength += card.teamStrength; });
    }
    if (card.dexterity) p.status.dexterity += card.dexterity;
    if (card.flameBarrier) p.status.flameBarrier += card.flameBarrier;
    if (card.demonForm) p.status.demonForm += card.demonForm;
    if (card.noxiousFumes) p.status.noxiousFumes += card.noxiousFumes;
    if (card.blur) p.status.blur += card.blur;
    if (card.nextTurnEnergy) p.status.nextTurnEnergy += card.nextTurnEnergy;
    if (card.gainEnergy) p.energy += card.gainEnergy;
    if (card.teamEnergy) {
      if (room.mode === 'coop') {
        room.players.forEach(ally => { if (!ally.downed) ally.energy += card.teamEnergy; });
        sendEvent({ type: 'vfx', senderId: myId, kind: 'aura_blue', targetId: p.id, sfx: 'buff' });
      } else {
        p.energy += card.teamEnergy;
      }
    }
    if (card.addShivs) {
      for (let s = 0; s < card.addShivs; s++) if (p.hand.length < 10) p.hand.push(makeCard('h_shiv', false));
    }
    if (card.draw) drawForPlayer(p, card.draw);

    if (card.type !== 'power') {
      if (card.exhaust) p.exhaustPile.push(makeCard(card.id, card.upgraded));
      else p.discardPile.push(makeCard(card.id, card.upgraded));
    }

    if (checkCombatOutcome()) return;
    pushRoomState();
  }

  function checkAllPlayersTurnDone() {
    if (!room || room.phase !== 'combat' || room.turnPhase !== 'players') return;
    const alive = room.players.filter(p => !p.downed && p.hp > 0);
    if (alive.every(p => p.turnDone)) {
      finishPlayersPhase();
    } else {
      pushRoomState();
    }
  }

  async function finishPlayersPhase() {
    room.turnPhase = 'enemies';
    // Discard everyone's remaining hand & apply Burns
    room.players.forEach(p => {
      if (p.downed) return;
      p.hand.forEach(mc => {
        const def = DATA.CARDS[mc.id];
        if (def && def.burnDamage) {
          p.hp = Math.max(0, p.hp - def.burnDamage);
          if (p.hp <= 0) p.downed = true;
        }
      });
      while (p.hand.length > 0) p.discardPile.push(p.hand.pop());
    });
    pushRoomState();

    if (room.mode === 'pvp') {
      // PvP: decay debuffs and immediately start next Arena round!
      room.players.forEach(p => {
        if (p.status.vulnerable > 0) p.status.vulnerable--;
        if (p.status.weak > 0) p.status.weak--;
      });
      setTimeout(() => {
        if (!room || room.phase !== 'combat') return;
        if (!checkCombatOutcome()) startSimultaneousTurn();
      }, 650);
      return;
    }

    // Co-op Enemy Phase!
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(450);

    for (const en of room.enemies) {
      if (!room || room.phase !== 'combat') return;
      if (en.dead || en.hp <= 0) continue;
      en.block = 0;

      // Poison tick
      if (en.status.poison > 0) {
        const pd = en.status.poison;
        en.status.poison = Math.max(0, en.status.poison - 1);
        en.hp = Math.max(0, en.hp - pd);
        sendEvent({ type: 'vfx', senderId: myId, kind: 'poison_splash', targetId: en.uid, sfx: 'poison' });
        sendEvent({ type: 'popup', senderId: myId, targetId: en.uid, text: '-' + pd, kind: 'poison' });
        if (en.hp <= 0) {
          en.dead = true;
          sendEvent({ type: 'vfx', senderId: myId, kind: 'shadow_burst', targetId: en.uid, sfx: 'enemy_death' });
          pushRoomState();
          if (checkCombatOutcome()) return;
          continue;
        }
        pushRoomState();
        await wait(320);
      }

      const it = en.intent;
      if (it) {
        const alivePlayers = room.players.filter(p => !p.downed && p.hp > 0);
        if (alivePlayers.length === 0) break;

        let targets = [];
        if (en.targetPlayerId === 'all') targets = alivePlayers;
        else {
          const t = alivePlayers.find(p => p.id === en.targetPlayerId) || alivePlayers[0];
          targets = [t];
        }

        if (it.damage) {
          const hits = it.hits || 1;
          for (let h = 0; h < hits; h++) {
            targets.forEach(tp => {
              if (tp.downed) return;
              let dmg = it.damage + en.status.strength;
              if (en.status.weak > 0) dmg = Math.floor(dmg * 0.75);
              if (tp.status.vulnerable > 0) dmg = Math.floor(dmg * 1.5);
              // Scale slightly softer on AoE hits so 4-player feels heroic & fair
              if (en.targetPlayerId === 'all') dmg = Math.round(dmg * 0.75);
              dmg = Math.max(0, dmg);

              let blocked = 0;
              if (tp.block > 0) {
                blocked = Math.min(tp.block, dmg);
                tp.block -= blocked;
                dmg -= blocked;
              }
              if (dmg > 0) {
                tp.hp = Math.max(0, tp.hp - dmg);
                sendEvent({ type: 'vfx', senderId: myId, kind: it.vfx || 'slash_red', targetId: tp.id, sfx: 'hurt' });
                sendEvent({ type: 'popup', senderId: myId, targetId: tp.id, text: '-' + dmg, kind: 'damage', heavy: dmg >= 12 });
                if (tp.hp <= 0) {
                  tp.downed = true;
                  addFeed(`💀「${tp.name}」陷入濒死状态！`);
                }
              } else {
                sendEvent({ type: 'vfx', senderId: myId, kind: 'shield', targetId: tp.id, sfx: 'block_hit' });
                sendEvent({ type: 'popup', senderId: myId, targetId: tp.id, text: '格挡!', kind: 'block' });
              }
              if (tp.status.flameBarrier > 0 && !en.dead) {
                en.hp = Math.max(0, en.hp - tp.status.flameBarrier);
                if (en.hp <= 0) en.dead = true;
              }
            });
            pushRoomState();
            if (hits > 1) await wait(220);
          }
          addFeed(`${en.name} 施放了【${it.name}】！`);
        }

        if (it.block) en.block += it.block;
        if (it.strength) en.status.strength += it.strength;
        if (it.heal) en.hp = Math.min(en.maxHp, en.hp + it.heal);
        if (it.vulnerable) targets.forEach(tp => tp.status.vulnerable += it.vulnerable);
        if (it.weak) targets.forEach(tp => tp.status.weak += it.weak);
        if (it.addCard) targets.forEach(tp => { for (let k = 0; k < (it.count || 1); k++) tp.discardPile.push(makeCard(it.addCard, false)); });

        pushRoomState();
        await wait(420);
      }

      if (en.status.vulnerable > 0) en.status.vulnerable--;
      if (en.status.weak > 0) en.status.weak--;
    }

    room.players.forEach(p => {
      if (p.status.vulnerable > 0) p.status.vulnerable--;
      if (p.status.weak > 0) p.status.weak--;
    });

    if (!checkCombatOutcome()) startSimultaneousTurn();
  }

  function checkCombatOutcome() {
    if (!room || room.phase !== 'combat') return false;

    if (room.mode === 'pvp') {
      const alive = room.players.filter(p => !p.downed && p.hp > 0);
      if (alive.length <= 1) {
        room.winnerId = alive[0] ? alive[0].id : null;
        room.phase = 'victory';
        Audio.play('victory');
        addFeed(alive[0] ? `👑「${alive[0].name}」赢得深渊竞技场冠军！` : '双方同归于尽！');
        pushRoomState();
        return true;
      }
      return false;
    }

    // Co-op defeat check
    const alivePlayers = room.players.filter(p => !p.downed && p.hp > 0);
    if (alivePlayers.length === 0) {
      room.phase = 'gameover';
      Audio.play('defeat');
      addFeed('全队陨落于深渊之中……');
      pushRoomState();
      return true;
    }

    // Co-op victory check
    const aliveEnemies = room.enemies.filter(e => !e.dead && e.hp > 0);
    if (aliveEnemies.length === 0) {
      Audio.play('victory');
      // Warrior Burning Blood heal + revive downed teammates at 30% HP!
      room.players.forEach(p => {
        if (p.downed || p.hp <= 0) { p.downed = false; p.hp = Math.round(p.maxHp * 0.30); }
        else if (p.heroId === 'warrior') p.hp = Math.min(p.maxHp, p.hp + 6);
      });

      if (room.combatNodeType === 'boss' && room.act === 2) {
        room.phase = 'victory';
        addFeed('👑 四人小队击败幽魂巫妖王，成功征服深渊尖塔！');
        pushRoomState();
        return true;
      }
      if (room.combatNodeType === 'boss' && room.act === 1) {
        room.act = 2;
        room.map = MapGen.generateActMap(2);
        room.currentNodeId = null;
        room.players.forEach(p => { p.hp = p.maxHp; p.downed = false; });
        addFeed('🔥 第一幕通关！全员满血恢复，踏入第二幕终焉圣殿！');
      }
      openCoopReward(room.combatNodeType);
      return true;
    }
    return false;
  }

  function openCoopReward(nodeType) {
    room.phase = 'reward';
    room.players.forEach(p => {
      const pool = shuffle(DATA.getCardPool(p.heroId));
      p.rewardChoices = pool.slice(0, 3).map(d => makeCard(d.id, room.act === 2 && Math.random() < 0.35));
      p.rewardDone = p.isBot;
      if (p.isBot && p.rewardChoices[0]) p.deck.push(makeCard(p.rewardChoices[0].id, p.rewardChoices[0].upgraded));
    });
    pushRoomState();
  }

  function checkAllRewardDone() {
    if (!room || room.phase !== 'reward') return;
    if (room.players.every(p => p.rewardDone)) {
      room.phase = 'map';
      pushRoomState();
    } else {
      pushRoomState();
    }
  }

  function checkAllRestDone() {
    if (!room || room.phase !== 'rest') return;
    if (room.players.every(p => p.restDone)) {
      room.phase = 'map';
      pushRoomState();
    } else {
      pushRoomState();
    }
  }

  // ==================== TURN HOURGLASS TIMER (ZERO NETWORK SPAM!) ====================
  function onSecondTick() {
    if (!room || room.phase !== 'combat' || room.turnPhase !== 'players') return;
    const deadline = isHost ? (room.turnEndsAt || 0) : (localTurnEndsAt || 0);
    const left = deadline
      ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      : Math.max(0, (room.turnSecLeft || 0) - 1);
    room.turnSecLeft = left;
    // Emit lightweight UI-only tick (updates 1 text span, zero full-DOM rebuild & zero network traffic!)
    emit('timerTick', left);
    if (isHost && left === 0) {
      room.players.forEach(p => { if (!p.downed) p.turnDone = true; });
      addFeed('⏳ 回合沙漏耗尽，自动结算回合！');
      finishPlayersPhase();
    }
  }

  function scheduleBotsForTurn() {
    if (!isHost || !room) return;
    const turnStamp = room.turn;
    const bots = room.players.filter(p => p.isBot && !p.downed && p.hp > 0);
    bots.forEach((bot, bIdx) => {
      const stepBot = (playsLeft) => {
        if (!room || room.phase !== 'combat' || room.turnPhase !== 'players' || room.turn !== turnStamp || bot.downed || bot.turnDone) return;
        const playable = bot.hand.map(hydrateCard).filter(c => !c.unplayable && c.cost >= 0 && c.cost <= bot.energy);
        if (playable.length === 0 || playsLeft <= 0) {
          bot.turnDone = true;
          // Bots occasionally pop expressive Emotes!
          if (Math.random() < 0.35) {
            const emId = bot.hp < bot.maxHp * 0.4 ? 'cry' : (Math.random() < 0.5 ? 'thumbsup' : 'fire');
            const em = DATA.EMOTES.find(e => e.id === emId);
            if (em) sendEvent({ type: 'emote', senderId: myId, playerId: bot.id, playerName: bot.name, emoteId: em.id, icon: em.icon, label: em.label });
          }
          checkAllPlayersTurnDone();
          return;
        }
        // Pick smart card: prefer team heals/shields when hurt, else highest cost playable!
        playable.sort((a, b) => (b.teamHeal ? 5 : 0) + (b.teamBlock ? 4 : 0) + b.cost - ((a.teamHeal ? 5 : 0) + (a.teamBlock ? 4 : 0) + a.cost));
        const chosen = playable[0];
        const targets = room.mode === 'coop'
          ? room.enemies.filter(e => !e.dead && e.hp > 0)
          : room.players.filter(x => x.id !== bot.id && !x.downed && x.hp > 0);
        const target = targets.length ? targets[Math.floor(Math.random() * targets.length)] : null;
        executePlayerCard(bot, chosen.uid, target ? (target.uid || target.id) : null);
        setTimeout(() => stepBot(playsLeft - 1), 580 + randInt(0, 260));
      };
      setTimeout(() => stepBot(4), 900 + bIdx * 420);
    });
  }

  function setIdentity(nextUser) {
    if (!nextUser || !nextUser.id) return;
    myId = String(nextUser.id);
    myName = String(nextUser.name || myName).trim().slice(0, 12) || myName;
  }

  function handleChatPacket(msg) {
    if (!msg || !roomCode || msg.roomCode !== roomCode) return;
    if (msg.channel === 'state' && !isHost) {
      const version = Number(msg.version) || 0;
      if (msg.payload && version > lastVersion) {
        applyRemoteState(msg.payload, version);
      }
    } else if (msg.channel === 'action' && isHost) {
      handleHostAction(msg.payload);
    } else if (msg.channel === 'event' && msg.payload?.senderId !== myId) {
      dispatchRemoteEvent(msg.payload);
    }
  }

  function promoteHost(newHostId, code) {
    if (!room || (code && code !== roomCode)) return;
    room.hostId = newHostId;
    if (newHostId !== myId) {
      isHost = false;
      startLoops();
      emit('roomUpdated', room);
      return;
    }
    isHost = true;
    const meIndex = room.players.findIndex(p => p.id === myId);
    if (meIndex > 0) {
      const [me] = room.players.splice(meIndex, 1);
      room.players.unshift(me);
    }
    room.players.forEach((p, index) => { p.seat = index; });
    if (room.phase === 'combat' && room.turnPhase === 'players') {
      room.turnEndsAt = Date.now() + Math.max(1, Number(room.turnSecLeft) || TURN_DURATION_SEC) * 1000;
      localTurnEndsAt = room.turnEndsAt;
    }
    addFeed('原房主离线，你已接管房间并继续主持本局。');
    startLoops();
    pushRoomState();
    emit('roomUpdated', room);
    emit('toast', '你已成为新房主，房间状态已接管。');
  }

  function resetAfterRemoteClose(reason) {
    stopLoops();
    room = null;
    roomCode = null;
    isHost = false;
    localTurnEndsAt = 0;
    emit('toast', reason || '房间已关闭');
    emit('roomLeft');
  }

  return {
    on, detectServer, listRooms, destroy,
    createRoom, joinRoom, leaveRoom,
    setMode, selectHero, toggleReady, addBot, removePlayer, startMatch,
    voteMapNode, hostConfirmMapNode, playCard, endTurn,
    pickRewardCard, skipReward, doRestChoice, sendEmote,
    hydrateCard, getReachableNodeIds,
    setIdentity, handleChatPacket, promoteHost, resetAfterRemoteClose,
    getMyId: () => myId,
    getMyName: () => myName,
    isHost: () => isHost,
    getRoom: () => room,
    getTransport: () => transport,
    getServerInfo: () => serverInfo
  };
})();
