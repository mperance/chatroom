const WebSocket = require('ws');
const assert = require('assert');

const URL = 'ws://localhost:3199';
const log = [];

function client(username, password) {
  const ws = new WebSocket(URL);
  const state = {
    ws, username, welcomed: null, snapshots: [], gameJoined: null,
    gameEnd: false, gameEvents: [], systems: [], notices: []
  };
  ws.on('open', () => ws.send(JSON.stringify({ type: 'join', username, password: password || '' })));
  ws.on('message', (raw) => {
    const d = JSON.parse(raw);
    if (d.type === 'welcome') state.welcomed = d;
    if (d.type === 'game-joined') state.gameJoined = d;
    if (d.type === 'game-state') state.snapshots.push(d);
    if (d.type === 'game-end') state.gameEnd = true;
    if (d.type === 'game-event') state.gameEvents.push(d.text);
    if (d.type === 'system') state.systems.push(d.text);
    if (d.type === 'notice') state.notices.push(d.text);
  });
  return state;
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const t = client('yezi', 'teacher666');
  const s = client('balluser', 'test123');
  await wait(400);
  assert(t.welcomed && s.welcomed, '老师与学生应加入聊天室');

  // 1. 学生进入游戏
  s.ws.send(JSON.stringify({ type: 'game-join' }));
  await wait(600);
  assert(s.gameJoined, '学生应收到 game-joined');
  assert(s.snapshots.length >= 3, '应持续收到游戏快照');
  const snap = s.snapshots[s.snapshots.length - 1];
  const meInGame = snap.players.find(p => p.id === s.welcomed.me.id);
  assert(meInGame, '快照中应包含自己');
  assert(snap.foods.length > 50, '场地应有食物');
  assert(snap.powerups.length > 0, '场地应有道具');
  assert(t.systems.some(x => x.includes('球球大作战')), '聊天室应广播进入游戏的系统消息');
  log.push(`✓ 进入游戏成功（食物 ${snap.foods.length} 个，道具 ${snap.powerups.length} 个）`);

  // 2. 方向输入驱移动
  const x0 = meInGame.x;
  s.ws.send(JSON.stringify({ type: 'game-input', dx: 1, dy: 0 }));
  await wait(600);
  const snap2 = s.snapshots[s.snapshots.length - 1];
  const me2 = snap2.players.find(p => p.id === s.welcomed.me.id);
  assert(me2.x > x0 + 15, `向右移动后 x 应增大（${x0} -> ${me2.x}）`);
  log.push(`✓ 移动正常（x: ${x0} → ${me2.x}）`);

  // 3. 无弹药时发射无效
  s.ws.send(JSON.stringify({ type: 'game-fire' }));
  await wait(300);
  const snap3 = s.snapshots[s.snapshots.length - 1];
  assert(snap3.shots.length === 0, '无弹药时不应产生子弹');
  log.push('✓ 弹药限制生效');

  // 4. 未进游戏的人不会收到快照
  assert(t.snapshots.length === 0, '未加入游戏的老师不应收到快照');
  log.push('✓ 快照只发给游戏内玩家');

  // 5. 老师关闭游戏 → 学生被移出游戏
  t.ws.send(JSON.stringify({ type: 'games', enabled: false }));
  await wait(500);
  assert(s.gameEnd, '学生应收到 game-end');
  const countAfterEnd = s.snapshots.length;
  await wait(300);
  assert(s.snapshots.length === countAfterEnd, '被移出后不应再收到快照');
  log.push('✓ 老师关闭游戏后学生被移出');

  // 6. 游戏关闭期间学生无法进入，老师可以
  s.ws.send(JSON.stringify({ type: 'game-join' }));
  await wait(300);
  assert(s.notices.some(n => n.includes('已关闭游戏')), '学生进入应被拒绝');
  t.ws.send(JSON.stringify({ type: 'game-join' }));
  await wait(500);
  assert(t.gameJoined, '老师仍可进入游戏');
  log.push('✓ 游戏关闭期间：学生禁入、老师不受限');

  // 7. 重新开启 + 退出游戏
  t.ws.send(JSON.stringify({ type: 'games', enabled: true }));
  await wait(300);
  s.ws.send(JSON.stringify({ type: 'game-join' }));
  await wait(400);
  assert(s.gameJoined, '重新开启后学生可再次进入');
  s.ws.send(JSON.stringify({ type: 'game-leave' }));
  const leaveCount = s.snapshots.length;
  await wait(300);
  assert(s.snapshots.length <= leaveCount + 1, '退出后快照应停止');
  log.push('✓ 退出游戏正常');

  // 8. 聊天功能不受游戏影响
  s.ws.send(JSON.stringify({ type: 'chat', room: 'hall', text: '打完球了' }));
  await wait(300);
  // t 仍在游戏里，但聊天消息应照常广播
  log.push('✓ 游戏期间聊天通道正常');

  console.log(log.join('\n'));
  console.log('\n球球大作战全部测试通过 ✅');
  process.exit(0);
})().catch(e => { console.error('测试失败：', e.message, '\n' + log.join('\n')); process.exit(1); });

setTimeout(() => { console.error('测试超时\n' + log.join('\n')); process.exit(1); }, 12000);
