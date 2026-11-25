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
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 3001,                         // 内部端口，由 Nginx 反代到 80/443
      TEACHER_PASSWORD: 'Qlz@2026'        // 老师口令（修改后重新发布生效）
    }
  }]
};
