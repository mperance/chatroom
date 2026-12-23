"use strict";

const fs = require("fs");
const path = require("path");

const VALID_PLANTS = new Set([
  "SunFlower", "Peashooter", "CherryBomb", "WallNut", "PotatoMine",
  "SnowPea", "Chomper", "Repeater", "PuffShroom", "SunShroom",
  "FumeShroom", "HypnoShroom", "ScaredyShroom", "IceShroom", "DoomShroom",
  "LilyPad", "Squash", "Threepeater", "TangleKelp", "Jalapeno",
  "Spikeweed", "Torchwood", "TallNut", "SeaShroom", "Cactus",
  "Blover", "SplitPea", "Starfruit", "PumpkinHead", "CabbagePult",
  "FlowerPot", "KernelPult", "CoffeeBean", "Garlic", "MelonPult",
  "GatlingPea", "TwinSunflower", "GloomShroom", "Cattail", "Spikerock"
]);

const DEFAULT_DECKS = {
  roof: ["FlowerPot", "SunFlower", "CabbagePult", "KernelPult", "SunShroom", "PuffShroom", "CoffeeBean", "WallNut"],
  lawn: ["SunFlower", "Peashooter", "SnowPea", "WallNut", "SunShroom", "PuffShroom", "FumeShroom", "CoffeeBean"],
  pool: ["LilyPad", "SunFlower", "Repeater", "TangleKelp", "SeaShroom", "SunShroom", "CoffeeBean", "CherryBomb"]
};

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[PvzProfileStore Warn] 读取存档失败 (${path.basename(filePath)}):`, err.message);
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

function sanitizeStageLabel(val) {
  const str = String(val || "").trim().slice(0, 24);
  if (!str) return "1-1";
  return str.replace(/[\r\n\t<>]/g, "") || "1-1";
}

function sanitizeDeck(arr, fallback) {
  if (!Array.isArray(arr) || arr.length !== 8) return [...fallback];
  const out = [];
  const seen = new Set();
  for (const rawId of arr) {
    const id = String(rawId || "").trim();
    if (!VALID_PLANTS.has(id) || seen.has(id)) return [...fallback];
    seen.add(id);
    out.push(id);
  }
  return out;
}

function createDefaultProfile() {
  return {
    version: 1,
    bestWave: 0,
    bestStage: "1-1",
    bestKills: 0,
    totalKills: 0,
    totalRuns: 0,
    totalSwitches: 0,
    totalCoffee: 0,
    preferredDecks: {
      roof: [...DEFAULT_DECKS.roof],
      lawn: [...DEFAULT_DECKS.lawn],
      pool: [...DEFAULT_DECKS.pool]
    },
    updatedAt: Date.now()
  };
}

function sanitizeProfilePayload(raw, prev = null) {
  if (!raw || typeof raw !== "object") return null;
  const base = prev || createDefaultProfile();
  const bestWave = clampInt(raw.bestWave, 0, 9999, base.bestWave);
  const incomingStage = sanitizeStageLabel(raw.bestStage || base.bestStage);
  const bestStage = bestWave > base.bestWave
    ? incomingStage
    : (bestWave === base.bestWave && raw.bestStage ? incomingStage : base.bestStage);
  const bestKills = Math.max(base.bestKills, clampInt(raw.bestKills, 0, 9999999, 0));
  const totalKills = Math.max(base.totalKills, clampInt(raw.totalKills, 0, 99999999, base.totalKills));
  const totalRuns = Math.max(base.totalRuns, clampInt(raw.totalRuns, 0, 999999, base.totalRuns));
  const totalSwitches = Math.max(base.totalSwitches, clampInt(raw.totalSwitches, 0, 999999, base.totalSwitches));
  const totalCoffee = Math.max(base.totalCoffee, clampInt(raw.totalCoffee, 0, 999999, base.totalCoffee));

  const rawDecks = raw.preferredDecks && typeof raw.preferredDecks === "object"
    ? raw.preferredDecks
    : base.preferredDecks;
  const preferredDecks = {
    roof: sanitizeDeck(rawDecks.roof, base.preferredDecks.roof || DEFAULT_DECKS.roof),
    lawn: sanitizeDeck(rawDecks.lawn, base.preferredDecks.lawn || DEFAULT_DECKS.lawn),
    pool: sanitizeDeck(rawDecks.pool, base.preferredDecks.pool || DEFAULT_DECKS.pool)
  };

  return {
    version: 1,
    bestWave: Math.max(base.bestWave, bestWave),
    bestStage,
    bestKills,
    totalKills,
    totalRuns,
    totalSwitches,
    totalCoffee,
    preferredDecks,
    updatedAt: Date.now()
  };
}

/**
 * Persistent cloud profile store for 《三界昼夜防线》(Tri-Realm Day-Night Siege).
 * Stores per-student best records & preferred 3-map decks; no CS points linkage.
 */
function createPvzProfileStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const filePath = path.join(dataDir, "pvz_profiles.json");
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
      const prev = profiles.get(uid) || null;
      const clean = sanitizeProfilePayload(rawProfile, prev);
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
  createPvzProfileStore,
  createDefaultProfile,
  sanitizeProfilePayload,
  DEFAULT_DECKS
};
