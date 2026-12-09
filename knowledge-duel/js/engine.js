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
        streak: 0,
        maxStreak: 0
      }
    };
  }

  function drawCards(player, targetCount, ensureTurnOnePlayable) {
    while (player.hand.length < targetCount) {
      if (player.deck.length === 0) {
        if (player.discard.length === 0) break;
        player.deck = DATA.shuffle(player.discard);
        player.discard = [];
      }
      player.hand.push(player.deck.pop());
    }

    if (ensureTurnOnePlayable && player.turnsTaken <= 1) {
      const oneCostCount = player.hand.filter((c) => c.cost === 1).length;
      let needed = Math.max(0, 2 - oneCostCount);
      for (let i = 0; i < player.hand.length && needed > 0; i += 1) {
        if (player.hand[i].cost > 1) {
          const idxInDeck = player.deck.findIndex((c) => c.cost === 1);
          if (idxInDeck !== -1) {
            const swapCard = player.deck.splice(idxInDeck, 1)[0];
            player.deck.unshift(player.hand[i]);
            player.hand[i] = swapCard;
            needed -= 1;
          }
        }
      }
    }
  }

  function hasPlayableCard(player) {
    return player.hand.some((c) => c.cost <= player.energy);
  }

  // 计算卡牌在当前玩家派系状态下的实时“基础预览威力”（不含时间加成）
  function previewCardBasePower(card, caster) {
    if (!card || !caster) return card ? card.calculated_damage : 0;
    let power = card.calculated_damage;

    if (card.is_combo || card.mechanic === 'math_time_combo') {
      power = card.combo_base_mult || card.calculated_damage;
      if (caster.mathMulNext) power *= 2;
    } else if (card.mechanic === 'vocab_explosion') {
      power = caster.vocabShards > 0
        ? DATA.VOCAB_EXPLOSION_PER_SHARD * caster.vocabShards
        : DATA.VOCAB_EXPLOSION_MIN_DMG;
    } else if (card.mechanic === 'math_fission') {
      const effChain = Math.min(DATA.MATH_FISSION_MAX_CHAIN, caster.mathChain + (caster.mathMulNext ? 1 : 0));
      power = DATA.MATH_FISSION_BASE * Math.pow(2, effChain);
    } else if (card.subject === 'Math') {
      power = card.calculated_damage + (card.combo_bonus_per_chain || 0) * caster.mathChain;
      if (caster.mathMulNext) power *= 2;
    }

    if (caster.stance === 'fierce' && card.action_type === 'attack') {
      power *= 2;
    }
    return Math.round(power);
  }

  function startMatch(options) {
    clearAllTimers();
    const opts = options || {};
    const mode = opts.mode || 'ai';
    const aiPreset = DATA.AI_PRESETS[opts.aiPreset || 'normal'] || DATA.AI_PRESETS.normal;
    const subjectFocus = opts.subjectFocus || 'All';

    const p0 = makePlayer(0, {
      id: opts.p0?.id || 'red_local',
      name: opts.p0?.name || '红方学者',
      charId: opts.p0?.charId || 'boy_mage',
      customDeckIds: opts.p0?.customDeckIds,
      isAI: false,
      subjectFocus
    });

    const p1Char = mode === 'ai' && aiPreset.charId
      ? aiPreset.charId
      : (opts.p1?.charId || 'boy_tech');

    const p1 = makePlayer(1, {
      id: opts.p1?.id || (mode === 'ai' ? 'ai_opponent' : 'blue_local'),
      name: opts.p1?.name || (mode === 'ai' ? aiPreset.name : '蓝方学者'),
      charId: p1Char,
      customDeckIds: opts.p1?.customDeckIds,
      isAI: mode === 'ai',
      aiPreset: mode === 'ai' ? aiPreset : null,
      maxHp: mode === 'ai' ? aiPreset.maxHp : DATA.DEFAULT_MAX_HP,
      subjectFocus
    });

    state = {
      matchId: `kd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      mode,
      aiPresetId: aiPreset.id,
      subjectFocus,
      round: 0,
      activeIdx: 0,
      phase: 'starting',
      players: [p0, p1],
      activeDuel: null,
      turnTimeLeftMs: DATA.TURN_TIME_LIMIT_SEC * 1000,
      phaseEndsAt: 0,
      winnerIdx: null,
      rewardInfo: null,
      log: [],
      usedQuestionIds: new Set(),
      lastResolution: null,
      startedAt: Date.now()
    };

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
        const remMs = Math.max(0, duel.endsAt - now);
        const elapsedSec = Math.max(0.1, (now - duel.startedAt) / 1000);
        const speedBonus = DATA.calcSpeedBonus(elapsedSec, duel.timeLimitSec);
        const aiClashRatio = duel.isCombo && duel.aiInterruptDurationMs > 0
          ? Math.max(0, Math.min(1, (now - (duel.questionStartedAt || now)) / duel.aiInterruptDurationMs))
          : 0;
        const proj = duel.isCombo
          ? duel.comboCorrectCount * duel.comboBaseMult * (duel.fierceActive ? 2 : 1) * (state.players[duel.casterIdx]?.mathMulNext ? 2 : 1)
          : Math.round(duel.previewBasePower * speedBonus.mult);
        emit('timerTick', {
          kind: 'duel',
          isCombo: !!duel.isCombo,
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
          } else if (!state.players[state.activeIdx].isAI) {
            submitAnswer(-1, true);
          }
        }
        return;
      }

      if (state.phase === 'action' && state.phaseEndsAt > 0) {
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

    drawCards(p, DATA.MAX_HAND_SIZE, p.turnsTaken === 1);

    state.activeDuel = null;
    state.lastResolution = null;
    state.turnTimeLeftMs = DATA.TURN_TIME_LIMIT_SEC * 1000;
    state.phaseEndsAt = Date.now() + state.turnTimeLeftMs;

    pushLog(`第 ${state.round} 回合 · ${p.name} 行动（能量 ${p.energy}/${p.energyMax}）`);
    enterActionPhase();
  }

  function enterActionPhase() {
    if (!state || state.phase === 'gameover') return;
    state.phase = 'action';
    state.phaseEndsAt = Date.now() + state.turnTimeLeftMs;
    emit('turnStarted', { playerIdx: state.activeIdx });
    emit('stateChanged', state);

    const active = state.players[state.activeIdx];
    if (active.isAI) {
      schedule(() => runAiStep(), 750);
    }
  }

  async function playCard(cardUid, opts) {
    if (!state || state.phase !== 'action') return { ok: false, error: '当前阶段不可出牌' };
    const casterIdx = state.activeIdx;
    const caster = state.players[casterIdx];
    const cardIdx = caster.hand.findIndex((c) => c.uid === cardUid);
    if (cardIdx === -1) return { ok: false, error: '手牌中未找到该卡牌' };

    const card = caster.hand[cardIdx];
    if (caster.energy < card.cost) return { ok: false, error: '能量不足，无法打出此牌' };

    if (state.phaseEndsAt > 0) {
      state.turnTimeLeftMs = Math.max(5000, state.phaseEndsAt - Date.now());
      state.phaseEndsAt = 0;
    }

    caster.energy -= card.cost;
    caster.hand.splice(cardIdx, 1);

    const targetIdx = DATA.isDefensiveCard(card) ? casterIdx : (1 - casterIdx);

    // ===== 特例：英语终结技【单词大爆炸】—— 免答题直接引爆碎片 + 消耗 (Exhaust) =====
    if (card.no_question && card.mechanic === 'vocab_explosion') {
      return resolveInstantVocabExplosion(casterIdx, targetIdx, card);
    }

    const question = opts && opts.prebuiltQuestion
      ? opts.prebuiltQuestion
      : await KD.Questions.fetchQuestion(card, state.usedQuestionIds);

    if (!state || state.phase === 'gameover') return { ok: false, error: '对局已结束' };

    const isCombo = !!(card.is_combo || card.mechanic === 'math_time_combo');
    const baseLimit = isCombo
      ? (card.time_limit_sec || DATA.COMBO_TIME_LIMIT_SEC)
      : (question.time_limit_sec || card.time_limit_sec || DATA.QUESTION_TIME_LIMIT_SEC);
    const fierceActive = caster.stance === 'fierce';
    const timeLimitSec = fierceActive ? Number((baseLimit * 0.5).toFixed(1)) : baseLimit;
    const previewBasePower = previewCardBasePower(card, caster);
    const now = Date.now();
    const aiInterruptMap = { easy: 9200, normal: 7000, boss: 5600 };
    const aiInterruptDurationMs = (isCombo && state.mode === 'ai' && !caster.isAI)
      ? (aiInterruptMap[state.aiPresetId] || 7000)
      : 0;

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
      // 20 秒限时连击与实时抢答打断字段
      isCombo,
      comboRule: isCombo ? (card.math_rule || 'combo_addsub_100') : '',
      comboBaseMult: isCombo ? (card.combo_base_mult || card.calculated_damage || 10) : 0,
      comboCorrectCount: 0,
      questionSeq: 1,
      questionStartedAt: now,
      aiInterruptDurationMs,
      interrupted: false,
      interruptedByIdx: null,
      interruptBacklash: 0
    };

    emit('duelStarted', state.activeDuel);
    emit('stateChanged', state);

    if (isCombo) {
      if (caster.isAI) {
        scheduleAiComboStep();
      } else if (state.mode === 'ai') {
        scheduleAiInterruptAttempt();
      }
    } else if (caster.isAI) {
      const preset = DATA.AI_PRESETS[state.aiPresetId] || DATA.AI_PRESETS.normal;
      const acc = (preset.accuracyByDiff[card.stars] || 0.72) * (fierceActive ? 0.88 : 1.0);
      const willSucceed = Math.random() < acc;
      const thinkMs = preset.thinkMs + Math.floor(Math.random() * 750);
      scheduleDuel(() => {
        if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) return;
        let pickIdx = question.correct_index;
        if (!willSucceed) {
          const wrongs = [0, 1, 2, 3].filter((i) => i !== question.correct_index);
          pickIdx = wrongs[Math.floor(Math.random() * wrongs.length)];
        }
        const simSec = Math.min(timeLimitSec - 0.8, 3.8 + Math.random() * 4.5);
        submitAnswer(pickIdx, false, Math.max(1.2, simSec));
      }, thinkMs);
    }

    return { ok: true, duel: state.activeDuel };
  }

  function matchesQuestionAnswer(q, val) {
    if (!q || val == null || val === '') return false;
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 3) {
      return val === q.correct_index;
    }
    const clean = String(val).trim();
    if (!clean) return false;
    if (q.numericAnswer != null && clean === String(q.numericAnswer).trim()) return true;
    const correctOpt = q.options && q.options[q.correct_index];
    return correctOpt != null && clean === String(correctOpt).trim();
  }

  function scheduleAiInterruptAttempt() {
    clearDuelTimers();
    if (!state || state.phase !== 'duel' || !state.activeDuel || !state.activeDuel.isCombo || state.activeDuel.answered) return;
    if (state.mode !== 'ai') return;
    const duel = state.activeDuel;
    const seqSnap = duel.questionSeq;
    const preset = DATA.AI_PRESETS[state.aiPresetId] || DATA.AI_PRESETS.normal;
    const waitMs = duel.aiInterruptDurationMs || 7000;
    scheduleDuel(() => {
      if (!state || state.phase !== 'duel' || !state.activeDuel || state.activeDuel.answered) return;
      if (state.activeDuel.questionSeq !== seqSnap) return;
      // 若玩家在一道题上停顿超时，AI 按难度概率尝试实时抢答打断！
      const acc = preset.id === 'boss' ? 0.82 : (preset.id === 'normal' ? 0.68 : 0.45);
      if (Math.random() < acc) {
        attemptInterrupt(1 - state.activeDuel.casterIdx, state.activeDuel.question.numericAnswer, seqSnap);
      } else {
        // AI 抢答失误，给玩家额外喘息时间
        state.activeDuel.questionStartedAt = Date.now();
        scheduleAiInterruptAttempt();
      }
    }, waitMs);
  }

  function scheduleAiComboStep() {
    clearDuelTimers();
    if (!state || state.phase !== 'duel' || !state.activeDuel || !state.activeDuel.isCombo || state.activeDuel.answered) return;
    const duel = state.activeDuel;
    const preset = DATA.AI_PRESETS[state.aiPresetId] || DATA.AI_PRESETS.normal;
    const stepMs = preset.id === 'boss' ? 2800 : (preset.id === 'normal' ? 3400 : 4100);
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
    duel.lastHit = { expr: q.equation || q.content, ans: q.numericAnswer || q.options[q.correct_index], count: duel.comboCorrectCount };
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
    } else if (state.mode === 'ai') {
      scheduleAiInterruptAttempt();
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
    let finalPower = count * duel.comboBaseMult;

    if (isSuccess) {
      factionNotes.push(`⚡ 20s 连击答对 ${count} 题 × 基础倍率 ${duel.comboBaseMult} = ${finalPower}`);
      if (caster.mathMulNext) {
        finalPower *= 2;
        caster.mathMulNext = false;
        factionNotes.push('✖️ 乘法增幅 ×2 生效！');
      }
      if (caster.stance === 'fierce') {
        finalPower *= 2;
        factionNotes.push('⚔️ 肃杀意境 伤害×2！');
      }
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
      correctText: q.numericAnswer || q.options[q.correct_index] || '',
      explain: q.explain || '',
      basePower: count * duel.comboBaseMult,
      finalPower,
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
        caster.shield = Math.min(99, caster.shield + DATA.SERENE_BONUS_SHIELD);
        caster.stats.shieldGained += DATA.SERENE_BONUS_SHIELD;
        resolution.shieldAmt += DATA.SERENE_BONUS_SHIELD;
        factionNotes.push(`🪷 空灵意境触发：额外 +${DATA.SERENE_BONUS_SHIELD} 护盾`);
      }

      const endTag = reason === 'timeout' ? '⏱ 时间到结算' : '⚡ 答错终止并结算已连击';
      resolution.effectText = `${endTag}！共连对 ${count} 题，打出 ${finalPower} 点连击伤害！`;
      pushLog(`${caster.name}【${card.card_name}】连对 ${count} 题，造成 ${finalPower} 点连击伤害！`);
    } else {
      resolution.effectText = reason === 'timeout'
        ? '⏱ 20 秒耗尽未答对任何题目，连击牌化为灰烬！'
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

  // ===== 实时抢答打断 (Real-Time Interruption Clash) =====
  function attemptInterrupt(interrupterIdx, answerOrIdx, expectedSeq) {
    if (!state || state.phase !== 'duel' || !state.activeDuel || !state.activeDuel.isCombo || state.activeDuel.answered) {
      return { ok: false, error: '当前没有可打断的连击牌' };
    }
    const duel = state.activeDuel;
    const expectedOpp = 1 - duel.casterIdx;
    if (interrupterIdx !== expectedOpp) {
      return { ok: false, error: '仅对手可触发抢答打断' };
    }
    if (expectedSeq != null && Number(expectedSeq) !== duel.questionSeq) {
      return { ok: false, stale: true };
    }

    const q = duel.question;
    if (!matchesQuestionAnswer(q, answerOrIdx)) {
      emit('interruptMissed', { interrupterIdx, questionSeq: duel.questionSeq });
      return { ok: false, missed: true };
    }

    // 抢答成功！立刻打断玩家 A 的连击牌，伤害归零并触发反噬 + 碎屏特效！
    clearDuelTimers();
    const caster = state.players[duel.casterIdx];
    const interrupter = state.players[interrupterIdx];
    const card = duel.card;

    duel.answered = true;
    duel.interrupted = true;
    duel.interruptedByIdx = interrupterIdx;
    duel.isCorrect = false;
    caster.stats.cardsPlayed += 1;
    caster.stats.streak = 0;
    interrupter.stats.correctCount += 1;

    const backlash = Math.min(30, DATA.INTERRUPT_BACKLASH_BASE + duel.comboCorrectCount * 3);
    duel.interruptBacklash = backlash;
    const blocked = Math.min(caster.shield, backlash);
    caster.shield -= blocked;
    const hpDmg = Math.max(0, backlash - blocked);
    caster.hp = Math.max(0, caster.hp - hpDmg);
    interrupter.stats.dmgDealt += backlash;

    const resolution = {
      casterIdx: duel.casterIdx,
      targetIdx: duel.casterIdx, // 反噬打向施法者自己！
      interrupted: true,
      interruptedByIdx: interrupterIdx,
      interrupterName: interrupter.name,
      card,
      isCombo: true,
      comboCount: duel.comboCorrectCount,
      isCorrect: false,
      timedOut: false,
      chosenIndex: -1,
      correctIndex: q.correct_index,
      correctText: q.numericAnswer || q.options[q.correct_index] || '',
      explain: q.explain || '',
      basePower: 0,
      finalPower: 0,
      backlashDmg: backlash,
      dmgToHp: hpDmg,
      dmgToShield: blocked,
      healAmt: 0,
      shieldAmt: 0,
      factionNotes: [
        `💥 ${interrupter.name} 抢先答出 ${q.numericAnswer || q.options[q.correct_index]}！`,
        `⚡ 原连击（${duel.comboCorrectCount} 题）瞬间归零，${caster.name} 受到 ${backlash} 点反噬伤害！`
      ],
      effectText: `💥 打断成功！${interrupter.name} 抢先解题，${caster.name} 连击归零并受到 ${backlash} 点反噬！`
    };

    pushLog(`💥 ${interrupter.name} 抢答打断了 ${caster.name} 的【${card.card_name}】，造成 ${backlash} 点反噬伤害！`);
    caster.discard.push(card);
    state.lastResolution = resolution;
    state.phase = 'resolving';

    emit('comboInterrupted', resolution);
    emit('duelResolved', resolution);
    emit('stateChanged', state);
    state._resolveTimerId = schedule(() => finishResolution(), 2200);
    return { ok: true, interrupted: true, resolution };
  }

  function resolveInstantVocabExplosion(casterIdx, targetIdx, card) {
    const caster = state.players[casterIdx];
    const target = state.players[targetIdx];
    const shards = caster.vocabShards;
    const fierceDoubled = caster.stance === 'fierce';
    let finalPower = shards > 0
      ? DATA.VOCAB_EXPLOSION_PER_SHARD * shards
      : DATA.VOCAB_EXPLOSION_MIN_DMG;
    if (fierceDoubled) finalPower *= 2;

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

    const effectText = shards > 0
      ? `💥 引爆 ${shards} 层词汇碎片${fierceDoubled ? ' × 肃杀2倍' : ''}！免答题造成 ${finalPower} 点爆裂伤害！（消耗）`
      : `💥 词汇熔炉保底爆发！造成 ${finalPower} 点伤害（先叠碎片威力更恐怖！已消耗）`;

    const resolution = {
      casterIdx,
      targetIdx,
      card,
      isCorrect: true,
      instantFinisher: true,
      exhausted: !!card.exhaust,
      shardsConsumed: shards,
      fierceDoubled,
      basePower: finalPower,
      finalPower,
      speedInfo: null,
      dmgToShield: blocked,
      dmgToHp: hpDmg,
      healAmt: 0,
      shieldAmt: 0,
      factionNotes: [shards > 0 ? `消耗 ${shards} 层词汇碎片` : '0 层碎片保底触发', '消耗卡已移出本局'],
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
      // 1. 计算派系前置威力
      if (card.mechanic === 'math_fission') {
        const effChain = Math.min(DATA.MATH_FISSION_MAX_CHAIN, caster.mathChain + (caster.mathMulNext ? 1 : 0));
        const powMult = Math.pow(2, effChain);
        preTimePower = DATA.MATH_FISSION_BASE * powMult;
        factionNotes.push(`📐 几何裂变 12 × 2^${effChain} = ${preTimePower}${caster.mathMulNext ? '（含乘法增幅）' : ''}`);
        caster.mathMulNext = false;
      } else if (card.subject === 'Math') {
        if (card.combo_bonus_per_chain && caster.mathChain > 0) {
          const bonus = card.combo_bonus_per_chain * caster.mathChain;
          preTimePower += bonus;
          factionNotes.push(`📐 算子连击(${caster.mathChain}层) +${bonus}`);
        }
        if (caster.mathMulNext) {
          preTimePower *= 2;
          caster.mathMulNext = false;
          factionNotes.push('✖️ 乘法增幅 ×2 生效！');
        }
      }

      // 2. 语文【肃杀】意境 2× 伤害 & 【千古绝唱】意境终结分支
      if (caster.stance === 'fierce' && card.action_type === 'attack') {
        preTimePower *= 2;
        factionNotes.push('⚔️ 肃杀意境 伤害×2！');
      }
      if (card.mechanic === 'stance_masterpiece') {
        if (caster.stance === 'fierce') {
          pierceShield = true;
          factionNotes.push('🩸 千古绝唱[肃杀]：穿透护盾真实伤害！');
        } else if (caster.stance === 'serene') {
          lifestealRatio = 0.5;
          factionNotes.push('💚 千古绝唱[空灵]：附带 50% 伤害回血！');
        }
      }
    }

    const finalPower = Math.round(preTimePower * speedInfo.mult);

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
        caster.shield = Math.min(99, caster.shield + finalPower);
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
        const healVal = Math.round(finalPower * 0.7);
        const shieldVal = finalPower - healVal;
        const before = caster.hp;
        caster.hp = Math.min(caster.maxHp, caster.hp + healVal);
        const actualHeal = caster.hp - before;
        caster.shield = Math.min(99, caster.shield + shieldVal);
        caster.stats.healed += actualHeal;
        caster.stats.shieldGained += shieldVal;
        resolution.healAmt += actualHeal;
        resolution.shieldAmt += shieldVal;
        resolution.effectText = `${speedTag}回血 ${actualHeal} + 护盾 ${shieldVal}！`;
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
        if (lifestealRatio > 0) {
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
      // 英语：叠加词汇碎片
      if (card.mechanic === 'grant_vocab_shard') {
        const add = card.mechanic_value || 1;
        caster.vocabShards += add;
        factionNotes.push(`💎 获得 +${add} 词汇碎片（当前 ${caster.vocabShards} 层）`);
      }
      // 数学：算子连击与乘法增幅
      if (card.mechanic === 'math_add' || card.mechanic === 'math_fission') {
        caster.mathChain += 1;
        factionNotes.push(`📐 本回合算子连击 → ${caster.mathChain} 层`);
      } else if (card.mechanic === 'math_mul') {
        caster.mathChain += 1;
        caster.mathMulNext = true;
        factionNotes.push(`✖️ 算子连击 ${caster.mathChain} 层 · 下张数学卡 ×2 就绪！`);
      }
      // 语文：意境切换 + 空灵护盾被动
      const wasSerene = caster.stance === 'serene';
      if (card.mechanic === 'stance_serene') {
        caster.stance = 'serene';
        factionNotes.push('🪷 进入【空灵】意境（每次答对额外 +12 护盾）');
      } else if (card.mechanic === 'stance_fierce') {
        caster.stance = 'fierce';
        factionNotes.push('⚔️ 进入【肃杀】意境（下张伤害×2，限时减半）');
      } else if (card.mechanic === 'stance_masterpiece' && caster.stance === 'none') {
        caster.stance = 'serene';
        factionNotes.push('🪷 诗韵余音：进入【空灵】意境');
      }
      // 处于空灵意境（或刚切入空灵）答对题目时，立刻获得空灵护盾！
      if (wasSerene || caster.stance === 'serene') {
        caster.shield = Math.min(99, caster.shield + DATA.SERENE_BONUS_SHIELD);
        caster.stats.shieldGained += DATA.SERENE_BONUS_SHIELD;
        resolution.shieldAmt += DATA.SERENE_BONUS_SHIELD;
        factionNotes.push(`🪷 空灵意境触发：额外 +${DATA.SERENE_BONUS_SHIELD} 护盾`);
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

      if (KD.Profile && state.mode !== 'online') {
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
    if (active.energy <= 0 || !hasPlayableCard(active)) {
      const expectedIdx = state.activeIdx;
      const expectedRound = state.round;
      state.phase = 'action';
      state.phaseEndsAt = 0;
      emit('autoEndTurn', { playerIdx: expectedIdx });
      emit('stateChanged', state);
      schedule(() => {
        if (!state || state.phase !== 'action' || state.activeIdx !== expectedIdx || state.round !== expectedRound) return;
        const pNow = state.players[expectedIdx];
        if (pNow.energy > 0 && hasPlayableCard(pNow)) return;
        endTurn(true);
      }, 650);
      return;
    }

    state.phase = 'action';
    state.phaseEndsAt = Date.now() + Math.max(8000, state.turnTimeLeftMs);
    emit('stateChanged', state);

    if (active.isAI) {
      schedule(() => runAiStep(), 700);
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

    const affordable = ai.hand.filter((c) => c.cost <= ai.energy);
    if (affordable.length === 0) {
      endTurn(true);
      return;
    }

    const opp = state.players[1 - state.activeIdx];
    const lowHp = ai.hp <= ai.maxHp * 0.48;

    const scored = affordable.map((c) => {
      const est = previewCardBasePower(c, ai);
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
    attemptInterrupt,
    finishResolution,
    endTurn,
    hasPlayableCard,
    previewCardBasePower
  };
})();
