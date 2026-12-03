# 云课堂聊天室游戏开发交接文档（给 Gemini）

整理日期：2026-12-03

当前生产版本：`v2.1.0`

当前部署提交：`d08f95145ce244a4c908991c204500a1105c67bf`

> 本文档用于让 Gemini 在现有项目上继续开发和更新聊天室游戏。先阅读本文档，再阅读源码与测试；不要假设项目是传统前端构建工程，也不要直接覆盖线上数据。

---

## 1. 项目概况

这是一个面向课堂使用的 Node.js 实时聊天室与多人游戏平台，包含：

- 账号密码登录、群聊、私聊、学生资料与课堂互动。
- 超级管理员、教师管理员和学生角色。
- 学生增删、改名、重置密码、禁言、踢出、游戏启停等课堂管理功能。
- 四款联机游戏：**3D 团队死斗、2D 平台枪战、多人贪吃蛇、你画我猜**。
- 与游戏配装关联的积分、宝箱、武器皮肤、装备、回收和融合系统。
- 前置路由大厅、聊天室、游戏中心和开箱页面的单页路由。

技术栈：

- 服务端：Node.js 20、Express、`ws`（WebSocket）。
- 前端：原生 HTML、CSS、Vanilla JavaScript。
- 3D：本地打包的 Three.js。
- 数据：JSON 文件持久化。
- 线上运行：PM2 + Nginx + HTTPS/WSS。
- 无 React、无 Vite、无前端构建步骤；不要擅自引入新的构建链或公网 CDN。

个人主页已经从本仓库拆出，不属于聊天室开发范围。球球大作战、混乱大枪战及旧版 `legacy` 服务已经删除，不要恢复旧入口或旧接口。

---

## 2. GitHub 仓库与协作身份

- 仓库：<https://github.com/mperance/chatroom>
- 仓库所有者：`mperance`（比特老师/项目协作者）
- 椰子老师 GitHub 账号：`CMDYZ`
- 主开发分支：`main`
- 当前生产基线标签：`v2.1.0`
- 历史备份分支：`cloud-classroom-e95b203`
  - 该分支停留在旧版本 `e95b203`，仅用于备份和回滚参考。
  - **新功能不要基于该备份分支开发。**

### 建议协作流程

```bash
git clone https://github.com/mperance/chatroom.git
cd chatroom
git checkout main
git pull --ff-only origin main

# 根据实际任务调整分支名
git checkout -b gemini/game-update
```

要求：

1. 开始修改前先获取最新 `origin/main`，避免覆盖其他协作者的新提交。
2. 每个独立功能使用单独分支，提交信息写清游戏、协议、页面和数据结构变化。
3. 未经验证不要直接推送 `main`，更不要强制推送。
4. 不要提交真实学生数据、服务器密码、SSH 密钥、`.env`、日志或部署脚本中的私密凭据。
5. 不要提交 `personal-homepage/`、`bit-teacher-devkit/`、压缩包或本地截图。

---

## 3. 当前线上服务器

| 项目 | 当前配置 |
| --- | --- |
| 公网入口 | <https://777easyrent.cn/> |
| 聊天室 | <https://777easyrent.cn/chat> |
| 教师入口 | <https://777easyrent.cn/teacher> |
| 游戏中心 | <https://777easyrent.cn/games> |
| 开箱页面 | <https://777easyrent.cn/cases> |
| 服务器系统 | OpenCloudOS Server 9 |
| Node.js | `v20.18.1` |
| 项目目录 | `/opt/qionglang-chat` |
| 内部监听端口 | `3001` |
| PM2 进程名 | `qionglang-chat` |
| PM2 配置 | `deploy/ecosystem.config.js` |
| 运行模式 | 单实例 `fork`，必须保持单实例 |
| 反向代理 | Nginx 将 HTTPS 请求转发到 Node，并启用 WebSocket Upgrade |
| WebSocket | 与页面同源，生产为 `wss://777easyrent.cn/ws` |

服务器密码、SSH 私钥、域名平台凭据和教师真实口令**不在本文档中提供**。如确需部署权限，应由项目负责人单独通过安全方式授权。

最近一次完整线上备份：

```text
/opt/qionglang-chat-backup-20261202-170518/app-and-data.tar.gz
```

备份包含当时的程序和持久化数据，主要用于故障回滚。恢复前先确认版本兼容性，不要直接覆盖更新后的数据。

---

## 4. 本地安装、启动与测试

### 环境

- 推荐 Node.js 20 LTS，与线上一致。
- Windows、macOS、Linux 均可开发。
- 现代 Chrome / Edge；3D 游戏需要 WebGL 和 Pointer Lock 支持。

### 安装与启动

在仓库根目录执行：

```bash
npm ci
npm --prefix classroom ci
npm test
npm run dev -- --port 3001
```

根目录 `server.js` 是生产模式的统一入口，默认端口为 `3001`。不要只用 `classroom/server.js` 的局域网启动方式来判断云端行为。

本地访问：

```text
http://localhost:3001/
http://localhost:3001/chat
http://localhost:3001/teacher
http://localhost:3001/games
http://localhost:3001/cases
```

本地测试使用独立测试数据，不要连接或复制线上真实学生数据库。

### 自动测试

```bash
npm test

node --check server.js
node --check classroom/server.js
node --check classroom/fps3d_server.js
node --check test-integration.js
```

当前基线已有 **35 项自动测试**，并有整合验收，覆盖：

- 登录、密码加密、会话、教师权限、学生导入和账号生命周期。
- 群聊、私聊、消息持久化及 WebSocket 认证。
- 积分、宝箱、装备、回收、融合与配装授权。
- 3D 地图、物理、战斗、回合、网络同步与 1v1 决斗。
- 根入口、大厅、聊天室、各游戏路由及旧路由移除。

修改游戏后应保持已有测试通过，并为本轮修改添加相应测试。不能只以“页面能打开”作为验收依据。

---

## 5. 目录与关键文件

```text
chatroom/
├── server.js                         # 云端生产入口，设置环境并启动 classroom
├── package.json                      # 项目版本、根依赖与测试命令
├── package-lock.json
├── test-integration.js               # 路由、登录、权限、WebSocket 整合验收
├── deploy/
│   └── ecosystem.config.js           # PM2 单实例生产配置
└── classroom/
    ├── server.js                     # 聊天、账号 API、教师管控、贪吃蛇、你画我猜、2D 平台枪战、WS 调度
    ├── fps3d_server.js               # 3D 团队死斗权威战局、物理、战斗与结算
    ├── auth_store.js                 # 账号、密码、会话与管理员数据
    ├── economy_store.js              # 积分、宝箱、皮肤、装备、回收和融合持久化
    ├── package.json
    ├── package-lock.json
    ├── test/                         # 现有 35 项自动测试
    └── public/
        ├── index.html                # 大厅、聊天室、游戏中心、开箱及游戏舞台 DOM
        ├── style.css                 # 全部界面样式、响应式和动效
        ├── app.js                    # 登录、WS、聊天、管理台、SPA 路由、贪吃蛇和你画我猜客户端
        ├── arena.js                  # 2D 平台枪战客户端渲染与输入
        ├── fps3d.js                  # Three.js 3D 渲染、HUD、动画与客户端预测
        ├── fps3d-map.js              # 浏览器/Node 共享地图、武器与皮肤配置
        ├── cases.js                  # 宝箱、库存、装备与展柜客户端
        ├── game-fullscreen.js        # 全屏与 Pointer Lock 清理
        ├── vendor/three.min.js        # 本地 Three.js，不依赖 CDN
        └── assets/                   # 图标、预览、音效和贴纸资源
```

运行期目录（不要提交，也不要在部署时覆盖）：

```text
classroom/data/accounts.json          # 学生、教师与管理员账号
classroom/data/economy.json           # 积分、宝箱和装备数据
classroom/data/groups.json            # 群组数据
classroom/data/messages.json          # 聊天消息
classroom/public/uploads/             # 用户头像、自定义贴纸等上传文件
```

---

## 6. 当前页面路由

服务端必须允许直接访问和刷新以下 SPA 路径：

| 路径 | 用途 |
| --- | --- |
| `/` | 前置路由大厅 |
| `/chat` | 聊天室 |
| `/teacher` | 教师入口/管理界面 |
| `/games` | 游戏中心 |
| `/games/fps3d` | 3D 团队死斗 |
| `/games/arena` | 2D 平台枪战 |
| `/games/snake` | 多人贪吃蛇 |
| `/games/draw` | 你画我猜 |
| `/cases` | 宝箱、库存和配装 |

前端路由核心位于 `classroom/public/app.js` 的 `window.AppRouter`：

- `VALID_GAMES = new Set(["fps3d", "arena", "snake", "draw"])`
- `parseRoute()` 解析地址。
- `openGameStageById()` 打开对应游戏舞台。
- `navigateTo()` 负责单页导航。
- `syncPortalUI()` 同步大厅、游戏人数和启停状态。

新增或修改游戏路由时，必须同步检查：

1. `classroom/server.js` 的 Express 页面路由白名单。
2. `classroom/public/index.html` 的页面和舞台结构。
3. `classroom/public/app.js` 的 `VALID_GAMES`、路由解析、打开与关闭逻辑。
4. `test-integration.js` 的直接访问和刷新测试。
5. 教师游戏开关、实时人数、返回路径和浏览器前进/后退行为。

---

## 7. 四款游戏与修改入口

| 游戏 | ID / 路由 | 客户端 | 服务端 | 当前默认规则 |
| --- | --- | --- | --- | --- |
| 3D 团队死斗 | `fps3d` / `/games/fps3d` | `public/fps3d.js` | `fps3d_server.js` | 默认 30 杀或 5 分钟；支持团队死斗、1v1 决斗、观战、配装和投掷物 |
| 2D 平台枪战 | `arena` / `/games/arena` | `public/arena.js` | `classroom/server.js` 的 Arena 部分 | 默认先到 10 分或 150 秒结算；最多 8 名玩家，支持观战和补给箱 |
| 多人贪吃蛇 | `snake` / `/games/snake` | `public/app.js` | `classroom/server.js` 的 Snake 部分 | 默认物理帧间隔 50ms，支持冲刺、积分、死亡和复活 |
| 你画我猜 | `draw` / `/games/draw` | `public/app.js` | `classroom/server.js` 的 Draw 部分 | 默认 5 轮，支持实时笔画、猜词、积分和换词 |

开箱与配装页面 `/cases` 不是第五款游戏，但它与 3D 武器、皮肤和装备权限有直接关联。修改武器、数值或装备结构时，必须同时检查 `cases.js`、`economy_store.js` 和配装授权逻辑。

### 常用游戏环境变量

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `CHAT_GAME_GRACE_MS` | `0` | 教师关闭游戏前的缓冲时间 |
| `SNAKE_TICK_MS` | `50` | 贪吃蛇服务端物理帧间隔，限制在 33–100ms |
| `ARENA_ROUND_MS` | `150000` | 2D 平台枪战回合时长 |
| `ARENA_RESTART_MS` | `8000` | 平台枪战结算后的重开等待 |
| `ARENA_MAX_SEATS_PER_IP` | `2` | 平台枪战同 IP 席位限制 |
| `FPS3D_KILL_TARGET` | `30` | 3D 团队死斗目标击杀数 |
| `FPS3D_ROUND_MS` | `300000` | 3D 团队死斗回合时长 |
| `FPS3D_RESTART_MS` | `8000` | 3D 结算后的重开等待 |
| `FPS3D_DUEL_KILL_TARGET` | `7` | 1v1 决斗目标击杀数 |
| `FPS3D_DUEL_ROUND_MS` | `180000` | 1v1 决斗回合时长 |

修改数值时优先使用现有配置入口，不要在客户端和服务端分别硬编码两套不同数值。

---

## 8. WebSocket、账号与权威同步

### 连接与认证

客户端连接：

```text
生产：wss://777easyrent.cn/ws
本地：ws://localhost:3001/ws
```

连接后首先发送：

```json
{
  "type": "auth",
  "payload": {
    "sessionToken": "由登录接口签发的会话令牌"
  }
}
```

未完成认证不能进入聊天或游戏。HTTP 管理接口和经济接口使用现有 `authFetch()` 或 Bearer 会话令牌，不要另写绕过认证的通道。

### 常见游戏消息

以下仅作为定位入口，完整字段以源码和测试为准：

- 贪吃蛇：`snake_join`、`snake_respawn`、`snake_input`、`snake_sync`、`snake_leave`、`snake_unwatch`、`snake_tick`。
- 平台枪战：`arena_join`、`arena_input`、`arena_sync`、`arena_leave`、`arena_unwatch`、`arena_tick`。
- 你画我猜：`draw_game_start`、`draw_game_stroke`、`draw_game_skip`、`draw_game_end`、`draw_game_sync`、`draw_game_tick`。
- 3D 团队死斗：`fps3d_input` 及 `fps3d_server.js` 内处理的加入、战斗、快照和回合消息；另有 `fps3d_duel_invite` 等决斗邀请消息。

修改协议时必须同步更新客户端、服务端、测试和兼容性处理。若线上可能存在旧页面缓存，应优先保持旧消息可用，或明确做版本兼容。

### 必须保留的安全与性能边界

- 游戏状态以服务端为权威，不能信任客户端上传的积分、伤害、血量、击杀、装备或回合结果。
- 所有游戏入口都要检查登录身份、账号状态、教师游戏开关和席位/控制令牌。
- 保留 WebSocket `maxPayload`、分通道限流和发送队列背压保护。
- 不要向客户端下发管理密钥、其他账号会话或真实密码。
- 生产必须保持 `CHAT_CLOUD_MODE=1`，关闭本机免密超管。
- 游戏房间和进行中的对局主要在内存中；重启服务会结束当前对局。
- 账号、消息和经济数据必须持久化兼容，不能因为游戏更新被重置。
- 预计约 12 人同时在线，新增快照字段、广播频率和粒子特效要控制带宽与 CPU。

---

## 9. 教师控制与游戏状态

`classroom/server.js` 中现有开关：

```js
{
  snakeEnabled: true,
  drawEnabled: true,
  arenaEnabled: true,
  fps3dEnabled: true
}
```

教师可以分别启停四款游戏。修改游戏时必须验证：

- 教师关闭后，新玩家不能加入。
- 进行中的玩家按现有逻辑结算、退出或返回游戏中心。
- 重新开启后不会残留上局计时器、控制令牌或房间状态。
- 前端大厅、游戏中心和 `/api/info` 的状态保持一致。
- 普通学生不能伪造管理请求重新开启游戏。

`/api/info` 当前还提供 `gameConfig`、`gameShutdowns` 和 `liveGames` 等大厅状态。增加字段时应保持旧字段兼容。

---

## 10. 给 Gemini 的开发约束

1. **先读后改**：先阅读相关客户端、服务端和测试，不要只修改 UI 或只修改客户端数值。
2. **最小改动**：聚焦当前游戏需求，不重构无关聊天、账号或个人主页。
3. **保持零构建**：除非负责人明确同意，不引入 React、Vite、打包器或 CDN。
4. **保留现有协议**：消息、字段和 JSON 数据结构的变更必须说明兼容方案。
5. **服务端权威**：新增道具、武器、伤害、积分、宝箱或装备效果必须由服务端校验。
6. **单实例约束**：不能依赖多进程共享内存，也不要擅自改成 PM2 集群。
7. **不恢复已删除内容**：不恢复个人主页、球球大作战、混乱大枪战或 `legacy` 服务。
8. **不直接操作生产**：先提交代码、测试和验收说明；部署前必须由项目负责人确认。
9. **不覆盖真实数据**：部署包排除 `classroom/data/`、`classroom/public/uploads/` 和所有 `node_modules/`。
10. **不泄露凭据**：文档、提交、日志和截图中不得包含服务器密码、学生数据、真实口令或私钥。

---

## 11. 修改完成后的验收清单

### 自动检查

- [ ] `npm test` 全部通过，现有 35 项测试无回归。
- [ ] 新增功能有对应测试。
- [ ] 相关 Node.js 文件通过 `node --check`。
- [ ] 无调试口令、真实数据、私钥或敏感日志进入提交。

### 浏览器验收

- [ ] `/`、`/chat`、`/games`、`/games/<gameId>`、`/cases` 直接打开和刷新均正常。
- [ ] 浏览器控制台无新增错误。
- [ ] 两个测试账号可以登录、重连并进入同一游戏。
- [ ] 游戏开始、操作、命中/计分、死亡/结束、重开流程完整。
- [ ] 教师关闭和重新开启对应游戏正常。
- [ ] 学生无法通过修改客户端消息越权。
- [ ] 退出游戏后无残留计时器、动画循环、Pointer Lock 或重复 WebSocket。
- [ ] 桌面端和需要支持的移动端操作均正常。

### 交付说明

Gemini 完成后应提供：

1. 功能变更摘要。
2. 修改文件列表。
3. WebSocket / API / 数据结构是否变化及兼容方案。
4. 自动测试和浏览器验收结果。
5. 新分支名与提交哈希。
6. 部署注意事项和仍需人工确认的风险。

---

## 12. 线上部署参考（仅授权后执行）

### 部署前备份

```bash
cd /opt/qionglang-chat
ts=$(date +%Y%m%d-%H%M%S)
backup=/opt/qionglang-chat-backup-$ts
mkdir -p "$backup"
tar -czf "$backup/app-and-data.tar.gz" \
  --exclude='./node_modules' \
  --exclude='./classroom/node_modules' \
  .
```

### 更新依赖、重启和检查

代码应通过安全文件传输发布到 `/opt/qionglang-chat`，不要假设服务器可以直接访问 GitHub，也不要用真实数据目录做覆盖式解压。

```bash
cd /opt/qionglang-chat
npm ci --omit=dev
npm --prefix classroom ci --omit=dev
pm2 restart deploy/ecosystem.config.js --update-env
pm2 save

curl -f http://127.0.0.1:3001/
curl -f http://127.0.0.1:3001/chat
curl -f http://127.0.0.1:3001/games
curl -f http://127.0.0.1:3001/cases
pm2 describe qionglang-chat
```

部署前后应比对以下文件的哈希，确认程序更新没有改动真实数据：

```bash
sha256sum classroom/data/*.json
```

最后验证：

- `https://777easyrent.cn/` 已显示新大厅。
- 新游戏路由和静态资源返回 200。
- `wss://777easyrent.cn/ws` 可以建立连接。
- PM2 显示目标版本且状态为 `online`。
- 账号、装备、群组、消息和上传文件保持完整。
- 旧 `legacy` 地址仍返回 404。

---

## 13. 版本号建议

当前版本为 `v2.1.0`。建议：

- 日常开发：直接在新分支持续提交，不必每个提交都升版本。
- 小修复发布：例如 `v2.1.1`。
- 新游戏、新玩法或较大功能：例如 `v2.2.0`。
- 不兼容的协议或数据结构变更：先评审，再考虑升级主版本。

每次生产部署至少记录：**Git 提交哈希、版本号、备份位置、测试结果和数据校验结果**。

---

## 14. 本轮给 Gemini 的实际工作方式

请先完成以下动作，再开始修改：

1. 阅读本文件以及与你负责游戏相关的源码和测试。
2. 获取最新 `origin/main`，确认当前基线不是旧备份分支。
3. 复述你准备修改的游戏、涉及的客户端/服务端文件、协议影响和验收方法。
4. 等待负责人确认具体游戏需求后，在新分支实施。
5. 完成后只交付可验证的代码、测试和说明，不直接部署生产，不覆盖线上数据。
