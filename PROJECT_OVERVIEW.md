# 比特老师 · 云课堂聊天室与多人游戏平台 — 项目全景技术文档

> 本文档面向需要快速理解本仓库全貌并进行后续架构设计、功能扩展或重构规划的 Agent 与开发者。内容均基于代码库当前最新代码（基线提交 `a3b6af7`）核实整理。

---

## 1. 项目定位与核心架构

**Bit Teacher Cloud Classroom（比特老师 · 云课堂聊天室）** 是一个面向机房课堂与公网云课堂教学的**零构建（Zero-Build）、离线资源优先**的实时多媒体聊天室、课堂管理、跨游戏经济生态与多人联机游戏平台。

### 1.1 技术栈与设计原则
- **运行时与后端**：Node.js（推荐 v20 LTS）、`express`（`^4.19.2`）、`ws`（`^8.18.0`）。独立子游戏联机服务 `knowledge-duel-server.js` 采用零第三方依赖的原生 `http` + RFC6455 WebSocket 实现。
- **前端**：原生 HTML5 / CSS3 / Vanilla JS（无 Webpack / Vite / React 等构建步骤），直接由 Express / Node 静态托管；3D 渲染采用离线打包的 `Three.js`（`classroom/public/vendor/three.min.js`）。
- **离线自包含**：音频（CC0/BSD 开源音效与 RVC 配音）、SVG 图标雪碧图、贴纸包、手绘水彩地图、卡牌立绘与 `Three.js` 全部内置仓库，不依赖外部 CDN。
- **持久化方式**：无外部数据库，使用轻量级 JSON 文件持久化 + 内存态索引 + 原子写文件（写入 `.tmp` 后 `fs.renameSync` 覆盖）+ 防抖落盘（默认 `120ms`）。
- **单实例内存权威**：实时聊天在线态、经济交易与游戏房态保存在单进程内存中，PM2 生产配置强制 `instances: 1, exec_mode: 'fork'`。

### 1.2 双服务进程与网络拓扑

生产环境通过 PM2 运行两个独立 Node 进程，并由 Nginx 反向代理统一对外提供服务：

```text
浏览器客户端 (HTTPS/HTTP + WSS/WS)
   │
   ▼
Nginx (80 / 443 / 8443)
   ├── location /                ──▶ 127.0.0.1:3001 (qionglang-chat: server.js -> classroom/server.js)
   │     ├── SPA 页面 (/ , /chat, /games, /games/:gameId, /cases)
   │     ├── REST API (/api/*：鉴权、任务、CS武器库与交易市场、知识大乱斗云存档与1:2兑换)
   │     ├── 静态资源 (/uploads/*, /assets/*, /games/spire/*, 及本地直跑时的 /knowledge-duel 静态兜底)
   │     └── WebSocket (/ws)  —— 聊天、管控、实时经济推送、Snake/Arena/Draw/Dust2/PvE/Spire
   │
   └── location /knowledge-duel/ ──▶ 127.0.0.1:3088 (knowledge-duel: knowledge-duel-server.js)
         ├── 静态游戏页面、手绘地图、配音与题库 (/knowledge-duel/*)
         └── WebSocket (/knowledge-duel/ws -> 代理至 3088/ws) —— 知识卡牌 1v1 跨设备实时联机
```

> **重要路由约定**：
> 1. Nginx 中必须使用 `location /knowledge-duel/`（末尾斜杠）代理到 `http://127.0.0.1:3088/`，绝不可配置裸 `location /ws`，否则会劫持主站 `3001` 的 `/ws` 通道导致聊天室与死斗游戏断连。客户端 `knowledge-duel/js/mp.js` 会根据 `location.pathname.startsWith('/knowledge-duel')` 自动在 `/knowledge-duel/ws` 与 `/ws` 间切换。
> 2. 知识大乱斗既可通过云课堂 SPA 内嵌舞台 `/games/knowledge-duel`（`iframe` 承载 `/knowledge-duel/?embed=chatroom`）进入，也可直接新标签页访问 `/knowledge-duel/`；两者均依托主站 `3001` 签发的同源 `HttpOnly` 会话 Cookie / Bearer 令牌自动复用聊天室身份与云端存档。

---

## 2. 仓库目录结构

```text
chatroom/
├── server.js                         # 统一云端启动入口（默认端口 3001，强制 CHAT_CLOUD_MODE=1）
├── knowledge-duel-server.js          # 《脑力守护者：知识卡牌对决》独立 HTTP+WS 联机服务器（默认端口 3088）
├── package.json                      # 根脚本：start / dev / test
├── test-integration.js               # 根入口跨端整合验收测试
├── PROJECT_OVERVIEW.md               # 本项目全景技术文档
├── README.md                         # 仓库首页项目介绍与快速上手指南
├── 部署指南.md                        # 云服务器从零部署文档
├── deploy/
│   ├── ecosystem.config.js           # PM2 双进程配置 (qionglang-chat:3001, knowledge-duel:3088)
│   ├── nginx.conf                    # 初始 Nginx 模板
│   └── nginx-final.conf              # 生产 Nginx 配置模板（含 /knowledge-duel/ 与 HTTPS）
├── knowledge-duel/                   # 《脑力守护者：知识卡牌对决》V4.0 纯静态前端与本地题库
│   ├── index.html                    # 单页入口（当前版本缓存参数 ?v=hd15）
│   ├── css/style.css                 # 手绘绘本羊皮纸风格样式、百关地图与积分⇄金币交易所弹窗样式
│   ├── data/                         # 语文/英语/古诗/词汇 JSON 题库
│   ├── assets/                       # 角色立绘、卡牌插画、4 张手绘水彩篇章地图(map_ch1~ch4)、RVC 配音(sfx/)
│   └── js/                           # auth.js, profile.js, data.js, bank-en-foshan.js, campaign-data.js,
│                                     # campaign-ui.js, engine.js, ui.js, mp.js, pack-ritual.js,
│                                     # combo-ui.js, questions.js, audio.js, vfx.js, chat-bridge.js
└── classroom/                        # 云课堂核心应用（也可独立作为局域网版运行）
    ├── server.js                     # Express + WS 主核心（~7860 行：鉴权、聊天、管控、经济、任务、Snake/Arena/Draw）
    ├── auth_store.js                 # 账号、角色、会话 Token、群组、消息历史持久化
    ├── economy_store.js              # 积分、空投、武器箱/钥匙、开箱保底、库存、StatTrak、融合、PvE 日上限与皮肤交易市场持久化
    ├── kd_profile_store.js           # 知识大乱斗个人云存档、CS 武器库过关发奖防刷记录与原子金币账本
    ├── squire_profile_store.js       # 《再派见习骑士来！》云端存档、Boss 首通 +200 CS 积分防刷记录与原子金币账本
    ├── task_store.js                 # 群聊课堂任务发布、打卡/附件提交、审核与奖励持久化
    ├── fps3d_server.js               # 3D 团队死斗 (Dust2 & 1v1 Duel) 服务端权威物理与战局引擎
    ├── fps3d_pve.js                  # 3D PvE《反应堆核心》Boss 团本服务端引擎（~2560 行：AI 寻路、多阶段 Boss、救援与补给）
    ├── spire_server.js               # 《深渊尖塔》服务端房间中继（房主权威快照 + 校验清洗）
    ├── package.json                  # 子项目脚本：npm test -> node --test test/*.test.js
    ├── test/                         # 11 个测试文件，共 57 个自动化测试用例
    └── public/                       # 零构建 SPA 前端
        ├── index.html                # 主页面骨架（门户大厅、聊天剧场、六大游戏舞台、武器库与交易市场、管控台、Dock）
        ├── style.css                 # 全局样式（Bento 空间门户、暗黑玻璃拟态、CS2 结算卡片、市场与 PvE 结算样式）
        ├── app.js                    # SPA 路由、WS 通信、聊天 UI、Snake/Draw/管理员/任务前端逻辑（~7755 行）
        ├── arena.js                  # 2D 平台枪战 Canvas 客户端与输入同步
        ├── fps3d.js                  # Three.js Dust2 + PvE《反应堆核心》3D 渲染、武器/手部动画、HUD、MVP 特效与团本结算
        ├── fps3d-map.js              # Node 与浏览器共享：Dust2/Duel/ReactorCore 地图几何、武器表、皮肤/箱子/磨损目录、Pose 与称号引擎
        ├── cases.js                  # CS 武器库、开箱中心（55 格滚轮、3D 检视、5合1融合）、待领积分与学生皮肤交易市场前端
        ├── spire.js                  # 聊天室内嵌深渊尖塔桥接控制
        ├── knowledge-duel-stage.js   # 聊天室内嵌《知识大乱斗》SPA 舞台、免密身份注入与一键跳转武器库桥接
        ├── squire-stage.js           # 聊天室内嵌《再派见习骑士来！》SPA 舞台、免密身份注入、教师热停与群聊 !指令 实时转发
        ├── game-fullscreen.js        # 统一全屏与 Pointer Lock 生命周期管理（含知识大乱斗与再派见习骑士来舞台）
        ├── vendor/three.min.js       # 离线 Three.js 库
        ├── assets/                   # icons.svg、音频(audio/)、贴纸(stickers/)、门户图标与动图预览
        ├── games/spire/              # 《深渊尖塔》前端完整客户端（由 iframe/舞台承载）
        ├── games/squire/             # 《再派见习骑士来！》单文件像素挂机策略小游戏与优化透明像素精灵图集
        └── uploads/                  # 运行时上传的头像、贴纸、聊天图片与文件（Git 忽略，部署必须保留）
```

---

## 3. 核心业务子系统详解

### 3.1 启动模式与账号权限体系（`classroom/auth_store.js` & `classroom/server.js`）

- **两种运行模式**：
  1. **云端模式**（根目录 `node server.js`，设置 `CHAT_CLOUD_MODE=1`）：监听 `0.0.0.0:3001`，关闭本机免密登录，所有用户必须账号密码登录；首次初始化超管账号 `bitelaoshi`（`比特老师`），若未设环境变量则生成随机 10 位初始口令打印至控制台并要求首次改密（`CHAT_TEACHER_MUST_CHANGE=1`）。
  2. **局域网机房模式**（`classroom/server.js` 直接启动）：从 `3000` 端口起自动探测可用端口并识别局域网 IP，允许宿主机免密快速进入超管台（`/api/auth/host-login`）。
- **三级角色体系（全站含游戏统一复用）**：
  - `super_admin`（超级管理员 / 主教师）：拥有全权限，**唯独超管**可创建/管理/删除普通 `teacher` 教师管理员账号及全局安全设置；在 CS 武器库与知识大乱斗均自动享有 `∞` 无限资源与百关直通。
  - `teacher`（普通教师管理员）：全面开放教师账号控制面板操作（`cb95659`），可管理学生账号（单个创建、Excel/CSV 批量导入、重置密码、禁用/删除、改名锁定）、管控课堂（禁言/全员禁言/启停游戏/发布审核任务/管理学习小组/发放积分与武器箱），但不可添加或修改其他教师/超管账号；在 CS 武器库与知识大乱斗同样自动享有 `∞` 无限资源与百关直通。
  - `student`（学生）：使用聊天、任务提交、开箱配装、皮肤交易市场与六大游戏功能，严格隔离权限（不可伪造教师身份）。
- **安全与跨标签无感会话机制**：
  - 口令采用 Node 原生 `crypto.scrypt` 加盐哈希存储。
  - 会话支持 `Authorization: Bearer <token>`、`X-Session-Token`，并在登录/续期时同步签发同源 `HttpOnly; SameSite=Lax` 会话 Cookie（登出自动清除），确保 `/api/auth/me` 与 `/api/knowledge-duel/*` 在内嵌 iframe 与新标签页直开场景下均无需二次登录。
  - 提供非踢出式 `/api/auth/verify` 与 `/api/auth/me`，不打断聊天室主标签页 WebSocket 连接。
  - 登录暴力破解限流（连续 5 次错误触发锁定冷却）；WebSocket 采用分层令牌桶限流（聊天通道 / 控制通道 / 游戏输入通道）与发送队列背压控制（软限 `256KB` / 硬限 `1MB`）。

### 3.2 实时聊天、群组与多媒体传输
- **SPA 路由**：`/`（Bento 空间门户大厅）、`/chat`（沉浸式聊天剧场）、`/games`（数字卡带库游戏中心）、`/games/:gameId`（直入 `fps3d` / `arena` / `snake` / `draw` / `spire` / `knowledge-duel` 六大舞台）、`/cases`（CS 武器库与开箱中心），另有 `/teacher` 跳转/管理路由。
- **底部全息悬浮 Dock**（`#spatial-dock`）：通过点击触发 `.is-expanded` 展开/收起，支持点击外部、`Esc` 键及切路由自动收起。
- **5 个系统预设大厅**（不可删除/改结构）：`grp_lobby`（全员大厅）、`snake_lobby`（贪吃蛇）、`draw_lobby`（你画我猜）、`arena_lobby`（平台枪战）、`fps3d_lobby`（3D 团队死斗 / PvE 入口）。
- **自定义学习小组**：支持创建小组、设置人数上限（`maxMembers`）、增删成员与解散群聊（同时清理关联消息与任务）。
- **消息与附件**：
  - 支持文本、Emoji、贴纸（内置含 `deepseek` 系列表情包，支持自定义上传 `<= 1MB`）、自定义头像（`<= 2MB`）、图片（支持粘贴/拖拽/灯箱预览）、教学文件（`<= 4MB`，拦截危险脚本后缀，`/uploads/files` 强制 `Content-Disposition: attachment` 与 `X-Content-Type-Options: nosniff`）。
  - 群聊/私聊历史持久化（单会话保留最近 300 条），支持 1v1 离线私聊历史同步、全班互动动效（震屏、彩屑、彩虹流光）、学生举手求助及聊天室特殊卡片（课堂任务卡 `classroom_task`、皮肤炫耀卡 `chat_share_skin`、尖塔邀请/战报卡 `spire_invite` / `spire_match_result`）。

### 3.3 课堂任务、CS 武器库开箱与跨游戏经济闭环（`task_store.js` + `economy_store.js` + `kd_profile_store.js`）
1. **课堂任务系统（`task_store.js`）**：
   - 教师在群聊发布两类任务：**一键打卡**（`autoApproved` 自动通过）与**提交截图/文件待审核**（支持教师退回重交或审核通过）。
   - 任务状态与完成进度在群顶部置顶栏与消息流卡片实时广播同步（`task_updated` / `task_reward_granted` / `task_review_rejected`）。
2. **多源积分与武器库开箱系统（`economy_store.js` + `fps3d-map.js` + `cases.js`）**：
   - **四大积分来源**：
     - 课堂任务打卡/审核自动发奖；
     - 教师全班/定向空投（`/api/admin/drops/grant`）与手动调分（`/api/admin/points/adjust`）；
     - **PvE《反应堆核心》Boss 团本**局末积分奖励（每日默认上限 `150` 积分，含首通与防刷时长门槛）；
     - **《知识大乱斗》百关闯关联动**：学生每首通一关自动向 CS 武器库「领取积分」界面发放 **`+200` 待领积分**（100 关累计最高 `20,000` 积分，待领箱上限 `150` 笔，实时推送武器库红点与提示音，服务端防重领与防跳关）。
   - **武器箱与概率**：内置 `case_dust2_classic`（60 积分，含爪子刀/M9 刺刀池）与 `case_mirage_legend`（80 积分，含蝴蝶刀/爪子刀池），钥匙默认 100 积分；支持「课堂爽快版（classroom）」与「官方概率版（official）」两套掉率权重，含 **24 次未出隐秘/金则第 25 发保底**（`SOFT_PITY_THRESHOLD = 24`）。
   - **5 级稀有度与 5 级磨损**：`milspec` → `restricted` → `classified` → `covert` → `exceedingly_rare`（刀具）；磨损分 `FN`/`MW`/`FT`/`WW`/`BS`；支持 **StatTrak™** 击杀计数器实战持久化。
   - **库存流转与 5 合 1 汰换**：装备配装（服务端权威校验所有权）、单件/批量回收换积分、**5 合 1 汰换融合**（`fuseSkins`）、聊天室皮肤炫耀卡。
3. **学生皮肤交易市场（`84a778d`，`economy_store.js` + `cases.js`）**：
   - 学生可将仓库内皮肤**挂单托管**至全班交易市场（单人最多同时上架 `20` 件，全服上限 `500` 件，定价范围 `10 ~ 50,000` 积分，上架期间物品由市场托管不可重复装备或融合）。
   - 支持卖家**改价**（`/api/economy/market/reprice`）、**下架取回**（`/api/economy/market/cancel`），其他同学可**原子购买**（`/api/economy/market/buy`，扣减买家积分、卖家到账积分、皮肤转移归属），并持久化最近 `80` 条成交记录供全班查看。
4. **CS 武器库积分 ⇄ 知识大乱斗金币双向交易所（`a3b6af7`）**：
   - 提供 `POST /api/knowledge-duel/exchange`，支持学生在游戏内按固定汇率 **`1 CS 武器库积分 ⇄ 2 知识大乱斗学分金币`** 实时双向原子兑换（任一侧失败自动回滚，并通过 `economy_sync` 实时刷新武器库余额；服务端同时限制单次存档金币上浮幅度，杜绝前端篡改套利）。

---

## 4. 七大联机与课堂互动小游戏矩阵

全部七款游戏均受教师 `gameConfig`（`snakeEnabled` / `drawEnabled` / `arenaEnabled` / `fps3dEnabled` / `pveEnabled` / `spireEnabled` / `knowledgeDuelEnabled` / `squireEnabled`）实时启停管控，关停瞬间同步暂停/退场；其中《知识大乱斗》与《再派见习骑士来！》均免二次登录直接复用云课堂三角色账号并打通 CS 武器库积分闭环。

| 游戏 | 后端模块 | 前端模块 | 同步架构 | 核心玩法与最新特性 |
| :--- | :--- | :--- | :--- | :--- |
| **3D 团队死斗 (Dust2) & PvE《反应堆核心》** | `classroom/fps3d_server.js` + `classroom/fps3d_pve.js` | `fps3d.js` + `fps3d-map.js` | 服务端权威 50ms Tick + 延迟补偿（6 帧历史） | 见 **§4.1 详述**（Dust2 红蓝 12 人死斗 / 1v1 单挑 / 6 人合作 Boss 团本《反应堆核心》/ CS2 实景结算与 MVP 金光特效） |
| **平台枪战 (2D Arena)** | `classroom/server.js` | `classroom/public/arena.js` | 服务端权威物理与弹道 | 1280×720 横版跳跃竞技，8 人+16 观战，先到 10 分或 150s 结算，支持地图随机补给箱 |
| **多人贪吃蛇大作战** | `classroom/server.js` | `classroom/public/app.js` | 服务端权威 50ms Tick | 1200×800 竞技场，鼠标全向平滑转向与加速冲刺、地图食物与击杀掉落、快速复活 |
| **你画我猜** | `classroom/server.js` | `classroom/public/app.js` | 服务端房间状态 + 笔画中继 | 5 轮轮流画猜（60s/轮），7 色画笔+橡皮擦，群聊文本自动判分拦截（答对+10 / 画师+5） |
| **深渊尖塔 (Spire)** | `classroom/spire_server.js` | `classroom/public/games/spire/*` + `spire.js` | 房主浏览器权威 + 服务端定向中继与清洗 | 最多 4 人联机爬塔，4 职业（战士/猎人/术士/圣骑士），合作 Coop 与对战 PvP，36+ 卡牌/遗物/药水；128KB 快照限制与 5 分钟断线重连宽限 |
| **知识大乱斗 (知识卡牌对决 V4.0)** | `knowledge-duel-server.js` + `classroom/kd_profile_store.js` | `knowledge-duel/*` + `knowledge-duel-stage.js` | 零依赖 RFC6455 WS（`/knowledge-duel/ws`）+ 云课堂账号存档 API | 见 **§4.2 详述**（免登录复用云课堂三角色、百关手绘水彩大冒险、佛山 40 单元英语、自组 15 张卡组、在线 1v1、每关 +200 CS 积分联动与 1:2 双向交易所） |
| **再派见习骑士来！ (像素挂机策略)** | `classroom/squire_profile_store.js` + `classroom/server.js` | `classroom/public/games/squire/*` + `squire-stage.js` | 单文件像素 Canvas 引擎 + 云课堂账号存档 API + 群聊 `!指令` 实时转发 | 10 张透明像素精灵图集、紧凑横版 960×280 战场、6 职业转职、火冰雷毒风 3 大元素反应、运宝马车 & 野战医院零挫败后勤、双关 5★ 远征 Boss 首通 +200 CS 积分与 1:2 积分⇄金币双向兑换、`window.ChatGame` 聊天室互动接口 |

### 4.1 重点模块深度剖析：3D 团队死斗 (Dust2) 与 PvE《反应堆核心》

这是本项目 3D 渲染与物理引擎体量最大的核心模块：
- **三模式与三地图**（定义于 `classroom/public/fps3d-map.js`）：
  1. **`dust2`（标准沙城团队死斗）**：71m × 71m，涵盖 T 家高台、中门（Mid Double Doors + 狙击缝 + X-Box）、A 小/A 大/A 点、B 洞/B 点/CT 家；默认 30 杀制 / 300s，最多 12 名玩家 + 16 名观战。
  2. **`duel`（1v1 约战单挑场）**：35.5m × 35.5m（标准图 1/4 面积），通过聊天室发起 `fps3d_duel_invite` 创建独立隔离房间；默认 7 杀制 / 180s。
  3. **`reactor_core`（《反应堆核心》6 人合作 PvE Boss 团本，`e700106` 新增）**：
     - 独立服务端引擎 `classroom/fps3d_pve.js`（~2560 行），支持最多 6 名同学并肩作战（8 分钟限时、15s 战前整备、多阶段转换），具备 2F 斜坡路点寻路（`WAYPOINT_GRAPH` / `REACTOR_RAMPS`）与 4 根掩体柱机制。
     - 内置 4 类特色小怪（`mob_rusher` 疾跑突击兵、`mob_heavy` 防爆重甲卫、`mob_bomber` 自爆工兵、`mob_drone` 压制无人机）与多阶段 Boss；支持倒地 18s 与 3s 队友救援（拉起附带无敌护盾）、场景补给箱冷却刷新、加特林过热散热与电磁轨道炮蓄力眩晕 Boss。
     - 具备专属胜利/战败结算界面，并通过 `economyStore.grantPveReward` 发放每日上限 `150` 积分的 PvE 团本奖励（带防秒退刷分时长校验）。
- **武器、投掷物与渲染优化**：
  - 主武器：`ak47`、`m4a1`、`awp`（二段开镜）、`mp9`、`nova`（8 弹丸霰弹）；副武器：`deagle`、`usp`；近战：`knife`、`butterfly`（开箱限定）、`m9`（开箱限定）；投掷物：`hegrenade`、`smokegrenade`、`flashbang`。
  - 关闭 `shadowMap` 改用脚底假阴影贴图并按材质静态合批，兼顾低配机房核显性能；支持自由定制键位、灵敏度、切换/长按开镜与滚轮切枪。
- **CS2 风格战后实景结算与 MVP 3D 特效**：
  - 回合结束时在 Dust2 中路（或 Duel 广场）实景排列红/蓝两队可动关节 3D 角色模型（6 种互异站姿 `PODIUM_POSES`，可点击切换 Pose）、自动评选趣味称号并实时投影 CS2 评价卡片；MVP 角色拥有双层金色地环、旋转符文环、半透明金光光柱、螺旋金粒与头顶旋转金冠。

### 4.2 重点模块深度剖析：知识大乱斗（脑力守护者：知识卡牌对决 V4.0）

经 `af44b8e`～`a3b6af7` 连续迭代，该模块已与云课堂账号体系和 CS 武器库经济彻底打通：
- **免二次登录与云课堂三角色精准同步**：
  - 通过云课堂游戏中心点击直入内嵌 SPA 舞台 `/games/knowledge-duel`（同时支持新标签页直开 `/knowledge-duel/`），彻底移除独立登录弹窗，借助父窗 `postMessage` + 同源 `HttpOnly` Cookie 自动校验当前云课堂账号：
    - `super_admin`（👑 超管账号）与 `teacher`（👩‍🏫 老师账号）：自动解锁 **`∞` 无限金币、`∞` 无限卡包、100 关备课直通**；
    - `student`（🎓 学生账号）：严格锁定学生身份，金币、15 张卡组、图鉴收集、未开卡包与 100 关星级全部持久化至云课堂服务端 `classroom/data/knowledge_duel_profiles.json`，换任意设备登录同一聊天室账号自动恢复全部存档。
- **百关手绘水彩大冒险（开心消消乐式攀登地图）**：
  - 4 大手绘水彩篇章地图（`1-25 晨光书院村` / `26-50 墨香竹林渡` / `51-75 星辉古塔坡` / `76-100 云巅圣殿峰`，4 张原创水彩底图 + S 型路径与进度金线）。
  - 规则特色：**每通关自动回复满血**、13 种对手学科免疫/弱点特攻特质（克制学科触发高额倍率暴击）、每 5 关守关 Boss 首通额外赠卡包。
- **佛山课标 40 单元英语与纯粹自组卡组体验**：
  - `bank-en-foshan.js` 内置广东佛山课标 4 年级段 × 10 单元 × 10 词 = **400 词条**（5 大英语战术流派：速译叠片 / 拼写破甲 / 词韵守护 / 语境共鸣 / 时态风暴），全游戏共 **62 张卡牌**与 5 类年级/专题卡包（含炉石风格手绘开包仪式与 RVC 激情配音）。
  - 移除了预设体验流派与独立人机模式，聚焦 **「百关手绘闯关」+「在线 1v1 实时 PvP（含 20s 连击抢答打断）」** 双核心玩法，全程使用玩家自己抽卡构筑的严格 15 张「我的卡组」。
- **与 CS 武器库的深度双向经济联动**：
  - **闯关发奖**：学生每首通一关自动向 CS 武器库「领取积分」页发放 `+200` 待领积分，结算弹窗提供「🧰 去武器库领积分」一键直达按钮；
  - **双向交易所**：大厅与百关地图顶部提供「💱 积分⇄金币」弹窗，支持学生按 **`1 CS 武器库积分 ⇄ 2 学分金币`** 自由双向原子兑换。

---

## 5. 数据持久化与 API / 协议速查

### 5.1 持久化文件清单（`classroom/data/`）
- `accounts.json`：账号凭据（scrypt 哈希）、角色、改名锁、禁用态、教师超管配置。
- `groups.json`：自定义学习小组结构与成员列表。
- `messages.json`：各群聊与 1v1 私聊历史（单会话上限 300 条）。
- `economy.json`：积分、待领空投（上限 150）、武器箱/钥匙数量、开箱保底计数、皮肤库存与 StatTrak 击杀数、PvE 每日积分状态、学生皮肤交易市场挂单与最近 80 条成交历史、掉率模式配置。
- `knowledge_duel_profiles.json`：每位云课堂账号对应的《知识大乱斗》金币、收藏图鉴、15 张卡组、背包卡包、百关星级进度及服务端权威 `csRewardedStages`（已发放 200 CS 积分关卡集合）。
- `squire_profiles.json`：每位云课堂账号对应的《再派见习骑士来！》金币/红宝石/魔石、科技等级、双关 1★~5★ 远征进度及服务端权威 `csRewardedMilestones`（10 档首通 +200 CS 积分防刷记录，重置存档时保留）。
- `tasks.json`：课堂任务定义与学生提交/审核记录。
- 上传目录：`classroom/public/uploads/{avatars,stickers,images,files}/`。

### 5.2 核心 HTTP API 分组（`classroom/server.js`）
- **系统与认证**：`GET /api/info`、`POST /api/auth/host-login`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/verify`、`POST /api/auth/change-password`
- **管理员与账号**：`GET/POST /api/admin/accounts`、`POST /api/admin/accounts/import`、`PATCH /api/admin/accounts/:userId`、`POST /api/admin/accounts/:userId/reset-password`、`DELETE /api/admin/accounts/:userId`、`POST /api/admin/settings`、`POST /api/admin/messages/clear`
- **群组与上传**：`GET /api/messages/history`、`GET /api/users/online`、`GET /api/stickers`、`POST /api/upload/{avatar,sticker,chat-media}`、`GET /api/groups/:groupId`、`GET/PATCH/DELETE /api/admin/groups...`
- **课堂任务**：`GET/POST /api/tasks`、`POST /api/tasks/:taskId/{submit,review,close,reopen}`、`DELETE /api/tasks/:taskId`
- **经济、开箱与皮肤交易市场**：
  - 个人与开箱：`GET /api/economy/me`、`GET /api/economy/showcase/:userId`、`POST /api/economy/drops/claim`、`POST /api/economy/shop/{buy-key,buy-case}`、`POST /api/economy/teacher/cases`、`POST /api/economy/cases/open`、`POST /api/economy/inventory/{equip,recycle,fuse}`、`POST /api/admin/{drops/grant,points/adjust}`
  - 皮肤交易市场：`GET /api/economy/market`、`POST /api/economy/market/{list,reprice,cancel,buy}`
- **知识大乱斗云存档与联动**：`GET /api/knowledge-duel/profile`、`PUT/POST /api/knowledge-duel/profile`、`POST /api/knowledge-duel/campaign-clear-reward`、`POST /api/knowledge-duel/exchange`
- **再派见习骑士来云存档与联动**：`GET /api/squire/profile`、`PUT/POST /api/squire/profile`（支持 `reset: true`）、`POST /api/squire/stage-clear-reward`、`POST /api/squire/exchange`

### 5.3 核心 WebSocket 消息前缀（`/ws` 与 `/knowledge-duel/ws`）
- **认证与社交（`/ws`）**：`auth`、`profile_update`、`history_fetch`、`chat` / `send_msg`、`group_create`、`chat_share_skin`、`student_hand_raise`、`reaction`、`heartbeat`
- **实时经济推送（`/ws`）**：`economy_drop_available`、`economy_sync`、`economy_market_update`、`pve_reward_granted`
- **教师实时管控（`/ws`）**：`admin_rename_user`、`admin_clear_hand_raise`、`admin_mute_user`、`admin_global_mute`、`admin_toggle_game`
- **游戏通道（`/ws`）**：
  - `fps3d_*`（`join` / `leave` / `sync` / `unwatch` / `input` / `interact` / `select_weapon` / `select_skin` / `duel_invite` / `duel_respond` / `duel_cancel`；PvE《反应堆核心》共用 `fps3d_*` 通道）
  - `arena_*`（`join` / `leave` / `sync` / `unwatch` / `input` + 测试钩子 `arena_test_*`）
  - `snake_*`（`join` / `respawn` / `leave` / `sync` / `unwatch` / `input`）
  - `draw_game_*`（`start` / `stroke` / `skip` / `end` / `sync`）
  - `spire_*`（`list` / `invite` / `match_result` 及中继信令）
- **知识大乱斗 1v1 联机（`/knowledge-duel/ws`）**：`hello`、`list_rooms`、`join_room`、`leave_room`、`net_out` / `net_in`、`INTERRUPT`（20s 连击抢答打断）

---

## 6. 测试体系与本地开发规范

### 6.1 自动化测试（`npm test`）
根目录执行 `npm test` 会依次运行 `classroom` 的 **10 组** `node --test` 用例（共 **52 项**）及根目录整合验收脚本：
1. `classroom/test/auth-store.test.js`：密码哈希、超管引导、批量导入、防爆破限流、群组/消息持久化。
2. `classroom/test/account-server.test.js`：HTTP/WS 鉴权、单 IP 切号、全教师控制面板权限边界、离线私聊、皮肤市场接口与管理生命周期。
3. `classroom/test/economy-store.test.js`：空投领取、买箱/买钥、55 格开箱与 25 发保底、装备校验、5 合 1 融合、皮肤交易市场挂单托管/改价/下架/原子购买与持久化重载。
4. `classroom/test/task-group-upload.test.js`：课堂任务打卡/审核/发奖、4MB 文件上传与群组管理。
5. `classroom/test/fps3d-map.test.js`：地图边界、玩家碰撞体积、武器/皮肤目录、材质合批。
6. `classroom/test/fps3d-physics.test.js`：地面支撑、斜坡、水平碰撞与射线检测。
7. `classroom/test/fps3d-server.test.js`：组队平衡、输入 TTL、Hitscan/护甲/霰弹/延迟补偿、近战与投掷物、1v1 单挑隔离房、`ended` 快照统计扩展。
8. `classroom/test/fps3d-pve.test.js`：《反应堆核心》Boss 团本阶段转换、2F 斜坡寻路、小怪与 Boss 技能、救援与补给、每日积分上限结算。
9. `classroom/test/fps3d-client-utils.test.js`：音频清单对齐、渲染性能护栏、`computeMatchAwardsAndPodium()` 称号与互异 Pose 分配。
10. `classroom/test/spire-relay.test.js`：房主迁移、恶意事件清洗、128KB 快照拦截与教师关停清理。
11. `classroom/test/squire-game.test.js`：《再派见习骑士来！》防篡改云存档、重置保防刷记录、Boss 首通 +200 CS 积分发放、1:2 积分⇄金币双向原子兑换及教师实时热暂停管控。
12. `test-integration.js`：验证根入口 `server.js`、云端禁免密、多账号登录、WS 整合链路及 Nginx `/knowledge-duel/ws` 路由回归校验。

### 6.2 环境与安全约束（做规划与执行时必读）
- **Shell 环境**：开发机为 Windows PowerShell 5.1（使用 `;` 连接命令，避免 `&&`、`||` 或 POSIX 命令）。
- **测试隔离**：所有测试必须使用临时 `CHAT_DATA_DIR`（如 `os.tmpdir()`），严禁读取、打印或提交 `classroom/data/` 真实运行时账号、口令及外部运维凭据（如 `remote.py`）。
- **部署保留项**：线上部署目录为 `/opt/qionglang-chat`（新阿里云广州 ECS `8.138.6.35` / 域名 `yezi100.cn`，旧服 `777easyrent.cn`），更新代码时必须保留 `/opt/qionglang-chat/classroom/data`、`/opt/qionglang-chat/classroom/public/uploads` 及现行 `/etc/nginx/conf.d/chatroom.conf`。

---

## 7. 当前已实现状态与规划扩展建议

### 7.1 当前状态（持续同步 `origin/main`）
- 阿里云新服（`8.138.6.35` / `yezi100.cn`）已完成环境安装、旧服全量数据无损迁移、PM2 开机自启与 Nginx 反代配置，与 `origin/main` 保持同步。
- 全套 **`52/52` 自动化测试 + 根入口整合验收**全部通过；PvE《反应堆核心》Boss 团本、学生皮肤交易市场、全教师控制面板权限、《知识大乱斗》V4.0（免密云存档 + 百关手绘地图 + 佛山 40 单元英语 + 每关 +200 CS 积分联动 + 1:2 积分金币双向交易所）均已线上稳定生效。

### 7.2 架构耦合点与后续规划切入方向
供后续迭代规划时重点评估：
1. **单文件膨胀治理**：[classroom/server.js](classroom/server.js)（~7860 行）与 [classroom/public/app.js](classroom/public/app.js)（~7755 行）体量已较大；后续新增独立业务模块建议继续沿用 `fps3d_pve.js` / `kd_profile_store.js` / `knowledge-duel-stage.js` 的拆分模式，避免继续堆入主文件。
2. **经济闭环的进一步拓展**：目前 PvE 团本、课堂任务与《知识大乱斗》均已打通 CS 武器库积分闭环（含 1:2 双向兑换与学生皮肤市场）；后续可考虑将 Dust2 MVP / 深渊尖塔首通 / 知识大乱斗 1v1 赛季排行榜也接入统一的课堂荣誉勋章或赛季榜体系。
3. **Dust2 / PvE 后续玩法扩展空间**（依托 `fps3d_server.js` 与 `fps3d_pve.js`）：
   - **法则突变大乱斗**（低重力 / 一击必杀 / 无限手雷等局内词缀）；
   - **沙二暗夜感染（生化模式）**（手电筒视野 + 阵营转化）；
   - **闪电回防 / C4 爆破模式** 与 **枪王军备竞赛**；
   - **中门答题抢神装**（将知识大乱斗题库与 3D 战场空投补给结合）。
4. **知识大乱斗课堂教学扩展**：支持教师在控制面板直接查看全班学生的百关通关进度与错题高频单元热力图，以及教师一键导入自定义校本题库卡包。
