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
      const clean = sanitizeProfilePayload(rawProfile);
      if (!clean) return null;
      profiles.set(uid, clean);
      scheduleFlush();
      return JSON.parse(JSON.stringify(clean));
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
