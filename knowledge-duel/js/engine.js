/* 《脑力守护者：知识卡牌对决》V3.0 核心战斗状态机
 * - 三大学科派系完整规则（数学算子连击+几何裂变 / 语文肃杀&空灵意境+千古绝唱 / 英语词汇碎片+免答题消耗单词大爆炸）
 * - 连续线性时间奖励公式：TimeBonus = 1.0 + ((Tmax - Tused) / Tmax) * 0.5
 * - 严格 15 张卡组循环 + 消耗牌堆（Exhaust）
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const DATA = KD.DATA;

  const listeners = new Map();
  let state = null;
  let tickTimer = null;
  let pendingTimers = new Set();
  let duelTimers = new Set();
  let drawSeq = 0;

  function scheduleDuel(fn, ms) {
    const id = setTimeout(() => {
      duelTimers.delete(id);
      pendingTimers.delete(id);
      fn();
    }, ms);
    duelTimers.add(id);
    pendingTimers.add(id);
    return id;
  }

  function clearDuelTimers() {
    duelTimers.forEach((id) => {
      clearTimeout(id);
      pendingTimers.delete(id);
    });
    duelTimers.clear();
  }

  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => listeners.get(event)?.delete(fn);
  }

  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set) return;
    set.forEach((fn) => {
      try { fn(payload, state); } catch (err) { console.error('[Engine]', event, err); }
    });
  }

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  }

  function clearAllTimers() {
    pendingTimers.forEach((id) => clearTimeout(id));
    pendingTimers.clear();
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function buildAiDeck(preset) {
    const grades = (preset && preset.gradePool) || ['g12', 'g34'];
    const pool = DATA.CARD_LIST.filter((c) => grades.includes(c.grade));
    const ids = [];
    const low = pool.filter((c) => c.cost === 1);
    const mid = pool.filter((c) => c.cost === 2);
    const hi = pool.filter((c) => c.cost === 3);
    const addUpTo = (arr, limit) => {
      for (let i = 0; i < arr.length && ids.length < limit; i += 1) {
        ids.push(arr[i].card_id);
        if (ids.length < limit && arr[i].cost === 1) ids.push(arr[i].card_id);
      }
    };
    addUpTo(low, 7);
    addUpTo(mid, 12);
    addUpTo(hi, DATA.DECK_EXACT_SIZE);
    while (ids.length < DATA.DECK_EXACT_SIZE) {
      ids.push(DATA.STARTER_DECK_IDS[ids.length % DATA.STARTER_DECK_IDS.length]);
    }
    return DATA.buildDeckFromIds(ids.slice(0, DATA.DECK_EXACT_SIZE));
  }

  function makePlayer(idx, cfg) {
    const charDef = DATA.CHARACTERS[cfg.charId] || DATA.CHARACTERS[idx === 0 ? 'boy_mage' : 'boy_tech'];
    const maxHp = cfg.maxHp || (charDef.isBoss ? DATA.BOSS_MAX_HP : DATA.DEFAULT_MAX_HP);

    let deck;
    if (Array.isArray(cfg.customDeckIds) && cfg.customDeckIds.length === DATA.DECK_EXACT_SIZE) {
      deck = DATA.buildDeckFromIds(cfg.customDeckIds);
    } else if (cfg.isAI && cfg.aiPreset) {
      deck = buildAiDeck(cfg.aiPreset);
    } else if (cfg.subjectFocus && (DATA.SUBJECTS[cfg.subjectFocus] || cfg.subjectFocus === 'Combo')) {
      deck = DATA.buildFactionDeck(cfg.subjectFocus);
    } else if (!cfg.isAI && idx === 0 && KD.Profile) {
      deck = DATA.buildDeckFromIds(KD.Profile.getActiveDeckIds());
    } else {
      deck = DATA.buildDeckFromIds(DATA.STARTER_DECK_IDS);
    }

    return {
      idx,
      side: idx === 0 ? 'red' : 'blue',
      id: cfg.id || `p${idx}`,
      name: String(cfg.name || (idx === 0 ? '红方同学' : '蓝方同学')).slice(0, 18),
      charId: charDef.id,
      isAI: !!cfg.isAI,
      hp: maxHp,
      maxHp,
      shield: 0,
      energy: 0,
      energyMax: 0,
      turnsTaken: 0,
      // 三大派系专属状态
      vocabShards: 0,      // 🌍 英语：词汇碎片层数（跨回合保留直至引爆）
      stance: 'none',      // 📜 语文：'none' | 'fierce'(肃杀) | 'serene'(空灵)
      mathChain: 0,        // 📐 数学：本回合算子连击数 n（回合初重置）
      mathMulNext: false,  // 📐 数学：本回合下张数学卡威力翻倍（回合初重置）
      deck,
      hand: [],
      discard: [],
      exhaustPile: [],
      stats: {
        dmgDealt: 0,
        shieldGained: 0,
        healed: 0,
        correctCount: 0,
        wrongCount: 0,
        fastAnswers: 0,
        cardsPlayed: 0,
        counterCount: 0,
        streak: 0,
        maxStreak: 0
      }
    };
  }

  function drawOneCard(player) {
    if (!player) return null;
    if (player.hand.length >= DATA.MAX_HAND_SIZE) return null;
    if (player.deck.length === 0) {
      if (player.discard.length === 0) return null;
      player.deck = DATA.shuffle(player.discard);
      player.discard = [];
      if (state) pushLog(`🔄 ${player.name} 弃牌堆洗回牌库（${player.deck.length} 张）`);
    }
    const card = player.deck.pop();
    if (!card) return null;
    player.hand.push(card);
    return card;
  }

  function ensureOpeningOneCost(player) {
    if (!player) return;
    const hasOneCost = player.hand.some((c) => c.cost === 1 && !c.is_special_token);
    if (hasOneCost) return;
    const idxInDeck = player.deck.findIndex((c) => c.cost === 1);
    if (idxInDeck === -1) return;
    const swapIdx = player.hand.findIndex((c) => c.cost > 1 && !c.is_special_token);
    if (swapIdx === -1) return;
    const swapCard = player.deck.splice(idxInDeck, 1)[0];
    player.deck.unshift(player.hand[swapIdx]);
    player.hand[swapIdx] = swapCard;
  }

  function dealOpeningHands(p0, p1) {
    // 先手玩家：开局发 3 张牌（第 1 回合开始抽 1 张 = 4 张牌）
    const firstCnt = DATA.OPENING_HAND_FIRST || 3;
    for (let i = 0; i < firstCnt; i += 1) {
      drawOneCard(p0);
    }
    ensureOpeningOneCost(p0);

    // 后手玩家：开局发 3 张牌 + 1 张【灵感能量币】= 4 张牌（轮到其第 1 回合抽 1 张 = 5 张牌）
    const secondCnt = DATA.OPENING_HAND_SECOND || 3;
    for (let i = 0; i < secondCnt; i += 1) {
      drawOneCard(p1);
    }
    ensureOpeningOneCost(p1);
    if (DATA.createEnergyCoinCard) {
      p1.hand.push(DATA.createEnergyCoinCard());
    }
  }

  function hasPlayableCard(player) {
    return player.hand.some((c) => c.cost <= player.energy);
  }

  // 计算卡牌在当前玩家派系状态与敌方学科特质下的实时“基础预览威力”（不含时间加成）
  function previewCardBasePower(card, caster, target) {
    if (!card || !caster) return card ? card.calculated_damage : 0;
    let power = card.calculated_damage;
    const isAttack = !DATA.isDefensiveCard(card);

    if (card.is_combo || card.mechanic === 'math_time_combo') {
      power = card.combo_base_mult || card.calculated_damage;
      if (caster.mathMulNext) power = Math.round(power * (DATA.MATH_MUL_COMBO_FACTOR || 1.4));
    } else if (card.mechanic === 'vocab_explosion') {
      power = caster.vocabShards > 0
        ? DATA.VOCAB_EXPLOSION_PER_SHARD * caster.vocabShards
        : DATA.VOCAB_EXPLOSION_MIN_DMG;
    } else if (card.mechanic === 'math_fission') {
      const steps = DATA.MATH_FISSION_STEPS || [14, 24, 40, 64];
      const effChain = Math.min(steps.length - 1, caster.mathChain + (caster.mathMulNext ? 1 : 0));
      power = steps[effChain];
    } else if (card.subject === 'Math') {
      power = card.calculated_damage + (card.combo_bonus_per_chain || 0) * caster.mathChain;
      if (caster.mathMulNext) power = Math.round(power * (DATA.MATH_MUL_FACTOR || 1.6));
    } else if (card.mechanic === 'en_tense_storm') {
      power = card.calculated_damage + (DATA.EN_TENSE_STORM_PER_SHARD || 3) * (caster.vocabShards || 0);
    } else if (card.mechanic === 'en_spell_pierce' && (caster.vocabShards || 0) >= 2) {
      power = card.calculated_damage + (DATA.EN_SPELL_PIERCE_BONUS || 5);
    }

    if (caster.stance === 'fierce' && isAttack) {
      power = Math.round(power * (DATA.FIERCE_DMG_MULT || 1.6));
    }

    if (isAttack && target && target.trait) {
      const tr = target.trait;
      if (Array.isArray(tr.immuneSubjects) && tr.immuneSubjects.includes(card.subject)) {
        return 0;
      }
      if (tr.weakSubjects && tr.weakSubjects[card.subject] > 1) {
        power = Math.round(power * tr.weakSubjects[card.subject]);
      } else if (tr.nonWeakMult && tr.nonWeakMult < 1) {
        power = Math.round(power * tr.nonWeakMult);
      }
    }
    return Math.round(power);
  }

  function applyTargetTraitModifier(card, target, rawPower, factionNotes) {
    const out = { power: rawPower, immuneBlocked: false, weaknessMult: 1, resistedMult: 1 };
    if (!target || !target.trait || DATA.isDefensiveCard(card)) return out;
    const tr = target.trait;
    const subjName = (DATA.SUBJECTS[card.subject] && DATA.SUBJECTS[card.subject].name) || card.subject;
    if (Array.isArray(tr.immuneSubjects) && tr.immuneSubjects.includes(card.subject)) {
      out.power = 0;
      out.immuneBlocked = true;
      if (factionNotes) factionNotes.push(`🚫 对手触发【${tr.name}】：免疫${subjName}伤害（0 伤）！`);
      return out;
    }
    if (tr.weakSubjects && tr.weakSubjects[card.subject] > 1) {
      const m = tr.weakSubjects[card.subject];
      out.power = Math.round(rawPower * m);
      out.weaknessMult = m;
      if (factionNotes) factionNotes.push(`🎯 命中【${tr.name}】弱点：${subjName}特攻 ×${m.toFixed(1)}！`);
      return out;
    }
    if (tr.nonWeakMult && tr.nonWeakMult < 1) {
      out.power = Math.max(1, Math.round(rawPower * tr.nonWeakMult));
      out.resistedMult = tr.nonWeakMult;
      if (factionNotes) factionNotes.push(`🛡️ 对手【${tr.name}】减伤 ×${tr.nonWeakMult}（换弱点学科可破壁！）`);
    }
    return out;
  }

  function startMatch(options) {
    if (KD.Auth && KD.Auth.isTeacherLocked && KD.Auth.isTeacherLocked()) {
      return null;
    }
    clearAllTimers();
    const opts = options || {};
    const mode = opts.mode || 'ai';
    const isAiOpponent = mode === 'ai' || mode === 'campaign';
    const campaignStage = mode === 'campaign' ? (opts.campaignStage || (KD.Campaign && KD.Campaign.getStage(opts.campaignStageId))) : null;
    const aiPreset = opts.aiPresetObj
      || (campaignStage && campaignStage.aiPreset)
      || DATA.AI_PRESETS[opts.aiPreset || 'normal']
      || DATA.AI_PRESETS.normal;
    const subjectFocus = opts.subjectFocus || 'All';

    // 每场闯关开局均保证我方满血出战
    const p0 = makePlayer(0, {
      id: opts.p0?.id || 'red_local',
      name: opts.p0?.name || '红方学者',
      charId: opts.p0?.charId || 'boy_mage',
      customDeckIds: opts.p0?.customDeckIds,
      maxHp: opts.p0?.maxHp || DATA.DEFAULT_MAX_HP,
      isAI: false,
      subjectFocus
    });

    const p1Char = isAiOpponent && aiPreset.charId
      ? aiPreset.charId
      : (opts.p1?.charId || 'boy_tech');

    const p1 = makePlayer(1, {
      id: opts.p1?.id || (isAiOpponent ? 'ai_opponent' : 'blue_local'),
      name: opts.p1?.name || (isAiOpponent ? aiPreset.name : '蓝方学者'),
      charId: p1Char,
      customDeckIds: opts.p1?.customDeckIds,
      isAI: isAiOpponent,
      aiPreset: isAiOpponent ? aiPreset : null,
      maxHp: opts.p1?.maxHp || (isAiOpponent ? aiPreset.maxHp : DATA.DEFAULT_MAX_HP),
      subjectFocus: mode === 'campaign' ? 'All' : subjectFocus
    });

    if (campaignStage && campaignStage.trait) {
      p1.trait = campaignStage.trait;
    }

    state = {
      matchId: `kd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      mode,
      campaignStageId: campaignStage ? campaignStage.id : null,
      campaignStage: campaignStage || null,
      campaignResult: null,
      fullHpRestored: false,
      aiPresetId: aiPreset.id,
      aiPresetObj: aiPreset,
      subjectFocus,
      turnTimeUnlimited: mode === 'campaign',
      round: 0,
      activeIdx: 0,
      phase: 'starting',
      players: [p0, p1],
      activeDuel: null,
      lastDrawEvent: null,
      turnTimeLeftMs: mode === 'campaign' ? 0 : DATA.TURN_TIME_LIMIT_SEC * 1000,
      phaseEndsAt: 0,
      winnerIdx: null,
      rewardInfo: null,
      log: [],
      usedQuestionIds: new Set(),
      lastResolution: null,
      startedAt: Date.now()
    };

    // 开局发牌：先手 3 张，后手 3 张 + 1 张【灵感能量币】= 4 张
    dealOpeningHands(p0, p1);
    pushLog(`🎴 开局发牌：${p0.name} 先手 3 张，${p1.name} 后手 4 张（含【灵感能量币】）`);

    emit('matchStarted', state);
    startClockLoop();
    startTurn(0);
    return state;
  }

  function startClockLoop() {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      if (!state || state.phase === 'gameover') return;
      const now = Date.now();

      if (state.phase === 'duel' && state.activeDuel && !state.activeDuel.answered) {
        const duel = state.activeDuel;
        const caster = state.players[duel.casterIdx];
        const remMs = Math.max(0, duel.endsAt - now);
        const elapsedSec = Math.max(0.1, (now - duel.startedAt) / 1000);
        const speedBonus = DATA.calcSpeedBonus(elapsedSec, duel.timeLimitSec);
        let aiClashRatio = 0;
        if (caster && !caster.isAI && duel.aiCounterActive && duel.aiCounterDurationMs > 0) {
          aiClashRatio = Math.max(0, Math.min(1, (now - (duel.questionStartedAt || duel.startedAt || now)) / duel.aiCounterDurationMs));
        } else if (caster && caster.isAI && duel.aiCastDurationMs > 0) {
          aiClashRatio = Math.max(0, Math.min(1, (now - (duel.questionStartedAt || duel.startedAt || now)) / duel.aiCastDurationMs));
        }
        const proj = duel.isCombo
          ? Math.round(
            Math.min(DATA.COMBO_MAX_HITS_CAP || 8, duel.comboCorrectCount) *
            duel.comboBaseMult *
            (duel.fierceActive ? (DATA.FIERCE_DMG_MULT || 1.6) : 1) *
            (caster?.mathMulNext ? (DATA.MATH_MUL_COMBO_FACTOR || 1.4) : 1)
          )
          : Math.round(duel.previewBasePower * speedBonus.mult);
        emit('timerTick', {
          kind: 'duel',
          isCombo: !!duel.isCombo,
          casterIdx: duel.casterIdx,
          isAiCasting: !!(caster && caster.isAI),
          aiCounterActive: !!duel.aiCounterActive,
          comboCorrectCount: duel.comboCorrectCount || 0,
          aiClashRatio,
          secLeft: Number((remMs / 1000).toFixed(remMs < 5000 ? 1 : 0)),
          msLeft: remMs,
          totalMs: duel.timeLimitSec * 1000,
          elapsedSec,
          speedBonus,
          projectedPower: proj
        });
        if (remMs <= 0) {
          if (duel.isCombo) {
            submitComboAnswer(null, true);
          } else {
            submitAnswer(-1, true);
          }
        }
        return;
      }

      if (state.phase === 'action' && !state.turnTimeUnlimited && state.phaseEndsAt > 0) {
        const remMs = Math.max(0, state.phaseEndsAt - now);
        state.turnTimeLeftMs = remMs;
        emit('timerTick', {
          kind: 'turn',
          secLeft: Math.ceil(remMs / 1000),
          msLeft: remMs,
          totalMs: DATA.TURN_TIME_LIMIT_SEC * 1000
        });
        if (remMs <= 0 && !state.players[state.activeIdx].isAI) {
          pushLog(`${state.players[state.activeIdx].name} 回合超时，自动切换回合。`);
          endTurn(true);
        }
      }
    }, 150);
  }

  function pushLog(text) {
    if (!state) return;
    state.log.unshift({ text, ts: Date.now() });
    if (state.log.length > 24) state.log.length = 24;
  }

  function startTurn(playerIdx) {
    if (!state || state.phase === 'gameover') return;
    state.activeIdx = playerIdx;
    if (playerIdx === 0) state.round += 1;

    const p = state.players[playerIdx];
    p.turnsTaken += 1;
    p.energyMax = Math.min(DATA.MAX_ENERGY_CAP, p.turnsTaken);
    p.energy = p.energyMax;
    // 本回合数学算子连击重置（词汇碎片与语文意境跨回合保留！）
    p.mathChain = 0;
    p.mathMulNext = false;

    // 炉石风格抽牌：每回合开始抽 1 张牌（先手首回合 3+1=4 张，后手首回合 4+1=5 张）
    const drawnCard = drawOneCard(p);
    state.lastDrawEvent = drawnCard
      ? { seq: ++drawSeq, playerIdx, card: drawnCard, deckCount: p.deck.length, handIndex: p.hand.length - 1 }
      : null;

    state.activeDuel = null;
    state.lastResolution = null;
    state.turnTimeLeftMs = state.turnTimeUnlimited ? 0 : DATA.TURN_TIME_LIMIT_SEC * 1000;
    state.phaseEndsAt = state.turnTimeUnlimited ? 0 : (Date.now() + state.turnTimeLeftMs);

    pushLog(`第 ${state.round} 回合 · ${p.name} 行动（能量 ${p.energy}/${p.energyMax}${drawnCard ? '，抽 1 张牌' : '，手牌已满'}）`);
    enterActionPhase(drawnCard);
  }

  function enterActionPhase(drawnCard) {
    if (!state || state.phase === 'gameover') return;
    state.phase = 'action';
    state.phaseEndsAt = state.turnTimeUnlimited ? 0 : (Date.now() + state.turnTimeLeftMs);
    emit('turnStarted', { playerIdx: state.activeIdx, drawnCard: drawnCard || null });
    emit('stateChanged', state);
    if (drawnCard && state.lastDrawEvent) {
      emit('cardDrawn', state.lastDrawEvent);
    }

    const active = state.players[state.activeIdx];
    if (active.isAI) {
      schedule(() => runAiStep(), 920);
    }
  }

  async function playCard(cardUid, opts) {
    if (KD.Auth && KD.Auth.isTeacherLocked && KD.Auth.isTeacherLocked()) {
      return { ok: false, error: '老师已暂停《知识大乱斗》' };
    }
    if (!state || state.phase !== 'action') return { ok: false, error: '当前阶段不可出牌' };
    const casterIdx = state.activeIdx;
    const caster = state.players[casterIdx];
    const cardIdx = caster.hand.findIndex((c) => c.uid === cardUid);
    if (cardIdx === -1) return { ok: false, error: '手牌中未找到该卡牌' };

    const card = caster.hand[cardIdx];
    if (caster.energy < card.cost) return { ok: false, error: '能量不足，无法打出此牌' };

    if (!state.turnTimeUnlimited && state.phaseEndsAt > 0) {
      state.turnTimeLeftMs = Math.max(5000, state.phaseEndsAt - Date.now());
      state.phaseEndsAt = 0;
    }

    caster.energy -= card.cost;
    caster.hand.splice(cardIdx, 1);

    // ===== 特例 1：后手专属【灵感能量币】—— 0费免答题，本回合额外 +1 能量 + 消耗 =====
    if (card.no_question && card.mechanic === 'gain_energy') {
      return resolveInstantEnergyCoin(casterIdx, card);
    }

    const targetIdx = DATA.isDefensiveCard(card) ? casterIdx : (1 - casterIdx);

    // ===== 特例 2：英语终结技【单词大爆炸】—— 免答题直接引爆碎片 + 消耗 (Exhaust) =====
    if (card.no_question && card.mechanic === 'vocab_explosion') {
      return resolveInstantVocabExplosion(casterIdx, targetIdx, card);
    }

    const question = opts && opts.prebuiltQuestion
      ? opts.prebuiltQuestion
      : await KD.Questions.fetchQuestion(card, state.usedQuestionIds);

    if (!state || state.phase === 'gameover') return { ok: false, error: '对局已结束' };

    const isCombo = !!(card.is_combo || card.mechanic === 'math_time_combo');
    const isPveCampaign = state.mode === 'campaign';
    const baseLimit = isCombo
      ? ((card.time_limit_sec || DATA.COMBO_TIME_LIMIT_SEC) + (isPveCampaign ? (DATA.PVE_COMBO_EXTRA_SEC || 10) : 0))
      : (isPveCampaign
        ? Math.max(question.time_limit_sec || 0, card.time_limit_sec || 0, DATA.PVE_QUESTION_TIME_LIMIT_SEC || 30)
        : (question.time_limit_sec || card.time_limit_sec || DATA.QUESTION_TIME_LIMIT_SEC));
    const fierceActive = caster.stance === 'fierce';
    const timeLimitSec = fierceActive ? Number((baseLimit * (DATA.FIERCE_TIME_RATIO || 0.6)).toFixed(1)) : baseLimit;
    const targetObj = state.players[targetIdx];
    const previewBasePower = previewCardBasePower(card, caster, targetObj);
    const now = Date.now();
    const isAiBattle = state.mode === 'ai' || state.mode === 'campaign';
    const activePreset = state.aiPresetObj || DATA.AI_PRESETS[state.aiPresetId] || DATA.AI_PRESETS.normal;
    const comboTimeScale = isCombo ? Math.max(1, timeLimitSec / DATA.COMBO_TIME_LIMIT_SEC) : 1;

    // 渐进式 NPC 反打判定：PvE 前期关卡 npcCounterChance=0（基本不反打），后期逐步递增！
    let aiCounterActive = false;
    let aiCounterDurationMs = 0;
    if (isAiBattle && !caster.isAI) {
      const counterChance = activePreset.npcCounterChance != null ? activePreset.npcCounterChance : 0;
      if (counterChance > 0 && Math.random() < counterChance) {
        aiCounterActive = true;
        const rawCounterMs = activePreset.npcCounterMs || activePreset.interruptMs || 9500;
        const jitter = Math.floor(Math.random() * 1400) - 400;
        const maxWait = Math.max(4000, Math.round(timeLimitSec * 1000) - 1200);
        aiCounterDurationMs = Math.max(3600, Math.min(maxWait, Math.round(rawCounterMs * comboTimeScale) + jitter));
      }
    }

    let aiCastDurationMs = 0;
    if (!isCombo && caster.isAI) {
      const baseThink = activePreset.thinkMs || 6200;
      aiCastDurationMs = Math.max(3200, Math.min(Math.round(timeLimitSec * 1000) - 1500, baseThink + Math.floor(Math.random() * 1100)));
    }

    clearDuelTimers();
    state.phase = 'duel';
    state.activeDuel = {
      casterIdx,
      targetIdx,
      card,
      question,
      timeLimitSec,
      fierceActive,
      previewBasePower,
      startedAt: now,
      endsAt: now + timeLimitSec * 1000,
      answered: false,
      chosenIndex: null,
      isCorrect: null,
      timedOut: false,
      // 全卡实时反打状态（所有模式 + 所有卡牌通用）
      counterEnabled: true,
      defenderLockedOut: false,
      defenderWrongIdx: -1,
      aiCounterActive,
      aiCounterDurationMs,
      aiInterruptDurationMs: aiCounterDurationMs,
      aiCastDurationMs,
      // 限时连击字段
      isCombo,
      comboRule: isCombo ? (card.math_rule || 'combo_addsub_100') : '',
      comboBaseMult: isCombo ? (card.combo_base_mult || card.calculated_damage || 10) : 0,
      comboCorrectCount: 0,
      questionSeq: 1,
      questionStartedAt: now,
      interrupted: false,
      interruptedByIdx: null,
      interruptBacklash: 0
    };

    emit('duelStarted', state.activeDuel);
    emit('stateChanged', state);

    if (isCombo) {
      if (caster.isAI) {
        scheduleAiComboStep();
      } else if (isAiBattle && aiCounterActive) {
        scheduleAiCounterAttempt();
      }
    } else if (caster.isAI) {
      const preset = activePreset;
      const acc = (preset.accuracyByDiff[card.stars] || 0.72) * (fierceActive ? 0.88 : 1.0);
      const willSucceed = Math.random() < acc;
      const thinkMs = aiCastDurationMs;
      scheduleDuel(() => {
        if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) return;
        let pickIdx = question.correct_index;
        if (!willSucceed) {
          const wrongs = [0, 1, 2, 3].filter((i) => i !== question.correct_index);
          pickIdx = wrongs[Math.floor(Math.random() * wrongs.length)];
        }
        const simSec = Math.min(timeLimitSec - 0.8, Math.max(1.8, thinkMs / 1000));
        submitAnswer(pickIdx, false, simSec);
      }, thinkMs);
    } else if (isAiBattle && aiCounterActive) {
      scheduleAiCounterAttempt();
    }

    return { ok: true, duel: state.activeDuel };
  }

  function resolveInstantEnergyCoin(casterIdx, card) {
    const caster = state.players[casterIdx];
    const gain = card.mechanic_value || 1;
    caster.energy = Math.min((DATA.MAX_ENERGY_CAP || 5) + 1, caster.energy + gain);
    caster.stats.cardsPlayed += 1;
    if (card.exhaust) caster.exhaustPile.push(card);
    else caster.discard.push(card);

    state.phase = 'action';
    state.phaseEndsAt = state.turnTimeUnlimited ? 0 : (Date.now() + Math.max(8000, state.turnTimeLeftMs));

    pushLog(`🪙 ${caster.name} 打出【${card.card_name}】，本回合额外获得 +${gain} 点能量（${caster.energy}/${caster.energyMax}）！`);
    emit('energyCoinUsed', { casterIdx, gain, card, energy: caster.energy, energyMax: caster.energyMax });
    emit('stateChanged', state);

    if (caster.isAI) {
      schedule(() => runAiStep(), 680);
    }
    return { ok: true, instant: true, energyGain: gain };
  }

  function matchesQuestionAnswer(q, val) {
    if (!q || val == null || val === '') return false;
    // 纯计算连击题：严格按数值答案比对，绝不按选择题下标判定
    if (q.isComboQuestion || q.type === 'numeric_input') {
      const clean = String(val).trim();
      if (!clean) return false;
      return q.numericAnswer != null && clean === String(q.numericAnswer).trim();
    }
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 3) {
      return val === q.correct_index;
    }
    const clean = String(val).trim();
    if (!clean) return false;
    if (q.numericAnswer != null && clean === String(q.numericAnswer).trim()) return true;
    const correctOpt = q.options && q.options[q.correct_index];
    return correctOpt != null && clean === String(correctOpt).trim();
  }

  function scheduleAiCounterAttempt() {
    clearDuelTimers();
    if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) return;
    if (state.mode !== 'ai' && state.mode !== 'campaign') return;
    const duel = state.activeDuel;
    if (!duel.aiCounterActive || !duel.aiCounterDurationMs) return;
    const seqSnap = duel.questionSeq;
    const preset = state.aiPresetObj || DATA.AI_PRESETS[state.aiPresetId] || DATA.AI_PRESETS.normal;
    const waitMs = duel.aiCounterDurationMs;
    scheduleDuel(() => {
      if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) return;
      if (state.activeDuel.questionSeq !== seqSnap) return;
      const acc = preset.npcCounterAcc != null
        ? preset.npcCounterAcc
        : (preset.interruptAcc != null ? preset.interruptAcc : 0.65);
      const defenderIdx = 1 - state.activeDuel.casterIdx;
      if (Math.random() < acc) {
        const ans = duel.isCombo ? duel.question.numericAnswer : duel.question.correct_index;
        attemptCounter(defenderIdx, ans, seqSnap);
      } else if (duel.isCombo) {
        // 连击牌中 AI 抢答失误，给玩家额外喘息时间
        state.activeDuel.questionStartedAt = Date.now();
        scheduleAiCounterAttempt();
      } else {
        // 普通牌中 AI 反打失误：锁定 AI，玩家安心作答
        duel.defenderLockedOut = true;
        duel.aiCounterActive = false;
        emit('counterMissed', { defenderIdx, isAI: true, isCombo: false, lockedOut: true });
        emit('stateChanged', state);
      }
    }, waitMs);
  }

  function scheduleAiComboStep() {
    clearDuelTimers();
    if (!state || state.phase !== 'duel' || !state.activeDuel || !state.activeDuel.isCombo || state.activeDuel.answered) return;
    const duel = state.activeDuel;
    const preset = state.aiPresetObj || DATA.AI_PRESETS[state.aiPresetId] || DATA.AI_PRESETS.normal;
    const baseStepMs = preset.thinkMs ? Math.max(2900, Math.round(preset.thinkMs * 0.62)) : 3800;
    const timeScale = Math.max(1, (duel.timeLimitSec || DATA.COMBO_TIME_LIMIT_SEC) / DATA.COMBO_TIME_LIMIT_SEC);
    const stepMs = Math.round(baseStepMs * timeScale);
    duel.aiCastDurationMs = stepMs;
    const seqSnap = duel.questionSeq;
    scheduleDuel(() => {
      if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) return;
      if (state.activeDuel.questionSeq !== seqSnap) return;
      const keepGoing = duel.comboCorrectCount < (preset.id === 'boss' ? 5 : 4) && Math.random() < 0.84;
      if (keepGoing) {
        submitComboAnswer(duel.question.numericAnswer, false, seqSnap);
      } else {
        submitComboAnswer('__wrong__', false, seqSnap);
      }
    }, stepMs);
  }

  function submitComboAnswer(answerOrIdx, isTimeout, expectedSeq) {
    if (!state || state.phase !== 'duel' || !state.activeDuel || !state.activeDuel.isCombo || state.activeDuel.answered) {
      return { ok: false };
    }
    const duel = state.activeDuel;
    if (!isTimeout && expectedSeq != null && Number(expectedSeq) !== duel.questionSeq) {
      return { ok: false, stale: true };
    }

    if (isTimeout) {
      return settleComboDuel('timeout');
    }

    const q = duel.question;
    const isHit = matchesQuestionAnswer(q, answerOrIdx);
    if (!isHit) {
      return settleComboDuel('wrong');
    }

    // 答对！连击数 +1，立刻刷新下一道随机数学题（不清空右侧草稿纸！）
    clearDuelTimers();
    const caster = state.players[duel.casterIdx];
    duel.comboCorrectCount += 1;
    duel.questionSeq += 1;
    duel.lastHit = { expr: q.equation || q.content, ans: q.numericAnswer || (q.options && q.options[q.correct_index]) || '', count: duel.comboCorrectCount };
    caster.stats.correctCount += 1;
    caster.stats.streak += 1;
    if (caster.stats.streak > caster.stats.maxStreak) caster.stats.maxStreak = caster.stats.streak;

    const nextQ = KD.Questions.generateMathByRule(duel.comboRule, duel.timeLimitSec);
    duel.question = nextQ;
    duel.questionStartedAt = Date.now();

    emit('comboProgress', {
      casterIdx: duel.casterIdx,
      comboCorrectCount: duel.comboCorrectCount,
      comboBaseMult: duel.comboBaseMult,
      questionSeq: duel.questionSeq,
      question: nextQ,
      lastHit: duel.lastHit
    });
    emit('stateChanged', state);

    if (caster.isAI) {
      scheduleAiComboStep();
    } else if ((state.mode === 'ai' || state.mode === 'campaign') && duel.aiCounterActive) {
      scheduleAiCounterAttempt();
    }
    return { ok: true, continued: true, comboCorrectCount: duel.comboCorrectCount, nextQuestion: nextQ };
  }

  function settleComboDuel(reason) {
    if (!state || state.phase !== 'duel' || !state.activeDuel || !state.activeDuel.isCombo || state.activeDuel.answered) {
      return { ok: false };
    }
    clearDuelTimers();
    const duel = state.activeDuel;
    const caster = state.players[duel.casterIdx];
    const target = state.players[duel.targetIdx];
    const card = duel.card;
    const q = duel.question;

    duel.answered = true;
    duel.timedOut = reason === 'timeout';
    const count = duel.comboCorrectCount;
    const isSuccess = count > 0;
    duel.isCorrect = isSuccess;
    caster.stats.cardsPlayed += 1;

    const factionNotes = [];
    const scoredHits = Math.min(DATA.COMBO_MAX_HITS_CAP || 8, count);
    let finalPower = scoredHits * duel.comboBaseMult;
    let traitInfo = { power: finalPower, immuneBlocked: false, weaknessMult: 1, resistedMult: 1 };

    if (isSuccess) {
      factionNotes.push(`⚡ ${duel.timeLimitSec}s 连击答对 ${count} 题（计伤 ${scoredHits} 题）× ${duel.comboBaseMult} = ${finalPower}`);
      if (caster.mathMulNext) {
        finalPower = Math.round(finalPower * (DATA.MATH_MUL_COMBO_FACTOR || 1.4));
        caster.mathMulNext = false;
        factionNotes.push('✖️ 乘法增幅 ×1.4 生效！');
      }
      if (caster.stance === 'fierce') {
        finalPower = Math.round(finalPower * (DATA.FIERCE_DMG_MULT || 1.6));
        factionNotes.push('⚔️ 肃杀意境 伤害×1.6！');
      }
      traitInfo = applyTargetTraitModifier(card, target, finalPower, factionNotes);
      finalPower = traitInfo.power;
      if (count >= 4) caster.stats.fastAnswers += 1;
      caster.mathChain += 1;
      factionNotes.push(`📐 算子连击 → ${caster.mathChain} 层`);
    } else {
      caster.stats.wrongCount += 1;
      caster.stats.streak = 0;
    }

    const resolution = {
      casterIdx: duel.casterIdx,
      targetIdx: duel.targetIdx,
      card,
      isCombo: true,
      comboCount: count,
      comboBaseMult: duel.comboBaseMult,
      comboEndReason: reason,
      isCorrect: isSuccess,
      timedOut: reason === 'timeout',
      chosenIndex: -1,
      correctIndex: q.correct_index,
      correctText: q.numericAnswer || (q.options && q.options[q.correct_index]) || '',
      explain: q.explain || '',
      basePower: scoredHits * duel.comboBaseMult,
      finalPower,
      immuneBlocked: traitInfo.immuneBlocked,
      weaknessMult: traitInfo.weaknessMult,
      resistedMult: traitInfo.resistedMult,
      speedInfo: null,
      pierceShield: false,
      dmgToHp: 0,
      dmgToShield: 0,
      healAmt: 0,
      shieldAmt: 0,
      factionNotes,
      effectText: ''
    };

    if (isSuccess) {
      const blocked = Math.min(target.shield, finalPower);
      target.shield -= blocked;
      const hpDmg = Math.max(0, finalPower - blocked);
      target.hp = Math.max(0, target.hp - hpDmg);
      caster.stats.dmgDealt += finalPower;
      resolution.dmgToShield = blocked;
      resolution.dmgToHp = hpDmg;

      if (caster.stance === 'serene') {
        caster.shield = Math.min(DATA.MAX_SHIELD_CAP || 65, caster.shield + DATA.SERENE_BONUS_SHIELD);
        caster.stats.shieldGained += DATA.SERENE_BONUS_SHIELD;
        resolution.shieldAmt += DATA.SERENE_BONUS_SHIELD;
        factionNotes.push(`🪷 空灵意境触发：额外 +${DATA.SERENE_BONUS_SHIELD} 护盾`);
      }

      const endTag = reason === 'timeout' ? '⏱ 时间到结算' : '⚡ 答错终止并结算已连击';
      resolution.effectText = traitInfo.immuneBlocked
        ? `🛡️ 对手免疫数学伤害！连对 ${count} 题被完全格挡（0 伤）！`
        : `${endTag}！共连对 ${count} 题，打出 ${finalPower} 点连击伤害！`;
      pushLog(`${caster.name}【${card.card_name}】连对 ${count} 题，造成 ${finalPower} 点连击伤害！`);
    } else {
      resolution.effectText = reason === 'timeout'
        ? `⏱ ${duel.timeLimitSec} 秒耗尽未答对任何题目，连击牌化为灰烬！`
        : `❌ 首题答错（答案：${resolution.correctText}），连击未能启动！`;
      pushLog(`${caster.name} 使用【${card.card_name}】0 连击失效。`);
    }

    caster.discard.push(card);
    state.lastResolution = resolution;
    state.phase = 'resolving';

    emit('duelResolved', resolution);
    emit('stateChanged', state);
    state._resolveTimerId = schedule(() => finishResolution(), 1850);
    return { ok: true, resolution };
  }

  // ===== 全模式 · 全卡牌实时反打机制 (Real-Time Counter-Strike) =====
  function attemptCounter(defenderIdx, answerOrIdx, expectedSeq) {
    if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) {
      return { ok: false, error: '当前没有可反打的施法题目' };
    }
    const duel = state.activeDuel;
    const expectedOpp = 1 - duel.casterIdx;
    if (defenderIdx !== expectedOpp) {
      return { ok: false, error: '仅防守方可触发实时反打' };
    }
    if (duel.isCombo && expectedSeq != null && Number(expectedSeq) !== duel.questionSeq) {
      return { ok: false, stale: true };
    }
    if (!duel.isCombo && duel.defenderLockedOut) {
      return { ok: false, lockedOut: true, error: '本题反打已失误锁定' };
    }

    const q = duel.question;
    if (!matchesQuestionAnswer(q, answerOrIdx)) {
      if (duel.isCombo) {
        emit('interruptMissed', { interrupterIdx: defenderIdx, questionSeq: duel.questionSeq, isCombo: true });
        return { ok: false, missed: true };
      }
      duel.defenderLockedOut = true;
      duel.defenderWrongIdx = typeof answerOrIdx === 'number' ? answerOrIdx : -1;
      emit('counterMissed', { defenderIdx, isAI: !!state.players[defenderIdx]?.isAI, isCombo: false, lockedOut: true });
      emit('stateChanged', state);
      return { ok: false, missed: true, lockedOut: true };
    }

    // 反打成功！立刻使施法方这张卡牌彻底失效（0 伤害/0 护盾/0 回血/不叠状态），且已消耗能量不返还！
    clearDuelTimers();
    const caster = state.players[duel.casterIdx];
    const defender = state.players[defenderIdx];
    const card = duel.card;

    duel.answered = true;
    duel.interrupted = true;
    duel.interruptedByIdx = defenderIdx;
    duel.isCorrect = false;
    duel.interruptBacklash = 0;

    caster.stats.cardsPlayed += 1;
    caster.stats.streak = 0;
    defender.stats.correctCount += 1;
    defender.stats.counterCount = (defender.stats.counterCount || 0) + 1;

    const correctDisplay = q.numericAnswer != null
      ? String(q.numericAnswer)
      : ((q.options && q.options[q.correct_index]) || '');

    const resolution = {
      casterIdx: duel.casterIdx,
      targetIdx: duel.casterIdx,
      interrupted: true,
      countered: true,
      interruptedByIdx: defenderIdx,
      interrupterName: defender.name,
      card,
      isCombo: !!duel.isCombo,
      comboCount: duel.comboCorrectCount || 0,
      isCorrect: false,
      timedOut: false,
      chosenIndex: -1,
      correctIndex: q.correct_index,
      correctText: correctDisplay,
      explain: q.explain || '',
      basePower: 0,
      finalPower: 0,
      backlashDmg: 0,
      dmgToHp: 0,
      dmgToShield: 0,
      healAmt: 0,
      shieldAmt: 0,
      factionNotes: [
        `⚡ ${defender.name} 抢先答对「${correctDisplay}」，触发实时反打！`,
        `💨 ${caster.name} 的【${card.card_name}】彻底失效，已消耗的 ${card.cost} 点能量不返还！`
      ],
      effectText: `⚡ 反打成功！${defender.name} 更快答对，【${card.card_name}】当场失效，能量不返还！`
    };

    pushLog(`⚡ ${defender.name} 实时反打成功！${caster.name} 的【${card.card_name}】彻底失效（能量不返还）！`);
    if (card.exhaust) caster.exhaustPile.push(card);
    else caster.discard.push(card);

    state.lastResolution = resolution;
    state.phase = 'resolving';

    emit('duelCountered', resolution);
    emit('comboInterrupted', resolution);
    emit('duelResolved', resolution);
    emit('stateChanged', state);
    state._resolveTimerId = schedule(() => finishResolution(), 2100);
    return { ok: true, interrupted: true, countered: true, resolution };
  }

  function attemptInterrupt(interrupterIdx, answerOrIdx, expectedSeq) {
    return attemptCounter(interrupterIdx, answerOrIdx, expectedSeq);
  }

  function resolveInstantVocabExplosion(casterIdx, targetIdx, card) {
    const caster = state.players[casterIdx];
    const target = state.players[targetIdx];
    const shards = caster.vocabShards;
    const fierceDoubled = caster.stance === 'fierce';
    let finalPower = shards > 0
      ? DATA.VOCAB_EXPLOSION_PER_SHARD * shards
      : DATA.VOCAB_EXPLOSION_MIN_DMG;
    if (fierceDoubled) finalPower = Math.round(finalPower * (DATA.FIERCE_DMG_MULT || 1.6));

    const factionNotes = [shards > 0 ? `消耗 ${shards} 层词汇碎片` : '0 层碎片保底触发', '消耗卡已移出本局'];
    const traitInfo = applyTargetTraitModifier(card, target, finalPower, factionNotes);
    finalPower = traitInfo.power;

    caster.vocabShards = 0;
    caster.stats.cardsPlayed += 1;

    const blocked = Math.min(target.shield, finalPower);
    target.shield -= blocked;
    const hpDmg = Math.max(0, finalPower - blocked);
    target.hp = Math.max(0, target.hp - hpDmg);
    caster.stats.dmgDealt += finalPower;

    // 消耗卡 (Exhaust)：移出本局牌库，不进入弃牌堆！
    if (card.exhaust) caster.exhaustPile.push(card);
    else caster.discard.push(card);

    const effectText = traitInfo.immuneBlocked
      ? '🛡️ 对手免疫英语伤害！【单词大爆炸】被完全免疫（0 伤）！'
      : (shards > 0
        ? `💥 引爆 ${shards} 层词汇碎片${fierceDoubled ? ' × 肃杀1.6倍' : ''}！免答题造成 ${finalPower} 点爆裂伤害！（消耗）`
        : `💥 词汇熔炉保底爆发！造成 ${finalPower} 点伤害（先叠碎片威力更恐怖！已消耗）`);

    const resolution = {
      casterIdx,
      targetIdx,
      card,
      isCorrect: true,
      instantFinisher: true,
      exhausted: !!card.exhaust,
      shardsConsumed: shards,
      fierceDoubled,
      immuneBlocked: traitInfo.immuneBlocked,
      weaknessMult: traitInfo.weaknessMult,
      resistedMult: traitInfo.resistedMult,
      basePower: finalPower,
      finalPower,
      speedInfo: null,
      dmgToShield: blocked,
      dmgToHp: hpDmg,
      healAmt: 0,
      shieldAmt: 0,
      factionNotes,
      effectText
    };

    pushLog(`${caster.name} 释放【单词大爆炸】引爆 ${shards} 层碎片，造成 ${finalPower} 点伤害！`);
    state.activeDuel = null;
    state.lastResolution = resolution;
    state.phase = 'resolving';

    emit('duelResolved', resolution);
    emit('stateChanged', state);
    state._resolveTimerId = schedule(() => finishResolution(), 1150);
    return { ok: true, instant: true, resolution };
  }

  function submitAnswer(optionIndex, isTimeout, overrideElapsedSec) {
    if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) {
      return { ok: false };
    }
    clearDuelTimers();

    const duel = state.activeDuel;
    const caster = state.players[duel.casterIdx];
    const target = state.players[duel.targetIdx];
    const card = duel.card;
    const q = duel.question;

    duel.answered = true;
    duel.timedOut = !!isTimeout;
    duel.chosenIndex = isTimeout ? -1 : Number(optionIndex);
    const isCorrect = !isTimeout && duel.chosenIndex === q.correct_index;
    duel.isCorrect = isCorrect;
    caster.stats.cardsPlayed += 1;

    const elapsedSec = overrideElapsedSec != null
      ? overrideElapsedSec
      : Math.max(0.1, (Date.now() - duel.startedAt) / 1000);
    const speedInfo = DATA.calcSpeedBonus(elapsedSec, duel.timeLimitSec);

    const factionNotes = [];
    let preTimePower = card.calculated_damage;
    let pierceShield = false;
    let lifestealRatio = 0;

    if (isCorrect) {
      // 1. 计算派系前置威力（已做全段位平衡调优）
      if (card.mechanic === 'math_fission') {
        const steps = DATA.MATH_FISSION_STEPS || [14, 24, 40, 64];
        const effChain = Math.min(steps.length - 1, caster.mathChain + (caster.mathMulNext ? 1 : 0));
        preTimePower = steps[effChain];
        factionNotes.push(`📐 几何裂变（连击 ${effChain} 阶）= ${preTimePower}${caster.mathMulNext ? '（含乘法增幅）' : ''}`);
        caster.mathMulNext = false;
      } else if (card.subject === 'Math') {
        if (card.combo_bonus_per_chain && caster.mathChain > 0) {
          const bonus = card.combo_bonus_per_chain * caster.mathChain;
          preTimePower += bonus;
          factionNotes.push(`📐 算子连击(${caster.mathChain}层) +${bonus}`);
        }
        if (caster.mathMulNext) {
          preTimePower = Math.round(preTimePower * (DATA.MATH_MUL_FACTOR || 1.6));
          caster.mathMulNext = false;
          factionNotes.push('✖️ 乘法增幅 ×1.6 生效！');
        }
      } else if (card.mechanic === 'en_spell_pierce' && (caster.vocabShards || 0) >= 2) {
        const bonus = DATA.EN_SPELL_PIERCE_BONUS || 5;
        preTimePower += bonus;
        pierceShield = true;
        factionNotes.push(`🔤 拼写破甲触发（碎片≥2）：穿透护盾 +${bonus} 伤害！`);
      } else if (card.mechanic === 'en_tense_storm' && (caster.vocabShards || 0) > 0) {
        const bonus = (DATA.EN_TENSE_STORM_PER_SHARD || 3) * caster.vocabShards;
        preTimePower += bonus;
        factionNotes.push(`⏱️ 时态风暴共鸣（${caster.vocabShards}片）：+${bonus} 伤害！`);
      }

      // 2. 语文【肃杀】意境 1.6× 伤害 & 【千古绝唱】意境终结分支
      if (caster.stance === 'fierce' && !DATA.isDefensiveCard(card)) {
        preTimePower = Math.round(preTimePower * (DATA.FIERCE_DMG_MULT || 1.6));
        factionNotes.push('⚔️ 肃杀意境 伤害×1.6！');
      }
      if (card.mechanic === 'stance_masterpiece') {
        if (caster.stance === 'fierce') {
          pierceShield = true;
          factionNotes.push('🩸 千古绝唱[肃杀]：穿透护盾真实伤害！');
        } else if (caster.stance === 'serene') {
          lifestealRatio = 0.45;
          factionNotes.push('💚 千古绝唱[空灵]：附带 45% 伤害回血！');
        }
      }
    }

    let finalPower = Math.round(preTimePower * speedInfo.mult);
    let traitInfo = { power: finalPower, immuneBlocked: false, weaknessMult: 1, resistedMult: 1 };
    if (isCorrect) {
      traitInfo = applyTargetTraitModifier(card, target, finalPower, factionNotes);
      finalPower = traitInfo.power;
    }

    const resolution = {
      casterIdx: duel.casterIdx,
      targetIdx: duel.targetIdx,
      card,
      isCorrect,
      timedOut: !!isTimeout,
      chosenIndex: duel.chosenIndex,
      correctIndex: q.correct_index,
      correctText: q.options[q.correct_index] || '',
      explain: q.explain || '',
      basePower: preTimePower,
      finalPower,
      immuneBlocked: traitInfo.immuneBlocked,
      weaknessMult: traitInfo.weaknessMult,
      resistedMult: traitInfo.resistedMult,
      speedInfo,
      pierceShield,
      dmgToHp: 0,
      dmgToShield: 0,
      healAmt: 0,
      shieldAmt: 0,
      factionNotes,
      effectText: ''
    };

    if (isCorrect) {
      caster.stats.correctCount += 1;
      caster.stats.streak += 1;
      if (caster.stats.streak > caster.stats.maxStreak) caster.stats.maxStreak = caster.stats.streak;
      if (speedInfo.mult >= 1.24) caster.stats.fastAnswers += 1;

      const speedTag = `${speedInfo.label} ×${speedInfo.mult.toFixed(2)}（${speedInfo.elapsedSec}s）· `;

      // 3. 结算伤害/护盾/回血
      if (card.action_type === 'shield') {
        caster.shield = Math.min(DATA.MAX_SHIELD_CAP || 65, caster.shield + finalPower);
        caster.stats.shieldGained += finalPower;
        resolution.shieldAmt += finalPower;
        resolution.effectText = `${speedTag}获得 ${finalPower} 点护盾！`;
      } else if (card.action_type === 'heal') {
        const before = caster.hp;
        caster.hp = Math.min(caster.maxHp, caster.hp + finalPower);
        const actual = caster.hp - before;
        caster.stats.healed += actual;
        resolution.healAmt += actual;
        resolution.effectText = `${speedTag}${actual > 0 ? `恢复 ${actual} 点生命！` : '生命值已满！'}`;
      } else if (card.action_type === 'heal_shield') {
        const healVal = Math.round(finalPower * 0.65);
        const shieldVal = finalPower - healVal;
        const before = caster.hp;
        caster.hp = Math.min(caster.maxHp, caster.hp + healVal);
        const actualHeal = caster.hp - before;
        caster.shield = Math.min(DATA.MAX_SHIELD_CAP || 65, caster.shield + shieldVal);
        caster.stats.healed += actualHeal;
        caster.stats.shieldGained += shieldVal;
        resolution.healAmt += actualHeal;
        resolution.shieldAmt += shieldVal;
        resolution.effectText = `${speedTag}回血 ${actualHeal} + 护盾 ${shieldVal}！`;
      } else if (traitInfo.immuneBlocked) {
        resolution.effectText = `🛡️ 对手免疫该学科攻击！本次造成 0 点伤害！`;
      } else {
        if (pierceShield) {
          target.hp = Math.max(0, target.hp - finalPower);
          caster.stats.dmgDealt += finalPower;
          resolution.dmgToHp = finalPower;
          resolution.effectText = `${speedTag}穿透护盾造成 ${finalPower} 点真实伤害！`;
        } else {
          const blocked = Math.min(target.shield, finalPower);
          target.shield -= blocked;
          const hpDmg = Math.max(0, finalPower - blocked);
          target.hp = Math.max(0, target.hp - hpDmg);
          caster.stats.dmgDealt += finalPower;
          resolution.dmgToShield = blocked;
          resolution.dmgToHp = hpDmg;
          resolution.effectText = blocked > 0
            ? `${speedTag}击穿 ${blocked} 盾，造成 ${hpDmg} 点伤害！`
            : `${speedTag}造成 ${hpDmg} 点伤害！`;
        }
        if (lifestealRatio > 0 && finalPower > 0) {
          const lsVal = Math.round(finalPower * lifestealRatio);
          const before = caster.hp;
          caster.hp = Math.min(caster.maxHp, caster.hp + lsVal);
          const actual = caster.hp - before;
          caster.stats.healed += actual;
          resolution.healAmt += actual;
          resolution.effectText += ` 并回血 +${actual}！`;
        }
      }

      // 4. 派系后续状态赋予
      // 英语：叠加词汇碎片 + 语境共鸣回能
      if (card.mechanic === 'en_context_echo' && (caster.vocabShards || 0) >= 3) {
        const beforeEn = caster.energy;
        caster.energy = Math.min(DATA.MAX_ENERGY_CAP, caster.energy + 1);
        if (caster.energy > beforeEn) {
          factionNotes.push('📖 语境共鸣（碎片≥3）：返还 +1 点能量！');
        }
      }
      if (
        card.mechanic === 'grant_vocab_shard' ||
        card.mechanic === 'en_spell_pierce' ||
        card.mechanic === 'en_context_echo' ||
        card.mechanic === 'en_tense_storm'
      ) {
        const add = card.mechanic_value || 1;
        caster.vocabShards = Math.min(DATA.VOCAB_SHARD_CAP || 8, (caster.vocabShards || 0) + add);
        factionNotes.push(`💎 获得 +${add} 词汇碎片（当前 ${caster.vocabShards}/${DATA.VOCAB_SHARD_CAP || 8} 层）`);
      }
      // 数学：算子连击与乘法增幅
      if (card.mechanic === 'math_add' || card.mechanic === 'math_fission') {
        caster.mathChain += 1;
        factionNotes.push(`📐 本回合算子连击 → ${caster.mathChain} 层`);
      } else if (card.mechanic === 'math_mul') {
        caster.mathChain += 1;
        caster.mathMulNext = true;
        factionNotes.push(`✖️ 算子连击 ${caster.mathChain} 层 · 下张数学卡 ×1.6 就绪！`);
      }
      // 语文：意境切换 + 空灵护盾被动
      const wasSerene = caster.stance === 'serene';
      if (card.mechanic === 'stance_serene') {
        caster.stance = 'serene';
        factionNotes.push(`🪷 进入【空灵】意境（每次答对额外 +${DATA.SERENE_BONUS_SHIELD} 护盾）`);
      } else if (card.mechanic === 'stance_fierce') {
        caster.stance = 'fierce';
        factionNotes.push('⚔️ 进入【肃杀】意境（攻击伤害×1.6，限时 9 秒）');
      } else if (card.mechanic === 'stance_masterpiece' && caster.stance === 'none') {
        caster.stance = 'serene';
        factionNotes.push('🪷 诗韵余音：进入【空灵】意境');
      }
      // 处于空灵意境（或刚切入空灵）答对题目时，立刻获得空灵护盾！
      if (wasSerene || caster.stance === 'serene') {
        caster.shield = Math.min(DATA.MAX_SHIELD_CAP || 65, caster.shield + DATA.SERENE_BONUS_SHIELD);
        caster.stats.shieldGained += DATA.SERENE_BONUS_SHIELD;
        resolution.shieldAmt += DATA.SERENE_BONUS_SHIELD;
        factionNotes.push(`🪷 空灵意境触发：额外 +${DATA.SERENE_BONUS_SHIELD} 护盾`);
      }

      // 5. 过牌卡效果（答对后立刻从左侧牌库抽取 draw_count 张牌，结算关闭后播放连抽动画！）
      if (card.draw_count > 0) {
        const drawnList = [];
        for (let di = 0; di < card.draw_count; di += 1) {
          const dc = drawOneCard(caster);
          if (dc) drawnList.push(dc);
        }
        resolution.drawnCards = drawnList;
        if (drawnList.length > 0) {
          factionNotes.push(`🃏 过牌触发：抽取 ${drawnList.length} 张卡牌！`);
          resolution.effectText += ` 🃏抽 ${drawnList.length} 张牌！`;
          state._pendingResolutionDraw = {
            seq: ++drawSeq,
            playerIdx: duel.casterIdx,
            card: drawnList[0],
            cards: drawnList,
            deckCount: caster.deck.length,
            fromEffect: true
          };
        } else {
          factionNotes.push(`🃏 手牌已满（${DATA.MAX_HAND_SIZE}张），暂未抽牌`);
        }
      }

      pushLog(`${caster.name} 答对【${card.card_name}】(${speedInfo.elapsedSec}s ×${speedInfo.mult})，${resolution.effectText}`);
    } else {
      caster.stats.wrongCount += 1;
      caster.stats.streak = 0;
      resolution.effectText = isTimeout
        ? '答题超时！卡牌化为灰烬，能量不返还。'
        : '回答错误！卡牌失效，能量不返还。';
      pushLog(`${caster.name} 使用【${card.card_name}】${isTimeout ? '超时' : '答错'}，卡牌化为灰烬！`);
    }

    if (card.exhaust) caster.exhaustPile.push(card);
    else caster.discard.push(card);

    state.lastResolution = resolution;
    state.phase = 'resolving';

    emit('duelResolved', resolution);
    emit('stateChanged', state);

    const waitMs = caster.isAI ? 1500 : (isCorrect ? 1600 : 2250);
    state._resolveTimerId = schedule(() => finishResolution(), waitMs);
    return { ok: true, resolution };
  }

  function finishResolution() {
    if (!state || state.phase !== 'resolving') return;
    if (state._resolveTimerId) {
      clearTimeout(state._resolveTimerId);
      pendingTimers.delete(state._resolveTimerId);
      state._resolveTimerId = null;
    }

    state.activeDuel = null;

    if (state.players[0].hp <= 0 || state.players[1].hp <= 0) {
      state.phase = 'gameover';
      state.winnerIdx = state.players[1].hp <= 0 ? 0 : 1;
      state.phaseEndsAt = 0;

      if (KD.Profile && state.mode === 'campaign' && state.campaignStage) {
        const p0 = state.players[0];
        if (state.winnerIdx === 0) {
          const hpBeforeHeal = p0.hp;
          const hpRatio = hpBeforeHeal / Math.max(1, p0.maxHp);
          const totalAns = p0.stats.correctCount + p0.stats.wrongCount;
          const acc = totalAns > 0 ? (p0.stats.correctCount / totalAns) : 1;
          let stars = 1;
          if ((hpRatio >= 0.72 && acc >= 0.8) || (hpRatio >= 0.5 && state.round <= 5)) stars = 3;
          else if (hpRatio >= 0.45 || acc >= 0.72) stars = 2;

          // 规则：每通完一关立即回复满血！
          p0.hpBeforeHeal = hpBeforeHeal;
          p0.hp = p0.maxHp;
          state.fullHpRestored = true;
          state.campaignResult = KD.Profile.recordCampaignClear(state.campaignStage, stars, p0.stats);
          state.rewardInfo = state.campaignResult;
          pushLog(`❤️ 通关第 ${state.campaignStage.id} 关，生命值自动恢复至满血 ${p0.hp}/${p0.maxHp}！`);
          if (KD.Auth && KD.Auth.claimCampaignCsReward) {
            state.csRewardStatus = 'pending';
            state.csRewardResult = null;
            KD.Auth.claimCampaignCsReward(state.campaignStage, stars).then((csRes) => {
              state.csRewardStatus = 'done';
              state.csRewardResult = csRes;
              if (csRes && csRes.ok && csRes.pointsAwarded > 0) {
                pushLog(`🎁 CS 武器库联动：已向「武器库 → 领取积分」发送 +${csRes.pointsAwarded} 积分！`);
              }
              emit('csRewardResolved', { state, result: csRes });
            });
          }
        } else {
          state.rewardInfo = KD.Profile.awardMatchCoins({
            won: false,
            isBoss: !!state.campaignStage.isBoss,
            correctCount: p0.stats.correctCount,
            fastAnswers: p0.stats.fastAnswers
          });
        }
      } else if (KD.Profile && state.mode !== 'online') {
        const p0 = state.players[0];
        state.rewardInfo = KD.Profile.awardMatchCoins({
          won: state.winnerIdx === 0,
          isBoss: state.mode === 'ai' && state.aiPresetId === 'boss',
          correctCount: p0.stats.correctCount,
          fastAnswers: p0.stats.fastAnswers
        });
      }

      pushLog(`🏆 ${state.players[state.winnerIdx].name} 赢得了本场知识对决！`);
      emit('matchEnded', { winnerIdx: state.winnerIdx, state });
      emit('stateChanged', state);
      return;
    }

    const active = state.players[state.activeIdx];
    const pendingDraw = state._pendingResolutionDraw || null;
    state._pendingResolutionDraw = null;
    if (pendingDraw) {
      state.lastDrawEvent = pendingDraw;
    }

    if (!hasPlayableCard(active)) {
      const expectedIdx = state.activeIdx;
      const expectedRound = state.round;
      state.phase = 'action';
      state.phaseEndsAt = 0;
      emit('autoEndTurn', { playerIdx: expectedIdx });
      emit('stateChanged', state);
      if (pendingDraw) emit('cardDrawn', pendingDraw);
      schedule(() => {
        if (!state || state.phase !== 'action' || state.activeIdx !== expectedIdx || state.round !== expectedRound) return;
        const pNow = state.players[expectedIdx];
        if (hasPlayableCard(pNow)) return;
        endTurn(true);
      }, pendingDraw ? 1100 : 650);
      return;
    }

    state.phase = 'action';
    state.phaseEndsAt = state.turnTimeUnlimited ? 0 : (Date.now() + Math.max(8000, state.turnTimeLeftMs));
    emit('stateChanged', state);
    if (pendingDraw) emit('cardDrawn', pendingDraw);

    if (active.isAI) {
      schedule(() => runAiStep(), pendingDraw ? 950 : 700);
    }
  }

  function endTurn(isAuto) {
    if (!state || (state.phase !== 'action' && !isAuto)) return { ok: false };
    if (state.phase === 'gameover') return { ok: false };
    startTurn(1 - state.activeIdx);
    return { ok: true };
  }

  function runAiStep() {
    if (!state || state.phase !== 'action') return;
    const ai = state.players[state.activeIdx];
    if (!ai || !ai.isAI) return;

    // 评估后手【灵感能量币】：仅当 +1 能量能立刻打出更高费牌或凑出双出牌时才优先使用，不白白浪费
    const coinCard = ai.hand.find((c) => c.mechanic === 'gain_energy');
    const nonCoinHand = ai.hand.filter((c) => c.mechanic !== 'gain_energy');
    const coinHelpful = !!(coinCard && (
      nonCoinHand.some((c) => c.cost === ai.energy + 1)
      || (ai.energy === 0 && nonCoinHand.some((c) => c.cost === 1))
      || (ai.energy >= 1 && nonCoinHand.filter((c) => c.cost === 1).length >= 2 && ai.energy < 2)
    ));
    if (coinHelpful) {
      playCard(coinCard.uid);
      return;
    }

    const affordable = nonCoinHand.filter((c) => c.cost <= ai.energy);
    if (affordable.length === 0) {
      endTurn(true);
      return;
    }

    const opp = state.players[1 - state.activeIdx];
    const lowHp = ai.hp <= ai.maxHp * 0.48;

    const scored = affordable.map((c) => {
      const est = previewCardBasePower(c, ai, opp);
      let score = est;
      // 尽量先打低费叠连击/乘法/碎片，再打终结技！
      if (c.mechanic === 'math_add' || c.mechanic === 'math_mul') score += 16;
      if (c.mechanic === 'vocab_explosion' && ai.vocabShards < 2) score -= 50;
      if (c.mechanic === 'math_fission' && ai.mathChain === 0 && affordable.length > 1) score -= 25;
      if (c.action_type === 'attack' && est >= opp.hp + opp.shield) score += 130;
      if (lowHp && (c.action_type === 'heal' || c.action_type === 'shield' || c.mechanic === 'stance_serene')) score += 26;
      score += Math.random() * 5;
      return { card: c, score };
    });

    scored.sort((a, b) => b.score - a.score);
    playCard(scored[0].card.uid);
  }

  function stopMatch() {
    clearAllTimers();
    state = null;
  }

  KD.Engine = {
    on,
    startMatch,
    stopMatch,
    getState: () => state,
    playCard,
    submitAnswer,
    submitComboAnswer,
    attemptCounter,
    attemptInterrupt,
    finishResolution,
    endTurn,
    hasPlayableCard,
    previewCardBasePower
  };
})();
