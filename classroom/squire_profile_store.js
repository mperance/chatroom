"use strict";

const fs = require("fs");
const path = require("path");

const MAX_GOLD = 999999999;
const MAX_RARE = 9999999;

const BUILDING_CAPS = {
  barracks_knight: 10,
  barracks_archer: 10,
  barracks_lancer: 10,
  barracks_mage: 10,
  barracks_priest: 10,
  hospital: 10,
  cart_station: 10,
  blacksmith: 15,
  alchemy: 15,
  mint: 15,
  farm_n1: 10,
  farm_n2: 10,
  farm_s1: 10,
  farm_s2: 10,
  catapult_n: 10,
  catapult_s: 10
};

const VALID_JOBS = new Set(["squire", "knight", "archer", "lancer", "mage", "priest"]);

const TECH_CAPS = {
  root_decree: 1,
  auto_train: 1,
  train_speed_1: 5,
  dummy_col_2: 1,
  march_speed: 5,
  dummy_col_3: 1,
  train_speed_2: 5,
  dummy_col_4: 1,
  dummy_col_5: 1,
  sharp_blades: 8,
  charge_banner: 5,
  kill_promotion: 5,
  iron_will: 8,
  royal_oath: 5,
  elem_affinity: 5,
  elem_melt: 5,
  elem_overload: 5,
  elem_swirl: 5,
  elem_storm: 5,
  coin_magnet: 6,
  click_crit: 6,
  gem_finder: 5,
  loot_fountain: 5,
  extra_carts: 4,
  cart_wheels: 5,
  cart_cargo: 5,
  hospital_beds: 6,
  hospital_fervor: 5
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

function createDefaultProfile() {
  const buildings = {};
  for (const k of Object.keys(BUILDING_CAPS)) buildings[k] = 0;
  buildings.cart_station = 1;

  const tech = {};
  for (const k of Object.keys(TECH_CAPS)) tech[k] = 0;
  tech.root_decree = 1;

  return {
    version: 2,
    gold: 40,
    ruby: 0,
    magicStone: 0,
    capturedCamps: 0,
    prestige: 0,
    campKilled: {},
    campBossHp: {},
    wallLevel: 0,
    wallHp: 0,
    wallGarrison: [],
    raidProgress: 0,
    castleHp: 1800,
    buildings,
    tech,
    letterSeen: {
      intro: false,
      region1: false,
      region2: false,
      region3: false,
      king_rescued: false
    },
    stats: {
      totalTrained: 0,
      totalWaves: 0,
      totalKills: 0,
      coinsClicked: 0,
      reactionsTriggered: 0,
      bossKills: 0,
      raidsRepelled: 0,
      gameOvers: 0
    },
    updatedAt: Date.now()
  };
}

function sanitizeProfilePayload(raw) {
  if (!raw || typeof raw !== "object") return null;
  // Auto-upgrade legacy v1 saves cleanly to v2 default structure while keeping resources
  if (Number(raw.version) < 2 && !raw.buildings && !raw.tech) {
    const fresh = createDefaultProfile();
    fresh.gold = clampInt(raw.gold, 40, MAX_GOLD, 40);
    fresh.ruby = clampInt(raw.ruby, 0, MAX_RARE, 0);
    fresh.magicStone = clampInt(raw.magicStone, 0, MAX_RARE, 0);
    return fresh;
  }

  const gold = clampInt(raw.gold, 0, MAX_GOLD, 40);
  const ruby = clampInt(raw.ruby, 0, MAX_RARE, 0);
  const magicStone = clampInt(raw.magicStone, 0, MAX_RARE, 0);
  const capturedCamps = clampInt(raw.capturedCamps, 0, 12, 0);
  const prestige = clampInt(raw.prestige, 0, 99, 0);

  const rawCampKilled = raw.campKilled && typeof raw.campKilled === "object" ? raw.campKilled : {};
  const campKilled = {};
  for (let i = capturedCamps; i < 12; i++) {
    const arr = rawCampKilled[String(i)];
    if (Array.isArray(arr) && arr.length > 0) {
      const uniq = Array.from(new Set(arr.map((n) => clampInt(n, 0, 60, -1)).filter((n) => n >= 0)));
      if (uniq.length > 0) campKilled[String(i)] = uniq;
    }
  }

  const rawCampBossHp = raw.campBossHp && typeof raw.campBossHp === "object" ? raw.campBossHp : {};
  const campBossHp = {};
  for (let i = capturedCamps; i < 12; i++) {
    const hp = clampInt(rawCampBossHp[String(i)], 0, 999999999, 0);
    if (hp > 0) campBossHp[String(i)] = hp;
  }

  const wallLevel = clampInt(raw.wallLevel, 0, 10, capturedCamps >= 3 ? 1 : 0);
  const wallHp = clampInt(raw.wallHp, 0, 9999999, wallLevel > 0 ? Math.round(1600 * Math.pow(1.48, wallLevel - 1)) : 0);
  const rawGarr = Array.isArray(raw.wallGarrison) ? raw.wallGarrison : [];
  const wallGarrison = rawGarr.map((j) => String(j || "")).filter((j) => VALID_JOBS.has(j)).slice(0, 3);
  const raidProgress = Math.max(0, Math.min(100, Number.isFinite(Number(raw.raidProgress)) ? Number(raw.raidProgress) : 0));
  const castleHp = clampInt(raw.castleHp, 1, 9999999, 1800);

  const rawB = raw.buildings && typeof raw.buildings === "object" ? raw.buildings : {};
  const buildings = {};
  for (const [k, cap] of Object.entries(BUILDING_CAPS)) {
    const minVal = k === "cart_station" ? 1 : 0;
    buildings[k] = clampInt(rawB[k], minVal, cap, minVal);
  }

  const rawT = raw.tech && typeof raw.tech === "object" ? raw.tech : {};
  const tech = {};
  for (const [k, cap] of Object.entries(TECH_CAPS)) {
    const minVal = k === "root_decree" ? 1 : 0;
    tech[k] = clampInt(rawT[k], minVal, cap, minVal);
  }

  const rawLetter = raw.letterSeen && typeof raw.letterSeen === "object" ? raw.letterSeen : {};
  const letterSeen = {
    intro: !!rawLetter.intro,
    region1: !!rawLetter.region1,
    region2: !!rawLetter.region2,
    region3: !!rawLetter.region3,
    king_rescued: !!rawLetter.king_rescued
  };

  const rawStats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
  const stats = {
    totalTrained: clampInt(rawStats.totalTrained, 0, 99999999, 0),
    totalWaves: clampInt(rawStats.totalWaves, 0, 9999999, 0),
    totalKills: clampInt(rawStats.totalKills, 0, 99999999, 0),
    coinsClicked: clampInt(rawStats.coinsClicked, 0, 99999999, 0),
    reactionsTriggered: clampInt(rawStats.reactionsTriggered, 0, 99999999, 0),
    bossKills: clampInt(rawStats.bossKills, 0, 9999999, 0),
    raidsRepelled: clampInt(rawStats.raidsRepelled, 0, 9999999, 0),
    gameOvers: clampInt(rawStats.gameOvers, 0, 9999999, 0)
  };

  return {
    version: 2,
    gold,
    ruby,
    magicStone,
    capturedCamps,
    prestige,
    campKilled,
    campBossHp,
    wallLevel,
    wallHp,
    wallGarrison,
    raidProgress,
    castleHp,
    buildings,
    tech,
    letterSeen,
    stats,
    updatedAt: Date.now()
  };
}

/**
 * Persistent cloud save store for 《再派见习骑士来！》 2.5D HD-2D edition (standalone progression, no CS points).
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
      version: 2,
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
      const clean = sanitizeProfilePayload(rawProfile);
      if (!clean) return null;
      profiles.set(uid, clean);
      scheduleFlush();
      return JSON.parse(JSON.stringify(clean));
    },
    resetProfile(userId) {
      const uid = String(userId || "").trim();
      if (!uid) return null;
      const fresh = createDefaultProfile();
      profiles.set(uid, fresh);
      scheduleFlush();
      return JSON.parse(JSON.stringify(fresh));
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
