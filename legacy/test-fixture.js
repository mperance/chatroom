/* 为本地回归测试生成隔离账号库，不读取或修改正式 data/ */
const fs = require('fs');
const path = require('path');
const { AccountStore } = require('./accounts');

(async () => {
  const dir = path.join(__dirname, '.test-data');
  fs.rmSync(dir, { recursive: true, force: true });
  const store = new AccountStore(dir);
  const teacher = store.byUsername('yezi');
  await store.setPassword(teacher.id, 'teacher666');
  const fixtures = [
    ['testa', '测试甲'], ['testb', '测试乙'], ['student01', '小明'],
    ['gunuser', '小明'], ['balluser', '小明']
  ];
  for (const [username, name] of fixtures) {
    const student = await store.createStudent(username, name);
    await store.setPassword(student.id, 'test123');
  }
  console.log('隔离测试账号已生成：' + dir);
})().catch(err => { console.error(err); process.exit(1); });
