/**
 * PM2 进程守护配置（服务器上使用）
 * 启动：pm2 start deploy/ecosystem.config.js
 * 常用：pm2 logs qionglang-chat / pm2 restart qionglang-chat / pm2 save
 */
module.exports = {
  apps: [{
    name: 'qionglang-chat',
    script: 'server.js',
    cwd: '/opt/qionglang-chat',          // 服务器上的项目目录
    instances: 1,                         // WebSocket 游戏状态在内存中，必须单实例
    exec_mode: 'fork',
    autorestart: true,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production',
      PORT: 3001,                         // 内部端口，由 Nginx 反代到 80/443
      CHAT_CLOUD_MODE: '1',               // 公网必须账号登录，关闭本机免密超管
      CHAT_TEACHER_ACCOUNT: 'bitelaoshi',
      CHAT_TEACHER_DISPLAY_NAME: '比特老师',
      // 首次初始化不硬编码弱口令：未设置 CHAT_TEACHER_INITIAL_PASSWORD 时会自动生成随机 10 位口令并输出至 pm2 logs
      CHAT_TEACHER_MUST_CHANGE: '1'
    }
  }, {
    name: 'knowledge-duel',
    script: 'knowledge-duel-server.js',
    cwd: '/opt/qionglang-chat',
    instances: 1,                         // 房间状态在内存中，必须单实例
    exec_mode: 'fork',
    autorestart: true,
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 3088,                         // 内部端口，由 Nginx 反代 /knowledge-duel/ 与 /ws
      CHATROOM_URL: 'http://127.0.0.1:3001',
      PUBLIC_CHATROOM_URL: 'https://777easyrent.cn'
    }
  }]
};
