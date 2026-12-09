/* 《脑力守护者：知识卡牌对决》V3.0 玩家档案、严格 15 张卡组构筑与「该年级及以下」抽卡包经济系统 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const DATA = KD.DATA;
  const STORAGE_KEY = 'kd_profile_v3';

  let profile = null;

  function hasTeacherUrlParam() {
    try {
      const qs = new URLSearchParams(location.search || '');
      return qs.get('teacher') === '1' || qs.get('teacher') === 'true' || qs.get('role') === 'teacher';
    } catch (_e) {
      return false;
    }
  }

  function buildDefaultProfile() {
    const collection = {};
    DATA.STARTER_DECK_IDS.forEach((id) => {
      collection[id] = Math.min(DATA.MAX_COPIES_PER_CARD, (collection[id] || 0) + 1);
    });
    // 同步赠予 2 张基础限时连击牌，方便玩家立即体验 20s 草稿纸连击与打断机制！
    collection.MATH_COMBO_MULDIV10 = 2;
    collection.MATH_COMBO_ADD100 = 2;
    return {
      version: 3,
      isTeacher: hasTeacherUrlParam(),
      coins: 320,
      collection,
      deck: DATA.STARTER_DECK_IDS.slice(),
      ownedPacks: { pack_g12: 1, pack_deluxe: 1 },
      ritualGiftGranted: true,
      dailyClaimedDate: '',
      stats: { wins: 0, losses: 0, packsOpened: 0, totalCorrect: 0, fastAnswers: 0 }
    };
  }

  function sanitizeProfile(raw) {
    const base = buildDefaultProfile();
    if (!raw || typeof raw !== 'object') return base;

    const coins = DATA.safeNum(raw.coins, 0, 999999, base.coins);
    const collection = {};
    if (raw.collection && typeof raw.collection === 'object') {
      Object.keys(raw.collection).forEach((cid) => {
        if (DATA.CARDS[cid]) {
          const cnt = Math.floor(DATA.safeNum(raw.collection[cid], 0, DATA.MAX_COPIES_PER_CARD, 0));
          if (cnt > 0) collection[cid] = cnt;
        }
      });
    }
    // 确保新手 15 张基础卡都在收藏中
    const totalOwned = Object.values(collection).reduce((s, n) => s + n, 0);
    if (totalOwned < DATA.DECK_EXACT_SIZE) {
      DATA.STARTER_DECK_IDS.forEach((id) => {
        const need = DATA.STARTER_DECK_IDS.filter((x) => x === id).length;
        collection[id] = Math.min(DATA.MAX_COPIES_PER_CARD, Math.max(collection[id] || 0, need));
      });
    }

    const usedCounts = {};
    const deck = [];
    if (Array.isArray(raw.deck)) {
      raw.deck.forEach((cid) => {
        if (!DATA.CARDS[cid]) return;
        const owned = collection[cid] || 0;
        const cur = usedCounts[cid] || 0;
        if (cur < owned && cur < DATA.MAX_COPIES_PER_CARD && deck.length < DATA.DECK_EXACT_SIZE) {
          usedCounts[cid] = cur + 1;
          deck.push(cid);
        }
      });
    }

    const ownedPacks = {};
    if (raw.ownedPacks && typeof raw.ownedPacks === 'object') {
      DATA.CARD_PACKS.forEach((pk) => {
        const n = Math.floor(DATA.safeNum(raw.ownedPacks[pk.id], 0, 999, 0));
        if (n > 0) ownedPacks[pk.id] = n;
      });
    }
    // 老存档首次升级到炉石开包仪式：赠送 1 包低段卡包 + 1 包豪华五连包体验开包！
    const ritualGiftGranted = !!raw.ritualGiftGranted;
    if (!ritualGiftGranted) {
      ownedPacks.pack_g12 = (ownedPacks.pack_g12 || 0) + 1;
      ownedPacks.pack_deluxe = (ownedPacks.pack_deluxe || 0) + 1;
    }
    // 确保玩家拥有体验 20s 限时连击牌
    if (!collection.MATH_COMBO_MULDIV10) collection.MATH_COMBO_MULDIV10 = 2;
    if (!collection.MATH_COMBO_ADD100) collection.MATH_COMBO_ADD100 = 2;

    return {
      version: 3,
      isTeacher: !!(raw.isTeacher || hasTeacherUrlParam()),
      coins,
      collection,
      deck: deck.length > 0 ? deck : base.deck,
      ownedPacks,
      ritualGiftGranted: true,
      dailyClaimedDate: typeof raw.dailyClaimedDate === 'string' ? raw.dailyClaimedDate.slice(0, 16) : '',
      stats: {
        wins: DATA.safeNum(raw.stats?.wins, 0, 99999, 0),
        losses: DATA.safeNum(raw.stats?.losses, 0, 99999, 0),
        packsOpened: DATA.safeNum(raw.stats?.packsOpened, 0, 99999, 0),
        totalCorrect: DATA.safeNum(raw.stats?.totalCorrect, 0, 999999, 0),
        fastAnswers: DATA.safeNum(raw.stats?.fastAnswers, 0, 999999, 0)
      }
    };
  }

  function load() {
    try {
      const txt = localStorage.getItem(STORAGE_KEY);
      profile = txt ? sanitizeProfile(JSON.parse(txt)) : buildDefaultProfile();
    } catch (_e) {
      profile = buildDefaultProfile();
    }
    return profile;
  }

  function save() {
    if (!profile) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch (_e) {}
  }

  function getProfile() {
    if (!profile) load();
    return profile;
  }

  function getOwnedCount(cardId) {
    return getProfile().collection[cardId] || 0;
  }

  function getDeckCount(cardId) {
    return getProfile().deck.filter((id) => id === cardId).length;
  }

  function getDeckSummary() {
    const p = getProfile();
    const counts = { 1: 0, 2: 0, 3: 0 };
    const subjects = { Math: 0, Chinese: 0, English: 0 };
    p.deck.forEach((cid) => {
      const c = DATA.CARDS[cid];
      if (!c) return;
      counts[c.cost] = (counts[c.cost] || 0) + 1;
      subjects[c.subject] = (subjects[c.subject] || 0) + 1;
    });
    const valid = p.deck.length === DATA.DECK_EXACT_SIZE;
    let warning = '';
    if (p.deck.length < DATA.DECK_EXACT_SIZE) {
      warning = `出战卡组需固定 ${DATA.DECK_EXACT_SIZE} 张（还差 ${DATA.DECK_EXACT_SIZE - p.deck.length} 张）`;
    } else if (counts[1] < 4) {
      warning = '建议携带至少 4 张 1 费牌，保证第 1 回合起手丝滑叠连招！';
    }
    return {
      total: p.deck.length,
      exact: DATA.DECK_EXACT_SIZE,
      min: DATA.DECK_MIN_SIZE,
      max: DATA.DECK_MAX_SIZE,
      costCurve: counts,
      subjects,
      valid,
      warning
    };
  }

  function addCardToDeck(cardId) {
    const p = getProfile();
    if (!DATA.CARDS[cardId]) return { ok: false, error: '无效卡牌' };
    if (p.deck.length >= DATA.DECK_EXACT_SIZE) {
      return { ok: false, error: `卡组已满 ${DATA.DECK_EXACT_SIZE} 张，请先从右侧移出 1 张再加入` };
    }
    const owned = getOwnedCount(cardId);
    const inDeck = getDeckCount(cardId);
    if (owned <= 0) return { ok: false, error: '尚未解锁该卡牌，可购买对应年级卡包获取！' };
    if (inDeck >= owned) return { ok: false, error: `该卡牌已全部编入（当前拥有 ${owned} 张）` };
    if (inDeck >= DATA.MAX_COPIES_PER_CARD) {
      return { ok: false, error: `15 张精简卡组同名卡牌最多携带 ${DATA.MAX_COPIES_PER_CARD} 张` };
    }

    p.deck.push(cardId);
    p.deck.sort((a, b) => {
      const ca = DATA.CARDS[a];
      const cb = DATA.CARDS[b];
      if (ca.cost !== cb.cost) return ca.cost - cb.cost;
      return ca.subject.localeCompare(cb.subject);
    });
    save();
    return { ok: true };
  }

  function removeCardFromDeck(cardId) {
    const p = getProfile();
    const idx = p.deck.lastIndexOf(cardId);
    if (idx === -1) return { ok: false, error: '卡组中没有该卡牌' };
    p.deck.splice(idx, 1);
    save();
    return { ok: true };
  }

  function resetStarterDeck() {
    const p = getProfile();
    DATA.STARTER_DECK_IDS.forEach((id) => {
      const need = DATA.STARTER_DECK_IDS.filter((x) => x === id).length;
      if ((p.collection[id] || 0) < need) p.collection[id] = need;
    });
    p.deck = DATA.STARTER_DECK_IDS.slice();
    save();
    return { ok: true };
  }

  function autoBuildDeck(gradeFilter) {
    const p = getProfile();
    const ownedCards = [];
    Object.keys(p.collection).forEach((cid) => {
      const c = DATA.CARDS[cid];
      if (!c) return;
      if (gradeFilter && gradeFilter !== 'all' && c.grade !== gradeFilter) return;
      const cnt = Math.min(DATA.MAX_COPIES_PER_CARD, p.collection[cid] || 0);
      for (let i = 0; i < cnt; i += 1) ownedCards.push(c);
    });
    if (ownedCards.length < DATA.DECK_EXACT_SIZE) {
      Object.keys(p.collection).forEach((cid) => {
        const c = DATA.CARDS[cid];
        if (!c || c.grade === gradeFilter) return;
        const cnt = Math.min(DATA.MAX_COPIES_PER_CARD, p.collection[cid] || 0);
        for (let i = 0; i < cnt; i += 1) ownedCards.push(c);
      });
    }

    // 15张黄金曲线：1费 7张 + 2费 5张 + 3费 3张
    const byCost = {
      1: ownedCards.filter((c) => c.cost === 1).sort((a, b) => b.calculated_damage - a.calculated_damage),
      2: ownedCards.filter((c) => c.cost === 2).sort((a, b) => b.calculated_damage - a.calculated_damage),
      3: ownedCards.filter((c) => c.cost === 3).sort((a, b) => b.calculated_damage - a.calculated_damage)
    };
    const nextDeck = [];
    const used = {};
    const take = (arr, limit) => {
      let taken = 0;
      for (let i = 0; i < arr.length && taken < limit && nextDeck.length < DATA.DECK_EXACT_SIZE; i += 1) {
        const cid = arr[i].card_id;
        if ((used[cid] || 0) < Math.min(DATA.MAX_COPIES_PER_CARD, p.collection[cid] || 0)) {
          used[cid] = (used[cid] || 0) + 1;
          nextDeck.push(cid);
          taken += 1;
        }
      }
    };
    take(byCost[1], 7);
    take(byCost[2], 5);
    take(byCost[3], 3);

    const rest = ownedCards.slice().sort((a, b) => b.calculated_damage - a.calculated_damage);
    for (let i = 0; i < rest.length && nextDeck.length < DATA.DECK_EXACT_SIZE; i += 1) {
      const cid = rest[i].card_id;
      if ((used[cid] || 0) < Math.min(DATA.MAX_COPIES_PER_CARD, p.collection[cid] || 0)) {
        used[cid] = (used[cid] || 0) + 1;
        nextDeck.push(cid);
      }
    }

    if (nextDeck.length < DATA.DECK_EXACT_SIZE) {
      return { ok: false, error: '收藏卡不足 15 张，请先抽卡或重置新手组' };
    }
    p.deck = nextDeck;
    save();
    return { ok: true, count: nextDeck.length };
  }

  // ===== 抽卡系统：严格遵循「该年级及以下」难度隔离 =====
  function weightedPickCard(pool, minRarity) {
    const rank = { common: 1, rare: 2, epic: 3, legendary: 4 };
    const minRank = minRarity ? (rank[minRarity] || 1) : 1;
    let filtered = pool.filter((c) => (rank[c.rarity] || 1) >= minRank);
    if (filtered.length === 0) filtered = pool;

    const weights = filtered.map((c) => {
      const r = DATA.RARITIES[c.rarity] || DATA.RARITIES.common;
      const ownBonus = getOwnedCount(c.card_id) === 0 ? 1.65 : 1.0;
      return r.weight * ownBonus;
    });
    const total = weights.reduce((s, w) => s + w, 0);
    let roll = Math.random() * total;
    for (let i = 0; i < filtered.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) return filtered[i];
    }
    return filtered[filtered.length - 1];
  }

  function rollPackPulls(p, pack) {
    const maxOrder = (DATA.GRADES[pack.maxGrade] || DATA.GRADES.g79).order;
    // 严格隔离：仅包含 maxGrade 及以下年级的卡牌！
    const allowedPool = DATA.CARD_LIST.filter((c) => (DATA.GRADES[c.grade]?.order || 1) <= maxOrder);
    const focusPool = pack.focusGrade && pack.focusGrade !== 'all'
      ? allowedPool.filter((c) => c.grade === pack.focusGrade)
      : allowedPool;

    p.stats.packsOpened += 1;

    const pulls = [];
    let totalRefund = 0;
    for (let i = 0; i < pack.count; i += 1) {
      // 年级包前 2 张优先从本年级池抽取，第 3 张从“该年级及以下”池抽取，兼顾公平与满足感
      const slotPool = (pack.focusGrade !== 'all' && i < 2 && focusPool.length > 0) ? focusPool : allowedPool;
      const needGuarantee = i === pack.count - 1 && pack.guaranteedMinRarity &&
        !pulls.some((x) => x.card.rarity === 'epic' || x.card.rarity === 'legendary');
      const card = weightedPickCard(slotPool, needGuarantee ? pack.guaranteedMinRarity : null);

      const before = p.collection[card.card_id] || 0;
      let convertedCoins = 0;
      let isNew = false;
      if (before >= DATA.MAX_COPIES_PER_CARD) {
        convertedCoins = (DATA.RARITIES[card.rarity] || DATA.RARITIES.common).refund;
        p.coins += convertedCoins;
        totalRefund += convertedCoins;
      } else {
        p.collection[card.card_id] = before + 1;
        isNew = before === 0;
      }
      pulls.push({ card, isNew, ownedAfter: p.collection[card.card_id] || 0, convertedCoins });
    }
    return { pulls, totalRefund };
  }

  function isTeacher() {
    return !!getProfile().isTeacher;
  }

  function setTeacherMode(flag) {
    const p = getProfile();
    p.isTeacher = !!flag;
    if (p.isTeacher) {
      // 老师特权开启时，自动保证每种年级卡包皮袋至少各有 3 包方便演示！
      if (!p.ownedPacks) p.ownedPacks = {};
      DATA.CARD_PACKS.forEach((pk) => {
        if ((p.ownedPacks[pk.id] || 0) < 3) p.ownedPacks[pk.id] = 3;
      });
    }
    save();
    return p.isTeacher;
  }

  function getEffectiveCoins() {
    return isTeacher() ? Infinity : getProfile().coins;
  }

  function formatCoins() {
    return isTeacher() ? '∞' : String(getProfile().coins);
  }

  function unlockAllCardsForTeacher() {
    const p = getProfile();
    if (!p.isTeacher) return { ok: false, error: '仅老师特权账号可使用备课全解锁！' };
    DATA.CARD_LIST.forEach((c) => {
      p.collection[c.card_id] = DATA.MAX_COPIES_PER_CARD;
    });
    save();
    return { ok: true, total: DATA.CARD_LIST.length };
  }

  function buyPack(packId) {
    const p = getProfile();
    const pack = DATA.CARD_PACKS.find((x) => x.id === packId);
    if (!pack) return { ok: false, error: '未找到该卡包' };
    if (!p.isTeacher && p.coins < pack.price) {
      return { ok: false, error: `学分金币不足！需要 ${pack.price} 💰，当前 ${p.coins} 💰` };
    }

    if (!p.isTeacher) p.coins -= pack.price;
    const { pulls, totalRefund } = rollPackPulls(p, pack);
    save();
    return {
      ok: true,
      pack,
      pulls,
      totalRefund: p.isTeacher ? 0 : totalRefund,
      coinsLeft: p.isTeacher ? Infinity : p.coins,
      isTeacher: !!p.isTeacher
    };
  }

  function getOwnedPacks() {
    const p = getProfile();
    return { ...(p.ownedPacks || {}) };
  }

  function getTotalOwnedPacks() {
    const bag = getProfile().ownedPacks || {};
    return Object.values(bag).reduce((s, n) => s + (Number(n) || 0), 0);
  }

  function purchasePackToBag(packId, qty) {
    const p = getProfile();
    const count = Math.max(1, Math.min(20, Math.floor(Number(qty) || 1)));
    const pack = DATA.CARD_PACKS.find((x) => x.id === packId);
    if (!pack) return { ok: false, error: '未找到该卡包' };
    const totalCost = pack.price * count;
    if (!p.isTeacher && p.coins < totalCost) {
      return { ok: false, error: `学分金币不足！需要 ${totalCost} 💰，当前 ${p.coins} 💰` };
    }
    if (!p.isTeacher) p.coins -= totalCost;
    if (!p.ownedPacks) p.ownedPacks = {};
    p.ownedPacks[pack.id] = (p.ownedPacks[pack.id] || 0) + count;
    save();
    return {
      ok: true,
      pack,
      qty: count,
      ownedCount: p.ownedPacks[pack.id],
      coinsLeft: p.isTeacher ? Infinity : p.coins,
      isTeacher: !!p.isTeacher
    };
  }

  function openOwnedPack(packId) {
    const p = getProfile();
    const pack = DATA.CARD_PACKS.find((x) => x.id === packId);
    if (!pack) return { ok: false, error: '未找到该卡包' };
    const have = (p.ownedPacks && p.ownedPacks[pack.id]) || 0;
    if (!p.isTeacher && have <= 0) {
      return { ok: false, error: '背包中已没有该卡包，请先去集市购买！' };
    }
    if (!p.isTeacher) {
      p.ownedPacks[pack.id] = have - 1;
      if (p.ownedPacks[pack.id] <= 0) delete p.ownedPacks[pack.id];
    }
    // 老师账号不扣减背包包数（无限次开启任意年级卡包，便于备课测试！）
    const { pulls, totalRefund } = rollPackPulls(p, pack);
    save();
    return {
      ok: true,
      pack,
      pulls,
      totalRefund: p.isTeacher ? 0 : totalRefund,
      coinsLeft: p.isTeacher ? Infinity : p.coins,
      remainingInBag: p.isTeacher ? Infinity : (p.ownedPacks[pack.id] || 0),
      isTeacher: !!p.isTeacher
    };
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function canClaimDaily() {
    return getProfile().dailyClaimedDate !== todayKey();
  }

  function claimDailyCoins() {
    const p = getProfile();
    if (!canClaimDaily()) return { ok: false, error: '今日学分补给已领取，明天再来吧！' };
    p.dailyClaimedDate = todayKey();
    p.coins += 120;
    save();
    return { ok: true, amount: 120, coins: p.coins };
  }

  function awardMatchCoins(opts) {
    const p = getProfile();
    const won = !!opts.won;
    const isBoss = !!opts.isBoss;
    const correct = Math.max(0, Number(opts.correctCount) || 0);
    const fast = Math.max(0, Number(opts.fastAnswers) || 0);

    const baseCoins = won ? (isBoss ? 180 : 120) : 50;
    const correctCoins = correct * 8;
    const speedCoins = fast * 5;
    const total = baseCoins + correctCoins + speedCoins;

    p.coins += total;
    if (won) p.stats.wins += 1;
    else p.stats.losses += 1;
    p.stats.totalCorrect += correct;
    p.stats.fastAnswers += fast;
    save();
    return { baseCoins, correctCoins, speedCoins, total, coinsAfter: p.coins };
  }

  function getActiveDeckIds() {
    const p = getProfile();
    return p.deck.length === DATA.DECK_EXACT_SIZE ? p.deck.slice() : DATA.STARTER_DECK_IDS.slice();
  }

  function getCollectionProgress() {
    const p = getProfile();
    const unlocked = Object.keys(p.collection).filter((id) => DATA.CARDS[id] && p.collection[id] > 0).length;
    return { unlocked, total: DATA.CARD_LIST.length };
  }

  load();

  KD.Profile = {
    getProfile,
    isTeacher,
    setTeacherMode,
    getEffectiveCoins,
    formatCoins,
    unlockAllCardsForTeacher,
    getOwnedCount,
    getDeckCount,
    getDeckSummary,
    getActiveDeckIds,
    getCollectionProgress,
    addCardToDeck,
    removeCardFromDeck,
    resetStarterDeck,
    autoBuildDeck,
    buyPack,
    getOwnedPacks,
    getTotalOwnedPacks,
    purchasePackToBag,
    openOwnedPack,
    canClaimDaily,
    claimDailyCoins,
    awardMatchCoins
  };
})();
