"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { SEED_VIBE_CASES } = require("./vibe_seed_cases");

const MAX_CASES_CUSTOM = 100;
const MAX_SUBMISSIONS = 400;
const MAX_HTML_BYTES = 150 * 1024;
const ALLOWED_REWARD_TIERS = new Set([0, 30, 50, 100]);
const ALLOWED_CATEGORIES = new Set(["tool", "game", "page", "experiment"]);
const ALLOWED_TRACKS = new Set(["platform", "starter", "custom"]);

function readJsonFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[VibeStore Warn] 读取持久化文件失败 (${path.basename(filePath)}):`, err.message);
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

function sanitizeText(raw, maxLen, keepNewlines = false) {
  const cleaned = String(raw || "").replace(
    keepNewlines ? /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g : /[\x00-\x1F\x7F]/g,
    ""
  );
  return cleaned.trim().slice(0, maxLen);
}

function sanitizeImageUrl(raw) {
  const url = String(raw || "").trim();
  if (!url) return "";
  if (!url.startsWith("/uploads/images/") || url.includes("..") || url.includes("\\")) {
    return "";
  }
  return url.slice(0, 220);
}

function sanitizeRouteTarget(raw) {
  const target = String(raw || "").trim();
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.includes("..") || target.includes("\\")) {
    return "";
  }
  return target.slice(0, 120);
}

function sanitizeDemoHtml(raw) {
  if (raw === undefined || raw === null) return { ok: true, html: "" };
  const text = String(raw).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  if (!text) return { ok: true, html: "" };
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_HTML_BYTES) {
    return {
      ok: false,
      code: "HTML_TOO_LARGE",
      message: `单页 HTML 源码不能超过 ${Math.round(MAX_HTML_BYTES / 1024)}KB（当前 ${Math.ceil(bytes / 1024)}KB）`
    };
  }
  return { ok: true, html: text };
}

function sanitizeModule(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const name = sanitizeText(raw.name || "", 64);
  const prompt = sanitizeText(raw.prompt || "", 3000, true);
  if (!name || !prompt) return null;
  return {
    id: sanitizeText(raw.id || `mod_${idx + 1}`, 48) || `mod_${idx + 1}`,
    name,
    summary: sanitizeText(raw.summary || "", 160),
    prompt,
    whyItWorks: sanitizeText(raw.whyItWorks || "", 400, true),
    pitfallTip: sanitizeText(raw.pitfallTip || "", 400, true)
  };
}

function sanitizeTimelineItem(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const stage = sanitizeText(raw.stage || "", 64);
  const prompt = sanitizeText(raw.prompt || "", 2000, true);
  if (!stage || !prompt) return null;
  const roundNum = Math.max(1, Math.min(50, Math.floor(Number(raw.round) || (idx + 1))));
  return {
    round: roundNum,
    stage,
    prompt,
    outcome: sanitizeText(raw.outcome || "", 300, true)
  };
}

function normalizeCaseRecord(raw, seedFallback = null) {
  const base = seedFallback ? { ...seedFallback } : {};
  const id = sanitizeText(raw?.id || base.id || "", 64);
  const title = sanitizeText(raw?.title ?? base.title ?? "", 80);
  if (!id || !title) return null;

  const track = ALLOWED_TRACKS.has(raw?.track)
    ? raw.track
    : (ALLOWED_TRACKS.has(base.track) ? base.track : "custom");

  let demoType = ["none", "route", "html"].includes(raw?.demoType)
    ? raw.demoType
    : (["none", "route", "html"].includes(base.demoType) ? base.demoType : "none");

  let demoTarget = "";
  let demoHtml = "";
  if (demoType === "route") {
    demoTarget = sanitizeRouteTarget(raw?.demoTarget ?? base.demoTarget ?? "");
    if (!demoTarget) demoType = "none";
  } else if (demoType === "html") {
    const htmlCheck = sanitizeDemoHtml(raw?.demoHtml !== undefined ? raw.demoHtml : (base.demoHtml || ""));
    demoHtml = htmlCheck.ok ? htmlCheck.html : (base.demoHtml || "");
    if (!demoHtml) demoType = "none";
  }

  const rawModules = Array.isArray(raw?.modules) ? raw.modules : (Array.isArray(base.modules) ? base.modules : []);
  const modules = rawModules.map(sanitizeModule).filter(Boolean).slice(0, 12);
  const rawTimeline = Array.isArray(raw?.timeline) ? raw.timeline : (Array.isArray(base.timeline) ? base.timeline : []);
  const timeline = rawTimeline.map(sanitizeTimelineItem).filter(Boolean).slice(0, 16);

  const rawTags = Array.isArray(raw?.tags) ? raw.tags : (Array.isArray(base.tags) ? base.tags : []);
  const tags = rawTags.map((t) => sanitizeText(t, 24)).filter(Boolean).slice(0, 8);

  return {
    id,
    track,
    badge: sanitizeText(raw?.badge ?? base.badge ?? "教学案例", 40) || "教学案例",
    title,
    subtitle: sanitizeText(raw?.subtitle ?? base.subtitle ?? "", 140),
    summary: sanitizeText(raw?.summary ?? base.summary ?? "", 500, true),
    difficulty: sanitizeText(raw?.difficulty ?? base.difficulty ?? "入门", 32) || "入门",
    roundsCount: timeline.length || Math.max(1, Math.floor(Number(raw?.roundsCount ?? base.roundsCount ?? 1))),
    demoType,
    demoTarget,
    demoHtml,
    demoLabel: sanitizeText(raw?.demoLabel ?? base.demoLabel ?? (demoType === "html" ? "在沙盒中试玩 Demo" : "前往体验"), 40),
    authorName: sanitizeText(raw?.authorName ?? base.authorName ?? "教师", 32) || "教师",
    isSeed: !!seedFallback,
    isCustomized: !!(seedFallback && raw && raw._customized),
    tags,
    modules,
    timeline,
    updatedAt: Number(raw?.updatedAt) || Number(base.updatedAt) || 0
  };
}

function createVibeStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const vibeFile = path.join(dataDir, "vibe_lab.json");
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 120));

  const seedMap = new Map(SEED_VIBE_CASES.map((c) => [c.id, normalizeCaseRecord(c, c)]));
  const caseOverrides = new Map();
  const customCases = new Map();
  const submissionsMap = new Map();

  let dirty = false;
  let flushTimer = null;

  function makeId(prefix) {
    return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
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

  function flushSync() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!dirty) return;
    atomicWriteJson(vibeFile, {
      version: 1,
      caseOverrides: Object.fromEntries(caseOverrides.entries()),
      customCases: Array.from(customCases.values()),
      submissions: Array.from(submissionsMap.values())
    });
    dirty = false;
  }

  function loadInitialState() {
    caseOverrides.clear();
    customCases.clear();
    submissionsMap.clear();

    const saved = readJsonFileSafe(vibeFile);
    if (saved && typeof saved === "object") {
      if (saved.caseOverrides && typeof saved.caseOverrides === "object") {
        for (const [id, raw] of Object.entries(saved.caseOverrides)) {
          const seed = seedMap.get(id);
          if (!seed || !raw || typeof raw !== "object") continue;
          const normalized = normalizeCaseRecord({ ...raw, id, _customized: true }, seed);
          if (normalized) caseOverrides.set(id, normalized);
        }
      }

      if (Array.isArray(saved.customCases)) {
        for (const raw of saved.customCases) {
          if (!raw || typeof raw !== "object" || seedMap.has(raw.id)) continue;
          const normalized = normalizeCaseRecord(raw, null);
          if (normalized) customCases.set(normalized.id, normalized);
        }
      }

      if (Array.isArray(saved.submissions)) {
        for (const raw of saved.submissions) {
          if (!raw || typeof raw !== "object" || !raw.submissionId || !raw.authorId) continue;
          const htmlRes = sanitizeDemoHtml(raw.demoHtml || "");
          const likes = Array.isArray(raw.likes)
            ? Array.from(new Set(raw.likes.map((u) => String(u || "").trim()).filter(Boolean)))
            : [];
          const status = ["pending", "approved", "rejected"].includes(raw.status) ? raw.status : "pending";
          const rewardPoints = Math.max(0, Math.min(100, Math.floor(Number(raw.rewardPoints) || 0)));
          submissionsMap.set(String(raw.submissionId), {
            submissionId: String(raw.submissionId),
            authorId: String(raw.authorId),
            authorName: sanitizeText(raw.authorName || "同学", 32) || "同学",
            authorAvatar: String(raw.authorAvatar || "同").slice(0, 128),
            authorRole: sanitizeText(raw.authorRole || "student", 24) || "student",
            title: sanitizeText(raw.title || "未命名作品", 60) || "未命名作品",
            category: ALLOWED_CATEGORIES.has(raw.category) ? raw.category : "tool",
            promptText: sanitizeText(raw.promptText || "", 4000, true),
            reflection: sanitizeText(raw.reflection || "", 600, true),
            screenshotUrl: sanitizeImageUrl(raw.screenshotUrl),
            demoHtml: htmlRes.ok ? htmlRes.html : "",
            status,
            likes,
            rewardGranted: !!raw.rewardGranted,
            rewardPoints,
            reviewedBy: sanitizeText(raw.reviewedBy || "", 32),
            reviewedAt: Number(raw.reviewedAt) || 0,
            reviewNote: sanitizeText(raw.reviewNote || "", 240, true),
            createdAt: Number(raw.createdAt) || Date.now(),
            updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now()
          });
        }
      }
    }
    dirty = false;
  }

  function listCases() {
    const out = [];
    for (const seed of SEED_VIBE_CASES) {
      const override = caseOverrides.get(seed.id);
      const base = seedMap.get(seed.id);
      out.push(structuredClone(override || base));
    }
    const customs = Array.from(customCases.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    for (const c of customs) {
      out.push(structuredClone(c));
    }
    return out;
  }

  function getCaseById(caseId) {
    const id = String(caseId || "").trim();
    if (caseOverrides.has(id)) return structuredClone(caseOverrides.get(id));
    if (seedMap.has(id)) return structuredClone(seedMap.get(id));
    if (customCases.has(id)) return structuredClone(customCases.get(id));
    return null;
  }

  function createCustomCase(payload = {}, authorName = "教师") {
    if (customCases.size >= MAX_CASES_CUSTOM) {
      return { ok: false, code: "CASE_LIMIT", message: `自定义教学案例最多支持 ${MAX_CASES_CUSTOM} 个` };
    }
    const htmlCheck = sanitizeDemoHtml(payload.demoHtml || "");
    if (!htmlCheck.ok) return htmlCheck;

    const title = sanitizeText(payload.title || "", 80);
    if (!title) {
      return { ok: false, code: "INVALID_TITLE", message: "请填写案例标题" };
    }
    const modules = (Array.isArray(payload.modules) ? payload.modules : []).map(sanitizeModule).filter(Boolean);
    const timeline = (Array.isArray(payload.timeline) ? payload.timeline : []).map(sanitizeTimelineItem).filter(Boolean);
    if (modules.length === 0 && timeline.length === 0) {
      return { ok: false, code: "EMPTY_CONTENT", message: "请至少填写 1 个功能模块拆解或 1 轮迭代 Prompt" };
    }

    const id = makeId("vcase");
    const created = normalizeCaseRecord({
      ...payload,
      id,
      track: "custom",
      authorName,
      demoHtml: htmlCheck.html,
      updatedAt: Date.now()
    }, null);

    customCases.set(id, created);
    scheduleFlush();
    return { ok: true, caseItem: structuredClone(created) };
  }

  function updateCase(caseId, payload = {}, editorName = "教师") {
    const id = String(caseId || "").trim();
    const seed = seedMap.get(id);
    const existingCustom = customCases.get(id);
    if (!seed && !existingCustom) {
      return { ok: false, code: "CASE_NOT_FOUND", message: "未找到指定的教学案例" };
    }

    if (payload.demoHtml !== undefined) {
      const htmlCheck = sanitizeDemoHtml(payload.demoHtml);
      if (!htmlCheck.ok) return htmlCheck;
    }

    const title = sanitizeText(payload.title ?? (caseOverrides.get(id)?.title || seed?.title || existingCustom?.title || ""), 80);
    if (!title) {
      return { ok: false, code: "INVALID_TITLE", message: "案例标题不能为空" };
    }

    if (seed) {
      const prev = caseOverrides.get(id) || seed;
      const merged = normalizeCaseRecord({
        ...prev,
        ...payload,
        id,
        track: seed.track,
        authorName: sanitizeText(payload.authorName || prev.authorName || editorName, 32),
        updatedAt: Date.now(),
        _customized: true
      }, seed);
      caseOverrides.set(id, merged);
      scheduleFlush();
      return { ok: true, caseItem: structuredClone(merged) };
    }

    const mergedCustom = normalizeCaseRecord({
      ...existingCustom,
      ...payload,
      id,
      track: "custom",
      authorName: sanitizeText(payload.authorName || existingCustom.authorName || editorName, 32),
      updatedAt: Date.now()
    }, null);
    customCases.set(id, mergedCustom);
    scheduleFlush();
    return { ok: true, caseItem: structuredClone(mergedCustom) };
  }

  function deleteOrResetCase(caseId) {
    const id = String(caseId || "").trim();
    if (seedMap.has(id)) {
      const hadOverride = caseOverrides.delete(id);
      if (hadOverride) scheduleFlush();
      return { ok: true, action: "reset", caseItem: structuredClone(seedMap.get(id)) };
    }
    if (customCases.has(id)) {
      customCases.delete(id);
      scheduleFlush();
      return { ok: true, action: "deleted", deletedId: id };
    }
    return { ok: false, code: "CASE_NOT_FOUND", message: "未找到指定的教学案例" };
  }

  function serializeSubmission(sub, viewerUserId = "") {
    if (!sub) return null;
    const likes = Array.isArray(sub.likes) ? sub.likes : [];
    const uid = String(viewerUserId || "");
    return {
      submissionId: sub.submissionId,
      authorId: sub.authorId,
      authorName: sub.authorName,
      authorAvatar: sub.authorAvatar,
      authorRole: sub.authorRole,
      title: sub.title,
      category: sub.category,
      promptText: sub.promptText,
      reflection: sub.reflection,
      screenshotUrl: sub.screenshotUrl,
      hasDemoHtml: Boolean(sub.demoHtml && sub.demoHtml.length > 0),
      demoHtml: sub.demoHtml || "",
      status: sub.status,
      likeCount: likes.length,
      likedByMe: !!(uid && likes.includes(uid)),
      rewardGranted: !!sub.rewardGranted,
      rewardPoints: Number(sub.rewardPoints) || 0,
      reviewedBy: sub.reviewedBy || "",
      reviewedAt: Number(sub.reviewedAt) || 0,
      reviewNote: sub.reviewNote || "",
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt
    };
  }

  function listSubmissions({ viewerUserId = "", isAdmin = false } = {}) {
    const uid = String(viewerUserId || "");
    const out = [];
    for (const sub of submissionsMap.values()) {
      if (!isAdmin && sub.status !== "approved" && sub.authorId !== uid) {
        continue;
      }
      out.push(serializeSubmission(sub, uid));
    }
    out.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
    return out;
  }

  function createSubmission(author, payload = {}) {
    if (!author || !author.userId) {
      return { ok: false, code: "INVALID_USER", message: "无效的用户身份" };
    }
    if (submissionsMap.size >= MAX_SUBMISSIONS) {
      // Evict oldest rejected or oldest non-pending submission if cap is hit, keeping room for active work
      const ordered = Array.from(submissionsMap.values()).sort((a, b) => a.createdAt - b.createdAt);
      const victim = ordered.find((s) => s.status === "rejected") || ordered[0];
      if (victim) submissionsMap.delete(victim.submissionId);
    }

    const title = sanitizeText(payload.title || "", 60);
    if (!title) {
      return { ok: false, code: "INVALID_TITLE", message: "请填写作品标题（最多 60 字）" };
    }
    const promptText = sanitizeText(payload.promptText || "", 4000, true);
    if (promptText.length < 10) {
      return { ok: false, code: "INVALID_PROMPT", message: "请填写完整提示词（至少 10 个字符）" };
    }
    const htmlRes = sanitizeDemoHtml(payload.demoHtml || "");
    if (!htmlRes.ok) return htmlRes;

    const rawScreenshot = String(payload.screenshotUrl || "").trim();
    const screenshotUrl = sanitizeImageUrl(rawScreenshot);
    if (rawScreenshot && !screenshotUrl) {
      return { ok: false, code: "INVALID_SCREENSHOT", message: "效果截图地址不合法" };
    }

    const now = Date.now();
    const submission = {
      submissionId: makeId("vsub"),
      authorId: String(author.userId),
      authorName: sanitizeText(author.username || "同学", 32) || "同学",
      authorAvatar: String(author.avatar || "同").slice(0, 128),
      authorRole: sanitizeText(author.role || "student", 24) || "student",
      title,
      category: ALLOWED_CATEGORIES.has(payload.category) ? payload.category : "tool",
      promptText,
      reflection: sanitizeText(payload.reflection || "", 600, true),
      screenshotUrl,
      demoHtml: htmlRes.html,
      status: "pending",
      likes: [],
      rewardGranted: false,
      rewardPoints: 0,
      reviewedBy: "",
      reviewedAt: 0,
      reviewNote: "",
      createdAt: now,
      updatedAt: now
    };
    submissionsMap.set(submission.submissionId, submission);
    scheduleFlush();
    return {
      ok: true,
      submission: serializeSubmission(submission, author.userId)
    };
  }

  function updateSubmission(submissionId, actor = {}, payload = {}) {
    const id = String(submissionId || "").trim();
    const sub = submissionsMap.get(id);
    if (!sub) {
      return { ok: false, code: "NOT_FOUND", message: "未找到该作品投稿" };
    }
    const isOwner = sub.authorId === String(actor.userId || "");
    if (!isOwner && !actor.isAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "只能修改自己提交的作品" };
    }
    if (sub.status === "approved" && !actor.isAdmin) {
      return { ok: false, code: "ALREADY_APPROVED", message: "已审核通过展示的作品不可修改，如需更新请重新投稿" };
    }

    const title = payload.title !== undefined ? sanitizeText(payload.title, 60) : sub.title;
    if (!title) {
      return { ok: false, code: "INVALID_TITLE", message: "作品标题不能为空" };
    }
    const promptText = payload.promptText !== undefined
      ? sanitizeText(payload.promptText, 4000, true)
      : sub.promptText;
    if (promptText.length < 10) {
      return { ok: false, code: "INVALID_PROMPT", message: "请填写完整提示词（至少 10 个字符）" };
    }

    let nextHtml = sub.demoHtml;
    if (payload.demoHtml !== undefined) {
      const htmlRes = sanitizeDemoHtml(payload.demoHtml);
      if (!htmlRes.ok) return htmlRes;
      nextHtml = htmlRes.html;
    }

    let nextScreenshot = sub.screenshotUrl;
    if (payload.screenshotUrl !== undefined) {
      const rawScreenshot = String(payload.screenshotUrl || "").trim();
      nextScreenshot = sanitizeImageUrl(rawScreenshot);
      if (rawScreenshot && !nextScreenshot) {
        return { ok: false, code: "INVALID_SCREENSHOT", message: "效果截图地址不合法" };
      }
    }

    sub.title = title;
    sub.category = payload.category && ALLOWED_CATEGORIES.has(payload.category) ? payload.category : sub.category;
    sub.promptText = promptText;
    sub.reflection = payload.reflection !== undefined ? sanitizeText(payload.reflection, 600, true) : sub.reflection;
    sub.screenshotUrl = nextScreenshot;
    sub.demoHtml = nextHtml;
    if (!actor.isAdmin || sub.status === "rejected") {
      sub.status = "pending";
      sub.reviewNote = "";
    }
    sub.updatedAt = Date.now();
    scheduleFlush();
    return {
      ok: true,
      submission: serializeSubmission(sub, actor.userId)
    };
  }

  function deleteSubmission(submissionId, actor = {}) {
    const id = String(submissionId || "").trim();
    const sub = submissionsMap.get(id);
    if (!sub) {
      return { ok: false, code: "NOT_FOUND", message: "未找到该作品投稿" };
    }
    if (sub.authorId !== String(actor.userId || "") && !actor.isAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "无权删除他人的作品投稿" };
    }
    submissionsMap.delete(id);
    scheduleFlush();
    return { ok: true, deletedId: id };
  }

  function reviewSubmission(submissionId, opts = {}) {
    const id = String(submissionId || "").trim();
    const sub = submissionsMap.get(id);
    if (!sub) {
      return { ok: false, code: "NOT_FOUND", message: "未找到该作品投稿" };
    }
    const decision = opts.decision === "reject" ? "reject" : "approve";
    const reviewerName = sanitizeText(opts.reviewerName || "教师", 32) || "教师";
    const reviewNote = sanitizeText(opts.reviewNote || "", 240, true);

    if (decision === "reject") {
      sub.status = "rejected";
      sub.reviewedBy = reviewerName;
      sub.reviewedAt = Date.now();
      sub.reviewNote = reviewNote || "请完善提示词或补充作品说明后重新提交";
      sub.updatedAt = Date.now();
      scheduleFlush();
      return {
        ok: true,
        decision: "reject",
        newlyRewarded: false,
        pointsAwarded: 0,
        submission: serializeSubmission(sub, opts.viewerUserId || "")
      };
    }

    const requestedTier = Math.floor(Number(opts.rewardPoints ?? 50));
    if (!ALLOWED_REWARD_TIERS.has(requestedTier)) {
      return { ok: false, code: "INVALID_REWARD_TIER", message: "奖励积分档位仅支持 0 / 30 / 50 / 100" };
    }

    let newlyRewarded = false;
    let pointsAwarded = 0;
    if (!sub.rewardGranted && requestedTier > 0) {
      sub.rewardGranted = true;
      sub.rewardPoints = requestedTier;
      newlyRewarded = true;
      pointsAwarded = requestedTier;
    }

    sub.status = "approved";
    sub.reviewedBy = reviewerName;
    sub.reviewedAt = Date.now();
    sub.reviewNote = reviewNote;
    sub.updatedAt = Date.now();
    scheduleFlush();

    return {
      ok: true,
      decision: "approve",
      newlyRewarded,
      pointsAwarded,
      submission: serializeSubmission(sub, opts.viewerUserId || "")
    };
  }

  function toggleLike(submissionId, userId) {
    const uid = String(userId || "").trim();
    if (!uid) return { ok: false, code: "INVALID_USER", message: "请先登录" };
    const sub = submissionsMap.get(String(submissionId || "").trim());
    if (!sub) return { ok: false, code: "NOT_FOUND", message: "未找到该作品" };
    if (sub.status !== "approved") {
      return { ok: false, code: "NOT_APPROVED", message: "仅可对已公开展示的作品点赞" };
    }
    const idx = sub.likes.indexOf(uid);
    let liked = false;
    if (idx === -1) {
      sub.likes.push(uid);
      liked = true;
    } else {
      sub.likes.splice(idx, 1);
      liked = false;
    }
    scheduleFlush();
    return {
      ok: true,
      liked,
      likeCount: sub.likes.length,
      submission: serializeSubmission(sub, uid)
    };
  }

  return {
    loadInitialState,
    flushSync,
    listCases,
    getCaseById,
    createCustomCase,
    updateCase,
    deleteOrResetCase,
    listSubmissions,
    createSubmission,
    updateSubmission,
    deleteSubmission,
    reviewSubmission,
    toggleLike,
    MAX_HTML_BYTES,
    ALLOWED_REWARD_TIERS
  };
}

module.exports = {
  createVibeStore,
  MAX_HTML_BYTES,
  ALLOWED_REWARD_TIERS
};
