/* 《脑力守护者：知识卡牌对决》V3.0 玩家档案、严格 15 张卡组构筑与「该年级及以下」抽卡包经济系统 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const DATA = KD.DATA;
  const BASE_STORAGE_KEY = 'kd_profile_v3';

  let activeStorageKey = BASE_STORAGE_KEY;
  let boundAccount = null; // 由聊天室认证锁定的账号对象 { userId, account, username, role, isTeacher }
  let profile = null;

  function makeStorageKeyForUser(user) {
    if (!user || !user.userId) return BASE_STORAGE_KEY;
    const safeId = String(user.userId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
    return safeId ? `${BASE_STORAGE_KEY}_${safeId}` : BASE_STORAGE_KEY;
  }

  function isAccountTeacher(user) {
    if (!user) return false;
    const role = String(user.role || '').toLowerCase();
    return !!(
      user.isTeacher === true ||
      user.isAdmin === true ||
      user.isSuperAdmin === true ||
      role === 'teacher' ||
      role === 'super_admin' ||
      role === 'admin'
    );
  }

  function readGrantUrlParam() {
    try {
      const qs = new URLSearchParams(location.search || '');
      const raw = Number(qs.get('grant') || qs.get('coins') || 0);
      if (!Number.isFinite(raw) || raw <= 0) return 0;
      return Math.min(500000, Math.floor(raw));
    } catch (_e) {
      return 0;
    }
  }

  function migrateCardId(cid) {
    if (DATA.CARDS[cid]) return cid;
    const mapped = DATA.LEGACY_CARD_MIGRATION && DATA.LEGACY_CARD_MIGRATION[cid];
    if (mapped && DATA.CARDS[mapped]) return mapped;
    return null;
  }

  function buildDefaultProfile() {
    const collection = {};
    DATA.STARTER_DECK_IDS.forEach((id) => {
      collection[id] = Math.min(DATA.MAX_COPIES_PER_CARD, (collection[id] || 0) + 1);
    });
    // 同步赠予 2 张基础限时连击牌 + 2 张佛山英语单元卡，方便立即体验全流派与学科克制！
    collection.MATH_COMBO_MULDIV10 = 2;
    collection.MATH_COMBO_ADD100 = 2;
    collection.EN_G12_U03 = Math.max(collection.EN_G12_U03 || 0, 1);
    collection.EN_G12_U07 = Math.max(collection.EN_G12_U07 || 0, 1);
    return {
      version: 4,
      isTeacher: isAccountTeacher(boundAccount),
      coins: 320,
      collection,
      deck: DATA.STARTER_DECK_IDS.slice(),
      ownedPacks: { pack_g12: 1, pack_en_foshan: 1 },
      ritualGiftGranted: true,
      dailyClaimedDate: '',
      campaign: {
        highestUnlocked: 1,
        stars: {}
      },
      stats: { wins: 0, losses: 0, packsOpened: 0, totalCorrect: 0, fastAnswers: 0 }
    };
  }

  function sanitizeProfile(raw) {
    const base = buildDefaultProfile();
    if (!raw || typeof raw !== 'object') return base;

    const coins = DATA.safeNum(raw.coins, 0, 999999, base.coins);
    const collection = {};
    if (raw.collection && typeof raw.collection === 'object') {
      Object.keys(raw.collection).forEach((rawCid) => {
        const cid = migrateCardId(rawCid);
        if (cid && DATA.CARDS[cid]) {
          const cnt = Math.floor(DATA.safeNum(raw.collection[rawCid], 0, DATA.MAX_COPIES_PER_CARD, 0));
          if (cnt > 0) collection[cid] = Math.min(DATA.MAX_COPIES_PER_CARD, Math.max(collection[cid] || 0, cnt));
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
      raw.deck.forEach((rawCid) => {
        const cid = migrateCardId(rawCid);
        if (!cid || !DATA.CARDS[cid]) return;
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
    const ritualGiftGranted = !!raw.ritualGiftGranted;
    if (!ritualGiftGranted) {
      ownedPacks.pack_g12 = (ownedPacks.pack_g12 || 0) + 1;
      ownedPacks.pack_en_foshan = (ownedPacks.pack_en_foshan || 0) + 1;
    }
    if (!collection.MATH_COMBO_MULDIV10) collection.MATH_COMBO_MULDIV10 = 2;
    if (!collection.MATH_COMBO_ADD100) collection.MATH_COMBO_ADD100 = 2;

    const rawCamp = raw.campaign && typeof raw.campaign === 'object' ? raw.campaign : {};
    const stars = {};
    if (rawCamp.stars && typeof rawCamp.stars === 'object') {
      Object.keys(rawCamp.stars).forEach((k) => {
        const sid = Math.floor(Number(k));
        const sv = Math.floor(Number(rawCamp.stars[k]));
        if (sid >= 1 && sid <= 100 && sv >= 1 && sv <= 3) stars[sid] = sv;
      });
    }
    const maxCleared = Object.keys(stars).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    const highestUnlocked = Math.max(1, Math.min(100, Math.max(Number(rawCamp.highestUnlocked) || 1, Math.min(100, maxCleared + 1))));

    // 严格由已验证的聊天室账号决定是否老师，禁止从 localStorage 越权继承！
    const resolvedTeacher = boundAccount ? isAccountTeacher(boundAccount) : false;

    return {
      version: 4,
      isTeacher: resolvedTeacher,
      coins,
      collection,
      deck: deck.length === DATA.DECK_EXACT_SIZE ? deck : base.deck,
      ownedPacks,
      ritualGiftGranted: true,
      dailyClaimedDate: typeof raw.dailyClaimedDate === 'string' ? raw.dailyClaimedDate.slice(0, 16) : '',
      campaign: {
        highestUnlocked,
        stars
      },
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
      const txt = localStorage.getItem(activeStorageKey);
      profile = txt ? sanitizeProfile(JSON.parse(txt)) : buildDefaultProfile();
    } catch (_e) {
      profile = buildDefaultProfile();
    }
    let dirty = false;
    profile.isTeacher = boundAccount ? isAccountTeacher(boundAccount) : false;

    // 仅支持显式 ?grant=50000 教师发奖链接（发放后自动清理 URL 防刷新重复累加）
    const urlGrant = readGrantUrlParam();
    if (urlGrant > 0 && !profile.isTeacher) {
      profile.coins = Math.min(999999, (Number(profile.coins) || 0) + urlGrant);
      dirty = true;
      try {
        const u = new URL(location.href);
        u.searchParams.delete('grant');
        u.searchParams.delete('coins');
        if (window.history && history.replaceState) history.replaceState(null, '', u.toString());
      } catch (_e) {}
    }
    if (dirty) save({ skipCloud: true });
    return profile;
  }

  function serializeForCloud() {
    const p = getProfile();
    return {
      version: 4,
      coins: Number(p.coins) || 0,
      collection: { ...(p.collection || {}) },
      deck: Array.isArray(p.deck) ? p.deck.slice() : DATA.STARTER_DECK_IDS.slice(),
      ownedPacks: { ...(p.ownedPacks || {}) },
      ritualGiftGranted: !!p.ritualGiftGranted,
      dailyClaimedDate: String(p.dailyClaimedDate || ''),
      campaign: {
        highestUnlocked: Number(p.campaign?.highestUnlocked) || 1,
        stars: { ...(p.campaign?.stars || {}) }
      },
      stats: {
        wins: Number(p.stats?.wins) || 0,
        losses: Number(p.stats?.losses) || 0,
        packsOpened: Number(p.stats?.packsOpened) || 0,
        totalCorrect: Number(p.stats?.totalCorrect) || 0,
        fastAnswers: Number(p.stats?.fastAnswers) || 0
      }
    };
  }

  function hydrateFromCloud(cloudRaw) {
    if (!cloudRaw || typeof cloudRaw !== 'object') return getProfile();
    profile = sanitizeProfile(cloudRaw);
    profile.isTeacher = boundAccount ? isAccountTeacher(boundAccount) : false;
    save({ skipCloud: true });
    return profile;
  }

  function hasNonDefaultLocalProgress() {
    const p = getProfile();
    const starCount = Object.keys(p.campaign?.stars || {}).length;
    if (starCount > 0 || (Number(p.campaign?.highestUnlocked) || 1) > 1) return true;
    if ((p.stats?.wins || 0) + (p.stats?.losses || 0) + (p.stats?.packsOpened || 0) > 0) return true;
    if (Number(p.coins) !== 320) return true;
    return false;
  }

  function setAccountIdentity(user, cloudProfile) {
    boundAccount = user ? { ...user, isTeacher: isAccountTeacher(user) } : null;
    activeStorageKey = makeStorageKeyForUser(boundAccount);
    if (cloudProfile && typeof cloudProfile === 'object') {
      hydrateFromCloud(cloudProfile);
    } else {
      load();
      if (profile.isTeacher) {
        save({ skipCloud: true });
      }
    }
    return profile;
  }

  function clearAccountIdentity() {
    boundAccount = null;
    activeStorageKey = BASE_STORAGE_KEY;
    load();
    return profile;
  }

  function getBoundAccount() {
    return boundAccount;
  }

  function grantCoins(amount) {
    const p = getProfile();
    if (p.isTeacher) return Infinity;
    const add = Math.max(0, Math.min(500000, Math.floor(Number(amount) || 0)));
    if (add <= 0) return p.coins;
    p.coins = Math.min(999999, (Number(p.coins) || 0) + add);
    save();
    return p.coins;
  }

  function setCoinsFromServer(newCoins) {
    const p = getProfile();
    if (p.isTeacher) return Infinity;
    const val = Math.max(0, Math.min(999999, Math.floor(Number(newCoins) || 0)));
    p.coins = val;
    save({ skipCloud: true });
    return p.coins;
  }

  function save(opts) {
    if (!profile) return;
    try { localStorage.setItem(activeStorageKey, JSON.stringify(profile)); } catch (_e) {}
    if ((!opts || !opts.skipCloud) && KD.Auth && KD.Auth.scheduleCloudSave) {
      KD.Auth.scheduleCloudSave(serializeForCloud());
    }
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

  // ===== 抽卡系统：严格遵循「该年级及以下」难度隔离 + 三科均衡 + 40 单元英语去重优先 =====
  function weightedPickCard(pool, minRarity, excludeIds) {
    const rank = { common: 1, rare: 2, epic: 3, legendary: 4 };
    const minRank = minRarity ? (rank[minRarity] || 1) : 1;
    let filtered = pool.filter((c) => (rank[c.rarity] || 1) >= minRank);
    if (excludeIds && excludeIds.size > 0) {
      const noDup = filtered.filter((c) => !excludeIds.has(c.card_id));
      if (noDup.length > 0) filtered = noDup;
    }
    if (filtered.length === 0) filtered = pool;

    // 学科均衡归一化：40 张英语单元卡与数/语卡池同权竞争，避免英语淹没数语，同时确保每次抽到英语都是新鲜不同单元！
    const subjCounts = { Math: 0, Chinese: 0, English: 0 };
    filtered.forEach((c) => { subjCounts[c.subject] = (subjCounts[c.subject] || 0) + 1; });

    const weights = filtered.map((c) => {
      const r = DATA.RARITIES[c.rarity] || DATA.RARITIES.common;
      const ownBonus = getOwnedCount(c.card_id) === 0 ? 2.1 : 1.0;
      const subjNorm = 1 / Math.max(1, subjCounts[c.subject] || 1);
      return r.weight * ownBonus * subjNorm;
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
    // 严格隔离：仅包含 maxGrade 及以下年级的卡牌；英语专精包仅含英语卡！
    let allowedPool = DATA.CARD_LIST.filter((c) => (DATA.GRADES[c.grade]?.order || 1) <= maxOrder);
    if (pack.subjectOnly) {
      allowedPool = allowedPool.filter((c) => c.subject === pack.subjectOnly);
    }
    const focusPool = pack.focusGrade && pack.focusGrade !== 'all'
      ? allowedPool.filter((c) => c.grade === pack.focusGrade)
      : allowedPool;

    p.stats.packsOpened += 1;

    const pulls = [];
    const pulledIds = new Set();
    let totalRefund = 0;
    for (let i = 0; i < pack.count; i += 1) {
      const slotPool = (pack.focusGrade !== 'all' && i < 2 && focusPool.length > 0) ? focusPool : allowedPool;
      const needGuarantee = i === pack.count - 1 && pack.guaranteedMinRarity &&
        !pulls.some((x) => x.card.rarity === 'epic' || x.card.rarity === 'legendary');
      const card = weightedPickCard(slotPool, needGuarantee ? pack.guaranteedMinRarity : null, pulledIds);
      pulledIds.add(card.card_id);

      const before = p.collection[card.card_id] || 0;
      let convertedCoins = 0;
      let isNew = false;
      if (before >= DATA.MAX_COPIES_PER_CARD) {
        convertedCoins = (DATA.RARITIES[card.rarity] || DATA.RARITIES.common).refund;
        if (!p.isTeacher) p.coins += convertedCoins;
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

  // 严格按聊天室账号控制老师身份：学生账号无法通过任何客户端接口自行开启老师特权
  function setTeacherMode(flag) {
    const p = getProfile();
    if (boundAccount && !isAccountTeacher(boundAccount)) {
      p.isTeacher = false;
      save();
      return false;
    }
    p.isTeacher = !!flag;
    save();
    return p.isTeacher;
  }

  function getCampaignProgress() {
    const p = getProfile();
    if (!p.campaign) p.campaign = { highestUnlocked: 1, stars: {} };
    return {
      highestUnlocked: p.campaign.highestUnlocked || 1,
      stars: { ...(p.campaign.stars || {}) }
    };
  }

  function recordCampaignClear(stageObj, stars, stats) {
    const p = getProfile();
    if (!p.campaign) p.campaign = { highestUnlocked: 1, stars: {} };
    const sid = Number(stageObj.id);
    const prevStars = Number(p.campaign.stars[sid]) || 0;
    const isFirstClear = prevStars === 0;
    const clampedStars = Math.max(1, Math.min(3, Math.floor(Number(stars) || 1)));
    p.campaign.stars[sid] = Math.max(prevStars, clampedStars);
    if (sid + 1 > (p.campaign.highestUnlocked || 1)) {
      p.campaign.highestUnlocked = Math.min(100, sid + 1);
    }

    const baseCoins = isFirstClear ? stageObj.firstClearCoins : stageObj.repeatCoins;
    const correctCoins = Math.max(0, Number(stats?.correctCount) || 0) * 6;
    const speedCoins = Math.max(0, Number(stats?.fastAnswers) || 0) * 4;
    const total = baseCoins + correctCoins + speedCoins;

    if (!p.isTeacher) {
      p.coins = Math.min(999999, (Number(p.coins) || 0) + total);
    }
    p.stats.wins += 1;
    p.stats.totalCorrect += Math.max(0, Number(stats?.correctCount) || 0);
    p.stats.fastAnswers += Math.max(0, Number(stats?.fastAnswers) || 0);

    let bonusPack = null;
    if (isFirstClear && stageObj.firstClearPackId && !p.isTeacher) {
      const pk = DATA.CARD_PACKS.find((x) => x.id === stageObj.firstClearPackId);
      if (pk) {
        if (!p.ownedPacks) p.ownedPacks = {};
        p.ownedPacks[pk.id] = (p.ownedPacks[pk.id] || 0) + 1;
        bonusPack = pk;
      }
    }
    save();
    return {
      stageId: sid,
      isFirstClear,
      stars: clampedStars,
      baseCoins,
      correctCoins,
      speedCoins,
      total,
      coinsAfter: p.isTeacher ? Infinity : p.coins,
      bonusPack,
      nextStageId: sid < 100 ? sid + 1 : null,
      highestUnlocked: p.campaign.highestUnlocked,
      fullHpRestored: true
    };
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
    if (isTeacher()) return Infinity;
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
    serializeForCloud,
    hydrateFromCloud,
    hasNonDefaultLocalProgress,
    setAccountIdentity,
    clearAccountIdentity,
    getBoundAccount,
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
    getCampaignProgress,
    recordCampaignClear,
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
    awardMatchCoins,
    grantCoins,
    setCoinsFromServer
  };
})();
