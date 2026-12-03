"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const MAX_TASKS = 300;
const MAX_TASK_TITLE = 60;
const MAX_TASK_DESC = 400;
const MAX_SUBMISSION_NOTE = 400;
const MAX_REVIEW_NOTE = 200;

function readJsonFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.trim()) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[TaskStore Warn] 读取任务持久化文件失败 (${path.basename(filePath)}):`, err.message);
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

function sanitizeText(raw, maxLen) {
  return String(raw || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim()
    .slice(0, maxLen);
}

function sanitizeAttachment(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = raw.kind === "image" ? "image" : (raw.kind === "file" ? "file" : "");
  const url = String(raw.url || "").trim();
  const expectedPrefix = kind === "image" ? "/uploads/images/" : "/uploads/files/";
  if (!kind || !url.startsWith(expectedPrefix) || url.includes("..") || url.includes("\\")) {
    return null;
  }
  const name = sanitizeText(raw.name || "附件", 80) || "附件";
  const ext = sanitizeText(raw.ext || "", 16).toLowerCase();
  const size = Math.max(0, Math.min(4 * 1024 * 1024, Math.floor(Number(raw.size) || 0)));
  return { kind, url, name, ext, size };
}

function createTaskStore(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), "data");
  const tasksFile = path.join(dataDir, "tasks.json");
  const writeDebounceMs = Math.max(0, Number(options.writeDebounceMs ?? 120));

  const tasksMap = new Map();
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
    const out = [];
    for (const task of tasksMap.values()) {
      out.push(task);
    }
    atomicWriteJson(tasksFile, { version: 1, tasks: out });
    dirty = false;
  }

  function loadInitialState() {
    tasksMap.clear();
    const saved = readJsonFileSafe(tasksFile);
    if (saved && Array.isArray(saved.tasks)) {
      for (const raw of saved.tasks) {
        if (!raw || !raw.taskId || !raw.groupId) continue;
        const subs = {};
        if (raw.submissions && typeof raw.submissions === "object") {
          for (const [uid, s] of Object.entries(raw.submissions)) {
            if (!s || !uid) continue;
            subs[uid] = {
              userId: String(s.userId || uid),
              username: sanitizeText(s.username || "同学", 24) || "同学",
              avatar: String(s.avatar || "同").slice(0, 128),
              note: sanitizeText(s.note || "", MAX_SUBMISSION_NOTE),
              attachment: sanitizeAttachment(s.attachment),
              status: ["approved", "pending", "rejected"].includes(s.status) ? s.status : "pending",
              submittedAt: Number(s.submittedAt) || Date.now(),
              reviewedAt: Number(s.reviewedAt) || 0,
              reviewedBy: sanitizeText(s.reviewedBy || "", 24),
              reviewNote: sanitizeText(s.reviewNote || "", MAX_REVIEW_NOTE),
              rewardGranted: !!s.rewardGranted
            };
          }
        }
        tasksMap.set(String(raw.taskId), {
          taskId: String(raw.taskId),
          groupId: String(raw.groupId),
          title: sanitizeText(raw.title || "课堂任务", MAX_TASK_TITLE) || "课堂任务",
          description: sanitizeText(raw.description || "", MAX_TASK_DESC),
          mode: raw.mode === "review" ? "review" : "checkin",
          rewardPoints: Math.max(1, Math.min(1000, Math.floor(Number(raw.rewardPoints) || 50))),
          rewardDropCaseId: String(raw.rewardDropCaseId || "").trim().slice(0, 48),
          rewardDropKeys: Math.max(0, Math.min(5, Math.floor(Number(raw.rewardDropKeys) || 0))),
          status: raw.status === "closed" ? "closed" : "active",
          creatorId: String(raw.creatorId || "system"),
          creatorName: sanitizeText(raw.creatorName || "老师", 24) || "老师",
          createdAt: Number(raw.createdAt) || Date.now(),
          closedAt: Number(raw.closedAt) || 0,
          submissions: subs
        });
      }
    }
    dirty = false;
  }

  function serializeTask(task, { viewerUserId = "", isAdmin = false } = {}) {
    if (!task) return null;
    const allSubs = Object.values(task.submissions || {});
    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    for (const s of allSubs) {
      if (s.status === "approved") approvedCount += 1;
      else if (s.status === "pending") pendingCount += 1;
      else if (s.status === "rejected") rejectedCount += 1;
    }

    const mySub = viewerUserId && task.submissions[viewerUserId]
      ? { ...task.submissions[viewerUserId] }
      : null;

    const result = {
      taskId: task.taskId,
      groupId: task.groupId,
      title: task.title,
      description: task.description,
      mode: task.mode,
      rewardPoints: task.rewardPoints,
      rewardDropCaseId: task.rewardDropCaseId,
      rewardDropKeys: task.rewardDropKeys,
      status: task.status,
      creatorId: task.creatorId,
      creatorName: task.creatorName,
      createdAt: task.createdAt,
      closedAt: task.closedAt,
      approvedCount,
      pendingCount,
      rejectedCount,
      totalSubmissions: allSubs.length,
      mySubmission: mySub
    };

    if (isAdmin) {
      result.submissions = allSubs
        .slice()
        .sort((a, b) => {
          const rank = (s) => (s.status === "pending" ? 0 : (s.status === "rejected" ? 1 : 2));
          const rDiff = rank(a) - rank(b);
          if (rDiff !== 0) return rDiff;
          return (b.submittedAt || 0) - (a.submittedAt || 0);
        });
    }
    return result;
  }

  function createTask(payload = {}) {
    const groupId = String(payload.groupId || "").trim();
    const title = sanitizeText(payload.title, MAX_TASK_TITLE);
    if (!groupId || !title) {
      return { ok: false, code: "INVALID_TASK", message: "任务标题和所属群聊不能为空" };
    }
    const description = sanitizeText(payload.description, MAX_TASK_DESC);
    const mode = payload.mode === "review" ? "review" : "checkin";
    const rawPts = Number(payload.rewardPoints);
    const rewardPoints = Number.isFinite(rawPts)
      ? Math.max(1, Math.min(1000, Math.floor(rawPts)))
      : 50;
    const rewardDropCaseId = String(payload.rewardDropCaseId || "").trim().slice(0, 48);
    const rewardDropKeys = Math.max(0, Math.min(5, Math.floor(Number(payload.rewardDropKeys) || 0)));

    if (tasksMap.size >= MAX_TASKS) {
      const oldestKey = tasksMap.keys().next().value;
      if (oldestKey) tasksMap.delete(oldestKey);
    }

    const task = {
      taskId: makeId("tsk"),
      groupId,
      title,
      description,
      mode,
      rewardPoints,
      rewardDropCaseId,
      rewardDropKeys,
      status: "active",
      creatorId: String(payload.creatorId || "system"),
      creatorName: sanitizeText(payload.creatorName || "老师", 24) || "老师",
      createdAt: Date.now(),
      closedAt: 0,
      submissions: {}
    };
    tasksMap.set(task.taskId, task);
    scheduleFlush();
    return { ok: true, task };
  }

  function getTaskById(taskId) {
    return tasksMap.get(String(taskId || "")) || null;
  }

  function getTasksForGroup(groupId, opts = {}) {
    const gid = String(groupId || "").trim();
    const list = [];
    for (const task of tasksMap.values()) {
      if (task.groupId === gid) {
        list.push(serializeTask(task, opts));
      }
    }
    list.sort((a, b) => {
      if (a.status !== b.status) return a.status === "active" ? -1 : 1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return list;
  }

  function submitTask(taskId, payload = {}) {
    const task = getTaskById(taskId);
    if (!task) {
      return { ok: false, code: "TASK_NOT_FOUND", message: "课堂任务不存在或已被删除" };
    }
    if (task.status !== "active") {
      return { ok: false, code: "TASK_CLOSED", message: "该课堂任务已结束，无法继续提交" };
    }
    const userId = String(payload.userId || "").trim();
    if (!userId) {
      return { ok: false, code: "INVALID_USER", message: "无效的学生账号" };
    }
    const existing = task.submissions[userId];
    if (existing && (existing.status === "approved" || existing.rewardGranted)) {
      return { ok: false, code: "ALREADY_COMPLETED", message: "你已完成该任务并领取过奖励" };
    }

    const note = sanitizeText(payload.note || "", MAX_SUBMISSION_NOTE);
    const attachment = sanitizeAttachment(payload.attachment);
    if (task.mode === "review" && !note && !attachment) {
      return { ok: false, code: "SUBMISSION_EMPTY", message: "审核任务请填写完成说明或上传截图/文件" };
    }

    const now = Date.now();
    const isCheckin = task.mode === "checkin";
    const sub = {
      userId,
      username: sanitizeText(payload.username || "同学", 24) || "同学",
      avatar: String(payload.avatar || "同").slice(0, 128),
      note: note || (isCheckin ? "已完成打卡" : ""),
      attachment,
      status: isCheckin ? "approved" : "pending",
      submittedAt: now,
      reviewedAt: isCheckin ? now : 0,
      reviewedBy: isCheckin ? "system" : "",
      reviewNote: "",
      rewardGranted: isCheckin
    };
    task.submissions[userId] = sub;
    scheduleFlush();
    return {
      ok: true,
      autoApproved: isCheckin,
      task,
      submission: sub
    };
  }

  function reviewSubmission(taskId, payload = {}) {
    const task = getTaskById(taskId);
    if (!task) {
      return { ok: false, code: "TASK_NOT_FOUND", message: "课堂任务不存在" };
    }
    const userId = String(payload.userId || "").trim();
    const sub = task.submissions[userId];
    if (!sub) {
      return { ok: false, code: "SUBMISSION_NOT_FOUND", message: "未找到该同学的任务提交记录" };
    }
    if (sub.rewardGranted || sub.status === "approved") {
      return { ok: false, code: "ALREADY_APPROVED", message: "该同学已通过审核并发放过奖励" };
    }
    const decision = payload.decision === "reject" ? "reject" : "approve";
    const now = Date.now();
    sub.reviewedAt = now;
    sub.reviewedBy = sanitizeText(payload.reviewerName || "老师", 24) || "老师";
    sub.reviewNote = sanitizeText(payload.reviewNote || "", MAX_REVIEW_NOTE);

    let newlyRewarded = false;
    if (decision === "approve") {
      sub.status = "approved";
      sub.rewardGranted = true;
      newlyRewarded = true;
    } else {
      sub.status = "rejected";
      sub.rewardGranted = false;
    }
    scheduleFlush();
    return { ok: true, decision, newlyRewarded, task, submission: sub };
  }

  function setTaskStatus(taskId, status) {
    const task = getTaskById(taskId);
    if (!task) {
      return { ok: false, code: "TASK_NOT_FOUND", message: "课堂任务不存在" };
    }
    task.status = status === "closed" ? "closed" : "active";
    task.closedAt = task.status === "closed" ? Date.now() : 0;
    scheduleFlush();
    return { ok: true, task };
  }

  function deleteTask(taskId) {
    const existed = tasksMap.delete(String(taskId || ""));
    if (existed) scheduleFlush();
    return existed;
  }

  function deleteTasksByGroup(groupId) {
    const gid = String(groupId || "").trim();
    let count = 0;
    for (const [tid, task] of tasksMap.entries()) {
      if (task.groupId === gid) {
        tasksMap.delete(tid);
        count += 1;
      }
    }
    if (count > 0) scheduleFlush();
    return count;
  }

  function getReferencedAttachmentUrls() {
    const urls = new Set();
    for (const task of tasksMap.values()) {
      for (const sub of Object.values(task.submissions || {})) {
        if (sub?.attachment?.url) {
          urls.add(sub.attachment.url);
        }
      }
    }
    return urls;
  }

  return {
    loadInitialState,
    flushSync,
    serializeTask,
    createTask,
    getTaskById,
    getTasksForGroup,
    submitTask,
    reviewSubmission,
    setTaskStatus,
    deleteTask,
    deleteTasksByGroup,
    getReferencedAttachmentUrls
  };
}

module.exports = {
  createTaskStore,
  sanitizeAttachment
};
