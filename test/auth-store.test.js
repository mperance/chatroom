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
  TEACHER_USER_ID,
  ROLE_SUPER_ADMIN,
  ROLE_TEACHER,
  ROLE_STUDENT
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
  assert.equal(teacher.role, ROLE_SUPER_ADMIN);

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

test("super admin manages regular teacher admins while regular teachers only manage students", (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = createAuthStore({ dataDir: dir, writeDebounceMs: 0 });
  store.loadInitialState(new Map(), new Map());

  const master = store.getAccountByUserId(TEACHER_USER_ID);
  const hostSession = store.issueSessionToken(master, "127.0.0.1", { isHostOrigin: true });
  const remoteMasterSession = store.issueSessionToken(master, "192.168.10.2", { isHostOrigin: false });
  assert.equal(store.verifySessionToken(hostSession.token).session.isSuperAdmin, true);
  assert.equal(store.verifySessionToken(remoteMasterSession.token).session.isSuperAdmin, false);

  // Regular teacher admin cannot create another teacher admin
  const deniedCreate = store.createSingleAccount(
    { account: "t_denied", username: "越权老师", role: ROLE_TEACHER },
    { isSuperAdmin: false }
  );
  assert.equal(deniedCreate.ok, false);
  assert.equal(deniedCreate.code, "SUPER_ADMIN_ONLY");

  // Teacher account password must be >= 6 chars when explicitly provided
  const weakPw = store.createSingleAccount(
    { account: "t_weak", username: "弱密老师", password: "123", role: ROLE_TEACHER },
    { isSuperAdmin: true }
  );
  assert.equal(weakPw.ok, false);

  // Super admin creates regular teacher with blank password -> random >= 8 char temp password
  const createdTeacher = store.createSingleAccount(
    { account: "t_zhang", username: "张老师", note: "数学组", role: ROLE_TEACHER },
    { isSuperAdmin: true }
  );
  assert.equal(createdTeacher.ok, true);
  assert.equal(createdTeacher.account.role, ROLE_TEACHER);
  assert.equal(createdTeacher.account.mustChangePassword, true);
  assert.ok(createdTeacher.temporaryPassword && createdTeacher.temporaryPassword.length >= 8);
  assert.notEqual(createdTeacher.temporaryPassword, "123456");

  // Teacher logs in and changes password (>= 6 chars)
  const loginTeacher = store.authenticateLogin("t_zhang", createdTeacher.temporaryPassword, "192.168.10.8");
  assert.equal(loginTeacher.ok, true);
  const teacherSession = store.issueSessionToken(loginTeacher.account, "192.168.10.8", { isHostOrigin: false });
  assert.equal(teacherSession.isSuperAdmin, false);
  assert.equal(store.changeOwnPassword(createdTeacher.account.userId, createdTeacher.temporaryPassword, "12345").ok, false);
  assert.equal(store.changeOwnPassword(createdTeacher.account.userId, createdTeacher.temporaryPassword, "zhang666").ok, true);

  // Regular teacher CAN create/manage student accounts
  const createdStudent = store.createSingleAccount(
    { account: "202601", username: "周同学", role: ROLE_STUDENT },
    { isSuperAdmin: false }
  );
  assert.equal(createdStudent.ok, true);
  assert.equal(createdStudent.account.role, ROLE_STUDENT);

  // Regular teacher CANNOT mutate/reset/delete super_admin or another teacher
  const createdTeacher2 = store.createSingleAccount(
    { account: "t_li", username: "李老师", password: "liPass99", role: ROLE_TEACHER },
    { isSuperAdmin: true }
  );
  assert.equal(createdTeacher2.ok, true);
  assert.equal(
    store.updateAccountByAdmin(createdTeacher2.account.userId, { disabled: true }, { isSuperAdmin: false }).code,
    "SUPER_ADMIN_ONLY"
  );
  assert.equal(
    store.resetAccountPassword(createdTeacher2.account.userId, { isSuperAdmin: false }).code,
    "SUPER_ADMIN_ONLY"
  );
  assert.equal(
    store.deleteAccountByAdmin(createdTeacher2.account.userId, { isSuperAdmin: false }).code,
    "SUPER_ADMIN_ONLY"
  );
  assert.equal(
    store.updateAccountByAdmin(TEACHER_USER_ID, { disabled: true }, { isSuperAdmin: false }).ok,
    false
  );

  // Super admin resets regular teacher password -> new random temp password + session revoked
  const resetTeacher = store.resetAccountPassword(
    createdTeacher.account.userId,
    { isSuperAdmin: true }
  );
  assert.equal(resetTeacher.ok, true);
  assert.ok(resetTeacher.temporaryPassword && resetTeacher.temporaryPassword.length >= 8);
  assert.equal(resetTeacher.revokedTokens.length, 1);
  assert.equal(store.verifySessionToken(teacherSession.token), null);

  // Super admin disables and deletes regular teacher
  assert.equal(store.updateAccountByAdmin(createdTeacher.account.userId, { disabled: true }, { isSuperAdmin: true }).ok, true);
  assert.equal(store.authenticateLogin("t_zhang", resetTeacher.temporaryPassword, "192.168.10.8").code, "ACCOUNT_DISABLED");
  assert.equal(store.deleteAccountByAdmin(createdTeacher.account.userId, { isSuperAdmin: true }).ok, true);
  assert.equal(store.getAccountByUserId(createdTeacher.account.userId), null);
});
