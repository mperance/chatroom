/* ============================================================================
   深渊尖塔 (Spire of the Abyss) — Core Game Data Registry
   Cards (36), Relics (8), Potions (5), Heroes (2), Enemies (7), Events (6)
   ============================================================================ */
(function (root) {
root.Spire = root.Spire || {};

root.Spire.DATA = (function () {
  const HEROES = {
    warrior: {
      id: 'warrior',
      name: '猩红铁卫',
      title: '战士 · WARRIOR',
      subtitle: '以血肉铸铁壁，以怒火焚尖塔',
      color: '#e84118',
      accent: '#f39c12',
      maxHp: 80,
      energy: 3,
      sprite: 'assets/chars/hero_warrior.png',
      avatar: 'assets/mp/avatar_warrior.png',
      starterRelic: 'burning_blood',
      starterDeck: [
        'w_strike', 'w_strike', 'w_strike', 'w_strike', 'w_strike',
        'w_defend', 'w_defend', 'w_defend', 'w_defend',
        'w_heavy_bash'
      ],
      tags: ['力量叠加', '高额格挡', '血怒爆发']
    },
    hunter: {
      id: 'hunter',
      name: '暗影游侠',
      title: '猎人 · HUNTER',
      subtitle: '隐于毒雾暗影，瞬息千刃夺命',
      color: '#2ecc71',
      accent: '#9b59b6',
      maxHp: 70,
      energy: 3,
      sprite: 'assets/chars/hero_hunter.png',
      avatar: 'assets/mp/avatar_hunter.png',
      starterRelic: 'snake_ring',
      starterDeck: [
        'h_strike', 'h_strike', 'h_strike', 'h_strike',
        'h_defend', 'h_defend', 'h_defend', 'h_defend',
        'h_poison_dart',
        'h_cloak_shadows'
      ],
      tags: ['剧毒叠层', '飞刃连击', '敏捷过牌']
    },
    warlock: {
      id: 'warlock',
      name: '冥火术士',
      title: '术士 · WARLOCK',
      subtitle: '操纵虚空魔能，全队充能与毁灭群伤',
      color: '#a855f7',
      accent: '#c084fc',
      maxHp: 68,
      energy: 3,
      sprite: 'assets/chars/hero_warlock.png',
      avatar: 'assets/mp/avatar_warlock.png',
      starterRelic: 'spirit_lantern',
      starterDeck: [
        'm_bolt', 'm_bolt', 'm_bolt', 'm_bolt',
        'm_ward', 'm_ward', 'm_ward', 'm_ward',
        'm_mana_tide',
        'm_void_blast'
      ],
      tags: ['虚空群伤', '队友回能', '灵魂虹吸']
    },
    paladin: {
      id: 'paladin',
      name: '圣契骑士',
      title: '圣骑士 · PALADIN',
      subtitle: '举圣盾佑全队，神圣疗愈与光明裁决',
      color: '#f5b942',
      accent: '#fde047',
      maxHp: 86,
      energy: 3,
      sprite: 'assets/chars/hero_paladin.png',
      avatar: 'assets/mp/avatar_paladin.png',
      starterRelic: 'anchor',
      starterDeck: [
        'p_smite', 'p_smite', 'p_smite', 'p_smite',
        'p_guard', 'p_guard', 'p_guard', 'p_guard',
        'p_aegis_all',
        'p_divine_prayer'
      ],
      tags: ['全队护盾', '圣光疗愈', '誓约增益']
    }
  };

  const EMOTES = [
    { id: 'thumbsup', label: '干得漂亮！', icon: 'assets/mp/emote_thumbsup.png' },
    { id: 'shock',    label: '离谱！！',   icon: 'assets/mp/emote_shock.png' },
    { id: 'cry',      label: '救救我！',   icon: 'assets/mp/emote_cry.png' },
    { id: 'think',    label: '让我想想…',  icon: 'assets/mp/emote_think.png' },
    { id: 'taunt',    label: '就这？',     icon: 'assets/mp/emote_taunt.png' },
    { id: 'fire',     label: '冲呀！！',   icon: 'assets/mp/emote_fire.png' }
  ];

  // Helper to resolve frame image by card metadata
  function getCardFrame(card) {
    if (card.type === 'curse' || card.type === 'status') return 'assets/ui/frame_curse.png?v=2';
    if (card.rarity === 'rare') return 'assets/ui/frame_gold.png';
    if (card.rarity === 'uncommon') return 'assets/ui/frame_rare.png?v=2';
    if (card.hero === 'warrior') return 'assets/ui/frame_warrior.png';
    if (card.hero === 'hunter') return 'assets/ui/frame_hunter.png';
    if (card.hero === 'warlock') return 'assets/ui/frame_curse.png?v=2';
    if (card.hero === 'paladin') return 'assets/ui/frame_gold.png';
    return 'assets/ui/frame_common.png?v=2';
  }

  const CARDS = {
    // ================= WARRIOR CARDS (16) =================
    w_strike: {
      id: 'w_strike', hero: 'warrior', name: '打击', type: 'attack', rarity: 'basic',
      cost: 1, target: 'enemy', art: 'assets/cards/strike.jpg', vfx: 'slash_red', sfx: 'slash',
      damage: 6,
      upgrade: { damage: 9 },
      desc: (c) => `造成 !D! 点伤害。`
    },
    w_defend: {
      id: 'w_defend', hero: 'warrior', name: '防御', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/defend.jpg', vfx: 'shield', sfx: 'shield',
      block: 5,
      upgrade: { block: 8 },
      desc: (c) => `获得 !B! 点格挡。`
    },
    w_heavy_bash: {
      id: 'w_heavy_bash', hero: 'warrior', name: '重锤猛击', type: 'attack', rarity: 'basic',
      cost: 2, target: 'enemy', art: 'assets/cards/heavy_bash.jpg', vfx: 'fire_slash', sfx: 'heavy_hit',
      damage: 9, vulnerable: 2,
      upgrade: { damage: 12, vulnerable: 3 },
      desc: (c) => `造成 !D! 点伤害。给予 ${c.vulnerable} 层易伤。`
    },
    w_ironclad_will: {
      id: 'w_ironclad_will', hero: 'warrior', name: '铁壁意志', type: 'skill', rarity: 'common',
      cost: 1, target: 'self', art: 'assets/cards/ironclad_will.jpg', vfx: 'shield', sfx: 'shield',
      block: 8, draw: 1,
      upgrade: { block: 11, draw: 1 },
      desc: (c) => `获得 !B! 点格挡。抽 ${c.draw} 张牌。`
    },
    w_battle_cry: {
      id: 'w_battle_cry', hero: 'warrior', name: '狂战怒吼', type: 'skill', rarity: 'common',
      cost: 1, target: 'self', art: 'assets/cards/battle_cry.jpg', vfx: 'aura_gold', sfx: 'buff',
      strength: 2, draw: 1,
      upgrade: { strength: 3, draw: 1 },
      desc: (c) => `获得 ${c.strength} 点力量。抽 ${c.draw} 张牌。`
    },
    w_whirlwind: {
      id: 'w_whirlwind', hero: 'warrior', name: '烈焰旋风', type: 'attack', rarity: 'common',
      cost: 1, target: 'all', art: 'assets/cards/whirlwind.jpg', vfx: 'fire_slash', sfx: 'fire',
      damage: 8,
      upgrade: { damage: 12 },
      desc: (c) => `对所有敌人造成 !D! 点伤害。`
    },
    w_shield_bash: {
      id: 'w_shield_bash', hero: 'warrior', name: '盾牌猛击', type: 'attack', rarity: 'common',
      cost: 1, target: 'enemy', art: 'assets/cards/shield_bash.jpg', vfx: 'slash_red', sfx: 'heavy_hit',
      damage: 4, block: 5, damageEqualsBlock: true,
      upgrade: { damage: 7, block: 7 },
      desc: (c) => `获得 !B! 点格挡，随后造成等同于「!D! + 当前格挡」的伤害。`
    },
    w_twin_cleave: {
      id: 'w_twin_cleave', hero: 'warrior', name: '猩红连斩', type: 'attack', rarity: 'common',
      cost: 1, target: 'enemy', art: 'assets/cards/strike.jpg', vfx: 'crimson_slash', sfx: 'slash',
      damage: 5, hits: 2,
      upgrade: { damage: 7, hits: 2 },
      desc: (c) => `连续造成 !D! 点伤害 ${c.hits} 次。`
    },
    w_blood_frenzy: {
      id: 'w_blood_frenzy', hero: 'warrior', name: '血怒狂热', type: 'skill', rarity: 'uncommon',
      cost: 0, target: 'self', art: 'assets/cards/blood_frenzy.jpg', vfx: 'crimson_slash', sfx: 'buff',
      hpLoss: 3, gainEnergy: 2, draw: 2, exhaust: true,
      upgrade: { hpLoss: 2, gainEnergy: 2, draw: 3 },
      desc: (c) => `失去 ${c.hpLoss} 点生命，获得 ${c.gainEnergy} 点能量并抽 ${c.draw} 张牌。消耗。`
    },
    w_flame_barrier: {
      id: 'w_flame_barrier', hero: 'warrior', name: '烈焰壁垒', type: 'skill', rarity: 'uncommon',
      cost: 2, target: 'self', art: 'assets/cards/flame_barrier.jpg', vfx: 'shield', sfx: 'fire',
      block: 12, flameBarrier: 5,
      upgrade: { block: 16, flameBarrier: 7 },
      desc: (c) => `获得 !B! 点格挡。本回合每次受到攻击时反弹 ${c.flameBarrier} 点火焰伤害。`
    },
    w_intimidate: {
      id: 'w_intimidate', hero: 'warrior', name: '铁血威慑', type: 'skill', rarity: 'uncommon',
      cost: 1, target: 'all', art: 'assets/cards/battle_cry.jpg', vfx: 'aura_gold', sfx: 'debuff',
      weak: 2, vulnerable: 1,
      upgrade: { weak: 3, vulnerable: 2 },
      desc: (c) => `给予所有敌人 ${c.weak} 层虚弱与 ${c.vulnerable} 层易伤。`
    },
    w_blood_pact: {
      id: 'w_blood_pact', hero: 'warrior', name: '血祭契约', type: 'attack', rarity: 'uncommon',
      cost: 1, target: 'enemy', art: 'assets/cards/dark_vortex.jpg', vfx: 'crimson_slash', sfx: 'heavy_hit',
      hpLoss: 2, damage: 14, heal: 4,
      upgrade: { hpLoss: 2, damage: 19, heal: 6 },
      desc: (c) => `失去 ${c.hpLoss} 点生命，造成 !D! 点伤害并回复 ${c.heal} 点生命。`
    },
    w_heavy_blade: {
      id: 'w_heavy_blade', hero: 'warrior', name: '狂战重击', type: 'attack', rarity: 'uncommon',
      cost: 2, target: 'enemy', art: 'assets/cards/heavy_bash.jpg', vfx: 'fire_slash', sfx: 'heavy_hit',
      damage: 14, strMult: 3,
      upgrade: { damage: 16, strMult: 5 },
      desc: (c) => `造成 !D! 点伤害。力量在本牌上的加成提升至 ${c.strMult} 倍。`
    },
    w_execute: {
      id: 'w_execute', hero: 'warrior', name: '处决之斧', type: 'attack', rarity: 'rare',
      cost: 2, target: 'enemy', art: 'assets/cards/execute.jpg', vfx: 'crimson_slash', sfx: 'heavy_hit',
      damage: 18, executeDouble: true,
      upgrade: { damage: 24 },
      desc: (c) => `造成 !D! 点伤害。若目标生命低于 50%，伤害翻倍！`
    },
    w_fortify: {
      id: 'w_fortify', hero: 'warrior', name: '坚不可摧', type: 'skill', rarity: 'rare',
      cost: 2, target: 'self', art: 'assets/cards/fortify.jpg', vfx: 'shield', sfx: 'shield',
      block: 26, exhaust: true,
      upgrade: { block: 36 },
      desc: (c) => `获得 !B! 点格挡。消耗。`
    },
    w_demon_form: {
      id: 'w_demon_form', hero: 'warrior', name: '恶魔形态', type: 'power', rarity: 'rare',
      cost: 3, target: 'self', art: 'assets/cards/demon_form.jpg', vfx: 'aura_gold', sfx: 'power',
      demonForm: 2,
      upgrade: { cost: 2, demonForm: 3 },
      desc: (c) => `能力：每回合开始时获得 ${c.demonForm} 点力量。`
    },

    // ================= HUNTER CARDS (17) =================
    h_strike: {
      id: 'h_strike', hero: 'hunter', name: '暗影打击', type: 'attack', rarity: 'basic',
      cost: 1, target: 'enemy', art: 'assets/cards/strike.jpg', vfx: 'slash_crit', sfx: 'slash',
      damage: 6,
      upgrade: { damage: 9 },
      desc: (c) => `造成 !D! 点伤害。`
    },
    h_defend: {
      id: 'h_defend', hero: 'hunter', name: '灵巧闪避', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/defend.jpg', vfx: 'shield', sfx: 'shield',
      block: 5,
      upgrade: { block: 8 },
      desc: (c) => `获得 !B! 点格挡。`
    },
    h_poison_dart: {
      id: 'h_poison_dart', hero: 'hunter', name: '剧毒飞镖', type: 'attack', rarity: 'basic',
      cost: 1, target: 'enemy', art: 'assets/cards/poison_dart.jpg', vfx: 'poison_splash', sfx: 'poison',
      damage: 4, poison: 3,
      upgrade: { damage: 6, poison: 4 },
      desc: (c) => `造成 !D! 点伤害，给予 ${c.poison} 层中毒。`
    },
    h_cloak_shadows: {
      id: 'h_cloak_shadows', hero: 'hunter', name: '暗影斗篷', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/cloak_of_shadows.jpg', vfx: 'shadow_burst', sfx: 'shadow',
      block: 6, draw: 1,
      upgrade: { block: 9, draw: 1 },
      desc: (c) => `获得 !B! 点格挡。抽 ${c.draw} 张牌。`
    },
    h_blade_dance: {
      id: 'h_blade_dance', hero: 'hunter', name: '刀锋之舞', type: 'skill', rarity: 'common',
      cost: 1, target: 'self', art: 'assets/cards/blade_dance.jpg', vfx: 'slash_crit', sfx: 'crit_hit',
      addShivs: 3,
      upgrade: { addShivs: 4 },
      desc: (c) => `将 ${c.addShivs} 张 0 费「飞刃」加入手牌。`
    },
    h_shiv: {
      id: 'h_shiv', hero: 'hunter', name: '飞刃', type: 'attack', rarity: 'token',
      cost: 0, target: 'enemy', art: 'assets/cards/eviscerate.jpg', vfx: 'slash_crit', sfx: 'crit_hit',
      damage: 4, exhaust: true,
      upgrade: { damage: 6 },
      desc: (c) => `造成 !D! 点伤害。消耗。`
    },
    h_piercing_shot: {
      id: 'h_piercing_shot', hero: 'hunter', name: '穿刺射击', type: 'attack', rarity: 'common',
      cost: 1, target: 'enemy', art: 'assets/cards/piercing_shot.jpg', vfx: 'slash_crit', sfx: 'crit_hit',
      damage: 9, pierceBlock: true, weak: 1,
      upgrade: { damage: 13, weak: 2 },
      desc: (c) => `无视格挡造成 !D! 点伤害，给予 ${c.weak} 层虚弱。`
    },
    h_poison_vial: {
      id: 'h_poison_vial', hero: 'hunter', name: '致命毒药', type: 'skill', rarity: 'common',
      cost: 1, target: 'enemy', art: 'assets/cards/poison_vial.jpg', vfx: 'poison_splash', sfx: 'poison',
      poison: 5,
      upgrade: { poison: 7 },
      desc: (c) => `给予目标 ${c.poison} 层中毒。`
    },
    h_backflip: {
      id: 'h_backflip', hero: 'hunter', name: '暗影空翻', type: 'skill', rarity: 'common',
      cost: 1, target: 'self', art: 'assets/cards/backflip.jpg', vfx: 'shadow_burst', sfx: 'shadow',
      block: 5, draw: 2,
      upgrade: { block: 8, draw: 2 },
      desc: (c) => `获得 !B! 点格挡，抽 ${c.draw} 张牌。`
    },
    h_crippling_cloud: {
      id: 'h_crippling_cloud', hero: 'hunter', name: '致残毒云', type: 'skill', rarity: 'uncommon',
      cost: 2, target: 'all', art: 'assets/cards/crippling_cloud.jpg', vfx: 'poison_splash', sfx: 'poison',
      poison: 5, weak: 2, exhaust: true,
      upgrade: { poison: 8, weak: 2 },
      desc: (c) => `给予所有敌人 ${c.poison} 层中毒与 ${c.weak} 层虚弱。消耗。`
    },
    h_eviscerate: {
      id: 'h_eviscerate', hero: 'hunter', name: '剔骨终结', type: 'attack', rarity: 'uncommon',
      cost: 1, target: 'enemy', art: 'assets/cards/eviscerate.jpg', vfx: 'slash_crit', sfx: 'crit_hit',
      damage: 6, finisher: true,
      upgrade: { damage: 8 },
      desc: (c) => `本回合每打出过 1 张攻击牌，造成 1 次 !D! 点伤害。`
    },
    h_shadow_step: {
      id: 'h_shadow_step', hero: 'hunter', name: '幽影步', type: 'skill', rarity: 'uncommon',
      cost: 1, target: 'self', art: 'assets/cards/shadow_step.jpg', vfx: 'shadow_burst', sfx: 'shadow',
      block: 8, blur: 1, nextTurnEnergy: 1,
      upgrade: { block: 12, blur: 1, nextTurnEnergy: 1 },
      desc: (c) => `获得 !B! 点格挡。下回合保留格挡并额外获得 1 点能量。`
    },
    h_noxious_fumes: {
      id: 'h_noxious_fumes', hero: 'hunter', name: '剧毒瘴气', type: 'power', rarity: 'uncommon',
      cost: 1, target: 'self', art: 'assets/cards/noxious_fumes.jpg', vfx: 'aura_green', sfx: 'power',
      noxiousFumes: 2,
      upgrade: { noxiousFumes: 3 },
      desc: (c) => `能力：每回合开始时给予所有敌人 ${c.noxiousFumes} 层中毒。`
    },
    h_footwork: {
      id: 'h_footwork', hero: 'hunter', name: '疾风步法', type: 'power', rarity: 'uncommon',
      cost: 1, target: 'self', art: 'assets/cards/backflip.jpg', vfx: 'aura_blue', sfx: 'power',
      dexterity: 2,
      upgrade: { dexterity: 3 },
      desc: (c) => `能力：获得 ${c.dexterity} 点敏捷。`
    },
    h_catalyst: {
      id: 'h_catalyst', hero: 'hunter', name: '剧毒催化', type: 'skill', rarity: 'rare',
      cost: 1, target: 'enemy', art: 'assets/cards/catalyst.jpg', vfx: 'poison_splash', sfx: 'poison',
      poisonMult: 2, exhaust: true,
      upgrade: { poisonMult: 3 },
      desc: (c) => `使目标敌人的中毒层数翻 ${c.poisonMult} 倍！消耗。`
    },
    h_nightmare_barrage: {
      id: 'h_nightmare_barrage', hero: 'hunter', name: '暗影绝杀', type: 'attack', rarity: 'rare',
      cost: 2, target: 'all', art: 'assets/cards/dark_vortex.jpg', vfx: 'shadow_burst', sfx: 'shadow',
      damage: 12, poison: 3, draw: 1,
      upgrade: { damage: 16, poison: 5, draw: 1 },
      desc: (c) => `对所有敌人造成 !D! 点伤害并给予 ${c.poison} 层中毒，抽 1 张牌。`
    },
    h_adrenaline: {
      id: 'h_adrenaline', hero: 'hunter', name: '肾上腺素', type: 'skill', rarity: 'rare',
      cost: 0, target: 'self', art: 'assets/cards/shadow_step.jpg', vfx: 'aura_blue', sfx: 'buff',
      gainEnergy: 1, draw: 2, exhaust: true,
      upgrade: { gainEnergy: 2, draw: 2 },
      desc: (c) => `获得 ${c.gainEnergy} 点能量，抽 ${c.draw} 张牌。消耗。`
    },

    // ================= WARLOCK CARDS (10) =================
    m_bolt: {
      id: 'm_bolt', hero: 'warlock', name: '暗影魔箭', type: 'attack', rarity: 'basic',
      cost: 1, target: 'enemy', art: 'assets/cards/dark_vortex.jpg', vfx: 'shadow_burst', sfx: 'shadow',
      damage: 7,
      upgrade: { damage: 10 },
      desc: () => `造成 !D! 点暗影伤害。`
    },
    m_ward: {
      id: 'm_ward', hero: 'warlock', name: '虚空结界', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/cloak_of_shadows.jpg', vfx: 'shadow_burst', sfx: 'shield',
      block: 5,
      upgrade: { block: 8 },
      desc: () => `获得 !B! 点格挡。`
    },
    m_mana_tide: {
      id: 'm_mana_tide', hero: 'warlock', name: '法力潮汐', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/shadow_step.jpg', vfx: 'aura_blue', sfx: 'buff',
      draw: 2, teamEnergy: 1,
      upgrade: { draw: 3, teamEnergy: 1 },
      desc: (c) => `抽 ${c.draw} 张牌；合作模式下全队获得 +${c.teamEnergy} 点能量！`
    },
    m_void_blast: {
      id: 'm_void_blast', hero: 'warlock', name: '虚空爆裂', type: 'attack', rarity: 'basic',
      cost: 2, target: 'all', art: 'assets/cards/dark_vortex.jpg', vfx: 'shadow_burst', sfx: 'shadow',
      damage: 11, vulnerable: 1,
      upgrade: { damage: 15, vulnerable: 2 },
      desc: (c) => `对所有敌人造成 !D! 点伤害，并施加 ${c.vulnerable} 层易伤。`
    },
    m_soul_siphon: {
      id: 'm_soul_siphon', hero: 'warlock', name: '灵魂虹吸', type: 'attack', rarity: 'common',
      cost: 1, target: 'enemy', art: 'assets/cards/blood_frenzy.jpg', vfx: 'crimson_slash', sfx: 'shadow',
      damage: 8, heal: 4,
      upgrade: { damage: 11, heal: 6 },
      desc: (c) => `造成 !D! 点伤害，并回复 ${c.heal} 点生命。`
    },
    m_hex_storm: {
      id: 'm_hex_storm', hero: 'warlock', name: '咒怨风暴', type: 'skill', rarity: 'common',
      cost: 1, target: 'all', art: 'assets/cards/crippling_cloud.jpg', vfx: 'poison_splash', sfx: 'debuff',
      weak: 2, poison: 4,
      upgrade: { weak: 3, poison: 6 },
      desc: (c) => `给予所有敌人 ${c.weak} 层虚弱与 ${c.poison} 层中毒。`
    },
    m_abyss_meteor: {
      id: 'm_abyss_meteor', hero: 'warlock', name: '深渊陨石', type: 'attack', rarity: 'rare',
      cost: 2, target: 'all', art: 'assets/cards/whirlwind.jpg', vfx: 'fire_slash', sfx: 'heavy_hit',
      damage: 20,
      upgrade: { damage: 27 },
      desc: () => `召唤陨星对所有敌人造成 !D! 点毁灭伤害！`
    },
    m_arcane_surge: {
      id: 'm_arcane_surge', hero: 'warlock', name: '奥能涌动', type: 'skill', rarity: 'uncommon',
      cost: 0, target: 'self', art: 'assets/cards/noxious_fumes.jpg', vfx: 'aura_blue', sfx: 'power',
      gainEnergy: 2, draw: 1, exhaust: true,
      upgrade: { gainEnergy: 2, draw: 2 },
      desc: (c) => `获得 ${c.gainEnergy} 点能量并抽 ${c.draw} 张牌。消耗。`
    },
    m_dark_pact: {
      id: 'm_dark_pact', hero: 'warlock', name: '暗影契约', type: 'power', rarity: 'uncommon',
      cost: 1, target: 'self', art: 'assets/cards/demon_form.jpg', vfx: 'shadow_burst', sfx: 'power',
      strength: 2, teamStrength: 1,
      upgrade: { strength: 3, teamStrength: 2 },
      desc: (c) => `获得 ${c.strength} 点力量；合作模式下队友同享 +${c.teamStrength} 力量！`
    },
    m_soul_barrier: {
      id: 'm_soul_barrier', hero: 'warlock', name: '幽魂护幕', type: 'skill', rarity: 'common',
      cost: 1, target: 'self', art: 'assets/cards/ironclad_will.jpg', vfx: 'shield', sfx: 'shield',
      block: 9, draw: 1,
      upgrade: { block: 13, draw: 1 },
      desc: (c) => `获得 !B! 点格挡并抽 ${c.draw} 张牌。`
    },

    // ================= PALADIN CARDS (10) =================
    p_smite: {
      id: 'p_smite', hero: 'paladin', name: '圣锤打击', type: 'attack', rarity: 'basic',
      cost: 1, target: 'enemy', art: 'assets/cards/heavy_bash.jpg', vfx: 'slash_red', sfx: 'slash',
      damage: 6,
      upgrade: { damage: 9 },
      desc: () => `造成 !D! 点神圣伤害。`
    },
    p_guard: {
      id: 'p_guard', hero: 'paladin', name: '圣盾守护', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/defend.jpg', vfx: 'shield', sfx: 'shield',
      block: 6,
      upgrade: { block: 9 },
      desc: () => `获得 !B! 点格挡。`
    },
    p_aegis_all: {
      id: 'p_aegis_all', hero: 'paladin', name: '圣光壁垒', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/fortify.jpg', vfx: 'shield', sfx: 'shield',
      block: 8, teamBlock: 8,
      upgrade: { block: 12, teamBlock: 12 },
      desc: (c) => `获得 !B! 点格挡；合作模式下所有队友同获 ${c.teamBlock} 点格挡！`
    },
    p_divine_prayer: {
      id: 'p_divine_prayer', hero: 'paladin', name: '神圣礼赞', type: 'skill', rarity: 'basic',
      cost: 1, target: 'self', art: 'assets/cards/ironclad_will.jpg', vfx: 'aura_gold', sfx: 'heal',
      heal: 6, teamHeal: 6, draw: 1,
      upgrade: { heal: 9, teamHeal: 9, draw: 1 },
      desc: (c) => `回复自身与所有队友 ${c.teamHeal} 点生命（可救起倒地队友），抽 1 张牌。`
    },
    p_judgment: {
      id: 'p_judgment', hero: 'paladin', name: '光明裁决', type: 'attack', rarity: 'common',
      cost: 2, target: 'enemy', art: 'assets/cards/execute.jpg', vfx: 'fire_slash', sfx: 'heavy_hit',
      damage: 15, weak: 2,
      upgrade: { damage: 21, weak: 3 },
      desc: (c) => `造成 !D! 点伤害，并给予 ${c.weak} 层虚弱。`
    },
    p_oath_aura: {
      id: 'p_oath_aura', hero: 'paladin', name: '誓约战吼', type: 'skill', rarity: 'uncommon',
      cost: 1, target: 'self', art: 'assets/cards/battle_cry.jpg', vfx: 'aura_gold', sfx: 'buff',
      strength: 2, teamStrength: 2, block: 5,
      upgrade: { strength: 3, teamStrength: 3, block: 8 },
      desc: (c) => `获得 !B! 格挡，全队获得 +${c.teamStrength} 点力量！`
    },
    p_shield_charge: {
      id: 'p_shield_charge', hero: 'paladin', name: '圣盾冲锋', type: 'attack', rarity: 'common',
      cost: 1, target: 'enemy', art: 'assets/cards/shield_bash.jpg', vfx: 'slash_red', sfx: 'heavy_hit',
      damage: 5, block: 6, damageEqualsBlock: true,
      upgrade: { damage: 8, block: 9 },
      desc: () => `获得 !B! 格挡，造成「!D! + 当前格挡」的冲击伤害。`
    },
    p_radiant_nova: {
      id: 'p_radiant_nova', hero: 'paladin', name: '炽光新星', type: 'attack', rarity: 'uncommon',
      cost: 2, target: 'all', art: 'assets/cards/flame_barrier.jpg', vfx: 'fire_slash', sfx: 'fire',
      damage: 12, block: 8, teamBlock: 6,
      upgrade: { damage: 16, block: 12, teamBlock: 10 },
      desc: (c) => `对所有敌人造成 !D! 伤害，自身获 !B! 格挡，队友获 ${c.teamBlock} 格挡！`
    },
    p_bastion: {
      id: 'p_bastion', hero: 'paladin', name: '不朽圣堡', type: 'skill', rarity: 'rare',
      cost: 2, target: 'self', art: 'assets/cards/fortify.jpg', vfx: 'shield', sfx: 'power',
      block: 22, teamBlock: 16, blur: 1,
      upgrade: { block: 30, teamBlock: 22, blur: 1 },
      desc: (c) => `获得 !B! 格挡并保留至下回合，全队同获 ${c.teamBlock} 格挡！`
    },
    p_retribution: {
      id: 'p_retribution', hero: 'paladin', name: '天罚连击', type: 'attack', rarity: 'rare',
      cost: 2, target: 'enemy', art: 'assets/cards/execute.jpg', vfx: 'crimson_slash', sfx: 'heavy_hit',
      damage: 10, hits: 2, vulnerable: 2,
      upgrade: { damage: 14, hits: 2, vulnerable: 3 },
      desc: (c) => `连续攻击 ${c.hits} 次，每次造成 !D! 点伤害，并施加 ${c.vulnerable} 层易伤。`
    },

    // ================= STATUS & CURSES (3) =================
    c_wound: {
      id: 'c_wound', hero: 'neutral', name: '撕裂创伤', type: 'status', rarity: 'status',
      cost: -1, unplayable: true, target: 'none', art: 'assets/cards/dark_vortex.jpg',
      desc: () => `状态牌：无法打出。`
    },
    c_burn: {
      id: 'c_burn', hero: 'neutral', name: '深渊灼伤', type: 'status', rarity: 'status',
      cost: -1, unplayable: true, burnDamage: 2, target: 'none', art: 'assets/cards/flame_barrier.jpg',
      desc: () => `状态牌：无法打出。回合结束时若在手牌中，受到 2 点伤害。`
    },
    c_curse: {
      id: 'c_curse', hero: 'neutral', name: '尖塔诅咒', type: 'curse', rarity: 'curse',
      cost: -1, unplayable: true, target: 'none', art: 'assets/cards/dark_vortex.jpg',
      desc: () => `诅咒：无法打出，永远萦绕于牌组之中。`
    }
  };

  // ================= RELICS (8) =================
  const RELICS = {
    burning_blood: {
      id: 'burning_blood', name: '燃烧之血', rarity: 'starter',
      icon: 'assets/relics/burning_blood.png',
      desc: '每场战斗胜利后，回复 6 点生命。'
    },
    snake_ring: {
      id: 'snake_ring', name: '蛇之戒', rarity: 'starter',
      icon: 'assets/relics/snake_ring.png',
      desc: '每场战斗第 1 回合开始时，额外抽 2 张牌。'
    },
    war_totem: {
      id: 'war_totem', name: '战神图腾', rarity: 'common', price: 150,
      icon: 'assets/relics/war_totem.png',
      desc: '每场战斗开始时，获得 1 点力量。'
    },
    anchor: {
      id: 'anchor', name: '锈蚀铁锚', rarity: 'common', price: 150,
      icon: 'assets/relics/anchor.png',
      desc: '每场战斗开始时，获得 10 点格挡。'
    },
    orichalcum: {
      id: 'orichalcum', name: '奥利哈刚', rarity: 'uncommon', price: 185,
      icon: 'assets/relics/orichalcum.png',
      desc: '回合结束时如果你没有格挡，自动获得 6 点格挡。'
    },
    spirit_lantern: {
      id: 'spirit_lantern', name: '灵魂提灯', rarity: 'uncommon', price: 190,
      icon: 'assets/relics/spirit_lantern.png',
      desc: '每场战斗第 1 回合开始时，额外获得 1 点能量。'
    },
    vampire_fang: {
      id: 'vampire_fang', name: '吸血鬼之牙', rarity: 'rare', price: 240,
      icon: 'assets/relics/vampire_fang.png',
      desc: '每当你击杀一名敌人，回复 5 点生命并获得 1 点力量。'
    },
    cursed_crown: {
      id: 'cursed_crown', name: '诅咒王冠', rarity: 'rare', price: 260,
      icon: 'assets/relics/cursed_crown.png',
      desc: '每回合最大能量 +1，但每场战斗开始时将 1 张「撕裂创伤」洗入弃牌堆。'
    }
  };

  // ================= POTIONS (5) =================
  const POTIONS = {
    heal_potion: {
      id: 'heal_potion', name: '生命药水', price: 55, target: 'self',
      icon: 'assets/potions/heal_potion.png',
      desc: '立即回复 20 点生命。'
    },
    fire_potion: {
      id: 'fire_potion', name: '烈焰药水', price: 60, target: 'enemy',
      icon: 'assets/potions/fire_potion.png',
      desc: '对目标敌人造成 20 点火焰伤害。'
    },
    block_potion: {
      id: 'block_potion', name: '铁壁药水', price: 50, target: 'self',
      icon: 'assets/potions/block_potion.png',
      desc: '立即获得 12 点格挡。'
    },
    energy_potion: {
      id: 'energy_potion', name: '雷电能量药水', price: 65, target: 'self',
      icon: 'assets/potions/energy_potion.png',
      desc: '本回合立即获得 2 点能量。'
    },
    poison_potion: {
      id: 'poison_potion', name: '剧毒药水', price: 55, target: 'enemy',
      icon: 'assets/ui/icon_potion_poison.png',
      desc: '给予目标敌人 6 层中毒。'
    }
  };

  // ================= ENEMIES (7) =================
  const ENEMIES = {
    bandit: {
      id: 'bandit', name: '暗巷盗匪', tier: 'normal',
      hpMin: 38, hpMax: 44, sprite: 'assets/enemies/bandit.png', scale: 0.94,
      ai: (e, turn) => {
        const step = (turn - 1) % 3;
        if (step === 0) return { type: 'attack', damage: 8, name: '迅捷刺击', vfx: 'slash_red' };
        if (step === 1) return { type: 'attack_debuff', damage: 6, weak: 1, name: '淬毒匕首', vfx: 'poison_splash' };
        return { type: 'buff_block', block: 8, strength: 2, name: '烟幕磨刃', vfx: 'shadow_burst' };
      }
    },
    necromancer: {
      id: 'necromancer', name: '骷髅邪教徒', tier: 'normal',
      hpMin: 44, hpMax: 50, sprite: 'assets/enemies/necromancer.png', scale: 1.0,
      ai: (e, turn) => {
        if (turn === 1) return { type: 'buff', strength: 3, block: 6, name: '暗黑仪式', vfx: 'shadow_burst' };
        if (turn % 3 === 2) return { type: 'attack_status', damage: 7, addCard: 'c_wound', count: 1, name: '骸骨诅咒', vfx: 'shadow_burst' };
        return { type: 'attack', damage: 9, name: '冥火射线', vfx: 'shadow_burst' };
      }
    },
    shadow_demon: {
      id: 'shadow_demon', name: '深渊魔影', tier: 'normal',
      hpMin: 48, hpMax: 56, sprite: 'assets/enemies/shadow_demon.png', scale: 1.02,
      ai: (e, turn) => {
        const step = (turn - 1) % 3;
        if (step === 0) return { type: 'attack', damage: 5, hits: 2, name: '裂爪连击', vfx: 'crimson_slash' };
        if (step === 1) return { type: 'debuff', vulnerable: 2, weak: 1, name: '深渊咆哮', vfx: 'shadow_burst' };
        return { type: 'attack', damage: 13, name: '暗焰重劈', vfx: 'fire_slash' };
      }
    },
    beholder: {
      id: 'beholder', name: '深渊凝视者', tier: 'normal',
      hpMin: 58, hpMax: 66, sprite: 'assets/enemies/beholder.png', scale: 1.04,
      ai: (e, turn) => {
        const step = (turn - 1) % 3;
        if (step === 0) return { type: 'attack_debuff', damage: 9, vulnerable: 2, name: '恐慌凝视', vfx: 'shadow_burst' };
        if (step === 1) return { type: 'attack', damage: 5, hits: 3, name: '触手狂鞭', vfx: 'crimson_slash' };
        return { type: 'attack_status', damage: 13, addCard: 'c_burn', count: 1, name: '虚空灼目', vfx: 'fire_slash' };
      }
    },
    chimera: {
      id: 'chimera', name: '畸变奇美拉', tier: 'elite',
      hpMin: 94, hpMax: 106, sprite: 'assets/enemies/chimera.png', scale: 1.12,
      ai: (e, turn) => {
        const step = (turn - 1) % 4;
        if (step === 0) return { type: 'attack_debuff', damage: 7, hits: 2, weak: 1, name: '狮咬蛇毒', vfx: 'poison_splash' };
        if (step === 1) return { type: 'buff_block', block: 14, strength: 2, name: '畸变咆哮', vfx: 'aura_gold' };
        if (step === 2) return { type: 'attack', damage: 18, name: '羊角冲锋', vfx: 'crimson_slash' };
        return { type: 'attack_status', damage: 11, addCard: 'c_burn', count: 2, name: '炼狱吐息', vfx: 'fire_slash' };
      }
    },
    cursed_golem: {
      id: 'cursed_golem', name: '诅咒魔像', tier: 'boss',
      hpMin: 138, hpMax: 148, sprite: 'assets/enemies/cursed_golem.png', scale: 1.24,
      ai: (e, turn) => {
        const step = (turn - 1) % 4;
        if (step === 0) return { type: 'buff_block', block: 16, strength: 2, name: '荆棘硬化', vfx: 'shield' };
        if (step === 1) return { type: 'attack_status', damage: 12, addCard: 'c_wound', count: 1, name: '藤蔓重锤', vfx: 'fire_slash' };
        if (step === 2) return { type: 'buff', strength: 3, vulnerable: 1, targetPlayerDebuff: true, name: '核心超载', vfx: 'aura_gold' };
        return { type: 'attack', damage: 24, name: '毁灭碎地击', vfx: 'fire_slash' };
      }
    },
    lich_boss: {
      id: 'lich_boss', name: '幽魂巫妖王', tier: 'boss',
      hpMin: 215, hpMax: 215, sprite: 'assets/enemies/lich_boss.png', scale: 1.28,
      ai: (e, turn, state) => {
        const aliveMinions = state ? state.enemies.filter(x => x.hp > 0 && x.id !== 'lich_boss').length : 0;
        if (turn === 1 || (turn % 4 === 1 && aliveMinions === 0)) {
          return { type: 'summon', summonId: 'necromancer', block: 16, name: '亡灵统御', vfx: 'shadow_burst' };
        }
        const step = turn % 4;
        if (step === 2) return { type: 'attack', damage: 12, hits: 2, name: '灵魂收割', vfx: 'crimson_slash' };
        if (step === 3) return { type: 'debuff_status', vulnerable: 2, weak: 2, addCard: 'c_burn', count: 2, name: '绝望诅咒', vfx: 'shadow_burst' };
        return { type: 'attack_heal', damage: 22, heal: 12, name: '冥界风暴', vfx: 'shadow_burst' };
      }
    }
  };

  // ================= ENCOUNTER POOLS =================
  const ENCOUNTERS = {
    act1_easy: [
      ['bandit'],
      ['necromancer'],
      ['bandit', 'bandit']
    ],
    act1_normal: [
      ['shadow_demon'],
      ['bandit', 'necromancer'],
      ['beholder']
    ],
    act1_elite: [
      ['chimera'],
      ['shadow_demon', 'necromancer']
    ],
    act1_boss: [
      ['cursed_golem']
    ],
    act2_normal: [
      ['beholder', 'bandit'],
      ['shadow_demon', 'shadow_demon'],
      ['beholder', 'necromancer']
    ],
    act2_elite: [
      ['chimera', 'bandit'],
      ['cursed_golem']
    ],
    act2_boss: [
      ['lich_boss']
    ]
  };

  // ================= MYSTERY EVENTS (6) =================
  const EVENTS = [
    {
      id: 'blood_altar',
      title: '猩红血祭坛',
      art: 'assets/map/node_altar.png',
      text: '一座刻满发光紫色符文的古老石碑矗立在荆棘之中。祭坛低语着承诺：“献出你的鲜血，我将赐予你深渊的圣物。”',
      choices: [
        { label: '献祭 12 点生命，获得一件随机遗物', risk: '失去 12 生命', effect: 'sacrifice_relic' },
        { label: '献祭 6 点生命，随机升级 2 张卡牌', risk: '失去 6 生命', effect: 'sacrifice_upgrade2' },
        { label: '转身离去', risk: '无变化', effect: 'leave' }
      ]
    },
    {
      id: 'void_portal',
      title: '虚空低语之门',
      art: 'assets/map/node_event.png',
      text: '一团旋转的紫色虚空漩涡悬于走廊中央，里面传出古老强者的回响。伸手探入其中或许能获得稀有秘技，但也可能被诅咒缠身。',
      choices: [
        { label: '深入虚空：获得 1 张稀有卡牌，但染上「尖塔诅咒」', risk: '获得诅咒牌', effect: 'void_rare' },
        { label: '净化灵魂：从牌组中永久移除 1 张卡牌', risk: '消耗 40 金币', effect: 'void_remove' },
        { label: '掠夺散落金币（+65 金币）', risk: '安全', effect: 'gain_gold_65' }
      ]
    },
    {
      id: 'cursed_chest',
      title: '被锁链缠绕的宝箱',
      art: 'assets/map/node_chest.png',
      text: '一个散发着诡异寒气的宝箱安静地躺在石室中央，锁孔周围渗出淡淡的毒雾。',
      choices: [
        { label: '强行撬开：获得 100 金币与 1 瓶随机药水', risk: '受到 8 点伤害', effect: 'pry_chest' },
        { label: '谨慎探查：获得 1 件随机遗物，但失去 50 金币', risk: '若金币不足则失去 10 生命', effect: 'trade_relic' },
        { label: '不去触碰', risk: '无变化', effect: 'leave' }
      ]
    },
    {
      id: 'forgotten_forge',
      title: '遗忘的暗黑铁砧',
      art: 'assets/map/node_rest.png',
      text: '昏暗的角落里，一座仍有余烬的锻造炉发出沉闷的金属鸣响。你可以趁火焰熄灭前淬炼武器，或借火光疗伤。',
      choices: [
        { label: '淬火锻造：自选 1 张卡牌升级', risk: '安全', effect: 'choose_upgrade' },
        { label: '烤火疗伤：回复 22 点生命', risk: '安全', effect: 'heal_22' },
        { label: '搜寻余烬：获得 55 金币与 1 瓶烈焰药水', risk: '安全', effect: 'forge_loot' }
      ]
    },
    {
      id: 'shady_alchemist',
      title: '黑雾药剂师',
      art: 'assets/map/node_shop.png',
      text: '兜帽下的瘦长身影摇晃着几瓶冒泡的发光液体：“旅人，喝下我的秘药吧，它会让你的体魄脱胎换骨！”',
      choices: [
        { label: '饮下猩红合剂：最大生命 +8 并回复 8 生命', risk: '消耗 50 金币', effect: 'buy_maxhp' },
        { label: '索取免费样品：获得 2 瓶随机药水', risk: '安全', effect: 'free_potions' },
        { label: '婉拒并离开', risk: '无变化', effect: 'leave' }
      ]
    },
    {
      id: 'ancient_mirror',
      title: '尖塔魔镜',
      art: 'assets/map/node_altar.png',
      text: '一面布满裂纹的黑曜石魔镜映出了你的战斗身姿。镜面微微泛起涟漪，似乎能够复制你最信赖的招式。',
      choices: [
        { label: '凝视镜面：随机复制 1 张你牌组中的非基础卡牌', risk: '若无则升级 1 张牌', effect: 'duplicate_good' },
        { label: '击碎魔镜：获得 90 金币', risk: '失去 7 点生命', effect: 'shatter_mirror' },
        { label: '安然退去', risk: '无变化', effect: 'leave' }
      ]
    }
  ];

  // Utility to instantiate a card object (supporting upgrade+)
  let _uid = 1;
  function createCard(cardId, upgraded) {
    const def = CARDS[cardId];
    if (!def) throw new Error('Unknown cardId: ' + cardId);
    const inst = Object.assign({}, def, {
      uid: 'c_' + (_uid++),
      upgraded: !!upgraded
    });
    if (upgraded && def.upgrade) {
      Object.assign(inst, def.upgrade);
      inst.name = def.name + '+';
    }
    inst.frame = getCardFrame(inst);
    return inst;
  }

  function getCardPool(heroId, rarityFilter) {
    return Object.values(CARDS).filter(c => {
      if (c.hero !== heroId) return false;
      if (c.rarity === 'basic' || c.rarity === 'token') return false;
      if (rarityFilter && c.rarity !== rarityFilter) return false;
      return true;
    });
  }

  return {
    HEROES, EMOTES, CARDS, RELICS, POTIONS, ENEMIES, ENCOUNTERS, EVENTS,
    createCard, getCardPool, getCardFrame
  };
})();
if (typeof module !== 'undefined' && module.exports) {
  module.exports = root.Spire.DATA;
}
})(typeof window !== 'undefined' ? window : globalThis);
