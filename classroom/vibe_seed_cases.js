"use strict";

/**
 * 预置 VibeCoding 教学示范案例（面向中学生：自然语言描述、零晦涩工程黑话）
 * 注：本校模块案例中的 Prompt 为对照真实功能逻辑编写的教学示范，教师可在后台随时编辑替换。
 */
const SEED_VIBE_CASES = [
  {
    id: "case_knowledge_duel",
    track: "platform",
    badge: "本校实战 · 学科卡牌",
    title: "《知识大乱斗》百关手绘卡牌对决",
    subtitle: "把背单词和古诗变成 100 关手绘地图闯关、真人抢答 PK 和武器库积分联动",
    summary: "看看老师是怎么一步步向 AI 提要求，把枯燥的学科选择题，变成带手绘地图、集卡构筑和联机抢答的完整游戏的。",
    difficulty: "进阶案例 · 多功能配合",
    roundsCount: 4,
    demoType: "route",
    demoTarget: "/games/knowledge-duel",
    demoLabel: "进入《知识大乱斗》体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["闯关地图", "题库联动", "双人抢答", "防刷分"],
    modules: [
      {
        id: "kd_mod_1",
        name: "百关手绘闯关地图",
        summary: "4 张水彩篇章地图 + 弯弯曲曲的 S 型路线 + 每 5 关一个大 Boss",
        prompt: "请给《知识大乱斗》做一个「百关大冒险」闯关地图：\n1. 分成 4 个大章节，一共 100 关（1-25 晨光书院村、26-50 墨香竹林渡、51-75 星辉古塔坡、76-100 云巅圣殿峰），每一章换一张对应的水彩风景图当背景。\n2. 关卡小圆点沿着弯弯曲曲的 S 型路线排开，打通一关才能解锁下一关，每打过一关自动把血回满。\n3. 每到第 5、10、15……关放一个守关大 Boss，第一次打赢它额外送卡包。\n4. 学生账号要老老实实一关一关打，老师账号可以全部直接解锁方便上课演示。",
        whyItWorks: "把「分几章、路线长什么样、赢了有啥奖励、老师和学生权限怎么区分」全部用大白话写清，AI 就不会只画一个干巴巴的数字方格。",
        pitfallTip: "容易踩的坑：如果不专门要求“必须由服务器检查上一关是否打过”，聪明但调皮的同学改一下网页参数就能直接跳到第 100 关。"
      },
      {
        id: "kd_mod_2",
        name: "40 个单元英语词库与 15 张卡组",
        summary: "自带 400 个佛山课标英语词 + 出战卡组必须刚好 15 张才让开打",
        prompt: "请帮我加上英语题库和自己配卡组的玩法：\n1. 题库里放进 4 个年级、共 40 个单元的 400 个英语词汇题，答对英语题时让对应的英语卡牌打出高额暴击或加护盾。\n2. 取消固定的新手送卡套路，所有对战都要用学生自己抽卡凑出来的「我的卡组」，而且规定卡组里必须刚好凑齐 15 张牌才能点“开始战斗”，不够 15 张时按钮变灰并提醒还差几张。\n3. 给不同关卡的敌人加上“怕什么学科、不怕什么学科”的特性，在战斗页面顶部明显提醒大家。",
        whyItWorks: "给 AI 定下“必须刚好 15 张才能点开始”这种清晰死规矩，就能防止出现带着 2 张牌就进场乱打的漏洞。",
        pitfallTip: "容易踩的坑：题目很多时如果全堆在同一个网页文件里会很难找、很卡，记得让 AI 把题库单独放进一个文件里。"
      },
      {
        id: "kd_mod_3",
        name: "在线双人实时抢答对战",
        summary: "输入 4 位房间号就能拉同学 PK + 20 秒抢答打断对手",
        prompt: "给游戏加上同学之间在线 1v1 联机对战：\n1. 不用重新注册账号，直接读取聊天室当前的登录身份进房间；可以建房间生成 4 位房间号，发给同班同学输入后一起准备开战。\n2. 有人出牌时开启 20 秒抢答倒计时，谁先答对就能触发连击打断对手或者打出重击。\n3. 谁赢谁扣血都由服务器当裁判说了算，不能让浏览器自己偷偷改血量。",
        whyItWorks: "提前说清楚“不用再输密码、用 4 位房间号进房、服务器当裁判”，AI 就能精准接进现有聊天室系统。",
        pitfallTip: "容易踩的坑：一定要告诉 AI 别和主聊天室的通信频道撞名，不然进游戏时聊天室会跟着掉线。"
      },
      {
        id: "kd_mod_4",
        name: "每关 +200 武器库积分与 1:2 兑换",
        summary: "每首通一关送 200 武器库积分 + 支持在交易所 1 积分换 2 金币",
        prompt: "把《知识大乱斗》和聊天室的 CS 武器库积分打通：\n1. 学生每第一次打通一关，自动往武器库里发 +200 待领取积分；已经领过奖的关卡回头重玩不再重复发分。\n2. 页面顶部放一个「积分 ⇄ 金币」交易所弹窗，支持按 1 武器库积分 = 2 游戏金币双向自由兑换；如果任何一边余额不够，必须取消整笔兑换，不能只扣不给或只给不扣。\n3. 防止有人通过浏览器控制台偷偷改金币来换积分，服务器发现金币一次涨得离谱时要直接拦下。",
        whyItWorks: "只要牵扯到积分和金币，把“不重复领奖 + 两边同时成功才算数 + 异常数值拦截”写进提示词，就能避免刷分漏洞。",
        pitfallTip: "容易踩的坑：先加金币再扣积分如果中途出错就会白白变出金币，一定要要求“一步出错就全部退回原状”。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：先做出能玩的最简版",
        prompt: "做一个适合中学生的网页知识卡牌游戏：左边显示一道选择题，答对了就能打出选中的卡牌攻击对方，屏幕上有血条、能量水晶和输赢弹窗。",
        outcome: "1 分钟先跑通「抽牌 → 答题 → 攻击 → 输赢」最核心玩法。"
      },
      {
        round: 2,
        stage: "第 2 轮：扩充 100 关地图与英语词库",
        prompt: "把单场战斗扩展成 4 个大章共 100 关的手绘路线冒险地图，加入 40 个单元的英语词库、62 张可收集卡牌和好玩的开卡包动画。",
        outcome: "从一局玩腻的小测试，进化成能玩一整个学期的闯关冒险。"
      },
      {
        round: 3,
        stage: "第 3 轮：免密码登录与云端存档",
        prompt: "去掉单独的登录弹窗，直接借用聊天室账号；学生的金币、卡组和闯关进度都存到服务器里，在机房换一台电脑登录也能接上之前的进度。",
        outcome: "上课时不用浪费时间重新注册、背密码，换座位照样玩。"
      },
      {
        round: 4,
        stage: "第 4 轮：加上积分兑换与防作弊",
        prompt: "加上「1 CS 积分 ⇄ 2 学分金币」兑换窗口，打通通关发 +200 积分奖励，赢了弹出的窗口里加上「去武器库领积分」快捷按钮。",
        outcome: "答题赚积分、积分去开箱，课堂学习动力直接拉满。"
      }
    ]
  },
  {
    id: "case_squire_idle",
    track: "platform",
    badge: "本校实战 · 2.5D 策略",
    title: "《再派见习骑士来！》2.5D 立体军团复刻",
    subtitle: "5 排木桩列队训练、上下双排立体建筑、27 个科技点连线和 4 大区域救国王",
    summary: "看看怎么用清晰的布局和手感描述，让 AI 从普通的平面小游戏，重制出带立体景深大地图、敲木桩暴击和网状科技树的 2.5D 策略游戏。",
    difficulty: "进阶案例 · 画面与手感",
    roundsCount: 4,
    demoType: "route",
    demoTarget: "/games/squire",
    demoLabel: "进入《再派见习骑士来》体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["2.5D 立体场景", "木桩练兵", "科技树连线", "爽感特效"],
    modules: [
      {
        id: "sq_mod_1",
        name: "2.5D 立体大地图与双排建筑街区",
        summary: "立体地面景深 + 上下双排共 10 座可升级建筑 + 4 大连续区域直通红城堡",
        prompt: "把《再派见习骑士来》升级成有立体感的 2.5D 大地图玩法：\n1. 立体场景：用 3D 场景斜俯视视角来摆出平面像素风建筑和人物，加上淡淡的景深雾气，做出像精品单机游戏一样的立体街景。\n2. 双排建筑：沿着主路上下两排一共放 10 座功能建筑（兵营、酒馆、铁匠铺、金矿等），每座建筑升级后外观和产出同步变强。\n3. 连续推图：沿着大地图连续挑战 4 个风格不同的区域、共 12 个敌方据点，一路打到最右边的红城堡营救国王。",
        whyItWorks: "先交代「斜俯视 3D 立体景深 + 上下双排 10 座建筑 + 4 区域 12 据点」的整体世界观，AI 就会搭出像样的舞台。",
        pitfallTip: "容易踩的坑：画面元素一多，如果没说清楚建筑摆在路的两边，按钮和建筑很容易互相挡住。"
      },
      {
        id: "sq_mod_2",
        name: "5 排木桩多列扩军与满编出击",
        summary: "5 排 1~5 列练兵场 + 敲木桩跳暴击数字 + 满编齐发车轮战",
        prompt: "设计让人上瘾的练兵与出兵节奏：\n1. 训练场做成最多 5 排、每排可扩编到 5 列的木桩阵列，见习骑士在木桩前自动挥剑训练，敲出跳动的伤害数字和微弱震屏感。\n2. 军团攒满编队后自动沿着大路浩浩荡荡出发攻打据点，前排倒下后排顶上打车轮战，打赢解锁下一座据点。\n3. 加上划过或点击金币时的升调清脆音效和暴击特效，让每次收金币都特别解压。",
        whyItWorks: "把「敲木桩跳数字」「满编车轮战」「点金币越来越高音调的清脆声」写进提示词，游戏的“爽感”立马就出来了。",
        pitfallTip: "容易踩的坑：如果没限制同一时刻在屏幕上飞舞的飘字和金币数量，点快了很容易把浏览器卡住。"
      },
      {
        id: "sq_mod_3",
        name: "27 节点网状科技树与云端防篡改存档",
        summary: "可拖拽缩放的 27 格连线科技树 + 切换浏览器换电脑也不丢存档",
        prompt: "给游戏加上大型研究科技树和云端存档：\n1. 做出一张一共有 27 个圆点的网状科技树，点亮前置科技后沿着发光连线解锁后面的强化能力（如加攻、扩列、自动拾金）。\n2. 不用重新登录，直接借用聊天室账号把金币、建筑等级、科技点和 12 个据点进度存到后台服务器里。\n3. 老师点后台暂停开关时，立刻锁定并收起学生端的游戏舞台，方便维持课堂纪律。",
        whyItWorks: "提前写清「27 格连线科技树 + 复用聊天室账号云存档 + 老师随时暂停」，让单机玩法完美融入云课堂。",
        pitfallTip: "容易踩的坑：如果玩家点一下“重置存档”就把不该丢的信息全删乱了，记得写明重置时要干干净净回到开局初始状态。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：搭出 2.5D 街区与木桩练兵场",
        prompt: "用 3D 场景斜俯视视角摆出一条长街：上下两排立着建筑，中间 5 排训练木桩让骑士自动砍木桩练级攒兵。",
        outcome: "先做出有立体感、能看不能乱的核心舞台骨架。"
      },
      {
        round: 2,
        stage: "第 2 轮：加上 4 大区域据点与车轮战",
        prompt: "把街区向右延伸出 4 个不同风景的区域共 12 个敌方据点，骑士满编后列队出击攻城，一路救出红城堡国王。",
        outcome: "有了明确的闯关目标和爽快的推进感。"
      },
      {
        round: 3,
        stage: "第 3 轮：加入 27 节点科技树与捡金币爽感",
        prompt: "加上可拖拽查看的 27 节点连线研究树，点击或鼠标划过掉落金币时加上升调音效、暴击放大飘字和微震感。",
        outcome: "从普通挂机变成让人停不下来的精品策略小游戏。"
      },
      {
        round: 4,
        stage: "第 4 轮：接入云课堂存档与老师管控",
        prompt: "把旧版存档自动迁移到新版结构存进服务器，老师账号开放演示便利，在老师控制台一键关闭时立即退回大厅。",
        outcome: "换电脑不丢档，还能随时配合课堂教学节奏。"
      }
    ]
  },
  {
    id: "case_fps3d_pve",
    track: "platform",
    badge: "本校实战 · 3D 多人",
    title: "3D 沙城对战与《反应堆核心》Boss 团本",
    subtitle: "第一人称 3D 沙城枪战、立体方块大 Boss、队友扶人救援和机房流畅优化",
    summary: "看看这么复杂的 3D 联机游戏，怎么靠“先定省性能规则、再让服务器当裁判、分四轮慢慢加玩法”，让普通学校机房电脑也跑得动。",
    difficulty: "高阶案例 · 3D 与协作",
    roundsCount: 4,
    demoType: "route",
    demoTarget: "/games/fps3d",
    demoLabel: "进入 3D 战场体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["3D 场景", "多人合作", "智能怪物", "流畅优化"],
    modules: [
      {
        id: "fps_mod_1",
        name: "让普通机房电脑也流畅的 3D 优化",
        summary: "关掉卡顿的实时投影，改用脚底圆盘假影子 + 前后端共用地图尺寸",
        prompt: "做一个网页端 3D 第一人称沙城对战游戏：\n1. 地图墙壁的位置数据单独放在前后端共用的文件里，保证眼里看到的墙和实际撞到的墙完全一致，不许出现空气墙。\n2. 流畅度优先：学校电脑没有独立显卡，不要开费性能的实时光影投影，直接在角色脚底放一个半透明圆圈当影子；把同材质的墙尽量合并绘制，减少卡顿。\n3. 操作手感：点击画面锁定鼠标视角，支持倍镜开镜和自由调节鼠标灵敏度。",
        whyItWorks: "直接交代“学校电脑性能普通，用脚底假影子代替实时投影、墙壁坐标前后端共用”，一下子避免卡成幻灯片和穿墙 Bug。",
        pitfallTip: "容易踩的坑：画面和服务器判断如果各写各的地图尺寸，就会经常出现“我看前面没墙但走不过去”。"
      },
      {
        id: "fps_mod_2",
        name: "会动关节的方块 Boss 与音效防鬼畜",
        summary: "16 个活动关节的大 Boss + 同一段语音加序号和冷却防止连环复读",
        prompt: "升级反应堆团本里的大 Boss 模型和音效：\n1. 把 Boss 做成带 16 个活动关节的精致立体方块机甲（头、胸、双肩手臂拳头、双腿脚），走路、挥拳、砸地和放技能之间要平滑过渡，不要生硬瞬移。\n2. 音效去重：服务器广播 Boss 准备发招提示音时附带一个递增编号，网页端记下播过的编号，并且 0.3 秒内同一音效最多响一次，别因为网络刷新太快把声音叠成噪音。",
        whyItWorks: "学生玩游戏最容易碰到音效连续狂响像“鬼畜”一样，用「递增编号 + 0.3 秒不重播」一句话就能让 AI 修干净。",
        pitfallTip: "容易踩的坑：联网游戏每秒刷新很多次，如果只传一个“正在放技能=是”，客户端每一帧都会重新播放一次配音。"
      },
      {
        id: "fps_mod_3",
        name: "4 种特色小怪、上二楼追击与救队友",
        summary: "突击兵/重甲卫/自爆工兵/无人机 + 倒地 18 秒内长按救援 + 兴奋剂回血",
        prompt: "设计 6 位同学合作的打 Boss 团本玩法：\n1. 4 种小怪各有分工：跑得快但速度略慢于玩家的突击兵、扛伤害的重甲卫、脚下带爆炸红圈警示的自爆工兵、在天上慢速射击的低伤害无人机。\n2. 立体寻路：Boss 和小怪能看懂二楼斜坡路线，还会绕开 4 根掩体大柱子追人。\n3. 队友互救与自救：血量归零后先倒地撑 18 秒，队友跑过来按住救援键 3 秒就能拉起来并附带短暂护盾；每个人自带「兴奋剂」技能，按键读条 1.2 秒（期间跑慢一点）就能瞬间回血加持续回血。",
        whyItWorks: "把每种怪的特性、倒地撑 18 秒、救援 3 秒、兴奋剂回血量写清楚，AI 一次就能调出很好的合作节奏。",
        pitfallTip: "容易踩的坑：如果小怪跑得比玩家还快，大家根本拉不开身位，一进门就会被追死。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：做好基础红蓝 3D 枪战",
        prompt: "先搭出 Dust2 经典红蓝 12 人对战地图，由服务器每 50 毫秒判断一次位置和开枪命中，支持多把经典枪械和手雷。",
        outcome: "确保联网对战公平不穿帮、不作弊。"
      },
      {
        round: 2,
        stage: "第 2 轮：加入酷炫的战后站队结算",
        prompt: "一局打完不要只弹个枯燥表格！把红蓝两队角色模型在中路排成一排摆出不同酷炫姿势，自动评选搞笑称号，给 MVP 脚下加金色光柱和头顶皇冠。",
        outcome: "每次打完都像大片结尾一样有仪式感，全班抢着当 MVP。"
      },
      {
        round: 3,
        stage: "第 3 轮：拓展成 6 人合作打 Boss 团本",
        prompt: "复用 3D 引擎再加一张反应堆地图，做出 6 人联机打多阶段大 Boss 的团本模式，加补给箱、加特林过热机制和倒地救队友。",
        outcome: "不喜欢互相打架的同学也能组队刷副本拿每日积分。"
      },
      {
        round: 4,
        stage: "第 4 轮：按真实试玩反馈调平衡",
        prompt: "把天上无人机每次伤害从 12 降到 6、开火间隔拉长，限制突击怪跑速别太变态，给玩家加上兴奋剂回血按键和更帅的 16 关节新 Boss。",
        outcome: "通过同学试玩反馈一轮轮修掉太难、太痛的毛病。"
      }
    ]
  },
  {
    id: "case_armory_market",
    track: "platform",
    badge: "本校实战 · 经济市场",
    title: "CS 武器库开箱与全班皮肤交易市场",
    subtitle: "用代码画出 50 种炫酷涂装、25 发保底机制、5 合 1 融合成高阶皮肤和全班摆摊交易",
    summary: "不用准备几十张贴图素材，看老师如何用清晰的数学规则和交易安全规矩，做出开箱滚轮、皮肤合成和全班学生互卖皮肤的交易市场。",
    difficulty: "进阶案例 · 规则与防漏洞",
    roundsCount: 3,
    demoType: "route",
    demoTarget: "/cases",
    demoLabel: "打开 CS 武器库体验",
    authorName: "系统预置 · 教学示范",
    isSeed: true,
    tags: ["代码画涂装", "开箱保底", "5合1合成", "全班交易"],
    modules: [
      {
        id: "mkt_mod_1",
        name: "零素材！用代码直接画 50 种枪械皮肤",
        summary: "在画布上用算法绘制迷彩、霓虹、电路板和海浪涂装，再贴到 3D 枪身上",
        prompt: "不用下载外部皮肤图片，直接用代码画布生成 5 个武器箱共 50 款炫酷涂装：\n1. 设计迷彩、赛博霓虹渐变、电路矩阵、浮世绘浪花、熔岩裂纹等风格，让它们都能直接贴到 3D 战场的枪模上。\n2. 根据皮肤的磨损度（崭新出厂到战痕累累），自动叠加一点做旧划痕。\n3. 生成好的图案要记住存起来重复用，不要每一帧画面都重新画一遍，防止网页变卡。",
        whyItWorks: "用代码现场画图案，既让整个网站文件很小、断网也能用，又能轻松往里加新皮肤。",
        pitfallTip: "容易踩的坑：不让浏览器缓存画好的图案的话，3D 枪战时画面会疯狂掉帧。"
      },
      {
        id: "mkt_mod_2",
        name: "第 25 发必出保底与 5 合 1 皮肤融合",
        summary: "24 次没出好东西第 25 发保底出货 + 5 件同品质合出高一级（禁止合出刀）",
        prompt: "设计开箱保底和 5 合 1 汰换融合规则：\n1. 抽箱保底：服务器记住每人连续几次没开出隐秘级或金刀，如果连黑 24 次，第 25 次必须保底出隐秘级或以上好货，出货后重新计数。\n2. 5 合 1 融合：必须选正好 5 件相同稀有度、且都不是刀具的皮肤才能合成 1 件高一级稀有度皮肤（新磨损取 5 件平均值）。严格禁止拿刀去融合，也禁止通过融合直接合出刀具。\n3. 防止黑客把同一把枪的编号复制传 5 遍来卡 bug，服务器必须检查 5 个编号各不相同。",
        whyItWorks: "把“第 25 发保底”“不能拿刀合、不能合出刀”“5 个物品编号必须不同”写死在规则里，经济系统稳如泰山。",
        pitfallTip: "容易踩的坑：如果没检查 5 个编号不能重复，有人把同一件皮肤传 5 次就能 1 件变新枪。"
      },
      {
        id: "mkt_mod_3",
        name: "安全防卡漏洞的全班皮肤交易市场",
        summary: "上架期间物品暂存市场托管 + 一手交积分一手交货 + 最近 80 条成交榜",
        prompt: "在武器库里加一个全班同学互买互卖的皮肤市场：\n1. 上架托管：学生把皮肤挂到市场上卖时，必须先从他的个人仓库里暂存移出来交给市场保管，这样上架期间他就不能一边挂着卖一边又拿去装备、回收或 5 合 1 融合。\n2. 交易规矩：每人最多同时挂 20 件，全班最多挂 500 件，标价限制在 10 到 50,000 积分之间，不能自己买自己的东西。\n3. 成交结算：同学购买时，服务器先确认积分够、商品还在，再一次性扣买家积分、给卖家加积分、把皮肤放进买家仓库，并把成交记录放进最近 80 条全班交易榜。",
        whyItWorks: "“上架时先从个人仓库里移出来暂存托管”这句话太关键了，直接堵住“边卖边把皮肤熔掉”的复制装备漏洞。",
        pitfallTip: "容易踩的坑：如果只给皮肤加个“正在出售”小标签而不移出仓库，别的合成或回收功能很容易忘掉检查这个标签。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：做好开箱滚轮与积分商店",
        prompt: "做出类似 CS 经典的 55 格横向滚动开箱转盘动画，搭配紧张的音效，支持用积分买钥匙和箱子。",
        outcome: "搭建出完整的开箱正反馈界面。"
      },
      {
        round: 2,
        stage: "第 2 轮：50 款涂装实装到 3D 枪械",
        prompt: "把皮肤扩充到 50 款与 5 个箱子，点击仓库里的“装备”，在 3D 沙城战场上拿在手里的枪就能实时变成新皮肤。",
        outcome: "武器库和 3D 枪战打通，炫耀感十足。"
      },
      {
        round: 3,
        stage: "第 3 轮：上线全班交易市场",
        prompt: "增加自由挂单、改价、下架取回和购买功能，确保上架物品托管隔离不重卖，并写自动化测试检查各种漏洞。",
        outcome: "形成健康活跃的班级积分与皮肤流转市场。"
      }
    ]
  },
  {
    id: "case_pomodoro_starter",
    track: "starter",
    badge: "零基础入门 · 单文件工具",
    title: "《课堂专注番茄钟》零代码基础复刻案例",
    subtitle: "只需要一个网页文件，3 句话就能做出来带圆环进度条和铃声的专注计时器",
    summary: "最适合第一次用 AI 写网页的同学照着学：看懂怎么从一句 20 字的小想法，一步步加圆环进度条、预设按钮和断网也能响的铃声。",
    difficulty: "入门 · 10 分钟复刻",
    roundsCount: 3,
    demoType: "html",
    demoLabel: "在沙盒中试玩 Demo",
    authorName: "系统预置 · 入门教程",
    isSeed: true,
    tags: ["零基础", "单网页文件", "发光圆环", "自带铃声"],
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
        name: "单网页外观与会缩短的进度圆环",
        summary: "把所有代码装进一个 HTML 文件里，数字周围一圈进度条随时间慢慢缩短",
        prompt: "帮我做成一个单独的 HTML 网页（不引用任何网上外部文件，保存就能直接打开）的深色玻璃风「课堂专注番茄钟」：\n1. 外观：屏幕正中间是一张圆角半透明卡片，核心是一个会随时间慢慢缩短的发光圆环，圆环正中间显示大号数字（比如 25:00），数字宽度要固定，每秒跳动时不要左右乱晃。\n2. 交互：上面有「25分 专注 / 5分 休息 / 1分 体验」三个切换按钮；下面有「开始/暂停」和「重置」按钮。\n3. 保护：切换时长或点重置时，一定要先把上一次的倒计时彻底停掉再重新开始，避免时间越走越快。",
        whyItWorks: "点名提醒“切换模式时先停掉上一次倒计时”，能帮新手避开计时器越走越快的经典小毛病。",
        pitfallTip: "容易踩的坑：很多人只让 AI“能切换时间”，结果连续切换两次后秒表变成 1 秒跳 2 秒，就是没清掉旧倒计时。"
      },
      {
        id: "pom_mod_2",
        name: "断网也能响的提示音与完成计数",
        summary: "用浏览器自带发声功能播放三声清脆铃声，不用网上找音乐文件",
        prompt: "在刚才的番茄钟里加上结束响铃和次数统计：\n1. 倒计时归零时，让浏览器自己发出一段好听的三声清脆提示音，不要使用网上的 MP3 链接，保证机房断网时也能正常响。\n2. 如果浏览器静音或拦截了声音也不要弹出报错，安静完成即可。\n3. 卡片最底部记录本节课已经完成多少个番茄，倒计时结束后自动停表并 +1。",
        whyItWorks: "告诉 AI“不要网上 MP3 链接，用浏览器自己发声”，拷贝到 U 盘或机房没网也能响铃。",
        pitfallTip: "容易踩的坑：找网上音乐网址经常今天能播明天就失效了，自己合成小铃声最稳当。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：先跑出基础倒计时",
        prompt: "帮我做一个单独的网页文件番茄钟：默认 25 分钟倒计时，显示 25:00 这种格式，有开始、暂停和重置三个按钮。",
        outcome: "几十秒就拿到能正常计时的小程序。"
      },
      {
        round: 2,
        stage: "第 2 轮：升级发光圆环和外观",
        prompt: "把干巴巴的数字改成深色半透明卡片，周围加一圈会随剩余时间慢慢变短的绿色发光进度圆环，再加 25分/5分/1分 三个模式按钮。",
        outcome: "界面马上变得像专业桌面软件一样漂亮。"
      },
      {
        round: 3,
        stage: "第 3 轮：加上断网铃声和防手抖保护",
        prompt: "时间到零自动停表并由浏览器自己发出三声提示音（不要用网上音频网址），底部记下完成了几个番茄，切换模式时务必停掉旧计时器。",
        outcome: "彻底修好切换计时乱跳的问题，变成完整可交作业的作品。"
      }
    ]
  },
  {
    id: "case_random_picker",
    track: "starter",
    badge: "零基础入门 · 课堂神器",
    title: "《班级幸运点名器》动效与防重复抽奖",
    subtitle: "不管同学名单是用回车还是逗号隔开都能直接粘贴，抽过不重复、带减速悬念",
    summary: "学会怎么提前替使用者着想：解决“老师复制名单格式五花八门”“抽到同一个人”“狂点按钮出错”这三个真实烦恼。",
    difficulty: "入门 · 15 分钟复刻",
    roundsCount: 3,
    demoType: "html",
    demoLabel: "在沙盒中试玩 Demo",
    authorName: "系统预置 · 入门教程",
    isSeed: true,
    tags: ["随机点名", "防重复", "抽奖动效", "格式兼容"],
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
        name: "多种名单格式兼容 & 本轮不重复",
        summary: "换行、中文逗号、英文逗号、空格都能识别，抽过的移进下方小标签里",
        prompt: "做一个单个 HTML 网页的「班级不重复点名器」：\n1. 名单识别：下方放一个大输入框，不管用户粘贴过来的名单是用换行、中文逗号、英文逗号、顿号还是空格隔开的，都能正确拆成一个个名字，并且自动去掉重复的名字。\n2. 不重复抽取：已经抽到过的同学自动显示在最下面的小标签里，本轮不会再重复抽到，旁边放一个「重置本轮名单」按钮。\n3. 抽完提醒：当全班都被抽完时不能报错或卡死，而是清楚提示「本轮已全员抽完」。",
        whyItWorks: "把现实中复制粘贴名单最常见的格式乱象提前告诉 AI，它写出来的程序才不会挑食报错。",
        pitfallTip: "容易踩的坑：如果只说“按行识别名字”，一旦老师从微信群粘贴了一整行逗号隔开的名字，所有人就会被当成一个长名字。"
      },
      {
        id: "pick_mod_2",
        name: "先快后慢的抽奖滚动与防连点锁",
        summary: "抽奖过程中名字先快后慢滚动定格，期间按钮变灰防止连续猛点",
        prompt: "让点名抽人更有电视抽奖的感觉：\n1. 点击「开始随机点名」后立刻把按钮锁定不能再点，等这轮抽出结果后再解锁，防止手快连点出好几个名字。\n2. 舞台中央的名字快速闪动，然后越跳越慢（大约跳 18 次后停下），最后定格在选中的同学名字上，变成金色并放大一点。",
        whyItWorks: "具体描述出“先快后慢跳 18 次停下 + 金色放大 + 期间锁定按钮”，动效节奏和稳定性一次到位。",
        pitfallTip: "容易踩的坑：动画还没停就允许继续点开始，界面会乱闪一通。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：做出最简单的随机抽人",
        prompt: "做个单网页点名器：输入一群人名字，点击按钮随机挑出一个大字显示出来。",
        outcome: "30 秒跑通基本功能。"
      },
      {
        round: 2,
        stage: "第 2 轮：兼容各种粘贴格式 + 不重复点名",
        prompt: "让输入框兼容换行、逗号和空格分隔的名单，加上「本轮不重复点名」、抽中记录标签和重置按钮，抽完后要友好提示。",
        outcome: "真正能拿到讲台大屏上给全班上课用的实用工具。"
      },
      {
        round: 3,
        stage: "第 3 轮：加上滚动悬念和防手抖锁",
        prompt: "抽人时名字先快后慢跳动 18 下再定格变成金色放大，跳动的时候把开始按钮暂时锁住不让连点。",
        outcome: "课堂氛围感直接拉满，而且怎么狂点都不会出毛病。"
      }
    ]
  },
  {
    id: "case_snake_iteration",
    track: "starter",
    badge: "零基础进阶 · 迭代秘诀",
    title: "《霓虹贪吃蛇》从一句话到手感超顺滑",
    subtitle: "学会 VibeCoding 的秘诀：别一次写几百字，先做能玩的第一版，再一轮轮加特效、修毛病",
    summary: "用大家最熟悉的贪吃蛇演示：为什么分 3 轮和 AI 对话改作品，比一口气提 10 个要求成功率高得多！",
    difficulty: "入门进阶 · 20 分钟复刻",
    roundsCount: 3,
    demoType: "html",
    demoLabel: "在沙盒中试玩 Demo",
    authorName: "系统预置 · 迭代心法",
    isSeed: true,
    tags: ["小游戏", "改 Bug", "顺滑手感", "分步迭代"],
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
  <div class="tips">已内置「输入缓冲记忆」，快速连按拐弯不会误触反向撞死</div>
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
        name: "转弯记忆小本本（解决快速拐弯撞死自己）",
        summary: "记下接下来最多 2 次按键方向，蛇在还没移动那一瞬间连续按两次也不会直接掉头",
        prompt: "修复贪吃蛇快按方向键会撞死自己的问题：\n1. 给蛇的方向控制加一个「按键排队小本本」，最多提前记下 2 个转弯方向，蛇每走一格按顺序取出一个来转。\n2. 每次新按键要和队列里最后一个方向比较，严禁直接 180 度掉头。\n3. 这样在极短时间内连按「上」再按「左」，蛇一定会先往上走一格再向左拐，绝对不会原地自杀。",
        whyItWorks: "不用专业词汇，只用“先记住两步按顺序转弯”就把一个经典游戏手感难题描述得明明白白。",
        pitfallTip: "容易踩的坑：很多人只写“不准直接反方向走”，但蛇还没来得及迈出这一步，连续按两次键照样会直接撞进自己肚子里。"
      },
      {
        id: "snk_mod_2",
        name: "按住加速、随分提速和吃食粒子特效",
        summary: "按住空格键变色冲刺 + 吃豆子溅出金色火花 + 兼顾触屏方向按钮",
        prompt: "把贪吃蛇的手感和打击感打磨得更好玩：\n1. 按住空格键进入加速状态，蛇身变成亮蓝色、爬行速度加快。\n2. 吃到黄色食物时，在食物位置炸开 10 颗慢慢消失的小金星特效；分数越高蛇爬得越快。\n3. 除了电脑上的方向键和 WASD，在画布下面再摆一排上下左右小按钮方便平板或鼠标点击，结束时按 R 或点按钮都能重开。",
        whyItWorks: "把“视觉变色 + 小星星特效 + 越吃越快 + 鼠标按键操作”一次性讲明白，作品立马高出普通作业一截。",
        pitfallTip: "容易踩的坑：做游戏忘记加“重开按钮”或只支持键盘，别人用平板/手机点开就没法玩了。"
      }
    ],
    timeline: [
      {
        round: 1,
        stage: "第 1 轮：先写出能玩的第一版",
        prompt: "用单个 HTML 网页做个 18×18 方格的贪吃蛇：用方向键控制上下左右，吃到黄色圆点变长加 10 分，撞墙或撞自己游戏结束。",
        outcome: "30 秒拿到能玩的初版小游戏。"
      },
      {
        round: 2,
        stage: "第 2 轮：发现手感毛病并追问修复",
        prompt: "我试玩发现一个毛病：蛇往右走时如果我快速连按「上」再按「左」，蛇会直接掉头撞死！请帮我加一个最多记 2 步转弯的按键队列，让它一步步转过去。",
        outcome: "亲手把游戏从“有点卡手”修成“丝滑顺手”。"
      },
      {
        round: 3,
        stage: "第 3 轮：加上特效和多种操作方式",
        prompt: "加上按住空格变蓝加速、吃食物炸开金色小火花、得分越高越快，并在画面下方放上触屏方向按钮和 R 键重开。",
        outcome: "完成一款界面好看、手机电脑都能玩的高分作品。"
      }
    ]
  }
];

module.exports = {
  SEED_VIBE_CASES
};
