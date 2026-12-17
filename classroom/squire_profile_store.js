"use strict";

const fs = require("fs");
const path = require("path");

const MAX_GOLD = 999999;
const MAX_RARE = 99999;

const UPGRADE_CAPS = {
  trainSpeed: 25,
  instructor: 15,
  unlockKnight: 10,
  unlockArcher: 10,
  unlockLancer: 10,
  unlockMage: 10,
  unlockPriest: 10,
  cartLevel: 15,
  hospitalLevel: 15,
  attackLevel: 25,
  elementLevel: 20
};

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[SquireProfileStore Warn] 读取存档失败 (${path.basename(filePath)}):`, err.message);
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

function sanitizeMilestones(rawList) {
  if (!Array.isArray(rawList)) return [];
  const set = new Set();
  for (const item of rawList) {
    const s = String(item || "").trim();
    const m = /^([12]):([1-5])$/.exec(s);
    if (m) set.add(`${m[1]}:${m[2]}`);
  }
  return Array.from(set).sort();
}

function createDefaultProfile(existingMilestones = []) {
  return {
    version: 1,
    gold: 60,
    ruby: 0,
    magicStone: 0,
    stageId: 1,
    unlockedStage: 1,
    stageBestTier: { "1": 0, "2": 0 },
    letterSeen: { intro: false, forest_clear: false, coast_clear: false },
    upgrades: {
      trainSpeed: 0,
      instructor: 0,
      unlockKnight: 0,
      unlockArcher: 0,
      unlockLancer: 0,
      unlockMage: 0,
      unlockPriest: 0,
      cartLevel: 0,
      hospitalLevel: 0,
      attackLevel: 0,
      elementLevel: 0
    },
    stats: {
      totalTrained: 0,
      totalKills: 0,
      bossKills: 0,
      reactionsTriggered: 0,
      chatSpawns: 0
    },
    csRewardedMilestones: sanitizeMilestones(existingMilestones),
    updatedAt: Date.now()
  };
}

function sanitizeProfilePayload(raw) {
  if (!raw || typeof raw !== "object") return null;

  const gold = clampInt(raw.gold, 0, MAX_GOLD, 60);
  const ruby = clampInt(raw.ruby, 0, MAX_RARE, 0);
  const magicStone = clampInt(raw.magicStone, 0, MAX_RARE, 0);

  const rawBest = raw.stageBestTier && typeof raw.stageBestTier === "object" ? raw.stageBestTier : {};
  const best1 = clampInt(rawBest["1"] ?? rawBest[1], 0, 5, 0);
  const best2 = clampInt(rawBest["2"] ?? rawBest[2], 0, 5, 0);

  const unlockedStage = clampInt(
    Math.max(Number(raw.unlockedStage) || 1, best1 >= 1 ? 2 : 1),
    1,
    2,
    1
  );
  const stageId = clampInt(raw.stageId, 1, unlockedStage, 1);

  const rawLetter = raw.letterSeen && typeof raw.letterSeen === "object" ? raw.letterSeen : {};
  const letterSeen = {
    intro: !!rawLetter.intro,
    forest_clear: !!rawLetter.forest_clear,
    coast_clear: !!rawLetter.coast_clear
  };

  const rawUp = raw.upgrades && typeof raw.upgrades === "object" ? raw.upgrades : {};
  const upgrades = {};
  for (const [key, cap] of Object.entries(UPGRADE_CAPS)) {
    upgrades[key] = clampInt(rawUp[key], 0, cap, 0);
  }

  const rawStats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
  const stats = {
    totalTrained: clampInt(rawStats.totalTrained, 0, 9999999, 0),
    totalKills: clampInt(rawStats.totalKills, 0, 9999999, 0),
    bossKills: clampInt(rawStats.bossKills, 0, 999999, 0),
    reactionsTriggered: clampInt(rawStats.reactionsTriggered, 0, 9999999, 0),
    chatSpawns: clampInt(rawStats.chatSpawns, 0, 9999999, 0)
  };

  return {
    version: 1,
    gold,
    ruby,
    magicStone,
    stageId,
    unlockedStage,
    stageBestTier: { "1": best1, "2": best2 },
    letterSeen,
    upgrades,
    stats,
    csRewardedMilestones: sanitizeMilestones(raw.csRewardedMilestones),
    updatedAt: Date.now()
  };
}

/**
 * Persistent profile store for 《再派见习骑士来！》 keyed by classroom userId.
 */
function createSquireProfileStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const filePath = path.join(dataDir, "squire_profiles.json");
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

      // csRewardedMilestones 仅由服务端发奖接口维护，绝不允许前端覆盖篡改
      clean.csRewardedMilestones = existing ? sanitizeMilestones(existing.csRewardedMilestones) : [];
      if (existing) {
        if (existing.unlockedStage > clean.unlockedStage) {
          clean.unlockedStage = existing.unlockedStage;
        }
        clean.stageBestTier["1"] = Math.max(clean.stageBestTier["1"], existing.stageBestTier?.["1"] || 0);
        clean.stageBestTier["2"] = Math.max(clean.stageBestTier["2"], existing.stageBestTier?.["2"] || 0);
        // 防前端控制台伪造海量金币套利：单次同步上浮上限 +2500，红宝石/魔石上限 +150
        const maxGold = Math.min(MAX_GOLD, (Number(existing.gold) || 0) + 2500);
        const maxRuby = Math.min(MAX_RARE, (Number(existing.ruby) || 0) + 150);
        const maxStone = Math.min(MAX_RARE, (Number(existing.magicStone) || 0) + 150);
        if (clean.gold > maxGold) clean.gold = maxGold;
        if (clean.ruby > maxRuby) clean.ruby = maxRuby;
        if (clean.magicStone > maxStone) clean.magicStone = maxStone;
      } else {
        if (clean.gold > 1200) clean.gold = 1200;
        if (clean.ruby > 60) clean.ruby = 60;
        if (clean.magicStone > 60) clean.magicStone = 60;
      }

      profiles.set(uid, clean);
      scheduleFlush();
      return JSON.parse(JSON.stringify(clean));
    },
    resetProfile(userId) {
      const uid = String(userId || "").trim();
      if (!uid) return null;
      const existing = profiles.get(uid);
      // 重置游戏进度但严格保留已发过的 CS 武器库首通奖励记录，防止重置刷积分
      const fresh = createDefaultProfile(existing ? existing.csRewardedMilestones : []);
      profiles.set(uid, fresh);
      scheduleFlush();
      return JSON.parse(JSON.stringify(fresh));
    },
    adjustGoldAtomic(userId, deltaRaw) {
      const uid = String(userId || "").trim();
      if (!uid) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
      const delta = Math.trunc(Number(deltaRaw));
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 100000) {
        return { ok: false, code: "INVALID_AMOUNT", message: "兑换金币数量无效" };
      }
      let cur = profiles.get(uid);
      if (!cur) {
        cur = createDefaultProfile();
        profiles.set(uid, cur);
      }
      if (delta < 0 && cur.gold < -delta) {
        return {
          ok: false,
          code: "INSUFFICIENT_GOLD",
          message: `骑士金币不足（当前 ${cur.gold} 金币，需要 ${-delta} 金币）`
        };
      }
      if (delta > 0 && cur.gold + delta > MAX_GOLD) {
        return { ok: false, code: "GOLD_LIMIT", message: "骑士金币已达上限（999,999）" };
      }
      cur.gold += delta;
      cur.updatedAt = Date.now();
      scheduleFlush();
      return {
        ok: true,
        gold: cur.gold,
        profile: JSON.parse(JSON.stringify(cur))
      };
    },
    claimMilestoneCsReward(userId, stageIdRaw, tierRaw) {
      const uid = String(userId || "").trim();
      const stageId = Math.floor(Number(stageIdRaw));
      const tier = Math.floor(Number(tierRaw || 1));
      if (!uid) return { ok: false, code: "INVALID_USER", message: "无效的用户账号" };
      if (stageId !== 1 && stageId !== 2) {
        return { ok: false, code: "INVALID_STAGE", message: "无效的关卡编号（1=迷雾森林，2=海盗海岸）" };
      }
      if (!Number.isFinite(tier) || tier < 1 || tier > 5) {
        return { ok: false, code: "INVALID_TIER", message: "无效的远征星级（1~5）" };
      }

      let cur = profiles.get(uid);
      if (!cur) {
        cur = createDefaultProfile();
        profiles.set(uid, cur);
      }

      const key = `${stageId}:${tier}`;
      const rewarded = new Set(sanitizeMilestones(cur.csRewardedMilestones));
      if (rewarded.has(key)) {
        return {
          ok: true,
          alreadyRewarded: true,
          milestone: key,
          csRewardedMilestones: Array.from(rewarded).sort()
        };
      }

      const best1 = Number(cur.stageBestTier?.["1"]) || 0;
      const best2 = Number(cur.stageBestTier?.["2"]) || 0;
      if (stageId === 1 && tier > best1 + 1) {
        return {
          ok: false,
          code: "STAGE_LOCKED",
          message: `请先通关迷雾森林 ${best1 + 1}★ Boss 后再领取 ${tier}★ 奖励`
        };
      }
      if (stageId === 2) {
        if (cur.unlockedStage < 2 && best1 < 1) {
          return {
            ok: false,
            code: "STAGE_LOCKED",
            message: "请先通关第 1 关【迷雾森林】解锁海盗海岸后再领取奖励"
          };
        }
        if (tier > best2 + 1) {
          return {
            ok: false,
            code: "STAGE_LOCKED",
            message: `请先通关海盗海岸 ${best2 + 1}★ Boss 后再领取 ${tier}★ 奖励`
          };
        }
      }

      rewarded.add(key);
      cur.csRewardedMilestones = Array.from(rewarded).sort();
      cur.stageBestTier[String(stageId)] = Math.max(Number(cur.stageBestTier[String(stageId)]) || 0, tier);
      if (stageId === 1 && tier >= 1) {
        cur.unlockedStage = 2;
      }
      cur.updatedAt = Date.now();
      scheduleFlush();
      return {
        ok: true,
        alreadyRewarded: false,
        milestone: key,
        csRewardedMilestones: cur.csRewardedMilestones.slice(),
        profile: JSON.parse(JSON.stringify(cur))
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
  createSquireProfileStore,
  createDefaultProfile,
  sanitizeProfilePayload
};
