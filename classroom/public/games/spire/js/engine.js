/* ============================================================================
   深渊尖塔 — Core Roguelike & Slay-the-Spire Combat Engine
   ============================================================================ */
window.Spire = window.Spire || {};

window.Spire.Engine = (function () {
  const DATA = window.Spire.DATA;
  const MapGen = window.Spire.MapGen;
  const Audio = window.Spire.Audio;
  const SAVE_KEY = 'spire_of_abyss_save_v1';
  const STATS_KEY = 'spire_of_abyss_stats_v1';

  let state = null;
  let listeners = {};

  function on(evt, fn) {
    if (!listeners[evt]) listeners[evt] = [];
    listeners[evt].push(fn);
  }

  function emit(evt, payload) {
    (listeners[evt] || []).forEach(fn => fn(payload));
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function getStats() {
    try {
      return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, wins: 0, bestFloor: 0 };
    } catch (e) { return { runs: 0, wins: 0, bestFloor: 0 }; }
  }

  function recordRunEnd(victory) {
    const s = getStats();
    s.runs++;
    if (victory) s.wins++;
    if (state && state.floor > s.bestFloor) s.bestFloor = state.floor;
    try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function saveRun() {
    if (!state || state.screen === 'title' || state.screen === 'gameover' || state.screen === 'victory') return;
    // Persist between-room run state cleanly
    const snap = {
      heroId: state.heroId,
      hp: state.hp,
      maxHp: state.maxHp,
      gold: state.gold,
      act: state.act,
      floor: state.floor,
      map: state.map,
      currentNodeId: state.currentNodeId,
      relics: state.relics,
      potions: state.potions,
      deck: state.deck.map(c => ({ id: c.id, upgraded: !!c.upgraded })),
      seenEvents: state.seenEvents,
      removeCost: state.removeCost,
      kills: state.kills,
      cardsPlayedTotal: state.cardsPlayedTotal
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(snap)); } catch (e) {}
  }

  function hasSavedRun() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  }

  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  function loadRun() {
    try {
      const snap = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!snap) return false;
      state = {
        screen: 'map',
        heroId: snap.heroId,
        hero: DATA.HEROES[snap.heroId],
        hp: snap.hp,
        maxHp: snap.maxHp,
        gold: snap.gold,
        act: snap.act,
        floor: snap.floor,
        map: snap.map,
        currentNodeId: snap.currentNodeId,
        relics: snap.relics || [],
        potions: snap.potions || [null, null, null],
        deck: (snap.deck || []).map(c => DATA.createCard(c.id, c.upgraded)),
        seenEvents: snap.seenEvents || [],
        removeCost: snap.removeCost || 65,
        kills: snap.kills || 0,
        cardsPlayedTotal: snap.cardsPlayedTotal || 0,
        combat: null,
        reward: null,
        shop: null,
        event: null
      };
      emit('stateChanged', state);
      return true;
    } catch (e) { return false; }
  }

  function newRun(heroId) {
    const hero = DATA.HEROES[heroId];
    const starterDeck = hero.starterDeck.map(id => DATA.createCard(id, false));
    state = {
      screen: 'map',
      heroId,
      hero,
      hp: hero.maxHp,
      maxHp: hero.maxHp,
      gold: 99,
      act: 1,
      floor: 0,
      map: MapGen.generateActMap(1),
      currentNodeId: null,
      relics: [hero.starterRelic],
      potions: ['heal_potion', null, null],
      deck: starterDeck,
      seenEvents: [],
      removeCost: 65,
      kills: 0,
      cardsPlayedTotal: 0,
      combat: null,
      reward: null,
      shop: null,
      event: null
    };
    saveRun();
    emit('stateChanged', state);
  }

  function getState() { return state; }

  function hasRelic(id) {
    return state && state.relics.includes(id);
  }

  function addRelic(id) {
    if (!id || hasRelic(id)) return false;
    state.relics.push(id);
    emit('relicPulse', id);
    return true;
  }

  function getRandomUnownedRelic() {
    const pool = Object.values(DATA.RELICS).filter(r => r.rarity !== 'starter' && !hasRelic(r.id));
    if (pool.length === 0) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function addPotion(potionId) {
    const idx = state.potions.findIndex(p => p === null);
    if (idx === -1) return false;
    state.potions[idx] = potionId;
    return true;
  }

  function getRandomPotionId() {
    const keys = Object.keys(DATA.POTIONS);
    return keys[Math.floor(Math.random() * keys.length)];
  }

  function healPlayer(amount) {
    const actual = Math.min(state.maxHp - state.hp, amount);
    state.hp = Math.min(state.maxHp, state.hp + amount);
    if (actual > 0) {
      Audio.play('heal');
      emit('popup', { target: 'player', text: '+' + actual, kind: 'heal' });
    }
    return actual;
  }

  function damagePlayerOutsideCombat(amount) {
    state.hp = Math.max(1, state.hp - amount);
    Audio.play('hurt');
  }

  // ================= MAP NAVIGATION =================
  function getReachableNodeIds() {
    if (!state || !state.map) return new Set();
    if (!state.currentNodeId) {
      return new Set(state.map.rows[0].map(n => n.id));
    }
    const cur = findNode(state.currentNodeId);
    return new Set(cur ? cur.next : []);
  }

  function findNode(nodeId) {
    if (!state || !state.map) return null;
    for (const row of state.map.rows) {
      for (const n of row) {
        if (n.id === nodeId) return n;
      }
    }
    return null;
  }

  function enterNode(nodeId) {
    const reachable = getReachableNodeIds();
    if (!reachable.has(nodeId)) return;
    const node = findNode(nodeId);
    if (!node) return;
    Audio.play('click');
    node.visited = true;
    state.currentNodeId = node.id;
    state.floor = node.floor;

    if (node.type === 'combat' || node.type === 'elite' || node.type === 'boss') {
      startCombat(node.type);
    } else if (node.type === 'rest') {
      state.screen = 'rest';
      emit('stateChanged', state);
    } else if (node.type === 'shop') {
      openShop();
    } else if (node.type === 'chest') {
      openChest();
    } else if (node.type === 'event' || node.type === 'altar') {
      openEvent(node.type);
    }
  }

  function returnToMap() {
    state.combat = null;
    state.reward = null;
    state.shop = null;
    state.event = null;
    state.screen = 'map';
    saveRun();
    emit('stateChanged', state);
  }

  function advanceToAct2() {
    state.act = 2;
    state.hp = state.maxHp; // Classic full heal between Acts!
    state.map = MapGen.generateActMap(2);
    state.currentNodeId = null;
    state.screen = 'map';
    Audio.play('victory');
    saveRun();
    emit('actBanner', { title: '第二幕 · 终焉血祭圣殿', sub: '生命已完全恢复 — 幽魂巫妖王在塔顶等候' });
    emit('stateChanged', state);
  }

  // ================= COMBAT SYSTEM =================
  let _enemyUid = 1;
  function spawnEnemy(enemyId) {
    const def = DATA.ENEMIES[enemyId];
    const hp = randInt(def.hpMin, def.hpMax);
    return {
      uid: 'e_' + (_enemyUid++),
      id: def.id,
      name: def.name,
      tier: def.tier,
      sprite: def.sprite,
      scale: def.scale || 1.0,
      hp,
      maxHp: hp,
      block: 0,
      status: { strength: 0, vulnerable: 0, weak: 0, poison: 0 },
      intent: null,
      dead: false
    };
  }

  function pickEncounter(nodeType) {
    const act = state.act;
    let key = 'act1_easy';
    if (act === 1) {
      if (nodeType === 'boss') key = 'act1_boss';
      else if (nodeType === 'elite') key = 'act1_elite';
      else if (state.floor <= 3) key = 'act1_easy';
      else key = 'act1_normal';
    } else {
      if (nodeType === 'boss') key = 'act2_boss';
      else if (nodeType === 'elite') key = 'act2_elite';
      else key = 'act2_normal';
    }
    const pool = DATA.ENCOUNTERS[key];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function startCombat(nodeType) {
    const enemyIds = pickEncounter(nodeType);
    const enemies = enemyIds.map(id => spawnEnemy(id));

    const maxEnergy = state.hero.energy + (hasRelic('cursed_crown') ? 1 : 0);
    // Clone master deck for this combat
    const drawPile = shuffle(state.deck.map(c => DATA.createCard(c.id, c.upgraded)));

    const combat = {
      nodeType,
      bg: (state.act === 2 || nodeType === 'boss') ? 'assets/bg/bg_boss_sanctum.jpg' : 'assets/bg/bg_dungeon.jpg',
      turn: 0,
      phase: 'player', // 'player' | 'enemy' | 'ending'
      energy: maxEnergy,
      maxEnergy,
      block: 0,
      status: {
        strength: 0,
        dexterity: 0,
        vulnerable: 0,
        weak: 0,
        flameBarrier: 0,
        demonForm: 0,
        noxiousFumes: 0,
        blur: 0,
        nextTurnEnergy: 0
      },
      drawPile,
      hand: [],
      discardPile: [],
      exhaustPile: [],
      enemies,
      attacksPlayedThisTurn: 0,
      cardsPlayedThisTurn: 0,
      busy: false
    };

    state.combat = combat;
    state.screen = 'combat';

    // Combat-start relics
    if (hasRelic('war_totem')) {
      combat.status.strength += 1;
      emit('relicPulse', 'war_totem');
    }
    if (hasRelic('anchor')) {
      combat.block += 10;
      emit('relicPulse', 'anchor');
    }
    if (hasRelic('cursed_crown')) {
      combat.discardPile.push(DATA.createCard('c_wound', false));
      emit('relicPulse', 'cursed_crown');
    }

    startPlayerTurn();
  }

  function rollEnemyIntents() {
    const c = state.combat;
    if (!c) return;
    c.enemies.forEach(e => {
      if (e.dead || e.hp <= 0) return;
      const def = DATA.ENEMIES[e.id];
      e.intent = def.ai(e, c.turn, c);
    });
  }

  function startPlayerTurn() {
    const c = state.combat;
    if (!c) return;
    c.turn++;
    c.phase = 'player';
    c.busy = false;
    c.attacksPlayedThisTurn = 0;
    c.cardsPlayedThisTurn = 0;

    // Block decay (unless Blur active!)
    if (c.status.blur > 0) {
      c.status.blur--;
    } else if (c.turn > 1) {
      c.block = 0;
    }
    c.status.flameBarrier = 0;

    // Energy refill + relics + nextTurnEnergy
    c.energy = c.maxEnergy + c.status.nextTurnEnergy;
    c.status.nextTurnEnergy = 0;
    if (c.turn === 1 && hasRelic('spirit_lantern')) {
      c.energy += 1;
      emit('relicPulse', 'spirit_lantern');
    }

    // Power triggers
    if (c.status.demonForm > 0) {
      c.status.strength += c.status.demonForm;
      emit('popup', { target: 'player', text: `+${c.status.demonForm} 力量`, kind: 'buff' });
      emit('vfx', { kind: 'aura_gold', target: 'player' });
    }
    if (c.status.noxiousFumes > 0) {
      c.enemies.forEach(e => {
        if (!e.dead) {
          e.status.poison += c.status.noxiousFumes;
          emit('popup', { target: e.uid, text: `+${c.status.noxiousFumes} 中毒`, kind: 'poison' });
        }
      });
      emit('vfx', { kind: 'aura_green', target: 'all_enemies' });
    }

    // Roll enemy intents for this turn
    rollEnemyIntents();

    // Draw cards (5 + 2 on turn 1 if snake_ring)
    let drawCount = 5;
    if (c.turn === 1 && hasRelic('snake_ring')) {
      drawCount += 2;
      emit('relicPulse', 'snake_ring');
    }
    drawCards(drawCount);

    if (c.turn > 1) Audio.play('turn_start');
    emit('turnBanner', { text: `第 ${c.turn} 回合`, sub: '你的回合' });
    emit('stateChanged', state);
  }

  function drawCards(count) {
    const c = state.combat;
    if (!c) return;
    for (let i = 0; i < count; i++) {
      if (c.hand.length >= 10) break; // Max hand size 10
      if (c.drawPile.length === 0) {
        if (c.discardPile.length === 0) break;
        c.drawPile = shuffle(c.discardPile);
        c.discardPile = [];
      }
      const card = c.drawPile.pop();
      c.hand.push(card);
    }
    if (count > 0) Audio.play('card_draw');
  }

  // Dynamic damage preview & calculation (live Slay-the-Spire formula!)
  function calcCardDamage(card, targetEnemy) {
    if (!state || !state.combat) return { value: card.damage || 0, mod: 0 };
    const c = state.combat;
    let base = card.damage || 0;
    if (card.damageEqualsBlock) {
      base += c.block + (card.block ? calcCardBlock(card).value : 0);
    }
    const strMult = card.strMult || 1;
    let val = base + (c.status.strength * strMult);
    if (c.status.weak > 0) val = Math.floor(val * 0.75);
    if (targetEnemy && !targetEnemy.dead) {
      if (card.executeDouble && targetEnemy.hp < targetEnemy.maxHp * 0.5) {
        val = val * 2;
      }
      if (targetEnemy.status.vulnerable > 0) {
        val = Math.floor(val * 1.5);
      }
    }
    val = Math.max(0, val);
    const rawBase = card.damage || 0;
    return { value: val, mod: val > rawBase ? 1 : (val < rawBase ? -1 : 0) };
  }

  function calcCardBlock(card) {
    if (!state || !state.combat) return { value: card.block || 0, mod: 0 };
    const base = card.block || 0;
    const val = Math.max(0, base + state.combat.status.dexterity);
    return { value: val, mod: val > base ? 1 : (val < base ? -1 : 0) };
  }

  function calcEnemyIntentDamage(enemy) {
    if (!enemy || !enemy.intent || !enemy.intent.damage) return 0;
    const c = state.combat;
    let val = enemy.intent.damage + enemy.status.strength;
    if (enemy.status.weak > 0) val = Math.floor(val * 0.75);
    if (c && c.status.vulnerable > 0) val = Math.floor(val * 1.5);
    return Math.max(0, val);
  }

  function canPlayCard(card) {
    const c = state && state.combat;
    if (!c || c.phase !== 'player' || c.busy) return false;
    if (card.unplayable || card.cost < 0) return false;
    if (card.cost > c.energy) return false;
    return true;
  }

  function dealDamageToEnemy(enemy, rawAmount, pierceBlock, vfxKind) {
    if (!enemy || enemy.dead || enemy.hp <= 0) return;
    let dmg = Math.max(0, rawAmount);
    if (!pierceBlock && enemy.block > 0) {
      const blocked = Math.min(enemy.block, dmg);
      enemy.block -= blocked;
      dmg -= blocked;
      if (blocked > 0 && dmg === 0) {
        Audio.play('block_hit');
        emit('popup', { target: enemy.uid, text: '格挡!', kind: 'block' });
        emit('vfx', { kind: 'shield', target: enemy.uid });
        return;
      }
    }
    enemy.hp = Math.max(0, enemy.hp - dmg);
    Audio.play(dmg >= 14 ? 'impact_heavy' : 'impact_light');
    emit('hit', { target: enemy.uid, heavy: dmg >= 14 });
    emit('popup', { target: enemy.uid, text: '-' + dmg, kind: 'damage', heavy: dmg >= 14 });
    if (vfxKind) emit('vfx', { kind: vfxKind, target: enemy.uid });

    if (enemy.hp <= 0 && !enemy.dead) {
      enemy.dead = true;
      state.kills++;
      Audio.play('enemy_death');
      emit('enemyDied', enemy.uid);
      if (hasRelic('vampire_fang')) {
        healPlayer(5);
        state.combat.status.strength += 1;
        emit('relicPulse', 'vampire_fang');
        emit('popup', { target: 'player', text: '+1 力量', kind: 'buff' });
      }
    }
  }

  function playCard(cardUid, targetEnemyUid) {
    const c = state && state.combat;
    if (!c || c.phase !== 'player' || c.busy) return false;
    const idx = c.hand.findIndex(x => x.uid === cardUid);
    if (idx === -1) return false;
    const card = c.hand[idx];
    if (!canPlayCard(card)) return false;

    let targetEnemy = null;
    if (card.target === 'enemy') {
      targetEnemy = c.enemies.find(e => e.uid === targetEnemyUid && !e.dead);
      if (!targetEnemy) {
        // Auto-target if only 1 alive enemy
        const alive = c.enemies.filter(e => !e.dead);
        if (alive.length === 1) targetEnemy = alive[0];
        else return false;
      }
    }

    // Spend energy & remove from hand
    c.energy -= card.cost;
    c.hand.splice(idx, 1);
    c.cardsPlayedThisTurn++;
    state.cardsPlayedTotal++;

    const prevAttacks = c.attacksPlayedThisTurn;
    if (card.type === 'attack') c.attacksPlayedThisTurn++;

    // SFX & Hero animation
    Audio.play(card.sfx || 'click');
    if (card.type === 'attack') emit('heroLunge');

    // HP cost (Blood Frenzy / Blood Pact)
    if (card.hpLoss) {
      state.hp = Math.max(1, state.hp - card.hpLoss);
      emit('popup', { target: 'player', text: '-' + card.hpLoss, kind: 'damage' });
    }

    // Block first (so Shield Bash includes its own gained block!)
    if (card.block) {
      const blk = calcCardBlock(card).value;
      c.block += blk;
      emit('popup', { target: 'player', text: '+' + blk + ' 格挡', kind: 'block' });
      if (!card.damage) emit('vfx', { kind: card.vfx || 'shield', target: 'player' });
    }

    // Damage execution
    if (card.damage !== undefined) {
      const hits = card.finisher ? Math.max(1, prevAttacks) : (card.hits || 1);
      const targets = card.target === 'all'
        ? c.enemies.filter(e => !e.dead)
        : (targetEnemy ? [targetEnemy] : []);

      // Compute damage BEFORE loop for Shield Bash cleanly (block already added!)
      const computeHitDmg = (en) => {
        let base = card.damage;
        if (card.damageEqualsBlock) base += c.block;
        let val = base + c.status.strength * (card.strMult || 1);
        if (c.status.weak > 0) val = Math.floor(val * 0.75);
        if (card.executeDouble && en.hp < en.maxHp * 0.5) val *= 2;
        if (en.status.vulnerable > 0) val = Math.floor(val * 1.5);
        return Math.max(0, val);
      };

      for (let h = 0; h < hits; h++) {
        if (h > 0) {
          const hitSfx = card.sfx || 'slash';
          setTimeout(() => Audio.play(hitSfx), h * 105);
        }
        targets.forEach(en => {
          if (en.dead) return;
          const dmg = computeHitDmg(en);
          dealDamageToEnemy(en, dmg, !!card.pierceBlock, card.vfx || 'slash_red');
        });
      }
    }

    // Debuffs on enemy / all enemies
    const debuffTargets = card.target === 'all'
      ? c.enemies.filter(e => !e.dead)
      : (targetEnemy && !targetEnemy.dead ? [targetEnemy] : []);

    debuffTargets.forEach(en => {
      if (card.vulnerable) {
        en.status.vulnerable += card.vulnerable;
        emit('popup', { target: en.uid, text: `+${card.vulnerable} 易伤`, kind: 'debuff' });
      }
      if (card.weak) {
        en.status.weak += card.weak;
        emit('popup', { target: en.uid, text: `+${card.weak} 虚弱`, kind: 'debuff' });
      }
      if (card.poison) {
        en.status.poison += card.poison;
        emit('popup', { target: en.uid, text: `+${card.poison} 中毒`, kind: 'poison' });
        if (!card.damage) emit('vfx', { kind: card.vfx || 'poison_splash', target: en.uid });
      }
      if (card.poisonMult) {
        if (en.status.poison > 0) {
          const added = en.status.poison * (card.poisonMult - 1);
          en.status.poison += added;
          emit('popup', { target: en.uid, text: `剧毒 ×${card.poisonMult}!`, kind: 'poison' });
          emit('vfx', { kind: 'poison_splash', target: en.uid });
        } else {
          emit('popup', { target: en.uid, text: '未中毒', kind: 'debuff' });
        }
      }
      if (!card.damage && !card.poison && (card.weak || card.vulnerable)) {
        emit('vfx', { kind: card.vfx || 'aura_gold', target: en.uid });
      }
    });

    // Self buffs / powers / energy / heal / shivs / draw
    if (card.heal) healPlayer(card.heal);
    if (card.strength) {
      c.status.strength += card.strength;
      emit('popup', { target: 'player', text: `+${card.strength} 力量`, kind: 'buff' });
      emit('vfx', { kind: card.vfx || 'aura_gold', target: 'player' });
    }
    if (card.dexterity) {
      c.status.dexterity += card.dexterity;
      emit('popup', { target: 'player', text: `+${card.dexterity} 敏捷`, kind: 'buff' });
      emit('vfx', { kind: card.vfx || 'aura_blue', target: 'player' });
    }
    if (card.flameBarrier) {
      c.status.flameBarrier += card.flameBarrier;
      emit('popup', { target: 'player', text: `烈焰反伤 ${card.flameBarrier}`, kind: 'buff' });
    }
    if (card.demonForm) {
      c.status.demonForm += card.demonForm;
      emit('popup', { target: 'player', text: `恶魔形态 +${card.demonForm}`, kind: 'buff' });
      emit('vfx', { kind: 'aura_gold', target: 'player' });
    }
    if (card.noxiousFumes) {
      c.status.noxiousFumes += card.noxiousFumes;
      emit('popup', { target: 'player', text: `剧毒瘴气 +${card.noxiousFumes}`, kind: 'poison' });
      emit('vfx', { kind: 'aura_green', target: 'player' });
    }
    if (card.blur) c.status.blur += card.blur;
    if (card.nextTurnEnergy) c.status.nextTurnEnergy += card.nextTurnEnergy;
    if (card.gainEnergy || card.teamEnergy) {
      const eg = (card.gainEnergy || 0) + (card.teamEnergy || 0);
      c.energy += eg;
      emit('popup', { target: 'player', text: `+${eg} 能量`, kind: 'buff' });
      emit('vfx', { kind: card.vfx || 'aura_blue', target: 'player' });
    }
    if (card.addShivs) {
      for (let s = 0; s < card.addShivs; s++) {
        if (c.hand.length < 10) c.hand.push(DATA.createCard('h_shiv', false));
      }
      emit('vfx', { kind: 'slash_crit', target: 'player' });
    }
    if (card.draw) drawCards(card.draw);

    // Move played card to destination pile
    if (card.type === 'power') {
      // Powers leave combat cleanly
    } else if (card.exhaust) {
      c.exhaustPile.push(card);
    } else {
      c.discardPile.push(card);
    }

    // Check victory
    if (checkCombatVictory()) return true;

    emit('stateChanged', state);
    return true;
  }

  function usePotion(slotIdx, targetEnemyUid) {
    const potId = state && state.potions[slotIdx];
    if (!potId) return false;
    const pot = DATA.POTIONS[potId];
    const inCombat = state.screen === 'combat' && state.combat && state.combat.phase === 'player' && !state.combat.busy;

    if (pot.target === 'enemy' && !inCombat) return false;
    if (potId !== 'heal_potion' && !inCombat) return false;

    let targetEnemy = null;
    if (pot.target === 'enemy') {
      targetEnemy = state.combat.enemies.find(e => e.uid === targetEnemyUid && !e.dead);
      if (!targetEnemy) {
        const alive = state.combat.enemies.filter(e => !e.dead);
        if (alive.length > 0) targetEnemy = alive[0];
        else return false;
      }
    }

    state.potions[slotIdx] = null;

    if (potId === 'heal_potion') {
      healPlayer(20);
      if (inCombat) emit('vfx', { kind: 'aura_green', target: 'player' });
    } else if (potId === 'fire_potion') {
      Audio.play('fire');
      dealDamageToEnemy(targetEnemy, 20, false, 'fire_slash');
    } else if (potId === 'block_potion') {
      Audio.play('shield');
      state.combat.block += 12;
      emit('popup', { target: 'player', text: '+12 格挡', kind: 'block' });
      emit('vfx', { kind: 'shield', target: 'player' });
    } else if (potId === 'energy_potion') {
      Audio.play('buff');
      state.combat.energy += 2;
      emit('popup', { target: 'player', text: '+2 能量', kind: 'buff' });
      emit('vfx', { kind: 'aura_blue', target: 'player' });
    } else if (potId === 'poison_potion') {
      Audio.play('poison');
      targetEnemy.status.poison += 6;
      emit('popup', { target: targetEnemy.uid, text: '+6 中毒', kind: 'poison' });
      emit('vfx', { kind: 'poison_splash', target: targetEnemy.uid });
    }

    if (inCombat && checkCombatVictory()) return true;
    emit('stateChanged', state);
    return true;
  }

  function endPlayerTurn() {
    const c = state && state.combat;
    if (!c || c.phase !== 'player' || c.busy) return;
    c.phase = 'enemy';
    c.busy = true;
    Audio.play('turn_end');

    // End-of-turn Burn cards in hand
    c.hand.forEach(card => {
      if (card.burnDamage) {
        applyDamageToPlayer(card.burnDamage, null);
      }
    });

    // Orichalcum relic
    if (c.block === 0 && hasRelic('orichalcum')) {
      c.block += 6;
      Audio.play('shield');
      emit('relicPulse', 'orichalcum');
      emit('popup', { target: 'player', text: '+6 格挡', kind: 'block' });
    }

    // Discard hand
    while (c.hand.length > 0) {
      c.discardPile.push(c.hand.pop());
    }

    emit('stateChanged', state);
    if (state.hp <= 0) { triggerDefeat(); return; }

    // Run enemy turns sequentially with readable dramatic pacing!
    runEnemyTurnsSequentially();
  }

  function applyDamageToPlayer(amount, attacker) {
    const c = state.combat;
    let dmg = Math.max(0, amount);
    if (c.block > 0) {
      const blocked = Math.min(c.block, dmg);
      c.block -= blocked;
      dmg -= blocked;
      if (blocked > 0 && dmg === 0) {
        Audio.play('block_hit');
        emit('popup', { target: 'player', text: '格挡!', kind: 'block' });
        emit('vfx', { kind: 'shield', target: 'player' });
      }
    }
    if (dmg > 0) {
      state.hp = Math.max(0, state.hp - dmg);
      Audio.play('hurt');
      emit('hit', { target: 'player', heavy: dmg >= 12 });
      emit('popup', { target: 'player', text: '-' + dmg, kind: 'damage', heavy: dmg >= 12 });
    }
    // Flame Barrier reflection!
    if (attacker && !attacker.dead && c.status.flameBarrier > 0) {
      Audio.play('fire');
      dealDamageToEnemy(attacker, c.status.flameBarrier, false, 'fire_slash');
    }
  }

  function wait(ms) {
    return new Promise(res => setTimeout(res, ms));
  }

  async function runEnemyTurnsSequentially() {
    const c = state.combat;
    if (!c) return;
    await wait(280);

    const acting = c.enemies.filter(e => !e.dead && e.hp > 0);
    for (const en of acting) {
      if (!state.combat || state.hp <= 0) return;

      // Reset enemy block at start of its turn
      en.block = 0;

      // 1. Poison tick! (ignores block!)
      if (en.status.poison > 0) {
        const pdmg = en.status.poison;
        en.status.poison = Math.max(0, en.status.poison - 1);
        Audio.play('poison');
        dealDamageToEnemy(en, pdmg, true, 'poison_splash');
        emit('stateChanged', state);
        await wait(340);
        if (en.dead) {
          if (checkCombatVictory()) return;
          continue;
        }
      }

      // 2. Execute telegraphed Intent!
      const intent = en.intent;
      if (intent) {
        emit('enemyAct', en.uid);
        await wait(160);

        if (intent.damage) {
          const hits = intent.hits || 1;
          for (let h = 0; h < hits; h++) {
            if (state.hp <= 0) break;
            const dmg = calcEnemyIntentDamage(en);
            const atkSfx = dmg >= 16 ? 'heavy_hit'
              : (intent.vfx === 'fire_slash' ? 'fire'
              : (intent.vfx === 'poison_splash' ? 'poison'
              : (intent.vfx === 'shadow_burst' ? 'shadow' : 'slash')));
            Audio.play(atkSfx);
            emit('vfx', { kind: intent.vfx || 'slash_red', target: 'player' });
            applyDamageToPlayer(dmg, en);
            emit('stateChanged', state);
            if (hits > 1) await wait(210);
          }
          if (checkCombatVictory()) return;
        }

        if (intent.block) {
          en.block += intent.block;
          Audio.play('shield');
          emit('popup', { target: en.uid, text: `+${intent.block} 格挡`, kind: 'block' });
          emit('vfx', { kind: 'shield', target: en.uid });
        }
        if (intent.strength) {
          en.status.strength += intent.strength;
          Audio.play('buff');
          emit('popup', { target: en.uid, text: `+${intent.strength} 力量`, kind: 'buff' });
          emit('vfx', { kind: 'aura_gold', target: en.uid });
        }
        if (intent.heal) {
          const hAmt = Math.min(en.maxHp - en.hp, intent.heal);
          en.hp += hAmt;
          Audio.play('heal');
          emit('popup', { target: en.uid, text: `+${hAmt}`, kind: 'heal' });
        }
        if (intent.vulnerable) {
          c.status.vulnerable += intent.vulnerable;
          Audio.play('debuff');
          emit('popup', { target: 'player', text: `+${intent.vulnerable} 易伤`, kind: 'debuff' });
        }
        if (intent.weak) {
          c.status.weak += intent.weak;
          Audio.play('debuff');
          emit('popup', { target: 'player', text: `+${intent.weak} 虚弱`, kind: 'debuff' });
        }
        if (intent.addCard) {
          const cnt = intent.count || 1;
          for (let k = 0; k < cnt; k++) {
            c.discardPile.push(DATA.createCard(intent.addCard, false));
          }
          Audio.play('debuff');
          emit('popup', { target: 'player', text: `塞入状态牌 ×${cnt}`, kind: 'debuff' });
        }
        if (intent.summonId && c.enemies.filter(x => !x.dead).length < 3) {
          const minion = spawnEnemy(intent.summonId);
          minion.hp = Math.round(minion.hp * 0.72);
          minion.maxHp = minion.hp;
          c.enemies.push(minion);
          Audio.play('power');
          emit('vfx', { kind: 'shadow_burst', target: minion.uid });
          emit('popup', { target: minion.uid, text: '召唤降临!', kind: 'debuff' });
        }

        emit('stateChanged', state);
        await wait(360);
      }

      // Decay enemy debuffs
      if (en.status.vulnerable > 0) en.status.vulnerable--;
      if (en.status.weak > 0) en.status.weak--;

      if (state.hp <= 0) { triggerDefeat(); return; }
    }

    // Decay player debuffs
    if (c.status.vulnerable > 0) c.status.vulnerable--;
    if (c.status.weak > 0) c.status.weak--;

    if (checkCombatVictory()) return;
    startPlayerTurn();
  }

  function checkCombatVictory() {
    const c = state && state.combat;
    if (!c || c.phase === 'ending') return false;
    const anyAlive = c.enemies.some(e => !e.dead && e.hp > 0);
    if (anyAlive) return false;

    c.phase = 'ending';
    c.busy = true;
    Audio.play('victory');

    // Burning Blood post-combat heal!
    if (hasRelic('burning_blood')) {
      healPlayer(6);
      emit('relicPulse', 'burning_blood');
    }

    // Act 2 Boss Victory = FULL RUN VICTORY!
    if (c.nodeType === 'boss' && state.act === 2) {
      setTimeout(() => {
        clearSave();
        recordRunEnd(true);
        state.screen = 'victory';
        emit('stateChanged', state);
      }, 750);
      return true;
    }

    // Build loot rewards
    const goldAmt = c.nodeType === 'boss' ? randInt(95, 115) : (c.nodeType === 'elite' ? randInt(48, 64) : randInt(22, 34));
    const cardChoices = rollRewardCards(c.nodeType);
    const relicDrop = (c.nodeType === 'elite' || c.nodeType === 'boss') ? getRandomUnownedRelic() : null;
    const potionDrop = (Math.random() < (c.nodeType === 'elite' ? 0.65 : 0.45)) ? getRandomPotionId() : null;

    setTimeout(() => {
      state.reward = {
        nodeType: c.nodeType,
        isAct1Boss: c.nodeType === 'boss' && state.act === 1,
        gold: goldAmt,
        goldClaimed: false,
        cards: cardChoices,
        cardClaimed: false,
        relic: relicDrop,
        relicClaimed: false,
        potion: potionDrop,
        potionClaimed: false
      };
      state.combat = null;
      state.screen = 'reward';
      emit('stateChanged', state);
    }, 650);
    return true;
  }

  function rollRewardCards(nodeType) {
    const pool = DATA.getCardPool(state.heroId);
    const picks = [];
    const used = new Set();
    for (let i = 0; i < 3; i++) {
      const r = Math.random();
      let rarity = 'common';
      if (nodeType === 'boss') rarity = 'rare';
      else if (nodeType === 'elite') rarity = r < 0.35 ? 'rare' : (r < 0.80 ? 'uncommon' : 'common');
      else rarity = r < 0.14 ? 'rare' : (r < 0.50 ? 'uncommon' : 'common');

      let cands = pool.filter(c => c.rarity === rarity && !used.has(c.id));
      if (cands.length === 0) cands = pool.filter(c => !used.has(c.id));
      const chosen = cands[Math.floor(Math.random() * cands.length)];
      used.add(chosen.id);
      const upgraded = (state.act === 2 && Math.random() < 0.30);
      picks.push(DATA.createCard(chosen.id, upgraded));
    }
    return picks;
  }

  function triggerDefeat() {
    clearSave();
    recordRunEnd(false);
    Audio.play('defeat');
    state.screen = 'gameover';
    emit('stateChanged', state);
  }

  // ================= REWARD ACTIONS =================
  function claimRewardGold() {
    if (!state.reward || state.reward.goldClaimed) return;
    state.gold += state.reward.gold;
    state.reward.goldClaimed = true;
    Audio.play('coin');
    emit('stateChanged', state);
  }

  function claimRewardRelic() {
    if (!state.reward || !state.reward.relic || state.reward.relicClaimed) return;
    addRelic(state.reward.relic.id);
    state.reward.relicClaimed = true;
    Audio.play('buff');
    emit('stateChanged', state);
  }

  function claimRewardPotion() {
    if (!state.reward || !state.reward.potion || state.reward.potionClaimed) return;
    if (!addPotion(state.reward.potion)) {
      emit('toast', '药水栏已满（最多 3 瓶），可先在战斗中使用！');
      return;
    }
    state.reward.potionClaimed = true;
    Audio.play('click');
    emit('stateChanged', state);
  }

  function claimRewardCard(cardUid) {
    if (!state.reward || state.reward.cardClaimed) return;
    const card = state.reward.cards.find(c => c.uid === cardUid);
    if (!card) return;
    state.deck.push(DATA.createCard(card.id, card.upgraded));
    state.reward.cardClaimed = true;
    Audio.play('card_draw');
    emit('stateChanged', state);
  }

  function finishReward() {
    if (!state.reward) return;
    const goAct2 = state.reward.isAct1Boss;
    if (goAct2) advanceToAct2();
    else returnToMap();
  }

  // ================= REST SITE =================
  function restHeal() {
    const amt = Math.round(state.maxHp * 0.32);
    healPlayer(amt);
    emit('toast', `在篝火旁休整，回复了 ${amt} 点生命！`);
    returnToMap();
  }

  function upgradeDeckCard(cardUid, stayInScreen) {
    const idx = state.deck.findIndex(c => c.uid === cardUid);
    if (idx === -1) return false;
    const old = state.deck[idx];
    if (old.upgraded || !old.upgrade) return false;
    state.deck[idx] = DATA.createCard(old.id, true);
    Audio.play('power');
    emit('toast', `锻造成功：「${state.deck[idx].name}」已强化！`);
    if (!stayInScreen) returnToMap();
    else emit('stateChanged', state);
    return true;
  }

  function removeDeckCard(cardUid, costGold) {
    const idx = state.deck.findIndex(c => c.uid === cardUid);
    if (idx === -1) return false;
    if (costGold && state.gold < costGold) return false;
    if (costGold) state.gold -= costGold;
    const removed = state.deck.splice(idx, 1)[0];
    Audio.play('shadow');
    emit('toast', `已从牌组永久移除「${removed.name}」`);
    emit('stateChanged', state);
    return true;
  }

  // ================= CHEST =================
  function openChest() {
    Audio.play('coin');
    const rel = getRandomUnownedRelic();
    const gold = randInt(55, 85);
    state.reward = {
      nodeType: 'chest',
      isAct1Boss: false,
      gold,
      goldClaimed: false,
      cards: [],
      cardClaimed: true,
      relic: rel,
      relicClaimed: false,
      potion: Math.random() < 0.5 ? getRandomPotionId() : null,
      potionClaimed: false
    };
    state.screen = 'reward';
    emit('stateChanged', state);
  }

  // ================= MERCHANT SHOP =================
  function openShop() {
    const pool = shuffle(DATA.getCardPool(state.heroId));
    const cards = pool.slice(0, 5).map((def, i) => {
      const basePrice = def.rarity === 'rare' ? 135 : (def.rarity === 'uncommon' ? 82 : 52);
      const onSale = (i === 0);
      return {
        card: DATA.createCard(def.id, false),
        price: onSale ? Math.round(basePrice * 0.55) : basePrice,
        onSale,
        sold: false
      };
    });

    const unowned = shuffle(Object.values(DATA.RELICS).filter(r => r.rarity !== 'starter' && !hasRelic(r.id)));
    const relics = unowned.slice(0, 2).map(r => ({ relic: r, price: r.price || 160, sold: false }));

    const potKeys = shuffle(Object.keys(DATA.POTIONS)).slice(0, 2);
    const potions = potKeys.map(k => ({ potion: DATA.POTIONS[k], price: DATA.POTIONS[k].price || 55, sold: false }));

    state.shop = {
      cards,
      relics,
      potions,
      removeUsed: false,
      removePrice: state.removeCost
    };
    state.screen = 'shop';
    emit('stateChanged', state);
  }

  function buyShopCard(idx) {
    const item = state.shop && state.shop.cards[idx];
    if (!item || item.sold || state.gold < item.price) return;
    state.gold -= item.price;
    item.sold = true;
    state.deck.push(DATA.createCard(item.card.id, item.card.upgraded));
    Audio.play('coin');
    emit('toast', `购入卡牌「${item.card.name}」！`);
    emit('stateChanged', state);
  }

  function buyShopRelic(idx) {
    const item = state.shop && state.shop.relics[idx];
    if (!item || item.sold || state.gold < item.price) return;
    state.gold -= item.price;
    item.sold = true;
    addRelic(item.relic.id);
    Audio.play('coin');
    emit('toast', `获得遗物「${item.relic.name}」！`);
    emit('stateChanged', state);
  }

  function buyShopPotion(idx) {
    const item = state.shop && state.shop.potions[idx];
    if (!item || item.sold || state.gold < item.price) return;
    if (!addPotion(item.potion.id)) {
      emit('toast', '药水栏已满！');
      return;
    }
    state.gold -= item.price;
    item.sold = true;
    Audio.play('coin');
    emit('toast', `购入「${item.potion.name}」！`);
    emit('stateChanged', state);
  }

  function confirmShopRemove(cardUid) {
    if (!state.shop || state.shop.removeUsed) return;
    if (!removeDeckCard(cardUid, state.shop.removePrice)) return;
    state.shop.removeUsed = true;
    state.removeCost += 25;
    emit('stateChanged', state);
  }

  // ================= MYSTERY EVENTS =================
  function openEvent(nodeType) {
    let candidates = DATA.EVENTS.filter(ev => !state.seenEvents.includes(ev.id));
    if (candidates.length === 0) candidates = DATA.EVENTS;
    let ev = candidates[Math.floor(Math.random() * candidates.length)];
    if (nodeType === 'altar' && !state.seenEvents.includes('blood_altar')) {
      ev = DATA.EVENTS.find(e => e.id === 'blood_altar') || ev;
    }
    state.seenEvents.push(ev.id);
    state.event = { def: ev, resolved: false, resultText: '', pendingAction: null };
    state.screen = 'event';
    emit('stateChanged', state);
  }

  function resolveEventChoice(effect) {
    if (!state.event || state.event.resolved) return;
    let msg = '';
    if (effect === 'leave') {
      msg = '你谨慎地保持距离，悄然离开了这片诡谲之地。';
    } else if (effect === 'sacrifice_relic') {
      damagePlayerOutsideCombat(12);
      const rel = getRandomUnownedRelic();
      if (rel) { addRelic(rel.id); msg = `鲜血染红符文！你获得了遗物「${rel.name}」！`; }
      else { state.gold += 120; msg = '鲜血染红符文，祭坛赐予了 120 枚古老金币！'; }
    } else if (effect === 'sacrifice_upgrade2') {
      damagePlayerOutsideCombat(6);
      const upg = shuffle(state.deck.filter(c => !c.upgraded && c.upgrade)).slice(0, 2);
      upg.forEach(c => upgradeDeckCard(c.uid, true));
      msg = upg.length ? `血焰淬炼了你的武器：${upg.map(c => c.name + '+').join('、')}！` : '你的牌组均已强化，回复 6 点生命作为补偿。';
    } else if (effect === 'void_rare') {
      const rares = DATA.getCardPool(state.heroId, 'rare');
      const pick = rares[Math.floor(Math.random() * rares.length)];
      state.deck.push(DATA.createCard(pick.id, false));
      state.deck.push(DATA.createCard('c_curse', false));
      Audio.play('shadow');
      msg = `从虚空中夺得稀有卡牌「${pick.name}」，但「尖塔诅咒」缠上了你！`;
    } else if (effect === 'void_remove') {
      if (state.gold < 40) { emit('toast', '金币不足 40！'); return; }
      state.event.pendingAction = 'remove_40';
      emit('stateChanged', state);
      return;
    } else if (effect === 'gain_gold_65') {
      state.gold += 65; Audio.play('coin');
      msg = '你迅速拾起地上的 65 枚金币离开了现场。';
    } else if (effect === 'pry_chest') {
      damagePlayerOutsideCombat(8);
      state.gold += 100;
      const pid = getRandomPotionId();
      addPotion(pid);
      msg = `毒针划破了手臂（-8生命），但你夺得了 100 金币与「${DATA.POTIONS[pid].name}」！`;
    } else if (effect === 'trade_relic') {
      if (state.gold >= 50) state.gold -= 50;
      else damagePlayerOutsideCombat(10);
      const rel = getRandomUnownedRelic();
      if (rel) { addRelic(rel.id); msg = `你破解了机关，获得遗物「${rel.name}」！`; }
      else { state.gold += 90; msg = '宝箱中藏着 90 枚古代金币！'; }
    } else if (effect === 'choose_upgrade') {
      state.event.pendingAction = 'choose_upgrade';
      emit('stateChanged', state);
      return;
    } else if (effect === 'heal_22') {
      const h = healPlayer(22);
      msg = `温暖的炉火抚平了创伤，回复了 ${h} 点生命！`;
    } else if (effect === 'forge_loot') {
      state.gold += 55;
      addPotion('fire_potion');
      Audio.play('coin');
      msg = '你在灰烬中寻得 55 金币与一瓶「烈焰药水」！';
    } else if (effect === 'buy_maxhp') {
      if (state.gold < 50) { emit('toast', '金币不足 50！'); return; }
      state.gold -= 50;
      state.maxHp += 8;
      state.hp += 8;
      Audio.play('heal');
      msg = '药力奔涌全身！最大生命永久 +8，当前生命 +8！';
    } else if (effect === 'free_potions') {
      const p1 = getRandomPotionId(), p2 = getRandomPotionId();
      addPotion(p1); addPotion(p2);
      Audio.play('buff');
      msg = `药剂师塞给你两瓶闪烁着诡异光泽的药水！`;
    } else if (effect === 'duplicate_good') {
      const good = state.deck.filter(c => c.rarity !== 'basic' && c.type !== 'curse' && c.type !== 'status');
      if (good.length > 0) {
        const pick = good[Math.floor(Math.random() * good.length)];
        state.deck.push(DATA.createCard(pick.id, pick.upgraded));
        Audio.play('power');
        msg = `魔镜闪烁紫光，复制了一张「${pick.name}」加入你的牌组！`;
      } else {
        const up = state.deck.find(c => !c.upgraded && c.upgrade);
        if (up) upgradeDeckCard(up.uid, true);
        msg = '魔镜为你强化了牌组中的一张基础卡牌！';
      }
    } else if (effect === 'shatter_mirror') {
      damagePlayerOutsideCombat(7);
      state.gold += 90; Audio.play('coin');
      msg = '碎裂的镜片割伤了你（-7生命），但后面藏着 90 枚金币！';
    }

    state.event.resolved = true;
    state.event.resultText = msg;
    emit('stateChanged', state);
  }

  function completePendingEventCard(cardUid) {
    if (!state.event || !state.event.pendingAction) return;
    if (state.event.pendingAction === 'remove_40') {
      removeDeckCard(cardUid, 40);
      state.event.pendingAction = null;
      state.event.resolved = true;
      state.event.resultText = '虚空吞噬了那张多余的卡牌，你的牌组变得更加精炼！';
    } else if (state.event.pendingAction === 'choose_upgrade') {
      upgradeDeckCard(cardUid, true);
      state.event.pendingAction = null;
      state.event.resolved = true;
      state.event.resultText = '炽热的铁锤落下，你的卡牌焕发出耀眼的暗黑魔光！';
    }
    emit('stateChanged', state);
  }

  return {
    on, emit, getState, getStats, hasSavedRun, loadRun, newRun, clearSave,
    enterNode, returnToMap, getReachableNodeIds,
    calcCardDamage, calcCardBlock, calcEnemyIntentDamage, canPlayCard,
    playCard, usePotion, endPlayerTurn,
    claimRewardGold, claimRewardRelic, claimRewardPotion, claimRewardCard, finishReward,
    restHeal, upgradeDeckCard, removeDeckCard,
    buyShopCard, buyShopRelic, buyShopPotion, confirmShopRemove,
    resolveEventChoice, completePendingEventCard
  };
})();
