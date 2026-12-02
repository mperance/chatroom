const WebSocket = require('ws');
const assert = require('assert');

const URL = 'ws://localhost:3199';
const log = [];
let done = false;

function client(username) {
  const ws = new WebSocket(URL);
  const state = { ws, username, welcomed: null, chats: [], systems: [], effects: [], usersEvents: [] };
  ws.on('open', () => ws.send(JSON.stringify({ type: 'join', username, password: 'test123' })));
  ws.on('message', (raw) => {
    const d = JSON.parse(raw);
    if (d.type === 'welcome') state.welcomed = d;
    if (d.type === 'chat') state.chats.push(d.msg);
    if (d.type === 'system') state.systems.push(d.text);
    if (d.type === 'effect') state.effects.push(d);
    if (d.type === 'users') state.usersEvents.push(d.users);
  });
  return state;
}

const a = client('testa');

setTimeout(() => {
  assert(a.welcomed, 'A 应收到 welcome');
  assert(a.welcomed.address.includes('3199'), 'welcome 应包含访问地址');
  assert(Array.isArray(a.welcomed.rooms) && a.welcomed.rooms.length === 2, '应有 2 个房间');
  log.push('✓ A 加入成功，地址=' + a.welcomed.address);

  const b = client('testb');
  setTimeout(() => {
    assert(b.welcomed, 'B 应收到 welcome');
    assert(b.welcomed.users.length === 2, 'B 应看到 2 人在线');
    assert(a.systems.some(s => s.includes('测试乙 加入')), 'A 应收到 B 加入的系统消息');
    log.push('✓ B 加入成功，在线列表正常，系统消息正常');

    // 房间聊天
    b.ws.send(JSON.stringify({ type: 'chat', room: 'hall', text: '大家好，我是乙' }));
    // 私聊 A
    const aid = a.welcomed.me.id;
    b.ws.send(JSON.stringify({ type: 'chat', to: aid, text: '悄悄话' }));
    // 特效
    b.ws.send(JSON.stringify({ type: 'effect', effect: 'rocket' }));
    // 学习小组房间
    a.ws.send(JSON.stringify({ type: 'chat', room: 'study', text: '来学习小组讨论' }));

    setTimeout(() => {
      const hallMsgs = a.chats.filter(m => m.room === 'hall');
      assert(hallMsgs.some(m => m.text === '大家好，我是乙'), 'A 应收到房间消息');
      const dmA = a.chats.filter(m => m.to === aid);
      assert(dmA.length === 1 && dmA[0].text === '悄悄话', 'A 应收到私聊');
      assert(b.chats.some(m => m.to === aid), 'B 自己也应收到私聊回显');
      assert(a.effects.length === 1 && a.effects[0].effect === 'rocket', 'A 应收到火箭特效');
      assert(b.effects.length === 1, 'B 自己也应收到特效');
      assert(b.chats.some(m => m.room === 'study' && m.text === '来学习小组讨论'), 'B 应收到学习小组消息');
      log.push('✓ 房间聊天 / 私聊 / 特效 / 多房间全部通过');

      // 断开后用户列表更新
      b.ws.close();
      setTimeout(() => {
        const last = a.usersEvents[a.usersEvents.length - 1];
        assert(last.length === 1 && last[0].name === '测试甲', 'B 离开后 A 的在线列表应更新');
        assert(a.systems.some(s => s.includes('测试乙 离开')), 'A 应收到 B 离开的系统消息');
        log.push('✓ 断线清理正常');
        console.log(log.join('\n'));
        console.log('\n全部测试通过 ✅');
        process.exit(0);
      }, 400);
    }, 500);
  }, 500);
}, 500);

setTimeout(() => { if (!done) { console.error('测试超时\n' + log.join('\n')); process.exit(1); } }, 6000);
