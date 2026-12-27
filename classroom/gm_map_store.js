"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const Shared = require("./public/gun-mayhem-shared.js");

const MAX_TOTAL_MAPS = 200;
const MAX_MAPS_PER_STUDENT = 6;

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[GmMapStore Warn] 读取地图存档失败 (${path.basename(filePath)}):`, err.message);
    return null;
  }
}

function atomicWriteJson(filePath, obj) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

function createGmMapStore(options = {}) {
  const dataDir = options.dataDir || path.join(__dirname, "data");
  const filePath = path.join(dataDir, "gm_custom_maps.json");
  const maps = new Map(); // id -> record { id, authorId, authorName, createdAt, updatedAt, featured, playCount, likedBy: [], mapData }
  let dirty = false;
  let flushTimer = null;

  function scheduleFlush() {
    dirty = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushSync();
    }, 350);
  }

  function flushSync() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!dirty) return;
    dirty = false;
    try {
      atomicWriteJson(filePath, {
        version: 1,
        updatedAt: Date.now(),
        items: Array.from(maps.values())
      });
    } catch (err) {
      console.error("[GmMapStore Error] 写入失败:", err.message);
    }
  }

  function loadInitialState() {
    maps.clear();
    const saved = readJsonSafe(filePath);
    if (!saved || !Array.isArray(saved.items)) return;
    for (const item of saved.items) {
      if (!item || !item.id || !item.mapData) continue;
      const check = Shared.sanitizeCustomMap(item.mapData, { forceId: item.id });
      if (!check.ok || !check.map) continue;
      maps.set(item.id, {
        id: item.id,
        authorId: String(item.authorId || ""),
        authorName: String(item.authorName || "匿名同学").slice(0, 20),
        createdAt: Number(item.createdAt) || Date.now(),
        updatedAt: Number(item.updatedAt) || Date.now(),
        featured: Boolean(item.featured),
        playCount: Math.max(0, Number(item.playCount) || 0),
        likedBy: Array.isArray(item.likedBy) ? item.likedBy.map(String) : [],
        mapData: check.map
      });
    }
  }

  function toClientSummary(rec, viewerUserId = "") {
    const uid = String(viewerUserId || "");
    return {
      id: rec.id,
      name: rec.mapData.name,
      icon: rec.mapData.icon,
      badge: rec.mapData.badge,
      desc: rec.mapData.desc,
      bgId: rec.mapData.bgId,
      bgFile: rec.mapData.bgFile,
      bgThumb: rec.mapData.bgThumb,
      theme: rec.mapData.theme,
      authorId: rec.authorId,
      authorName: rec.authorName,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      featured: rec.featured,
      playCount: rec.playCount,
      likes: rec.likedBy.length,
      likedByMe: Boolean(uid && rec.likedBy.includes(uid)),
      stats: {
        platforms: rec.mapData.platforms.length,
        contraptions: rec.mapData.contraptions.length,
        portals: rec.mapData.portals.length,
        updrafts: rec.mapData.updrafts.length,
        props: rec.mapData.props.length
      },
      mapData: rec.mapData
    };
  }

  function listMaps(viewerUserId = "") {
    return Array.from(maps.values())
      .sort((a, b) =>
        Number(b.featured) - Number(a.featured) ||
        b.likedBy.length - a.likedBy.length ||
        b.updatedAt - a.updatedAt
      )
      .map((rec) => toClientSummary(rec, viewerUserId));
  }

  function getMapData(mapId) {
    const rec = maps.get(String(mapId || ""));
    return rec ? rec.mapData : null;
  }

  function recordPlay(mapId) {
    const rec = maps.get(String(mapId || ""));
    if (!rec) return;
    rec.playCount += 1;
    scheduleFlush();
  }

  function saveMap(account, payload = {}, options = {}) {
    if (!account || !account.userId) {
      return { ok: false, code: "UNAUTHORIZED", message: "请先登录后再发布自制地图" };
    }
    const isAdmin = Boolean(options.isAdmin);
    const editId = payload.id && maps.has(String(payload.id)) ? String(payload.id) : "";
    const existing = editId ? maps.get(editId) : null;

    if (existing && existing.authorId !== account.userId && !isAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "只能修改自己创作的地图（可先另存为新地图）" };
    }
    if (!existing) {
      if (maps.size >= MAX_TOTAL_MAPS) {
        return { ok: false, code: "GALLERY_FULL", message: "班级地图库已满，请联系老师清理旧地图" };
      }
      if (!isAdmin) {
        let ownCount = 0;
        maps.forEach((r) => { if (r.authorId === account.userId) ownCount += 1; });
        if (ownCount >= MAX_MAPS_PER_STUDENT) {
          return {
            ok: false,
            code: "MAP_LIMIT_REACHED",
            message: `每位同学最多发布 ${MAX_MAPS_PER_STUDENT} 张地图，可更新或删除已有地图后再发布`
          };
        }
      }
    }

    const newId = existing ? existing.id : `custom_${crypto.randomBytes(6).toString("hex")}`;
    const rawMap = payload.mapData && typeof payload.mapData === "object" ? payload.mapData : payload;
    const sanitized = Shared.sanitizeCustomMap(rawMap, { forceId: newId });
    if (!sanitized.ok || !sanitized.map) {
      return {
        ok: false,
        code: "INVALID_MAP",
        message: sanitized.errors[0] || "地图数据校验未通过",
        errors: sanitized.errors
      };
    }

    const now = Date.now();
    const record = existing
      ? {
          ...existing,
          updatedAt: now,
          mapData: sanitized.map
        }
      : {
          id: newId,
          authorId: account.userId,
          authorName: String(account.username || "同学").slice(0, 20),
          createdAt: now,
          updatedAt: now,
          featured: false,
          playCount: 0,
          likedBy: [],
          mapData: sanitized.map
        };

    maps.set(newId, record);
    scheduleFlush();
    return {
      ok: true,
      map: toClientSummary(record, account.userId),
      warnings: sanitized.warnings
    };
  }

  function toggleLike(mapId, userId) {
    const rec = maps.get(String(mapId || ""));
    if (!rec) return { ok: false, code: "NOT_FOUND", message: "未找到该自制地图" };
    const uid = String(userId || "");
    const idx = rec.likedBy.indexOf(uid);
    let liked = false;
    if (idx >= 0) {
      rec.likedBy.splice(idx, 1);
    } else {
      rec.likedBy.push(uid);
      liked = true;
    }
    scheduleFlush();
    return { ok: true, liked, likes: rec.likedBy.length, map: toClientSummary(rec, uid) };
  }

  function toggleFeature(mapId, viewerUserId = "") {
    const rec = maps.get(String(mapId || ""));
    if (!rec) return { ok: false, code: "NOT_FOUND", message: "未找到该自制地图" };
    rec.featured = !rec.featured;
    scheduleFlush();
    return { ok: true, featured: rec.featured, map: toClientSummary(rec, viewerUserId) };
  }

  function deleteMap(mapId, actor = {}) {
    const rec = maps.get(String(mapId || ""));
    if (!rec) return { ok: false, code: "NOT_FOUND", message: "未找到该自制地图" };
    if (rec.authorId !== actor.userId && !actor.isAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "只有作者本人或老师可以删除这张地图" };
    }
    maps.delete(rec.id);
    scheduleFlush();
    return { ok: true, deletedId: rec.id };
  }

  return {
    loadInitialState,
    flushSync,
    listMaps,
    getMapData,
    recordPlay,
    saveMap,
    toggleLike,
    toggleFeature,
    deleteMap
  };
}

module.exports = {
  createGmMapStore,
  MAX_MAPS_PER_STUDENT
};
