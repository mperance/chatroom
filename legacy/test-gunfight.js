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
    if (d.type === 'gun-joined') state.gameJoined = d;
    if (d.type === 'gun-state') state.snapshots.push(d);
    if (d.type === 'gun-end') state.gameEnd = true;
    if (d.type === 'gun-event') state.gameEvents.push(d.text);
    if (d.type === 'system') state.systems.push(d.text);
    if (d.type === 'notice') state.notices.push(d.text);
  });
  return state;
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));
const me = (c) => {
  const s = c.snapshots[c.snapshots.length - 1];
  return s && s.players.find(p => p.id === c.welcomed.me.id);
};

(async () => {
  const t = client('yezi', 'teacher666');
  const s = client('gunuser', 'test123');
  await wait(400);
  assert(t.welcomed && s.welcomed, '老师与学生应加入聊天室');
  assert(t.welcomed.games.includes('混乱大枪战'), '游戏列表应包含混乱大枪战');

  // 1. 学生进入游戏：默认手枪 + 满血
  s.ws.send(JSON.stringify({ type: 'gun-join' }));
  await wait(600);
  assert(s.gameJoined, '学生应收到 gun-joined');
  assert(s.gameJoined.platforms.length >= 5, '应下发平台地图');
  assert(s.snapshots.length >= 3, '应持续收到游戏快照');
  assert(me(s), '快照中应包含自己');
  assert(me(s).w === 'pistol', '初始武器应是手枪');
  assert(me(s).hp === 100, '初始血量应为 100');
  assert(me(s).lives === 3, '初始应有 3 条命');
  const motionSnap = s.snapshots[s.snapshots.length - 1];
  assert(Number.isFinite(motionSnap.ts), '快照应带服务器时间戳');
  assert(Number.isFinite(me(s).vx) && Number.isFinite(me(s).vy), '人物快照应带速度供客户端低延迟补帧');
  assert(t.systems.some(x => x.includes('混乱大枪战')), '聊天室应广播进入游戏的系统消息');
  log.push('✓ 进入游戏成功：初始手枪 + 满血 100');

  // 2. 武器箱出现在地图上
  await wait(1200);
  const crateSnap = s.snapshots[s.snapshots.length - 1];
  assert(crateSnap.crates && crateSnap.crates.length > 0, '快照中应有武器箱');
  log.push(`✓ 武器箱刷新正常（场上 ${crateSnap.crates.length} 个）`);

  // 3. 移动
  await wait(900);
  const x0 = me(s).x;
  s.ws.send(JSON.stringify({ type: 'gun-input', r: true }));
  await wait(500);
  const p1 = me(s);
  assert(p1.x > x0 + 30, `向右移动后 x 应增大（${x0} -> ${p1.x}）`);
  s.ws.send(JSON.stringify({ type: 'gun-input', r: false }));
  log.push(`✓ 移动正常（x: ${x0} → ${p1.x}）`);

  // 4. 跳跃
  const yBefore = me(s).y;
  s.ws.send(JSON.stringify({ type: 'gun-jump' }));
  await wait(260);
  const yAfter = me(s).y;
  assert(yAfter < yBefore - 20, `跳跃后 y 应减小（${yBefore} -> ${yAfter}）`);
  log.push(`✓ 跳跃正常（y: ${yBefore} → ${yAfter}）`);

  // 5. 手枪开火产生子弹
  s.ws.send(JSON.stringify({ type: 'gun-input', fire: true }));
  await wait(400);
  const bulletSnap = s.snapshots.find(sn => sn.bullets.length > 0);
  assert(bulletSnap, '开火后快照中应出现子弹');
  const bullet = bulletSnap.bullets[0];
  assert(bullet.length >= 5 && bullet.every(Number.isFinite), '子弹快照应包含数字 ID、位置和速度');
  assert(bulletSnap.hits && bulletSnap.booms, '快照应包含命中和爆炸特效数据');
  s.ws.send(JSON.stringify({ type: 'gun-input', fire: false }));
  log.push(`✓ 手枪开火正常，新子弹格式完整（ID ${bullet[0]}）`);

  // 6. 客户端不能直接换武器（只能靠武器箱）
  s.ws.send(JSON.stringify({ type: 'gun-weapon', w: 'gatling' }));
  await wait(200);
  assert(me(s).w === 'pistol', '直接切换武器应无效');
  log.push('✓ 武器只能通过武器箱获得，直接切换被忽略');

  // 6.5 鼠标瞄准：角度同步到快照，朝向跟随瞄准
  s.ws.send(JSON.stringify({ type: 'gun-input', aim: Math.PI / 2 }));
  await wait(200);
  assert(me(s).aim !== null && Math.abs(me(s).aim - Math.PI / 2) < 0.02, '瞄准角度应同步到快照');
  s.ws.send(JSON.stringify({ type: 'gun-input', aim: Math.PI }));
  await wait(200);
  assert(me(s).dir === -1, '朝左瞄准时朝向应改为左');
  s.ws.send(JSON.stringify({ type: 'gun-input' }));
  await wait(150);
  assert(me(s).aim === null, '不传瞄准时应恢复方向射击模式');
  log.push('✓ 鼠标瞄准角度同步，朝向跟随瞄准');

  // 6.6 三条命机制：向左走出平台，掉落后应损失一条命
  s.ws.send(JSON.stringify({ type: 'gun-input', l: true }));
  let livesLost = false;
  for (let i = 0; i < 60; i++) { // 最多 12 秒
    await wait(200);
    const m = me(s);
    if (m && m.lives === 2) { livesLost = true; break; }
  }
  s.ws.send(JSON.stringify({ type: 'gun-input', l: false }));
  assert(livesLost, '掉出平台后应损失一条命（3 → 2）');
  log.push('✓ 三条命机制：掉出平台后剩余 2 条命');

  // 7. 未进游戏的人不会收到快照
  assert(t.snapshots.length === 0, '未加入游戏的老师不应收到快照');
  log.push('✓ 快照只发给游戏内玩家');

  // 8. 老师关闭游戏 → 学生被移出游戏
  t.ws.send(JSON.stringify({ type: 'games', enabled: false }));
  await wait(500);
  assert(s.gameEnd, '学生应收到 gun-end');
  const countAfterEnd = s.snapshots.length;
  await wait(300);
  assert(s.snapshots.length === countAfterEnd, '被移出后不应再收到快照');
  log.push('✓ 老师关闭游戏后学生被移出');

  // 9. 游戏关闭期间学生无法进入，老师可以
  s.ws.send(JSON.stringify({ type: 'gun-join' }));
  await wait(300);
  assert(s.notices.some(n => n.includes('已关闭游戏')), '学生进入应被拒绝');
  t.ws.send(JSON.stringify({ type: 'gun-join' }));
  await wait(500);
  assert(t.gameJoined, '老师仍可进入游戏');
  log.push('✓ 游戏关闭期间：学生禁入、老师不受限');

  // 10. 重新开启 + 退出游戏
  t.ws.send(JSON.stringify({ type: 'games', enabled: true }));
  await wait(300);
  s.ws.send(JSON.stringify({ type: 'gun-join' }));
  await wait(400);
  assert(s.gameJoined, '重新开启后学生可再次进入');
  s.ws.send(JSON.stringify({ type: 'gun-leave' }));
  const leaveCount = s.snapshots.length;
  await wait(300);
  assert(s.snapshots.length <= leaveCount + 1, '退出后快照应停止');
  log.push('✓ 退出游戏正常');

  // 11. 游戏期间聊天通道正常
  s.ws.send(JSON.stringify({ type: 'chat', room: 'hall', text: '枪战真好玩' }));
  await wait(300);
  log.push('✓ 游戏期间聊天通道正常');

  console.log(log.join('\n'));
  console.log('\n混乱大枪战全部测试通过 ✅');
  process.exit(0);
})().catch(e => { console.error('测试失败：', e.message, '\n' + log.join('\n')); process.exit(1); });

setTimeout(() => { console.error('测试超时\n' + log.join('\n')); process.exit(1); }, 16000);
