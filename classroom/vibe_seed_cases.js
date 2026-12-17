"use strict";

/**
 * 预置 VibeCoding 教学示范案例（双轨：本校真实模块教学级还原示范 + 零基础可复刻入门案例）
 * 注：本校模块案例中的 Prompt 为对照真实系统架构与演进逻辑编写的教学级还原示范，教师可在后台随时编辑替换。
 */
const SEED_VIBE_CASES = [
  {
    id: "case_knowledge_duel",
    track: "platform",
    badge: "本校实战 · 教育卡牌",
    title: "《知识大乱斗》百关手绘卡牌对决",
    subtitle: "从题库联动到 100 关手绘水彩冒险、1v1 抢答与 CS 武器库经济闭环",
    summary: "拆解如何用多轮结构化提示词，把一个枯燥的学科刷题页面进化成带百关攀登地图、13 种学科特质、自组 15 张卡组与 1:2 跨系统积分兑换的完整游戏。",
    difficulty: "进阶 · 全栈联动",
    roundsCount: 4,
    demoType: "route",
    demoTarget: "/games/knowledge-duel",
    demoLabel: "进入《知识大乱斗》体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["状态机", "题库系统", "WebSocket 1v1", "防刷闭环"],
    modules: [
      {
        id: "kd_mod_1",
        name: "百关手绘地图与关卡进度",
        summary: "4 张水彩篇章地图 + S 型路径关卡节点 + 每 5 关 Boss 首通奖卡包",
        prompt: "请为《知识大乱斗》设计一个「百关大冒险」闯关地图模块：\n1. 结构：共 100 关，分为 4 个篇章（1-25 晨光书院村、26-50 墨香竹林渡、51-75 星辉古塔坡、76-100 云巅圣殿峰），每章使用对应手绘地图底图，节点按 S 型路径坐标排布。\n2. 规则：必须通关当前最高解锁关才能解锁下一关，每通关自动回满血，每第 5 关设为守关 Boss 并在首通时额外奖励卡包。\n3. 持久化：学生端进度保存到服务端档案，教师/超管账号自动解锁 100 关方便备课演示。\n4. 验收：点击已解锁关卡可立即进入对战，未解锁关卡置灰并提示前置关卡要求。",
        whyItWorks: "把「分章规模 + 路径视觉 + 角色权限差异 + 防跳关规则」一次性说清楚，AI 就不会只画一个普通九宫格选关弹窗。",
        pitfallTip: "常见坑：没限制跳关校验时，前端改个参数就能直通第 100 关。提示词里要明确写「服务端校验解锁进度」。"
      },
      {
        id: "kd_mod_2",
        name: "佛山课标英语词库与 15 张自组卡组",
        summary: "4 年级 × 10 单元共 400 词条 + 5 大英语流派 + 严格 15 张构筑规则",
        prompt: "请扩展游戏题库与卡组构筑系统：\n1. 题库结构：内置 4 个年级段 × 10 个单元 × 10 词共 400 个英语词条，支持答对触发高倍率暴击或护盾。\n2. 构筑约束：移除固定体验流派，所有模式强制使用玩家收集并编辑的「我的卡组」，卡组容量严格限制为刚好 15 张，未满 15 张时禁用出战按钮并高亮提示。\n3. 对手特质：设计 13 种学科免疫与弱点克制标签，在战斗顶部明显标注「克制学科 / 免疫学科」。",
        whyItWorks: "给 AI 明确「刚好 15 张才允许出战」这种硬约束，可以避免生成半残的卡组编辑界面。",
        pitfallTip: "常见坑：题库数据量大时容易卡顿，提示词要要求拆出独立数据文件（如 bank-en-foshan.js）。"
      },
      {
        id: "kd_mod_3",
        name: "在线 1v1 实时联机与 20 秒抢答打断",
        summary: "原生 RFC6455 WebSocket 房间撮合 + 题面抢答回合判定",
        prompt: "使用零第三方依赖的 Node 原生 http + WebSocket 实现 1v1 在线对战房：\n1. 房间流转：支持创建房间生成 4 位房间码 / 输入房间码加入 / 双方准备后进入战斗。\n2. 抢答机制：出牌后进入 20 秒答题窗口，先答对的一方触发连击打断或暴击加成。\n3. 身份与断线：复用主站同源 HttpOnly Cookie 校验身份，禁止客户端伪造对方扣血或跳题。",
        whyItWorks: "强调「零第三方依赖」和「同源 Cookie 免二次登录」，能精准贴合云课堂架构而不引入额外包。",
        pitfallTip: "常见坑：不要在 Nginx 把裸 /ws 代理给子服务，否则会劫持主站聊天室的 WebSocket。"
      },
      {
        id: "kd_mod_4",
        name: "CS 武器库 +200 积分联动与 1:2 双向交易所",
        summary: "首通自动发待领积分 + 1 CS 积分 ⇄ 2 学分金币原子双向兑换防刷",
        prompt: "打通《知识大乱斗》与主站 CS 武器库的跨系统经济：\n1. 首通发奖：学生每首通 1 关，由服务端记录 csRewardedStages 集合，并向 CS 武器库发放 +200 待领积分（重刷已通关关卡不重复发奖）。\n2. 双向交易所：顶部提供「积分⇄金币」弹窗，按 1 CS 积分 = 2 金币原子互换；任一侧扣减失败必须回滚。\n3. 防篡改：前端保存金币档案时限制单次增量上限，杜绝控制台改金币套取 CS 积分。",
        whyItWorks: "经济系统最怕被刷，把「防重领集合 + 原子回滚 + 增量上限」写进 Prompt 是上线级思维。",
        pitfallTip: "常见坑：先加金币再扣积分如果中途报错就会白嫖，必须先校验并写清原子回滚逻辑。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "核心原型搭建",
        prompt: "做一个面向中小学生的网页端知识卡牌对战游戏：左边题库答题，答题正确才能打出手中卡牌攻击对手，包含血条、法力水晶和胜负结算。",
        outcome: "跑通「抽卡 → 答题 → 攻击/护盾 → 胜负」最小可玩闭环（MVP）。"
      },
      {
        round: 2,
        stage: "内容规模化（百关 + 词库）",
        prompt: "把单局对战扩充为 4 大篇章共 100 关闯关地图，融入佛山课标 40 单元英语词库，加入 62 张可收集卡牌与炉石风格开包仪式。",
        outcome: "从一次性小游戏升级为可长期游玩的学期制课程载体。"
      },
      {
        round: 3,
        stage: "实时联机与免密云存档",
        prompt: "去掉独立登录弹窗，直接复用主站 HttpOnly Cookie 与 postMessage 身份；学生存档落盘到服务端 JSON，老师账号解锁无限资源方便演示。",
        outcome: "实现全班换机不丢档，课堂上无需学生反复记密码。"
      },
      {
        round: 4,
        stage: "经济防刷与体验打磨",
        prompt: "增加 1 CS 积分 ⇄ 2 金币交易所，严格限制客户端单次金币上浮幅度；结算弹窗增加「去武器库领积分」一键跳转。",
        outcome: "形成「课堂答题 → 赚金币/积分 → 换皮肤」的完整正向激励闭环。"
      }
    ]
  },
  {
    id: "case_squire_idle",
    track: "platform",
    badge: "本校实战 · 像素策略",
    title: "《再派见习骑士来！》像素挂机与聊天室指令",
    subtitle: "6 职业转职、5 元素反应与群聊 !指令 实时联动出兵",
    summary: "展示如何把一条「做个横版像素派兵游戏」的粗略想法，通过拆分战场比例、零挫败后勤机制和聊天室指令桥接，打磨成高完成度课堂游戏。",
    difficulty: "进阶 · 画面与交互",
    roundsCount: 4,
    demoType: "route",
    demoTarget: "/games/squire",
    demoLabel: "进入《再派见习骑士来》体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["像素 Canvas", "元素反应", "聊天室指令", "防刷存档"],
    modules: [
      {
        id: "sq_mod_1",
        name: "紧凑横版 960×280 战场与透明像素精灵",
        summary: "透明像素图集裁切渲染 + 6 职业转职外观与技能动作",
        prompt: "请设计一个横版像素挂机出兵战场：\n1. 画布规范：逻辑尺寸 960×280 紧凑横版，左方我方城堡、右方敌方城堡，背景按篇章切换森林与海岸。\n2. 像素视觉：使用透明像素精灵图集，开启 imageSmoothingEnabled = false 保持锐利像素边缘；支持见习骑士转职为 6 个不同职业。\n3. 性能约束：同屏单位上限控制与对象清理，保证机房低配核显 60fps 流畅运行。",
        whyItWorks: "明确指定逻辑分辨率、像素抗锯齿开关（imageSmoothingEnabled = false）和图集规范，画面立刻有复古质感。",
        pitfallTip: "常见坑：Canvas 默认双线性插值会把像素画糊成马赛克，必须显式关闭平滑。"
      },
      {
        id: "sq_mod_2",
        name: "火冰雷毒风 3 大元素反应与零挫败后勤",
        summary: "融化/超导/扩散反应 + 运宝马车 & 野战医院保障不卡关",
        prompt: "加入提升爽感与容错率的战斗机制：\n1. 元素反应：攻击附着火、冰、雷、毒、风元素，触发 3 种联动元素反应（如高额爆发、范围连锁或减速破甲），配合飘字反馈。\n2. 零挫败后勤：加入周期发车的「运宝马车」补给金币与「野战医院」急救回血，即使遇到 Boss 也不轻易死档挫败，战败保留已获金币与科技。",
        whyItWorks: "用「零挫败后勤」定义设计意图，AI 会主动设计温和的数值曲线而不是一刀秒杀玩家的数值陷阱。",
        pitfallTip: "常见坑：挂机游戏如果死档退回起点极易劝退，提示词要写明战败保留科技与资源。"
      },
      {
        id: "sq_mod_3",
        name: "聊天室 !指令 跨窗口实时联动",
        summary: "在群聊发送 !出击 / !加速 等指令实时操控舞台里的骑士",
        prompt: "打通像素游戏与主站聊天室的实时互动：\n1. 游戏舞台暴露 window.ChatGame 接口供宿主窗口监听广播。\n2. 当同一账号在聊天室发送以「!」开头的特定课堂指令（如 !出击、!支援、!治疗）时，父页面通过 postMessage 转发给游戏内触发对应特效或增援，并设置冷却时间防刷屏。",
        whyItWorks: "定义了清晰的跨模块通信协议（window.ChatGame + postMessage + 冷却），把孤立游戏变成全班互动舞台。",
        pitfallTip: "常见坑：不做冷却节流的话，学生狂刷 !出击 会瞬间卡死或刷爆游戏单位。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "像素横版核心闭环",
        prompt: "在单个 HTML Canvas 中做一个 960×280 横版像素出兵小游戏：点击派兵从左城堡出发攻打右城堡，击杀敌人赚金币升级兵营。",
        outcome: "搭建出极简可玩的左右对推骨架。"
      },
      {
        round: 2,
        stage: "精灵图集与 6 职业体系",
        prompt: "替换纯色方块为透明像素精灵图集，扩展 6 条转职路线与 Boss 关（森林与海岸两篇章 1★~5★）。",
        outcome: "视觉辨识度和策略搭配感大幅提升。"
      },
      {
        round: 3,
        stage: "云存档与 Boss +200 积分联动",
        prompt: "新增后端存档 Store，保留重置存档时依然不清除的 csRewardedMilestones 已领奖集合，双篇章 10 档首通各奖 +200 CS 积分。",
        outcome: "既允许学生重开新档体验，又杜绝靠删档重复领 Boss 积分。"
      },
      {
        round: 4,
        stage: "教师热停与群聊指令联动",
        prompt: "接入教师管控台 squireEnabled 开关与全屏管理，转发聊天室 !指令 进游戏增援，老师一键关闭时立即暂停舞台。",
        outcome: "全面融入课堂秩序管控与互动氛围。"
      }
    ]
  },
  {
    id: "case_fps3d_pve",
    track: "platform",
    badge: "本校实战 · 3D WebGL",
    title: "3D Dust2 与《反应堆核心》Boss 团本",
    subtitle: "71m×71m 沙城对抗、274 体素 16 关节 Boss 与 60Hz 动画混合",
    summary: "拆解复杂 3D 多人游戏如何通过「服务端权威物理 + 离线 Three.js 合批 + 分阶段加功能」的 Prompt 策略，让低配电脑也能稳定跑团本。",
    difficulty: "高阶 · 3D 联机",
    roundsCount: 4,
    demoType: "route",
    demoTarget: "/games/fps3d",
    demoLabel: "进入 3D 战场体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["Three.js", "服务端权威", "Boss AI", "性能优化"],
    modules: [
      {
        id: "fps_mod_1",
        name: "低配核显友好的 3D 渲染与静态合批",
        summary: "禁用昂贵实时阴影改用脚底假阴影 + 共享地图几何模块",
        prompt: "基于离线版 Three.js 构建 3D 沙城 Dust2 渲染器：\n1. 地图数据抽离到前后端共享模块 fps3d-map.js，使客户端渲染与服务端碰撞箱完全一致。\n2. 性能优化：关闭代价高昂的 shadowMap，人物脚底改用半透明圆形贴图做假阴影；相同材质的静态墙体尽量合并或复用几何体。\n3. 操作体验：使用 Pointer Lock 锁定视角，支持 1x/2x 开镜与自由灵敏度调节。",
        whyItWorks: "直接告诉 AI「机房核显性能有限，禁用 shadowMap 改假阴影、前后端共享地图几何」，从源头解决穿墙和卡顿。",
        pitfallTip: "常见坑：前后端地图坐标如果不共享同一份 JS，很容易出现画面上没墙但人物被空气墙挡住。"
      },
      {
        id: "fps_mod_2",
        name: "274 体素 16 关节 Boss 与 60Hz 骨骼插值",
        summary: "多阶段 Boss 动作混合 + 7 条音效防抖去重",
        prompt: "升级反应堆核心 PvE Boss 模型与表现：\n1. 结构：搭建 16 关节层级化骨骼体素 Boss 模型（头、胸、双肩臂肘拳、胯腿膝足、反应堆核心），由独立的 BossAnimator 在 60Hz 下执行状态间平滑 cross-fade 过渡。\n2. 音效去重：服务端下发 soundCue 带递增 seq 编号，客户端记录已播 seq 并设置 300ms 节流，防止 50ms Tick 重复触发刺耳音效。",
        whyItWorks: "用「seq 编号 + 300ms 节流」精准解决网络快照重发导致音效鬼畜的常见工程 Bug。",
        pitfallTip: "常见坑：50ms 服务端广播如果只用 boolean 状态标志音效，客户端每一帧都会重新播放一次。"
      },
      {
        id: "fps_mod_3",
        name: "4 类小怪、2F 斜坡寻路与 3 秒队友救援",
        summary: "WAYPOINT_GRAPH 路点寻路 + 倒地 18s 抢救 + 兴奋剂自救",
        prompt: "完善 6 人合作 PvE 团本玩法：\n1. 怪物分工：突击兵（4.5 m/s 追击）、重甲卫、自爆工兵（4.3 m/s + 预警圈）、无人机（远程低频压制，伤害 6）。\n2. 寻路与掩体：构建包含二楼斜坡的 WAYPOINT_GRAPH 路点图，Boss 与小怪可跨层绕过 4 根掩体柱追击。\n3. 团队协作：玩家血量归零先进入 18 秒倒地状态，队友靠近读条 3 秒拉起并获短暂无敌；另配 stim_shot 兴奋剂按键（1.2s 读条、移速降为 0.75x、瞬回 35 + 持续 25 HP）。",
        whyItWorks: "所有数值（4.5 m/s、18s 倒地、3s 拉起、35+25 HP）一步给全，AI 写出的手感与平衡性立即可用。",
        pitfallTip: "常见坑：如果不限制突击怪移速高于玩家，学生会被无限追死毫无还手余地。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "服务端权威 Dust2 死斗",
        prompt: "先完成 50ms Tick 服务端权威移动与射线命中判定，带 6 帧历史延迟补偿，支持红蓝 12 人沙城死斗。",
        outcome: "建立防作弊的服务端权威基础架构。"
      },
      {
        round: 2,
        stage: "CS2 实景结算与 MVP 特效",
        prompt: "回合结束把红蓝队员模型排成两列投影在中路场景，自动颁发趣味称号，为 MVP 加上金光柱和头顶皇冠。",
        outcome: "极大增强课堂对战结束时的仪式感与社交传播。"
      },
      {
        round: 3,
        stage: "从 PvP 扩展到 PvE Boss 团本",
        prompt: "复用 3D 渲染管线新增 reactor_core 地图与独立 fps3d_pve.js 引擎，加入 Boss 多阶段、掩体柱与 4 类小怪。",
        outcome: "让不喜欢对抗的同学也能 6 人合作打 Boss 赚每日积分。"
      },
      {
        round: 4,
        stage: "模型精细化与数值平衡迭代",
        prompt: "将 Boss 升级为 274 体素 16 关节动画；下调无人机伤害（12→6）并拉长攻击间隔（1.9s→3.2s），加入兴奋剂自救。",
        outcome: "根据真实试玩反馈持续微调手感和挫败感。"
      }
    ]
  },
  {
    id: "case_armory_market",
    track: "platform",
    badge: "本校实战 · 经济系统",
    title: "CS 武器库开箱与全班皮肤交易市场",
    subtitle: "50 款程序化 3D 纹理、25 发保底、5 合 1 融合与并发安全挂单",
    summary: "学习如何用清晰的业务规则和并发防刷约束，让 AI 写出一套支持 55 格开箱滚轮、程序化 Canvas 皮肤纹理和学生原子交易的经济系统。",
    difficulty: "进阶 · 业务与并发",
    roundsCount: 3,
    demoType: "route",
    demoTarget: "/cases",
    demoLabel: "打开 CS 武器库体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["Canvas 纹理", "保底概率", "原子交易", "5合1融合"],
    modules: [
      {
        id: "mkt_mod_1",
        name: "512px 程序化武器涂装引擎",
        summary: "零外部图片素材，用 Canvas2D 算法绘制 50 款皮肤贴图",
        prompt: "在 fps3d-map.js 中设计零外部图片依赖的程序化皮肤纹理生成器：\n1. 扩展至 5 个武器箱共 50 款皮肤（涵盖迷彩、霓虹渐变、电路矩阵、浮世绘浪花、熔岩裂纹等风格），仅作用于 Dust2 竞技武器。\n2. 原理：根据 skinId + wear（崭新 FN 到战痕 BS）在 512×512 离屏 Canvas 上绘制图案并应用磨损划痕遮罩，生成 Three.js CanvasTexture 与 2D 预览卡片。",
        whyItWorks: "利用「程序化 Canvas 绘制」替代 50 张大体积 PNG，既保持仓库零外部资源体积小，又能随时加新皮肤。",
        pitfallTip: "常见坑：每次渲染帧都重画 512px Canvas 会卡死页面，Prompt 要要求按 (skinId, wear) 缓存 Texture。"
      },
      {
        id: "mkt_mod_2",
        name: "25 发软保底开箱与 5 合 1 汰换融合",
        summary: "服务端真随机抽池 + 24 次未出隐秘第 25 发必出保底 + 严禁合成刀具",
        prompt: "在 economy_store.js 实现安全可信的开箱与融合引擎：\n1. 开箱保底：记录每位用户的 pityCounter，连续 24 次未出 covert/exceedingly_rare 时，第 25 发强制触发保底升级；出货后清零。\n2. 5 合 1 融合：必须传入 5 件同品质且非刀具的皮肤，按来源箱子权重随机生成高一级品质皮肤（严禁通过融合合成刀具，磨损取 5 件平均值）。",
        whyItWorks: "数学规则与黑名单边界（不可用刀融合、不可合出刀）直接写进规则列表，保证经济不崩盘。",
        pitfallTip: "常见坑：前端传 5 个相同的 itemId 就能 1 件当 5 件用，服务端必须对 itemIds 做 Set 去重与数量校验。"
      },
      {
        id: "mkt_mod_3",
        name: "托管防重卖的 P2P 皮肤交易市场",
        summary: "上架托管离开个人仓库、原子扣款转账、80 条成交历史",
        prompt: "在已有武器库基础上新增全班皮肤交易市场：\n1. 托管隔离：学生上架皮肤时从其 inventory 移出并托管到 marketListings，防止上架期间被重复装备、回收或融合。\n2. 约束：每人最多同时上架 20 件，全服上限 500 件，价格限制 10 ~ 50,000 积分；禁止自己买自己的挂单。\n3. 原子购买：检查买家积分足够且挂单仍存在 → 扣买家积分 → 卖家到账积分 → 物品转入买家仓库 → 写入最近 80 条成交记录。",
        whyItWorks: "点名「托管移出 inventory」是最关键的一句话，直接消灭了 90% 的复制装备漏洞。",
        pitfallTip: "常见坑：如果只打个 isListed 标记而不从可用仓库隔离，融合和回收接口很容易漏检查导致复制物品。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "基础积分与开箱动画",
        prompt: "建立 economy_store.js 管理积分、钥匙与武器箱，前端做出 CS 风格的 55 格横向滚动开箱转盘和稀有度音效。",
        outcome: "搭建课堂积分消耗与正反馈核心界面。"
      },
      {
        round: 2,
        stage: "纹理扩容与 3D 枪械实装",
        prompt: "把皮肤从 20 款扩充到 50 款与 5 个箱子，把选中的皮肤直接贴图应用到 3D Dust2 手持枪模上。",
        outcome: "武器库不再只是静态图片，而是战场上看得见的个性化涂装。"
      },
      {
        round: 3,
        stage: "P2P 交易市场与安全加固",
        prompt: "增加全班交易市场支持上架、改价、下架与购买，托管隔离上架物品，增加完整自动化测试覆盖并发与自买拦截。",
        outcome: "同学间形成良性互动交易生态。"
      }
    ]
  },
  {
    id: "case_pomodoro_starter",
    track: "starter",
    badge: "零基础入门 · 单文件工具",
    title: "《课堂专注番茄钟》零代码基础复刻案例",
    subtitle: "仅用一个 HTML 文件，3 轮对话造出带环形进度条和白噪音的计时器",
    summary: "最适合初次接触 VibeCoding 的同学模仿：看懂如何从一个只有 20 字的需求出发，逐步加环形进度条、预设时长切换与浏览器原生音效。",
    difficulty: "入门 · 10 分钟复刻",
    roundsCount: 3,
    demoType: "html",
    demoLabel: "在沙盒中试玩 Demo",
    authorName: "系统预置 · 入门教程",
    isSeed: true,
    tags: ["零基础", "单文件 HTML", "SVG 进度环", "Web Audio"],
    demoHtml: `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: radial-gradient(circle at top, #132a25, #070d0c);
    color: #ecfdf5; font-family: system-ui, -apple-system, sans-serif; padding: 20px;
  }
  .card {
    width: 100%; max-width: 360px; padding: 28px 24px; border-radius: 24px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(110,231,183,0.22);
    text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,0.45);
  }
  .tag { font-size: 12px; letter-spacing: 0.14em; color: #6ee7b7; margin-bottom: 12px; font-weight: 700; }
  .modes { display: flex; gap: 8px; justify-content: center; margin-bottom: 20px; }
  .mode-btn {
    border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.05);
    color: #d1fae5; padding: 6px 12px; border-radius: 999px; font-size: 12px; cursor: pointer;
  }
  .mode-btn.active { background: #10b981; color: #052e16; border-color: #34d399; font-weight: 700; }
  .ring-wrap { position: relative; width: 196px; height: 196px; margin: 0 auto 20px; }
  svg { transform: rotate(-90deg); width: 196px; height: 196px; }
  .ring-bg { fill: none; stroke: rgba(255,255,255,0.1); stroke-width: 10; }
  .ring-fg { fill: none; stroke: #34d399; stroke-width: 10; stroke-linecap: round; transition: stroke-dashoffset 0.35s linear; }
  .time-text {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; font-variant-numeric: tabular-nums;
  }
  .time-num { font-size: 42px; font-weight: 800; letter-spacing: 0.02em; }
  .time-sub { font-size: 12px; color: #a7f3d0; margin-top: 4px; }
  .controls { display: flex; gap: 10px; justify-content: center; }
  .btn {
    border: none; padding: 10px 20px; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer;
  }
  .btn-primary { background: #10b981; color: #052e16; }
  .btn-ghost { background: rgba(255,255,255,0.1); color: #ecfdf5; }
  .count { margin-top: 16px; font-size: 12px; color: rgba(236,253,245,0.7); }
</style>
</head>
<body>
  <div class="card">
    <div class="tag">VIBECODING STARTER · POMODORO</div>
    <div class="modes">
      <button class="mode-btn active" data-min="25" data-label="专注学习">25分 专注</button>
      <button class="mode-btn" data-min="5" data-label="课间休息">5分 休息</button>
      <button class="mode-btn" data-min="1" data-label="1分速测">1分 体验</button>
    </div>
    <div class="ring-wrap">
      <svg viewBox="0 0 180 180">
        <circle class="ring-bg" cx="90" cy="90" r="78"></circle>
        <circle class="ring-fg" id="ring" cx="90" cy="90" r="78"></circle>
      </svg>
      <div class="time-text">
        <div class="time-num" id="display">25:00</div>
        <div class="time-sub" id="statusLabel">准备开始 · 专注学习</div>
      </div>
    </div>
    <div class="controls">
      <button class="btn btn-primary" id="toggleBtn">开始专注</button>
      <button class="btn btn-ghost" id="resetBtn">重置</button>
    </div>
    <div class="count">本节已完成：<strong id="doneCount">0</strong> 个番茄</div>
  </div>
<script>
  const ring = document.getElementById('ring');
  const circumference = 2 * Math.PI * 78;
  ring.style.strokeDasharray = circumference;
  let totalSec = 25 * 60, leftSec = totalSec, timer = null, modeLabel = '专注学习', done = 0;

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine'; osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.35);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.14); osc.stop(ctx.currentTime + i * 0.14 + 0.36);
      });
    } catch (_) {}
  }

  function render() {
    const m = String(Math.floor(leftSec / 60)).padStart(2, '0');
    const s = String(leftSec % 60).padStart(2, '0');
    document.getElementById('display').textContent = m + ':' + s;
    const progress = totalSec > 0 ? leftSec / totalSec : 0;
    ring.style.strokeDashoffset = circumference * (1 - progress);
  }

  function stopTimer(label) {
    if (timer) { clearInterval(timer); timer = null; }
    document.getElementById('toggleBtn').textContent = '继续专注';
    document.getElementById('statusLabel').textContent = label;
  }

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (timer) { clearInterval(timer); timer = null; }
      totalSec = Number(btn.dataset.min) * 60;
      leftSec = totalSec;
      modeLabel = btn.dataset.label;
      document.getElementById('toggleBtn').textContent = '开始专注';
      document.getElementById('statusLabel').textContent = '准备开始 · ' + modeLabel;
      render();
    });
  });

  document.getElementById('toggleBtn').addEventListener('click', () => {
    if (timer) {
      stopTimer('已暂停 · ' + modeLabel);
      return;
    }
    document.getElementById('toggleBtn').textContent = '暂停';
    document.getElementById('statusLabel').textContent = '进行中 · ' + modeLabel;
    timer = setInterval(() => {
      if (leftSec > 0) {
        leftSec -= 1;
        render();
      }
      if (leftSec <= 0) {
        clearInterval(timer); timer = null;
        done += 1;
        document.getElementById('doneCount').textContent = String(done);
        document.getElementById('toggleBtn').textContent = '再来一轮';
        document.getElementById('statusLabel').textContent = '已完成！休息一下';
        beep();
      }
    }, 1000);
  });

  document.getElementById('resetBtn').addEventListener('click', () => {
    if (timer) { clearInterval(timer); timer = null; }
    leftSec = totalSec;
    document.getElementById('toggleBtn').textContent = '开始专注';
    document.getElementById('statusLabel').textContent = '准备开始 · ' + modeLabel;
    render();
  });

  render();
</script>
</body>
</html>`,
    modules: [
      {
        id: "pom_mod_1",
        name: "单文件结构与 SVG 倒计时环",
        summary: "用 SVG stroke-dashoffset 做丝滑圆环动画",
        prompt: "帮我用单个独立 HTML 文件（内含 CSS 和 JS，不依赖任何外部库）做一个深色玻璃风「课堂专注番茄钟」：\n1. 视觉：居中一张圆角玻璃卡片，核心是一个 SVG 圆形进度条，中间显示 MM:SS 等宽数字。\n2. 交互：顶部有「25分专注 / 5分休息 / 1分体验」三个预设胶囊按钮；底部有「开始/暂停」和「重置」按钮。\n3. 验收：倒计时每秒圆环平滑收缩，切换模式时立即清空旧定时器避免速度翻倍。",
        whyItWorks: "点明「切换模式清空旧定时器」，这是计时器程序最常见的初学者 Bug。",
        pitfallTip: "常见坑：没 clearInterval 就启动新定时器，倒计时会变成 1 秒跳 2 秒。"
      },
      {
        round: 2,
        id: "pom_mod_2",
        name: "无外链音效提示与完成计数",
        summary: "用 Web Audio API 合成三音符提示音，彻底零素材依赖",
        prompt: "在刚才的番茄钟里加入完成提醒与统计：\n1. 使用浏览器原生 Web Audio API 合成一段柔和的三音符提示音，禁止引入外部 mp3 链接，保证离线可响。\n2. 卡片底部统计本次已完成番茄数，倒计时归零时自动停表、+1 计数并响铃。",
        whyItWorks: "要求用 Web Audio API 替代外链音频，保证文件拷贝到机房断网也能用。",
        pitfallTip: "常见坑：Chrome 要求 AudioContext 必须在用户点击后才能发声，归零时加 try/catch 最稳妥。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "基础架子与计时逻辑",
        prompt: "用单个 HTML 做一个 25 分钟倒计时器，包含开始、暂停、重置按钮和 MM:SS 格式显示。",
        outcome: "10 秒跑出可运行的数字倒计时。"
      },
      {
        round: 2,
        stage: "视觉升级为 SVG 圆环",
        prompt: "把纯数字改造成带发光渐变的 SVG 进度圆环，使用 tabular-nums 防止数字跳动，并加 3 个时长预设。",
        outcome: "界面瞬间拥有专业桌面 App 的质感。"
      },
      {
        round: 3,
        stage: "Web Audio 铃声与容错修复",
        prompt: "倒计时结束用 Web Audio API 播放三连音提示，切换时长时务必清掉旧 setInterval，记录已完成番茄次数。",
        outcome: "消除倍速计时 Bug，形成完整单文件作品。"
      }
    ]
  },
  {
    id: "case_random_picker",
    track: "starter",
    badge: "零基础入门 · 课堂神器",
    title: "《班级幸运点名器》动效与防重复抽奖",
    subtitle: "从文本框导入名单到滚动减速高亮、不重复点名与一键重置",
    summary: "学会如何用「状态持久化 + 动画减速曲线 + 边界校验」三类提示词，写出真正能拿到讲台大屏用的实用课堂点名程序。",
    difficulty: "入门 · 15 分钟复刻",
    roundsCount: 3,
    demoType: "html",
    demoLabel: "在沙盒中试玩 Demo",
    authorName: "系统预置 · 入门教程",
    isSeed: true,
    tags: ["随机算法", "减速动效", "批量导入", "防重复"],
    demoHtml: `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: linear-gradient(145deg, #0b1322, #111f2e); color: #f8fafc;
    font-family: system-ui, -apple-system, sans-serif; padding: 20px;
  }
  .panel {
    width: 100%; max-width: 520px; padding: 24px; border-radius: 22px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(147,197,253,0.24);
    box-shadow: 0 24px 60px rgba(0,0,0,0.45);
  }
  .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
  .title { font-size: 16px; font-weight: 800; color: #93c5fd; }
  .stat { font-size: 12px; color: #cbd5e1; }
  .stage {
    height: 126px; border-radius: 18px; background: rgba(15,23,42,0.75);
    border: 1px solid rgba(56,189,248,0.28); display: flex; flex-direction: column;
    align-items: center; justify-content: center; margin-bottom: 16px;
  }
  .winner { font-size: 38px; font-weight: 900; letter-spacing: 0.04em; color: #f8fafc; }
  .winner.hit { color: #fde047; transform: scale(1.06); transition: transform 0.2s ease; }
  .sub { font-size: 12px; color: #94a3b8; margin-top: 6px; }
  .row { display: flex; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
  .btn {
    border: none; padding: 10px 18px; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer;
  }
  .btn-go { flex: 1; background: linear-gradient(135deg, #3b82f6, #06b6d4); color: #fff; }
  .btn-go:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-sub { background: rgba(255,255,255,0.1); color: #e2e8f0; }
  textarea {
    width: 100%; height: 78px; border-radius: 12px; padding: 10px; resize: vertical;
    background: rgba(15,23,42,0.65); border: 1px solid rgba(255,255,255,0.14);
    color: #e2e8f0; font-size: 13px; line-height: 1.5;
  }
  .history { margin-top: 12px; display: flex; gap: 6px; flex-wrap: wrap; }
  .chip {
    font-size: 12px; padding: 4px 10px; border-radius: 999px;
    background: rgba(59,130,246,0.18); border: 1px solid rgba(96,165,250,0.3); color: #bfdbfe;
  }
</style>
</head>
<body>
  <div class="panel">
    <div class="top">
      <div class="title">🎯 班级不重复点名器</div>
      <div class="stat" id="remainStat">待抽 10 / 10 人</div>
    </div>
    <div class="stage">
      <div class="winner" id="winnerText">准备点名</div>
      <div class="sub" id="subText">支持换行、逗号或空格批量粘贴同学姓名</div>
    </div>
    <div class="row">
      <button class="btn btn-go" id="pickBtn">开始随机点名</button>
      <button class="btn btn-sub" id="resetBtn">重置本轮名单</button>
    </div>
    <textarea id="rosterInput">林宇轩, 陈思琪, 张子墨, 王欣怡, 刘浩然, 周雨桐, 吴俊杰, 郑可馨, 黄子涵, 孙嘉豪</textarea>
    <div class="history" id="historyList"></div>
  </div>
<script>
  let pool = [], picked = [], rolling = false;
  const inputEl = document.getElementById('rosterInput');
  const winnerEl = document.getElementById('winnerText');
  const subEl = document.getElementById('subText');
  const remainEl = document.getElementById('remainStat');
  const historyEl = document.getElementById('historyList');
  const pickBtn = document.getElementById('pickBtn');

  function parseRoster() {
    const raw = inputEl.value.split(/[\\n,，、\\s]+/).map((s) => s.trim()).filter(Boolean);
    return Array.from(new Set(raw));
  }

  function syncPool(resetPicked) {
    const all = parseRoster();
    if (resetPicked) picked = [];
    const pickedSet = new Set(picked);
    pool = all.filter((name) => !pickedSet.has(name));
    remainEl.textContent = '待抽 ' + pool.length + ' / ' + all.length + ' 人';
    historyEl.innerHTML = picked.map((n, i) => '<span class="chip">#' + (i + 1) + ' ' + n.replace(/[<>&]/g, '') + '</span>').join('');
  }

  inputEl.addEventListener('input', () => syncPool(false));
  document.getElementById('resetBtn').addEventListener('click', () => {
    if (rolling) return;
    syncPool(true);
    winnerEl.classList.remove('hit');
    winnerEl.textContent = '已重置名单';
    subEl.textContent = '全部同学重新加入候选池';
  });

  pickBtn.addEventListener('click', () => {
    if (rolling) return;
    syncPool(false);
    if (pool.length === 0) {
      winnerEl.classList.remove('hit');
      winnerEl.textContent = '本轮已全员抽完';
      subEl.textContent = '点击右侧「重置本轮名单」开启新一轮';
      return;
    }
    rolling = true;
    pickBtn.disabled = true;
    winnerEl.classList.remove('hit');
    subEl.textContent = '正在高速滚动抽取中...';
    const target = pool[Math.floor(Math.random() * pool.length)];
    let step = 0;
    const totalSteps = 18;
    function tick() {
      step += 1;
      if (step < totalSteps) {
        winnerEl.textContent = pool[Math.floor(Math.random() * pool.length)];
        setTimeout(tick, 40 + step * 11);
      } else {
        winnerEl.textContent = target;
        winnerEl.classList.add('hit');
        subEl.textContent = '恭喜这位同学获得课堂发言机会！';
        picked.push(target);
        syncPool(false);
        rolling = false;
        pickBtn.disabled = false;
      }
    }
    tick();
  });

  syncPool(true);
</script>
</body>
</html>`,
    modules: [
      {
        id: "pick_mod_1",
        name: "多分隔符名单解析与防重复池",
        summary: "同时支持换行/中英文逗号/顿号/空格粘贴，并维护已抽历史",
        prompt: "制作一个单页 HTML「班级不重复点名器」：\n1. 名单解析：提供一个多行文本框，支持学生通过换行、中文逗号、英文逗号、顿号或空格混合粘贴名字，并自动去重。\n2. 不重复规则：每次抽中的同学从候选池移除并显示在下方的「已中奖历史标签」里，直到点「重置本轮名单」才归位。\n3. 边界保护：如果全班都已抽完，禁止报错或卡死，而是提示「本轮已全员抽完」。",
        whyItWorks: "把真实老师粘贴名单时经常遇到的格式混乱（中英文逗号、空格）提前写进 Prompt，容错度拉满。",
        pitfallTip: "常见坑：只用 split('\\n') 解析的话，老师从微信群粘贴逗号分隔名单就会整行当成一个名字。"
      },
      {
        id: "pick_mod_2",
        name: "先快后慢的减速滚动揭晓动效",
        summary: "用递归 setTimeout(40 + step * 11) 营造抽奖悬念",
        prompt: "优化抽取时的舞台仪式感：\n1. 点击开始后禁用按钮防止连点触发多重动画。\n2. 用间隔逐渐拉长的 setTimeout（前快后慢共 18 步）滚动切换候选人名字，最后定格在随机选中的真实目标上并用金色放大高亮。",
        whyItWorks: "给出具体的动画思路（禁用连点 + 间隔递增），AI 写出来的抽奖节奏明显比匀速闪烁高级得多。",
        pitfallTip: "常见坑：抽中动画进行中如果允许用户狂点按钮，会导致状态错乱同时弹出多人。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "随机抽取基础功能",
        prompt: "做一个单文件 HTML 点名器，输入名字列表后点击按钮随机输出一个名字。",
        outcome: "快速完成核心随机函数验证。"
      },
      {
        round: 2,
        stage: "防重复 + 批量导入兼容",
        prompt: "支持逗号/换行/空格混输去重，加上「本轮不重复点名」与历史标签展示、重置按钮。",
        outcome: "变成真正适合全班上课使用的实用工具。"
      },
      {
        round: 3,
        stage: "抽奖减速动效与防连点锁",
        prompt: "加上先快后慢 18 步滚动减速动效，动画期间锁定按钮，全员抽完给出友好提示。",
        outcome: "视觉悬念与交互稳定性双双过关。"
      }
    ]
  },
  {
    id: "case_snake_iteration",
    track: "starter",
    badge: "零基础进阶 · 游戏迭代",
    title: "《霓虹贪吃蛇》从一句话到多轮精品打磨",
    subtitle: "展示 VibeCoding 的核心心法：先跑通 MVP，再分轮加难度与手感",
    summary: "用最经典的小游戏演示「为什么不要一次写 1000 字 Prompt」，而是分 3 轮对话稳步从能动小蛇进化到带加速能量条、粒子吃食反馈和防反向自杀的完整游戏。",
    difficulty: "入门进阶 · 20 分钟复刻",
    roundsCount: 3,
    demoType: "html",
    demoLabel: "在沙盒中试玩 Demo",
    authorName: "系统预置 · 迭代心法",
    isSeed: true,
    tags: ["游戏循环", "防反向自杀", "手感打磨", "多轮迭代"],
    demoHtml: `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: #060b10; color: #e2f1ec; font-family: system-ui, -apple-system, sans-serif; padding: 14px; gap: 10px;
  }
  .hud {
    width: 360px; display: flex; justify-content: space-between; align-items: center;
    padding: 8px 14px; border-radius: 12px; background: rgba(255,255,255,0.06);
    border: 1px solid rgba(52,211,153,0.24); font-size: 13px;
  }
  canvas {
    border-radius: 16px; border: 1px solid rgba(52,211,153,0.35);
    background: radial-gradient(circle at center, #0d1c1a, #060b10);
    box-shadow: 0 20px 50px rgba(0,0,0,0.55);
  }
  .tips { font-size: 12px; color: #94a3b8; text-align: center; }
  .pad { display: flex; gap: 6px; }
  .pad button {
    border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.08);
    color: #fff; padding: 6px 12px; border-radius: 8px; cursor: pointer; font-weight: 700;
  }
</style>
</head>
<body>
  <div class="hud">
    <span>分数：<strong id="score" style="color:#6ee7b7">0</strong></span>
    <span>最高：<strong id="best" style="color:#fde047">0</strong></span>
    <span id="stateTag">方向键 / WASD 控制 · 按住空格加速</span>
  </div>
  <canvas id="cv" width="360" height="360"></canvas>
  <div class="pad">
    <button data-dir="0,-1">↑</button>
    <button data-dir="-1,0">←</button>
    <button data-dir="0,1">↓</button>
    <button data-dir="1,0">→</button>
    <button id="restartBtn">重开</button>
  </div>
  <div class="tips">已内置「输入缓冲队列」，快速连按拐弯不会误触反向自杀</div>
<script>
  const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
  const GRID = 18, CELL = cv.width / GRID;
  let snake, dir, dirQueue, food, score, best = 0, alive, boost = false, particles = [], acc = 0, last = 0;

  function spawnFood() {
    while (true) {
      const x = Math.floor(Math.random() * GRID), y = Math.floor(Math.random() * GRID);
      if (!snake.some((s) => s.x === x && s.y === y)) { food = { x, y }; return; }
    }
  }

  function init() {
    snake = [{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }];
    dir = { x: 1, y: 0 }; dirQueue = []; score = 0; alive = true; particles = [];
    document.getElementById('score').textContent = '0';
    spawnFood();
  }

  function queueDir(nx, ny) {
    const ref = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
    if ((nx === -ref.x && ny === -ref.y) || (nx === ref.x && ny === ref.y)) return;
    if (dirQueue.length < 2) dirQueue.push({ x: nx, y: ny });
  }

  window.addEventListener('keydown', (e) => {
    const map = { ArrowUp:[0,-1], w:[0,-1], W:[0,-1], ArrowDown:[0,1], s:[0,1], S:[0,1], ArrowLeft:[-1,0], a:[-1,0], A:[-1,0], ArrowRight:[1,0], d:[1,0], D:[1,0] };
    if (map[e.key]) { e.preventDefault(); queueDir(map[e.key][0], map[e.key][1]); }
    if (e.code === 'Space') { e.preventDefault(); boost = true; }
    if (!alive && (e.key === 'r' || e.key === 'R')) init();
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') boost = false; });
  document.querySelectorAll('.pad button[data-dir]').forEach((b) => {
    b.addEventListener('click', () => {
      const [x, y] = b.dataset.dir.split(',').map(Number);
      queueDir(x, y);
    });
  });
  document.getElementById('restartBtn').addEventListener('click', init);

  function step() {
    if (!alive) return;
    if (dirQueue.length) dir = dirQueue.shift();
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID || snake.some((s) => s.x === head.x && s.y === head.y)) {
      alive = false; return;
    }
    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      score += 10;
      if (score > best) { best = score; document.getElementById('best').textContent = String(best); }
      document.getElementById('score').textContent = String(score);
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 2.5;
        particles.push({ x: (food.x + 0.5) * CELL, y: (food.y + 0.5) * CELL, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1 });
      }
      spawnFood();
    } else {
      snake.pop();
    }
  }

  function loop(ts) {
    const dt = Math.min(50, ts - (last || ts));
    last = ts;
    acc += dt;
    const interval = boost ? 70 : Math.max(85, 145 - Math.floor(score / 40) * 8);
    while (acc >= interval) { acc -= interval; step(); }

    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    for (let i = 1; i < GRID; i++) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, cv.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(cv.width, i * CELL); ctx.stroke();
    }
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc((food.x + 0.5) * CELL, (food.y + 0.5) * CELL, CELL * 0.34, 0, Math.PI * 2); ctx.fill();

    snake.forEach((s, idx) => {
      ctx.fillStyle = idx === 0 ? '#6ee7b7' : (boost ? '#38bdf8' : '#10b981');
      ctx.beginPath();
      ctx.roundRect(s.x * CELL + 2, s.y * CELL + 2, CELL - 4, CELL - 4, idx === 0 ? 7 : 5);
      ctx.fill();
    });

    particles = particles.filter((p) => p.life > 0.05);
    particles.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.life *= 0.9;
      ctx.fillStyle = 'rgba(251, 191, 36, ' + p.life + ')';
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    });

    if (!alive) {
      ctx.fillStyle = 'rgba(6,11,16,0.72)'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('游戏结束 · 得分 ' + score, cv.width / 2, cv.height / 2 - 6);
      ctx.fillStyle = '#6ee7b7'; ctx.font = '13px system-ui';
      ctx.fillText('按 R 或点下方「重开」再来一局', cv.width / 2, cv.height / 2 + 22);
    }
    requestAnimationFrame(loop);
  }

  init();
  requestAnimationFrame(loop);
</script>
</body>
</html>`,
    modules: [
      {
        id: "snk_mod_1",
        name: "方向缓冲队列（解决经典连按自杀 Bug）",
        summary: "用最多 2 步的 dirQueue 防止快速按「上→左」时同帧掉头撞死自己",
        prompt: "修复贪吃蛇快按方向键会撞死自己的 Bug：\n1. 新增长度上限为 2 的方向缓冲队列 dirQueue。\n2. 每次按键入队时，必须与队列最后一个方向（而非当前已走方向）比较，禁止 180° 反向输入。\n3. 每次游戏逻辑步进只出队 1 个方向，确保 180ms 内快速拐两次弯丝滑不穿帮。",
        whyItWorks: "精确描述出 Bug 的根因（同一帧连按两次键覆盖了未消费的方向）以及解法（2 步 FIFO 队列），AI 一次就能写出专业级手感。",
        pitfallTip: "常见坑：只用 !isOpposite(newDir, curDir) 判断，在两帧之间连按「上+左」就会直接变成左撞死自己。"
      },
      {
        id: "snk_mod_2",
        name: "按住加速、随分提速与吃食粒子炸裂",
        summary: "requestAnimationFrame 时间步进 + 发光粒子提升游戏 Juice（爽感）",
        prompt: "为贪吃蛇加入「游戏爽感（Game Feel）」打磨：\n1. 空格键按住进入加速冲刺态，蛇身变为亮青色，步进间隔缩短到 70ms。\n2. 吃到食物时在食物坐标喷射 10 颗金黄色散射粒子并逐渐淡出。\n3. 支持键盘 WASD/方向键与下方触控按钮双操作。",
        whyItWorks: "把「视觉反馈（变色+粒子）+ 速度变化 + 触控兼容」打包进一轮打磨，作品立刻超出普通作业水准。",
        pitfallTip: "常见坑：用 setInterval 写游戏主循环难以顺畅动态变速，改用 requestAnimationFrame + 累加器 dt 更丝滑。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "一句话 MVP 骨架",
        prompt: "在单文件 HTML Canvas 里做一个 18×18 网格的贪吃蛇：方向键控制移动、吃黄色食物变长加分、撞墙撞自己结束。",
        outcome: "30 秒得到能正常玩的初版贪吃蛇。"
      },
      {
        round: 2,
        stage: "抓 Bug 专项修复 Prompt",
        prompt: "我发现如果蛇向右走时快速连按「上」再按「左」，蛇头会直接掉头撞自己！请改用 2 格方向输入缓冲队列来修复这个经典手感 Bug。",
        outcome: "体验提升一个档次，学会精准描述 Bug 现象与机制。"
      },
      {
        round: 3,
        stage: "Juice 视觉与操作完善",
        prompt: "加入按住空格加速（变色）、吃食物金色粒子爆散特效、随分渐进提速，以及手机/平板也能点的方向按钮和 R 键重开。",
        outcome: "从简陋练习品进化为精致可展示作品。"
      }
    ]
  }
];

module.exports = {
  SEED_VIBE_CASES
};
