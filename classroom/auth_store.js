"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const TEACHER_USER_ID = "usr_teacher_admin";
const TEACHER_ACCOUNT = process.env.CHAT_TEACHER_ACCOUNT || "teacher";
const TEACHER_DISPLAY_NAME = process.env.CHAT_TEACHER_DISPLAY_NAME || "教师(超管)";
const ROLE_SUPER_ADMIN = "super_admin";
const ROLE_TEACHER = "teacher";
const ROLE_STUDENT = "student";
const FORBIDDEN_NAMES = new Set(["系统", "管理员", "教师机", "system", "admin", "全员广播"]);
const RESERVED_ACCOUNTS = new Set(["teacher", "admin", "system", "root", "sysadmin"]);
const GAME_TEMP_GROUP_IDS = new Set(["snake_lobby", "draw_lobby", "arena_lobby", "fps3d_lobby"]);
const DEFAULT_INITIAL_STUDENT_PASSWORD = "123456";
const MAX_CHAT_SESSIONS_DEFAULT = 300;

function isAdminRole(role) {
  return role === ROLE_SUPER_ADMIN || role === ROLE_TEACHER;
}

function isSuperAdminRole(role) {
  return role === ROLE_SUPER_ADMIN;
}

/** Remove invisible control characters and clamp code points safely. */
function sanitizeDisplayText(rawText, maxCodePoints = 120) {
  if (typeof rawText !== "string") return "";
  return Array.from(
    rawText
      .normalize("NFKC")
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
      .replace(/[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g, "")
      .trim()
  ).slice(0, maxCodePoints).join("");
}

/** Normalize display username while filtering impersonation words. */
function sanitizeUsername(rawName, fallback = "规范学员") {
  if (typeof rawName !== "string") return fallback;
  let clean = sanitizeDisplayText(rawName, 64);
  if (!clean) clean = fallback;

  for (const forbidden of FORBIDDEN_NAMES) {
    const escaped = forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    clean = clean.replace(new RegExp(escaped, "gi"), "学员");
  }

  clean = clean.trim();
  if (!clean) clean = fallback;
  return Array.from(clean).slice(0, 16).join("");
}

function normalizeNameKey(rawName) {
  return sanitizeUsername(rawName).normalize("NFKC").trim().toLowerCase();
}

/** Validate and normalize a student or teacher login account identifier. */
function normalizeAccountInput(rawAccount) {
  const clean = sanitizeDisplayText(String(rawAccount || ""), 32);
  return {
    account: clean,
    accountKey: clean.toLowerCase()
  };
}

function isValidAccountFormat(account) {
  if (!account || typeof account !== "string") return false;
  const len = Array.from(account).length;
  if (len < 2 || len > 32) return false;
  // Block delimiters, whitespace, quotes, path separators, HTML chars
  return !/[\s,;:"'`\\/<>@|?*]/.test(account);
}

function validatePassword(rawPassword, minLen = 4) {
  if (typeof rawPassword !== "string") {
    return { ok: false, message: "密码格式无效" };
  }
  if (/[\u0000-\u001F\u007F]/.test(rawPassword)) {
    return { ok: false, message: "密码不能包含控制字符" };
  }
  const trimmedLen = Array.from(rawPassword.trim()).length;
  const rawLen = Array.from(rawPassword).length;
  if (trimmedLen < minLen) {
    return { ok: false, message: `密码至少需要 ${minLen} 位有效字符` };
  }
  if (rawLen > 64) {
    return { ok: false, message: "密码长度不能超过 64 位" };
  }
  return { ok: true, value: rawPassword };
}

/** Hash a password with random 16B salt using Node built-in scrypt. */
function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = crypto.scryptSync(String(plainPassword), salt, 32).toString("hex");
  return `scrypt$${salt}$${key}`;
}

/** Verify a plaintext password against a stored scrypt$salt$hash string. */
function verifyPasswordHash(plainPassword, storedHash) {
  if (typeof plainPassword !== "string" || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const expected = Buffer.from(hexKey, "hex");
    if (expected.length !== 32) return false;
    const derived = crypto.scryptSync(plainPassword, salt, 32);
    return crypto.timingSafeEqual(expected, derived);
  } catch (_) {
    return false;
  }
}

/** Generate an unambiguous initial or temporary random password of configurable length. */
function generateRandomPassword(length = 10) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function readJsonFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[AuthStore Warn] 读取持久化文件失败 (${path.basename(filePath)}):`, err.message);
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

function splitBatchColumns(line) {
  if (line.includes("\t")) {
    return line.split("\t").map((col) => col.trim().replace(/^["']|["']$/g, "").trim());
  }
  if (line.includes(",")) {
    return line.split(",").map((col) => col.trim().replace(/^["']|["']$/g, "").trim());
  }
  if (line.includes("，")) {
    return line.split("，").map((col) => col.trim().replace(/^["']|["']$/g, "").trim());
  }
  return line.trim().split(/\s+/).map((col) => col.trim());
}

/**
 * Create the classroom account, session, group, and message persistence store.
 * Zero external DB dependencies: relies strictly on atomic JSON files in `dataDir`.
 */
function createAuthStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const accountsFile = path.join(dataDir, "accounts.json");
  const groupsFile = path.join(dataDir, "groups.json");
  const messagesFile = path.join(dataDir, "messages.json");

  const envPersistRaw = options.persistChatHistory !== undefined
    ? options.persistChatHistory
    : process.env.CHAT_PERSIST_HISTORY;
  const envPersistDisabled = envPersistRaw === false || envPersistRaw === "0" || String(envPersistRaw).toLowerCase() === "false";
  const maxMessagesPerSession = Math.max(20, Math.min(2000, Number(options.maxMessagesPerSession) || MAX_CHAT_SESSIONS_DEFAULT));
  const tokenTtlMs = Math.max(60 * 1000, Number(options.tokenTtlMs) || 12 * 60 * 60 * 1000);
  const loginFailLimit = Math.max(2, Number(options.loginFailLimit) || 5);
  const ipFailLimit = Math.max(10, Number(options.ipFailLimit) || 25);
  const loginLockMs = Math.max(1000, Number(options.loginLockMs) || 60 * 1000);
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 120));

  const accountsByKey = new Map();   // lowercased account -> account record
  const accountsByUserId = new Map(); // userId -> account record
  const sessionTokens = new Map();    // token -> session object
  const failTracker = new Map();      // key -> { count, lockedUntil, lastAttemptAt }

  let settings = {
    defaultStudentPasswordHash: hashPassword(DEFAULT_INITIAL_STUDENT_PASSWORD),
    defaultStudentPasswordLabel: DEFAULT_INITIAL_STUDENT_PASSWORD,
    teacherInitialPlaintext: "",
    persistChatHistory: !envPersistDisabled,
    maxMessagesPerSession
  };

  let groupsRef = null;
  let messagesRef = null;

  const dirtyFlags = { accounts: false, groups: false, messages: false };
  let flushTimer = null;

  function ensureDataDir() {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  }

  function serializeAccountsPayload() {
    const accountsObj = {};
    for (const acct of accountsByKey.values()) {
      accountsObj[acct.accountKey] = { ...acct };
    }
    return {
      version: 1,
      settings: { ...settings },
      accounts: accountsObj
    };
  }

  function serializeGroupsPayload() {
    const out = [];
    if (groupsRef) {
      for (const g of groupsRef.values()) {
        if (GAME_TEMP_GROUP_IDS.has(g.groupId)) continue;
        out.push({
          groupId: g.groupId,
          name: g.name,
          avatar: g.avatar || "群",
          creatorId: g.creatorId || "system",
          members: Array.from(g.members || []),
          isDefault: !!g.isDefault,
          maxMembers: Math.max(0, Math.min(500, Math.floor(Number(g.maxMembers) || 0))),
          createdAt: Number(g.createdAt || Date.now())
        });
      }
    }
    return { version: 1, groups: out };
  }

  function serializeMessagesPayload() {
    const sessions = {};
    if (messagesRef) {
      for (const [key, list] of messagesRef.entries()) {
        if (!Array.isArray(list) || list.length === 0) continue;
        sessions[key] = list.slice(-settings.maxMessagesPerSession);
      }
    }
    return { version: 1, sessions };
  }

  function flushSync() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    try {
      ensureDataDir();
      if (dirtyFlags.accounts) {
        atomicWriteJson(accountsFile, serializeAccountsPayload());
        dirtyFlags.accounts = false;
      }
      if (dirtyFlags.groups && groupsRef) {
        atomicWriteJson(groupsFile, serializeGroupsPayload());
        dirtyFlags.groups = false;
      }
      if (dirtyFlags.messages && messagesRef && settings.persistChatHistory && !envPersistDisabled) {
        atomicWriteJson(messagesFile, serializeMessagesPayload());
        dirtyFlags.messages = false;
      }
    } catch (err) {
      console.error("[AuthStore Error] 持久化落盘失败:", err.message);
    }
  }

  function scheduleFlush(kind) {
    dirtyFlags[kind] = true;
    if (writeDebounceMs === 0) {
      flushSync();
      return;
    }
    if (!flushTimer) {
      flushTimer = setTimeout(flushSync, writeDebounceMs);
      if (typeof flushTimer.unref === "function") flushTimer.unref();
    }
  }

  function ensureTeacherAccount() {
    const existing = accountsByKey.get(TEACHER_ACCOUNT) || accountsByUserId.get(TEACHER_USER_ID);
    if (existing) {
      if (existing.role !== ROLE_SUPER_ADMIN) {
        existing.role = ROLE_SUPER_ADMIN;
        dirtyFlags.accounts = true;
      }
      accountsByKey.set(existing.accountKey, existing);
      accountsByUserId.set(existing.userId, existing);
      return existing;
    }
    const configuredInitial = String(process.env.CHAT_TEACHER_INITIAL_PASSWORD || "");
    const initPlain = configuredInitial || generateRandomPassword(10);
    const now = Date.now();
    const teacher = {
      userId: TEACHER_USER_ID,
      account: TEACHER_ACCOUNT,
      accountKey: TEACHER_ACCOUNT.toLowerCase(),
      role: ROLE_SUPER_ADMIN,
      username: TEACHER_DISPLAY_NAME,
      note: process.env.CHAT_CLOUD_MODE === "1" ? "云课堂超级管理员" : "本机超级管理员",
      avatar: "管",
      avatarType: "preset",
      statusText: "在线",
      passwordHash: hashPassword(initPlain),
      mustChangePassword: process.env.CHAT_TEACHER_MUST_CHANGE === "1",
      isNameLocked: true,
      disabled: false,
      gameBanned: false,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: 0
    };
    accountsByKey.set(teacher.accountKey, teacher);
    accountsByUserId.set(teacher.userId, teacher);
    settings.teacherInitialPlaintext = configuredInitial ? "" : initPlain;
    dirtyFlags.accounts = true;
    return teacher;
  }

  function loadInitialState(groupsMap, messageStoreMap) {
    groupsRef = groupsMap || new Map();
    messagesRef = messageStoreMap || new Map();

    const savedAccounts = readJsonFileSafe(accountsFile);
    if (savedAccounts && typeof savedAccounts === "object") {
      if (savedAccounts.settings && typeof savedAccounts.settings === "object") {
        settings = {
          ...settings,
          ...savedAccounts.settings,
          maxMessagesPerSession: settings.maxMessagesPerSession
        };
        if (envPersistDisabled) {
          settings.persistChatHistory = false;
        }
      }
      if (savedAccounts.accounts && typeof savedAccounts.accounts === "object") {
        for (const rawAcct of Object.values(savedAccounts.accounts)) {
          if (!rawAcct || !rawAcct.userId || !rawAcct.account) continue;
          const { account, accountKey } = normalizeAccountInput(rawAcct.account);
          const isMaster = rawAcct.userId === TEACHER_USER_ID || accountKey === TEACHER_ACCOUNT;
          const resolvedRole = isMaster
            ? ROLE_SUPER_ADMIN
            : (rawAcct.role === ROLE_TEACHER ? ROLE_TEACHER : ROLE_STUDENT);
          const acct = {
            userId: String(rawAcct.userId),
            account,
            accountKey,
            role: resolvedRole,
            username: isAdminRole(resolvedRole)
              ? (sanitizeDisplayText(rawAcct.username, 16) || "教师")
              : sanitizeUsername(rawAcct.username || account),
            note: sanitizeDisplayText(rawAcct.note || "", 32),
            avatar: String(rawAcct.avatar || (isAdminRole(resolvedRole) ? "师" : "同")).slice(0, 256) || "同",
            avatarType: rawAcct.avatarType === "custom" ? "custom" : "preset",
            statusText: sanitizeDisplayText(rawAcct.statusText || "在线", 30) || "在线",
            passwordHash: String(rawAcct.passwordHash || ""),
            mustChangePassword: !!rawAcct.mustChangePassword,
            isNameLocked: resolvedRole === ROLE_STUDENT ? rawAcct.isNameLocked !== false : false,
            disabled: isMaster ? false : !!rawAcct.disabled,
            gameBanned: resolvedRole === ROLE_STUDENT ? !!rawAcct.gameBanned : false,
            createdAt: Number(rawAcct.createdAt || Date.now()),
            updatedAt: Number(rawAcct.updatedAt || Date.now()),
            lastLoginAt: Number(rawAcct.lastLoginAt || 0)
          };
          accountsByKey.set(acct.accountKey, acct);
          accountsByUserId.set(acct.userId, acct);
        }
      }
    }

    ensureTeacherAccount();

    const savedGroups = readJsonFileSafe(groupsFile);
    if (savedGroups && Array.isArray(savedGroups.groups)) {
      for (const rawGroup of savedGroups.groups) {
        if (!rawGroup || !rawGroup.groupId || GAME_TEMP_GROUP_IDS.has(rawGroup.groupId)) continue;
        const existing = groupsRef.get(rawGroup.groupId);
        const members = new Set(
          (Array.isArray(rawGroup.members) ? rawGroup.members : [])
            .filter((uid) => accountsByUserId.has(uid))
        );
        groupsRef.set(rawGroup.groupId, {
          groupId: String(rawGroup.groupId),
          name: sanitizeDisplayText(rawGroup.name || existing?.name || "讨论组", 20) || "讨论组",
          avatar: String(rawGroup.avatar || existing?.avatar || "群").slice(0, 16) || "群",
          creatorId: String(rawGroup.creatorId || existing?.creatorId || "system"),
          members,
          isDefault: !!(rawGroup.isDefault || existing?.isDefault),
          maxMembers: Math.max(0, Math.min(500, Math.floor(Number(rawGroup.maxMembers ?? existing?.maxMembers) || 0))),
          createdAt: Number(rawGroup.createdAt || existing?.createdAt || Date.now())
        });
      }
    }

    if (settings.persistChatHistory && !envPersistDisabled) {
      const savedMessages = readJsonFileSafe(messagesFile);
      if (savedMessages && savedMessages.sessions && typeof savedMessages.sessions === "object") {
        for (const [sKey, list] of Object.entries(savedMessages.sessions)) {
          if (!Array.isArray(list)) continue;
          messagesRef.set(sKey, list.slice(-settings.maxMessagesPerSession));
        }
      }
    }

    if (dirtyFlags.accounts) {
      flushSync();
    }
  }

  function getAccountByUserId(userId) {
    return accountsByUserId.get(String(userId || "")) || null;
  }

  function getAccountByLogin(rawAccount) {
    const { accountKey } = normalizeAccountInput(rawAccount);
    return accountsByKey.get(accountKey) || null;
  }

  function listAllAccounts({ includeTeacher = true, includeDisabled = true } = {}) {
    const result = [];
    const roleRank = { [ROLE_SUPER_ADMIN]: 0, [ROLE_TEACHER]: 1, [ROLE_STUDENT]: 2 };
    for (const acct of accountsByKey.values()) {
      if (!includeTeacher && isAdminRole(acct.role)) continue;
      if (!includeDisabled && acct.disabled) continue;
      result.push(acct);
    }
    result.sort((a, b) => {
      const ra = roleRank[a.role] ?? 2;
      const rb = roleRank[b.role] ?? 2;
      if (ra !== rb) return ra - rb;
      return a.account.localeCompare(b.account, "zh-CN", { numeric: true });
    });
    return result;
  }

  function isNameUsedByAnotherAccount(nameKey, excludeUserId = "") {
    if (!nameKey) return false;
    for (const acct of accountsByKey.values()) {
      if (acct.userId === excludeUserId || acct.disabled) continue;
      if (normalizeNameKey(acct.username) === nameKey) return true;
    }
    return false;
  }

  function createUniqueUserId(accountKey, role = ROLE_STUDENT) {
    const prefix = role === ROLE_TEACHER ? "tch" : "stu";
    const asciiOnly = /^[a-z0-9_-]+$/.test(accountKey);
    const base = asciiOnly
      ? `${prefix}_${accountKey.slice(0, 24)}`
      : `${prefix}_${crypto.createHash("sha1").update(accountKey).digest("hex").slice(0, 10)}`;
    if (!accountsByUserId.has(base)) return base;
    return `${base}_${crypto.randomBytes(4).toString("hex")}`;
  }

  function parseBatchAccountsInput(rawText) {
    const lines = String(rawText || "").split(/\r?\n/);
    const rows = [];
    const seenKeys = new Set();

    let checkedFirst = false;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      const cols = splitBatchColumns(trimmed);

      if (!checkedFirst) {
        checkedFirst = true;
        const c0 = (cols[0] || "").toLowerCase();
        const c1 = (cols[1] || "").toLowerCase();
        if (
          /^(账号|学号|username|account|id)$/.test(c0) ||
          /^(姓名|昵称|name|username)$/.test(c1)
        ) {
          continue;
        }
      }

      const { account, accountKey } = normalizeAccountInput(cols[0] || "");
      const rawName = cols[1] || "";
      const rawPassword = cols[2] || "";
      const rawNote = cols[3] || "";
      const lineNo = i + 1;

      if (!isValidAccountFormat(account) || RESERVED_ACCOUNTS.has(accountKey)) {
        rows.push({
          lineNo,
          account,
          username: rawName,
          hasCustomPassword: false,
          note: rawNote,
          status: "invalid",
          reason: RESERVED_ACCOUNTS.has(accountKey) ? "系统保留账号名不可用于学生" : "账号需为 2~32 位且不含空格或特殊符号"
        });
        continue;
      }

      if (!sanitizeDisplayText(rawName, 16)) {
        rows.push({
          lineNo,
          account,
          username: "",
          hasCustomPassword: false,
          note: rawNote,
          status: "invalid",
          reason: "缺少学生姓名（需至少两列：账号、姓名）"
        });
        continue;
      }

      const username = sanitizeUsername(rawName, account);
      const note = sanitizeDisplayText(rawNote, 32);

      if (rawPassword) {
        const pwCheck = validatePassword(rawPassword, 4);
        if (!pwCheck.ok) {
          rows.push({
            lineNo,
            account,
            username,
            hasCustomPassword: true,
            note,
            status: "invalid",
            reason: pwCheck.message
          });
          continue;
        }
      }

      if (seenKeys.has(accountKey)) {
        rows.push({
          lineNo,
          account,
          username,
          hasCustomPassword: !!rawPassword,
          note,
          status: "conflict_duplicate",
          reason: "导入文本内账号重复"
        });
        continue;
      }
      seenKeys.add(accountKey);

      const existing = accountsByKey.get(accountKey);
      rows.push({
        lineNo,
        account,
        accountKey,
        username,
        password: rawPassword || "",
        hasCustomPassword: !!rawPassword,
        note,
        status: existing ? "conflict_existing" : "ready",
        reason: existing ? `账号已存在（当前姓名：${existing.username}）` : "可创建"
      });
    }

    return {
      rows: rows.map(({ password, accountKey, ...pub }) => pub),
      _internalRows: rows
    };
  }

  function createSingleAccount(
    { account: rawAccount, username: rawName, password: rawPass, note: rawNote = "", role: rawRole = ROLE_STUDENT },
    actor = { isSuperAdmin: true }
  ) {
    const role = rawRole === ROLE_TEACHER ? ROLE_TEACHER : ROLE_STUDENT;
    if (rawRole !== undefined && rawRole !== ROLE_STUDENT && rawRole !== ROLE_TEACHER) {
      return { ok: false, code: "INVALID_ROLE", message: "不支持的账号角色类型" };
    }
    if (role === ROLE_TEACHER && !actor?.isSuperAdmin) {
      return { ok: false, code: "SUPER_ADMIN_ONLY", message: "仅超级管理员可添加或创建教师管理员账号" };
    }

    const { account, accountKey } = normalizeAccountInput(rawAccount);
    if (!isValidAccountFormat(account) || RESERVED_ACCOUNTS.has(accountKey)) {
      return {
        ok: false,
        code: "INVALID_ACCOUNT",
        message: RESERVED_ACCOUNTS.has(accountKey)
          ? "该账号为系统保留名，请更换其他账号"
          : "账号需为 2~32 位字符且不能包含空格或斜杠"
      };
    }
    if (accountsByKey.has(accountKey)) {
      return { ok: false, code: "ACCOUNT_EXISTS", message: `账号「${account}」已存在` };
    }
    const cleanName = sanitizeDisplayText(rawName, 16);
    if (!cleanName) {
      return {
        ok: false,
        code: "INVALID_USERNAME",
        message: role === ROLE_TEACHER ? "教师显示名不能为空" : "学生姓名不能为空"
      };
    }

    let generatedPassword = "";
    let passwordHash = settings.defaultStudentPasswordHash;
    if (role === ROLE_TEACHER) {
      if (rawPass) {
        const pwCheck = validatePassword(rawPass, 6);
        if (!pwCheck.ok) {
          return { ok: false, code: "INVALID_PASSWORD", message: `教师密码要求：${pwCheck.message}` };
        }
        passwordHash = hashPassword(pwCheck.value);
      } else {
        generatedPassword = generateRandomPassword(8);
        passwordHash = hashPassword(generatedPassword);
      }
    } else if (rawPass) {
      const pwCheck = validatePassword(rawPass, 4);
      if (!pwCheck.ok) {
        return { ok: false, code: "INVALID_PASSWORD", message: pwCheck.message };
      }
      passwordHash = hashPassword(pwCheck.value);
    }

    const now = Date.now();
    const displayName = role === ROLE_TEACHER
      ? cleanName
      : sanitizeUsername(cleanName, account);
    const record = {
      userId: createUniqueUserId(accountKey, role),
      account,
      accountKey,
      role,
      username: displayName,
      note: sanitizeDisplayText(rawNote, 32),
      avatar: Array.from(displayName)[0] || (role === ROLE_TEACHER ? "师" : "同"),
      avatarType: "preset",
      statusText: "在线",
      passwordHash,
      mustChangePassword: true,
      isNameLocked: role === ROLE_STUDENT,
      disabled: false,
      gameBanned: false,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: 0
    };

    accountsByKey.set(record.accountKey, record);
    accountsByUserId.set(record.userId, record);
    scheduleFlush("accounts");
    return {
      ok: true,
      account: record,
      temporaryPassword: generatedPassword || undefined
    };
  }

  function importBatchAccounts(rawText, { conflictMode = "skip" } = {}) {
    const parsed = parseBatchAccountsInput(rawText);
    const created = [];
    const updated = [];
    const skipped = [];
    const invalid = [];

    for (const row of parsed._internalRows) {
      if (row.status === "invalid" || row.status === "conflict_duplicate") {
        invalid.push({ lineNo: row.lineNo, account: row.account, reason: row.reason });
        continue;
      }
      if (row.status === "conflict_existing") {
        const existing = accountsByKey.get(row.accountKey);
        if (conflictMode === "update_name" && existing && existing.role === ROLE_STUDENT) {
          existing.username = row.username;
          if (row.note) existing.note = row.note;
          if (row.password) {
            existing.passwordHash = hashPassword(row.password);
            existing.mustChangePassword = true;
          }
          existing.updatedAt = Date.now();
          updated.push(existing);
        } else {
          skipped.push({ lineNo: row.lineNo, account: row.account, reason: row.reason });
        }
        continue;
      }

      const res = createSingleAccount({
        account: row.account,
        username: row.username,
        password: row.password,
        note: row.note,
        role: ROLE_STUDENT
      });
      if (res.ok) {
        created.push(res.account);
      } else {
        invalid.push({ lineNo: row.lineNo, account: row.account, reason: res.message });
      }
    }

    if (created.length > 0 || updated.length > 0) {
      scheduleFlush("accounts");
    }

    return {
      ok: true,
      createdCount: created.length,
      updatedCount: updated.length,
      skippedCount: skipped.length,
      invalidCount: invalid.length,
      created,
      updated,
      skipped,
      invalid
    };
  }

  function updateAccountByAdmin(userId, patch = {}, actor = { isSuperAdmin: true }) {
    const acct = accountsByUserId.get(String(userId || ""));
    if (!acct) {
      return { ok: false, code: "NOT_FOUND", message: "未找到对应账号" };
    }
    if (acct.role === ROLE_SUPER_ADMIN && !actor?.isSuperAdmin) {
      return { ok: false, code: "SUPER_ADMIN_ONLY", message: "普通管理员无权修改超级管理员账号" };
    }
    if (acct.role === ROLE_TEACHER && !actor?.isSuperAdmin) {
      return { ok: false, code: "SUPER_ADMIN_ONLY", message: "仅本机超级管理员可管理教师管理员账号" };
    }

    if (patch.username !== undefined) {
      const requested = isAdminRole(acct.role)
        ? (sanitizeDisplayText(patch.username, 16) || "教师")
        : sanitizeUsername(patch.username, acct.username);
      if (acct.role === ROLE_STUDENT && isNameUsedByAnotherAccount(normalizeNameKey(requested), acct.userId)) {
        return { ok: false, code: "USERNAME_TAKEN", message: `姓名「${requested}」已被其他同学使用` };
      }
      acct.username = requested;
    }
    if (patch.note !== undefined) {
      acct.note = sanitizeDisplayText(patch.note, 32);
    }
    if (patch.isNameLocked !== undefined && acct.role === ROLE_STUDENT) {
      acct.isNameLocked = !!patch.isNameLocked;
    }
    let revokedTokens = [];
    if (patch.disabled !== undefined) {
      if (acct.role === ROLE_SUPER_ADMIN) {
        return { ok: false, code: "FORBIDDEN", message: "本机超级管理员主账号不可禁用" };
      }
      acct.disabled = !!patch.disabled;
      if (acct.disabled) {
        revokedTokens = revokeUserTokens(acct.userId);
      }
    }
    if (patch.gameBanned !== undefined) {
      if (isAdminRole(acct.role)) {
        return { ok: false, code: "FORBIDDEN", message: "管理员账号不可设置为禁止游戏" };
      }
      acct.gameBanned = !!patch.gameBanned;
    }
    acct.updatedAt = Date.now();
    scheduleFlush("accounts");
    return { ok: true, account: acct, revokedTokens };
  }

  function resetAccountPassword(userId, actor = { isSuperAdmin: true }) {
    const acct = accountsByUserId.get(String(userId || ""));
    if (!acct) return { ok: false, code: "NOT_FOUND", message: "未找到对应账号" };
    if (acct.role === ROLE_SUPER_ADMIN) {
      return { ok: false, code: "FORBIDDEN", message: "超级管理员密码请从安全设置中修改" };
    }
    if (acct.role === ROLE_TEACHER) {
      if (!actor?.isSuperAdmin) {
        return { ok: false, code: "SUPER_ADMIN_ONLY", message: "仅本机超级管理员可重置教师管理员密码" };
      }
      const tempPass = generateRandomPassword(8);
      acct.passwordHash = hashPassword(tempPass);
      acct.mustChangePassword = true;
      acct.updatedAt = Date.now();
      const revokedTokens = revokeUserTokens(acct.userId);
      scheduleFlush("accounts");
      return { ok: true, account: acct, revokedTokens, temporaryPassword: tempPass };
    }
    acct.passwordHash = settings.defaultStudentPasswordHash;
    acct.mustChangePassword = true;
    acct.updatedAt = Date.now();
    const revokedTokens = revokeUserTokens(acct.userId);
    scheduleFlush("accounts");
    return { ok: true, account: acct, revokedTokens };
  }

  function deleteAccountByAdmin(userId, actor = { isSuperAdmin: true }) {
    const acct = accountsByUserId.get(String(userId || ""));
    if (!acct) return { ok: false, code: "NOT_FOUND", message: "未找到对应账号" };
    if (acct.role === ROLE_SUPER_ADMIN) {
      return { ok: false, code: "FORBIDDEN", message: "本机超级管理员主账号不可删除" };
    }
    if (acct.role === ROLE_TEACHER && !actor?.isSuperAdmin) {
      return { ok: false, code: "SUPER_ADMIN_ONLY", message: "仅本机超级管理员可删除教师管理员账号" };
    }
    const revokedTokens = revokeUserTokens(acct.userId);
    accountsByKey.delete(acct.accountKey);
    accountsByUserId.delete(acct.userId);
    if (groupsRef) {
      let groupsChanged = false;
      for (const g of groupsRef.values()) {
        if (g.members && g.members.delete(acct.userId)) {
          groupsChanged = true;
        }
      }
      if (groupsChanged) scheduleFlush("groups");
    }
    scheduleFlush("accounts");
    return { ok: true, deletedUserId: acct.userId, account: acct.account, role: acct.role, revokedTokens };
  }

  function updateAdminSettings(patch = {}) {
    if (patch.defaultStudentPassword !== undefined) {
      const check = validatePassword(String(patch.defaultStudentPassword), 4);
      if (!check.ok) {
        return { ok: false, code: "INVALID_PASSWORD", message: `默认初始${check.message}` };
      }
      settings.defaultStudentPasswordHash = hashPassword(check.value);
      settings.defaultStudentPasswordLabel = check.value;
    }
    if (patch.teacherPassword !== undefined) {
      const check = validatePassword(String(patch.teacherPassword), 6);
      if (!check.ok) {
        return { ok: false, code: "INVALID_PASSWORD", message: `教师密码要求：${check.message}` };
      }
      const teacher = ensureTeacherAccount();
      teacher.passwordHash = hashPassword(check.value);
      teacher.updatedAt = Date.now();
      settings.teacherInitialPlaintext = "";
    }
    if (patch.persistChatHistory !== undefined && !envPersistDisabled) {
      settings.persistChatHistory = !!patch.persistChatHistory;
    }
    scheduleFlush("accounts");
    return { ok: true, settings: getPublicAdminSettings() };
  }

  function getPublicAdminSettings() {
    return {
      defaultStudentPasswordLabel: settings.defaultStudentPasswordLabel,
      hasTeacherInitialPlaintext: Boolean(settings.teacherInitialPlaintext),
      teacherInitialPlaintext: settings.teacherInitialPlaintext || "",
      persistChatHistory: !!settings.persistChatHistory && !envPersistDisabled,
      persistForcedOffByEnv: !!envPersistDisabled,
      maxMessagesPerSession: settings.maxMessagesPerSession
    };
  }

  function checkRateLimit(key, limit, now) {
    const entry = failTracker.get(key);
    if (!entry) return { blocked: false, retryAfterSec: 0 };
    if (entry.lockedUntil > now) {
      return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
    }
    if (now - entry.lastAttemptAt > loginLockMs) {
      failTracker.delete(key);
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  function recordLoginFailure(key, limit, now) {
    const entry = failTracker.get(key) || { count: 0, lockedUntil: 0, lastAttemptAt: now };
    if (now - entry.lastAttemptAt > loginLockMs) {
      entry.count = 0;
      entry.lockedUntil = 0;
    }
    entry.count += 1;
    entry.lastAttemptAt = now;
    if (entry.count >= limit) {
      entry.lockedUntil = now + loginLockMs;
    }
    failTracker.set(key, entry);
  }

  function issueSessionToken(accountRecord, clientIP = "", options = {}) {
    const token = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const isAdmin = isAdminRole(accountRecord.role);
    const isSuperAdmin = isSuperAdminRole(accountRecord.role) && (!!options.isHostOrigin || !!options.allowRemoteSuperAdmin);
    const session = {
      token,
      userId: accountRecord.userId,
      account: accountRecord.account,
      role: accountRecord.role,
      isAdmin,
      isSuperAdmin,
      clientIP,
      createdAt: now,
      expiresAt: now + tokenTtlMs
    };
    sessionTokens.set(token, session);
    return session;
  }

  function verifySessionToken(token) {
    if (!token || typeof token !== "string") return null;
    const session = sessionTokens.get(token);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
      sessionTokens.delete(token);
      return null;
    }
    const acct = accountsByUserId.get(session.userId);
    if (!acct || acct.disabled) {
      sessionTokens.delete(token);
      return null;
    }
    return { session, account: acct };
  }

  function revokeSessionToken(token) {
    if (!token) return false;
    return sessionTokens.delete(token);
  }

  function revokeUserTokens(userId, exceptToken = "") {
    const revoked = [];
    for (const [tok, session] of sessionTokens.entries()) {
      if (session.userId === userId && tok !== exceptToken) {
        sessionTokens.delete(tok);
        revoked.push(tok);
      }
    }
    return revoked;
  }

  function authenticateLogin(rawAccount, rawPassword, clientIP = "unknown") {
    const { accountKey } = normalizeAccountInput(rawAccount);
    const now = Date.now();
    const ipKey = `ip:${clientIP}`;
    const accKey = `acc:${clientIP}:${accountKey}`;

    const ipGate = checkRateLimit(ipKey, ipFailLimit, now);
    if (ipGate.blocked) {
      return { ok: false, status: 429, code: "RATE_LIMITED", message: `尝试次数过多，请 ${ipGate.retryAfterSec} 秒后再试` };
    }
    const accGate = checkRateLimit(accKey, loginFailLimit, now);
    if (accGate.blocked) {
      return { ok: false, status: 429, code: "RATE_LIMITED", message: `密码连续错误次数过多，请 ${accGate.retryAfterSec} 秒后再试` };
    }

    if (!accountKey || typeof rawPassword !== "string" || !rawPassword) {
      return { ok: false, status: 400, code: "MISSING_CREDENTIALS", message: "请输入账号和密码" };
    }

    const acct = accountsByKey.get(accountKey);
    if (!acct || !verifyPasswordHash(rawPassword, acct.passwordHash)) {
      recordLoginFailure(ipKey, ipFailLimit, now);
      recordLoginFailure(accKey, loginFailLimit, now);
      return { ok: false, status: 401, code: "INVALID_CREDENTIALS", message: "账号或密码错误" };
    }

    if (acct.disabled) {
      return { ok: false, status: 403, code: "ACCOUNT_DISABLED", message: "该账号已被教师禁用，请联系老师处理" };
    }

    failTracker.delete(accKey);
    acct.lastLoginAt = now;
    scheduleFlush("accounts");
    return { ok: true, account: acct };
  }

  function changeOwnPassword(userId, oldPassword, newPassword) {
    const acct = accountsByUserId.get(String(userId || ""));
    if (!acct) return { ok: false, code: "NOT_FOUND", message: "账号不存在" };
    if (acct.disabled) return { ok: false, code: "ACCOUNT_DISABLED", message: "账号已被禁用" };
    if (!verifyPasswordHash(String(oldPassword || ""), acct.passwordHash)) {
      return { ok: false, code: "WRONG_PASSWORD", message: "原密码输入不正确" };
    }
    const minLen = isAdminRole(acct.role) ? 6 : 4;
    const check = validatePassword(newPassword, minLen);
    if (!check.ok) {
      return { ok: false, code: "INVALID_PASSWORD", message: check.message };
    }
    acct.passwordHash = hashPassword(check.value);
    acct.mustChangePassword = false;
    acct.updatedAt = Date.now();
    if (acct.role === ROLE_SUPER_ADMIN) {
      settings.teacherInitialPlaintext = "";
    }
    scheduleFlush("accounts");
    return { ok: true, account: acct };
  }

  function updateOwnProfile(userId, patch = {}) {
    const acct = accountsByUserId.get(String(userId || ""));
    if (!acct) return { ok: false, code: "NOT_FOUND", message: "账号不存在" };

    if (patch.username !== undefined) {
      if (acct.isNameLocked && acct.role === ROLE_STUDENT) {
        return {
          ok: false,
          code: "NAME_LOCKED",
          message: "老师已协助完成实名核验，昵称暂时不能自行修改。"
        };
      }
      const requested = isAdminRole(acct.role)
        ? (sanitizeDisplayText(patch.username, 16) || "教师")
        : sanitizeUsername(patch.username, acct.username);
      if (acct.role === ROLE_STUDENT && isNameUsedByAnotherAccount(normalizeNameKey(requested), acct.userId)) {
        return {
          ok: false,
          code: "USERNAME_TAKEN",
          message: `昵称「${requested}」已被其他同学使用，请更换一个昵称。`,
          currentUsername: acct.username
        };
      }
      acct.username = requested;
    }

    if (patch.avatar !== undefined) {
      const nextAvatar = String(patch.avatar || "").slice(0, 256);
      if (nextAvatar) acct.avatar = nextAvatar;
    }
    if (patch.avatarType !== undefined) {
      acct.avatarType = patch.avatarType === "custom" ? "custom" : "preset";
    }
    if (patch.statusText !== undefined) {
      acct.statusText = sanitizeDisplayText(patch.statusText, 30);
    }

    acct.updatedAt = Date.now();
    scheduleFlush("accounts");
    return { ok: true, account: acct };
  }

  function markGroupChanged() {
    scheduleFlush("groups");
  }

  function appendChatMessage(sessionKey, msg) {
    if (!messagesRef) return;
    if (!messagesRef.has(sessionKey)) {
      messagesRef.set(sessionKey, []);
    }
    const list = messagesRef.get(sessionKey);
    list.push(msg);
    while (list.length > settings.maxMessagesPerSession) {
      list.shift();
    }
    if (settings.persistChatHistory && !envPersistDisabled) {
      scheduleFlush("messages");
    }
  }

  function clearAllChatMessages() {
    if (messagesRef) {
      messagesRef.clear();
    }
    if (settings.persistChatHistory && !envPersistDisabled) {
      dirtyFlags.messages = true;
      flushSync();
    } else if (fs.existsSync(messagesFile)) {
      try { fs.unlinkSync(messagesFile); } catch (_) {}
    }
  }

  function serializeForClient(acct, overrides = {}, includeHandRaise = false) {
    if (!acct) return null;
    const isAdmin = isAdminRole(acct.role);
    const isSuperAdmin = isSuperAdminRole(acct.role);
    return {
      userId: acct.userId,
      account: acct.account,
      role: acct.role,
      username: acct.username,
      note: acct.note || "",
      avatar: acct.avatar,
      avatarType: acct.avatarType || "preset",
      statusText: acct.statusText || "",
      isAdmin,
      isSuperAdmin,
      isMuted: !!overrides.isMuted,
      isNameLocked: !!acct.isNameLocked,
      disabled: !!acct.disabled,
      gameBanned: isAdminRole(acct.role) ? false : !!acct.gameBanned,
      mustChangePassword: !!acct.mustChangePassword,
      coolingUntil: Number(overrides.coolingUntil || 0),
      isOnline: overrides.isOnline !== false,
      lastSeen: Number(overrides.lastSeen ?? acct.lastLoginAt ?? acct.updatedAt ?? 0),
      handRaise: includeHandRaise ? (overrides.handRaise || null) : undefined,
      ...overrides
    };
  }

  function serializeForAdmin(acct, runtime = {}) {
    if (!acct) return null;
    return {
      userId: acct.userId,
      account: acct.account,
      role: acct.role,
      isAdmin: isAdminRole(acct.role),
      isSuperAdmin: isSuperAdminRole(acct.role),
      username: acct.username,
      note: acct.note || "",
      avatar: acct.avatar,
      avatarType: acct.avatarType || "preset",
      statusText: acct.statusText || "",
      isNameLocked: !!acct.isNameLocked,
      disabled: !!acct.disabled,
      gameBanned: isAdminRole(acct.role) ? false : !!acct.gameBanned,
      mustChangePassword: !!acct.mustChangePassword,
      createdAt: acct.createdAt,
      updatedAt: acct.updatedAt,
      lastLoginAt: acct.lastLoginAt,
      isOnline: !!runtime.isOnline,
      isMuted: !!runtime.isMuted,
      economy: runtime.economy || undefined
    };
  }

  return {
    TEACHER_USER_ID,
    TEACHER_ACCOUNT,
    ROLE_SUPER_ADMIN,
    ROLE_TEACHER,
    ROLE_STUDENT,
    isAdminRole,
    isSuperAdminRole,
    loadInitialState,
    flushSync,
    ensureTeacherAccount,
    getAccountByUserId,
    getAccountByLogin,
    listAllAccounts,
    parseBatchAccountsInput,
    createSingleAccount,
    importBatchAccounts,
    updateAccountByAdmin,
    resetAccountPassword,
    resetStudentPassword: (userId, actor) => resetAccountPassword(userId, actor),
    deleteAccountByAdmin,
    deleteStudentAccount: (userId, actor) => deleteAccountByAdmin(userId, actor),
    updateAdminSettings,
    getPublicAdminSettings,
    issueSessionToken,
    verifySessionToken,
    revokeSessionToken,
    revokeUserTokens,
    authenticateLogin,
    changeOwnPassword,
    updateOwnProfile,
    markGroupChanged,
    appendChatMessage,
    clearAllChatMessages,
    serializeForClient,
    serializeForAdmin
  };
}

module.exports = {
  TEACHER_USER_ID,
  TEACHER_ACCOUNT,
  ROLE_SUPER_ADMIN,
  ROLE_TEACHER,
  ROLE_STUDENT,
  isAdminRole,
  isSuperAdminRole,
  GAME_TEMP_GROUP_IDS,
  DEFAULT_INITIAL_STUDENT_PASSWORD,
  sanitizeDisplayText,
  sanitizeUsername,
  normalizeNameKey,
  normalizeAccountInput,
  isValidAccountFormat,
  validatePassword,
  hashPassword,
  verifyPasswordHash,
  createAuthStore
};
