"use strict";

const crypto = require("crypto");
const {
  HERO_MAX_HP,
  DEFENSE_BLOCK_DAMAGE_RATIO,
  HERO_PASSIVES,
  EFFECT_CATALOG,
  sampleCardChallenge,
  gradeChallengeAnswers
} = require("./card_arena_rules");

const MAX_HAND_SIZE = 7;
const INITIAL_HAND_SIZE = 4;
const BASE_START_ENERGY = 3;
const MAX_ENERGY_CAP = 5;
const MAX_AI_PLAYS_PER_TURN = 2;

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeBattleId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString("hex")}`;
}

function buildDrawPile(cards) {
  const pile = [];
  // 每张卡在牌堆中放入 2 份副本，保证 6~10 张卡组拥有流畅的抽牌与博弈节奏
  for (let copy = 0; copy < 2; copy++) {
    for (const c of cards) {
      pile.push({
        uid: `${c.id}_${copy}_${crypto.randomBytes(2).toString("hex")}`,
        cardId: c.id,
        card: c
      });
    }
  }
  return shuffle(pile);
}

function createFighterState(sideIndex, participant, deckRecord) {
  const hero = deckRecord.deck.hero;
  const passiveId = hero.passiveId || "scholar_shield";
  const drawPile = buildDrawPile(deckRecord.deck.cards);
  const hand = [];
  for (let i = 0; i < INITIAL_HAND_SIZE && drawPile.length > 0; i++) {
    hand.push(drawPile.pop());
  }
  return {
    side: sideIndex,
    userId: String(participant.userId),
    username: String(participant.username || deckRecord.ownerName || "擂台选手"),
    role: String(participant.role || "student"),
    isBot: !!participant.isBot,
    deckId: deckRecord.deckId,
    deckName: deckRecord.deck.deckName,
    subject: deckRecord.deck.subject,
    hero: {
      name: hero.name,
      title: hero.title || "",
      emoji: hero.emoji || "⚔️",
      avatarUrl: hero.avatarUrl || "",
      accentColor: hero.accentColor || "#3b82f6",
      passiveId,
      passiveName: HERO_PASSIVES[passiveId]?.name || "",
      passiveDesc: HERO_PASSIVES[passiveId]?.desc || ""
    },
    hp: HERO_MAX_HP,
    maxHp: HERO_MAX_HP,
    shield: passiveId === "iron_will" ? 8 : 0,
    energy: BASE_START_ENERGY,
    maxEnergy: BASE_START_ENERGY,
    ownTurns: sideIndex === 0 ? 1 : 0,
    cardsPlayed: 0,
    nextFreezePenalty: 0,
    burn: null, // { value, turns }
    weaken: null, // { value, turns }
    thorns: null, // { value, turns }
    hand,
    drawPile,
    discardPile: []
  };
}

function drawCards(fighter, count) {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (fighter.hand.length >= MAX_HAND_SIZE) break;
    if (fighter.drawPile.length === 0) {
      if (fighter.discardPile.length === 0) break;
      fighter.drawPile = shuffle(fighter.discardPile);
      fighter.discardPile = [];
    }
    const next = fighter.drawPile.pop();
    if (next) {
      fighter.hand.push(next);
      drawn++;
    }
  }
  return drawn;
}

function serializeCardForClient(cardEntry) {
  const c = cardEntry.card;
  return {
    uid: cardEntry.uid,
    id: c.id,
    name: c.name,
    cost: c.cost,
    kind: c.kind,
    questionType: c.questionType,
    comboCount: c.comboCount || 1,
    damage: c.damage || 0,
    shield: c.shield || 0,
    heal: c.heal || 0,
    effects: c.effects || [],
    flavor: c.flavor || "",
    poolSize: c.statsMeta?.effectivePoolSize || 0
  };
}

function computeAiDefenseAccuracy(card) {
  const poolSize = Number(card?.statsMeta?.effectivePoolSize) || 10;
  const baseAcc = 0.78 - (Math.min(45, poolSize) / 45) * 0.30;
  const formatFactor = card.questionType === "combo"
    ? 0.56
    : (card.questionType === "input" ? 0.64 : 1.0);
  return Math.max(0.16, Math.min(0.82, baseAcc * formatFactor));
}

function createCardArenaBattleManager({ store, safeSend, sendToUser, broadcastAll }) {
  // matchId -> Match
  const matches = new Map();
  // userId -> matchId (每个在线玩家同一时间只在一场对局中)
  const userActiveMatch = new Map();
  // roomId -> { roomId, hostUserId, hostName, hostRole, deckId, deckName, subject, hero, createdAt }
  const pvpRooms = new Map();

  function clearChallengeTimer(match) {
    if (match?.challengeTimer) {
      clearTimeout(match.challengeTimer);
      match.challengeTimer = null;
    }
  }

  function pushLog(match, text, tone = "info") {
    match.logs.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      turn: match.turnNumber,
      text,
      tone
    });
    if (match.logs.length > 24) {
      match.logs = match.logs.slice(-24);
    }
  }

  function serializeMatchForUser(match, viewerUserId) {
    const uid = String(viewerUserId || "");
    const mySide = match.fighters[1].userId === uid && !match.fighters[1].isBot ? 1 : 0;
    const oppSide = mySide === 0 ? 1 : 0;
    const me = match.fighters[mySide];
    const opp = match.fighters[oppSide];

    const pc = match.pendingChallenge;
    let challengeView = null;
    if (pc) {
      const isResponder = pc.responderSide === mySide;
      challengeView = {
        challengeId: pc.challengeId,
        cardName: pc.card.name,
        cardKind: pc.card.kind,
        questionType: pc.card.questionType,
        casterSide: pc.casterSide === mySide ? "me" : "opp",
        responderSide: isResponder ? "me" : "opp",
        isMyAnswer: isResponder,
        expiresAt: pc.expiresAt,
        timeLimitSec: pc.challenge.timeLimitSec,
        // 永不向前端提前泄露答案和解析！
        items: isResponder
          ? pc.challenge.items.map((it) => ({
            mode: it.mode,
            prompt: it.prompt,
            options: it.options || []
          }))
          : []
      };
    }

    const formatFighter = (f, includeHand) => ({
      userId: f.userId,
      username: f.username,
      isBot: f.isBot,
      deckId: f.deckId,
      deckName: f.deckName,
      subject: f.subject,
      hero: f.hero,
      hp: f.hp,
      maxHp: f.maxHp,
      shield: f.shield,
      energy: f.energy,
      maxEnergy: f.maxEnergy,
      burn: f.burn,
      weaken: f.weaken,
      thorns: f.thorns,
      nextFreezePenalty: f.nextFreezePenalty,
      handCount: f.hand.length,
      drawCount: f.drawPile.length,
      discardCount: f.discardPile.length,
      ...(includeHand ? { hand: f.hand.map(serializeCardForClient) } : {})
    });

    return {
      matchId: match.matchId,
      mode: match.mode,
      status: match.status,
      turnNumber: match.turnNumber,
      isMyTurn: match.activeSide === mySide,
      activeSide: match.activeSide === mySide ? "me" : "opp",
      winnerSide: match.winnerSide === null ? null : (match.winnerSide === mySide ? "me" : "opp"),
      winnerName: match.winnerSide !== null ? match.fighters[match.winnerSide].username : "",
      me: formatFighter(me, true),
      opp: formatFighter(opp, false),
      pendingChallenge: challengeView,
      lastResolution: match.lastResolution
        ? {
          ...match.lastResolution,
          casterSide: match.lastResolution.casterSide === mySide ? "me" : "opp",
          responderSide: match.lastResolution.responderSide === mySide ? "me" : "opp"
        }
        : null,
      logs: match.logs.slice(-10)
    };
  }

  function pushMatchStateToParticipants(match) {
    for (const fighter of match.fighters) {
      if (fighter.isBot) continue;
      if (typeof sendToUser === "function") {
        sendToUser(fighter.userId, {
          type: "card_arena_state",
          payload: serializeMatchForUser(match, fighter.userId)
        });
      }
    }
  }

  function broadcastRoomsUpdate() {
    if (typeof broadcastAll === "function") {
      broadcastAll({
        type: "card_arena_rooms",
        payload: { rooms: listRooms() }
      });
    }
  }

  function finishMatch(match, winnerSide, reasonText = "") {
    if (match.status === "finished") return;
    clearChallengeTimer(match);
    match.status = "finished";
    match.winnerSide = winnerSide;
    match.pendingChallenge = null;
    const winner = match.fighters[winnerSide];
    const loser = match.fighters[winnerSide === 0 ? 1 : 0];
    if (reasonText) pushLog(match, reasonText, "win");
    pushLog(match, `🏆 ${winner.username}（${winner.hero.name}）赢得本场擂台赛！`, "win");

    store.recordMatchResult({
      matchId: match.matchId,
      mode: match.mode,
      winner: {
        userId: winner.userId,
        username: winner.username,
        role: winner.role,
        isBot: winner.isBot,
        deckId: winner.deckId,
        deckName: winner.deckName
      },
      loser: {
        userId: loser.userId,
        username: loser.username,
        role: loser.role,
        isBot: loser.isBot,
        deckId: loser.deckId,
        deckName: loser.deckName
      },
      turns: match.turnNumber
    });

    for (const f of match.fighters) {
      if (!f.isBot && userActiveMatch.get(f.userId) === match.matchId) {
        userActiveMatch.delete(f.userId);
      }
    }

    pushMatchStateToParticipants(match);
    // 保留终局快照 5 分钟便于查看结算，然后自动清理
    const cleanupTimer = setTimeout(() => {
      matches.delete(match.matchId);
    }, 5 * 60 * 1000);
    if (typeof cleanupTimer.unref === "function") cleanupTimer.unref();
  }

  function checkVictory(match) {
    if (match.status === "finished") return true;
    const f0 = match.fighters[0];
    const f1 = match.fighters[1];
    if (f0.hp <= 0 && f1.hp <= 0) {
      // 同时归零时由当前主动出牌方获胜
      finishMatch(match, match.activeSide);
      return true;
    }
    if (f0.hp <= 0) {
      finishMatch(match, 1);
      return true;
    }
    if (f1.hp <= 0) {
      finishMatch(match, 0);
      return true;
    }
    return false;
  }

  function dealDamage(target, rawDmg, pierce = false) {
    const dmg = Math.max(0, Math.round(rawDmg));
    if (dmg === 0) return { hpLoss: 0, shieldLoss: 0 };
    let shieldLoss = 0;
    let remaining = dmg;
    if (!pierce && target.shield > 0) {
      shieldLoss = Math.min(target.shield, remaining);
      target.shield -= shieldLoss;
      remaining -= shieldLoss;
    }
    const hpLoss = Math.min(target.hp, remaining);
    target.hp = Math.max(0, target.hp - hpLoss);
    return { hpLoss, shieldLoss };
  }

  function applyCardEffects(match, caster, defender, card, hpDamageDealt) {
    const applied = [];
    for (const ef of card.effects || []) {
      switch (ef.type) {
        case "shield":
          caster.shield += ef.value;
          applied.push(`护盾 +${ef.value}`);
          break;
        case "draw": {
          const got = drawCards(caster, ef.value);
          applied.push(`抽牌 +${got}`);
          break;
        }
        case "energy":
          caster.energy = Math.min(MAX_ENERGY_CAP + 2, caster.energy + ef.value);
          applied.push(`回能 +${ef.value}`);
          break;
        case "burn": {
          const bonus = caster.hero.passiveId === "flame_master" ? 1 : 0;
          const val = ef.value + bonus;
          defender.burn = {
            value: Math.max(val, defender.burn?.value || 0),
            turns: Math.max(ef.turns || 2, defender.burn?.turns || 0)
          };
          applied.push(`灼烧 ${val}×${defender.burn.turns}回合`);
          break;
        }
        case "lifesteal": {
          const healAmt = Math.max(1, Math.round((hpDamageDealt * ef.value) / 100));
          const realHeal = Math.min(caster.maxHp - caster.hp, healAmt);
          caster.hp += realHeal;
          if (realHeal > 0) applied.push(`吸血 +${realHeal}`);
          break;
        }
        case "weaken":
          defender.weaken = {
            value: Math.max(ef.value, defender.weaken?.value || 0),
            turns: Math.max(ef.turns || 1, defender.weaken?.turns || 0)
          };
          applied.push(`虚弱 -${ef.value}%`);
          break;
        case "thorns":
          caster.thorns = {
            value: Math.max(ef.value, caster.thorns?.value || 0),
            turns: Math.max(ef.turns || 2, caster.thorns?.turns || 0)
          };
          applied.push(`反伤 ${ef.value}×${ef.turns}回合`);
          break;
        case "pierce":
          applied.push("破甲无视护盾");
          break;
        case "freeze":
          defender.nextFreezePenalty = Math.min(2, (defender.nextFreezePenalty || 0) + 1);
          applied.push("冻结下回合 -1 能量");
          break;
        case "execute":
          applied.push("残血斩杀");
          break;
        case "shock":
          if (defender.hand.length > 0) {
            const dropIdx = Math.floor(Math.random() * defender.hand.length);
            const [dropped] = defender.hand.splice(dropIdx, 1);
            defender.discardPile.push(dropped);
            applied.push(`震慑弃牌【${dropped.card.name}】`);
          }
          break;
        default:
          break;
      }
    }
    return applied;
  }

  function resolveCardOutcome(match, casterSide, card, grade) {
    const defenderSide = casterSide === 0 ? 1 : 0;
    const caster = match.fighters[casterSide];
    const defender = match.fighters[defenderSide];
    const responderSide = card.kind === "attack" ? defenderSide : casterSide;

    const resolution = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      cardName: card.name,
      cardKind: card.kind,
      casterSide,
      responderSide,
      allCorrect: grade.allCorrect,
      correctCount: grade.correctCount,
      totalCount: grade.totalCount,
      damageDealt: 0,
      shieldBlocked: 0,
      healed: 0,
      shieldGained: 0,
      effectsText: [],
      summaryText: "",
      results: grade.results
    };

    if (card.kind === "attack") {
      let baseDmg = card.damage || 1;
      if (caster.weaken && caster.weaken.value > 0) {
        baseDmg = Math.max(1, Math.round(baseDmg * (1 - caster.weaken.value / 100)));
      }
      const hasPierce = (card.effects || []).some((e) => e.type === "pierce");
      const executeEf = (card.effects || []).find((e) => e.type === "execute");

      let totalDmgToApply = 0;
      const triggerEffects = !grade.allCorrect;

      if (card.questionType === "combo" && grade.totalCount > 1) {
        const perHit = Math.floor(baseDmg / grade.totalCount);
        const rem = baseDmg - perHit * grade.totalCount;
        grade.results.forEach((r, idx) => {
          const hitBase = perHit + (idx === grade.totalCount - 1 ? rem : 0);
          totalDmgToApply += r.correct
            ? Math.max(1, Math.round(hitBase * DEFENSE_BLOCK_DAMAGE_RATIO))
            : hitBase;
        });
      } else if (grade.allCorrect) {
        totalDmgToApply = Math.max(1, Math.round(baseDmg * DEFENSE_BLOCK_DAMAGE_RATIO));
      } else {
        totalDmgToApply = baseDmg;
      }

      if (triggerEffects && executeEf && defender.hp < defender.maxHp * 0.4) {
        totalDmgToApply = Math.round(totalDmgToApply * (1 + executeEf.value / 100));
      }

      const dmgRes = dealDamage(defender, totalDmgToApply, triggerEffects && hasPierce);
      resolution.damageDealt = dmgRes.hpLoss;
      resolution.shieldBlocked = dmgRes.shieldLoss;

      if (grade.allCorrect) {
        if (defender.hero.passiveId === "scholar_shield") {
          defender.shield += 3;
          resolution.effectsText.push("学识护盾 +3");
        }
        resolution.summaryText = `🛡️ 完美格挡！【${card.name}】伤害减免 70%（实伤 ${dmgRes.hpLoss}，免疫特效）`;
        pushLog(match, `${defender.username} 答对防御【${card.name}】，仅受 ${dmgRes.hpLoss} 伤并免疫特效`, "block");
      } else {
        const efList = applyCardEffects(match, caster, defender, card, dmgRes.hpLoss);
        resolution.effectsText.push(...efList);
        resolution.summaryText = `💥 命中！【${card.name}】造成 ${dmgRes.hpLoss} 伤害${efList.length ? `（${efList.join(" · ")}）` : ""}`;
        pushLog(match, `${caster.username}【${card.name}】命中，造成 ${dmgRes.hpLoss} 伤${efList.length ? ` [${efList.join("、")}]` : ""}`, "hit");
      }

      // 荆棘反伤
      if (defender.thorns && defender.thorns.value > 0 && caster.hp > 0) {
        const refRes = dealDamage(caster, defender.thorns.value, false);
        pushLog(match, `${defender.username} 荆棘反伤反弹 ${refRes.hpLoss} 点伤害`, "info");
      }
    } else {
      // 增益卡（support）：出牌者自己答题
      if (grade.allCorrect) {
        if (card.shield > 0) {
          caster.shield += card.shield;
          resolution.shieldGained += card.shield;
        }
        if (card.heal > 0) {
          const bonus = caster.hero.passiveId === "vital_spring" ? 3 : 0;
          const realHeal = Math.min(caster.maxHp - caster.hp, card.heal + bonus);
          caster.hp += realHeal;
          resolution.healed = realHeal;
        } else if (caster.hero.passiveId === "vital_spring") {
          const realHeal = Math.min(caster.maxHp - caster.hp, 3);
          caster.hp += realHeal;
          resolution.healed = realHeal;
        }
        const efList = applyCardEffects(match, caster, defender, card, 0);
        resolution.effectsText.push(...efList);
        const parts = [];
        if (resolution.shieldGained > 0) parts.push(`护盾 +${resolution.shieldGained}`);
        if (resolution.healed > 0) parts.push(`生命 +${resolution.healed}`);
        parts.push(...efList);
        resolution.summaryText = `✨ 发动成功！【${card.name}】${parts.join(" · ")}`;
        pushLog(match, `${caster.username} 答对发动【${card.name}】（${parts.join("、")}）`, "buff");
      } else {
        resolution.summaryText = `💨 发动失败！【${card.name}】答错，法力消耗且效果失效`;
        pushLog(match, `${caster.username} 发动【${card.name}】答错失效`, "miss");
      }
    }

    match.lastResolution = resolution;
    checkVictory(match);
  }

  function startNextTurn(match) {
    if (match.status === "finished") return;
    match.activeSide = match.activeSide === 0 ? 1 : 0;
    if (match.activeSide === 0) {
      match.turnNumber += 1;
    }
    const active = match.fighters[match.activeSide];
    active.ownTurns += 1;

    // 灼烧结算
    if (active.burn && active.burn.turns > 0) {
      const burnRes = dealDamage(active, active.burn.value, false);
      pushLog(match, `🔥 ${active.username} 受到灼烧伤害 -${burnRes.hpLoss}`, "hit");
      active.burn.turns -= 1;
      if (active.burn.turns <= 0) active.burn = null;
      if (checkVictory(match)) return;
    }

    // 衰减状态回合数
    if (active.weaken) {
      active.weaken.turns -= 1;
      if (active.weaken.turns <= 0) active.weaken = null;
    }
    if (active.thorns) {
      active.thorns.turns -= 1;
      if (active.thorns.turns <= 0) active.thorns = null;
    }

    // 刷新能量与抽牌
    const baseMax = Math.min(MAX_ENERGY_CAP, BASE_START_ENERGY + Math.max(0, active.ownTurns - 1));
    const penalty = active.nextFreezePenalty || 0;
    active.nextFreezePenalty = 0;
    active.maxEnergy = Math.max(1, baseMax - penalty);
    active.energy = active.maxEnergy;

    const extraDraw = (active.hero.passiveId === "quick_study" && active.ownTurns % 3 === 0) ? 1 : 0;
    drawCards(active, 1 + extraDraw);

    match.aiPlaysThisTurn = 0;
    if (active.isBot) {
      runAiTurnStep(match);
    }
  }

  function runAiTurnStep(match) {
    if (match.status === "finished") return;
    const ai = match.fighters[match.activeSide];
    if (!ai || !ai.isBot) return;
    if (match.pendingChallenge) return;

    while (match.status === "playing" && !match.pendingChallenge) {
      if ((match.aiPlaysThisTurn || 0) >= MAX_AI_PLAYS_PER_TURN) {
        startNextTurn(match);
        return;
      }
      const playable = ai.hand
        .filter((h) => h.card.cost <= ai.energy)
        .sort((a, b) => {
          // 血量低时优先治疗/护盾，否则优先高费进攻卡
          const scoreA = (ai.hp < 55 && a.card.kind === "support" ? 10 : 0) + a.card.cost * 3 + (a.card.damage || 0);
          const scoreB = (ai.hp < 55 && b.card.kind === "support" ? 10 : 0) + b.card.cost * 3 + (b.card.damage || 0);
          return scoreB - scoreA;
        });

      if (playable.length === 0) {
        startNextTurn(match);
        return;
      }

      const chosen = playable[0];
      match.aiPlaysThisTurn = (match.aiPlaysThisTurn || 0) + 1;
      executeCardPlayInternal(match, match.activeSide, chosen.uid);
      // 若 AI 打出进攻卡触发了人类玩家的答题防御，循环立即暂停等待人类提交答案！
      if (match.pendingChallenge || match.status === "finished") {
        return;
      }
    }
  }

  function scheduleChallengeTimeout(match, challengeId, delayMs) {
    clearChallengeTimer(match);
    match.challengeTimer = setTimeout(() => {
      if (match.status !== "playing" || !match.pendingChallenge || match.pendingChallenge.challengeId !== challengeId) {
        return;
      }
      const pc = match.pendingChallenge;
      const blankAnswers = pc.challenge.items.map(() => "");
      const grade = gradeChallengeAnswers(pc.challenge, blankAnswers);
      match.pendingChallenge = null;
      pushLog(match, `⏱️ ${match.fighters[pc.responderSide].username} 答题超时！`, "miss");
      resolveCardOutcome(match, pc.casterSide, pc.card, grade);
      if (match.status === "playing" && match.fighters[match.activeSide].isBot) {
        runAiTurnStep(match);
      }
      pushMatchStateToParticipants(match);
    }, delayMs);
    if (typeof match.challengeTimer.unref === "function") match.challengeTimer.unref();
  }

  function executeCardPlayInternal(match, casterSide, cardUid) {
    const caster = match.fighters[casterSide];
    const defenderSide = casterSide === 0 ? 1 : 0;
    const defender = match.fighters[defenderSide];
    const idx = caster.hand.findIndex((h) => h.uid === cardUid);
    if (idx === -1) return { ok: false, message: "手牌中找不到该卡牌" };

    const entry = caster.hand[idx];
    const card = entry.card;
    if (card.cost > caster.energy) {
      return { ok: false, message: "能量不足" };
    }

    caster.energy -= card.cost;
    caster.hand.splice(idx, 1);
    caster.discardPile.push(entry);
    caster.cardsPlayed += 1;
    if (caster.hero.passiveId === "combo_spark" && caster.cardsPlayed % 3 === 0) {
      caster.energy = Math.min(MAX_ENERGY_CAP + 2, caster.energy + 1);
      pushLog(match, `⚡ ${caster.username} 触发「连击火花」，回复 +1 能量`, "buff");
    }

    const challenge = sampleCardChallenge(card, match.usedQuestionKeys);
    const responderSide = card.kind === "attack" ? defenderSide : casterSide;
    const responder = match.fighters[responderSide];

    if (responder.isBot) {
      // 异步模式 AI 模拟答题
      const acc = card.kind === "attack" ? computeAiDefenseAccuracy(card) : 0.72;
      const simulatedAnswers = challenge.items.map((it) => (Math.random() < acc ? it.answer : "__AI_WRONG__"));
      const grade = gradeChallengeAnswers(challenge, simulatedAnswers);
      resolveCardOutcome(match, casterSide, card, grade);
      return { ok: true };
    }

    // 人类玩家答题
    const challengeId = makeBattleId("chg");
    const limitMs = (challenge.timeLimitSec + 2) * 1000;
    match.pendingChallenge = {
      challengeId,
      casterSide,
      responderSide,
      card,
      challenge,
      expiresAt: Date.now() + limitMs
    };
    scheduleChallengeTimeout(match, challengeId, limitMs);
    return { ok: true };
  }

  function pickDeckForUser(user, requestedDeckId) {
    if (requestedDeckId) {
      const rec = store.getDeckRecord(requestedDeckId);
      if (!rec) return { ok: false, message: "所选卡组不存在" };
      if (rec.status !== "approved") {
        return { ok: false, message: "该卡组尚未通过老师审核，无法上擂台" };
      }
      if (!rec.isOfficial && rec.ownerId !== String(user.userId) && !user.isAdmin) {
        return { ok: false, message: "只能使用自己已过审的自创卡组或官方示例卡组出战" };
      }
      return { ok: true, record: rec };
    }
    // 自动优先挑选自己已过审的卡组，否则回退官方示例卡组
    const myApproved = store.listUserDecks(user.userId).find((d) => d.status === "approved");
    const fallbackId = myApproved ? myApproved.deckId : "official_english_starter";
    const rec = store.getDeckRecord(fallbackId);
    if (!rec) return { ok: false, message: "暂无可用过审卡组" };
    return { ok: true, record: rec };
  }

  function startAsyncMatch(user, { myDeckId, targetDeckId }) {
    const existingId = userActiveMatch.get(String(user.userId));
    if (existingId && matches.has(existingId)) {
      const old = matches.get(existingId);
      if (old.status === "playing") {
        clearChallengeTimer(old);
        matches.delete(existingId);
      }
      userActiveMatch.delete(String(user.userId));
    }

    const myPick = pickDeckForUser(user, myDeckId);
    if (!myPick.ok) return myPick;

    const targetRec = store.getDeckRecord(targetDeckId);
    if (!targetRec || targetRec.status !== "approved") {
      return { ok: false, message: "目标擂台卡组不存在或未上架" };
    }

    const matchId = makeBattleId("async");
    const f0 = createFighterState(0, { ...user, isBot: false }, myPick.record);
    const f1 = createFighterState(
      1,
      {
        userId: targetRec.ownerId,
        username: `${targetRec.ownerName} (AI托管)`,
        role: targetRec.ownerRole,
        isBot: true
      },
      targetRec
    );

    const match = {
      matchId,
      mode: "async",
      status: "playing",
      turnNumber: 1,
      activeSide: 0,
      winnerSide: null,
      fighters: [f0, f1],
      pendingChallenge: null,
      challengeTimer: null,
      lastResolution: null,
      usedQuestionKeys: new Set(),
      aiPlaysThisTurn: 0,
      logs: []
    };
    pushLog(match, `⚔️ 异步打擂开始：${f0.hero.name} vs ${f1.hero.name}`, "info");

    matches.set(matchId, match);
    userActiveMatch.set(String(user.userId), matchId);
    return { ok: true, state: serializeMatchForUser(match, user.userId) };
  }

  function getMatchForUser(userId, matchId = "") {
    const id = String(matchId || userActiveMatch.get(String(userId)) || "");
    if (!id) return null;
    const match = matches.get(id);
    if (!match) return null;
    const belongs = match.fighters.some((f) => !f.isBot && f.userId === String(userId));
    if (!belongs) return null;
    return match;
  }

  function playCard(user, { matchId, cardUid }) {
    const match = getMatchForUser(user.userId, matchId);
    if (!match || match.status !== "playing") {
      return { ok: false, message: "当前没有进行中的对局" };
    }
    if (match.pendingChallenge) {
      return { ok: false, message: "请先完成当前答题结算" };
    }
    const mySide = match.fighters[0].userId === String(user.userId) ? 0 : 1;
    if (match.activeSide !== mySide) {
      return { ok: false, message: "当前不是你的回合" };
    }
    const res = executeCardPlayInternal(match, mySide, String(cardUid || ""));
    if (!res.ok) return res;
    pushMatchStateToParticipants(match);
    return { ok: true, state: serializeMatchForUser(match, user.userId) };
  }

  function submitAnswer(user, { matchId, challengeId, answers }) {
    const match = getMatchForUser(user.userId, matchId);
    if (!match || match.status !== "playing") {
      return { ok: false, message: "当前没有进行中的对局" };
    }
    const pc = match.pendingChallenge;
    if (!pc || (challengeId && pc.challengeId !== challengeId)) {
      return { ok: false, message: "该题目已结算或已过期" };
    }
    const mySide = match.fighters[0].userId === String(user.userId) ? 0 : 1;
    if (pc.responderSide !== mySide) {
      return { ok: false, message: "当前需要对手作答" };
    }

    clearChallengeTimer(match);
    const grade = gradeChallengeAnswers(pc.challenge, answers);
    match.pendingChallenge = null;
    resolveCardOutcome(match, pc.casterSide, pc.card, grade);

    if (match.status === "playing" && match.fighters[match.activeSide].isBot) {
      runAiTurnStep(match);
    }
    pushMatchStateToParticipants(match);
    return { ok: true, state: serializeMatchForUser(match, user.userId) };
  }

  function endTurn(user, { matchId }) {
    const match = getMatchForUser(user.userId, matchId);
    if (!match || match.status !== "playing") {
      return { ok: false, message: "当前没有进行中的对局" };
    }
    if (match.pendingChallenge) {
      return { ok: false, message: "请先完成当前答题结算" };
    }
    const mySide = match.fighters[0].userId === String(user.userId) ? 0 : 1;
    if (match.activeSide !== mySide) {
      return { ok: false, message: "当前不是你的回合" };
    }
    startNextTurn(match);
    pushMatchStateToParticipants(match);
    return { ok: true, state: serializeMatchForUser(match, user.userId) };
  }

  function surrender(user, { matchId }) {
    const match = getMatchForUser(user.userId, matchId);
    if (!match || match.status !== "playing") {
      return { ok: false, message: "当前没有进行中的对局" };
    }
    const mySide = match.fighters[0].userId === String(user.userId) ? 0 : 1;
    finishMatch(match, mySide === 0 ? 1 : 0, `${match.fighters[mySide].username} 主动认输`);
    return { ok: true, state: serializeMatchForUser(match, user.userId) };
  }

  // ============================================================================
  // 实时 1v1 约战大厅（经由聊天室 WebSocket 转发）
  // ============================================================================
  function listRooms() {
    return Array.from(pvpRooms.values())
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  function createPvpRoom(user, { deckId }) {
    const uid = String(user.userId);
    if (userActiveMatch.has(uid)) {
      const m = matches.get(userActiveMatch.get(uid));
      if (m && m.status === "playing") {
        return { ok: false, message: "你当前正在对局中，请先结束当前战斗" };
      }
      userActiveMatch.delete(uid);
    }
    const pick = pickDeckForUser(user, deckId);
    if (!pick.ok) return pick;

    // 移除自己之前的空房间
    for (const [rid, rm] of pvpRooms.entries()) {
      if (rm.hostUserId === uid) pvpRooms.delete(rid);
    }

    const roomId = String(1000 + Math.floor(Math.random() * 9000));
    const room = {
      roomId,
      hostUserId: uid,
      hostName: String(user.username || "同学"),
      hostRole: String(user.role || "student"),
      deckId: pick.record.deckId,
      deckName: pick.record.deck.deckName,
      subject: pick.record.deck.subject,
      hero: pick.record.deck.hero,
      createdAt: Date.now()
    };
    pvpRooms.set(roomId, room);
    broadcastRoomsUpdate();
    return { ok: true, room };
  }

  function cancelPvpRoom(user, roomId = "") {
    const uid = String(user.userId);
    let removed = false;
    for (const [rid, rm] of pvpRooms.entries()) {
      if (rm.hostUserId === uid && (!roomId || rid === String(roomId))) {
        pvpRooms.delete(rid);
        removed = true;
      }
    }
    if (removed) broadcastRoomsUpdate();
    return { ok: true, removed };
  }

  function joinPvpRoom(user, { roomId, deckId }) {
    const uid = String(user.userId);
    const room = pvpRooms.get(String(roomId || ""));
    if (!room) {
      return { ok: false, message: "该约战房间不存在或已被取消" };
    }
    if (room.hostUserId === uid) {
      return { ok: false, message: "不能加入自己发起的约战房间" };
    }
    const hostDeck = store.getDeckRecord(room.deckId);
    if (!hostDeck || hostDeck.status !== "approved") {
      pvpRooms.delete(room.roomId);
      broadcastRoomsUpdate();
      return { ok: false, message: "房主卡组状态已变化，房间已失效" };
    }
    const guestPick = pickDeckForUser(user, deckId);
    if (!guestPick.ok) return guestPick;

    pvpRooms.delete(room.roomId);
    broadcastRoomsUpdate();

    const matchId = makeBattleId("pvp");
    const f0 = createFighterState(
      0,
      { userId: room.hostUserId, username: room.hostName, role: room.hostRole, isBot: false },
      hostDeck
    );
    const f1 = createFighterState(
      1,
      { userId: uid, username: user.username, role: user.role, isBot: false },
      guestPick.record
    );

    const match = {
      matchId,
      mode: "pvp",
      status: "playing",
      turnNumber: 1,
      activeSide: 0,
      winnerSide: null,
      fighters: [f0, f1],
      pendingChallenge: null,
      challengeTimer: null,
      lastResolution: null,
      usedQuestionKeys: new Set(),
      logs: []
    };
    pushLog(match, `⚔️ 实时 1v1 擂台赛开始：${f0.username} vs ${f1.username}`, "info");
    matches.set(matchId, match);
    userActiveMatch.set(f0.userId, matchId);
    userActiveMatch.set(f1.userId, matchId);
    pushMatchStateToParticipants(match);

    return { ok: true, state: serializeMatchForUser(match, uid) };
  }

  function handleUserDisconnect(userId) {
    const uid = String(userId || "");
    if (!uid) return;
    let roomChanged = false;
    for (const [rid, rm] of pvpRooms.entries()) {
      if (rm.hostUserId === uid) {
        pvpRooms.delete(rid);
        roomChanged = true;
      }
    }
    if (roomChanged) broadcastRoomsUpdate();

    const mid = userActiveMatch.get(uid);
    if (mid && matches.has(mid)) {
      const match = matches.get(mid);
      if (match.status === "playing" && match.mode === "pvp") {
        const mySide = match.fighters[0].userId === uid ? 0 : 1;
        finishMatch(match, mySide === 0 ? 1 : 0, `${match.fighters[mySide].username} 断开连接，自动判负`);
      }
    }
  }

  function handleWsMessage(ws, user, msg) {
    const type = String(msg?.type || "");
    if (!type.startsWith("card_arena_")) return false;
    const payload = msg?.payload || {};

    const reply = (eventType, data) => {
      if (typeof safeSend === "function") {
        safeSend(ws, { type: eventType, payload: data });
      }
    };

    if (type === "card_arena_list_rooms") {
      reply("card_arena_rooms", { rooms: listRooms() });
      const active = getMatchForUser(user.userId);
      if (active && active.status === "playing") {
        reply("card_arena_state", serializeMatchForUser(active, user.userId));
      }
      return true;
    }
    if (type === "card_arena_create_room") {
      const res = createPvpRoom(user, payload);
      if (!res.ok) reply("card_arena_error", { message: res.message });
      else reply("card_arena_room_created", { room: res.room });
      return true;
    }
    if (type === "card_arena_cancel_room") {
      cancelPvpRoom(user, payload.roomId);
      return true;
    }
    if (type === "card_arena_join_room") {
      const res = joinPvpRoom(user, payload);
      if (!res.ok) reply("card_arena_error", { message: res.message });
      return true;
    }
    if (type === "card_arena_play_card") {
      const res = playCard(user, payload);
      if (!res.ok) reply("card_arena_error", { message: res.message });
      return true;
    }
    if (type === "card_arena_answer") {
      const res = submitAnswer(user, payload);
      if (!res.ok) reply("card_arena_error", { message: res.message });
      return true;
    }
    if (type === "card_arena_end_turn") {
      const res = endTurn(user, payload);
      if (!res.ok) reply("card_arena_error", { message: res.message });
      return true;
    }
    if (type === "card_arena_surrender") {
      const res = surrender(user, payload);
      if (!res.ok) reply("card_arena_error", { message: res.message });
      return true;
    }
    return false;
  }

  function shutdownAll() {
    pvpRooms.clear();
    for (const match of matches.values()) {
      clearChallengeTimer(match);
    }
    matches.clear();
    userActiveMatch.clear();
    broadcastRoomsUpdate();
  }

  return {
    listRooms,
    startAsyncMatch,
    getMatchForUser,
    serializeMatchForUser,
    playCard,
    submitAnswer,
    endTurn,
    surrender,
    createPvpRoom,
    cancelPvpRoom,
    joinPvpRoom,
    handleUserDisconnect,
    handleWsMessage,
    shutdownAll
  };
}

module.exports = {
  createCardArenaBattleManager
};
