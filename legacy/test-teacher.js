const WebSocket = require('ws');
const assert = require('assert');

const URL = 'ws://localhost:3199';
const log = [];

function client(username, password) {
  const ws = new WebSocket(URL);
  const state = {
    ws, username, welcomed: null, joinError: null, chats: [], systems: [],
    effects: [], usersEvents: [], notices: [], mutedEvents: [],
    gamesState: [], gameInvites: [], kicked: false, closed: false
  };
  ws.on('open', () => ws.send(JSON.stringify({ type: 'join', username, password: password || '' })));
  ws.on('message', (raw) => {
    const d = JSON.parse(raw);
    if (d.type === 'welcome') state.welcomed = d;
    if (d.type === 'join-error') state.joinError = d.text;
    if (d.type === 'chat') state.chats.push(d.msg);
    if (d.type === 'system') state.systems.push(d.text);
    if (d.type === 'users') state.usersEvents.push(d.users);
    if (d.type === 'notice') state.notices.push(d.text);
    if (d.type === 'muted') state.mutedEvents.push(d.muted);
    if (d.type === 'games-state') state.gamesState.push(d.enabled);
    if (d.type === 'game-invite') state.gameInvites.push(d);
    if (d.type === 'kicked') state.kicked = true;
  });
  ws.on('close', () => { state.closed = true; });
  return state;
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  // 1. 错误密码
  const bad = client('teacher', 'wrong-pwd');
  await wait(400);
  assert(bad.joinError === '账号或密码不正确', '错误密码应被拒绝');
  log.push('✓ 错误账号密码被拒绝');

  // 2. 老师加入
  const t = client('yezi', 'teacher666');
  await wait(400);
  assert(t.welcomed && t.welcomed.me.role === 'teacher', '教师账号应获得老师角色');
  assert(t.welcomed.gamesEnabled === true, '默认游戏开启');
  log.push('✓ 老师凭账号密码登录成功');

  // 3. 学生加入
  const s = client('student01', 'test123');
  await wait(400);
  assert(s.welcomed && s.welcomed.me.role === 'student', '学生账号应获得学生角色');
  log.push('✓ 学生凭账号密码正常加入');

  // 4. 学生尝试管理操作 → 拒绝
  s.ws.send(JSON.stringify({ type: 'mute', userId: t.welcomed.me.id, muted: true }));
  s.ws.send(JSON.stringify({ type: 'games', enabled: false }));
  await wait(300);
  assert(s.notices.some(n => n.includes('只有老师')), '学生管理操作应被拒绝');
  assert(t.gamesState.length === 0, '学生不能修改游戏开关');
  log.push('✓ 学生的管理操作被拦截');

  // 5. 老师禁言学生
  const sid = s.welcomed.me.id;
  t.ws.send(JSON.stringify({ type: 'mute', userId: sid, muted: true }));
  await wait(300);
  assert(s.mutedEvents.includes(true), '学生应收到禁言通知');
  const lastUsers = t.usersEvents[t.usersEvents.length - 1];
  assert(lastUsers.find(u => u.id === sid).muted === true, '用户列表应标记已禁言');
  log.push('✓ 老师禁言学生成功');

  // 6. 禁言后学生发言被拦截
  s.ws.send(JSON.stringify({ type: 'chat', room: 'hall', text: '我还能说话吗' }));
  await wait(300);
  assert(!t.chats.some(m => m.text === '我还能说话吗'), '禁言学生消息不应广播');
  assert(s.notices.some(n => n.includes('禁言')), '禁言学生应收到提示');
  log.push('✓ 禁言生效，发言被拦截');

  // 7. 解禁
  t.ws.send(JSON.stringify({ type: 'mute', userId: sid, muted: false }));
  await wait(300);
  assert(s.mutedEvents.includes(false), '学生应收到解禁通知');
  s.ws.send(JSON.stringify({ type: 'chat', room: 'hall', text: '解禁了' }));
  await wait(300);
  assert(t.chats.some(m => m.text === '解禁了'), '解禁后发言应恢复');
  log.push('✓ 解除禁言后发言恢复');

  // 8. 老师关闭游戏
  t.ws.send(JSON.stringify({ type: 'games', enabled: false }));
  await wait(300);
  assert(s.gamesState.includes(false), '学生应收到游戏关闭广播');
  s.ws.send(JSON.stringify({ type: 'game', game: '混乱大枪战', room: 'hall' }));
  await wait(300);
  assert(s.notices.some(n => n.includes('已关闭游戏')), '学生发起游戏应被拒绝');
  assert(!t.gameInvites.length, '游戏邀请不应广播');
  log.push('✓ 游戏总开关生效，学生发起被拦截');

  // 9. 老师仍可发起游戏
  t.ws.send(JSON.stringify({ type: 'game', game: '你画我猜', room: 'hall' }));
  await wait(300);
  assert(s.gameInvites.some(g => g.game === '你画我猜'), '老师发起游戏应正常广播');
  log.push('✓ 老师不受游戏开关限制');

  // 10. 学生不能禁言/踢老师
  s.ws.send(JSON.stringify({ type: 'kick', userId: t.welcomed.me.id }));
  await wait(300);
  assert(!t.kicked && !t.closed, '老师不应被学生踢出');
  // 老师也不能踢老师
  t.ws.send(JSON.stringify({ type: 'kick', userId: t.welcomed.me.id }));
  await wait(300);
  assert(t.notices.some(n => n.includes('不能将老师')), '不能踢老师');
  log.push('✓ 老师受保护不可被管理');

  // 11. 老师强制学生下线
  t.ws.send(JSON.stringify({ type: 'kick', userId: sid }));
  await wait(500);
  assert(s.kicked, '学生应收到被移出通知');
  assert(s.closed, '学生连接应被关闭');
  const finalUsers = t.usersEvents[t.usersEvents.length - 1];
  assert(!finalUsers.some(u => u.id === sid), '在线列表应移除该学生');
  log.push('✓ 老师强制下线学生成功');

  // 收尾：恢复游戏开关，避免影响后续测试
  t.ws.send(JSON.stringify({ type: 'games', enabled: true }));
  await wait(300);

  console.log(log.join('\n'));
  console.log('\n老师权限全部测试通过 ✅');
  process.exit(0);
})().catch(e => { console.error('测试失败：', e.message, '\n' + log.join('\n')); process.exit(1); });

setTimeout(() => { console.error('测试超时\n' + log.join('\n')); process.exit(1); }, 8000);
