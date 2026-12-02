const WebSocket = require('ws');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const URL = 'ws://localhost:3200';
const dir = path.join(__dirname, '.test-auth-data');
const wait = ms => new Promise(r => setTimeout(r, ms));
let server;
const log = [];

async function startServer() {
  server = spawn(process.execPath, ['server.js', '--port', '3200'], {
    cwd: __dirname, env: { ...process.env, DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  server.stdout.on('data', d => { output += d; });
  server.stderr.on('data', d => { output += d; });
  for (let i = 0; i < 50; i++) {
    if (output.includes('聊天室已启动')) return;
    if (server.exitCode !== null) throw new Error('测试服务器退出：' + output);
    await wait(100);
  }
  throw new Error('测试服务器启动超时：' + output);
}
async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise(r => server.once('exit', r));
  server.kill();
  await Promise.race([exited, wait(2000)]);
}
function client() {
  const ws = new WebSocket(URL);
  const state = { ws, welcomes: [], errors: [], changeRequired: [], changeErrors: [], studentsEvents: [], usersEvents: [], notices: [], actions: [], chats: [], kicked: [], closed: false };
  ws.on('message', raw => {
    const d = JSON.parse(raw);
    if (d.type === 'welcome') state.welcomes.push(d);
    else if (d.type === 'join-error') state.errors.push(d.text);
    else if (d.type === 'password-change-required') state.changeRequired.push(d);
    else if (d.type === 'password-change-error') state.changeErrors.push(d.text);
    else if (d.type === 'students') state.studentsEvents.push(d.students);
    else if (d.type === 'users') state.usersEvents.push(d.users);
    else if (d.type === 'notice') state.notices.push(d.text);
    else if (d.type === 'account-action') state.actions.push(d);
    else if (d.type === 'chat') state.chats.push(d.msg);
    else if (d.type === 'kicked') state.kicked.push(d.text || '');
  });
  ws.on('close', () => { state.closed = true; });
  return state;
}
async function opened(c) {
  await waitFor(() => c.ws.readyState === WebSocket.OPEN, 'WebSocket 应连接');
  return c;
}
async function login(username, password, entry) {
  const c = await opened(client());
  c.ws.send(JSON.stringify({ type: 'join', username, password, entry }));
  await wait(160);
  return c;
}
async function waitFor(fn, message) {
  for (let i = 0; i < 40; i++) { if (fn()) return; await wait(75); }
  throw new Error(message);
}
function last(a) { return a[a.length - 1]; }

(async () => {
  fs.rmSync(dir, { recursive: true, force: true });
  await startServer();

  const bad = await login('yezi', 'wrong');
  assert(bad.errors.includes('账号或密码不正确'), '错误密码必须被拒绝');
  assert(!bad.welcomes.length, '错误密码不能进入');
  bad.ws.close();
  log.push('✓ 错误账号密码被拒绝');

  const teacher = await login('yezi', '123456', 'teacher');
  assert(teacher.changeRequired.length === 1 && !teacher.welcomes.length, '教师初始密码首次登录必须改密');
  teacher.ws.send(JSON.stringify({ type: 'change-password', newPassword: '123456' }));
  await waitFor(() => teacher.changeErrors.length > 0, '不能改为相同初始密码');
  teacher.ws.send(JSON.stringify({ type: 'change-password', newPassword: 'teach123' }));
  await waitFor(() => teacher.welcomes.length === 1, '教师改密后应进入');
  assert.strictEqual(teacher.welcomes[0].me.role, 'teacher');
  assert.deepStrictEqual(teacher.welcomes[0].students, []);
  log.push('✓ 教师初始密码首次登录强制改密');

  teacher.ws.send(JSON.stringify({ type: 'student-add', username: 'x', name: '非法账号' }));
  await waitFor(() => teacher.notices.some(x => x.includes('账号需为')), '非法账号应被拦截');
  teacher.ws.send(JSON.stringify({ type: 'student-add', username: 's01', name: '小明' }));
  await waitFor(() => last(teacher.studentsEvents)?.length === 1, '新增学生后应收到列表');
  let student = last(teacher.studentsEvents)[0];
  assert(student.username === 's01' && student.name === '小明' && student.mustChange && !student.hash && !student.salt);
  teacher.ws.send(JSON.stringify({ type: 'student-add', username: 'S01', name: '重复账号' }));
  await waitFor(() => teacher.notices.some(x => x.includes('已存在')), '大小写不同的重复账号也应拦截');
  log.push('✓ 新增学生、初始密码状态、输入校验和重复账号拦截');

  const wrongStudent = await login('s01', 'bad-password');
  assert(wrongStudent.errors.length && !wrongStudent.welcomes.length);
  wrongStudent.ws.close();
  const s1 = await login('s01', '123456', 'teacher');
  assert(s1.errors.some(x => x.includes('不是教师账号')), '学生不能从教师入口登录');
  s1.ws.close();
  const student1 = await login('s01', '123456', 'student');
  assert(student1.changeRequired.length === 1 && !student1.welcomes.length, '学生初始密码必须改密');
  student1.ws.send(JSON.stringify({ type: 'chat', room: 'hall', text: '改密前不能发言' }));
  student1.ws.send(JSON.stringify({ type: 'change-password', newPassword: 'abc123' }));
  await waitFor(() => student1.welcomes.length === 1, '学生改密后应进入');
  assert(!teacher.chats.some(m => m.text === '改密前不能发言'), '首次改密前不能聊天');
  assert.strictEqual(student1.welcomes[0].me.name, '小明');
  log.push('✓ 学生首次改密、入口角色校验、改密前操作拦截');

  student1.ws.send(JSON.stringify({ type: 'student-add', username: 'hacker', name: '越权' }));
  await waitFor(() => student1.notices.some(x => x.includes('只有老师')), '学生管理操作必须拒绝');
  teacher.ws.send(JSON.stringify({ type: 'student-edit', userId: student.id, username: 's02', name: '小红' }));
  await waitFor(() => last(teacher.studentsEvents)?.[0]?.name === '小红', '编辑后列表应更新');
  assert(last(teacher.studentsEvents)[0].online, '在线状态应显示');
  await waitFor(() => last(student1.usersEvents)?.some(u => u.id === student.id && u.name === '小红'), '在线用户姓名应同步');
  log.push('✓ 学生越权拦截、在线编辑账号和姓名同步');

  teacher.ws.send(JSON.stringify({ type: 'student-reset', userId: student.id }));
  await waitFor(() => student1.closed, '重置密码后旧会话必须下线');
  assert(student1.kicked.some(x => x.includes('重置密码')));
  const oldPassword = await login('s02', 'abc123');
  assert(oldPassword.errors.length && !oldPassword.welcomes.length, '旧密码应立即失效');
  oldPassword.ws.close();
  const reset = await login('s02', '123456');
  assert(reset.changeRequired.length === 1, '重置后使用 123456 仍需改密');
  reset.ws.send(JSON.stringify({ type: 'change-password', newPassword: 'newpass456' }));
  await waitFor(() => reset.welcomes.length === 1, '重置后改密应成功');
  reset.ws.close();
  log.push('✓ 重置为 123456、旧密码失效、旧会话下线、再次改密');

  teacher.ws.send(JSON.stringify({ type: 'student-add', username: 'keep01', name: '小亮' }));
  await waitFor(() => last(teacher.studentsEvents)?.length === 2, '应添加持久化测试学生');
  const kept = await login('keep01', '123456');
  kept.ws.send(JSON.stringify({ type: 'change-password', newPassword: 'keep123' }));
  await waitFor(() => kept.welcomes.length === 1, '持久化测试学生应登录');
  kept.ws.close();

  teacher.ws.send(JSON.stringify({ type: 'student-delete', userId: student.id }));
  await waitFor(() => last(teacher.studentsEvents)?.length === 1, '删除后列表应移除');
  const deleted = await login('s02', 'newpass456');
  assert(deleted.errors.length && !deleted.welcomes.length, '删除后账号不能登录');
  deleted.ws.close();
  log.push('✓ 删除学生后账号立即失效');

  teacher.ws.close();
  await wait(200);
  await stopServer();
  await startServer();
  const teacher2 = await login('yezi', 'teach123', 'teacher');
  assert(teacher2.welcomes.length === 1 && teacher2.changeRequired.length === 0, '重启后教师新密码必须保留');
  assert(teacher2.welcomes[0].students.length === 1 && teacher2.welcomes[0].students[0].username === 'keep01');
  const kept2 = await login('keep01', 'keep123');
  assert(kept2.welcomes.length === 1 && kept2.changeRequired.length === 0, '重启后学生新密码必须保留');
  const raw = fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8');
  assert(!raw.includes('teach123') && !raw.includes('keep123') && !raw.includes('abc123'), '账号文件不能保存明文密码');
  assert(raw.includes('"salt"') && raw.includes('"hash"'), '账号文件应包含盐与哈希');
  teacher2.ws.close(); kept2.ws.close();
  log.push('✓ 服务器重启后账号、新密码、学生资料保留，文件不含明文密码');

  console.log(log.join('\n'));
  console.log('\n账号密码与学生管理全部测试通过 ✅');
  await stopServer();
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
})().catch(async err => {
  console.error('测试失败：', err.stack || err, '\n' + log.join('\n'));
  await stopServer();
  process.exit(1);
});
setTimeout(() => { console.error('账号测试超时\n' + log.join('\n')); process.exit(1); }, 30000);
