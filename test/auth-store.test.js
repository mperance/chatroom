"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  createAuthStore,
  hashPassword,
  verifyPasswordHash,
  TEACHER_ACCOUNT,
  TEACHER_USER_ID
} = require("../auth_store.js");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-auth-"));
}

test("scrypt password hashing and verification resist malformed inputs", () => {
  const hash = hashPassword("pass1234");
  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(verifyPasswordHash("pass1234", hash), true);
  assert.equal(verifyPasswordHash("pass1235", hash), false);
  assert.equal(verifyPasswordHash("pass1234", "invalid$hash"), false);
  assert.equal(verifyPasswordHash("", hash), false);
});

test("teacher bootstrap creates random remote password, persists across restart, and clears plaintext once changed", (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const groupsA = new Map();
  const msgsA = new Map();
  const storeA = createAuthStore({ dataDir: dir, writeDebounceMs: 0 });
  storeA.loadInitialState(groupsA, msgsA);

  const teacher = storeA.getAccountByLogin(TEACHER_ACCOUNT);
  assert.ok(teacher);
  assert.equal(teacher.userId, TEACHER_USER_ID);
  assert.equal(teacher.role, "teacher");

  const initPlain = storeA.getPublicAdminSettings().teacherInitialPlaintext;
  assert.ok(initPlain.length >= 8);
  assert.equal(storeA.authenticateLogin("teacher", initPlain, "192.168.10.2").ok, true);
  assert.equal(storeA.authenticateLogin("teacher", "123456", "192.168.10.2").ok, false);

  // Teacher changes remote password (min 6 chars)
  assert.equal(storeA.changeOwnPassword(TEACHER_USER_ID, initPlain, "12345").ok, false);
  const changed = storeA.changeOwnPassword(TEACHER_USER_ID, initPlain, "teach999");
  assert.equal(changed.ok, true);
  assert.equal(storeA.getPublicAdminSettings().teacherInitialPlaintext, "");

  // Reload from disk in new store instance
  const storeB = createAuthStore({ dataDir: dir, writeDebounceMs: 0 });
  storeB.loadInitialState(new Map(), new Map());
  assert.equal(storeB.authenticateLogin("teacher", "teach999", "192.168.10.2").ok, true);
  assert.equal(storeB.authenticateLogin("teacher", initPlain, "192.168.10.2").ok, false);
});

test("batch import parses Excel tabs, CSV, custom passwords, skips headers/conflicts, and updates names on request", (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = createAuthStore({ dataDir: dir, writeDebounceMs: 0 });
  store.loadInitialState(new Map(), new Map());

  const input = [
    "学号\t姓名\t密码\t班级",
    "202501\t张三\t\t五(1)班",
    "202502,李四,8888,五(1)班",
    "teacher,冒名老师,9999",
    "202501\t重复行",
    "badLineOnlyOneCol"
  ].join("\n");

  const preview = store.parseBatchAccountsInput(input);
  assert.equal(preview.rows.length, 5);
  assert.equal(preview.rows[0].status, "ready");
  assert.equal(preview.rows[1].hasCustomPassword, true);
  assert.equal(preview.rows[2].status, "invalid");
  assert.equal(preview.rows[3].status, "conflict_duplicate");
  assert.equal(preview.rows[4].status, "invalid");

  const res = store.importBatchAccounts(input);
  assert.equal(res.createdCount, 2);
  assert.equal(res.invalidCount, 3);

  const s1 = store.getAccountByLogin("202501");
  const s2 = store.getAccountByLogin("202502");
  assert.equal(s1.username, "张三");
  assert.equal(s1.note, "五(1)班");
  assert.equal(s1.mustChangePassword, true);
  assert.equal(s1.isNameLocked, true);
  assert.equal(store.authenticateLogin("202501", "123456", "10.0.0.1").ok, true);
  assert.equal(store.authenticateLogin("202502", "8888", "10.0.0.1").ok, true);

  // Re-import conflict with update_name keeps password untouched when no password specified
  assert.equal(store.changeOwnPassword(s1.userId, "123456", "abcd").ok, true);
  const reImport = store.importBatchAccounts("202501,张三丰", { conflictMode: "update_name" });
  assert.equal(reImport.updatedCount, 1);
  assert.equal(store.getAccountByLogin("202501").username, "张三丰");
  assert.equal(store.authenticateLogin("202501", "abcd", "10.0.0.1").ok, true);
});

test("bruteforce rate limit locks after 5 bad attempts and clears on expiry; name lock, reset, disable, delete revoke tokens", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_700_000_000_000 });
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const groups = new Map([["grp_custom", { groupId: "grp_custom", name: "测试小组", members: new Set(), isDefault: false }]]);
  const msgs = new Map();
  const store = createAuthStore({ dataDir: dir, writeDebounceMs: 0, loginLockMs: 60_000 });
  store.loadInitialState(groups, msgs);

  const { account: stu } = store.createSingleAccount({ account: "s01", username: "王五" });
  groups.get("grp_custom").members.add(stu.userId);
  store.markGroupChanged();

  // Locked name rejects self rename; unlocking allows self rename
  const lockedRename = store.updateOwnProfile(stu.userId, { username: "新名字" });
  assert.equal(lockedRename.ok, false);
  assert.equal(lockedRename.code, "NAME_LOCKED");

  store.updateAccountByAdmin(stu.userId, { isNameLocked: false });
  assert.equal(store.updateOwnProfile(stu.userId, { username: "小五" }).ok, true);

  // 5 bad login tries trigger lock on (ip, account)
  for (let i = 0; i < 5; i++) {
    const r = store.authenticateLogin("s01", "wrong", "10.0.0.9");
    assert.equal(r.ok, false);
  }
  const locked = store.authenticateLogin("s01", "123456", "10.0.0.9");
  assert.equal(locked.code, "RATE_LIMITED");

  // Other student on different IP isn't locked
  t.mock.timers.tick(61_000);
  const okLogin = store.authenticateLogin("s01", "123456", "10.0.0.9");
  assert.equal(okLogin.ok, true);

  const session = store.issueSessionToken(okLogin.account, "10.0.0.9");
  assert.ok(store.verifySessionToken(session.token));

  // Password change clears mustChangePassword; admin reset puts it back and revokes session
  assert.equal(store.changeOwnPassword(stu.userId, "123456", "mypass").ok, true);
  assert.equal(store.getAccountByUserId(stu.userId).mustChangePassword, false);

  const resetRes = store.resetStudentPassword(stu.userId);
  assert.equal(resetRes.ok, true);
  assert.equal(resetRes.revokedTokens.length, 1);
  assert.equal(store.verifySessionToken(session.token), null);
  assert.equal(store.getAccountByUserId(stu.userId).mustChangePassword, true);
  assert.equal(store.authenticateLogin("s01", "123456", "10.0.0.9").ok, true);

  // Disable blocks login and revokes session
  const session2 = store.issueSessionToken(stu, "10.0.0.9");
  const disRes = store.updateAccountByAdmin(stu.userId, { disabled: true });
  assert.equal(disRes.revokedTokens.length, 1);
  assert.equal(store.verifySessionToken(session2.token), null);
  assert.equal(store.authenticateLogin("s01", "123456", "10.0.0.9").code, "ACCOUNT_DISABLED");

  // Re-enable then delete cleans account & custom group membership
  store.updateAccountByAdmin(stu.userId, { disabled: false });
  assert.equal(store.deleteStudentAccount(stu.userId).ok, true);
  assert.equal(store.getAccountByUserId(stu.userId), null);
  assert.equal(groups.get("grp_custom").members.has(stu.userId), false);
});

test("group & chat history persist with 300-message cap and reload cleanly across store restarts", (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const groups1 = new Map([
    ["grp_lobby", { groupId: "grp_lobby", name: "大厅", members: new Set(), isDefault: true }],
    ["grp_study", { groupId: "grp_study", name: "编程小组", members: new Set(), isDefault: false }]
  ]);
  const msgs1 = new Map();
  const store1 = createAuthStore({ dataDir: dir, writeDebounceMs: 0, maxMessagesPerSession: 300 });
  store1.loadInitialState(groups1, msgs1);

  const { account: stu } = store1.createSingleAccount({ account: "01", username: "陈一" });
  groups1.get("grp_study").members.add(stu.userId);
  store1.markGroupChanged();

  for (let i = 1; i <= 315; i++) {
    store1.appendChatMessage("group:grp_lobby", {
      id: `m_${i}`,
      content: `msg_${i}`,
      sender: { userId: stu.userId, username: stu.username }
    });
  }

  // Reload into fresh maps
  const groups2 = new Map([
    ["grp_lobby", { groupId: "grp_lobby", name: "大厅", members: new Set(), isDefault: true }]
  ]);
  const msgs2 = new Map();
  const store2 = createAuthStore({ dataDir: dir, writeDebounceMs: 0, maxMessagesPerSession: 300 });
  store2.loadInitialState(groups2, msgs2);

  assert.equal(groups2.get("grp_study").name, "编程小组");
  assert.equal(groups2.get("grp_study").members.has(stu.userId), true);
  const restoredLobby = msgs2.get("group:grp_lobby");
  assert.equal(restoredLobby.length, 300);
  assert.equal(restoredLobby[0].content, "msg_16");
  assert.equal(restoredLobby[299].content, "msg_315");

  store2.clearAllChatMessages();
  assert.equal(msgs2.size, 0);
  const msgs3 = new Map();
  const store3 = createAuthStore({ dataDir: dir, writeDebounceMs: 0 });
  store3.loadInitialState(new Map(), msgs3);
  assert.equal(msgs3.get("group:grp_lobby"), undefined);
});
