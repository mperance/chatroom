# 比特老师 · 云课堂聊天室与多人游戏平台 — 项目全景技术文档

> 本文档面向需要快速理解本仓库全貌并进行后续架构设计、功能扩展或重构规划的 Agent 与开发者。内容均基于代码库当前最新提交（`7d0b4e8`）核实整理。

---

## 1. 项目定位与核心架构

**Bit Teacher Cloud Classroom（比特老师 · 云课堂聊天室）** 是一个面向机房课堂与公网云课堂教学的**零构建（Zero-Build）、离线资源优先**的实时多媒体聊天室、课堂管理与多人联机游戏平台。

### 1.1 技术栈与设计原则
- **运行时与后端**：Node.js（推荐 v20 LTS）、`express`（`^4.19.2`）、`ws`（`^8.18.0`）。独立子游戏 `knowledge-duel-server.js` 甚至采用零第三方依赖的原生 `http` + RFC6455 WebSocket 实现。
- **前端**：原生 HTML5 / CSS3 / Vanilla JS（无 Webpack / Vite / React 等构建步骤），直接由 Express / Node 静态托管；3D 渲染采用离线打包的 `Three.js`（`classroom/public/vendor/three.min.js`）。
- **离线自包含**：音频（CC0/BSD 开源音效）、SVG 图标雪碧图、贴纸包、卡牌立绘与 `Three.js` 全部内置仓库，不依赖外部 CDN。
- **持久化方式**：无外部数据库，使用轻量级 JSON 文件持久化 + 内存态索引 + 原子写文件（写入 `.tmp` 后 `fs.renameSync` 覆盖）+ 防抖落盘（默认 `120ms`）。
- **单实例内存权威**：实时聊天在线态与游戏房态保存在单进程内存中，PM2 生产配置强制 `instances: 1, exec_mode: 'fork'`。

### 1.2 双服务进程与网络拓扑

生产环境通过 PM2 运行两个独立 Node 进程，并由 Nginx 反向代理统一对外提供服务：

```text
浏览器客户端 (HTTPS/HTTP + WSS/WS)
   │
   ▼
Nginx (80 / 443 / 8443)
   ├── location /                ──▶ 127.0.0.1:3001 (qionglang-chat: server.js -> classroom/server.js)
   │     ├── SPA 页面 (/ , /chat, /games, /games/:gameId, /cases)
   │     ├── REST API (/api/*) & 静态资源 (/uploads/*, /assets/*)
   │     └── WebSocket (/ws)  —— 聊天、管控、Snake/Arena/Draw/Dust2/Spire
   │
   └── location /knowledge-duel/ ──▶ 127.0.0.1:3088 (knowledge-duel: knowledge-duel-server.js)
         ├── 静态游戏页面与题库 (/knowledge-duel/*)
         └── WebSocket (/knowledge-duel/ws -> 代理至 3088/ws) —— 知识卡牌 1v1 联机
```

> **重要路由约定**：Nginx 中必须使用 `location /knowledge-duel/`（末尾斜杠）代理到 `http://127.0.0.1:3088/`，绝不可配置裸 `location /ws`，否则会劫持主站 `3001` 的 `/ws` 通道导致聊天室与死斗游戏断连。客户端 `knowledge-duel/js/mp.js` 会根据 `location.pathname.startsWith('/knowledge-duel')` 自动在 `/knowledge-duel/ws` 与 `/ws` 间切换。

---

## 2. 仓库目录结构

```text
chatroom/
├── server.js                         # 统一云端启动入口（默认端口 3001，强制 CHAT_CLOUD_MODE=1）
├── knowledge-duel-server.js          # 《脑力守护者：知识卡牌对决》独立 HTTP+WS 服务器（默认端口 3088）
├── package.json                      # 根脚本：start / dev / test
├── test-integration.js               # 根入口跨端整合验收测试
├── 部署指南.md                        # 云服务器从零部署文档
├── deploy/
│   ├── ecosystem.config.js           # PM2 双进程配置 (qionglang-chat:3001, knowledge-duel:3088)
│   ├── nginx.conf                    # 初始 Nginx 模板
│   └── nginx-final.conf              # 生产 Nginx 配置模板（含 /knowledge-duel/ 与 HTTPS）
├── knowledge-duel/                   # 《脑力守护者：知识卡牌对决》纯静态前端与本地题库
│   ├── index.html
│   ├── css/style.css
│   ├── data/                         # 语文/英语/古诗/词汇 JSON 题库
│   ├── assets/                       # 角色立绘、卡牌插画、音效
│   └── js/                           # engine.js, ui.js, mp.js, data.js, questions.js, chat-bridge.js 等
└── classroom/                        # 云课堂核心应用（也可独立作为局域网版运行）
    ├── server.js                     # Express + WS 主核心（~7300 行：鉴权、聊天、管控、Snake/Arena/Draw）
    ├── auth_store.js                 # 账号、角色、会话 Token、群组、消息历史持久化
    ├── economy_store.js              # 积分、空投、武器箱/钥匙、开箱保底、库存、StatTrak、融合持久化
    ├── task_store.js                 # 群聊课堂任务发布、打卡/附件提交、审核与奖励持久化
    ├── fps3d_server.js               # 3D 团队死斗 (Dust2 & 1v1 Duel) 服务端权威物理与战局引擎
    ├── spire_server.js               # 《深渊尖塔》服务端房间中继（房主权威快照 + 校验清洗）
    ├── package.json                  # 子项目脚本：npm test -> node --test test/*.test.js
    ├── test/                         # 9 个测试文件，共 46 个自动化测试用例
    └── public/                       # 零构建 SPA 前端
        ├── index.html                # 主页面骨架（门户大厅、聊天剧场、游戏舞台、武器库、管控台、Dock）
        ├── style.css                 # 全局样式（Bento 空间门户、暗黑玻璃拟态、CS2 结算卡片等）
        ├── app.js                    # SPA 路由、WS 通信、聊天 UI、Snake/Draw/管理员/任务前端逻辑
        ├── arena.js                  # 2D 平台枪战 Canvas 客户端与输入同步
        ├── fps3d.js                  # Three.js Dust2 3D 渲染、武器/手部动画、HUD、赛后实景队列与 MVP 特效
        ├── fps3d-map.js              # Node 与浏览器共享：地图几何体、武器表、皮肤/箱子/磨损目录、Pose 与称号引擎
        ├── cases.js                  # CS 武器库与开箱中心前端逻辑（55 格滚轮、3D 检视、融合、炫耀）
        ├── spire.js                  # 聊天室内嵌深渊尖塔桥接控制
        ├── game-fullscreen.js        # 统一全屏与 Pointer Lock 生命周期管理
        ├── vendor/three.min.js       # 离线 Three.js 库
        ├── assets/                   # icons.svg、音频(audio/)、贴纸(stickers/)、门户图标与动图预览
        ├── games/spire/              # 《深渊尖塔》前端完整客户端（由 iframe/舞台承载）
        └── uploads/                  # 运行时上传的头像、贴纸、聊天图片与文件（Git 忽略，部署必须保留）
```

---

## 3. 核心业务子系统详解

### 3.1 启动模式与账号权限体系（`classroom/auth_store.js` & `classroom/server.js`）

- **两种运行模式**：
  1. **云端模式**（根目录 `node server.js`，设置 `CHAT_CLOUD_MODE=1`）：监听 `0.0.0.0:3001`，关闭本机免密登录，所有用户必须账号密码登录；首次初始化超管账号 `bitelaoshi`（`比特老师`），若未设环境变量则生成随机 10 位初始口令打印至控制台并要求首次改密（`CHAT_TEACHER_MUST_CHANGE=1`）。
  2. **局域网机房模式**（`classroom/server.js` 直接启动）：从 `3000` 端口起自动探测可用端口并识别局域网 IP，允许宿主机免密快速进入超管台（`/api/auth/host-login`）。
- **三级角色体系**：
  - `super_admin`（超级管理员 / 主教师）：拥有全权限，可创建/管理普通 `teacher` 管理员账号及安全设置。
  - `teacher`（普通教师管理员）：可管理学生账号（单个创建、Excel/CSV 批量导入、重置密码、禁用/删除、改名锁定）、管控课堂（禁言/全员禁言/启停游戏/发布审核任务/管理学习小组/发放积分与武器箱）。
  - `student`（学生）：使用聊天、任务提交、开箱配装与游戏功能。
- **安全机制**：
  - 口令采用 Node 原生 `crypto.scrypt` 加盐哈希存储。
  - 会话通过 `Authorization: Bearer <token>` 或 `X-Session-Token` 传递。
  - 登录暴力破解限流（连续 5 次错误触发锁定冷却）；WebSocket 采用分层令牌桶限流（聊天通道 / 控制通道 / 游戏输入通道）与发送队列背压控制（软限 `256KB` / 硬限 `1MB`）。

### 3.2 实时聊天、群组与多媒体传输
- **SPA 路由**：`/`（Bento 空间门户大厅）、`/chat`（沉浸式聊天剧场）、`/games`（数字卡带库游戏中心）、`/games/:gameId`（直入游戏舞台）、`/cases`（CS 武器库与开箱中心），另有 `/teacher` 跳转/管理路由。
- **底部全息悬浮 Dock**（`#spatial-dock`）：通过点击触发 `.is-expanded` 展开/收起（已修复早先 hover 锁死问题），支持点击外部、`Esc` 键及切路由自动收起。
- **5 个系统预设大厅**（不可删除/改结构）：
  - `grp_lobby`（云课堂全员大厅）
  - `snake_lobby`（多人贪吃蛇大作战）
  - `draw_lobby`（你画我猜趣味画板）
  - `arena_lobby`（平台枪战）
  - `fps3d_lobby`（3D团队死斗(Dust2)）
- **自定义学习小组**：支持创建小组、设置人数上限（`maxMembers`）、增删成员与解散群聊（同时清理关联消息与任务）。
- **消息与附件**：
  - 支持文本、Emoji、贴纸（内置含 `deepseek` 系列表情包，支持自定义上传 `<= 1MB`）、自定义头像（`<= 2MB`）、图片（支持粘贴/拖拽/灯箱预览）、教学文件（`<= 4MB`，拦截危险脚本后缀，`/uploads/files` 强制 `Content-Disposition: attachment` 与 `X-Content-Type-Options: nosniff`）。
  - 群聊/私聊历史持久化（单会话保留最近 300 条），支持 1v1 离线私聊历史同步、全班互动动效（震屏、彩屑、彩虹流光）、学生举手求助及聊天室特殊卡片（课堂任务卡 `classroom_task`、皮肤炫耀卡 `chat_share_skin`、尖塔邀请/战报卡 `spire_invite` / `spire_match_result`）。

### 3.3 课堂任务与 CS 经济闭环（`task_store.js` + `economy_store.js`）
1. **课堂任务系统（`task_store.js`）**：
   - 教师在群聊发布两类任务：**一键打卡**（`autoApproved` 自动通过）与**提交截图/文件待审核**（支持教师退回重交或审核通过）。
   - 任务状态与完成进度在群顶部置顶栏与消息流卡片实时广播同步（`task_updated` / `task_reward_granted` / `task_review_rejected`）。
2. **积分与武器库开箱系统（`economy_store.js` + `fps3d-map.js` + `cases.js`）**：
   - **奖励来源**：课堂任务自动发奖、教师全班/定向空投（`/api/admin/drops/grant`）、手动调整积分（`/api/admin/points/adjust`）。教师账号支持无限积分测试。
   - **武器箱与概率**：内置两款武器箱——`case_dust2_classic`（60 积分，含爪子刀/M9 刺刀池）与 `case_mirage_legend`（80 积分，含蝴蝶刀/爪子刀池），钥匙默认 100 积分；支持「课堂爽快版（classroom）」与「官方概率版（official）」两套掉率权重，并有 **24 次未出隐秘/金则第 25 发保底**（`SOFT_PITY_THRESHOLD = 24`）机制。
   - **5 级稀有度**：`milspec`（军规）→ `restricted`（受限）→ `classified`（保密）→ `covert`（隐秘）→ `exceedingly_rare`（罕见金/刀具）。
   - **5 级磨损与特殊属性**：`FN`（崭新）、`MW`（略磨）、`FT`（久经）、`WW`（破损）、`BS`（战痕）；支持 **StatTrak™** 击杀计数器（在 Dust2 实战击杀后真实累加并持久化！）。
   - **库存流转**：装备配装（实时校验所有权，未解锁刀具如蝴蝶刀/M9 不可装备）、单件回收换积分、**5 合 1 汰换融合**（`fuseSkins`，逐级晋升，禁止隐秘级与刀具参与融合）、聊天室发送皮肤炫耀卡片。

---

## 4. 六大联机小游戏矩阵

前五款内置于 `classroom` 主进程并受教师 `gameConfig`（`snakeEnabled` / `drawEnabled` / `arenaEnabled` / `fps3dEnabled` / `spireEnabled`）实时启停管控；第六款独立运行于 `3088` 端口并在游戏中心提供入口。

| 游戏 | 后端模块 | 前端模块 | 同步架构 | 核心玩法与最新特性 |
| :--- | :--- | :--- | :--- | :--- |
| **3D 团队死斗 (Dust2)** | `classroom/fps3d_server.js` | `fps3d.js` + `fps3d-map.js` | 服务端权威 50ms Tick + 延迟补偿（6 帧历史） | 见 **§4.1 详述**（红蓝 12 人+16 观战 / 1v1 约战单挑 / CS2 实景赛后结算与 MVP 金光特效） |
| **平台枪战 (2D Arena)** | `classroom/server.js` | `classroom/public/arena.js` | 服务端权威物理与弹道 | 1280×720 横版跳跃竞技，8 人+16 观战，先到 10 分或 150s 结算，支持地图随机补给箱 |
| **多人贪吃蛇大作战** | `classroom/server.js` | `classroom/public/app.js` | 服务端权威 50ms Tick | 1200×800 竞技场，鼠标全向平滑转向与加速冲刺、地图食物与击杀掉落、快速复活 |
| **你画我猜** | `classroom/server.js` | `classroom/public/app.js` | 服务端房间状态 + 笔画中继 | 5 轮轮流画猜（60s/轮），7 色画笔+橡皮擦，群聊文本自动判分拦截（答对+10 / 画师+5） |
| **深渊尖塔 (Spire)** | `classroom/spire_server.js` | `classroom/public/games/spire/*` + `spire.js` | 房主浏览器权威 + 服务端定向中继与清洗 | 最多 4 人联机爬塔，4 职业（战士/猎人/术士/圣骑士），合作 Coop 与对战 PvP，36+ 卡牌/遗物/药水；中继限制 128KB 快照与 5 分钟断线重连宽限 |
| **知识卡牌对决** | `knowledge-duel-server.js` | `knowledge-duel/*` | 零依赖 RFC6455 WS 中继（3088） | 数学/语文/英语三大学科流派，15 张固定卡组，4 个年级题库隔离（`g12`/`g34`/`g56`/`g79`），支持人机 Boss 与跨设备 1v1 抢答打断 |

### 4.1 重点模块深度剖析：3D 团队死斗 (Dust2)

这是本项目体量最大、近期迭代最密集的核心玩法模块：
- **双模式与双地图**（定义于 `classroom/public/fps3d-map.js`）：
  - `dust2`（标准沙城）：71m × 71m，涵盖 T 家高台、中门（Mid Double Doors + 狙击缝 + X-Box）、A 小/A 大/A 点、B 洞/B 点/CT 家。默认 30 杀制 / 300s，最多 12 名玩家 + 16 名观战。
  - `duel`（1v1 约战单挑场）：35.5m × 35.5m（标准图 1/4 面积），通过聊天室发起 `fps3d_duel_invite` 创建独立隔离房间。默认 7 杀制 / 180s。
- **武器与投掷物体系**（`FPS3D_WEAPONS`）：
  - 主武器：`ak47`（AK-47 · 狂徒）、`m4a1`（M4A1-S · 幻影）、`awp`（AWP · 冥驹，二段开镜）、`mp9`（MP9 · 蜂刺）、`nova`（Nova · 新星，8 颗弹丸霰弹）。
  - 副武器：`deagle`（沙鹰 · 正义）、`usp`（USP-S · 幽灵）。
  - 近战（Slot 3）：`knife`（爪子刀）、`butterfly`（蝴蝶刀，开箱限定）、`m9`（M9 刺刀，开箱限定），区分左键轻击与右键重击（含背刺判定）。
  - 投掷物（Slot 4）：`hegrenade`（高爆雷）、`smokegrenade`（烟雾弹，12s 阻挡视野）、`flashbang`（闪光弹，视角致盲衰减），支持左键远投 / 右键轻抛。
- **渲染与性能优化**：
  - 关闭 `shadowMap` 改用脚底假阴影贴图，静态地图块按材质合并批处理（`fps3d-map.js` + `fps3d-map.test.js` 校验），显著降低低配机房核显开销。
  - 支持自由定制键位、鼠标灵敏度、切换/长按开镜模式、滚轮切枪、命中方向指示器、漂浮伤害数字与无畏契约连杀音效。
- **CS2 风格战后实景结算系统（`fc0fcdc`～`7d0b4e8` 最新特性）**：
  - 回合 `status === "ended"` 时服务端追加下发 `shotsFired`、`shotsHit`、`heDamage`、`meleeKills`、`backstabKills`、`topWeaponId`、`topSkinId`、`topSkinWear`。
  - 前端直接隐藏战斗 HUD，在 Dust2 中路（或 Duel 中心广场）实景排列红/蓝两队可动关节 3D 人物模型，提供 6 种站姿（`PODIUM_POSES`：`champion` 王者振臂 / `aim_ready` 战术架枪 / `swagger_hip` 街头酷姿 / `assassin_crouch` 刺客潜行 / `hero_kneel` 低姿警戒 / `salute_ready` 傲然立枪），保证同队站姿互异并支持点击角色切换 Pose。
  - `computeMatchAwardsAndPodium()` 自动评选趣味称号（如「爆头机器」「老六刺客」「雷神」「人体描边大师」等），每位角色身前实时投影 CS2 评价卡片；支持「双队同框 / 红队 T / 蓝队 CT」机位切换、鼠标拖拽微调机位及「详细战报」切换。
  - **MVP 专属 3D 特效**：双层金色地环、旋转符文环、半透明金光光柱、12 颗螺旋升空金粒、头顶旋转金冠及暖金色点光源（下局开始时统一 `dispose()` 回收显存）。

---

## 5. 数据持久化与 API / 协议速查

### 5.1 持久化文件清单（`classroom/data/`）
- `accounts.json`：账号凭据（scrypt 哈希）、角色、改名锁、禁用态、教师超管配置。
- `groups.json`：自定义学习小组结构与成员列表。
- `messages.json`：各群聊与 1v1 私聊历史（单会话上限 300 条）。
- `economy.json`：积分、待领空投、武器箱/钥匙数量、开箱保底计数、皮肤库存与 StatTrak 击杀数、掉率模式配置。
- `tasks.json`：课堂任务定义与学生提交/审核记录。
- 上传目录：`classroom/public/uploads/{avatars,stickers,images,files}/`。

### 5.2 核心 HTTP API 分组（`classroom/server.js`）
- **系统与认证**：`GET /api/info`、`POST /api/auth/host-login`、`POST /api/auth/login`、`POST /api/auth/logout`、`POST /api/auth/change-password`
- **管理员与账号**：`GET/POST /api/admin/accounts`、`POST /api/admin/accounts/import`、`POST /api/admin/accounts/:userId/reset-password`、`DELETE /api/admin/accounts/:userId`、`POST /api/admin/settings`、`POST /api/admin/messages/clear`
- **群组与上传**：`GET /api/messages/history`、`GET /api/users/online`、`GET /api/stickers`、`POST /api/upload/{avatar,sticker,chat-media}`、`GET /api/groups/:groupId`、`GET/PATCH/DELETE /api/admin/groups...`
- **课堂任务**：`GET/POST /api/tasks`、`POST /api/tasks/:taskId/{submit,review,close,reopen}`、`DELETE /api/tasks/:taskId`
- **经济与开箱**：`GET /api/economy/me`、`GET /api/economy/showcase/:userId`、`POST /api/economy/drops/claim`、`POST /api/economy/shop/{buy-key,buy-case}`、`POST /api/economy/teacher/cases`、`POST /api/economy/cases/open`、`POST /api/economy/inventory/{equip,recycle,fuse}`、`POST /api/admin/{drops/grant,points/adjust}`

### 5.3 核心 WebSocket 消息前缀（`/ws`）
- **认证与社交**：`auth`、`profile_update`、`history_fetch`、`chat` / `send_msg`、`group_create`、`chat_share_skin`、`student_hand_raise`、`reaction`、`heartbeat`
- **教师实时管控**：`admin_rename_user`、`admin_clear_hand_raise`、`admin_mute_user`、`admin_global_mute`、`admin_toggle_game`
- **游戏通道**：
  - `fps3d_*`（`join` / `leave` / `sync` / `unwatch` / `input` / `select_weapon` / `select_skin` / `duel_invite` / `duel_respond` / `duel_cancel`）
  - `arena_*`（`join` / `leave` / `sync` / `unwatch` / `input` + 测试钩子 `arena_test_*`）
  - `snake_*`（`join` / `respawn` / `leave` / `sync` / `unwatch` / `input`）
  - `draw_game_*`（`start` / `stroke` / `skip` / `end` / `sync`）
  - `spire_*`（`list` / `invite` / `match_result` 及中继信令）

---

## 6. 测试体系与本地开发规范

### 6.1 自动化测试（`npm test`）
根目录执行 `npm test` 会依次运行 `classroom` 的 9 组 `node --test` 用例（共 **46 项**）及根目录整合验收脚本：
1. `classroom/test/auth-store.test.js`：密码哈希、超管引导、批量导入、防爆破限流、群组/消息持久化。
2. `classroom/test/account-server.test.js`：HTTP/WS 鉴权、单 IP 切号、离线私聊与管理生命周期。
3. `classroom/test/economy-store.test.js`：空投领取、买箱/买钥、55 格开箱与 25 发保底、装备校验、5 合 1 融合。
4. `classroom/test/task-group-upload.test.js`：课堂任务打卡/审核/发奖、4MB 文件上传与群组管理。
5. `classroom/test/fps3d-map.test.js`：地图边界、玩家碰撞体积、武器/皮肤目录、材质合批。
6. `classroom/test/fps3d-physics.test.js`：地面支撑、斜坡、水平碰撞与射线检测。
7. `classroom/test/fps3d-server.test.js`：组队平衡、输入 TTL、Hitscan/护甲/霰弹/延迟补偿、近战与投掷物、1v1 单挑隔离房、`ended` 快照统计扩展。
8. `classroom/test/fps3d-client-utils.test.js`：音频清单对齐、渲染性能护栏、`computeMatchAwardsAndPodium()` 称号与互异 Pose 分配。
9. `classroom/test/spire-relay.test.js`：房主迁移、恶意事件清洗、128KB 快照拦截与教师关停清理。
10. `test-integration.js`：验证根入口 `server.js`、云端禁免密、多账号登录与 WS 整合链路。

### 6.2 环境与安全约束（做规划与执行时必读）
- **Shell 环境**：开发机为 Windows PowerShell 5.1（使用 `;` 连接命令，避免 `&&`、`||` 或 POSIX 命令）。
- **测试隔离**：所有测试必须使用临时 `CHAT_DATA_DIR`（如 `os.tmpdir()`），严禁读取、打印或提交 `classroom/data/` 真实运行时账号、口令及外部运维凭据。
- **部署保留项**：线上部署目录为 `/opt/qionglang-chat`（域名 `777easyrent.cn`），更新代码时必须保留 `/opt/qionglang-chat/classroom/data`、`/opt/qionglang-chat/classroom/public/uploads` 及现行 `/etc/nginx/conf.d/chatroom.conf`。

---

## 7. 当前已实现状态与规划扩展建议

### 7.1 当前状态（截至提交 `7d0b4e8`）
- 线上服务器（`777easyrent.cn`）与 `origin/main` 均已同步至最新提交 `7d0b4e8`。
- 全套 `46/46` 测试 + 整合验收均已通过，双 WebSocket 通道（`/ws` 与 `/knowledge-duel/ws`）及 Dust2 CS2 战后实景 MVP 特效均已线上生效。

### 7.2 架构耦合点与后续规划切入方向
供负责规划的 Agent 在设计新需求时重点评估：
1. **单文件膨胀风险**：[classroom/server.js](classroom/server.js) 目前超过 7200 行，同时承载 HTTP 路由、WS 网关、管理后台以及 Snake / Arena / Draw 三个游戏的引擎；若新增游戏或复杂课堂业务，建议优先像 `fps3d_server.js` / `spire_server.js` 一样拆分为独立模块。
2. **经济/跨游戏奖励打通**：目前积分奖励主要来自「课堂任务」与「教师空投」，尚未自动与 Dust2 / Arena / Snake / 知识大乱斗 的对局胜负或 MVP 结算挂钩；规划新玩法时可重点利用 `economyStore.grantTaskReward` 或新增局末奖励接口，同时注意防刷分校验。
3. **Dust2 后续玩法扩展空间**（依托现有 `fps3d_server.js` 的 `room.mode` 与 `SHARED.MAPS` 多图架构）：
   - **法则突变大乱斗**（每回合/每分钟随机全图物理或武器 Buff，如低重力、全员一击必杀、无限手雷）。
   - **沙二暗夜感染（生化模式）**（调暗环境光 + 手电筒锥形光 + 阵营转化）。
   - **闪电回防 / C4 爆破模式**（Dust2 A/B 点埋包拆包机制与回合制经济）。
   - **枪王军备竞赛**（击杀自动升阶换枪，最终近战刀决胜）。
   - **阵亡掉枪捡皮肤**（地面武器实体生成与捡取，体验他人高稀有度皮肤）。
   - **中门答题抢神装**（与课堂知识点结合：中门定时刷出答题点或补给箱，答对获得强力武器或高额加成）。
4. **知识大乱斗深度整合**：目前 `/knowledge-duel/` 运行在独立进程 `3088`，与主站 `3001` 尚未共享登录态与积分钱包（仅在游戏中心提供外链入口与 `ChatBridge` 骨架）；若未来需要统一账号/排行榜/积分闭环，可在规划阶段评估是否保留独立微服务并通过签名 Token / 内部 RPC 互通，或合入主进程。
