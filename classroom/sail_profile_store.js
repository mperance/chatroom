"use strict";

const fs = require("fs");
const path = require("path");

const MAX_PAYLOAD_BYTES = 200 * 1024;

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[SailProfileStore Warn] 读取存档失败 (${path.basename(filePath)}):`, err.message);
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

function sanitizeSailSavePayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (Number(raw.v) !== 2) return null;
  if (!raw.cargo || typeof raw.cargo !== "object") return null;
  let serialized;
  try {
    serialized = JSON.stringify(raw);
  } catch (_) {
    return null;
  }
  if (!serialized || Buffer.byteLength(serialized, "utf8") > MAX_PAYLOAD_BYTES) {
    return null;
  }
  const clone = JSON.parse(serialized);
  clone.v = 2;
  clone.gold = Math.max(0, Math.min(999999999, Math.round(Number(clone.gold) || 0)));
  clone.updatedAt = Date.now();
  return clone;
}

/**
 * Persistent per-student cloud save store for 《三角海行动 · 像素大航海》
 * (standalone progression, no CS points minted).
 */
function createSailProfileStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const filePath = path.join(dataDir, "sail_profiles.json");
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 150));

  const profiles = new Map();
  let dirty = false;
  let flushTimer = null;

  function load() {
    const parsed = readJsonSafe(filePath);
    if (!parsed || typeof parsed !== "object") return;
    const usersObj = parsed.users && typeof parsed.users === "object" ? parsed.users : parsed;
    for (const [uid, rawProf] of Object.entries(usersObj)) {
      if (!uid || typeof rawProf !== "object") continue;
      const clean = sanitizeSailSavePayload(rawProf);
      if (clean) profiles.set(String(uid), clean);
    }
  }

  function flushSync() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!dirty) return;
    dirty = false;
    const users = {};
    for (const [uid, prof] of profiles.entries()) {
      users[uid] = prof;
    }
    try {
      atomicWriteJson(filePath, { version: 1, updatedAt: Date.now(), users });
    } catch (err) {
      console.warn("[SailProfileStore Warn] 写入存档失败:", err.message);
    }
  }

  function scheduleFlush() {
    dirty = true;
    if (writeDebounceMs <= 0) {
      flushSync();
      return;
    }
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushSync();
    }, writeDebounceMs);
    if (typeof flushTimer.unref === "function") flushTimer.unref();
  }

  function getProfile(userId) {
    const uid = String(userId || "").trim();
    if (!uid) return null;
    const found = profiles.get(uid);
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }

  function saveProfile(userId, rawPayload) {
    const uid = String(userId || "").trim();
    if (!uid) return null;
    const clean = sanitizeSailSavePayload(rawPayload);
    if (!clean) return null;
    profiles.set(uid, clean);
    scheduleFlush();
    return JSON.parse(JSON.stringify(clean));
  }

  function resetProfile(userId) {
    const uid = String(userId || "").trim();
    if (!uid) return null;
    profiles.delete(uid);
    scheduleFlush();
    return null;
  }

  function deleteProfile(userId) {
    const uid = String(userId || "").trim();
    if (!uid) return;
    if (profiles.delete(uid)) scheduleFlush();
  }

  load();

  return {
    getProfile,
    saveProfile,
    resetProfile,
    deleteProfile,
    flushSync
  };
}

module.exports = {
  createSailProfileStore,
  sanitizeSailSavePayload
};
