/* 《再派见习骑士来！》2.5D HD-2D 核心玩法引擎（5排多列木桩训练 + 建筑转职 + 满编齐发车轮战 + 点击划过暴击捡金币 + 4区12据点） */
(() => {
  "use strict";

  const {
    WORLD, HERO_DEFS, ELEMENT_DEFS, ELEMENT_LIST, ENEMY_DEFS,
    BUILDING_SLOTS, TECH_NODES, REGIONS, CAMPS
  } = window.SquireData;
  const audio = window.SquireAudio;

  const LOCAL_SAVE_KEY = "send_more_squires_v2_2d5_save";
  const urlParams = new URLSearchParams(window.location.search);
  const IS_EMBED = urlParams.get("embed") === "chatroom" || window.parent !== window;

  function makeDefaultProfile() {
    const buildings = {};
    for (const s of BUILDING_SLOTS) buildings[s.id] = s.defaultLv || 0;
    const tech = {};
    for (const n of TECH_NODES) tech[n.id] = n.id === "root_decree" ? 1 : 0;
    return {
      version: 2,
      gold: 80,
      ruby: 0,
      magicStone: 0,
      capturedCamps: 0,
      prestige: 0,
      buildings,
      tech,
      letterSeen: { intro: false, region1: false, region2: false, region3: false, king_rescued: false },
      stats: { totalTrained: 0, totalWaves: 0, totalKills: 0, coinsClicked: 0, reactionsTriggered: 0, bossKills: 0 },
      updatedAt: Date.now()
    };
  }

  function mergeProfile(raw) {
    const p = makeDefaultProfile();
    if (!raw || typeof raw !== "object") return p;
    if (Number(raw.version) < 2 && !raw.buildings && !raw.tech) {
      p.gold = Math.max(80, Math.floor(Number(raw.gold) || 80));
      p.ruby = Math.max(0, Math.floor(Number(raw.ruby) || 0));
      p.magicStone = Math.max(0, Math.floor(Number(raw.magicStone) || 0));
      return p;
    }
    p.gold = Math.max(0, Math.min(999999999, Math.floor(Number(raw.gold) || 0)));
    p.ruby = Math.max(0, Math.min(9999999, Math.floor(Number(raw.ruby) || 0)));
    p.magicStone = Math.max(0, Math.min(9999999, Math.floor(Number(raw.magicStone) || 0)));
    p.capturedCamps = Math.max(0, Math.min(CAMPS.length, Math.floor(Number(raw.capturedCamps) || 0)));
    p.prestige = Math.max(0, Math.min(99, Math.floor(Number(raw.prestige) || 0)));
    if (raw.buildings) {
      for (const s of BUILDING_SLOTS) {
        const minV = s.defaultLv || 0;
        p.buildings[s.id] = Math.max(minV, Math.min(s.max, Math.floor(Number(raw.buildings[s.id]) || minV)));
      }
    }
    if (raw.tech) {
      for (const n of TECH_NODES) {
        const minV = n.id === "root_decree" ? 1 : 0;
        p.tech[n.id] = Math.max(minV, Math.min(n.max, Math.floor(Number(raw.tech[n.id]) || minV)));
      }
    }
    if (raw.letterSeen) {
      for (const k of Object.keys(p.letterSeen)) p.letterSeen[k] = !!raw.letterSeen[k];
    }
    if (raw.stats) {
      for (const k of Object.keys(p.stats)) p.stats[k] = Math.max(0, Math.floor(Number(raw.stats[k]) || 0));
    }
    p.updatedAt = Number(raw.updatedAt) || Date.now();
    return p;
  }

  class SquireEngine {
    constructor(scene3d, uiHooks) {
      this.scene3d = scene3d;
      this.ui = uiHooks;

      this.cloud = {
        authenticated: false,
        user: null,
        sessionToken: "",
        isTeacher: false,
        isSuperAdmin: false,
        gameLocked: false,
        stageActive: true,
        dirty: false,
        saving: false
      };

      this.profile = makeDefaultProfile();
      this.nextId = 1;
      this.time = 0;
      this.paused = false;

      this.dummies = [];
      this.allies = [];
      this.enemies = [];
      this.carts = [];
      this.drops = [];
      this.projectiles = [];
      this.effects = [];
      this.particles = [];
      this.floats = [];
      this.flyingCoins = [];

      this.castleSpawnTimer = 0.25;
      this.activeCampIndex = -1;
      this.campIdleRespawnTimer = 0;
      this.cursorNearDrop = false;
      this.lastSweepAt = 0;

      this.rebuildDummies();
      this.syncCartCount();
    }

    isUnlimited() {
      return !!(this.cloud.isTeacher || this.cloud.isSuperAdmin);
    }

    // =========================================================================
    // 科技树 & 村庄建筑衍生数值
    // =========================================================================
    getDummyColumns() {
      const t = this.profile.tech;
      let cols = 1;
      if (t.dummy_col_2 > 0) cols = 2;
      if (t.dummy_col_3 > 0) cols = 3;
      if (t.dummy_col_4 > 0) cols = 4;
      if (t.dummy_col_5 > 0) cols = 5;
      return cols;
    }

    getBatchTarget() {
      return this.getDummyColumns() * 5;
    }

    getTrainDuration() {
      const t = this.profile.tech;
      const mult = 1 + t.train_speed_1 * 0.22 + t.train_speed_2 * 0.26;
      return Math.max(0.65, 2.5 / mult);
    }

    getCastleSpawnInterval() {
      const t = this.profile.tech;
      const cols = this.getDummyColumns();
      const base = Math.max(0.14, 0.55 / (1 + (cols - 1) * 0.35 + t.train_speed_2 * 0.18));
      return base;
    }

    getMarchSpeedMult() {
      return 1 + this.profile.tech.march_speed * 0.14;
    }

    getHospitalCap() {
      return 2 + (this.profile.buildings.hospital || 1) * 2 + this.profile.tech.hospital_beds * 2;
    }

    getHospitalRate() {
      return 0.30 + (this.profile.buildings.hospital || 1) * 0.14;
    }

    getCartCount() {
      return 1 + this.profile.tech.extra_carts;
    }

    getCartSpeed() {
      const b = this.profile.buildings.cart_station || 1;
      return 7.8 * (1 + b * 0.14 + this.profile.tech.cart_wheels * 0.22);
    }

    getCartCapacity() {
      const b = this.profile.buildings.cart_station || 1;
      return 6 + b * 2 + this.profile.tech.cart_cargo * 4;
    }

    getMagnetRadius() {
      return 3.2 + this.profile.tech.coin_magnet * 1.1;
    }

    getClickCritBonus() {
      return 0.30 + this.profile.tech.click_crit * 0.25;
    }

    getGoldValueMult() {
      const mint = this.profile.buildings.mint || 0;
      const prest = 1 + this.profile.prestige * 0.75;
      return (1 + mint * 0.20 + this.profile.tech.loot_fountain * 0.30) * prest;
    }

    getGemBonusMult() {
      const mint = this.profile.buildings.mint || 0;
      return 1 + mint * 0.04 + this.profile.tech.gem_finder * 0.32;
    }

    getGlobalAtkMult() {
      const bs = this.profile.buildings.blacksmith || 0;
      return (1 + bs * 0.16 + this.profile.tech.sharp_blades * 0.18);
    }

    getGlobalHpMult() {
      const bs = this.profile.buildings.blacksmith || 0;
      return (1 + bs * 0.14 + this.profile.tech.iron_will * 0.20);
    }

    getReactionMult() {
      const alc = this.profile.buildings.alchemy || 0;
      return 1 + alc * 0.22 + this.profile.tech.elem_affinity * 0.24;
    }

    // =========================================================================
    // 5 排 × N 列木桩管理 & 职业转职池
    // =========================================================================
    rebuildDummies() {
      const cols = this.getDummyColumns();
      const desired = [];
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 5; r++) {
          const id = `dummy_${c}_${r}`;
          const existing = this.dummies.find((d) => d.id === id);
          desired.push(existing || {
            id,
            col: c,
            row: r,
            x: WORLD.TRAIN_COL_START_X + c * WORLD.TRAIN_COL_SPACING,
            z: WORLD.LANE_ZS[r],
            occupantId: null,
            shake: 0
          });
        }
      }
      this.dummies = desired;
    }

    syncCartCount() {
      const target = this.getCartCount();
      while (this.carts.length < target) {
        const idx = this.carts.length;
        this.carts.push({
          id: this.nextId++,
          x: 5.4,
          z: WORLD.SOUTH_BUILD_Z - 2.0 - idx * 0.35,
          homeX: 5.4,
          homeZ: WORLD.SOUTH_BUILD_Z - 2.0,
          state: "idle", // idle | out | return
          carrying: [],
          bobPhase: idx * 1.4
        });
      }
    }

    rollPromotedJob() {
      const b = this.profile.buildings;
      const pool = [];
      const jobBuildings = [
        { job: "knight", lv: b.barracks_knight || 0 },
        { job: "archer", lv: b.barracks_archer || 0 },
        { job: "lancer", lv: b.barracks_lancer || 0 },
        { job: "mage", lv: b.barracks_mage || 0 },
        { job: "priest", lv: b.barracks_priest || 0 }
      ].filter((item) => item.lv > 0);

      if (jobBuildings.length === 0) return "squire";

      // 只要玩家建了职业建筑，训练完就按各建筑权重随机变成对应兵种！
      for (const jb of jobBuildings) {
        const w = jb.job === "priest" ? (1 + jb.lv * 2) : (2 + jb.lv * 2);
        pool.push({ job: jb.job, weight: w });
      }
      const total = pool.reduce((s, p) => s + p.weight, 0);
      let r = Math.random() * total;
      for (const p of pool) {
        r -= p.weight;
        if (r <= 0) return p.job;
      }
      return pool[0].job;
    }

    getJobBuildingLevel(jobId) {
      const map = {
        knight: "barracks_knight",
        archer: "barracks_archer",
        lancer: "barracks_lancer",
        mage: "barracks_mage",
        priest: "barracks_priest"
      };
      return map[jobId] ? (this.profile.buildings[map[jobId]] || 0) : 0;
    }

    spawnRecruitForDummy(dummy) {
      const def = HERO_DEFS.squire;
      const unit = {
        id: this.nextId++,
        side: "ally",
        jobId: "squire",
        def,
        x: WORLD.CASTLE_X + 3.2,
        z: (Math.random() - 0.5) * 3.0,
        laneRow: dummy.row,
        dummyId: dummy.id,
        rallyX: WORLD.RALLY_X - (dummy.col % 2) * 1.15,
        rallyZ: dummy.z,
        hp: Math.round(def.hp * this.getGlobalHpMult()),
        maxHp: Math.round(def.hp * this.getGlobalHpMult()),
        atk: Math.round(def.atk * this.getGlobalAtkMult()),
        range: def.range,
        speed: def.speed,
        cd: def.cd,
        atkTimer: 0.2,
        trainProgress: 0,
        state: "walk_to_dummy", // walk_to_dummy | train | walk_to_rally | rallied | march | fight | retreat | healing
        hitFlash: 0,
        atkAnim: 0,
        walkPhase: Math.random() * 6,
        kills: 0,
        stars: 0,
        inspiredTimer: 0,
        chargeTimer: 0
      };
      dummy.occupantId = unit.id;
      this.allies.push(unit);
    }

    completeTrainingAndClassChange(unit) {
      const newJob = this.rollPromotedJob();
      const def = HERO_DEFS[newJob] || HERO_DEFS.squire;
      const jobLv = this.getJobBuildingLevel(newJob);
      const hpMult = this.getGlobalHpMult() * (1 + jobLv * 0.18);
      const atkMult = this.getGlobalAtkMult() * (1 + jobLv * 0.18);

      unit.jobId = def.id;
      unit.def = def;
      unit.maxHp = Math.round(def.hp * hpMult);
      unit.hp = unit.maxHp;
      unit.atk = Math.round(def.atk * atkMult);
      unit.range = def.range;
      unit.speed = def.speed;
      unit.cd = def.cd;
      unit.state = "walk_to_rally";

      // 释放木桩，下一批新兵可以无缝接力开练！
      const dummy = this.dummies.find((d) => d.id === unit.dummyId);
      if (dummy && dummy.occupantId === unit.id) dummy.occupantId = null;
      unit.dummyId = null;

      this.profile.stats.totalTrained += 1;
      if (newJob !== "squire") {
        this.spawnRing(unit.x, unit.z, 0xffe066, 1.4);
        this.spawnParticles(unit.x, 1.0, unit.z, 0xffe066, 7);
        this.addFloat(unit.x, 2.3, `✨ ${def.name}!`, "#ffe47a", 12);
        audio.classPromote();
      } else {
        this.spawnParticles(unit.x, 0.9, unit.z, 0x99d6ff, 4);
      }
    }

    // 满编齐发（或玩家点击立即发兵）！
    launchRalliedWave(force = false) {
      const readyUnits = this.allies.filter((a) => a.state === "rallied");
      const target = this.getBatchTarget();
      if (!force && readyUnits.length < target) return false;
      if (readyUnits.length === 0) return false;

      const chargeDur = this.profile.tech.charge_banner > 0 ? 8.0 : 0;
      for (const u of readyUnits) {
        u.state = "march";
        if (chargeDur > 0) u.chargeTimer = chargeDur;
      }
      this.profile.stats.totalWaves += 1;
      this.spawnRing(WORLD.RALLY_X, 0, 0xffe066, 6.2);
      this.addFloat(WORLD.RALLY_X, 3.2, `🎺 ${readyUnits.length} 人大军齐发出征!!`, "#ffe67a", 15);
      audio.marchHorn();
      return true;
    }

    // =========================================================================
    // 12 据点 4 大区域无缝推进 & 刷怪
    // =========================================================================
    ensureActiveCampSpawned() {
      const idx = this.profile.capturedCamps;
      if (idx >= CAMPS.length) {
        this.activeCampIndex = -1;
        return;
      }
      if (this.activeCampIndex === idx && this.enemies.length > 0) return;

      this.activeCampIndex = idx;
      this.enemies = [];
      const camp = CAMPS[idx];
      const prestigeScale = Math.pow(2.35, this.profile.prestige);
      const list = camp.enemies;
      list.forEach((eid, i) => {
        const def = ENEMY_DEFS[eid] || ENEMY_DEFS.slime;
        const laneZ = def.boss ? 0 : WORLD.LANE_ZS[i % 5];
        const offsetX = def.boss ? 1.8 : ((i % 3) - 1) * 1.5;
        const maxHp = Math.round(def.hp * prestigeScale);
        const atk = Math.round(def.atk * Math.pow(1.65, this.profile.prestige));
        this.enemies.push({
          id: this.nextId++,
          side: "enemy",
          enemyId: def.id,
          def,
          campIdx: idx,
          homeX: camp.x + offsetX,
          x: camp.x + offsetX,
          z: laneZ,
          hp: maxHp,
          maxHp,
          atk,
          range: def.range,
          speed: def.speed,
          cd: def.cd,
          atkTimer: 0.35,
          hitFlash: 0,
          atkAnim: 0,
          walkPhase: Math.random() * 6,
          element: null,
          elementTimer: 0,
          poisonTick: 0,
          slowTimer: 0,
          boss: !!def.boss
        });
      });
    }

    onCampCaptured(camp) {
      this.profile.capturedCamps = Math.min(CAMPS.length, camp.idx + 1);
      audio.campCapture();
      this.scene3d.screenShake = Math.max(this.scene3d.screenShake, camp.isBoss ? 0.55 : 0.25);
      this.spawnRing(camp.x, 0, 0x4cc4ff, camp.isBoss ? 8.5 : 5.5);
      this.addFloat(camp.x, 3.8, `🚩 占领【${camp.name}】!`, "#7fe6ff", 16);

      // 爆出超解压的金币喷泉！
      const coinPiles = (camp.isBoss ? 14 : 8) + this.profile.tech.loot_fountain * 2;
      const totalGold = Math.round(camp.goldFountain * this.getGoldValueMult());
      const eachGold = Math.max(4, Math.round(totalGold / coinPiles));
      for (let i = 0; i < coinPiles; i++) {
        this.spawnDrop(camp.x, (Math.random() - 0.5) * 4.5, "gold", eachGold, camp.isBoss);
      }
      const rubyCnt = Math.max(0, Math.round((camp.ruby || 0) * this.getGemBonusMult()));
      const stoneCnt = Math.max(0, Math.round((camp.stone || 0) * this.getGemBonusMult()));
      for (let i = 0; i < Math.min(8, rubyCnt); i++) {
        this.spawnDrop(camp.x, (Math.random() - 0.5) * 4.2, "ruby", Math.max(1, Math.ceil(rubyCnt / Math.min(8, rubyCnt))), true);
      }
      for (let i = 0; i < Math.min(8, stoneCnt); i++) {
        this.spawnDrop(camp.x, (Math.random() - 0.5) * 4.2, "magicStone", Math.max(1, Math.ceil(stoneCnt / Math.min(8, stoneCnt))), true);
      }

      this.syncProfileToCloud("camp_capture");
      this.ui.onStateChanged();

      // 区域 Boss 通关触发国王吐槽来信或大结局凯旋！
      if (camp.idx === 2 && !this.profile.letterSeen.region1) {
        this.ui.openLetter("region1");
      } else if (camp.idx === 5 && !this.profile.letterSeen.region2) {
        this.ui.openLetter("region2");
      } else if (camp.idx === 8 && !this.profile.letterSeen.region3) {
        this.ui.openLetter("region3");
      } else if (camp.isFinal) {
        audio.victoryFanfare();
        this.ui.openVictory();
      } else {
        this.ensureActiveCampSpawned();
      }
    }

    startNextPrestige() {
      this.profile.prestige += 1;
      this.profile.capturedCamps = 0;
      this.activeCampIndex = -1;
      this.enemies = [];
      // 保留所有村庄建筑、科技树和资源，大军回到集结线重新开启高周目横扫！
      for (const a of this.allies) {
        if (a.state === "march" || a.state === "fight") {
          a.x = WORLD.RALLY_X;
          a.hp = a.maxHp;
          a.state = "march";
        }
      }
      this.ensureActiveCampSpawned();
      this.syncProfileToCloud("prestige");
      this.ui.onStateChanged();
      this.ui.showToast(`🔥 已开启第 ${this.profile.prestige + 1} 周目远征！强敌与金币喷泉大幅飙升！`);
    }

    // =========================================================================
    // 战斗、击杀现场晋升、3 大元素反应
    // =========================================================================
    chooseSmartMageElement(target) {
      if (target && target.element) {
        if (target.element === "fire") return Math.random() < 0.72 ? "ice" : "wind";
        if (target.element === "ice") return Math.random() < 0.72 ? "fire" : "wind";
        if (target.element === "thunder") return Math.random() < 0.72 ? "poison" : "wind";
        if (target.element === "poison") return Math.random() < 0.72 ? "thunder" : "wind";
      }
      return ELEMENT_LIST[Math.floor(Math.random() * ELEMENT_LIST.length)];
    }

    applyElementAndReactions(target, elem, baseDamage, attacker) {
      if (!elem || !target || target.hp <= 0) return baseDamage;
      const t = this.profile.tech;
      const rMult = this.getReactionMult();
      const existing = target.element;

      // 1. 火 + 冰 = 融化
      if ((existing === "fire" && elem === "ice") || (existing === "ice" && elem === "fire")) {
        target.element = null;
        target.elementTimer = 0;
        const meltScale = 2.1 + t.elem_melt * 0.35;
        const burst = Math.round(baseDamage * meltScale * rMult);
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, target.def.scale + 1.5, `💥 融化! -${burst}`, "#ff9642", 16);
        this.spawnRing(target.x, target.z, 0xff8c42, 3.6);
        this.spawnParticles(target.x, 1.0, target.z, 0xff7733, 12);
        this.spawnParticles(target.x, 1.0, target.z, 0x6ee8ff, 8);
        this.triggerElementStormBonus(target);
        audio.reaction();
        return burst;
      }

      // 2. 雷 + 毒 = 剧毒超载 AOE
      if ((existing === "thunder" && elem === "poison") || (existing === "poison" && elem === "thunder")) {
        target.element = null;
        target.elementTimer = 0;
        const radius = 5.5 + t.elem_overload * 0.8;
        const aoeDmg = Math.round(baseDamage * (1.5 + t.elem_overload * 0.28) * rMult);
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, target.def.scale + 1.5, `🌩️ 剧毒超载!`, "#d87cff", 16);
        this.spawnRing(target.x, target.z, 0xcf63ff, radius);
        this.spawnParticles(target.x, 1.0, target.z, 0xbf5eff, 14);
        this.triggerElementStormBonus(target);
        audio.reaction();
        for (const e of this.enemies) {
          if (e.id !== target.id && e.hp > 0 && Math.hypot(e.x - target.x, e.z - target.z) <= radius) {
            this.damageEnemy(e, aoeDmg, attacker, null, true);
          }
        }
        return Math.round(baseDamage * 1.55 * rMult);
      }

      // 3. 风 + 任意元素 = 扩散
      if ((elem === "wind" && existing && existing !== "wind") || (existing === "wind" && elem !== "wind")) {
        const spreadElem = elem === "wind" ? existing : elem;
        const radius = 6.2 + t.elem_swirl * 0.8;
        const swirlDmg = Math.round(baseDamage * (0.95 + t.elem_swirl * 0.26) * rMult);
        target.element = spreadElem;
        target.elementTimer = 6.0;
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, target.def.scale + 1.5, `🌀 扩散·${ELEMENT_DEFS[spreadElem].name}!`, "#6bffcf", 15);
        this.spawnRing(target.x, target.z, 0x5ff2b6, radius);
        this.spawnParticles(target.x, 1.0, target.z, 0x5ff2b6, 10);
        this.triggerElementStormBonus(target);
        audio.reaction();
        for (const e of this.enemies) {
          if (e.id !== target.id && e.hp > 0 && Math.hypot(e.x - target.x, e.z - target.z) <= radius) {
            e.element = spreadElem;
            e.elementTimer = 5.5;
            this.damageEnemy(e, swirlDmg, attacker, null, true);
          }
        }
        return Math.round(baseDamage * 1.25 * rMult);
      }

      target.element = elem;
      target.elementTimer = 6.5;
      if (elem === "ice") target.slowTimer = 3.2;
      return baseDamage;
    }

    triggerElementStormBonus(target) {
      const lv = this.profile.tech.elem_storm;
      if (lv <= 0) return;
      for (const a of this.allies) {
        if ((a.state === "march" || a.state === "fight") && Math.abs(a.x - target.x) <= 9) {
          a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * lv * 0.06));
        }
      }
    }

    damageEnemy(enemy, rawDmg, attacker = null, element = null, skipElement = false) {
      if (!enemy || enemy.hp <= 0) return;
      const alc = this.profile.buildings.alchemy || 0;
      const critChance = 0.08 + Math.min(0.45, alc * 0.03);
      const isCrit = Math.random() < critChance;
      let dmg = Math.max(1, Math.round(rawDmg * (isCrit ? 1.65 : 1)));
      if (enemy.boss && this.profile.tech.royal_oath > 0) {
        dmg = Math.round(dmg * (1 + this.profile.tech.royal_oath * 0.25));
      }
      if (element && !skipElement) {
        dmg = this.applyElementAndReactions(enemy, element, dmg, attacker);
      }
      enemy.hp -= dmg;
      enemy.hitFlash = 0.14;
      this.addFloat(
        enemy.x + (Math.random() - 0.5) * 0.6,
        enemy.def.scale + 0.5,
        isCrit ? `暴击! -${dmg}` : `-${dmg}`,
        isCrit ? "#ffe152" : (element ? ELEMENT_DEFS[element].color : "#ffffff"),
        isCrit ? 14 : 11
      );

      if (enemy.hp <= 0) {
        this.onEnemyKilled(enemy, attacker);
      }
    }

    onEnemyKilled(enemy, attacker) {
      this.profile.stats.totalKills += 1;
      this.spawnParticles(enemy.x, 1.0, enemy.z, parseInt(enemy.def.color.slice(1), 16) || 0xffffff, enemy.boss ? 22 : 9);

      // 击杀现场晋升机制（科技树 kill_promotion 解锁）
      if (attacker && attacker.side === "ally" && this.profile.tech.kill_promotion > 0) {
        attacker.kills = (attacker.kills || 0) + 1;
        if (attacker.kills % 2 === 0 && (attacker.stars || 0) < 3) {
          attacker.stars += 1;
          const boost = 1.22 + this.profile.tech.kill_promotion * 0.10;
          attacker.maxHp = Math.round(attacker.maxHp * boost);
          attacker.hp = attacker.maxHp;
          attacker.atk = Math.round(attacker.atk * boost);
          this.spawnRing(attacker.x, attacker.z, 0xffe054, 1.7);
          this.addFloat(attacker.x, 2.5, `⭐ 晋升 ${attacker.stars}★!`, "#ffe666", 13);
          audio.classPromote();
        }
      }

      // 爆出弹跳 3D 战利品！
      const goldVal = Math.max(5, Math.round(enemy.def.gold * this.getGoldValueMult()));
      const pieces = enemy.boss ? 8 : (Math.random() < 0.45 ? 3 : 2);
      const perPiece = Math.max(2, Math.round(goldVal / pieces));
      for (let i = 0; i < pieces; i++) {
        this.spawnDrop(enemy.x, enemy.z, "gold", perPiece, enemy.boss);
      }
      const gemMult = this.getGemBonusMult();
      if (enemy.boss) {
        this.profile.stats.bossKills += 1;
        this.spawnDrop(enemy.x, enemy.z, "ruby", Math.max(2, Math.round((enemy.def.ruby || 4) * gemMult)), true);
        this.spawnDrop(enemy.x, enemy.z, "magicStone", Math.max(2, Math.round((enemy.def.stone || 3) * gemMult)), true);
      } else {
        if (Math.random() < (enemy.def.rubyChance || 0.1) * gemMult) this.spawnDrop(enemy.x, enemy.z, "ruby", 1, false);
        if (Math.random() < (enemy.def.stoneChance || 0.08) * gemMult) this.spawnDrop(enemy.x, enemy.z, "magicStone", 1, false);
      }

      // 检查当前据点是否全部清光！
      const remaining = this.enemies.filter((e) => e.hp > 0);
      if (remaining.length === 0 && this.activeCampIndex === this.profile.capturedCamps && CAMPS[this.activeCampIndex]) {
        const camp = CAMPS[this.activeCampIndex];
        this.activeCampIndex = -1;
        this.onCampCaptured(camp);
      }
    }

    // =========================================================================
    // 战利品掉落、点击暴击 & 鼠标划过磁吸收集（核心解压手感！）
    // =========================================================================
    spawnDrop(x, z, type, amount, big = false) {
      if (this.drops.length > 160) {
        // 避免挂机太久满屏溢出：最老的直接折现进国库
        const oldest = this.drops.shift();
        if (oldest && !oldest.collected) this.grantResource(oldest.type, oldest.amount, false);
      }
      const ang = Math.random() * Math.PI * 2;
      const sp = 1.6 + Math.random() * 2.8;
      this.drops.push({
        id: this.nextId++,
        x: Math.max(18, Math.min(WORLD.ENEMY_CASTLE_X, x)),
        y: 0.9,
        z: Math.max(-5.2, Math.min(5.2, z)),
        vx: Math.cos(ang) * sp,
        vy: 5.5 + Math.random() * 3.2,
        vz: Math.sin(ang) * sp * 0.7,
        type,
        amount,
        big,
        age: 0,
        collected: false,
        hoverHighlight: false
      });
    }

    grantResource(type, amount, pulse = true) {
      if (this.isUnlimited() || amount <= 0) return;
      if (type === "gold") this.profile.gold = Math.min(999999999, this.profile.gold + amount);
      else if (type === "ruby") this.profile.ruby = Math.min(9999999, this.profile.ruby + amount);
      else if (type === "magicStone") this.profile.magicStone = Math.min(9999999, this.profile.magicStone + amount);
      if (pulse) this.ui.onResourcesChanged(type);
    }

    collectDropByPlayer(drop, isClickCrit) {
      if (drop.collected) return;
      drop.collected = true;
      let amt = drop.amount;
      if (isClickCrit && drop.type === "gold") {
        amt = Math.max(amt + 1, Math.round(amt * (1 + this.getClickCritBonus())));
      }
      this.profile.stats.coinsClicked += 1;
      this.grantResource(drop.type, amt, true);

      // 播放层次感升调连击金币音！
      audio.coinCollect(isClickCrit, drop.type !== "gold");

      // 发射飞向左上角资源栏的璀璨光球！
      const sp = this.scene3d.projectToScreen(drop.x, Math.max(0.5, drop.y + 0.4), drop.z);
      const targetX = drop.type === "gold" ? 210 : (drop.type === "ruby" ? 295 : 375);
      const targetY = 30;
      const color = drop.type === "gold" ? "#ffe155" : (drop.type === "ruby" ? "#ff5277" : "#56d0ff");
      this.flyingCoins.push({
        sx: sp.x, sy: sp.y,
        cx: (sp.x + targetX) * 0.5 + (Math.random() - 0.5) * 90,
        cy: Math.min(sp.y, targetY) - 60 - Math.random() * 50,
        ex: targetX, ey: targetY,
        t: 0,
        color,
        crit: isClickCrit
      });

      this.spawnParticles(drop.x, 0.7, drop.z, drop.type === "gold" ? 0xffe055 : (drop.type === "ruby" ? 0xff4c75 : 0x56d0ff), isClickCrit ? 9 : 4);
      const label = drop.type === "gold"
        ? (isClickCrit ? `✨ 暴击 +${amt}` : `+${amt}`)
        : (drop.type === "ruby" ? `+${amt} 💎` : `+${amt} 🔷`);
      this.addFloat(
        drop.x + (Math.random() - 0.5) * 1.3,
        1.5 + Math.random() * 0.85,
        drop.z + (Math.random() - 0.5) * 0.6,
        label, color, isClickCrit ? 14 : 12
      );
    }

    // 鼠标划过地面自动磁吸收集
    handleGroundHover(worldPos) {
      if (!worldPos || this.cloud.gameLocked) return;
      const rad = this.getMagnetRadius();
      let near = false;
      const now = performance.now();
      for (const d of this.drops) {
        if (d.collected || d.age < 0.22) continue;
        const dist = Math.hypot(d.x - worldPos.x, d.z - worldPos.z);
        d.hoverHighlight = dist <= rad * 1.15;
        if (dist <= rad) {
          near = true;
          if (now - this.lastSweepAt >= 26) {
            this.lastSweepAt = now;
            this.collectDropByPlayer(d, false);
          }
        }
      }
      this.cursorNearDrop = near;
    }

    // 鼠标直接单击地面触发「点金手暴击」范围横扫！
    handleGroundClick(worldPos) {
      if (!worldPos || this.cloud.gameLocked) return false;
      const rad = this.getMagnetRadius() * 1.25;
      let hitCount = 0;
      for (const d of this.drops) {
        if (d.collected) continue;
        if (Math.hypot(d.x - worldPos.x, d.z - worldPos.z) <= rad) {
          this.collectDropByPlayer(d, true);
          hitCount += 1;
        }
      }
      if (hitCount > 0) {
        this.spawnRing(worldPos.x, worldPos.z, 0xffe466, rad * 0.75);
        return true;
      }
      return false;
    }

    // =========================================================================
    // 建造/升级建筑 & 点亮网状科技树节点
    // =========================================================================
    canAfford(cost) {
      if (this.isUnlimited()) return true;
      return this.profile.gold >= (cost.gold || 0)
        && this.profile.ruby >= (cost.ruby || 0)
        && this.profile.magicStone >= (cost.magicStone || 0);
    }

    spend(cost) {
      if (this.isUnlimited()) return;
      this.profile.gold -= cost.gold || 0;
      this.profile.ruby -= cost.ruby || 0;
      this.profile.magicStone -= cost.magicStone || 0;
    }

    upgradeBuilding(buildingId) {
      if (this.cloud.gameLocked) return { ok: false, message: "游戏已暂停" };
      const slot = BUILDING_SLOTS.find((s) => s.id === buildingId);
      if (!slot) return { ok: false, message: "未知建筑" };
      const lv = this.profile.buildings[buildingId] || 0;
      if (lv >= slot.max) return { ok: false, message: "该建筑已达满级！" };
      const cost = slot.cost(lv);
      if (!this.canAfford(cost)) return { ok: false, message: "资源不足，快去点金币或等马车运宝吧！" };

      this.spend(cost);
      this.profile.buildings[buildingId] = lv + 1;
      audio.build();
      this.spawnRing(slot.x, slot.z, 0xffe066, 3.2);
      this.spawnParticles(slot.x, 2.0, slot.z, 0xffe066, 16);
      this.addFloat(slot.x, 4.2, lv === 0 ? `🏗️ 建成 ${slot.name}!` : `⬆️ ${slot.name} Lv.${lv + 1}`, "#ffe67a", 15);
      this.syncProfileToCloud("build");
      this.ui.onStateChanged();
      return { ok: true, level: lv + 1 };
    }

    isTechNodeUnlocked(node) {
      if (!node.parents || node.parents.length === 0) return true;
      // 任意前置节点已点亮即解锁（让分支网络平滑可玩！）
      return node.parents.some((pid) => (this.profile.tech[pid] || 0) > 0);
    }

    upgradeTechNode(nodeId) {
      if (this.cloud.gameLocked) return { ok: false, message: "游戏已暂停" };
      const node = TECH_NODES.find((n) => n.id === nodeId);
      if (!node) return { ok: false, message: "未知研究节点" };
      if (!this.isTechNodeUnlocked(node)) return { ok: false, message: "请先点亮前置研究节点！" };
      const lv = this.profile.tech[nodeId] || 0;
      if (lv >= node.max) return { ok: false, message: "该节点已满级！" };
      const cost = node.cost(lv);
      if (!this.canAfford(cost)) return { ok: false, message: "资源不足！" };

      this.spend(cost);
      this.profile.tech[nodeId] = lv + 1;
      audio.techUnlock();

      // 立即生效结构型科技：扩建木桩列 / 增派马车！
      this.rebuildDummies();
      this.syncCartCount();

      this.syncProfileToCloud("tech");
      this.ui.onStateChanged();
      return { ok: true, level: lv + 1 };
    }

    getAffordableTechCount() {
      let c = 0;
      for (const n of TECH_NODES) {
        const lv = this.profile.tech[n.id] || 0;
        if (lv < n.max && this.isTechNodeUnlocked(n) && this.canAfford(n.cost(lv))) c++;
      }
      return c;
    }

    // =========================================================================
    // 主帧更新循环
    // =========================================================================
    addFloat(x, y, z, text, color, size) {
      // 兼容 5 参数或 6 参数
      if (typeof z === "string") {
        this.floats.push({ x, y, z: 0, text: z, color: text || "#fff", size: color || 13, vy: 1.9, life: 1.0, maxLife: 1.0 });
      } else {
        this.floats.push({ x, y, z, text, color: color || "#fff", size: size || 13, vy: 1.9, life: 1.0, maxLife: 1.0 });
      }
    }

    spawnRing(x, z, colorHex, maxRadius) {
      this.effects.push({ id: this.nextId++, x, z, colorHex, maxRadius, life: 0.45, maxLife: 0.45 });
    }

    spawnParticles(x, y, z, colorHex, count = 8) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.5 + Math.random() * 4.2;
        this.particles.push({
          id: this.nextId++,
          x, y, z,
          vx: Math.cos(a) * sp,
          vy: 2.5 + Math.random() * 3.8,
          vz: Math.sin(a) * sp,
          colorHex,
          size: 0.16 + Math.random() * 0.12,
          life: 0.42 + Math.random() * 0.25,
          maxLife: 0.67
        });
      }
    }

    update(dt) {
      if (this.cloud.gameLocked || this.paused) return;
      this.time += dt;

      // 0. 确保当前未占领据点已刷怪
      this.ensureActiveCampSpawned();

      // 1. 城堡按节拍派见习骑士进空闲木桩训练
      for (const d of this.dummies) {
        if (d.shake > 0) d.shake = Math.max(0, d.shake - dt);
      }
      this.castleSpawnTimer -= dt;
      if (this.castleSpawnTimer <= 0 && this.allies.length < 65) {
        const freeDummy = this.dummies.find((d) => !d.occupantId);
        if (freeDummy) {
          this.spawnRecruitForDummy(freeDummy);
          this.castleSpawnTimer = this.getCastleSpawnInterval();
        }
      }

      // 2. 检查右侧集结线是否凑齐满编 -> 立刻吹号齐发！
      const ralliedCount = this.allies.filter((a) => a.state === "rallied").length;
      if (ralliedCount >= this.getBatchTarget()) {
        this.launchRalliedWave(false);
      }

      // 3. 更新我方骑士全生命周期
      const trainRate = 1 / this.getTrainDuration();
      const marchMult = this.getMarchSpeedMult();
      let healingNow = this.allies.filter((a) => a.state === "healing").length;
      const hospitalCap = this.getHospitalCap();

      for (const a of this.allies) {
        if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt);
        if (a.atkAnim > 0) a.atkAnim = Math.max(0, a.atkAnim - dt);
        if (a.inspiredTimer > 0) a.inspiredTimer = Math.max(0, a.inspiredTimer - dt);
        if (a.chargeTimer > 0) a.chargeTimer = Math.max(0, a.chargeTimer - dt);

        if (a.state === "walk_to_dummy") {
          const dummy = this.dummies.find((d) => d.id === a.dummyId);
          if (!dummy) { a.state = "walk_to_rally"; continue; }
          const tx = dummy.x - 1.05;
          const tz = dummy.z;
          const dx = tx - a.x, dz = tz - a.z;
          const dist = Math.hypot(dx, dz);
          const sp = 7.2 * marchMult;
          if (dist <= sp * dt + 0.1) {
            a.x = tx; a.z = tz;
            a.state = "train";
          } else {
            a.x += (dx / dist) * sp * dt;
            a.z += (dz / dist) * sp * dt;
            a.walkPhase += dt * 13;
          }
          continue;
        }

        if (a.state === "train") {
          a.trainProgress += trainRate * dt;
          const dummy = this.dummies.find((d) => d.id === a.dummyId);
          if (dummy && Math.random() < dt * 3.8) {
            dummy.shake = 0.18;
            this.spawnParticles(dummy.x, 0.9, dummy.z, 0xd8ae6a, 2);
            audio.dummyTap();
          }
          if (a.trainProgress >= 1) {
            a.trainProgress = 1;
            this.completeTrainingAndClassChange(a);
          }
          continue;
        }

        if (a.state === "walk_to_rally") {
          const dx = a.rallyX - a.x, dz = a.rallyZ - a.z;
          const dist = Math.hypot(dx, dz);
          const sp = 7.5 * marchMult;
          if (dist <= sp * dt + 0.12) {
            a.x = a.rallyX; a.z = a.rallyZ;
            a.state = "rallied";
          } else {
            a.x += (dx / dist) * sp * dt;
            a.z += (dz / dist) * sp * dt;
            a.walkPhase += dt * 13;
          }
          continue;
        }

        if (a.state === "rallied") {
          continue;
        }

        if (a.state === "retreat") {
          const hx = 1.2, hz = WORLD.SOUTH_BUILD_Z - 1.5;
          const dx = hx - a.x, dz = hz - a.z;
          const dist = Math.hypot(dx, dz);
          const sp = 11.5 * marchMult;
          if (dist <= sp * dt + 0.25) {
            a.x = hx; a.z = hz;
            if (healingNow < hospitalCap) {
              a.state = "healing";
              healingNow += 1;
            }
          } else {
            a.x += (dx / dist) * sp * dt;
            a.z += (dz / dist) * sp * dt;
            a.walkPhase += dt * 16;
          }
          continue;
        }

        if (a.state === "healing") {
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * this.getHospitalRate() * dt);
          if (a.hp >= a.maxHp) {
            a.hp = a.maxHp;
            a.state = "walk_to_rally";
            a.rallyX = WORLD.RALLY_X - Math.random() * 1.2;
            a.rallyZ = WORLD.LANE_ZS[a.laneRow % 5];
            if (this.profile.tech.hospital_fervor > 0) a.inspiredTimer = 14.0;
            this.addFloat(1.2, 3.2, WORLD.SOUTH_BUILD_Z, "✚ 满血归队!", "#7dff9d", 12);
          }
          continue;
        }

        // 前线行军与战斗（牧师治疗 / 其他攻击）
        const fervorBoost = a.inspiredTimer > 0 ? (1 + this.profile.tech.hospital_fervor * 0.12) : 1;
        const chargeCdMult = a.chargeTimer > 0 ? (1 / (1 + this.profile.tech.charge_banner * 0.10)) : 1;

        if (a.def.healer) {
          let targetAlly = null;
          let lowest = 0.96;
          for (const o of this.allies) {
            if (o.state !== "march" && o.state !== "fight") continue;
            const ratio = o.hp / o.maxHp;
            if (ratio < lowest && Math.hypot(o.x - a.x, o.z - a.z) <= a.range + 2.5) {
              lowest = ratio;
              targetAlly = o;
            }
          }
          a.atkTimer -= dt;
          if (targetAlly && Math.hypot(targetAlly.x - a.x, targetAlly.z - a.z) <= a.range) {
            a.state = "fight";
            if (a.atkTimer <= 0) {
              a.atkTimer = a.cd * chargeCdMult;
              a.atkAnim = 0.22;
              const healAmt = Math.round(a.atk * 1.6 * fervorBoost);
              targetAlly.hp = Math.min(targetAlly.maxHp, targetAlly.hp + healAmt);
              this.spawnParticles(targetAlly.x, 1.0, targetAlly.z, 0xffe87a, 5);
              this.addFloat(targetAlly.x, 2.2, targetAlly.z, `+${healAmt}`, "#7eff9e", 11);
            }
          } else {
            const frontX = this.allies.reduce((m, u) => ((u.state === "march" || u.state === "fight") && !u.def.healer ? Math.max(m, u.x) : m), WORLD.RALLY_X + 6);
            const desiredX = Math.min(WORLD.ENEMY_CASTLE_X - 9, frontX - 4.5);
            if (a.x < desiredX) {
              a.state = "march";
              a.x += a.speed * marchMult * fervorBoost * dt;
              a.walkPhase += dt * 11;
            }
          }
          continue;
        }

        let targetEnemy = null;
        let bestDist = Infinity;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const dist = Math.hypot(e.x - a.x, (e.z - a.z) * 0.75);
          if (dist < bestDist) {
            bestDist = dist;
            targetEnemy = e;
          }
        }

        a.atkTimer -= dt;
        if (targetEnemy && bestDist <= a.range) {
          a.state = "fight";
          if (a.atkTimer <= 0) {
            a.atkTimer = a.cd * chargeCdMult;
            a.atkAnim = 0.22;
            const dmg = Math.round(a.atk * fervorBoost);
            const meleeElem = this.profile.tech.elem_affinity > 0 && Math.random() < this.profile.tech.elem_affinity * 0.08
              ? ELEMENT_LIST[Math.floor(Math.random() * ELEMENT_LIST.length)]
              : null;

            if (a.def.ranged === "arrow") {
              this.projectiles.push({
                id: this.nextId++, x: a.x + 0.6, y: 1.2, z: a.z, target: targetEnemy, attacker: a,
                speed: 22, dmg, kind: "arrow", element: meleeElem, colorHex: 0xffe999
              });
              audio.arrow();
            } else if (a.def.ranged === "magic") {
              const elem = this.chooseSmartMageElement(targetEnemy);
              this.projectiles.push({
                id: this.nextId++, x: a.x + 0.6, y: 1.3, z: a.z, target: targetEnemy, attacker: a,
                speed: 17, dmg, kind: "magic", element: elem, colorHex: parseInt(ELEMENT_DEFS[elem].color.slice(1), 16)
              });
              audio.magic();
            } else if (a.def.pierce) {
              const targets = this.enemies
                .filter((e) => e.hp > 0 && Math.hypot(e.x - a.x, e.z - a.z) <= a.range + 1.8)
                .sort((u, v) => u.x - v.x)
                .slice(0, a.def.pierce);
              targets.forEach((t) => this.damageEnemy(t, dmg, a, meleeElem));
              audio.hit();
            } else {
              this.damageEnemy(targetEnemy, dmg, a, meleeElem);
              audio.hit();
            }
          }
        } else {
          a.state = "march";
          // 在已占领区域快速行军直奔前线！
          const campX = CAMPS[this.profile.capturedCamps]?.x ?? (WORLD.ENEMY_CASTLE_X - 2);
          const speedBoost = a.x < campX - 10 ? 1.45 : 1.0;
          const sp = a.speed * marchMult * fervorBoost * speedBoost;
          if (targetEnemy) {
            const dx = targetEnemy.x - a.x;
            const dz = targetEnemy.z - a.z;
            const d = Math.hypot(dx, dz) || 1;
            a.x += (dx / d) * sp * dt;
            a.z += (dz / d) * sp * 0.55 * dt;
          } else if (a.x < campX) {
            a.x += sp * dt;
          }
          a.z = Math.max(-4.8, Math.min(4.8, a.z));
          a.walkPhase += dt * 11 * speedBoost;
        }
      }

      // 4. 更新敌方怪物
      let anyCombat = false;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.atkAnim > 0) e.atkAnim = Math.max(0, e.atkAnim - dt);
        if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.elementTimer > 0) {
          e.elementTimer -= dt;
          if (e.element === "poison") {
            e.poisonTick += dt;
            if (e.poisonTick >= 1.0) {
              e.poisonTick = 0;
              this.damageEnemy(e, Math.max(5, Math.round(e.maxHp * 0.032)), null, null, true);
              if (e.hp <= 0) continue;
            }
          }
          if (e.elementTimer <= 0) e.element = null;
        }

        // 在警戒半径内搜寻我方前线单位（优先打嘲讽盾剑骑士）
        let targetAlly = null;
        let bestScore = Infinity;
        for (const a of this.allies) {
          if (a.state !== "march" && a.state !== "fight") continue;
          const dist = Math.hypot(e.x - a.x, (e.z - a.z) * 0.8);
          if (dist <= 12) {
            const score = dist - (a.def.taunt ? 4.2 : 0);
            if (score < bestScore) {
              bestScore = score;
              targetAlly = a;
            }
          }
        }

        e.atkTimer -= dt;
        if (targetAlly) {
          anyCombat = true;
          const dist = Math.hypot(e.x - targetAlly.x, e.z - targetAlly.z);
          if (dist <= e.range) {
            if (e.atkTimer <= 0) {
              e.atkTimer = e.cd * (e.slowTimer > 0 ? 1.3 : 1);
              e.atkAnim = 0.22;
              const armor = targetAlly.def.armor || 0;
              const dmg = Math.max(1, Math.round(e.atk * (1 - armor)));
              targetAlly.hp -= dmg;
              targetAlly.hitFlash = 0.14;
              if (targetAlly.hp <= 0) {
                targetAlly.hp = 1;
                targetAlly.state = "retreat";
                this.addFloat(targetAlly.x, 2.2, targetAlly.z, "💫 撤回野战医院", "#ffe482", 11);
              }
            }
          } else {
            const sp = e.speed * (e.slowTimer > 0 ? 0.65 : 1);
            e.x += ((targetAlly.x - e.x) / dist) * sp * dt;
            e.z += ((targetAlly.z - e.z) / dist) * sp * 0.6 * dt;
            e.walkPhase += dt * 10;
          }
        } else {
          // 没遇敌时守在自己营地周围
          const dx = e.homeX - e.x;
          if (Math.abs(dx) > 0.4) {
            e.x += Math.sign(dx) * e.speed * 0.8 * dt;
            e.walkPhase += dt * 8;
          }
        }
      }
      this.enemies = this.enemies.filter((e) => e.hp > 0);

      // 若我方全员回医院疗伤，营地安静 8 秒后缓慢休整小怪
      if (!anyCombat && this.enemies.length > 0 && this.enemies.some((e) => e.hp < e.maxHp)) {
        this.campIdleRespawnTimer += dt;
        if (this.campIdleRespawnTimer > 8) {
          for (const e of this.enemies) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.04 * dt);
        }
      } else {
        this.campIdleRespawnTimer = 0;
      }

      // 5. 投射物更新
      for (const p of this.projectiles) {
        if (!p.target || p.target.hp <= 0) { p.dead = true; continue; }
        const tx = p.target.x, ty = 1.0, tz = p.target.z;
        const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist <= p.speed * dt + 0.5) {
          this.damageEnemy(p.target, p.dmg, p.attacker, p.element || null);
          this.spawnParticles(tx, ty, tz, p.colorHex || 0xffe999, p.kind === "magic" ? 7 : 3);
          p.dead = true;
        } else {
          p.x += (dx / dist) * p.speed * dt;
          p.y += (dy / dist) * p.speed * dt;
          p.z += (dz / dist) * p.speed * dt;
        }
      }
      this.projectiles = this.projectiles.filter((p) => !p.dead);

      // 6. 掉落物 3D 弹跳物理
      for (const d of this.drops) {
        if (d.collected) continue;
        d.age += dt;
        if (d.y > 0.01 || d.vy > 0) {
          d.vy -= 18 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          d.vx *= 0.94;
          d.vz *= 0.94;
          if (d.y <= 0) {
            d.y = 0;
            d.vy = Math.abs(d.vy) > 1.8 ? -d.vy * 0.42 : 0;
            d.vx *= 0.6;
            d.vz *= 0.6;
          }
          d.z = Math.max(-5.2, Math.min(5.2, d.z));
        }
      }
      this.drops = this.drops.filter((d) => !d.collected);

      // 7. 多辆运宝马车自动兜底拾取回城
      this.updateCarts(dt);

      // 8. 飞向口袋的金币、飘字、波纹、粒子
      for (const fc of this.flyingCoins) fc.t += dt * 2.15;
      this.flyingCoins = this.flyingCoins.filter((fc) => fc.t < 1);

      for (const f of this.floats) {
        f.y += f.vy * dt;
        f.vy *= 0.93;
        f.life -= dt;
      }
      this.floats = this.floats.filter((f) => f.life > 0);

      for (const ef of this.effects) ef.life -= dt;
      this.effects = this.effects.filter((ef) => ef.life > 0);

      for (const pt of this.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.vy -= 12 * dt;
        pt.life -= dt;
      }
      this.particles = this.particles.filter((pt) => pt.life > 0);

      // 自动跟随前线镜头模式
      if (this.scene3d.followFrontline) {
        const frontX = this.allies.reduce((m, u) => ((u.state === "march" || u.state === "fight") ? Math.max(m, u.x) : m), 16);
        this.scene3d.camTargetX = Math.max(10, frontX - 2);
      }
    }

    updateCarts(dt) {
      const speed = this.getCartSpeed();
      const cap = this.getCartCapacity();
      const bonusMult = 1 + this.profile.tech.cart_cargo * 0.08;
      const available = this.drops.filter((d) => !d.collected && d.age > 0.5);

      for (const c of this.carts) {
        if (c.state === "idle") {
          if (available.length > 0) c.state = "out";
          continue;
        }
        c.bobPhase += dt * 15;
        if (c.state === "out") {
          const left = this.drops.filter((d) => !d.collected && d.age > 0.4);
          if (c.carrying.length >= cap || left.length === 0) {
            c.state = "return";
            continue;
          }
          let target = left[0];
          let bestD = Math.hypot(target.x - c.x, target.z - c.z);
          for (const d of left) {
            const dist = Math.hypot(d.x - c.x, d.z - c.z);
            if (dist < bestD) { bestD = dist; target = d; }
          }
          const dx = target.x - c.x, dz = target.z - c.z;
          const dist = Math.hypot(dx, dz) || 1;
          c.x += (dx / dist) * speed * dt;
          c.z += (dz / dist) * speed * dt;
          if (dist <= 1.35) {
            for (const d of left) {
              if (c.carrying.length >= cap) break;
              if (Math.hypot(d.x - c.x, d.z - c.z) <= 1.85) {
                d.collected = true;
                c.carrying.push({ type: d.type, amount: d.amount });
              }
            }
            if (c.carrying.length >= cap || this.drops.every((d) => d.collected)) {
              c.state = "return";
            }
          }
        } else if (c.state === "return") {
          const dx = c.homeX - c.x, dz = c.homeZ - c.z;
          const dist = Math.hypot(dx, dz) || 1;
          const sp = speed * 1.15;
          if (dist <= sp * dt + 0.35) {
            c.x = c.homeX; c.z = c.homeZ;
            if (c.carrying.length > 0) {
              let g = 0, r = 0, s = 0;
              for (const item of c.carrying) {
                if (item.type === "gold") g += Math.round(item.amount * bonusMult);
                else if (item.type === "ruby") r += item.amount;
                else if (item.type === "magicStone") s += item.amount;
              }
              c.carrying = [];
              if (g > 0) this.grantResource("gold", g, true);
              if (r > 0) this.grantResource("ruby", r, true);
              if (s > 0) this.grantResource("magicStone", s, true);
              const parts = [];
              if (g > 0) parts.push(`+${g}🪙`);
              if (r > 0) parts.push(`+${r}💎`);
              if (s > 0) parts.push(`+${s}🔷`);
              if (parts.length) {
                this.addFloat(c.homeX, 2.8, c.homeZ, `🛒 入库 ${parts.join(" ")}`, "#ffe566", 13);
                audio.cartDeposit();
              }
            }
            c.state = this.drops.length > 0 ? "out" : "idle";
          } else {
            c.x += (dx / dist) * sp * dt;
            c.z += (dz / dist) * sp * dt;
          }
        }
      }
    }

    getRenderSnapshot() {
      return {
        time: this.time,
        buildings: this.profile.buildings,
        dummies: this.dummies,
        capturedCamps: this.profile.capturedCamps,
        allies: this.allies,
        enemies: this.enemies,
        carts: this.carts,
        drops: this.drops,
        projectiles: this.projectiles,
        effects: this.effects,
        particles: this.particles,
        floats: this.floats,
        flyingCoins: this.flyingCoins,
        ralliedCount: this.allies.filter((a) => a.state === "rallied").length,
        batchTarget: this.getBatchTarget(),
        healingCount: this.allies.filter((a) => a.state === "healing").length,
        hospitalCap: this.getHospitalCap(),
        magnetRadius: this.getMagnetRadius(),
        cursorNearDrop: this.cursorNearDrop
      };
    }

    // =========================================================================
    // 云课堂账号与云端存档同步（无 CS 积分，仅保留免密账号/教师无限/热关闭）
    // =========================================================================
    getAuthHeaders() {
      const h = { "Content-Type": "application/json" };
      if (this.cloud.sessionToken) h.Authorization = `Bearer ${this.cloud.sessionToken}`;
      return h;
    }

    saveLocal() {
      try {
        const key = this.cloud.user?.userId ? `${LOCAL_SAVE_KEY}_${this.cloud.user.userId}` : LOCAL_SAVE_KEY;
        localStorage.setItem(key, JSON.stringify(this.profile));
      } catch (_) {}
    }

    loadLocal() {
      try {
        const key = this.cloud.user?.userId ? `${LOCAL_SAVE_KEY}_${this.cloud.user.userId}` : LOCAL_SAVE_KEY;
        const txt = localStorage.getItem(key) || localStorage.getItem(LOCAL_SAVE_KEY);
        if (txt) this.profile = mergeProfile(JSON.parse(txt));
      } catch (_) {}
    }

    async syncProfileToCloud() {
      this.profile.updatedAt = Date.now();
      this.saveLocal();
      if (!this.cloud.authenticated) {
        this.ui.setSaveStatus(`本地已存 (${new Date().toLocaleTimeString()})`);
        return;
      }
      if (this.cloud.saving) { this.cloud.dirty = true; return; }
      this.cloud.saving = true;
      this.cloud.dirty = false;
      try {
        const res = await fetch("/api/squire/profile", {
          method: "PUT",
          credentials: "same-origin",
          headers: this.getAuthHeaders(),
          body: JSON.stringify({ profile: this.profile })
        });
        if (res.ok) this.ui.setSaveStatus(`☁️ 云端已同步 (${new Date().toLocaleTimeString()})`);
      } catch (_) {
        this.ui.setSaveStatus("本地已存（离线）");
      } finally {
        this.cloud.saving = false;
        if (this.cloud.dirty) setTimeout(() => this.syncProfileToCloud(), 500);
      }
    }

    async loadCloudProfile() {
      try {
        const res = await fetch("/api/squire/profile?optional=1", {
          method: "GET",
          credentials: "same-origin",
          headers: this.cloud.sessionToken ? { Authorization: `Bearer ${this.cloud.sessionToken}` } : {}
        });
        if (!res.ok) throw new Error("offline");
        const data = await res.json();
        if (data.gameEnabled === false) this.setTeacherLocked(true);
        if (data.authenticated && data.self) {
          this.cloud.authenticated = true;
          this.cloud.user = data.self;
          this.cloud.isSuperAdmin = !!data.self.isSuperAdmin || String(data.self.role || "").toLowerCase() === "super_admin";
          this.cloud.isTeacher = this.cloud.isSuperAdmin || !!data.self.isTeacher || !!data.self.isAdmin || String(data.self.role || "").toLowerCase() === "teacher";
          if (data.profile) this.profile = mergeProfile(data.profile);
          else { this.loadLocal(); this.syncProfileToCloud(); }
          this.afterProfileLoaded();
          return;
        }
      } catch (_) {}
      this.loadLocal();
      this.afterProfileLoaded();
    }

    afterProfileLoaded() {
      this.rebuildDummies();
      this.syncCartCount();
      this.activeCampIndex = -1;
      this.ensureActiveCampSpawned();
      this.ui.onStateChanged();
      if (!this.profile.letterSeen.intro && !this._introPrompted) {
        this._introPrompted = true;
        this.ui.openLetter("intro");
      }
    }

    async resetSave() {
      this.profile = makeDefaultProfile();
      this.allies = [];
      this.enemies = [];
      this.drops = [];
      this.projectiles = [];
      this.carts = [];
      this.activeCampIndex = -1;
      this.rebuildDummies();
      this.syncCartCount();
      this.ensureActiveCampSpawned();
      this.saveLocal();
      if (this.cloud.authenticated) {
        try {
          await fetch("/api/squire/profile", {
            method: "POST",
            credentials: "same-origin",
            headers: this.getAuthHeaders(),
            body: JSON.stringify({ reset: true })
          });
        } catch (_) {}
      }
      this.scene3d.camTargetX = 8.5;
      this.ui.onStateChanged();
      this.ui.openLetter("intro");
    }

    setTeacherLocked(locked) {
      this.cloud.gameLocked = !!locked;
      audio.setForceMuted(this.cloud.gameLocked || !this.cloud.stageActive);
      this.ui.setTeacherLocked(this.cloud.gameLocked);
      if (this.cloud.gameLocked) this.syncProfileToCloud();
    }
  }

  window.SquireEngine = SquireEngine;
  window.SQUIRE_IS_EMBED = IS_EMBED;
})();
