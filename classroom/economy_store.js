"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const SHARED = require("./public/fps3d-map");

const MAX_PENDING_DROPS_PER_USER = 150;
const MAX_INVENTORY_ITEMS_PER_USER = 500;
const DEFAULT_KEY_PRICE_POINTS = Math.max(1, Math.round(Number(SHARED.DEFAULT_KEY_PRICE_POINTS) || 50));
const DEFAULT_CASE_PRICE_POINTS = Math.max(1, Math.round(Number(SHARED.DEFAULT_CASE_PRICE_POINTS) || 80));
const SOFT_PITY_THRESHOLD = 24; // 24 non-rare opens => 25th guarantees covert or knife
const DEFAULT_PVE_DAILY_CAP = 150;
const MAX_MARKET_LISTINGS_PER_USER = 20;
const MAX_MARKET_LISTINGS_TOTAL = 500;
const MIN_MARKET_PRICE = 10;
const MAX_MARKET_PRICE = 50000;
const MAX_MARKET_HISTORY = 80;

function getLocalDateKey(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function readJsonFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[EconomyStore Warn] 读取持久化文件失败 (${path.basename(filePath)}):`, err.message);
    return null;
  }
}

function atomicWriteJson(filePath, dataObj) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dataObj, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

/**
 * Create the persistent classroom points, case drops, inventory, and StatTrak store.
 */
function createEconomyStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const economyFile = path.join(dataDir, "economy.json");
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 120));
  const rng = typeof options.rng === "function" ? options.rng : () => Math.random();
  const isUnlimitedUser = typeof options.isUnlimitedUser === "function"
    ? options.isUnlimitedUser
    : () => false;

  const usersMap = new Map();
  let marketListings = [];
  let marketHistory = [];
  let config = {
    dropRateMode: "classroom", // "classroom" | "official"
    broadcastRareDrops: true,
    keyPricePoints: DEFAULT_KEY_PRICE_POINTS,
    pveDailyCap: DEFAULT_PVE_DAILY_CAP
  };
  let keyPricePointsCustomized = false;

  let dirty = false;
  let flushTimer = null;
  let snapshotVersion = Date.now();

  function randomFloatUnit() {
    const val = Number(rng());
    if (!Number.isFinite(val)) return 0.5;
    if (val < 0) return 0;
    if (val >= 1) return 0.999999999;
    return val;
  }

  function randomInt(minInclusive, maxInclusive) {
    const span = maxInclusive - minInclusive + 1;
    return minInclusive + Math.floor(randomFloatUnit() * span);
  }

  function pickWeighted(entries, weightFn) {
    let total = 0;
    for (let i = 0; i < entries.length; i++) {
      total += Math.max(0, Number(weightFn(entries[i])) || 0);
    }
    if (total <= 0) return entries[0];
    let roll = randomFloatUnit() * total;
    for (let i = 0; i < entries.length; i++) {
      roll -= Math.max(0, Number(weightFn(entries[i])) || 0);
      if (roll <= 0) return entries[i];
    }
    return entries[entries.length - 1];
  }

  function rollFloatAndWear() {
    const wearDef = pickWeighted(SHARED.WEARS, (w) => w.weight);
    const span = wearDef.max - wearDef.min;
    const raw = wearDef.min + randomFloatUnit() * span;
    const floatValue = Number(Math.min(0.999999999, Math.max(0.000000001, raw)).toFixed(9));
    return {
      floatValue,
      wear: wearDef.id
    };
  }

  function makeId(prefix) {
    return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
  }

  function scheduleFlush() {
    // 同一毫秒内的多次变更也要能区分先后，供 HTTP 和 WS 共享。
    snapshotVersion = Math.max(Date.now(), snapshotVersion + 1);
    dirty = true;
    if (writeDebounceMs === 0) {
      flushSync();
      return;
    }
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flushSync();
      }, writeDebounceMs);
      if (typeof flushTimer.unref === "function") flushTimer.unref();
    }
  }

  function serializePayload() {
    const users = {};
    for (const [uid, rec] of usersMap.entries()) {
      users[uid] = {
        points: rec.points,
        keys: rec.keys,
        cases: { ...rec.cases },
        pityCounter: rec.pityCounter,
        totalOpened: rec.totalOpened,
        equipped: { ...rec.equipped },
        inventory: rec.inventory.map((it) => ({ ...it })),
        pendingDrops: rec.pendingDrops.map((d) => ({ ...d })),
        pveDaily: rec.pveDaily ? { ...rec.pveDaily } : undefined
      };
    }
    return {
      version: 1,
      keyPricePointsCustomized: keyPricePointsCustomized ? true : undefined,
      config: { ...config },
      users,
      marketListings: marketListings.map((l) => ({ ...l, item: { ...l.item } })),
      marketHistory: marketHistory.map((h) => ({ ...h, item: { ...h.item } }))
    };
  }

  function flushSync() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!dirty) return;
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    atomicWriteJson(economyFile, serializePayload());
    dirty = false;
  }

  function sanitizeItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    const weaponId = String(raw.weaponId || "");
    const skinId = String(raw.skinId || "");
    if (!SHARED.WEAPONS[weaponId] || !SHARED.SKINS[skinId]) return null;
    const rarity = SHARED.RARITIES[raw.rarity] ? raw.rarity : (SHARED.SKINS[skinId].rarity || "milspec");
    const floatValue = Number.isFinite(Number(raw.floatValue))
      ? Number(Math.min(0.999999999, Math.max(0, Number(raw.floatValue))).toFixed(9))
      : 0.22;
    const wear = SHARED.getWearByFloat(floatValue).id;
    return {
      itemId: String(raw.itemId || makeId("itm")),
      weaponId,
      skinId,
      rarity,
      floatValue,
      wear,
      statTrak: !!raw.statTrak,
      statTrakKills: Math.max(0, Math.floor(Number(raw.statTrakKills) || 0)),
      caseId: String(raw.caseId || "case_dust2_classic"),
      obtainedAt: Number(raw.obtainedAt) || Date.now(),
      source: String(raw.source || "case")
    };
  }

  function sanitizeMarketListing(raw) {
    if (!raw || typeof raw !== "object") return null;
    const sellerId = String(raw.sellerId || "").trim();
    const item = sanitizeItem(raw.item);
    const price = Math.floor(Number(raw.price));
    if (!sellerId || !item || !Number.isFinite(price) || price < MIN_MARKET_PRICE || price > MAX_MARKET_PRICE) {
      return null;
    }
    return {
      listingId: String(raw.listingId || makeId("mkt")),
      sellerId,
      sellerName: String(raw.sellerName || "").trim().slice(0, 32),
      price,
      note: String(raw.note || "").trim().slice(0, 40),
      listedAt: Number(raw.listedAt) || Date.now(),
      item
    };
  }

  function sanitizeMarketHistory(raw) {
    if (!raw || typeof raw !== "object") return null;
    const sellerId = String(raw.sellerId || "").trim();
    const buyerId = String(raw.buyerId || "").trim();
    const item = sanitizeItem(raw.item);
    const price = Math.floor(Number(raw.price));
    if (!sellerId || !buyerId || !item || !Number.isFinite(price) || price < 0) {
      return null;
    }
    return {
      tradeId: String(raw.tradeId || makeId("trd")),
      listingId: String(raw.listingId || ""),
      sellerId,
      sellerName: String(raw.sellerName || "").trim().slice(0, 32),
      buyerId,
      buyerName: String(raw.buyerName || "").trim().slice(0, 32),
      price,
      soldAt: Number(raw.soldAt) || Date.now(),
      item
    };
  }

  function ensureUser(userId) {
    const uid = String(userId || "").trim();
    if (!uid) return null;
    let rec = usersMap.get(uid);
    if (!rec) {
      rec = {
        points: 0,
        keys: 0,
        cases: {},
        pityCounter: 0,
        totalOpened: 0,
        equipped: {},
        inventory: [],
        pendingDrops: [],
        pveDaily: { dateKey: getLocalDateKey(), pointsEarned: 0, firstClearAwarded: false }
      };
      for (const caseId of Object.keys(SHARED.CASES)) {
        rec.cases[caseId] = 0;
      }
      usersMap.set(uid, rec);
    }
    return rec;
  }

  function loadInitialState() {
    usersMap.clear();
    marketListings = [];
    marketHistory = [];
    const saved = readJsonFileSafe(economyFile);
    if (saved && typeof saved === "object") {
      keyPricePointsCustomized = !!saved.keyPricePointsCustomized;
      if (saved.config && typeof saved.config === "object") {
        config.dropRateMode = saved.config.dropRateMode === "official" ? "official" : "classroom";
        config.broadcastRareDrops = saved.config.broadcastRareDrops !== false;
        const kp = Number(saved.config.keyPricePoints);
        // Migrate legacy uncustomized 100-point default to current DEFAULT_KEY_PRICE_POINTS (50)
        config.keyPricePoints = Number.isFinite(kp) && kp >= 10 && kp <= 1000 && (keyPricePointsCustomized || Math.round(kp) !== 100)
          ? Math.round(kp)
          : DEFAULT_KEY_PRICE_POINTS;
        const cap = Number(saved.config.pveDailyCap);
        config.pveDailyCap = Number.isFinite(cap) && cap >= 0 && cap <= 5000 ? Math.round(cap) : DEFAULT_PVE_DAILY_CAP;
      }
      if (saved.users && typeof saved.users === "object") {
        for (const [uid, raw] of Object.entries(saved.users)) {
          if (!raw || typeof raw !== "object") continue;
          const rec = ensureUser(uid);
          rec.points = Math.max(0, Math.floor(Number(raw.points) || 0));
          rec.keys = Math.max(0, Math.floor(Number(raw.keys) || 0));
          rec.pityCounter = Math.max(0, Math.floor(Number(raw.pityCounter) || 0));
          rec.totalOpened = Math.max(0, Math.floor(Number(raw.totalOpened) || 0));
          if (raw.cases && typeof raw.cases === "object") {
            for (const caseId of Object.keys(SHARED.CASES)) {
              rec.cases[caseId] = Math.max(0, Math.floor(Number(raw.cases[caseId]) || 0));
            }
          }
          if (Array.isArray(raw.inventory)) {
            for (const rawItem of raw.inventory) {
              const item = sanitizeItem(rawItem);
              if (item) rec.inventory.push(item);
            }
          }
          const validIds = new Set(rec.inventory.map((it) => it.itemId));
          if (raw.equipped && typeof raw.equipped === "object") {
            for (const [wId, itId] of Object.entries(raw.equipped)) {
              if (SHARED.WEAPONS[wId] && validIds.has(itId)) {
                rec.equipped[wId] = itId;
              }
            }
          }
          if (Array.isArray(raw.pendingDrops)) {
            rec.pendingDrops = raw.pendingDrops.slice(0, MAX_PENDING_DROPS_PER_USER).map((d) => ({
              dropId: String(d.dropId || makeId("drp")),
              reason: String(d.reason || "课堂完课奖励").slice(0, 48),
              grantedBy: String(d.grantedBy || "教师").slice(0, 24),
              grantedAt: Number(d.grantedAt) || Date.now(),
              points: Math.max(0, Math.floor(Number(d.points) || 0)),
              basePoints: Math.max(0, Math.floor(Number(d.basePoints) || Number(d.points) || 0)),
              bonusMultiplier: Number(d.bonusMultiplier) === 2 ? 2 : 1,
              source: typeof d.source === "string" ? d.source.slice(0, 32) : "",
              stageId: Number.isInteger(Number(d.stageId)) && Number(d.stageId) > 0 ? Number(d.stageId) : undefined,
              caseId: d.caseId && SHARED.CASES[d.caseId] ? d.caseId : null,
              bonusSkin: null
            }));
          }
          if (raw.pveDaily && typeof raw.pveDaily === "object") {
            rec.pveDaily = {
              dateKey: String(raw.pveDaily.dateKey || getLocalDateKey()).slice(0, 16),
              pointsEarned: Math.max(0, Math.floor(Number(raw.pveDaily.pointsEarned) || 0)),
              firstClearAwarded: !!raw.pveDaily.firstClearAwarded
            };
          }
        }
      }
      if (Array.isArray(saved.marketListings)) {
        for (const rawListing of saved.marketListings) {
          const listing = sanitizeMarketListing(rawListing);
          if (listing) marketListings.push(listing);
        }
      }
      if (Array.isArray(saved.marketHistory)) {
        for (const rawTrade of saved.marketHistory) {
          const trade = sanitizeMarketHistory(rawTrade);
          if (trade) marketHistory.push(trade);
        }
        if (marketHistory.length > MAX_MARKET_HISTORY) {
          marketHistory.length = MAX_MARKET_HISTORY;
        }
      }
    }
    dirty = false;
  }

  function buildItemFromPoolEntry(entry, rarity, caseId, source = "case") {
    const { floatValue, wear } = rollFloatAndWear();
    const statTrak = randomFloatUnit() < 0.1;
    return {
      itemId: makeId("itm"),
      weaponId: entry.weaponId,
      skinId: entry.skinId,
      rarity,
      floatValue,
      wear,
      statTrak,
      statTrakKills: 0,
      caseId,
      obtainedAt: Date.now(),
      source
    };
  }

  function getUserSnapshot(userId) {
    const recUserId = String(userId || "").trim();
    const rec = ensureUser(recUserId);
    if (!rec) return null;
    const totalCases = Object.values(rec.cases).reduce((acc, n) => acc + n, 0);
    const ownedWeapons = new Set();
    const ownedSkinsByWeapon = {};
    for (const it of rec.inventory) {
      ownedWeapons.add(it.weaponId);
      if (!ownedSkinsByWeapon[it.weaponId]) ownedSkinsByWeapon[it.weaponId] = new Set();
      ownedSkinsByWeapon[it.weaponId].add(it.skinId);
    }
    const ownedSkinsMap = {};
    for (const [wId, set] of Object.entries(ownedSkinsByWeapon)) {
      ownedSkinsMap[wId] = Array.from(set);
    }
    return {
      snapshotVersion,
      points: rec.points,
      unlimitedPoints: !!isUnlimitedUser(userId),
      keys: rec.keys,
      cases: { ...rec.cases },
      totalCases,
      pityCounter: rec.pityCounter,
      pityRemaining: config.dropRateMode === "classroom" ? Math.max(1, (SOFT_PITY_THRESHOLD + 1) - rec.pityCounter) : 0,
      totalOpened: rec.totalOpened,
      equipped: { ...rec.equipped },
      inventory: rec.inventory.map((it) => ({ ...it })),
      pendingDrops: rec.pendingDrops.map((d) => ({ ...d, bonusSkin: d.bonusSkin ? { ...d.bonusSkin } : null })),
      ownedWeapons: Array.from(ownedWeapons),
      ownedSkinsMap,
      activeListingCount: marketListings.filter((l) => l.sellerId === recUserId).length,
      config: { ...config }
    };
  }

  function getAdminSummaries(userIds) {
    const out = {};
    for (const uid of userIds) {
      const rec = usersMap.get(uid);
      const unlimitedPoints = !!isUnlimitedUser(uid);
      if (!rec) {
        out[uid] = { points: 0, unlimitedPoints, keys: 0, totalCases: 0, pendingDropsCount: 0, inventoryCount: 0 };
      } else {
        const totalCases = Object.values(rec.cases).reduce((acc, n) => acc + n, 0);
        out[uid] = {
          points: rec.points,
          unlimitedPoints,
          keys: rec.keys,
          totalCases,
          pendingDropsCount: rec.pendingDrops.length,
          inventoryCount: rec.inventory.length
        };
      }
    }
    return out;
  }

  function getConfig() {
    return { ...config };
  }

  function updateConfig(patch = {}) {
    if (patch.dropRateMode === "classroom" || patch.dropRateMode === "official") {
      config.dropRateMode = patch.dropRateMode;
    }
    if (patch.broadcastRareDrops !== undefined) {
      config.broadcastRareDrops = !!patch.broadcastRareDrops;
    }
    if (patch.keyPricePoints !== undefined) {
      const kp = Number(patch.keyPricePoints);
      if (Number.isFinite(kp) && kp >= 10 && kp <= 1000) {
        config.keyPricePoints = Math.round(kp);
        keyPricePointsCustomized = true;
      }
    }
    if (patch.pveDailyCap !== undefined) {
      const cap = Number(patch.pveDailyCap);
      if (Number.isFinite(cap) && cap >= 0 && cap <= 5000) {
        config.pveDailyCap = Math.round(cap);
      }
    }
    scheduleFlush();
    return getConfig();
  }

  function grantClassDrop(targetUserIds, meta = {}) {
    const reason = String(meta.reason || "课堂完课奖励").trim().slice(0, 48) || "课堂完课奖励";
    const grantedBy = String(meta.grantedBy || "教师").trim().slice(0, 24) || "教师";
    const dropsByUserId = {};
    let grantedCount = 0;

    for (const rawUid of targetUserIds || []) {
      const uid = String(rawUid || "").trim();
      if (!uid) continue;
      const rec = ensureUser(uid);
      if (rec.pendingDrops.length >= MAX_PENDING_DROPS_PER_USER) {
        continue;
      }

      const basePoints = randomInt(60, 100);
      const bonusMultiplier = randomFloatUnit() < 0.1 ? 2 : 1;
      const points = basePoints * bonusMultiplier;

      const drop = {
        dropId: makeId("drp"),
        reason,
        grantedBy,
        grantedAt: Date.now(),
        points,
        basePoints,
        bonusMultiplier,
        caseId: null,
        bonusSkin: null
      };
      rec.pendingDrops.push(drop);
      dropsByUserId[uid] = drop;
      grantedCount += 1;
    }

    if (grantedCount > 0) scheduleFlush();
    return { ok: true, grantedCount, dropsByUserId };
  }

  function grantFixedDrop(userId, meta = {}) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    if (rec.pendingDrops.length >= MAX_PENDING_DROPS_PER_USER) {
      return { ok: false, code: "PENDING_DROPS_FULL", message: "待领奖励箱已满，请先前往 CS 武器库领取积分" };
    }
    const points = Math.floor(Number(meta.points));
    if (!Number.isFinite(points) || points < 1 || points > 5000) {
      return { ok: false, code: "INVALID_POINTS", message: "发放积分数量无效" };
    }
    const reason = String(meta.reason || "知识大冒险过关奖励").trim().slice(0, 48) || "知识大冒险过关奖励";
    const grantedBy = String(meta.grantedBy || "知识大冒险").trim().slice(0, 24) || "知识大冒险";
    const source = typeof meta.source === "string" ? meta.source.trim().slice(0, 32) : "";
    const stageId = Number.isInteger(Number(meta.stageId)) && Number(meta.stageId) > 0 ? Number(meta.stageId) : undefined;

    const drop = {
      dropId: makeId("drp"),
      reason,
      grantedBy,
      grantedAt: Date.now(),
      points,
      basePoints: points,
      bonusMultiplier: 1,
      source,
      stageId,
      caseId: null,
      bonusSkin: null
    };
    rec.pendingDrops.push(drop);
    scheduleFlush();
    return {
      ok: true,
      drop,
      snapshot: getUserSnapshot(userId)
    };
  }

  function adjustPoints(userId, deltaRaw) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const delta = Math.trunc(Number(deltaRaw));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 10000) {
      return { ok: false, code: "INVALID_DELTA", message: "积分调整幅度需为非零整数（±10000 内）" };
    }
    const nextPoints = Math.max(0, rec.points + delta);
    const appliedDelta = nextPoints - rec.points;
    rec.points = nextPoints;
    scheduleFlush();
    return {
      ok: true,
      points: rec.points,
      appliedDelta,
      snapshot: getUserSnapshot(userId)
    };
  }

  function exchangePoints(userId, deltaRaw) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const delta = Math.trunc(Number(deltaRaw));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 50000) {
      return { ok: false, code: "INVALID_AMOUNT", message: "兑换积分数量无效（需为 1 ~ 50000 的整数）" };
    }
    if (delta < 0 && rec.points < -delta) {
      return { ok: false, code: "INSUFFICIENT_POINTS", message: `CS 武器库积分不足（当前 ${rec.points} 积分，需要 ${-delta} 积分）` };
    }
    rec.points += delta;
    scheduleFlush();
    return {
      ok: true,
      points: rec.points,
      delta,
      snapshot: getUserSnapshot(userId)
    };
  }

  function claimDrops(userId, dropId = "") {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    if (rec.pendingDrops.length === 0) {
      return { ok: false, code: "NO_PENDING_DROPS", message: "当前没有可领取的课后掉落" };
    }

    let toClaim = [];
    if (dropId) {
      const idx = rec.pendingDrops.findIndex((d) => d.dropId === dropId);
      if (idx === -1) {
        return { ok: false, code: "DROP_NOT_FOUND", message: "该掉落已领取或不存在" };
      }
      toClaim = [rec.pendingDrops[idx]];
      rec.pendingDrops.splice(idx, 1);
    } else {
      toClaim = rec.pendingDrops.splice(0, rec.pendingDrops.length);
    }

    let totalPoints = 0;
    const casesGained = {};
    const skinsGained = [];

    for (const drop of toClaim) {
      totalPoints += Math.max(0, Number(drop.points) || 0);
    }
    rec.points += totalPoints;
    scheduleFlush();

    return {
      ok: true,
      claimedDrops: toClaim,
      totalPoints,
      casesGained,
      skinsGained,
      snapshot: getUserSnapshot(userId)
    };
  }

  function spendPoints(userId, amountRaw, reason = "") {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const amount = typeof amountRaw === "string" ? Number(amountRaw) : amountRaw;
    if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
      return { ok: false, code: "INVALID_AMOUNT", message: "消费积分数量无效（需为 1 ~ 50000 的整数）" };
    }
    const unlimited = !!isUnlimitedUser(userId);
    if (!unlimited && rec.points < amount) {
      return {
        ok: false,
        code: "INSUFFICIENT_POINTS",
        message: `CS 武器库积分不足：需要 ${amount} 积分（当前 ${rec.points} 积分）`,
        points: rec.points,
        unlimitedPoints: false
      };
    }
    if (!unlimited) {
      rec.points -= amount;
      scheduleFlush();
    }
    return {
      ok: true,
      spent: unlimited ? 0 : amount,
      points: rec.points,
      unlimitedPoints: unlimited,
      reason: String(reason || ""),
      snapshot: getUserSnapshot(userId)
    };
  }

  function buyKeys(userId, quantityRaw = 1) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const quantity = Math.floor(Number(quantityRaw));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
      return { ok: false, code: "INVALID_QTY", message: "单次购买钥匙数量需在 1 ~ 20 把之间" };
    }
    const unlimited = !!isUnlimitedUser(userId);
    const totalCost = unlimited ? 0 : quantity * config.keyPricePoints;
    if (!unlimited && rec.points < totalCost) {
      return {
        ok: false,
        code: "INSUFFICIENT_POINTS",
        message: `积分不足：购买 ${quantity} 把钥匙需要 ${totalCost} 积分（当前 ${rec.points}）`
      };
    }
    if (!unlimited) {
      rec.points -= totalCost;
    }
    rec.keys += quantity;
    scheduleFlush();
    return {
      ok: true,
      quantity,
      totalCost,
      points: rec.points,
      unlimitedPoints: unlimited,
      keys: rec.keys,
      snapshot: getUserSnapshot(userId)
    };
  }

  function buyCases(userId, caseId, quantityRaw = 1) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const caseDef = SHARED.CASES[String(caseId || "")];
    if (!caseDef) {
      return { ok: false, code: "INVALID_CASE", message: "未找到指定的武器箱" };
    }
    const quantity = Math.floor(Number(quantityRaw));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
      return { ok: false, code: "INVALID_QTY", message: "单次购买武器箱数量需在 1 ~ 20 个之间" };
    }
    const currentCount = rec.cases[caseDef.id] || 0;
    if (currentCount + quantity > 999) {
      return { ok: false, code: "CASE_LIMIT", message: "该武器箱持有上限为 999 个" };
    }
    const unitPrice = Math.max(1, Math.round(Number(caseDef.pricePoints) || DEFAULT_CASE_PRICE_POINTS));
    const unlimited = !!isUnlimitedUser(userId);
    const totalCost = unlimited ? 0 : quantity * unitPrice;
    if (!unlimited && rec.points < totalCost) {
      return {
        ok: false,
        code: "INSUFFICIENT_POINTS",
        message: `积分不足：购买 ${quantity} 个「${caseDef.name}」需要 ${totalCost} 积分（当前 ${rec.points}）`
      };
    }
    if (!unlimited) {
      rec.points -= totalCost;
    }
    rec.cases[caseDef.id] = currentCount + quantity;
    scheduleFlush();
    return {
      ok: true,
      caseId: caseDef.id,
      quantity,
      unitPrice,
      totalCost,
      points: rec.points,
      unlimitedPoints: unlimited,
      caseCount: rec.cases[caseDef.id],
      snapshot: getUserSnapshot(userId)
    };
  }

  function setCaseCounts(userId, casesPatch = {}) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    let updated = 0;
    for (const [cId, rawVal] of Object.entries(casesPatch || {})) {
      if (!SHARED.CASES[cId]) continue;
      const num = Math.floor(Number(rawVal));
      if (!Number.isFinite(num)) continue;
      rec.cases[cId] = Math.max(0, Math.min(999, num));
      updated += 1;
    }
    if (updated === 0) {
      return { ok: false, code: "INVALID_CASES", message: "未提供有效的武器箱数量" };
    }
    scheduleFlush();
    return {
      ok: true,
      cases: { ...rec.cases },
      snapshot: getUserSnapshot(userId)
    };
  }

  function rollRarityForCase() {
    if (config.dropRateMode === "classroom") {
      return pickWeighted(Object.values(SHARED.RARITIES), (r) => r.classroomWeight).id;
    }
    return pickWeighted(Object.values(SHARED.RARITIES), (r) => r.officialWeight).id;
  }

  function openCase(userId, caseId, options = {}) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const caseDef = SHARED.CASES[caseId];
    if (!caseDef) return { ok: false, code: "INVALID_CASE", message: "未找到指定的武器箱" };
    if (rec.inventory.length >= MAX_INVENTORY_ITEMS_PER_USER) {
      return { ok: false, code: "INVENTORY_FULL", message: `仓库已满（上限 ${MAX_INVENTORY_ITEMS_PER_USER} 件），请先回收部分闲置皮肤` };
    }
    if ((rec.cases[caseId] || 0) < 1) {
      return { ok: false, code: "NO_CASE", message: `你当前没有「${caseDef.name}」` };
    }

    let boughtKeyWithPoints = false;
    const unlimited = !!isUnlimitedUser(userId);
    if (rec.keys < 1) {
      if (unlimited) {
        boughtKeyWithPoints = true;
      } else if (options.autoBuyKey && rec.points >= config.keyPricePoints) {
        rec.points -= config.keyPricePoints;
        boughtKeyWithPoints = true;
      } else {
        return {
          ok: false,
          code: "NO_KEY",
          message: `钥匙不足（开启需 1 把钥匙或 ${config.keyPricePoints} 积分直购）`
        };
      }
    } else {
      rec.keys -= 1;
    }

    rec.cases[caseId] -= 1;

    let rarity;
    let triggeredPity = false;
    if (config.dropRateMode === "classroom" && rec.pityCounter >= SOFT_PITY_THRESHOLD) {
      triggeredPity = true;
      rarity = randomFloatUnit() < 0.25 ? "exceedingly_rare" : "covert";
    } else {
      rarity = rollRarityForCase();
    }

    const pool = caseDef.pools[rarity] || caseDef.pools.milspec;
    const pickedEntry = pool[Math.floor(randomFloatUnit() * pool.length)] || pool[0];
    const wonItem = buildItemFromPoolEntry(pickedEntry, rarity, caseId, "case");

    if (rarity === "covert" || rarity === "exceedingly_rare") {
      rec.pityCounter = 0;
    } else {
      rec.pityCounter += 1;
    }
    rec.totalOpened += 1;
    rec.inventory.unshift(wonItem);

    // Build authentic 55-slot CS roulette strip with winning item at index 45
    const winIndex = 45;
    const totalSlots = 55;
    const reelItems = [];
    const visualRarityList = [
      { id: "milspec", w: 54 },
      { id: "restricted", w: 26 },
      { id: "classified", w: 12 },
      { id: "covert", w: 5 },
      { id: "exceedingly_rare", w: 3 }
    ];

    for (let i = 0; i < totalSlots; i++) {
      if (i === winIndex) {
        reelItems.push({
          weaponId: wonItem.weaponId,
          skinId: wonItem.skinId,
          rarity: wonItem.rarity,
          statTrak: wonItem.statTrak,
          isSpecialGold: wonItem.rarity === "exceedingly_rare"
        });
        continue;
      }

      let rId;
      // Near-miss fakeout suspense on adjacent slots when not winning red/gold
      if ((i === winIndex - 1 || i === winIndex + 1) && wonItem.rarity !== "covert" && wonItem.rarity !== "exceedingly_rare" && randomFloatUnit() < 0.28) {
        rId = randomFloatUnit() < 0.45 ? "exceedingly_rare" : "covert";
      } else {
        rId = pickWeighted(visualRarityList, (x) => x.w).id;
      }
      const rPool = caseDef.pools[rId] || caseDef.pools.milspec;
      const entry = rPool[Math.floor(randomFloatUnit() * rPool.length)] || rPool[0];
      reelItems.push({
        weaponId: entry.weaponId,
        skinId: entry.skinId,
        rarity: rId,
        statTrak: randomFloatUnit() < 0.1,
        isSpecialGold: rId === "exceedingly_rare"
      });
    }

    const stopOffsetRatio = Number(((randomFloatUnit() - 0.5) * 0.64).toFixed(4));
    scheduleFlush();

    return {
      ok: true,
      caseId,
      boughtKeyWithPoints,
      triggeredPity,
      wonItem: { ...wonItem },
      reelItems,
      winIndex,
      stopOffsetRatio,
      snapshot: getUserSnapshot(userId)
    };
  }

  function equipItem(userId, { itemId, weaponId } = {}) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };

    if (!itemId) {
      const targetWeapon = String(weaponId || "");
      if (!SHARED.WEAPONS[targetWeapon]) {
        return { ok: false, code: "INVALID_WEAPON", message: "无效的武器类型" };
      }
      delete rec.equipped[targetWeapon];
      scheduleFlush();
      return { ok: true, weaponId: targetWeapon, itemId: null, snapshot: getUserSnapshot(userId) };
    }

    const item = rec.inventory.find((it) => it.itemId === String(itemId));
    if (!item) {
      return { ok: false, code: "ITEM_NOT_FOUND", message: "仓库中未找到该物品" };
    }
    rec.equipped[item.weaponId] = item.itemId;
    scheduleFlush();
    return { ok: true, weaponId: item.weaponId, itemId: item.itemId, item: { ...item }, snapshot: getUserSnapshot(userId) };
  }

  function recycleItems(userId, itemIds) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const idSet = new Set(Array.isArray(itemIds) ? itemIds.map((x) => String(x || "")) : []);
    if (idSet.size === 0) {
      return { ok: false, code: "EMPTY_SELECTION", message: "请选择要回收的皮肤" };
    }

    let pointsEarned = 0;
    let recycledCount = 0;
    const kept = [];

    for (const it of rec.inventory) {
      if (idSet.has(it.itemId)) {
        pointsEarned += SHARED.getRecycleValue(it.rarity, it.wear, it.statTrak);
        recycledCount += 1;
        if (rec.equipped[it.weaponId] === it.itemId) {
          delete rec.equipped[it.weaponId];
        }
      } else {
        kept.push(it);
      }
    }

    if (recycledCount === 0) {
      return { ok: false, code: "ITEM_NOT_FOUND", message: "未找到可回收的物品" };
    }

    rec.inventory = kept;
    rec.points += pointsEarned;
    scheduleFlush();
    return {
      ok: true,
      recycledCount,
      pointsEarned,
      points: rec.points,
      snapshot: getUserSnapshot(userId)
    };
  }

  function fuseSkins(userId, itemIds) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };

    const uniqueIds = [];
    const seen = new Set();
    if (Array.isArray(itemIds)) {
      for (const rawId of itemIds) {
        const id = String(rawId || "").trim();
        if (id && !seen.has(id)) {
          seen.add(id);
          uniqueIds.push(id);
        }
      }
    }
    if (uniqueIds.length !== 5) {
      return {
        ok: false,
        code: "INVALID_FUSION_COUNT",
        message: "皮肤融合需要正好选择 5 件不同的皮肤"
      };
    }

    const invMap = new Map(rec.inventory.map((it) => [it.itemId, it]));
    const inputs = [];
    for (const id of uniqueIds) {
      const found = invMap.get(id);
      if (!found) {
        return { ok: false, code: "ITEM_NOT_FOUND", message: "选中的部分皮肤不在你的仓库中" };
      }
      if (SHARED.isKnifeWeapon(found.weaponId)) {
        return { ok: false, code: "KNIFE_NOT_ALLOWED", message: "刀具皮肤不能参与融合，且刀皮无法由合成得到" };
      }
      inputs.push(found);
    }

    const baseRarity = inputs[0].rarity;
    for (let i = 1; i < inputs.length; i++) {
      if (inputs[i].rarity !== baseRarity) {
        return { ok: false, code: "RARITY_MISMATCH", message: "必须选择 5 件相同品质的皮肤才能融合" };
      }
    }

    const targetRarity = SHARED.getNextFusionRarity(baseRarity);
    if (!targetRarity || targetRarity === "exceedingly_rare") {
      return {
        ok: false,
        code: "MAX_FUSION_RARITY",
        message: "隐秘级 / 罕见金皮肤无法继续向上融合，刀皮无法由合成得到"
      };
    }

    // Build weighted candidate output entries from inputs' source cases, strictly excluding knives
    const weightedCandidates = [];
    for (const inp of inputs) {
      const cDef = SHARED.CASES[inp.caseId];
      const tierPool = (cDef?.pools?.[targetRarity] || []).filter((e) => !SHARED.isKnifeWeapon(e.weaponId));
      if (tierPool.length > 0) {
        const picked = tierPool[Math.floor(randomFloatUnit() * tierPool.length)] || tierPool[0];
        weightedCandidates.push({ entry: picked, caseId: cDef.id });
      }
    }
    if (weightedCandidates.length === 0) {
      for (const cDef of Object.values(SHARED.CASES)) {
        const tierPool = (cDef.pools?.[targetRarity] || []).filter((e) => !SHARED.isKnifeWeapon(e.weaponId));
        for (const entry of tierPool) {
          weightedCandidates.push({ entry, caseId: cDef.id });
        }
      }
    }
    if (weightedCandidates.length === 0) {
      return { ok: false, code: "NO_FUSION_POOL", message: "当前没有可合成的目标品质皮肤池" };
    }

    const chosen = weightedCandidates[Math.floor(randomFloatUnit() * weightedCandidates.length)] || weightedCandidates[0];
    const floatSum = inputs.reduce((acc, it) => acc + (Number.isFinite(Number(it.floatValue)) ? Number(it.floatValue) : 0.22), 0);
    const floatValue = Number(Math.min(0.999999999, Math.max(0.000000001, floatSum / 5)).toFixed(9));
    const wear = SHARED.getWearByFloat(floatValue).id;
    const stCount = inputs.filter((it) => !!it.statTrak).length;
    const statTrak = stCount === 5 ? true : (stCount === 0 ? false : randomFloatUnit() < stCount / 5);

    const resultItem = {
      itemId: makeId("itm"),
      weaponId: chosen.entry.weaponId,
      skinId: chosen.entry.skinId,
      rarity: targetRarity,
      floatValue,
      wear,
      statTrak,
      statTrakKills: 0,
      caseId: chosen.caseId,
      obtainedAt: Date.now(),
      source: "tradeup"
    };

    const consumeSet = new Set(uniqueIds);
    const consumedItems = [];
    const kept = [];
    for (const it of rec.inventory) {
      if (consumeSet.has(it.itemId)) {
        consumedItems.push({ ...it });
        if (rec.equipped[it.weaponId] === it.itemId) {
          delete rec.equipped[it.weaponId];
        }
      } else {
        kept.push(it);
      }
    }
    kept.unshift(resultItem);
    rec.inventory = kept;
    scheduleFlush();

    return {
      ok: true,
      targetRarity,
      resultItem: { ...resultItem },
      consumedItems,
      snapshot: getUserSnapshot(userId)
    };
  }

  function getItemById(userId, itemId) {
    const rec = usersMap.get(String(userId || ""));
    if (!rec) return null;
    const found = rec.inventory.find((it) => it.itemId === String(itemId || ""));
    return found ? { ...found } : null;
  }

  function resolveAuthorizedLoadout(userId, rawLoadout = {}, rawSkins = {}, options = {}) {
    const rec = ensureUser(userId);
    const allowPve = !!options?.allowPve;
    const rawPrimary = SHARED.WEAPONS[rawLoadout?.primary];
    const rawSecondary = SHARED.WEAPONS[rawLoadout?.secondary];
    const pDef = rawPrimary && (allowPve || !rawPrimary.pveOnly) ? rawPrimary : null;
    const sDef = rawSecondary && (allowPve || !rawSecondary.pveOnly) ? rawSecondary : null;
    const mDef = SHARED.WEAPONS[rawLoadout?.melee];

    let meleeId = mDef && mDef.slot === 3 ? mDef.id : "knife";
    if (!SHARED.isWeaponFreeToUse(meleeId)) {
      const ownsMelee = rec && rec.inventory.some((it) => it.weaponId === meleeId);
      if (!ownsMelee) meleeId = "knife";
    }

    const loadout = {
      primary: pDef && pDef.slot === 1 ? pDef.id : "ak47",
      secondary: sDef && sDef.slot === 2 ? sDef.id : "deagle",
      melee: meleeId
    };

    const skins = {};
    const itemMetaByWeapon = {};

    for (const [wId, wDef] of Object.entries(SHARED.WEAPONS)) {
      if (wDef.slot < 1 || wDef.slot > 3) continue;
      const requestedSkin = rawSkins && typeof rawSkins === "object" ? String(rawSkins[wId] || "") : "";
      const equippedId = rec?.equipped?.[wId];
      const equippedItem = equippedId ? rec.inventory.find((it) => it.itemId === equippedId && it.weaponId === wId) : null;

      let chosenItem = null;
      if (requestedSkin && requestedSkin !== "default") {
        if (equippedItem && equippedItem.skinId === requestedSkin) {
          chosenItem = equippedItem;
        } else if (rec) {
          chosenItem = rec.inventory.find((it) => it.weaponId === wId && it.skinId === requestedSkin) || null;
        }
      } else if (!requestedSkin && equippedItem) {
        chosenItem = equippedItem;
      }

      if (chosenItem) {
        skins[wId] = chosenItem.skinId;
        itemMetaByWeapon[wId] = {
          itemId: chosenItem.itemId,
          wear: chosenItem.wear,
          floatValue: chosenItem.floatValue,
          statTrak: !!chosenItem.statTrak,
          statTrakKills: chosenItem.statTrakKills || 0
        };
      } else {
        // Non-free melee (butterfly/m9) owned without skin falls back to first owned copy
        if (!SHARED.isWeaponFreeToUse(wId) && rec) {
          const fallbackOwned = rec.inventory.find((it) => it.weaponId === wId);
          if (fallbackOwned) {
            skins[wId] = fallbackOwned.skinId;
            itemMetaByWeapon[wId] = {
              itemId: fallbackOwned.itemId,
              wear: fallbackOwned.wear,
              floatValue: fallbackOwned.floatValue,
              statTrak: !!fallbackOwned.statTrak,
              statTrakKills: fallbackOwned.statTrakKills || 0
            };
            continue;
          }
        }
        skins[wId] = "default";
        itemMetaByWeapon[wId] = {
          itemId: "",
          wear: "FN",
          floatValue: 0,
          statTrak: false,
          statTrakKills: 0
        };
      }
    }

    return { loadout, skins, itemMetaByWeapon };
  }

  function incrementStatTrak(userId, itemId) {
    if (!userId || !itemId) return null;
    const rec = usersMap.get(String(userId));
    if (!rec) return null;
    const item = rec.inventory.find((it) => it.itemId === String(itemId));
    if (!item || !item.statTrak) return null;
    item.statTrakKills = (item.statTrakKills || 0) + 1;
    scheduleFlush();
    return {
      itemId: item.itemId,
      weaponId: item.weaponId,
      skinId: item.skinId,
      statTrakKills: item.statTrakKills
    };
  }

  function getShowcase(userId) {
    const rec = usersMap.get(String(userId || ""));
    if (!rec) {
      return {
        equipped: {},
        items: [],
        totalOpened: 0
      };
    }
    const equippedIds = new Set(Object.values(rec.equipped));
    const sorted = rec.inventory
      .slice()
      .sort((a, b) => {
        const aEq = equippedIds.has(a.itemId) ? 1 : 0;
        const bEq = equippedIds.has(b.itemId) ? 1 : 0;
        if (bEq !== aEq) return bEq - aEq;
        const rA = SHARED.RARITIES[a.rarity]?.order || 0;
        const rB = SHARED.RARITIES[b.rarity]?.order || 0;
        if (rB !== rA) return rB - rA;
        if (!!b.statTrak !== !!a.statTrak) return b.statTrak ? 1 : -1;
        return a.floatValue - b.floatValue;
      })
      .map((it) => ({ ...it, isEquipped: equippedIds.has(it.itemId) }));
    return {
      equipped: { ...rec.equipped },
      items: sorted,
      totalOpened: rec.totalOpened
    };
  }

  function deleteUserEconomy(userId) {
    const uid = String(userId || "").trim();
    const removedEco = usersMap.delete(uid);
    const beforeLen = marketListings.length;
    if (uid && beforeLen > 0) {
      marketListings = marketListings.filter((l) => l.sellerId !== uid);
    }
    if (removedEco || marketListings.length !== beforeLen) {
      scheduleFlush();
      return true;
    }
    return false;
  }

  function validateMarketPrice(priceRaw) {
    const num = Number(priceRaw);
    if (!Number.isFinite(num) || Math.floor(num) !== num) {
      return { ok: false, code: "INVALID_PRICE", message: "挂单价格必须为整数积分" };
    }
    if (num < MIN_MARKET_PRICE || num > MAX_MARKET_PRICE) {
      return {
        ok: false,
        code: "PRICE_OUT_OF_RANGE",
        message: `挂单价格需在 ${MIN_MARKET_PRICE} ~ ${MAX_MARKET_PRICE} 积分之间`
      };
    }
    return { ok: true, price: num };
  }

  function listMarketItem(userId, itemId, priceRaw, options = {}) {
    const uid = String(userId || "").trim();
    const rec = ensureUser(uid);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };

    const priceCheck = validateMarketPrice(priceRaw);
    if (!priceCheck.ok) return priceCheck;

    if (marketListings.length >= MAX_MARKET_LISTINGS_TOTAL) {
      return { ok: false, code: "MARKET_FULL", message: `交易市场全服挂单已达上限 (${MAX_MARKET_LISTINGS_TOTAL})` };
    }
    const ownCount = marketListings.filter((l) => l.sellerId === uid).length;
    if (ownCount >= MAX_MARKET_LISTINGS_PER_USER) {
      return { ok: false, code: "LISTING_LIMIT", message: `每位同学同时最多上架 ${MAX_MARKET_LISTINGS_PER_USER} 件皮肤` };
    }

    const idx = rec.inventory.findIndex((it) => it.itemId === String(itemId || ""));
    if (idx === -1) {
      return { ok: false, code: "ITEM_NOT_FOUND", message: "仓库中未找到该武器皮肤" };
    }
    const [removedItem] = rec.inventory.splice(idx, 1);
    if (rec.equipped[removedItem.weaponId] === removedItem.itemId) {
      delete rec.equipped[removedItem.weaponId];
    }

    const sellerName = String(options.sellerName || "").trim().slice(0, 32) || uid;
    const note = String(options.note || "").replace(/[\r\n]+/g, " ").trim().slice(0, 40);
    const listing = {
      listingId: makeId("mkt"),
      sellerId: uid,
      sellerName,
      price: priceCheck.price,
      note,
      listedAt: Date.now(),
      item: { ...removedItem }
    };
    marketListings.unshift(listing);
    scheduleFlush();

    return {
      ok: true,
      listing: { ...listing, item: { ...listing.item } },
      snapshot: getUserSnapshot(uid)
    };
  }

  function updateMarketListingPrice(userId, listingId, priceRaw) {
    const uid = String(userId || "").trim();
    const rec = ensureUser(uid);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };

    const listing = marketListings.find((l) => l.listingId === String(listingId || ""));
    if (!listing) {
      return { ok: false, code: "LISTING_NOT_FOUND", message: "未找到该交易挂单或已售出" };
    }
    if (listing.sellerId !== uid) {
      return { ok: false, code: "FORBIDDEN", message: "只能修改自己上架皮肤的价格" };
    }

    const priceCheck = validateMarketPrice(priceRaw);
    if (!priceCheck.ok) return priceCheck;

    listing.price = priceCheck.price;
    scheduleFlush();
    return {
      ok: true,
      listing: { ...listing, item: { ...listing.item } },
      snapshot: getUserSnapshot(uid)
    };
  }

  function cancelMarketListing(userId, listingId, options = {}) {
    const uid = String(userId || "").trim();
    const idx = marketListings.findIndex((l) => l.listingId === String(listingId || ""));
    if (idx === -1) {
      return { ok: false, code: "LISTING_NOT_FOUND", message: "该挂单不存在或已被购走" };
    }
    const listing = marketListings[idx];
    if (listing.sellerId !== uid && !options.asAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "只能下架自己挂出的皮肤" };
    }
    const sellerRec = ensureUser(listing.sellerId);
    if (!sellerRec) {
      return { ok: false, code: "INVALID_USER", message: "卖家账户无效" };
    }
    if (sellerRec.inventory.length >= MAX_INVENTORY_ITEMS_PER_USER) {
      return { ok: false, code: "INVENTORY_FULL", message: `仓库已满（上限 ${MAX_INVENTORY_ITEMS_PER_USER} 件），请先清理仓库后再下架取回` };
    }

    marketListings.splice(idx, 1);
    const restoredItem = { ...listing.item };
    sellerRec.inventory.unshift(restoredItem);
    scheduleFlush();

    return {
      ok: true,
      listing: { ...listing, item: { ...listing.item } },
      restoredItem,
      sellerId: listing.sellerId,
      snapshot: getUserSnapshot(uid),
      sellerSnapshot: getUserSnapshot(listing.sellerId)
    };
  }

  function buyMarketListing(buyerId, listingId, options = {}) {
    const uid = String(buyerId || "").trim();
    const buyerRec = ensureUser(uid);
    if (!buyerRec) return { ok: false, code: "INVALID_USER", message: "无效的买家账号" };

    const idx = marketListings.findIndex((l) => l.listingId === String(listingId || ""));
    if (idx === -1) {
      return { ok: false, code: "LISTING_NOT_FOUND", message: "手慢了，该皮肤刚被其他同学买走或下架！" };
    }
    const listing = marketListings[idx];
    if (listing.sellerId === uid) {
      return { ok: false, code: "CANNOT_BUY_OWN", message: "不能购买自己上架的皮肤，如需取回请点击「下架取回」" };
    }
    if (buyerRec.inventory.length >= MAX_INVENTORY_ITEMS_PER_USER) {
      return { ok: false, code: "INVENTORY_FULL", message: `你的仓库已满（上限 ${MAX_INVENTORY_ITEMS_PER_USER} 件），请先回收闲置皮肤` };
    }

    const unlimited = !!isUnlimitedUser(uid);
    const buyerCost = unlimited ? 0 : listing.price;
    if (!unlimited && buyerRec.points < buyerCost) {
      return {
        ok: false,
        code: "INSUFFICIENT_POINTS",
        message: `积分不足：购买需要 ${listing.price} 积分（当前 ${buyerRec.points} 积分）`
      };
    }

    const sellerRec = ensureUser(listing.sellerId);
    if (!sellerRec) {
      return { ok: false, code: "SELLER_NOT_FOUND", message: "卖家账号不存在" };
    }

    marketListings.splice(idx, 1);
    if (!unlimited) {
      buyerRec.points -= buyerCost;
    }
    sellerRec.points += listing.price;

    const purchasedItem = {
      ...listing.item,
      obtainedAt: Date.now(),
      source: "market"
    };
    buyerRec.inventory.unshift(purchasedItem);

    const buyerName = String(options.buyerName || "").trim().slice(0, 32) || uid;
    const tradeRecord = {
      tradeId: makeId("trd"),
      listingId: listing.listingId,
      sellerId: listing.sellerId,
      sellerName: listing.sellerName || listing.sellerId,
      buyerId: uid,
      buyerName,
      price: listing.price,
      soldAt: Date.now(),
      item: { ...listing.item }
    };
    marketHistory.unshift(tradeRecord);
    if (marketHistory.length > MAX_MARKET_HISTORY) {
      marketHistory.length = MAX_MARKET_HISTORY;
    }

    scheduleFlush();

    return {
      ok: true,
      listing: { ...listing, item: { ...listing.item } },
      purchasedItem,
      trade: tradeRecord,
      buyerCost,
      sellerGain: listing.price,
      sellerId: listing.sellerId,
      buyerSnapshot: getUserSnapshot(uid),
      sellerSnapshot: getUserSnapshot(listing.sellerId)
    };
  }

  function getMarketSnapshot(viewerUserId = "", options = {}) {
    const uid = String(viewerUserId || "").trim();
    const resolveName = typeof options.resolveUserName === "function" ? options.resolveUserName : null;
    const mapListing = (l) => ({
      ...l,
      sellerName: (resolveName && resolveName(l.sellerId)) || l.sellerName || l.sellerId,
      isMine: Boolean(uid && l.sellerId === uid),
      item: { ...l.item }
    });
    const listings = marketListings.map(mapListing);
    const myListings = uid ? listings.filter((l) => l.sellerId === uid) : [];
    const recentTrades = marketHistory.slice(0, 30).map((t) => ({
      ...t,
      sellerName: (resolveName && resolveName(t.sellerId)) || t.sellerName || t.sellerId,
      buyerName: (resolveName && resolveName(t.buyerId)) || t.buyerName || t.buyerId,
      item: { ...t.item }
    }));
    return {
      listings,
      myListings,
      recentTrades,
      stats: {
        totalCount: listings.length,
        myCount: myListings.length,
        maxPerUser: MAX_MARKET_LISTINGS_PER_USER,
        minPrice: MIN_MARKET_PRICE,
        maxPrice: MAX_MARKET_PRICE
      }
    };
  }

  function grantTaskReward(userId, reward = {}) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
    const pts = Math.max(0, Math.min(10000, Math.floor(Number(reward.points) || 0)));
    const keys = Math.max(0, Math.min(20, Math.floor(Number(reward.keys) || 0)));
    const caseId = String(reward.caseId || "").trim();
    const validCase = caseId && SHARED.CASES[caseId] ? caseId : "";

    rec.points += pts;
    rec.keys += keys;
    if (validCase) {
      rec.cases[validCase] = (rec.cases[validCase] || 0) + 1;
    }
    scheduleFlush();
    return {
      ok: true,
      pointsAwarded: pts,
      keysAwarded: keys,
      caseId: validCase,
      snapshot: getUserSnapshot(userId)
    };
  }

  function ensurePveDailyState(rec, dateKey) {
    const todayKey = String(dateKey || getLocalDateKey());
    if (!rec.pveDaily || rec.pveDaily.dateKey !== todayKey) {
      rec.pveDaily = {
        dateKey: todayKey,
        pointsEarned: 0,
        firstClearAwarded: false
      };
    }
    return rec.pveDaily;
  }

  function hasClearedPveToday(userId, dateKey) {
    const rec = ensureUser(userId);
    if (!rec) return false;
    const daily = ensurePveDailyState(rec, dateKey);
    return !!daily.firstClearAwarded;
  }

  function grantPveReward(userId, amount, options = {}) {
    const rec = ensureUser(userId);
    if (!rec) return { ok: false, code: "INVALID_USER", message: "无效的用户账号", pointsAwarded: 0 };
    const daily = ensurePveDailyState(rec, options.dateKey);
    const rawCap = options.dailyCap !== undefined ? Number(options.dailyCap) : Number(config.pveDailyCap ?? DEFAULT_PVE_DAILY_CAP);
    const dailyCap = Number.isFinite(rawCap) && rawCap >= 0 ? Math.floor(rawCap) : DEFAULT_PVE_DAILY_CAP;
    const requested = Math.max(0, Math.floor(Number(amount) || 0));

    let awarded = requested;
    if (dailyCap > 0) {
      const remaining = Math.max(0, dailyCap - daily.pointsEarned);
      awarded = Math.min(requested, remaining);
    }

    if (awarded > 0) {
      rec.points += awarded;
      daily.pointsEarned += awarded;
    }
    if (options.markFirstClear && !daily.firstClearAwarded) {
      daily.firstClearAwarded = true;
    }
    scheduleFlush();
    return {
      ok: true,
      requested,
      pointsAwarded: awarded,
      dailyEarned: daily.pointsEarned,
      dailyCap,
      capped: dailyCap > 0 && awarded < requested,
      firstClearAwarded: daily.firstClearAwarded,
      snapshot: getUserSnapshot(userId)
    };
  }

  return {
    loadInitialState,
    flushSync,
    ensureUser,
    getUserSnapshot,
    getAdminSummaries,
    getConfig,
    updateConfig,
    grantClassDrop,
    grantFixedDrop,
    adjustPoints,
    exchangePoints,
    claimDrops,
    spendPoints,
    buyKeys,
    buyCases,
    setCaseCounts,
    openCase,
    equipItem,
    recycleItems,
    fuseSkins,
    getItemById,
    resolveAuthorizedLoadout,
    incrementStatTrak,
    getShowcase,
    deleteUserEconomy,
    listMarketItem,
    updateMarketListingPrice,
    cancelMarketListing,
    buyMarketListing,
    getMarketSnapshot,
    grantTaskReward,
    hasClearedPveToday,
    grantPveReward
  };
}

module.exports = {
  DEFAULT_KEY_PRICE_POINTS,
  DEFAULT_CASE_PRICE_POINTS,
  SOFT_PITY_THRESHOLD,
  MIN_MARKET_PRICE,
  MAX_MARKET_PRICE,
  MAX_MARKET_LISTINGS_PER_USER,
  createEconomyStore
};
