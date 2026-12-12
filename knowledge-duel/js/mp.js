/* 《脑力守护者：知识卡牌对决》V3.0 实时 1v1 联机同步引擎
 * 三模式自动传输：
 * 1. 聊天室嵌入模式 (?embed=chatroom)：通过 ChatBridge 同源 postMessage 中继
 * 2. 局域网 / Web 模式 (http/https)：自动连接同源 /ws 局域网 WebSocket 服务器（支持跨电脑/手机 1v1 PK！）
 * 3. 本地双击模式 (file://)：自动回退至 BroadcastChannel 同机跨标签页测试
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const DATA = KD.DATA;

  let myId = `kd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  let myName = '同学';
  let room = null;
  let isHostFlag = false;
  let version = 0;
  let viewState = null;
  let guestTimer = null;
  let guestLocalEndsAt = 0;
  let guestDuelStartedAt = 0;
  let lastResolutionStamp = '';
  let lastRoundBannerKey = '';
  let lastDrawSeqSeen = 0;
  let rewardedMatchId = '';
  let availableRooms = [];
  let bc = null;

  // LAN WebSocket 通道状态
  let ws = null;
  let wsConnecting = null;
  let wsSeq = 0;
  const wsPending = new Map();

  const listeners = new Map();

  function on(evt, fn) {
    if (!listeners.has(evt)) listeners.set(evt, new Set());
    listeners.get(evt).add(fn);
    return () => listeners.get(evt)?.delete(fn);
  }

  function emit(evt, payload) {
    const set = listeners.get(evt);
    if (!set) return;
    set.forEach((fn) => {
      try { fn(payload); } catch (e) { console.error('[MP]', evt, e); }
    });
  }

  function sanitizeName(name) {
    return String(name || '同学').replace(/[\r\n\t]/g, ' ').trim().slice(0, 16) || '同学';
  }

  function sanitizeChar(charId, fallback) {
    return DATA.CHARACTERS[charId] && !DATA.CHARACTERS[charId].isBoss ? charId : (fallback || 'boy_mage');
  }

  function sanitizeDeckIds(deckIds) {
    if (!Array.isArray(deckIds)) return DATA.STARTER_DECK_IDS.slice();
    const counts = {};
    const out = [];
    for (let i = 0; i < deckIds.length && out.length < DATA.DECK_EXACT_SIZE; i += 1) {
      const id = String(deckIds[i] || '');
      if (!DATA.CARDS[id]) continue;
      if ((counts[id] || 0) >= DATA.MAX_COPIES_PER_CARD) continue;
      counts[id] = (counts[id] || 0) + 1;
      out.push(id);
    }
    return out.length === DATA.DECK_EXACT_SIZE ? out : DATA.STARTER_DECK_IDS.slice();
  }

  function isEmbedded() {
    return !!(KD.ChatBridge && KD.ChatBridge.embedded && KD.ChatBridge.hasRelay);
  }

  function isLanHttpMode() {
    return !isEmbedded() && (location.protocol === 'http:' || location.protocol === 'https:');
  }

  // ===== 局域网 WebSocket 客户端 =====
  function ensureLanWs() {
    if (!isLanHttpMode()) return Promise.resolve(null);
    if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve(ws);
    if (wsConnecting) return wsConnecting;

    wsConnecting = new Promise((resolve) => {
      try {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsPath = location.pathname.startsWith('/knowledge-duel') ? '/knowledge-duel/ws' : '/ws';
        const sock = new WebSocket(`${proto}//${location.host}${wsPath}`);
        const timeout = setTimeout(() => {
          if (sock.readyState !== WebSocket.OPEN) {
            try { sock.close(); } catch (_e) {}
            wsConnecting = null;
            resolve(null);
          }
        }, 4500);

        sock.onopen = () => {
          clearTimeout(timeout);
          ws = sock;
          wsConnecting = null;
          sock.send(JSON.stringify({ type: 'hello', clientId: myId, name: myName }));
          resolve(sock);
        };

        sock.onmessage = (ev) => {
          let msg = null;
          try { msg = JSON.parse(ev.data); } catch (_e) { return; }
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'room_list' && msg.requestId) {
            const fn = wsPending.get(msg.requestId);
            if (fn) { wsPending.delete(msg.requestId); fn({ ok: true, rooms: msg.rooms || [] }); }
            return;
          }
          if (msg.type === 'join_ack' && msg.requestId) {
            const fn = wsPending.get(msg.requestId);
            if (fn) { wsPending.delete(msg.requestId); fn({ ok: !!msg.ok, error: msg.error || '', isHost: !!msg.isHost }); }
            return;
          }
          if (msg.type === 'net_in') {
            handlePacketIn(msg);
            return;
          }
          if (msg.type === 'room_closed') {
            resetAfterRemoteClose(msg.reason || '对手或房主已离开，房间关闭');
            return;
          }
          if (msg.type === 'teacher_locked') {
            if (KD.Auth && KD.Auth.setTeacherLocked) {
              KD.Auth.setTeacherLocked(!!msg.locked);
            }
            return;
          }
        };

        sock.onclose = () => {
          clearTimeout(timeout);
          if (ws === sock) ws = null;
          wsConnecting = null;
          wsPending.forEach((fn) => fn({ ok: false, error: '与局域网服务器断开连接' }));
          wsPending.clear();
        };

        sock.onerror = () => {
          clearTimeout(timeout);
          wsConnecting = null;
          resolve(null);
        };
      } catch (_e) {
        wsConnecting = null;
        resolve(null);
      }
    });
    return wsConnecting;
  }

  async function wsRequest(type, fields) {
    const sock = await ensureLanWs();
    if (!sock || sock.readyState !== WebSocket.OPEN) {
      return { ok: false, error: '无法连接局域网联机服务器，请确认服务已启动' };
    }
    const requestId = `lan_${Date.now().toString(36)}_${(++wsSeq).toString(36)}`;
    return new Promise((resolve) => {
      wsPending.set(requestId, resolve);
      setTimeout(() => {
        if (!wsPending.has(requestId)) return;
        wsPending.delete(requestId);
        resolve({ ok: false, error: '局域网服务器响应超时，请重试' });
      }, 6000);
      sock.send(JSON.stringify({ type, requestId, ...fields }));
    });
  }

  function wsSend(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  // ===== file:// 本地跨标签页回退通道 =====
  function ensureBroadcastChannel() {
    if (isEmbedded() || isLanHttpMode() || bc || typeof BroadcastChannel === 'undefined') return;
    bc = new BroadcastChannel('knowledge_duel_pvp_v1');
    bc.onmessage = (ev) => {
      const msg = ev.data || {};
      if (!msg || msg.senderId === myId) return;
      handleLocalBcMessage(msg);
    };
  }

  function bcPost(msg) {
    ensureBroadcastChannel();
    if (bc) bc.postMessage({ ...msg, senderId: myId });
  }

  function buildPublicSnapshot(st) {
    if (!st) return null;
    const now = Date.now();
    const players = st.players.map((p) => ({
      idx: p.idx,
      side: p.side,
      id: p.id,
      name: p.name,
      charId: p.charId,
      isAI: false,
      hp: p.hp,
      maxHp: p.maxHp,
      shield: p.shield,
      energy: p.energy,
      energyMax: p.energyMax,
      turnsTaken: p.turnsTaken,
      vocabShards: p.vocabShards || 0,
      stance: p.stance || 'none',
      mathChain: p.mathChain || 0,
      mathMulNext: !!p.mathMulNext,
      deckCount: p.deck.length,
      discardCount: p.discard.length,
      exhaustCount: (p.exhaustPile || []).length,
      hand: p.hand.map((c) => ({
        uid: c.uid,
        card_id: c.card_id,
        card_name: c.card_name,
        subject: c.subject,
        grade: c.grade,
        rarity: c.rarity,
        action_type: c.action_type,
        cost: c.cost,
        difficulty_multiplier: c.difficulty_multiplier,
        base_damage: c.base_damage,
        calculated_damage: c.calculated_damage,
        stars: c.stars,
        art: c.art,
        mechanic: c.mechanic || '',
        mechanic_value: c.mechanic_value || 0,
        mechanic_badge: c.mechanic_badge || '',
        draw_count: c.draw_count || 0,
        draw_bank_key: c.draw_bank_key || '',
        combo_bonus_per_chain: c.combo_bonus_per_chain || 0,
        no_question: !!c.no_question,
        exhaust: !!c.exhaust,
        is_combo: !!c.is_combo,
        combo_base_mult: c.combo_base_mult || 0,
        math_rule: c.math_rule || '',
        topic_hint: c.topic_hint,
        scope_label: c.scope_label,
        time_limit_sec: c.time_limit_sec
      })),
      stats: { ...p.stats }
    }));

    let publicDuel = null;
    if (st.activeDuel) {
      const d = st.activeDuel;
      publicDuel = {
        casterIdx: d.casterIdx,
        targetIdx: d.targetIdx,
        card: d.card,
        timeLimitSec: d.timeLimitSec,
        fierceActive: !!d.fierceActive,
        previewBasePower: d.previewBasePower || d.card.calculated_damage,
        secLeft: d.answered ? 0 : Math.max(0, Number(((d.endsAt - now) / 1000).toFixed(1))),
        elapsedSec: d.answered ? 0 : Math.max(0.1, Number(((now - d.startedAt) / 1000).toFixed(1))),
        answered: d.answered,
        chosenIndex: d.chosenIndex,
        isCorrect: d.isCorrect,
        timedOut: d.timedOut,
        isCombo: !!d.isCombo,
        comboBaseMult: d.comboBaseMult || 0,
        comboCorrectCount: d.comboCorrectCount || 0,
        questionSeq: d.questionSeq || 1,
        counterEnabled: true,
        defenderLockedOut: !!d.defenderLockedOut,
        defenderWrongIdx: d.defenderWrongIdx != null ? d.defenderWrongIdx : -1,
        interrupted: !!d.interrupted,
        interruptedByIdx: d.interruptedByIdx,
        interruptBacklash: d.interruptBacklash || 0,
        question: {
          type: d.question.type,
          content: d.question.content,
          equation: d.question.equation || '',
          isComboQuestion: !!d.question.isComboQuestion,
          isAssemble: !!d.question.isAssemble,
          fragments: d.question.fragments || null,
          options: d.question.options,
          time_limit_sec: d.question.time_limit_sec
        }
      };
    }

    const turnSecLeft = st.phase === 'action' && st.phaseEndsAt > 0
      ? Math.max(0, Math.ceil((st.phaseEndsAt - now) / 1000))
      : Math.max(0, Math.ceil((st.turnTimeLeftMs || 0) / 1000));

    return {
      matchId: st.matchId,
      mode: 'online',
      subjectFocus: st.subjectFocus,
      round: st.round,
      activeIdx: st.activeIdx,
      phase: st.phase,
      turnTimeUnlimited: !!st.turnTimeUnlimited,
      players,
      activeDuel: publicDuel,
      lastDrawEvent: st.lastDrawEvent || null,
      turnSecLeft,
      winnerIdx: st.winnerIdx,
      log: st.log.slice(0, 6),
      lastResolution: st.phase === 'resolving' || st.phase === 'gameover' ? st.lastResolution : null,
      resStamp: st.lastResolution
        ? `${st.round}_${st.activeIdx}_${st.lastResolution.card?.uid || ''}_${st.lastResolution.chosenIndex}_${st.lastResolution.finalPower}`
        : ''
    };
  }

  function hydrateGuestView(snap) {
    if (!snap) return null;
    const now = Date.now();
    const players = (snap.players || []).map((p) => ({
      ...p,
      deck: new Array(Math.max(0, Number(p.deckCount) || 0)),
      discard: new Array(Math.max(0, Number(p.discardCount) || 0)),
      exhaustPile: new Array(Math.max(0, Number(p.exhaustCount) || 0))
    }));

    let activeDuel = null;
    if (snap.activeDuel) {
      const d = snap.activeDuel;
      const remMs = (Number(d.secLeft) || 0) * 1000;
      const elapsedMs = (Number(d.elapsedSec) || 0) * 1000;
      activeDuel = { ...d, startedAt: now - elapsedMs, endsAt: now + remMs };
      if (!d.answered) {
        guestLocalEndsAt = now + remMs;
        guestDuelStartedAt = now - elapsedMs;
      }
    } else if (snap.phase === 'action') {
      guestLocalEndsAt = now + (Number(snap.turnSecLeft) || 0) * 1000;
    } else {
      guestLocalEndsAt = 0;
    }

    return {
      ...snap,
      players,
      activeDuel,
      turnTimeLeftMs: (Number(snap.turnSecLeft) || 0) * 1000,
      phaseEndsAt: guestLocalEndsAt
    };
  }

  function startGuestClock() {
    if (guestTimer) clearInterval(guestTimer);
    guestTimer = setInterval(() => {
      if (!viewState || isHostFlag || viewState.phase === 'gameover') return;
      const now = Date.now();
      if (viewState.phase === 'duel' && viewState.activeDuel && !viewState.activeDuel.answered) {
        const d = viewState.activeDuel;
        const remMs = Math.max(0, guestLocalEndsAt - now);
        const elapsedSec = Math.max(0.1, (now - guestDuelStartedAt) / 1000);
        const speedBonus = DATA.calcSpeedBonus(elapsedSec, d.timeLimitSec || 15);
        KD.UI.updateTimerDisplay({
          kind: 'duel',
          secLeft: Number((remMs / 1000).toFixed(remMs < 5000 ? 1 : 0)),
          msLeft: remMs,
          totalMs: (d.timeLimitSec || 15) * 1000,
          elapsedSec,
          speedBonus,
          projectedPower: Math.round((d.previewBasePower || d.card.calculated_damage) * speedBonus.mult)
        });
      } else if (viewState.phase === 'action' && guestLocalEndsAt > 0) {
        const remMs = Math.max(0, guestLocalEndsAt - now);
        KD.UI.updateTimerDisplay({
          kind: 'turn',
          secLeft: Math.ceil(remMs / 1000),
          msLeft: remMs,
          totalMs: DATA.TURN_TIME_LIMIT_SEC * 1000
        });
      }
    }, 150);
  }

  function stopGuestClock() {
    if (guestTimer) {
      clearInterval(guestTimer);
      guestTimer = null;
    }
    guestLocalEndsAt = 0;
  }

  function maybeAwardOnlineCoins(st, mySeatIdx) {
    if (!st || st.phase !== 'gameover' || !KD.Profile || rewardedMatchId === st.matchId) return null;
    rewardedMatchId = st.matchId;
    const me = st.players[mySeatIdx];
    const reward = KD.Profile.awardMatchCoins({
      won: st.winnerIdx === mySeatIdx,
      isBoss: false,
      correctCount: me?.stats?.correctCount || 0,
      fastAnswers: me?.stats?.fastAnswers || 0
    });
    st.rewardInfo = reward;
    return reward;
  }

  function broadcastHostState() {
    if (!room || !isHostFlag) return;
    version += 1;
    const st = KD.Engine.getState();
    const payload = {
      room: {
        code: room.code,
        hostId: room.hostId,
        seats: room.seats.map((s) => (s ? { id: s.id, name: s.name, charId: s.charId, deckLen: (s.deckIds || []).length } : null)),
        subjectFocus: room.subjectFocus,
        started: !!room.started
      },
      snapshot: room.started ? buildPublicSnapshot(st) : null
    };
    const summary = {
      hostName: room.seats[0]?.name || myName,
      players: room.seats.filter(Boolean).length,
      maxPlayers: 2,
      started: !!room.started,
      mode: 'pvp'
    };

    if (isEmbedded()) {
      KD.ChatBridge.sendState(room.code, version, summary, payload);
    } else if (isLanHttpMode()) {
      wsSend({ type: 'net_out', channel: 'state', roomCode: room.code, version, summary, payload });
    } else {
      bcPost({ type: 'state', roomCode: room.code, version, summary, payload });
    }
    emit('roomUpdated', { room, state: st });
  }

  function sendGuestAction(actionPayload) {
    if (!room || isHostFlag) return;
    const body = { ...actionPayload, senderId: myId };
    if (isEmbedded()) {
      KD.ChatBridge.sendAction(room.code, body);
    } else if (isLanHttpMode()) {
      wsSend({ type: 'net_out', channel: 'action', roomCode: room.code, payload: body });
    } else {
      bcPost({ type: 'action', roomCode: room.code, payload: body });
    }
  }

  function handleActionOnHost(payload) {
    if (!room || !isHostFlag || !payload) return;
    const kind = payload.kind;

    if (kind === 'join') {
      const uid = String(payload.senderId || '').slice(0, 48);
      if (!uid) return;
      const safeDeck = sanitizeDeckIds(payload.deckIds);
      if (room.seats[1] && room.seats[1].id === uid) {
        room.seats[1].name = sanitizeName(payload.name);
        room.seats[1].charId = sanitizeChar(payload.charId, 'boy_tech');
        room.seats[1].deckIds = safeDeck;
        broadcastHostState();
        KD.UI.renderOnlineLobbyModal();
        return;
      }
      if (room.seats[1] || room.started) return;
      room.seats[1] = {
        id: uid,
        name: sanitizeName(payload.name),
        charId: sanitizeChar(payload.charId, 'boy_tech'),
        deckIds: safeDeck
      };
      KD.UI.showToast(`${room.seats[1].name} 携 ${safeDeck.length} 张卡组加入了房间 #${room.code}！`);
      broadcastHostState();
      if (!room.started) KD.UI.renderOnlineLobbyModal();
      return;
    }

    if (kind === 'leave') {
      if (room.seats[1] && room.seats[1].id === payload.senderId) {
        const leftName = room.seats[1].name;
        room.seats[1] = null;
        KD.UI.showToast(`${leftName} 离开了房间`);
        if (room.started) {
          KD.Engine.stopMatch();
          room.started = false;
          KD.UI.renderTitleScreen();
        } else {
          KD.UI.renderOnlineLobbyModal();
        }
        broadcastHostState();
      }
      return;
    }

    if (!room.started || !room.seats[1] || payload.senderId !== room.seats[1].id) return;
    const st = KD.Engine.getState();
    if (!st) return;

    // 全卡实时反打：房主正在答题（普通题/诗句拼接/限时连击）时，客机（蓝方 1 号位）可抢先答对令其卡牌失效！
    if (kind === 'counterDuel' || kind === 'interruptCombo' || kind === 'INTERRUPT') {
      if (st.phase === 'duel' && st.activeDuel && !st.activeDuel.answered && st.activeDuel.casterIdx === 0) {
        KD.Engine.attemptCounter(1, payload.answerVal, payload.questionSeq);
      }
      return;
    }

    if (st.activeIdx !== 1) return;

    if (kind === 'playCard' && typeof payload.cardUid === 'string') {
      KD.Engine.playCard(payload.cardUid);
    } else if (kind === 'submitAnswer') {
      const idx = Number(payload.optionIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx <= 3) KD.Engine.submitAnswer(idx, false);
    } else if (kind === 'submitCombo') {
      KD.Engine.submitComboAnswer(payload.answerVal, false, payload.questionSeq);
    } else if (kind === 'endTurn') {
      KD.Engine.endTurn(false);
    }
  }

  function applyStateOnGuest(packet) {
    if (!room || isHostFlag || !packet || !packet.payload) return;
    const { room: remoteRoom, snapshot } = packet.payload;
    if (!remoteRoom || remoteRoom.code !== room.code) return;

    room = remoteRoom;

    if (!remoteRoom.started || !snapshot) {
      viewState = null;
      stopGuestClock();
      KD.UI.renderOnlineLobbyModal();
      return;
    }

    const modal = document.getElementById('modal-root');
    if (modal && snapshot.phase !== 'gameover') modal.classList.add('hidden');

    viewState = hydrateGuestView(snapshot);
    startGuestClock();
    KD.UI.renderBattleScreen(viewState);

    const turnKey = `${snapshot.round}_${snapshot.activeIdx}`;
    if (snapshot.phase === 'action' && turnKey !== lastRoundBannerKey) {
      lastRoundBannerKey = turnKey;
      KD.Audio.playSfx('turnStart');
      const ap = viewState.players[snapshot.activeIdx];
      KD.UI.showTurnBanner(`第 ${snapshot.round} 回合 · ${ap.name}`, `能量 ${ap.energy}/${ap.energyMax} · 抽 1 张牌`);
    }

    if (snapshot.lastDrawEvent && snapshot.lastDrawEvent.seq && snapshot.lastDrawEvent.seq !== lastDrawSeqSeen) {
      lastDrawSeqSeen = snapshot.lastDrawEvent.seq;
      if (snapshot.lastDrawEvent.playerIdx === 1 && KD.DrawAnim && KD.DrawAnim.playDrawAnimation) {
        KD.DrawAnim.playDrawAnimation(snapshot.lastDrawEvent);
      }
    }

    if (snapshot.lastResolution && snapshot.resStamp && snapshot.resStamp !== lastResolutionStamp) {
      lastResolutionStamp = snapshot.resStamp;
      KD.UI.handleResolutionFeedback(snapshot.lastResolution);
    }

    if (snapshot.phase === 'gameover') {
      stopGuestClock();
      maybeAwardOnlineCoins(viewState, 1);
      setTimeout(() => KD.UI.showMatchResultModal(viewState), 750);
    }
  }

  function handlePacketIn(packet) {
    if (!packet) return;
    if (packet.channel === 'action' && isHostFlag) handleActionOnHost(packet.payload);
    else if (packet.channel === 'state' && !isHostFlag) applyStateOnGuest(packet);
  }

  function handleLocalBcMessage(msg) {
    if (msg.type === 'ping_rooms' && room && isHostFlag && !room.started) {
      bcPost({
        type: 'pong_room',
        roomInfo: {
          code: room.code,
          hostName: room.seats[0]?.name || myName,
          players: room.seats.filter(Boolean).length,
          maxPlayers: 2
        }
      });
      return;
    }
    if (msg.type === 'pong_room' && msg.roomInfo) {
      const idx = availableRooms.findIndex((r) => r.code === msg.roomInfo.code);
      if (idx === -1) availableRooms.push(msg.roomInfo);
      else availableRooms[idx] = msg.roomInfo;
      return;
    }
    if (!room || msg.roomCode !== room.code) return;
    if (msg.type === 'action' && isHostFlag) handleActionOnHost(msg.payload);
    else if (msg.type === 'state' && !isHostFlag) applyStateOnGuest(msg);
  }

  async function createRoom(nick, charId, subjectFocus) {
    myName = sanitizeName(nick);
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (isEmbedded()) {
      const ack = await KD.ChatBridge.joinRoom(code);
      if (!ack.ok) return { ok: false, error: ack.error || '无法创建房间' };
    } else if (isLanHttpMode()) {
      const ack = await wsRequest('join_room', { roomCode: code, create: true, hostName: myName });
      if (!ack.ok) return { ok: false, error: ack.error || '无法创建局域网房间' };
    } else {
      ensureBroadcastChannel();
    }

    isHostFlag = true;
    version = 0;
    viewState = null;
    const myDeck = KD.Profile ? KD.Profile.getActiveDeckIds() : DATA.STARTER_DECK_IDS.slice();
    room = {
      code,
      hostId: myId,
      subjectFocus: subjectFocus || 'All',
      started: false,
      seats: [
        { id: myId, name: myName, charId: sanitizeChar(charId, 'boy_mage'), deckIds: sanitizeDeckIds(myDeck) },
        null
      ]
    };
    broadcastHostState();
    return { ok: true, room };
  }

  async function joinRoom(code, nick, charId) {
    const cleanCode = String(code || '').trim();
    if (!/^\d{4,6}$/.test(cleanCode)) return { ok: false, error: '无效房间号' };
    myName = sanitizeName(nick);
    const cleanChar = sanitizeChar(charId, 'boy_tech');
    const myDeck = KD.Profile ? KD.Profile.getActiveDeckIds() : DATA.STARTER_DECK_IDS.slice();

    if (isEmbedded()) {
      const ack = await KD.ChatBridge.joinRoom(cleanCode);
      if (!ack.ok) return { ok: false, error: ack.error || '加入房间失败' };
    } else if (isLanHttpMode()) {
      const ack = await wsRequest('join_room', { roomCode: cleanCode, create: false, name: myName });
      if (!ack.ok) return { ok: false, error: ack.error || '加入局域网房间失败' };
    } else {
      ensureBroadcastChannel();
    }

    isHostFlag = false;
    viewState = null;
    lastResolutionStamp = '';
    lastRoundBannerKey = '';
    lastDrawSeqSeen = 0;
    room = {
      code: cleanCode,
      hostId: '',
      subjectFocus: 'All',
      started: false,
      seats: [null, { id: myId, name: myName, charId: cleanChar, deckIds: myDeck }]
    };

    sendGuestAction({ kind: 'join', name: myName, charId: cleanChar, deckIds: myDeck });
    setTimeout(() => {
      if (room && !isHostFlag && !room.seats[0]) {
        sendGuestAction({ kind: 'join', name: myName, charId: cleanChar, deckIds: myDeck });
      }
    }, 550);
    return { ok: true, room };
  }

  async function refreshRooms() {
    if (isEmbedded()) {
      availableRooms = await KD.ChatBridge.listRooms();
      return availableRooms;
    }
    if (isLanHttpMode()) {
      const res = await wsRequest('list_rooms', {});
      availableRooms = res.ok ? (res.rooms || []) : [];
      return availableRooms;
    }
    availableRooms = [];
    bcPost({ type: 'ping_rooms' });
    await new Promise((r) => setTimeout(r, 260));
    return availableRooms;
  }

  async function quickMatch(nick, charId) {
    const roomsList = await refreshRooms();
    const openRoom = (roomsList || []).find((r) => !r.started && (r.players || 1) < (r.maxPlayers || 2));
    if (openRoom && openRoom.code) {
      return joinRoom(openRoom.code, nick, charId);
    }
    return createRoom(nick, charId, 'All');
  }

  function startOnlineMatch(subjectFocus) {
    if (!room || !isHostFlag || !room.seats[0] || !room.seats[1]) return;
    room.subjectFocus = subjectFocus || room.subjectFocus || 'All';
    room.started = true;
    lastResolutionStamp = '';
    lastRoundBannerKey = '';
    lastDrawSeqSeen = 0;
    rewardedMatchId = '';

    KD.Engine.startMatch({
      mode: 'online',
      subjectFocus: room.subjectFocus,
      p0: {
        id: room.seats[0].id,
        name: room.seats[0].name,
        charId: room.seats[0].charId,
        customDeckIds: room.seats[0].deckIds
      },
      p1: {
        id: room.seats[1].id,
        name: room.seats[1].name,
        charId: room.seats[1].charId,
        customDeckIds: room.seats[1].deckIds
      }
    });
    broadcastHostState();
  }

  function leaveRoom() {
    if (!room) return;
    const code = room.code;
    if (!isHostFlag) sendGuestAction({ kind: 'leave' });
    if (isEmbedded()) KD.ChatBridge.leaveRoom(code);
    else if (isLanHttpMode()) wsSend({ type: 'leave_room', roomCode: code });
    room = null;
    isHostFlag = false;
    viewState = null;
    stopGuestClock();
    KD.Engine.stopMatch();
  }

  function resetAfterRemoteClose(reason) {
    room = null;
    isHostFlag = false;
    viewState = null;
    stopGuestClock();
    KD.Engine.stopMatch();
    KD.UI.showToast(reason || '联机房间已关闭');
    document.getElementById('modal-root')?.classList.add('hidden');
    KD.UI.renderTitleScreen();
  }

  KD.Engine.on('stateChanged', (st) => {
    if (!room || !room.started || !isHostFlag) return;
    KD.UI.renderBattleScreen(st);
    broadcastHostState();
  });

  KD.Engine.on('turnStarted', (info, st) => {
    if (!room || !room.started || !isHostFlag) return;
    KD.Audio.playSfx('turnStart');
    const p = st.players[info.playerIdx];
    KD.UI.showTurnBanner(`第 ${st.round} 回合 · ${p.name}`, `能量 ${p.energy}/${p.energyMax} · 抽 1 张牌`);
  });

  KD.Engine.on('cardDrawn', (drawInfo) => {
    if (!room || !room.started || !isHostFlag) return;
    if (drawInfo && drawInfo.playerIdx === 0 && KD.DrawAnim && KD.DrawAnim.playDrawAnimation) {
      KD.DrawAnim.playDrawAnimation(drawInfo);
    }
  });

  KD.Engine.on('matchEnded', (_info, st) => {
    if (!room || !room.started || !isHostFlag) return;
    maybeAwardOnlineCoins(st, 0);
    broadcastHostState();
    setTimeout(() => KD.UI.showMatchResultModal(st), 750);
  });

  KD.MP = {
    on,
    isLanHttpMode,
    setIdentity(user) {
      if (!user) return;
      if (user.id) myId = String(user.id).slice(0, 48);
      if (user.name) myName = sanitizeName(user.name);
      if (KD.UI) KD.UI.setDefaultIdentity({ id: myId, name: myName });
    },
    getMyId: () => myId,
    isHost: () => isHostFlag,
    isInRoom: () => !!room,
    isInOnlineMatch: () => !!(room && room.started),
    getMySeatIdx: () => (isHostFlag ? 0 : 1),
    getRoom: () => room,
    getAvailableRooms: () => availableRooms,
    getViewState: () => (isHostFlag ? KD.Engine.getState() : viewState),
    createRoom,
    joinRoom,
    quickMatch,
    refreshRooms,
    startOnlineMatch,
    leaveRoom,
    resetAfterRemoteClose,
    getTransportLabel() {
      if (isEmbedded()) return '聊天室实时同步';
      if (isLanHttpMode()) return (ws && ws.readyState === WebSocket.OPEN) ? '🟢 WebSocket 已连接' : '🟡 WebSocket 就绪';
      return '本地跨标签页通道';
    },
    sendPlayCard(cardUid) {
      if (isHostFlag) KD.Engine.playCard(cardUid);
      else sendGuestAction({ kind: 'playCard', cardUid });
    },
    sendSubmitAnswer(optionIdx) {
      if (isHostFlag) KD.Engine.submitAnswer(optionIdx, false);
      else sendGuestAction({ kind: 'submitAnswer', optionIdx });
    },
    sendSubmitCombo(answerVal, questionSeq) {
      if (isHostFlag) KD.Engine.submitComboAnswer(answerVal, false, questionSeq);
      else sendGuestAction({ kind: 'submitCombo', answerVal, questionSeq });
    },
    sendCounter(answerVal, questionSeq) {
      if (isHostFlag) {
        KD.Engine.attemptCounter(0, answerVal, questionSeq);
      } else {
        sendGuestAction({ kind: 'counterDuel', answerVal, questionSeq });
      }
    },
    sendInterruptCombo(answerVal, questionSeq) {
      if (isHostFlag) {
        KD.Engine.attemptCounter(0, answerVal, questionSeq);
      } else if (isLanHttpMode() && ws && ws.readyState === WebSocket.OPEN && room) {
        wsSend({ type: 'INTERRUPT', roomCode: room.code, senderId: myId, answerVal, questionSeq });
      } else {
        sendGuestAction({ kind: 'INTERRUPT', answerVal, questionSeq });
      }
    },
    sendEndTurn() {
      if (isHostFlag) KD.Engine.endTurn(false);
      else sendGuestAction({ kind: 'endTurn' });
    },
    handleChatPacket: handlePacketIn,
    promoteHost(newHostId, roomCode) {
      if (!room || room.code !== roomCode) return;
      if (newHostId === myId) {
        KD.UI.showToast('原房主已离开，房间已解散，请重新开房。');
        leaveRoom();
        KD.UI.renderTitleScreen();
      }
    }
  };
})();
