/* 《脑力守护者：知识卡牌对决》100 关手绘风「开心消消乐」式大冒险配置
 * - 4 大手绘水彩篇章 × 每篇 25 关 = 共 100 关：
 *   1. 晨光书院村（1–25 关 · 1–2 年级低段）
 *   2. 墨香竹林渡（26–50 关 · 3–4 年级中段）
 *   3. 星辉古塔坡（51–75 关 · 5–6 年级高段）
 *   4. 云巅圣殿峰（76–100 关 · 7–9 年级初中王者）
 * - 内置 13 种学科抗性 / 免疫 / 学科特攻（弱点）词缀，深度考验卡组构筑与学科克制！
 * - 每通完一关自动回满血，每 5 关设有守关 Boss（首通赠送对应年级卡包）！
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  // 13 种关卡对手特质（学科免疫 / 学科特攻弱点 / 守关铁壁）
  const TRAITS = {
    none: {
      id: 'none', name: '常规试炼', shortBadge: '', icon: '⚔️',
      color: '#5c4938', bg: '#f2e6ce',
      immuneSubjects: [], weakSubjects: {}, nonWeakMult: 1,
      recommendDeck: null,
      desc: '三大学科伤害均正常生效（1.0×），自由发挥连招即可！'
    },
    weak_math: {
      id: 'weak_math', name: '数学特攻怪', shortBadge: '🎯数×1.8', icon: '📐',
      color: '#1e4f82', bg: '#d7e8fb',
      immuneSubjects: [], weakSubjects: { Math: 1.8 }, nonWeakMult: 1,
      recommendDeck: 'Math',
      desc: '该对手惧怕逻辑运算！使用【数学】卡牌攻击造成 1.8 倍巨额伤害！'
    },
    weak_chinese: {
      id: 'weak_chinese', name: '语文特攻怪', shortBadge: '🎯语×1.8', icon: '📜',
      color: '#8f2c1f', bg: '#f9ded7',
      immuneSubjects: [], weakSubjects: { Chinese: 1.8 }, nonWeakMult: 1,
      recommendDeck: 'Chinese',
      desc: '该对手畏惧诗词文脉！使用【语文】卡牌攻击造成 1.8 倍巨额伤害！'
    },
    weak_english: {
      id: 'weak_english', name: '英语特攻怪', shortBadge: '🎯英×1.8', icon: '🌍',
      color: '#256132', bg: '#d9f0dc',
      immuneSubjects: [], weakSubjects: { English: 1.8 }, nonWeakMult: 1,
      recommendDeck: 'English',
      desc: '该对手惧怕词汇熔炉！使用【英语】卡牌攻击造成 1.8 倍巨额伤害！'
    },
    immune_math: {
      id: 'immune_math', name: '数学免疫怪', shortBadge: '🚫免数', icon: '🛡️',
      color: '#2b4a70', bg: '#dce6f2',
      immuneSubjects: ['Math'], weakSubjects: {}, nonWeakMult: 1,
      recommendDeck: 'English',
      desc: '【数学免疫】所有数学攻击伤害变为 0！请切换【语文】或【英语】卡牌克制！'
    },
    immune_chinese: {
      id: 'immune_chinese', name: '语文免疫怪', shortBadge: '🚫免语', icon: '🛡️',
      color: '#823124', bg: '#f4dfd8',
      immuneSubjects: ['Chinese'], weakSubjects: {}, nonWeakMult: 1,
      recommendDeck: 'Math',
      desc: '【语文免疫】所有语文攻击伤害变为 0！请切换【数学】或【英语】卡牌克制！'
    },
    immune_english: {
      id: 'immune_english', name: '英语免疫怪', shortBadge: '🚫免英', icon: '🛡️',
      color: '#2d5c33', bg: '#deebd8',
      immuneSubjects: ['English'], weakSubjects: {}, nonWeakMult: 1,
      recommendDeck: 'Chinese',
      desc: '【英语免疫】所有英语攻击伤害变为 0！请切换【数学】或【语文】卡牌克制！'
    },
    immune_math_weak_en: {
      id: 'immune_math_weak_en', name: '免数·英特攻', shortBadge: '🚫数🎯英', icon: '🌍',
      color: '#1e5c3a', bg: '#d3f2df',
      immuneSubjects: ['Math'], weakSubjects: { English: 1.8 }, nonWeakMult: 1,
      recommendDeck: 'English',
      desc: '【数学免疫 + 英语弱点】数学攻击完全无效，改用【英语】卡牌轰出 1.8 倍爆发！'
    },
    immune_cn_weak_math: {
      id: 'immune_cn_weak_math', name: '免语·数特攻', shortBadge: '🚫语🎯数', icon: '📐',
      color: '#1e4b85', bg: '#d4e5fb',
      immuneSubjects: ['Chinese'], weakSubjects: { Math: 1.8 }, nonWeakMult: 1,
      recommendDeck: 'Math',
      desc: '【语文免疫 + 数学弱点】语文攻击完全无效，改用【数学】算子连击轰出 1.8 倍爆发！'
    },
    immune_en_weak_cn: {
      id: 'immune_en_weak_cn', name: '免英·语特攻', shortBadge: '🚫英🎯语', icon: '📜',
      color: '#912a1c', bg: '#fae0d6',
      immuneSubjects: ['English'], weakSubjects: { Chinese: 1.8 }, nonWeakMult: 1,
      recommendDeck: 'Chinese',
      desc: '【英语免疫 + 语文弱点】英语攻击完全无效，改用【语文】意境流轰出 1.8 倍爆发！'
    },
    boss_wall_math: {
      id: 'boss_wall_math', name: '算律铁壁 Boss', shortBadge: '👑数×2', icon: '👑',
      color: '#163f6e', bg: '#cfe2fa',
      immuneSubjects: [], weakSubjects: { Math: 2.0 }, nonWeakMult: 0.7,
      recommendDeck: 'Math',
      desc: '【守关 Boss 特质】非数学攻击减伤 30%；使用【数学】卡牌触发 2.0 倍破壁特攻！'
    },
    boss_wall_chinese: {
      id: 'boss_wall_chinese', name: '诗韵铁壁 Boss', shortBadge: '👑语×2', icon: '👑',
      color: '#7d2015', bg: '#fbd8ce',
      immuneSubjects: [], weakSubjects: { Chinese: 2.0 }, nonWeakMult: 0.7,
      recommendDeck: 'Chinese',
      desc: '【守关 Boss 特质】非语文攻击减伤 30%；使用【语文】卡牌触发 2.0 倍破壁特攻！'
    },
    boss_wall_english: {
      id: 'boss_wall_english', name: '词海铁壁 Boss', shortBadge: '👑英×2', icon: '👑',
      color: '#1e5429', bg: '#d2f0d6',
      immuneSubjects: [], weakSubjects: { English: 2.0 }, nonWeakMult: 0.7,
      recommendDeck: 'English',
      desc: '【守关 Boss 特质】非英语攻击减伤 30%；使用【英语】卡牌触发 2.0 倍破壁特攻！'
    }
  };

  // 按 4 张实绘水彩篇章地图的道路走势精确标定的 25 关舒展 S 型坐标（y: 95% -> 14%，每关间距充足零遮挡）
  const CHAPTER_PATHS = {
    ch1: [
      [58, 95.0], [43, 91.5], [30, 87.5], [27, 82.8], [37, 78.2],
      [52, 74.2], [67, 70.0], [72, 65.2], [60, 61.0], [45, 57.4],
      [32, 53.6], [28, 49.0], [39, 44.8], [54, 41.2], [65, 37.2],
      [58, 32.8], [43, 29.6], [29, 26.6], [34, 22.0], [48, 20.6],
      [63, 22.4], [74, 19.2], [66, 15.0], [50, 14.2], [63, 10.6]
    ],
    ch2: [
      [38, 95.2], [54, 91.6], [69, 87.8], [73, 83.0], [61, 78.6],
      [46, 75.0], [31, 71.2], [24, 66.4], [33, 61.8], [48, 58.0],
      [63, 54.0], [70, 49.4], [60, 45.0], [45, 41.6], [31, 38.0],
      [27, 33.4], [39, 29.6], [54, 26.8], [69, 23.8], [62, 19.6],
      [47, 17.6], [35, 14.6], [49, 12.6], [64, 13.6], [66, 9.6]
    ],
    ch3: [
      [36, 95.2], [52, 91.8], [68, 88.0], [74, 83.2], [63, 78.8],
      [48, 75.2], [33, 71.4], [24, 66.6], [32, 62.0], [47, 58.2],
      [63, 54.4], [73, 49.6], [64, 45.2], [49, 41.8], [34, 38.4],
      [25, 33.8], [36, 30.0], [51, 27.2], [67, 24.4], [60, 20.0],
      [45, 17.8], [35, 14.4], [49, 12.4], [64, 14.2], [65, 10.0]
    ],
    ch4: [
      [38, 95.0], [54, 91.4], [69, 87.4], [71, 82.6], [58, 78.2],
      [44, 74.0], [38, 69.2], [49, 64.6], [64, 60.6], [72, 55.8],
      [61, 51.2], [46, 47.6], [32, 43.8], [30, 39.0], [43, 35.4],
      [59, 32.4], [70, 28.4], [58, 24.8], [43, 22.8], [33, 18.8],
      [47, 16.6], [62, 18.2], [71, 14.6], [55, 12.6], [60, 9.2]
    ]
  };

  const CHAPTERS = [
    {
      id: 'ch1', index: 1, grade: 'g12', startStage: 1, endStage: 25,
      name: '晨光书院村', subtitle: '小学低段（1-2 年级）· 第 1–25 关',
      badge: '🌱', accent: '#366f42', mapImg: 'assets/map_ch1_village.jpg',
      rewardPackId: 'pack_g12',
      gradePool: ['g12'], bossGradePool: ['g12', 'g34']
    },
    {
      id: 'ch2', index: 2, grade: 'g34', startStage: 26, endStage: 50,
      name: '墨香竹林渡', subtitle: '小学中段（3-4 年级）· 第 26–50 关',
      badge: '📘', accent: '#2b5d8a', mapImg: 'assets/map_ch2_bamboo.jpg',
      rewardPackId: 'pack_g34',
      gradePool: ['g12', 'g34'], bossGradePool: ['g34', 'g56']
    },
    {
      id: 'ch3', index: 3, grade: 'g56', startStage: 51, endStage: 75,
      name: '星辉古塔坡', subtitle: '小学高段（5-6 年级）· 第 51–75 关',
      badge: '🔮', accent: '#683a8c', mapImg: 'assets/map_ch3_tower.jpg',
      rewardPackId: 'pack_g56',
      gradePool: ['g34', 'g56'], bossGradePool: ['g56', 'g79']
    },
    {
      id: 'ch4', index: 4, grade: 'g79', startStage: 76, endStage: 100,
      name: '云巅圣殿峰', subtitle: '初中王者（7-9 年级）· 第 76–100 关',
      badge: '⚡', accent: '#9c4119', mapImg: 'assets/map_ch4_summit.jpg',
      rewardPackId: 'pack_g79',
      gradePool: ['g56', 'g79'], bossGradePool: ['g56', 'g79']
    }
  ];

  // 每篇 25 关内的特质节奏编排（前段引导 -> 学科特攻 -> 单科免疫 -> 复合免疫+特攻 -> 守关 Boss 铁壁）
  const TRAIT_PATTERNS = {
    ch1: [
      'none', 'none', 'weak_math', 'weak_english', 'weak_chinese',
      'none', 'weak_english', 'immune_math', 'weak_math', 'boss_wall_english',
      'none', 'immune_chinese', 'weak_chinese', 'immune_english', 'boss_wall_math',
      'weak_english', 'immune_math', 'weak_math', 'immune_chinese', 'boss_wall_chinese',
      'immune_english', 'immune_math_weak_en', 'immune_cn_weak_math', 'immune_en_weak_cn', 'boss_wall_english'
    ],
    ch2: [
      'none', 'weak_english', 'immune_math', 'weak_chinese', 'boss_wall_math',
      'weak_math', 'immune_chinese', 'weak_english', 'immune_english', 'boss_wall_english',
      'immune_math_weak_en', 'none', 'immune_cn_weak_math', 'weak_chinese', 'boss_wall_chinese',
      'immune_en_weak_cn', 'weak_english', 'immune_math', 'immune_chinese', 'boss_wall_math',
      'immune_english', 'immune_math_weak_en', 'immune_cn_weak_math', 'immune_en_weak_cn', 'boss_wall_chinese'
    ],
    ch3: [
      'weak_math', 'immune_chinese', 'weak_english', 'immune_math_weak_en', 'boss_wall_english',
      'immune_english', 'weak_chinese', 'immune_cn_weak_math', 'weak_math', 'boss_wall_math',
      'immune_en_weak_cn', 'immune_math', 'weak_english', 'immune_math_weak_en', 'boss_wall_chinese',
      'immune_chinese', 'immune_cn_weak_math', 'weak_chinese', 'immune_en_weak_cn', 'boss_wall_english',
      'immune_math_weak_en', 'immune_cn_weak_math', 'immune_en_weak_cn', 'weak_math', 'boss_wall_math'
    ],
    ch4: [
      'weak_english', 'immune_math_weak_en', 'immune_cn_weak_math', 'immune_en_weak_cn', 'boss_wall_english',
      'immune_math', 'weak_chinese', 'immune_math_weak_en', 'immune_chinese', 'boss_wall_math',
      'immune_cn_weak_math', 'immune_english', 'weak_english', 'immune_en_weak_cn', 'boss_wall_chinese',
      'immune_math_weak_en', 'weak_math', 'immune_cn_weak_math', 'immune_en_weak_cn', 'boss_wall_english',
      'immune_math_weak_en', 'immune_cn_weak_math', 'immune_en_weak_cn', 'boss_wall_chinese', 'boss_wall_math'
    ]
  };

  const ENEMY_ROSTER = [
    { charId: 'boy_tech', names: ['齿轮见习生', '算阵学徒', '矩阵观测员', '逻辑架构师'] },
    { charId: 'girl_healer', names: ['墨韵书童', '竹林吟客', '丹青词宗', '古卷圣手'] },
    { charId: 'boy_quill', names: ['词汇巡游者', '音标拾光客', '词海摆渡人', '语法大祭司'] },
    { charId: 'boy_summoner', names: ['算子召唤徒', '方程秘术师', '星盘推演者', '奥数大贤者'] },
    { charId: 'girl_knight', names: ['尺剑卫士', '墨锋剑客', '星辉骑士', '云巅守剑人'] },
    { charId: 'girl_witch', names: ['萌芽小魔女', '露珠词巫', '星杖秘巫', '圣殿大魔女'] }
  ];

  const BOSS_TITLES = [
    // Ch 1 bosses (5, 10, 15, 20, 25)
    ['风车算术守卫', '晨曦词汇大队长', '溪桥诗韵执事', '红瓦书屋院长', '晨光书院·错题影魔'],
    // Ch 2 bosses (30, 35, 40, 45, 50)
    ['荷塘渡口算师', '岭南竹林词客', '石灯古韵掌院', '墨香桥头大儒', '墨香竹林·暗影书妖'],
    // Ch 3 bosses (55, 60, 65, 70, 75)
    ['星灯炼金词使', '石桥方程统领', '暮色古塔诗宗', '星盘时态大祭司', '星辉古塔·错题领主'],
    // Ch 4 bosses (80, 85, 90, 95, 100)
    ['云梯词海守将', '浮岛奥数大贤', '千古绝唱剑尊', '岭南学宫大宗师', '云巅圣殿·终极错题魔王']
  ];

  const STAGES = [];
  const STAGES_BY_ID = {};

  CHAPTERS.forEach((ch, chIdx) => {
    const coords = CHAPTER_PATHS[ch.id];
    const traits = TRAIT_PATTERNS[ch.id];
    for (let localIdx = 0; localIdx < 25; localIdx += 1) {
      const stageId = ch.startStage + localIdx;
      const localNum = localIdx + 1;
      const isBoss = localNum % 5 === 0;
      const isChapterBoss = localNum === 25;
      const traitId = traits[localIdx] || 'none';
      const trait = TRAITS[traitId] || TRAITS.none;

      // 平滑递增敌方血量：Ch1(75->150) / Ch2(110->195) / Ch3(145->240) / Ch4(180->300)
      const baseHp = 75 + chIdx * 35 + Math.round(localIdx * 2.4);
      const enemyHp = isChapterBoss ? baseHp + 45 : (isBoss ? baseHp + 24 : baseHp);

      // AI 答题正确率、施法窗口与渐进式反打机制按关卡平滑递增
      const baseAcc1 = Math.min(0.92, 0.56 + chIdx * 0.09 + localIdx * 0.004);
      const baseAcc2 = Math.min(0.86, 0.48 + chIdx * 0.09 + localIdx * 0.004);
      const baseAcc3 = Math.min(0.80, 0.40 + chIdx * 0.09 + localIdx * 0.004);
      // NPC 自身施法做题耗时（给玩家留出充分的读题与实时反打窗口，越往后越快）
      const thinkMs = Math.max(3600, 7400 - chIdx * 950 - localIdx * 38);

      // PvE 渐进式 NPC 反打难度曲线：
      // - 第 1~15 关：0% 反打（仅允许玩家反打 NPC，新手安心体验）
      // - 第 16~25 关：极低概率 5%~12%（缓慢读题热身）
      // - 第 26~50 关（第2章）：15%~36%
      // - 第 51~75 关（第3章）：36%~59%
      // - 第 76~100 关（第4章）：58%~85%
      let npcCounterChance = 0;
      if (stageId <= 15) {
        npcCounterChance = 0;
      } else if (stageId <= 25) {
        npcCounterChance = Number((0.05 + (stageId - 16) * 0.008).toFixed(3));
      } else if (chIdx === 1) {
        npcCounterChance = Number(Math.min(0.36, 0.15 + localIdx * 0.007 + (isBoss ? 0.04 : 0)).toFixed(3));
      } else if (chIdx === 2) {
        npcCounterChance = Number(Math.min(0.60, 0.36 + localIdx * 0.008 + (isBoss ? 0.04 : 0)).toFixed(3));
      } else {
        npcCounterChance = Number(Math.min(0.85, 0.58 + localIdx * 0.01 + (isBoss ? 0.04 : 0)).toFixed(3));
      }
      const npcCounterAcc = Number(Math.min(0.88, 0.52 + chIdx * 0.10 + localIdx * 0.004).toFixed(3));
      const npcCounterMs = Math.max(4600, 14000 - chIdx * 2350 - localIdx * 75);
      const counterTierLabel = npcCounterChance <= 0
        ? '🛡️ 不会反打'
        : (npcCounterChance < 0.15
          ? `⚡ 偶尔反打 (${Math.round(npcCounterChance * 100)}%)`
          : (npcCounterChance < 0.38
            ? `⚡ 警戒反打 (${Math.round(npcCounterChance * 100)}%)`
            : (npcCounterChance < 0.62
              ? `🔥 积极反打 (${Math.round(npcCounterChance * 100)}%)`
              : `💀 极速反打 (${Math.round(npcCounterChance * 100)}%)`)));

      const bossSlot = Math.floor(localIdx / 5);
      const rosterEntry = ENEMY_ROSTER[(stageId - 1) % ENEMY_ROSTER.length];
      const enemyCharId = isChapterBoss ? 'shadow_boss' : (isBoss && bossSlot % 2 === 1 ? 'shadow_boss' : rosterEntry.charId);
      const enemyName = isBoss
        ? (BOSS_TITLES[chIdx][bossSlot] || `第${stageId}关守关 Boss`)
        : `${rosterEntry.names[chIdx]}·${localNum}阶`;

      const firstClearCoins = (isChapterBoss ? 220 : (isBoss ? 140 : 65)) + chIdx * 25 + localNum * 2;
      const repeatCoins = (isBoss ? 75 : 42) + chIdx * 10;

      const stageObj = {
        id: stageId,
        chapterId: ch.id,
        chapterIndex: ch.index,
        chapterName: ch.name,
        localNum,
        grade: ch.grade,
        x: coords[localIdx][0],
        y: coords[localIdx][1],
        isBoss,
        isChapterBoss,
        enemyCharId,
        enemyName,
        enemyHp,
        traitId,
        trait,
        counterTierLabel,
        aiPreset: {
          id: `campaign_${stageId}`,
          name: enemyName,
          charId: enemyCharId,
          maxHp: enemyHp,
          thinkMs,
          gradePool: isBoss ? ch.bossGradePool : ch.gradePool,
          accuracyByDiff: { 1: baseAcc1, 2: baseAcc2, 3: baseAcc3 },
          npcCounterChance,
          npcCounterAcc,
          npcCounterMs,
          interruptAcc: npcCounterAcc,
          interruptMs: npcCounterMs
        },
        firstClearCoins,
        repeatCoins,
        firstClearPackId: isBoss ? ch.rewardPackId : null
      };
      STAGES.push(stageObj);
      STAGES_BY_ID[stageId] = stageObj;
    }
  });

  function getStage(id) {
    return STAGES_BY_ID[Number(id)] || null;
  }

  function getChapter(chId) {
    return CHAPTERS.find((c) => c.id === chId) || CHAPTERS[0];
  }

  function getChapterStages(chId) {
    return STAGES.filter((s) => s.chapterId === chId);
  }

  function evaluateDeckForStage(deckIds, stage) {
    const DATA = KD.DATA;
    if (!stage || !stage.trait || !DATA) return { immuneCount: 0, weakCount: 0, totalAttack: 0, warning: '', praise: '' };
    const trait = stage.trait;
    let immuneCount = 0;
    let weakCount = 0;
    let totalAttack = 0;
    (deckIds || []).forEach((cid) => {
      const c = DATA.CARDS[cid];
      if (!c) return;
      const isDef = DATA.isDefensiveCard(c);
      if (!isDef) {
        totalAttack += 1;
        if (trait.immuneSubjects.includes(c.subject)) immuneCount += 1;
        if (trait.weakSubjects[c.subject] && trait.weakSubjects[c.subject] > 1) weakCount += 1;
      }
    });
    let warning = '';
    let praise = '';
    if (immuneCount >= 6) {
      warning = `注意！当前卡组有 ${immuneCount} 张攻击牌会被本关对手免疫（0 伤害），建议点击「编辑我的卡组」换上克制学科卡牌！`;
    } else if (immuneCount > 0) {
      warning = `提示：当前卡组有 ${immuneCount} 张攻击牌受本关免疫限制，请注意保留克制学科牌输出。`;
    }
    if (weakCount >= 5) {
      praise = `✨ 绝佳克制！你的卡组拥有 ${weakCount} 张特攻学科牌，将触发高额倍率暴击！`;
    }
    return { immuneCount, weakCount, totalAttack, warning, praise };
  }

  KD.Campaign = {
    TOTAL_STAGES: STAGES.length,
    TRAITS,
    CHAPTERS,
    STAGES,
    getStage,
    getChapter,
    getChapterStages,
    evaluateDeckForStage
  };
})();
