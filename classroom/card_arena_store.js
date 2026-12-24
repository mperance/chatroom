"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const {
  SCHEMA_VERSION,
  HERO_MAX_HP,
  MIN_DECK_CARDS,
  MAX_DECK_CARDS,
  MIN_POOL_ITEMS,
  MAX_POOL_CAP,
  MAX_DECKS_PER_USER,
  COST_BUDGET_CAPS,
  QUESTION_TYPES,
  HERO_PASSIVES,
  EFFECT_CATALOG,
  OFFICIAL_STARTER_DECKS,
  sanitizeText,
  validateDeckPackage,
  buildTeacherAuditPrompt
} = require("./card_arena_rules");

const MAX_RECENT_MATCHES = 40;
const BASE_RATING = 1000;

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[CardArenaStore Warn] 读取文件失败 (${path.basename(filePath)}):`, err.message);
    return null;
  }
}

function atomicWriteJson(filePath, obj) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function maskApiKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "****";
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

function buildOfficialRecords() {
  const map = new Map();
  for (const seed of OFFICIAL_STARTER_DECKS) {
    const validated = validateDeckPackage(seed.deck);
    if (!validated.ok) {
      console.warn(`[CardArenaStore Warn] 官方示例卡组 ${seed.deckId} 校验异常:`, validated.errors);
      continue;
    }
    map.set(seed.deckId, {
      deckId: seed.deckId,
      ownerId: seed.ownerId,
      ownerName: seed.ownerName,
      ownerRole: seed.ownerRole,
      isOfficial: true,
      status: "approved",
      deck: validated.deck,
      summary: validated.summary,
      cardReports: validated.cardReports,
      submittedAt: 1700000000000,
      updatedAt: 1700000000000,
      reviewedAt: 1700000000000,
      reviewedBy: "系统",
      reviewFeedback: "",
      aiReview: null,
      wins: 0,
      losses: 0
    });
  }
  return map;
}

function createCardArenaStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const dataFile = path.join(dataDir, "card_arena.json");
  const aiConfigFile = path.join(dataDir, "card_arena_ai_config.json");
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 120));

  const officialDecks = buildOfficialRecords();
  const customDecks = new Map();
  const officialDeckStats = new Map();
  const playerStats = new Map();
  let recentMatches = [];

  let aiConfig = {
    baseUrl: "",
    apiKey: "",
    model: "gpt-4o-mini",
    updatedAt: 0
  };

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
    atomicWriteJson(dataFile, {
      version: 1,
      decks: Array.from(customDecks.values()),
      officialDeckStats: Object.fromEntries(officialDeckStats.entries()),
      playerStats: Array.from(playerStats.values()),
      recentMatches
    });
    dirty = false;
  }

  function loadInitialState() {
    customDecks.clear();
    officialDeckStats.clear();
    playerStats.clear();
    recentMatches = [];

    const saved = readJsonSafe(dataFile);
    if (saved && typeof saved === "object") {
      if (Array.isArray(saved.decks)) {
        for (const raw of saved.decks) {
          if (!raw || typeof raw !== "object" || !raw.deckId || !raw.ownerId || !raw.deck) continue;
          const validated = validateDeckPackage(raw.deck);
          const status = ["pending", "approved", "rejected"].includes(raw.status) ? raw.status : "pending";
          customDecks.set(String(raw.deckId), {
            deckId: String(raw.deckId),
            ownerId: String(raw.ownerId),
            ownerName: sanitizeText(raw.ownerName || "同学", 32) || "同学",
            ownerRole: sanitizeText(raw.ownerRole || "student", 24) || "student",
            isOfficial: false,
            status: validated.ok ? status : "rejected",
            deck: validated.deck || raw.deck,
            summary: validated.summary || raw.summary || null,
            cardReports: validated.cardReports || raw.cardReports || [],
            submittedAt: Number(raw.submittedAt) || Date.now(),
            updatedAt: Number(raw.updatedAt) || Date.now(),
            reviewedAt: Number(raw.reviewedAt) || 0,
            reviewedBy: sanitizeText(raw.reviewedBy || "", 32),
            reviewFeedback: sanitizeText(raw.reviewFeedback || "", 500, true),
            aiReview: raw.aiReview && typeof raw.aiReview === "object" ? raw.aiReview : null,
            wins: Math.max(0, Math.floor(Number(raw.wins) || 0)),
            losses: Math.max(0, Math.floor(Number(raw.losses) || 0))
          });
        }
      }
      if (saved.officialDeckStats && typeof saved.officialDeckStats === "object") {
        for (const [deckId, st] of Object.entries(saved.officialDeckStats)) {
          if (!officialDecks.has(deckId) || !st || typeof st !== "object") continue;
          officialDeckStats.set(deckId, {
            wins: Math.max(0, Math.floor(Number(st.wins) || 0)),
            losses: Math.max(0, Math.floor(Number(st.losses) || 0))
          });
        }
      }
      if (Array.isArray(saved.playerStats)) {
        for (const st of saved.playerStats) {
          if (!st || typeof st !== "object" || !st.userId) continue;
          playerStats.set(String(st.userId), {
            userId: String(st.userId),
            username: sanitizeText(st.username || "同学", 32) || "同学",
            role: sanitizeText(st.role || "student", 24) || "student",
            wins: Math.max(0, Math.floor(Number(st.wins) || 0)),
            losses: Math.max(0, Math.floor(Number(st.losses) || 0)),
            streak: Math.max(0, Math.floor(Number(st.streak) || 0)),
            bestStreak: Math.max(0, Math.floor(Number(st.bestStreak) || 0)),
            rating: Math.max(800, Math.floor(Number(st.rating) || BASE_RATING)),
            lastDeckId: sanitizeText(st.lastDeckId || "", 64),
            updatedAt: Number(st.updatedAt) || 0
          });
        }
      }
      if (Array.isArray(saved.recentMatches)) {
        recentMatches = saved.recentMatches.slice(0, MAX_RECENT_MATCHES);
      }
    }

    const savedAi = readJsonSafe(aiConfigFile);
    if (savedAi && typeof savedAi === "object") {
      aiConfig = {
        baseUrl: sanitizeText(savedAi.baseUrl || "", 240),
        apiKey: sanitizeText(savedAi.apiKey || "", 240),
        model: sanitizeText(savedAi.model || "gpt-4o-mini", 80) || "gpt-4o-mini",
        updatedAt: Number(savedAi.updatedAt) || 0
      };
    }
  }

  function getDeckRecord(deckId) {
    const id = String(deckId || "").trim();
    if (!id) return null;
    if (officialDecks.has(id)) {
      const base = officialDecks.get(id);
      const st = officialDeckStats.get(id) || { wins: 0, losses: 0 };
      return { ...base, wins: st.wins, losses: st.losses };
    }
    return customDecks.get(id) || null;
  }

  function serializeDeckBrief(record, includeQuestions = false) {
    if (!record) return null;
    const deck = record.deck;
    const cards = (deck.cards || []).map((c) => {
      const baseCard = {
        id: c.id,
        name: c.name,
        cost: c.cost,
        kind: c.kind,
        questionType: c.questionType,
        ...(c.comboCount ? { comboCount: c.comboCount } : {}),
        damage: c.damage || 0,
        shield: c.shield || 0,
        heal: c.heal || 0,
        effects: c.effects || [],
        flavor: c.flavor || "",
        statsMeta: c.statsMeta || null
      };
      if (includeQuestions) {
        if (c.vocabPairs) {
          baseCard.vocabPairs = c.vocabPairs;
          baseCard.askDirection = c.askDirection || "term_to_meaning";
        }
        if (c.questionPool) baseCard.questionPool = c.questionPool;
        if (c.formulaTemplate) baseCard.formulaTemplate = c.formulaTemplate;
      }
      return baseCard;
    });

    return {
      deckId: record.deckId,
      ownerId: record.ownerId,
      ownerName: record.ownerName,
      ownerRole: record.ownerRole,
      isOfficial: !!record.isOfficial,
      status: record.status,
      deckName: deck.deckName,
      subject: deck.subject,
      gradeLevel: deck.gradeLevel,
      hero: deck.hero,
      cards,
      summary: record.summary,
      cardReports: record.cardReports,
      submittedAt: record.submittedAt,
      updatedAt: record.updatedAt,
      reviewedAt: record.reviewedAt,
      reviewedBy: record.reviewedBy,
      reviewFeedback: record.reviewFeedback,
      aiReview: record.aiReview || null,
      wins: record.wins || 0,
      losses: record.losses || 0
    };
  }

  function listApprovedDecks() {
    const customApproved = Array.from(customDecks.values())
      .filter((d) => d.status === "approved")
      .sort((a, b) => (b.wins - a.wins) || (b.reviewedAt - a.reviewedAt));
    const officials = Array.from(officialDecks.keys()).map((id) => getDeckRecord(id));
    return [...customApproved, ...officials].map((d) => serializeDeckBrief(d, false));
  }

  function listUserDecks(userId) {
    const uid = String(userId || "");
    return Array.from(customDecks.values())
      .filter((d) => d.ownerId === uid)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((d) => serializeDeckBrief(d, true));
  }

  function listAdminQueue() {
    const order = { pending: 0, rejected: 1, approved: 2 };
    return Array.from(customDecks.values())
      .sort((a, b) => {
        const oa = order[a.status] ?? 9;
        const ob = order[b.status] ?? 9;
        if (oa !== ob) return oa - ob;
        return b.updatedAt - a.updatedAt;
      })
      .map((d) => serializeDeckBrief(d, true));
  }

  function getPendingCount() {
    let count = 0;
    for (const d of customDecks.values()) {
      if (d.status === "pending") count++;
    }
    return count;
  }

  function getLeaderboard(limit = 20) {
    return Array.from(playerStats.values())
      .filter((st) => st.wins > 0 || st.losses > 0)
      .sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.bestStreak - a.bestStreak;
      })
      .slice(0, limit)
      .map((st, idx) => {
        const preferredDeck = st.lastDeckId ? getDeckRecord(st.lastDeckId) : null;
        return {
          rank: idx + 1,
          ...st,
          heroName: preferredDeck?.deck?.hero?.name || "",
          heroEmoji: preferredDeck?.deck?.hero?.emoji || "⚔️",
          heroAvatarUrl: preferredDeck?.deck?.hero?.avatarUrl || "",
          deckName: preferredDeck?.deck?.deckName || "",
          subject: preferredDeck?.deck?.subject || ""
        };
      });
  }

  function getChampion() {
    const board = getLeaderboard(1);
    if (board.length > 0) {
      const top = board[0];
      return {
        isOfficial: false,
        userId: top.userId,
        username: top.username,
        deckId: top.lastDeckId || "",
        deckName: top.deckName || "未命名卡组",
        subject: top.subject || "",
        heroName: top.heroName || top.username,
        heroEmoji: top.heroEmoji || "👑",
        heroAvatarUrl: top.heroAvatarUrl || "",
        wins: top.wins,
        streak: top.streak,
        rating: top.rating
      };
    }
    const starter = getDeckRecord("official_english_starter") || Array.from(officialDecks.values())[0];
    if (!starter) return null;
    return {
      isOfficial: true,
      userId: starter.ownerId,
      username: starter.ownerName,
      deckId: starter.deckId,
      deckName: starter.deck.deckName,
      subject: starter.deck.subject,
      heroName: starter.deck.hero.name,
      heroEmoji: starter.deck.hero.emoji,
      heroAvatarUrl: starter.deck.hero.avatarUrl || "",
      wins: starter.wins || 0,
      streak: 0,
      rating: BASE_RATING
    };
  }

  function submitDeck(user, rawDeck, existingDeckId = "") {
    if (!user || !user.userId) {
      return { ok: false, code: "UNAUTHORIZED", message: "请先登录账号" };
    }
    const validation = validateDeckPackage(rawDeck);
    if (!validation.ok) {
      return {
        ok: false,
        code: "VALIDATION_FAILED",
        message: "卡组未通过规则校验，请按提示修正后再提交",
        errors: validation.errors,
        warnings: validation.warnings,
        cardReports: validation.cardReports,
        summary: validation.summary
      };
    }

    const uid = String(user.userId);
    const now = Date.now();
    let record = null;

    if (existingDeckId) {
      const existing = customDecks.get(String(existingDeckId));
      if (!existing) {
        return { ok: false, code: "NOT_FOUND", message: "要更新的卡组不存在" };
      }
      if (existing.ownerId !== uid && !user.isAdmin) {
        return { ok: false, code: "FORBIDDEN", message: "只能修改自己的卡组" };
      }
      record = {
        ...existing,
        ownerName: sanitizeText(user.username || existing.ownerName, 32) || existing.ownerName,
        ownerRole: sanitizeText(user.role || existing.ownerRole, 24) || existing.ownerRole,
        status: "pending",
        deck: validation.deck,
        summary: validation.summary,
        cardReports: validation.cardReports,
        submittedAt: now,
        updatedAt: now,
        reviewedAt: 0,
        reviewedBy: "",
        reviewFeedback: "",
        aiReview: null
      };
      customDecks.set(record.deckId, record);
    } else {
      const mine = Array.from(customDecks.values()).filter((d) => d.ownerId === uid);
      if (mine.length >= MAX_DECKS_PER_USER && !user.isAdmin) {
        return {
          ok: false,
          code: "DECK_LIMIT_REACHED",
          message: `每位同学最多保存 ${MAX_DECKS_PER_USER} 套自创卡组，请修改或删除旧卡组后再提交`
        };
      }
      const deckId = makeId("deck");
      record = {
        deckId,
        ownerId: uid,
        ownerName: sanitizeText(user.username || "同学", 32) || "同学",
        ownerRole: sanitizeText(user.role || "student", 24) || "student",
        isOfficial: false,
        status: "pending",
        deck: validation.deck,
        summary: validation.summary,
        cardReports: validation.cardReports,
        submittedAt: now,
        updatedAt: now,
        reviewedAt: 0,
        reviewedBy: "",
        reviewFeedback: "",
        aiReview: null,
        wins: 0,
        losses: 0
      };
      customDecks.set(deckId, record);
    }

    scheduleFlush();
    return {
      ok: true,
      deck: serializeDeckBrief(record, true),
      warnings: validation.warnings
    };
  }

  function updateDeckAvatar(user, deckId, avatarUrl) {
    const record = customDecks.get(String(deckId || ""));
    if (!record) return { ok: false, code: "NOT_FOUND", message: "卡组不存在" };
    if (record.ownerId !== String(user.userId) && !user.isAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "无权修改该卡组头像" };
    }
    const cleanUrl = String(avatarUrl || "").trim();
    if (cleanUrl && (!cleanUrl.startsWith("/uploads/avatars/") || cleanUrl.includes(".."))) {
      return { ok: false, code: "INVALID_AVATAR", message: "无效的角色头像地址" };
    }
    record.deck.hero.avatarUrl = cleanUrl.slice(0, 220);
    record.updatedAt = Date.now();
    scheduleFlush();
    return { ok: true, deck: serializeDeckBrief(record, true) };
  }

  function deleteDeck(user, deckId) {
    const id = String(deckId || "");
    const record = customDecks.get(id);
    if (!record) return { ok: false, code: "NOT_FOUND", message: "卡组不存在" };
    if (record.ownerId !== String(user.userId) && !user.isAdmin) {
      return { ok: false, code: "FORBIDDEN", message: "无权删除该卡组" };
    }
    customDecks.delete(id);
    scheduleFlush();
    return { ok: true, deckId: id };
  }

  function reviewDeck(adminUser, deckId, action, feedback = "") {
    const id = String(deckId || "");
    const record = customDecks.get(id);
    if (!record) return { ok: false, code: "NOT_FOUND", message: "卡组不存在" };
    if (action !== "approve" && action !== "reject") {
      return { ok: false, code: "INVALID_ACTION", message: "审核操作只能是 approve 或 reject" };
    }
    if (action === "approve") {
      const recheck = validateDeckPackage(record.deck);
      if (!recheck.ok) {
        return {
          ok: false,
          code: "VALIDATION_FAILED",
          message: "该卡组存在规则错误，无法通过：" + recheck.errors[0],
          errors: recheck.errors
        };
      }
    }
    record.status = action === "approve" ? "approved" : "rejected";
    record.reviewedAt = Date.now();
    record.reviewedBy = sanitizeText(adminUser?.username || "老师", 32) || "老师";
    record.reviewFeedback = sanitizeText(feedback, 500, true);
    record.updatedAt = Date.now();
    scheduleFlush();
    return { ok: true, deck: serializeDeckBrief(record, true) };
  }

  function getAuditPromptForDeck(deckId) {
    const record = getDeckRecord(deckId);
    if (!record) return { ok: false, code: "NOT_FOUND", message: "卡组不存在" };
    const report = validateDeckPackage(record.deck);
    return {
      ok: true,
      deckId: record.deckId,
      prompt: buildTeacherAuditPrompt(record, report)
    };
  }

  function getAiConfigPublic() {
    return {
      configured: Boolean(aiConfig.baseUrl && aiConfig.apiKey),
      baseUrl: aiConfig.baseUrl,
      apiKeyMasked: maskApiKey(aiConfig.apiKey),
      model: aiConfig.model || "gpt-4o-mini",
      updatedAt: aiConfig.updatedAt || 0
    };
  }

  function saveAiConfig({ baseUrl, apiKey, model }) {
    const cleanBase = sanitizeText(baseUrl || "", 240).replace(/\/+$/, "");
    const cleanModel = sanitizeText(model || "gpt-4o-mini", 80) || "gpt-4o-mini";
    const incomingKey = sanitizeText(apiKey || "", 240);
    if (cleanBase && !/^https?:\/\//i.test(cleanBase)) {
      return { ok: false, code: "INVALID_URL", message: "API Base URL 必须以 http:// 或 https:// 开头" };
    }
    aiConfig = {
      baseUrl: cleanBase,
      apiKey: incomingKey === "__KEEP__" ? aiConfig.apiKey : incomingKey,
      model: cleanModel,
      updatedAt: Date.now()
    };
    atomicWriteJson(aiConfigFile, aiConfig);
    return { ok: true, config: getAiConfigPublic() };
  }

  async function runAiAutoReview(deckId) {
    const record = customDecks.get(String(deckId || ""));
    if (!record) return { ok: false, code: "NOT_FOUND", message: "卡组不存在" };
    if (!aiConfig.baseUrl || !aiConfig.apiKey) {
      return {
        ok: false,
        code: "AI_NOT_CONFIGURED",
        message: "尚未配置老师审核 AI 接口，可点击「复制给AI审核」手动审核，或先配置 API Key"
      };
    }

    const report = validateDeckPackage(record.deck);
    const prompt = buildTeacherAuditPrompt(record, report);
    const endpoint = aiConfig.baseUrl.endsWith("/chat/completions")
      ? aiConfig.baseUrl
      : `${aiConfig.baseUrl}/chat/completions`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${aiConfig.apiKey}`
        },
        body: JSON.stringify({
          model: aiConfig.model || "gpt-4o-mini",
          temperature: 0.2,
          messages: [
            { role: "system", content: "你是严格、公正的校园 AI 课程卡牌擂台审核官。" },
            { role: "user", content: prompt }
          ]
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        return {
          ok: false,
          code: "AI_HTTP_ERROR",
          message: `审核 AI 接口返回错误 (${resp.status})：${errText.slice(0, 140)}`
        };
      }
      const data = await resp.json();
      const content = sanitizeText(data?.choices?.[0]?.message?.content || "", 3000, true);
      if (!content) {
        return { ok: false, code: "AI_EMPTY_RESPONSE", message: "审核 AI 返回了空内容" };
      }

      const verdictMatch = content.match(/建议通过|建议退回修改/);
      const scoreMatch = content.match(/(\d{1,3})\s*\/\s*100/);
      const aiReview = {
        verdict: verdictMatch ? verdictMatch[0] : "人工复核",
        score: scoreMatch ? Math.min(100, Math.max(0, Number(scoreMatch[1]))) : null,
        rawText: content,
        model: aiConfig.model,
        checkedAt: Date.now()
      };
      record.aiReview = aiReview;
      record.updatedAt = Date.now();
      scheduleFlush();
      return { ok: true, aiReview, deck: serializeDeckBrief(record, true) };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        code: "AI_REQUEST_FAILED",
        message: `调用审核 AI 失败：${err.name === "AbortError" ? "请求超时" : err.message}`
      };
    }
  }

  function ensurePlayerStat(user) {
    const uid = String(user.userId);
    let st = playerStats.get(uid);
    if (!st) {
      st = {
        userId: uid,
        username: sanitizeText(user.username || "同学", 32) || "同学",
        role: sanitizeText(user.role || "student", 24) || "student",
        wins: 0,
        losses: 0,
        streak: 0,
        bestStreak: 0,
        rating: BASE_RATING,
        lastDeckId: "",
        updatedAt: Date.now()
      };
      playerStats.set(uid, st);
    } else if (user.username) {
      st.username = sanitizeText(user.username, 32) || st.username;
    }
    return st;
  }

  function recordMatchResult({ matchId, mode, winner, loser, turns }) {
    const now = Date.now();
    if (winner && winner.userId && !winner.isBot) {
      const ws = ensurePlayerStat(winner);
      ws.wins += 1;
      ws.streak += 1;
      if (ws.streak > ws.bestStreak) ws.bestStreak = ws.streak;
      ws.rating += mode === "pvp" ? 30 : 20;
      if (winner.deckId) ws.lastDeckId = winner.deckId;
      ws.updatedAt = now;
    }
    if (loser && loser.userId && !loser.isBot) {
      const ls = ensurePlayerStat(loser);
      ls.losses += 1;
      ls.streak = 0;
      ls.rating = Math.max(800, ls.rating - (mode === "pvp" ? 15 : 8));
      if (loser.deckId) ls.lastDeckId = loser.deckId;
      ls.updatedAt = now;
    }

    if (winner?.deckId) {
      if (customDecks.has(winner.deckId)) {
        customDecks.get(winner.deckId).wins += 1;
      } else if (officialDecks.has(winner.deckId)) {
        const st = officialDeckStats.get(winner.deckId) || { wins: 0, losses: 0 };
        st.wins += 1;
        officialDeckStats.set(winner.deckId, st);
      }
    }
    if (loser?.deckId) {
      if (customDecks.has(loser.deckId)) {
        customDecks.get(loser.deckId).losses += 1;
      } else if (officialDecks.has(loser.deckId)) {
        const st = officialDeckStats.get(loser.deckId) || { wins: 0, losses: 0 };
        st.losses += 1;
        officialDeckStats.set(loser.deckId, st);
      }
    }

    recentMatches.unshift({
      matchId: String(matchId || makeId("match")),
      mode: mode === "pvp" ? "pvp" : "async",
      winnerId: winner?.userId || "",
      winnerName: sanitizeText(winner?.username || "胜者", 32),
      winnerDeckName: sanitizeText(winner?.deckName || "", 32),
      loserId: loser?.userId || "",
      loserName: sanitizeText(loser?.username || "对手", 32),
      loserDeckName: sanitizeText(loser?.deckName || "", 32),
      turns: Math.max(1, Math.floor(Number(turns) || 1)),
      finishedAt: now
    });
    if (recentMatches.length > MAX_RECENT_MATCHES) {
      recentMatches = recentMatches.slice(0, MAX_RECENT_MATCHES);
    }
    scheduleFlush();
  }

  function deleteUser(userId) {
    const uid = String(userId || "");
    if (!uid) return;
    let changed = false;
    for (const [id, rec] of customDecks.entries()) {
      if (rec.ownerId === uid) {
        customDecks.delete(id);
        changed = true;
      }
    }
    if (playerStats.delete(uid)) changed = true;
    if (changed) scheduleFlush();
  }

  function getRulesMeta() {
    return {
      schemaVersion: SCHEMA_VERSION,
      heroMaxHp: HERO_MAX_HP,
      minDeckCards: MIN_DECK_CARDS,
      maxDeckCards: MAX_DECK_CARDS,
      minPoolItems: MIN_POOL_ITEMS,
      maxPoolCap: MAX_POOL_CAP,
      maxDecksPerUser: MAX_DECKS_PER_USER,
      costBudgetCaps: COST_BUDGET_CAPS,
      questionTypes: QUESTION_TYPES,
      passives: HERO_PASSIVES,
      effects: Object.fromEntries(
        Object.entries(EFFECT_CATALOG).map(([k, v]) => [
          k,
          {
            type: v.type,
            name: v.name,
            tier: v.tier,
            minKnowledge: v.minKnowledge,
            allowedKinds: v.allowedKinds,
            minValue: v.minValue,
            maxValue: v.maxValue,
            hasTurns: v.hasTurns,
            minTurns: v.minTurns || 0,
            maxTurns: v.maxTurns || 0
          }
        ])
      )
    };
  }

  function getBootstrap(user) {
    const isAdmin = !!user?.isAdmin;
    return {
      approvedDecks: listApprovedDecks(),
      myDecks: user?.userId ? listUserDecks(user.userId) : [],
      leaderboard: getLeaderboard(20),
      champion: getChampion(),
      recentMatches: recentMatches.slice(0, 12),
      rulesMeta: getRulesMeta(),
      ...(isAdmin ? { pendingCount: getPendingCount(), aiConfig: getAiConfigPublic() } : {})
    };
  }

  loadInitialState();

  return {
    getDeckRecord,
    serializeDeckBrief,
    listApprovedDecks,
    listUserDecks,
    listAdminQueue,
    getPendingCount,
    getLeaderboard,
    getChampion,
    getBootstrap,
    getRulesMeta,
    submitDeck,
    updateDeckAvatar,
    deleteDeck,
    reviewDeck,
    getAuditPromptForDeck,
    getAiConfigPublic,
    saveAiConfig,
    runAiAutoReview,
    recordMatchResult,
    deleteUser,
    flushSync
  };
}

module.exports = {
  createCardArenaStore
};
