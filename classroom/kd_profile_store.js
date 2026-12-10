"use strict";

const fs = require("fs");
const path = require("path");

const MAX_COLLECTION_KEYS = 260;
const MAX_DECK_SIZE = 15;
const MAX_PACK_KEYS = 32;
const MAX_COPIES_PER_CARD = 2;

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[KdProfileStore Warn] 读取存档失败 (${path.basename(filePath)}):`, err.message);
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

function clampInt(val, min, max, fallback) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeCardKey(k) {
  const s = String(k || "").trim();
  return /^[A-Za-z0-9_-]{1,48}$/.test(s) ? s : "";
}

function sanitizeRewardedStages(rawList) {
  if (!Array.isArray(rawList)) return [];
  const set = new Set();
  for (const item of rawList) {
    const sid = Math.floor(Number(item));
    if (Number.isFinite(sid) && sid >= 1 && sid <= 100) set.add(sid);
  }
  return Array.from(set).sort((a, b) => a - b);
}

function sanitizeProfilePayload(raw) {
  if (!raw || typeof raw !== "object") return null;

  const coins = clampInt(raw.coins, 0, 999999, 320);

  const collection = {};
  if (raw.collection && typeof raw.collection === "object") {
    const keys = Object.keys(raw.collection).slice(0, MAX_COLLECTION_KEYS);
    for (const rawKey of keys) {
      const cid = sanitizeCardKey(rawKey);
      if (!cid) continue;
      const cnt = clampInt(raw.collection[rawKey], 0, MAX_COPIES_PER_CARD, 0);
      if (cnt > 0) collection[cid] = cnt;
    }
  }

  const deck = [];
  if (Array.isArray(raw.deck)) {
    for (const item of raw.deck) {
      if (deck.length >= MAX_DECK_SIZE) break;
      const cid = sanitizeCardKey(item);
      if (cid) deck.push(cid);
    }
  }

  const ownedPacks = {};
  if (raw.ownedPacks && typeof raw.ownedPacks === "object") {
    const keys = Object.keys(raw.ownedPacks).slice(0, MAX_PACK_KEYS);
    for (const rawKey of keys) {
      const pid = sanitizeCardKey(rawKey);
      if (!pid) continue;
      const cnt = clampInt(raw.ownedPacks[rawKey], 0, 999, 0);
      if (cnt > 0) ownedPacks[pid] = cnt;
    }
  }

  const stars = {};
  const rawCamp = raw.campaign && typeof raw.campaign === "object" ? raw.campaign : {};
  if (rawCamp.stars && typeof rawCamp.stars === "object") {
    for (const k of Object.keys(rawCamp.stars)) {
      const sid = Math.floor(Number(k));
      const sv = Math.floor(Number(rawCamp.stars[k]));
      if (sid >= 1 && sid <= 100 && sv >= 1 && sv <= 3) {
        stars[String(sid)] = sv;
      }
    }
  }
  const maxCleared = Object.keys(stars).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
  const highestUnlocked = clampInt(
    Math.max(Number(rawCamp.highestUnlocked) || 1, Math.min(100, maxCleared + 1)),
    1,
    100,
    1
  );

  const rawStats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
  return {
    version: 4,
    coins,
    collection,
    deck,
    ownedPacks,
    ritualGiftGranted: !!raw.ritualGiftGranted,
    dailyClaimedDate: typeof raw.dailyClaimedDate === "string" ? raw.dailyClaimedDate.slice(0, 16) : "",
    campaign: {
      highestUnlocked,
      stars
    },
    stats: {
      wins: clampInt(rawStats.wins, 0, 99999, 0),
      losses: clampInt(rawStats.losses, 0, 99999, 0),
      packsOpened: clampInt(rawStats.packsOpened, 0, 99999, 0),
      totalCorrect: clampInt(rawStats.totalCorrect, 0, 999999, 0),
      fastAnswers: clampInt(rawStats.fastAnswers, 0, 999999, 0)
    },
    csRewardedStages: sanitizeRewardedStages(raw.csRewardedStages),
    updatedAt: Date.now()
  };
}

/**
 * Create the persistent Knowledge Duel profile store keyed by classroom userId.
 */
function createKdProfileStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const filePath = path.join(dataDir, "knowledge_duel_profiles.json");
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 120));

  const profiles = new Map();
  let dirty = false;
  let flushTimer = null;

  function load() {
    const parsed = readJsonSafe(filePath);
    if (!parsed || typeof parsed !== "object") return;
    const usersObj = parsed.users && typeof parsed.users === "object" ? parsed.users : parsed;
    for (const [uid, rawProf] of Object.entries(usersObj)) {
      if (!uid || typeof rawProf !== "object") continue;
      const clean = sanitizeProfilePayload(rawProf);
      if (clean) {
        if (Number.isFinite(Number(rawProf.updatedAt))) clean.updatedAt = Number(rawProf.updatedAt);
        profiles.set(String(uid), clean);
      }
    }
  }

  function flushSync() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!dirty) return;
    const users = {};
    for (const [uid, prof] of profiles.entries()) {
      users[uid] = prof;
    }
    atomicWriteJson(filePath, {
      version: 1,
      updatedAt: Date.now(),
      users
    });
    dirty = false;
  }

  function scheduleFlush() {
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

  load();

  return {
    getProfile(userId) {
      const uid = String(userId || "").trim();
      if (!uid) return null;
      const hit = profiles.get(uid);
      return hit ? JSON.parse(JSON.stringify(hit)) : null;
    },
    saveProfile(userId, rawProfile) {
      const uid = String(userId || "").trim();
      if (!uid) return null;
      const existing = profiles.get(uid);
      const clean = sanitizeProfilePayload(rawProfile);
      if (!clean) return null;
      // csRewardedStages 仅由服务端发奖接口维护，绝不允许前端覆盖篡改
      clean.csRewardedStages = existing ? sanitizeRewardedStages(existing.csRewardedStages) : [];
      if (existing && existing.campaign && existing.campaign.highestUnlocked > clean.campaign.highestUnlocked) {
        clean.campaign.highestUnlocked = existing.campaign.highestUnlocked;
      }
      // 防前端控制台伪造海量金币套利：单次同步上浮上限 +600，首次新建上限 1200
      if (existing) {
        const maxAllowedCoins = Math.min(999999, (Number(existing.coins) || 0) + 600);
        if (clean.coins > maxAllowedCoins) clean.coins = maxAllowedCoins;
      } else if (clean.coins > 1200) {
        clean.coins = 1200;
      }
      profiles.set(uid, clean);
      scheduleFlush();
      return JSON.parse(JSON.stringify(clean));
    },
    adjustCoinsAtomic(userId, deltaRaw) {
      const uid = String(userId || "").trim();
      if (!uid) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
      const delta = Math.trunc(Number(deltaRaw));
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 100000) {
        return { ok: false, code: "INVALID_AMOUNT", message: "兑换金币数量无效" };
      }
      let cur = profiles.get(uid);
      if (!cur) {
        cur = sanitizeProfilePayload({ coins: 320, campaign: { highestUnlocked: 1, stars: {} }, stats: {} });
        profiles.set(uid, cur);
      }
      if (delta < 0 && cur.coins < -delta) {
        return { ok: false, code: "INSUFFICIENT_COINS", message: `知识大乱斗学分金币不足（当前 ${cur.coins} 金币，需要 ${-delta} 金币）` };
      }
      if (delta > 0 && cur.coins + delta > 999999) {
        return { ok: false, code: "COINS_LIMIT", message: "学分金币已达上限（999,999）" };
      }
      cur.coins += delta;
      cur.updatedAt = Date.now();
      scheduleFlush();
      return {
        ok: true,
        coins: cur.coins,
        profile: JSON.parse(JSON.stringify(cur))
      };
    },
    claimStageCsReward(userId, stageIdRaw, starsRaw) {
      const uid = String(userId || "").trim();
      const sid = Math.floor(Number(stageIdRaw));
      if (!uid) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
      if (!Number.isFinite(sid) || sid < 1 || sid > 100) {
        return { ok: false, code: "INVALID_STAGE", message: "无效的关卡编号（1~100）" };
      }

      let cur = profiles.get(uid);
      if (!cur) {
        cur = sanitizeProfilePayload({ coins: 320, campaign: { highestUnlocked: 1, stars: {} }, stats: {} });
        profiles.set(uid, cur);
      }

      const rewarded = new Set(sanitizeRewardedStages(cur.csRewardedStages));
      if (rewarded.has(sid)) {
        return { ok: true, alreadyRewarded: true, csRewardedStages: Array.from(rewarded).sort((a, b) => a - b) };
      }

      const maxAllowed = Math.max(1, Number(cur.campaign?.highestUnlocked) || 1);
      if (sid > maxAllowed) {
        return { ok: false, code: "STAGE_LOCKED", message: `请先通关第 ${maxAllowed} 关后再领取第 ${sid} 关奖励` };
      }

      rewarded.add(sid);
      cur.csRewardedStages = Array.from(rewarded).sort((a, b) => a - b);
      const clampedStars = clampInt(starsRaw, 1, 3, 1);
      cur.campaign.stars[String(sid)] = Math.max(Number(cur.campaign.stars[String(sid)]) || 0, clampedStars);
      if (sid + 1 > cur.campaign.highestUnlocked) {
        cur.campaign.highestUnlocked = Math.min(100, sid + 1);
      }
      cur.updatedAt = Date.now();
      scheduleFlush();
      return {
        ok: true,
        alreadyRewarded: false,
        csRewardedStages: cur.csRewardedStages.slice()
      };
    },
    deleteProfile(userId) {
      const uid = String(userId || "").trim();
      if (!uid || !profiles.has(uid)) return false;
      profiles.delete(uid);
      scheduleFlush();
      return true;
    },
    flushSync
  };
}

module.exports = {
  createKdProfileStore,
  sanitizeProfilePayload
};
