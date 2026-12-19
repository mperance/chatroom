/* 《再派见习骑士来！》2.5D HD-2D 核心玩法引擎（分离排斥阵型 + 双攻击令牌外围助威 + 战后按缺额补兵 + 近战顶前/弓法绕翼 + 城墙/农田/投石机/反攻） */
(() => {
  "use strict";

  const {
    WORLD, HERO_DEFS, ELEMENT_DEFS, ELEMENT_LIST, ENEMY_DEFS,
    WALL_CONFIG, RAID_TEMPLATES, BUILDING_SLOTS, TECH_NODES, REGIONS, CAMPS
  } = window.SquireData;
  const audio = window.SquireAudio;

  const LOCAL_SAVE_KEY = "send_more_squires_v2_2d5_save";
  const urlParams = new URLSearchParams(window.location.search);
  const IS_EMBED = urlParams.get("embed") === "chatroom" || window.parent !== window;
  const VALID_JOBS = new Set(["squire", "knight", "archer", "lancer", "mage", "priest"]);
  const MAX_ATTACK_TOKENS_PER_ALLY = 2;

  function halton(index, base) {
    let result = 0;
    let f = 1 / base;
    let i = index;
    while (i > 0) {
      result += f * (i % base);
      i = Math.floor(i / base);
      f /= base;
    }
    return result;
  }

  function makeDefaultProfile() {
    const buildings = {};
    for (const s of BUILDING_SLOTS) buildings[s.id] = s.defaultLv || 0;
    const tech = {};
    for (const n of TECH_NODES) tech[n.id] = n.id === "root_decree" ? 1 : 0;
    return {
      version: 2,
      gold: 40,
      ruby: 0,
      magicStone: 0,
      capturedCamps: 0,
      prestige: 0,
      campKilled: {},
      campBossHp: {},
      wallLevel: 0,
      wallHp: 0,
      wallGarrison: [],
      raidProgress: 0,
      castleHp: 1800,
      buildings,
      tech,
      letterSeen: { intro: false, region1: false, region2: false, region3: false, king_rescued: false },
      stats: {
        totalTrained: 0, totalWaves: 0, totalKills: 0, coinsClicked: 0,
        reactionsTriggered: 0, bossKills: 0, raidsRepelled: 0, gameOvers: 0
      },
      updatedAt: Date.now()
    };
  }

  function mergeProfile(raw) {
    const p = makeDefaultProfile();
    if (!raw || typeof raw !== "object") return p;
    if (Number(raw.version) < 2 && !raw.buildings && !raw.tech) {
      p.gold = Math.max(40, Math.floor(Number(raw.gold) || 40));
      p.ruby = Math.max(0, Math.floor(Number(raw.ruby) || 0));
      p.magicStone = Math.max(0, Math.floor(Number(raw.magicStone) || 0));
      return p;
    }
    p.gold = Math.max(0, Math.min(999999999, Math.floor(Number(raw.gold) || 0)));
    p.ruby = Math.max(0, Math.min(9999999, Math.floor(Number(raw.ruby) || 0)));
    p.magicStone = Math.max(0, Math.min(9999999, Math.floor(Number(raw.magicStone) || 0)));
    p.capturedCamps = Math.max(0, Math.min(CAMPS.length, Math.floor(Number(raw.capturedCamps) || 0)));
    p.prestige = Math.max(0, Math.min(99, Math.floor(Number(raw.prestige) || 0)));
    if (raw.campKilled && typeof raw.campKilled === "object") {
      for (let i = p.capturedCamps; i < CAMPS.length; i++) {
        const arr = raw.campKilled[String(i)];
        if (Array.isArray(arr) && arr.length > 0) {
          const uniq = Array.from(new Set(arr.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 0 && n < 60)));
          if (uniq.length > 0) p.campKilled[String(i)] = uniq;
        }
      }
    }
    if (raw.campBossHp && typeof raw.campBossHp === "object") {
      for (let i = p.capturedCamps; i < CAMPS.length; i++) {
        const hp = Math.floor(Number(raw.campBossHp[String(i)]) || 0);
        if (hp > 0) p.campBossHp[String(i)] = hp;
      }
    }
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
    const defaultWallLv = p.capturedCamps >= 3 ? 1 : 0;
    p.wallLevel = Math.max(0, Math.min(WALL_CONFIG.maxLevel, Math.floor(Number(raw.wallLevel ?? defaultWallLv) || defaultWallLv)));
    if (p.capturedCamps >= 3 && p.wallLevel === 0) p.wallLevel = 1;
    const maxWHp = p.wallLevel > 0 ? WALL_CONFIG.maxHp(p.wallLevel) : 0;
    p.wallHp = raw.wallHp !== undefined
      ? Math.max(0, Math.min(maxWHp, Math.floor(Number(raw.wallHp) || 0)))
      : maxWHp;
    if (Array.isArray(raw.wallGarrison)) {
      p.wallGarrison = raw.wallGarrison.map((j) => String(j || "")).filter((j) => VALID_JOBS.has(j)).slice(0, WALL_CONFIG.maxGarrison);
    }
    p.raidProgress = Math.max(0, Math.min(100, Number.isFinite(Number(raw.raidProgress)) ? Number(raw.raidProgress) : 0));
    const maxCHp = Math.round(1800 * Math.pow(1.45, p.prestige));
    p.castleHp = raw.castleHp !== undefined
      ? Math.max(1, Math.min(maxCHp, Math.floor(Number(raw.castleHp) || maxCHp)))
      : maxCHp;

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
      this.gameOver = false;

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
      this.capturedSet = new Set();
      this.enemiesPopulated = false;
      this.wasInBattle = false;
      this.currentWaveKills = 0;
      this.lastLaunchCount = 0;
      this.cursorNearDrop = false;
      this.lastSweepAt = 0;

      // 新增：金币合并计时、城墙驻守射击、农田产出、投石机冷却/动画、魔王反攻状态
      this.coinMergeTimer = 0;
      this.wallGarrisonTimers = [0.4, 0.75, 1.1];
      this.farmTimers = {};
      this.catapultTimers = {};
      this.catapultAnims = {};
      this.raidActive = false;
      this.raidRegion = 2;

      this.rebuildDummies();
      this.syncCartCount();
    }

    isUnlimited() {
      return !!(this.cloud.isTeacher || this.cloud.isSuperAdmin);
    }

    isAutoTrainUnlocked() {
      return (this.profile.tech.auto_train || 0) > 0;
    }

    isFrontierUnlocked() {
      return this.profile.capturedCamps >= 3;
    }

    getCastleMaxHp() {
      return Math.round(1800 * Math.pow(1.45, this.profile.prestige));
    }

    getWallMaxHp() {
      const lv = this.profile.wallLevel || 0;
      if (lv <= 0) return 0;
      return Math.round(WALL_CONFIG.maxHp(lv) * Math.pow(1.45, this.profile.prestige));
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
      return Math.max(0.65, 2.3 / mult);
    }

    getCastleSpawnInterval() {
      const t = this.profile.tech;
      const cols = this.getDummyColumns();
      return Math.max(0.14, 0.50 / (1 + (cols - 1) * 0.35 + t.train_speed_2 * 0.18));
    }

    getMarchSpeedMult() {
      return 1 + this.profile.tech.march_speed * 0.14;
    }

    getHospitalCap() {
      const lv = this.profile.buildings.hospital || 0;
      if (lv <= 0) return 0;
      return 2 + lv * 2 + this.profile.tech.hospital_beds * 2;
    }

    getHospitalRate() {
      const lv = this.profile.buildings.hospital || 0;
      if (lv <= 0) return 0;
      return 0.30 + lv * 0.14;
    }

    getHospitalReviveChance() {
      return (this.profile.buildings.hospital || 0) > 0 ? 0.10 : 0;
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
      return 1 + bs * 0.16 + this.profile.tech.sharp_blades * 0.18;
    }

    getGlobalHpMult() {
      const bs = this.profile.buildings.blacksmith || 0;
      return 1 + bs * 0.14 + this.profile.tech.iron_will * 0.20;
    }

    getReactionMult() {
      const alc = this.profile.buildings.alchemy || 0;
      return 1 + alc * 0.22 + this.profile.tech.elem_affinity * 0.24;
    }

    getTotalArmyCount() {
      let n = 0;
      for (const a of this.allies) {
        if (!a._retired) n++;
      }
      return n;
    }

    getVillagePreparingCount() {
      let n = 0;
      for (const a of this.allies) {
        if (!a._retired && (a.state === "walk_to_dummy" || a.state === "train" || a.state === "walk_to_rally" || a.state === "rallied")) n++;
      }
      return n;
    }

    getRalliedCount() {
      let n = 0;
      for (const a of this.allies) if (!a._retired && a.state === "rallied") n++;
      return n;
    }

    getTrainingCount() {
      let n = 0;
      for (const a of this.allies) if (!a._retired && a.state === "train") n++;
      return n;
    }

    getActiveBattleCount() {
      let n = 0;
      for (const a of this.allies) if (!a._retired && (a.state === "march" || a.state === "fight")) n++;
      return n;
    }

    getExpeditionCount() {
      let n = 0;
      for (const a of this.allies) {
        if (!a._retired && (a.state === "march" || a.state === "fight" || a.state === "retreat")) n++;
      }
      return n;
    }

    isExpeditionActive() {
      return this.getExpeditionCount() > 0;
    }

    rebalanceRallySlots() {
      const cap = this.getBatchTarget();
      const used = new Set();
      const villageUnits = this.allies.filter((a) => !a._retired && (a.state === "rallied" || a.state === "walk_to_rally"));
      // 优先保持已占好的合法格子，避免无谓挪位
      for (const u of villageUnits) {
        if (Number.isInteger(u.rallySlot) && u.rallySlot >= 0 && u.rallySlot < cap && !used.has(u.rallySlot)) {
          used.add(u.rallySlot);
        } else {
          u.rallySlot = -1;
        }
      }
      let cursor = 0;
      for (const u of villageUnits) {
        if (u.rallySlot === -1) {
          while (used.has(cursor) && cursor < cap + 25) cursor++;
          u.rallySlot = cursor;
          used.add(cursor);
        }
        const col = Math.floor(u.rallySlot / 5);
        const row = u.rallySlot % 5;
        u.laneRow = row;
        u.rallyX = WORLD.RALLY_X - col * 1.08;
        u.rallyZ = WORLD.LANE_ZS[row];
      }
    }

    getRaiderCount() {
      let n = 0;
      for (const e of this.enemies) if (e.isRaider && e.hp > 0) n++;
      return n;
    }

    // =========================================================================
    // 5 排 × N 列木桩管理、手动/自动训兵 & 手动发兵控制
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
          state: "idle",
          carrying: [],
          bobPhase: idx * 1.4
        });
      }
    }

    rollPromotedJob(preferRanged = false) {
      const b = this.profile.buildings;
      const jobBuildings = [
        { job: "knight", lv: b.barracks_knight || 0 },
        { job: "archer", lv: b.barracks_archer || 0 },
        { job: "lancer", lv: b.barracks_lancer || 0 },
        { job: "mage", lv: b.barracks_mage || 0 },
        { job: "priest", lv: b.barracks_priest || 0 }
      ].filter((item) => item.lv > 0 && (!preferRanged || item.job !== "priest"));

      if (jobBuildings.length === 0) return "squire";

      const pool = jobBuildings.map((jb) => {
        let w = jb.job === "priest" ? (1 + jb.lv * 2) : (2 + jb.lv * 2);
        if (preferRanged && (jb.job === "archer" || jb.job === "mage")) w *= 2.4;
        return { job: jb.job, weight: w };
      });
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
      if (this.isExpeditionActive() || this.getTotalArmyCount() >= this.getBatchTarget()) return null;
      const def = HERO_DEFS.squire;
      const unit = {
        id: this.nextId++,
        side: "ally",
        jobId: "squire",
        def,
        x: WORLD.CASTLE_X + 3.2,
        z: dummy.z * 0.45 + (Math.random() - 0.5) * 0.8,
        laneRow: dummy.row,
        dummyId: dummy.id,
        rallySlot: dummy.col * 5 + dummy.row,
        rallyX: WORLD.RALLY_X - dummy.col * 1.08,
        rallyZ: dummy.z,
        hp: Math.round(def.hp * this.getGlobalHpMult()),
        maxHp: Math.round(def.hp * this.getGlobalHpMult()),
        atk: Math.round(def.atk * this.getGlobalAtkMult()),
        range: def.range,
        speed: def.speed,
        cd: def.cd,
        atkTimer: 0.15,
        trainProgress: 0,
        state: "walk_to_dummy",
        hitFlash: 0,
        atkAnim: 0,
        walkPhase: Math.random() * 6,
        kills: 0,
        stars: 0,
        inspiredTimer: 0,
        chargeTimer: 0,
        _retired: false
      };
      dummy.occupantId = unit.id;
      this.allies.push(unit);
      return unit;
    }

    manualTrainClick(specificDummyId = null) {
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, reason: "locked", message: "当前不可操作" };
      if (this.isExpeditionActive()) {
        return {
          ok: false,
          reason: "in_battle",
          message: `⚔️ 前线骑士团正在出征作战！待本波出征结束后将按缺额补兵，避免兵力叠加。`
        };
      }
      const target = this.getBatchTarget();
      const totalArmy = this.getTotalArmyCount();

      if (specificDummyId) {
        const d = this.dummies.find((item) => item.id === specificDummyId);
        if (d && d.occupantId) {
          const occ = this.allies.find((a) => a.id === d.occupantId && a.state === "train");
          if (occ) {
            occ.trainProgress = Math.min(1, occ.trainProgress + 0.38);
            d.shake = 0.24;
            this.spawnParticles(d.x, 0.8, d.z, 0xffe066, 5);
            this.addFloat(d.x, 1.8, d.z, "⚡ 特训加速!", "#ffe87a", 12);
            audio.dummyTap();
            if (occ.trainProgress >= 1) this.completeTrainingAndClassChange(occ);
            return { ok: true, action: "boost" };
          }
        }
      }

      if (totalArmy < target) {
        let freeDummy = specificDummyId
          ? this.dummies.find((d) => d.id === specificDummyId && !d.occupantId)
          : null;
        if (!freeDummy) freeDummy = this.dummies.find((d) => !d.occupantId);
        if (freeDummy) {
          const spawned = this.spawnRecruitForDummy(freeDummy);
          if (spawned) {
            this.spawnRing(WORLD.CASTLE_X + 3.2, 0, 0x67c8ff, 2.2);
            this.spawnParticles(freeDummy.x, 0.8, freeDummy.z, 0x77d0ff, 4);
            this.addFloat(WORLD.CASTLE_X + 3.4, 2.4, 0, `🗡️ 补兵招募 (${totalArmy + 1}/${target})`, "#8fe0ff", 12);
            audio.dummyTap();
            return { ok: true, action: "spawn" };
          }
        }
      }

      const trainingAllies = this.allies.filter((a) => !a._retired && a.state === "train");
      if (trainingAllies.length > 0) {
        for (const u of trainingAllies) {
          u.trainProgress = Math.min(1, u.trainProgress + 0.28);
          const d = this.dummies.find((item) => item.id === u.dummyId);
          if (d) {
            d.shake = 0.22;
            this.spawnParticles(d.x, 0.8, d.z, 0xffe066, 3);
          }
          if (u.trainProgress >= 1) this.completeTrainingAndClassChange(u);
        }
        audio.dummyTap();
        return { ok: true, action: "boost_all" };
      }

      const rallied = this.getRalliedCount();
      if (rallied >= target) {
        return {
          ok: false,
          reason: "full",
          message: `已满编集结 (${rallied}/${target})！快点「🎺 立即发兵」吹号冲锋！`
        };
      }
      return { ok: true, action: "walking" };
    }

    completeTrainingAndClassChange(unit) {
      const newJob = this.rollPromotedJob(false);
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

      const dummy = this.dummies.find((d) => d.id === unit.dummyId);
      if (dummy && dummy.occupantId === unit.id) dummy.occupantId = null;
      unit.dummyId = null;
      this.rebalanceRallySlots();

      this.profile.stats.totalTrained += 1;
      if (newJob !== "squire") {
        this.spawnRing(unit.x, unit.z, 0xffe066, 1.2);
        this.spawnParticles(unit.x, 0.7, unit.z, 0xffe066, 6);
        this.addFloat(unit.x, 1.8, unit.z, `✨ ${def.name}!`, "#ffe47a", 11);
        audio.classPromote();
      } else {
        this.spawnParticles(unit.x, 0.7, unit.z, 0x99d6ff, 3);
      }

      // 通关图一后，每次造兵都会累计「魔王反攻蓄力条」，蓄满 100% 发动区域怪群+小Boss反推！
      if (this.isFrontierUnlocked() && !this.raidActive && !this.gameOver) {
        const gain = Math.max(2.5, 6.2 - this.getDummyColumns() * 0.75);
        this.profile.raidProgress = Math.min(100, Number((this.profile.raidProgress + gain).toFixed(2)));
        if (this.profile.raidProgress >= 100) {
          this.triggerCounterattackRaid();
        }
      }
    }

    launchRalliedWave() {
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, message: "当前不可出征" };
      const activeExp = this.getExpeditionCount();
      if (activeExp > 0) {
        return {
          ok: false,
          reason: "in_battle",
          message: `前线尚有 ${activeExp} 名骑士正在出征/撤回中！请等本波出征结束后再派下一波。`
        };
      }
      if (this.enemies.length === 0) {
        return { ok: false, reason: "no_enemies", message: "全图怪物已清空！点击凯旋弹窗可开启下一周目远征！" };
      }

      const readyUnits = this.allies.filter((a) => !a._retired && a.state === "rallied").slice(0, this.getBatchTarget());
      if (readyUnits.length === 0) {
        return {
          ok: false,
          reason: "no_ready",
          message: this.isAutoTrainUnlocked()
            ? "右侧集结线暂无就绪士兵，稍等片刻木桩补兵完成即刻到位！"
            : "还没有就绪士兵！先点击「🗡️ 点击训兵」或蓝城堡/木桩训练骑士！"
        };
      }

      const chargeDur = this.profile.tech.charge_banner > 0 ? 8.0 : 0;
      for (const u of readyUnits) {
        u.state = "march";
        u.rallySlot = -1;
        if (chargeDur > 0) u.chargeTimer = chargeDur;
      }
      this.wasInBattle = true;
      this.lastLaunchCount = readyUnits.length;
      this.currentWaveKills = 0;
      this.profile.stats.totalWaves += 1;
      this.spawnRing(WORLD.RALLY_X, 0, 0xffe066, 5.5);
      this.addFloat(WORLD.RALLY_X, 3.0, 0, `🎺 ${readyUnits.length} 人骑士团出征!!`, "#ffe67a", 15);
      audio.marchHorn();
      return { ok: true, count: readyUnits.length };
    }

    retreatActiveWave() {
      let count = 0;
      for (const a of this.allies) {
        if (a.state === "march" || a.state === "fight") {
          a.state = "retreat";
          a._manualRetreat = true;
          count++;
        }
      }
      if (count > 0) {
        this.addFloat(WORLD.RALLY_X + 4, 2.8, 0, `🏳️ 召回 ${count} 名骑士回城重整`, "#ffd682", 14);
        return { ok: true, count };
      }
      return { ok: false, count: 0 };
    }

    // =========================================================================
    // 边界主城墙（X = 48.0，驻守 3 兵）+ 魔王反攻事件 + 城堡失守游戏结束！
    // =========================================================================
    ensureFrontierInitialized() {
      if (!this.isFrontierUnlocked()) return;
      if ((this.profile.wallLevel || 0) <= 0) {
        this.profile.wallLevel = 1;
        this.profile.wallHp = this.getWallMaxHp();
      }
      if (!Array.isArray(this.profile.wallGarrison) || this.profile.wallGarrison.length === 0) {
        this.profile.wallGarrison = [
          this.rollPromotedJob(true),
          this.rollPromotedJob(true),
          this.rollPromotedJob(true)
        ];
      }
    }

    upgradeWall() {
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, message: "当前不可操作" };
      if (!this.isFrontierUnlocked()) return { ok: false, message: "通关图一（迷雾森林）后解锁边界主城墙！" };
      const lv = this.profile.wallLevel || 1;
      if (lv >= WALL_CONFIG.maxLevel) return { ok: false, message: "边界主城墙已达满级！" };
      const cost = WALL_CONFIG.upgradeCost(lv);
      if (!this.canAfford(cost)) return { ok: false, message: "资源不足，快收割农田或战利品金币吧！" };

      this.spend(cost);
      this.profile.wallLevel = lv + 1;
      this.profile.wallHp = this.getWallMaxHp();
      audio.build();
      this.spawnRing(WORLD.WALL_X, 0, 0x76d6ff, 5.0);
      this.spawnParticles(WORLD.WALL_X, 2.2, 0, 0xffe066, 18);
      this.addFloat(WORLD.WALL_X, 4.4, 0, `🏰 主城墙升至 Lv.${lv + 1} (满血修复)!`, "#8ce4ff", 15);
      this.syncProfileToCloud("wall_upgrade");
      this.ui.onStateChanged();
      return { ok: true, level: lv + 1 };
    }

    repairWall() {
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, message: "当前不可操作" };
      if (!this.isFrontierUnlocked() || this.profile.wallLevel <= 0) return { ok: false, message: "尚未建造主城墙" };
      const maxHp = this.getWallMaxHp();
      if (this.profile.wallHp >= maxHp) return { ok: false, message: "城墙完好无损，无需修复！" };
      const missingRatio = (maxHp - this.profile.wallHp) / maxHp;
      const cost = WALL_CONFIG.repairCost(this.profile.wallLevel, missingRatio);
      if (!this.canAfford(cost)) return { ok: false, message: "金币不足以修复城墙！" };

      this.spend(cost);
      this.profile.wallHp = maxHp;
      audio.build();
      this.spawnRing(WORLD.WALL_X, 0, 0x6bffa8, 4.5);
      this.addFloat(WORLD.WALL_X, 4.2, 0, "🔧 主城墙已完全修复!", "#82ffae", 14);
      this.syncProfileToCloud("wall_repair");
      this.ui.onStateChanged();
      return { ok: true };
    }

    recruitWallGarrison() {
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, message: "当前不可操作" };
      if (!this.isFrontierUnlocked() || this.profile.wallLevel <= 0) return { ok: false, message: "尚未解锁主城墙" };
      const cost = WALL_CONFIG.garrisonCost(this.profile.wallLevel);
      if (!this.canAfford(cost)) return { ok: false, message: "金币不足以换装驻守士兵！" };

      this.spend(cost);
      this.profile.wallGarrison = [
        this.rollPromotedJob(true),
        this.rollPromotedJob(true),
        this.rollPromotedJob(true)
      ];
      audio.classPromote();
      this.spawnRing(WORLD.WALL_X, 0, 0xffe066, 4.0);
      this.addFloat(WORLD.WALL_X, 4.3, 0, "🛡️ 3 名新守城精锐已登上城墙!", "#ffe682", 14);
      this.syncProfileToCloud("wall_garrison");
      this.ui.onStateChanged();
      return { ok: true, garrison: this.profile.wallGarrison.slice() };
    }

    getCurrentRaidRegion() {
      const cap = this.profile.capturedCamps;
      if (cap >= 9) return 4;
      if (cap >= 6) return 3;
      return 2;
    }

    triggerCounterattackRaid() {
      if (this.raidActive || this.gameOver) return false;
      this.raidActive = true;
      this.profile.raidProgress = 100;
      const regionId = this.getCurrentRaidRegion();
      this.raidRegion = regionId;
      const tpl = RAID_TEMPLATES[regionId] || RAID_TEMPLATES[2];
      const spawnStart = regionId === 2 ? 56.5 : (regionId === 3 ? 64.0 : 72.0);
      const prestigeHpScale = Math.pow(2.45, this.profile.prestige);
      const prestigeAtkScale = Math.pow(1.75, this.profile.prestige);

      const spawnedRaiders = [];
      tpl.enemies.forEach((eid, idx) => {
        const def = ENEMY_DEFS[eid] || ENEMY_DEFS.wolf;
        const isBoss = !!def.boss;
        const x = spawnStart + (isBoss ? 7.2 : halton(idx + 3, 2) * 6.8);
        const z = isBoss ? 0 : (halton(idx + 3, 3) - 0.5) * 8.2;
        const maxHp = Math.round(def.hp * prestigeHpScale);
        const atk = Math.round(def.atk * prestigeAtkScale);
        const raider = {
          id: this.nextId++,
          side: "enemy",
          enemyId: def.id,
          def,
          campIdx: -1,
          slotIdx: -1,
          isRaider: true,
          homeX: WORLD.CASTLE_X + 4.5,
          homeZ: z,
          x,
          z,
          hp: maxHp,
          maxHp,
          atk,
          range: def.range,
          speed: def.speed * 1.04,
          cd: def.cd,
          atkTimer: 0.35,
          hitFlash: 0,
          atkAnim: 0,
          walkPhase: idx * 0.9,
          element: null,
          elementTimer: 0,
          poisonTick: 0,
          slowTimer: 0,
          provokedTimer: 999,
          aggroTargetId: null,
          _tokenAllyId: null,
          targetAlly: null,
          combatRole: "idle",
          boss: isBoss,
          elite: !!def.elite
        };
        spawnedRaiders.push(raider);
      });
      this.relaxEnemyFormation(spawnedRaiders, spawnStart - 0.5, spawnStart + 8.5);
      this.enemies.push(...spawnedRaiders);

      this.scene3d.screenShake = Math.max(this.scene3d.screenShake, 0.5);
      audio.marchHorn();
      this.addFloat(WORLD.WALL_X, 5.0, 0, `🚨 魔王反攻！【${tpl.name}】杀向城墙!!`, "#ff6363", 17);
      this.ui.showToast(`🚨 警报！造兵引来【${tpl.name}】（含反攻小Boss）正向边界城墙与蓝城堡反推！`);
      this.ui.onStateChanged();
      return true;
    }

    onRaidRepelled() {
      const tpl = RAID_TEMPLATES[this.raidRegion] || RAID_TEMPLATES[2];
      this.raidActive = false;
      this.profile.raidProgress = 0;
      this.profile.stats.raidsRepelled = (this.profile.stats.raidsRepelled || 0) + 1;

      const goldTotal = Math.round(tpl.rewardGold * this.getGoldValueMult());
      this.spawnDrop(WORLD.WALL_X + 2.0, 0, "gold", goldTotal, true, 3);
      this.spawnDrop(WORLD.WALL_X + 1.5, -1.2, "ruby", Math.max(1, Math.round(tpl.rewardRuby * this.getGemBonusMult())), true, 2);
      this.spawnDrop(WORLD.WALL_X + 1.5, 1.2, "magicStone", Math.max(1, Math.round(tpl.rewardStone * this.getGemBonusMult())), true, 2);

      // 击退反攻后为蓝城堡略微修复 20% 血量
      this.profile.castleHp = Math.min(this.getCastleMaxHp(), this.profile.castleHp + Math.round(this.getCastleMaxHp() * 0.20));

      audio.campCapture();
      this.spawnRing(WORLD.WALL_X, 0, 0x6bffa8, 7.5);
      this.addFloat(WORLD.WALL_X, 4.6, 0, "🛡️ 击退魔王反攻！赏赐大宝箱!", "#7dffb0", 16);
      this.ui.showToast("🛡️ 守城大捷！已成功击退魔王反攻，反攻蓄力条清零！");
      this.syncProfileToCloud("raid_repelled");
      this.ui.onStateChanged();
    }

    triggerGameOver() {
      if (this.gameOver) return;
      this.gameOver = true;
      this.raidActive = false;
      this.profile.castleHp = 0;
      this.profile.stats.gameOvers = (this.profile.stats.gameOvers || 0) + 1;
      this.scene3d.screenShake = 0.85;
      this.spawnRing(WORLD.CASTLE_X + 1.5, 0, 0xff2f44, 10.0);
      this.spawnParticles(WORLD.CASTLE_X + 1.5, 2.5, 0, 0xff4c4c, 32);
      this.ui.openGameOver();
    }

    // 蓝城堡被攻破后的结算重开：永久保留【完整科技树】，其他建筑/城墙/关卡/资源全部清零！
    restartAfterGameOver() {
      const keptTech = { ...this.profile.tech };
      const keptPrestige = this.profile.prestige;
      const keptStats = { ...this.profile.stats };

      const fresh = makeDefaultProfile();
      fresh.tech = keptTech;
      fresh.prestige = keptPrestige;
      fresh.stats = keptStats;
      fresh.letterSeen.intro = true;
      fresh.castleHp = Math.round(1800 * Math.pow(1.45, keptPrestige));

      this.profile = fresh;
      this.gameOver = false;
      this.raidActive = false;
      this.wasInBattle = false;
      this.currentWaveKills = 0;
      this.allies = [];
      this.enemies = [];
      this.drops = [];
      this.projectiles = [];
      this.carts = [];
      this.enemiesPopulated = false;

      this.rebuildDummies();
      this.syncCartCount();
      this.spawnAllUncapturedCamps();
      this.scene3d.camTargetX = 8.5;
      this.syncProfileToCloud("gameover_restart");
      this.ui.onStateChanged();
      this.ui.showToast("🔥 已保留全部科技树重建王国！其余建筑与地图已清零，再派见习骑士来！");
    }

    updateWallAndFrontier(dt) {
      if (!this.isFrontierUnlocked()) return;

      // 1. 边界主城墙上的 3 名驻守士兵自动射击射程内（14.5格）的敌军/反攻怪物！
      if (this.profile.wallLevel > 0 && this.profile.wallHp > 0 && this.profile.wallGarrison.length > 0) {
        const wallSlotsZ = [-3.1, 0, 3.1];
        const wallAtkBoost = 1 + (this.profile.wallLevel - 1) * 0.24;
        for (let i = 0; i < Math.min(3, this.profile.wallGarrison.length); i++) {
          this.wallGarrisonTimers[i] = (this.wallGarrisonTimers[i] || 0.3) - dt;
          if (this.wallGarrisonTimers[i] > 0) continue;

          const jobId = this.profile.wallGarrison[i];
          const def = HERO_DEFS[jobId] || HERO_DEFS.archer;
          const gz = wallSlotsZ[i];
          // 优先锁定反攻怪物，其次锁定墙前普通怪物（射程 15 格）
          let tgt = null;
          let bestScore = Infinity;
          for (const e of this.enemies) {
            if (e.hp <= 0) continue;
            const d = Math.hypot(e.x - WORLD.WALL_X, (e.z - gz) * 0.7);
            if (d <= 15.0) {
              const sc = d - (e.isRaider ? 8.0 : 0);
              if (sc < bestScore) { bestScore = sc; tgt = e; }
            }
          }
          if (tgt) {
            const jobLv = this.getJobBuildingLevel(jobId);
            const dmg = Math.max(12, Math.round(def.atk * 1.15 * this.getGlobalAtkMult() * (1 + jobLv * 0.18) * wallAtkBoost));
            this.wallGarrisonTimers[i] = Math.max(0.45, def.cd * 0.92);
            const isMagic = jobId === "mage";
            const elem = isMagic ? this.chooseSmartMageElement(tgt) : null;
            this.projectiles.push({
              id: this.nextId++,
              x: WORLD.WALL_X + 0.3,
              y: 3.1,
              z: gz,
              target: tgt,
              attacker: null,
              speed: isMagic ? 19 : 24,
              dmg,
              kind: isMagic ? "magic" : "arrow",
              element: elem,
              colorHex: isMagic ? parseInt(ELEMENT_DEFS[elem].color.slice(1), 16) : 0xffe999
            });
            if (isMagic) audio.magic();
            else audio.arrow();
          } else {
            this.wallGarrisonTimers[i] = 0.25;
          }
        }
      }

      // 2. 图一两侧「黄金农田」纯经济定时爆金币堆！
      for (const slot of BUILDING_SLOTS) {
        if (slot.category === "farm") {
          const lv = this.profile.buildings[slot.id] || 0;
          if (lv <= 0) continue;
          const interval = Math.max(1.8, 4.4 - lv * 0.22);
          this.farmTimers[slot.id] = (this.farmTimers[slot.id] ?? interval * 0.5) - dt;
          if (this.farmTimers[slot.id] <= 0) {
            this.farmTimers[slot.id] = interval;
            const baseGold = (slot.id.endsWith("2") ? 32 : 28) + lv * (slot.id.endsWith("2") ? 28 : 26);
            const totalGold = Math.round(baseGold * this.getGoldValueMult());
            const dropZ = slot.row === "north" ? -4.4 : 4.4;
            const pieces = 2;
            for (let k = 0; k < pieces; k++) {
              this.spawnDrop(slot.x + (Math.random() - 0.5) * 1.6, dropZ + (Math.random() - 0.5) * 0.7, "gold", Math.max(4, Math.round(totalGold / pieces)), false, 1);
            }
            this.spawnParticles(slot.x, 1.0, slot.z, 0xffe055, 4);
          }
        } else if (slot.category === "catapult") {
          // 3. 图一两侧「守城投石机」自动远程 AOE 巨石轰炸（射程 26 格，覆盖整个主城墙前后！）
          if (this.catapultAnims[slot.id] > 0) {
            this.catapultAnims[slot.id] = Math.max(0, this.catapultAnims[slot.id] - dt);
          }
          const lv = this.profile.buildings[slot.id] || 0;
          if (lv <= 0) continue;
          const cd = Math.max(1.5, 3.4 - lv * 0.16);
          this.catapultTimers[slot.id] = (this.catapultTimers[slot.id] ?? 0.8) - dt;
          if (this.catapultTimers[slot.id] <= 0) {
            let tgt = null;
            let bestScore = Infinity;
            for (const e of this.enemies) {
              if (e.hp <= 0) continue;
              const d = Math.hypot(e.x - slot.x, (e.z - slot.z) * 0.5);
              if (d <= 26.0) {
                const sc = d - (e.isRaider ? 14.0 : 0) - (e.boss ? 4.0 : 0);
                if (sc < bestScore) { bestScore = sc; tgt = e; }
              }
            }
            if (tgt) {
              this.catapultTimers[slot.id] = cd;
              this.catapultAnims[slot.id] = 0.45;
              const dmg = Math.round(140 * (1 + (lv - 1) * 0.55) * this.getGlobalAtkMult());
              const splashRadius = 4.2 + lv * 0.2;
              this.projectiles.push({
                id: this.nextId++,
                sx: slot.x, sy: 2.1, sz: slot.z,
                x: slot.x, y: 2.1, z: slot.z,
                tx: tgt.x, ty: 0.4, tz: tgt.z,
                target: tgt,
                attacker: null,
                t: 0,
                duration: 0.72,
                arcHeight: 6.2,
                dmg,
                splashRadius,
                kind: "boulder",
                colorHex: 0x8f877d
              });
              audio.hit();
            } else {
              this.catapultTimers[slot.id] = 0.3;
            }
          }
        }
      }
    }

    // =========================================================================
    // 全图 12 据点 282 只微缩怪物同步平铺 & 击杀进度持久保留！
    // =========================================================================
    relaxEnemyFormation(units, minX, maxX) {
      for (let iter = 0; iter < 8; iter++) {
        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          const ru = u.boss ? 0.96 : (u.elite ? 0.58 : 0.48);
          for (let j = i + 1; j < units.length; j++) {
            const v = units[j];
            const minD = ru + (v.boss ? 0.96 : (v.elite ? 0.58 : 0.48));
            const dx = u.x - v.x;
            const dz = u.z - v.z;
            const d = Math.hypot(dx, dz);
            if (d < minD) {
              const ang = d < 0.001 ? ((u.id * 2.39996) % (Math.PI * 2)) : 0;
              const nx = d < 0.001 ? Math.cos(ang) : dx / d;
              const nz = d < 0.001 ? Math.sin(ang) : dz / d;
              const push = (minD - Math.max(0.001, d)) * 0.52;
              if (!u.boss) { u.x += nx * push; u.z += nz * push; }
              if (!v.boss) { v.x -= nx * push; v.z -= nz * push; }
            }
          }
        }
        for (const u of units) {
          if (!u.boss) {
            u.x = Math.max(minX, Math.min(maxX, u.x));
            u.z = Math.max(-4.35, Math.min(4.35, u.z));
          }
          if (!u.isRaider) {
            u.homeX = u.x;
            u.homeZ = u.z;
          }
        }
      }
    }

    spawnAllUncapturedCamps() {
      this.enemies = [];
      this.capturedSet = new Set();
      this.raidActive = false;
      for (let i = 0; i < this.profile.capturedCamps; i++) this.capturedSet.add(i);

      const prestigeHpScale = Math.pow(2.45, this.profile.prestige);
      const prestigeAtkScale = Math.pow(1.75, this.profile.prestige);

      for (let idx = this.profile.capturedCamps; idx < CAMPS.length; idx++) {
        const camp = CAMPS[idx];
        const killedArr = this.profile.campKilled[String(idx)] || [];
        const killedSet = new Set(killedArr);
        const list = camp.enemies;

        const campUnits = [];
        list.forEach((eid, slotIdx) => {
          if (killedSet.has(slotIdx)) return;
          const def = ENEMY_DEFS[eid] || ENEMY_DEFS.slime;
          const isBoss = !!def.boss;
          // Halton 低差异散点 + 8 轮分离排斥松弛：彻底告别斜线/叠罗汉，自然成阵平铺整条大道！
          const hx = halton(slotIdx + 1 + idx * 31, 2);
          const hz = halton(slotIdx + 1 + idx * 31, 3);
          const x = isBoss ? (camp.maxX - 0.5) : (camp.minX + 0.3 + hx * (camp.maxX - camp.minX - 0.8));
          const laneZ = isBoss ? 0 : (hz - 0.5) * 8.4;
          const maxHp = Math.round(def.hp * prestigeHpScale);
          const savedBossHp = isBoss ? (this.profile.campBossHp[String(idx)] || 0) : 0;
          const hp = savedBossHp > 0 ? Math.min(maxHp, savedBossHp) : maxHp;
          const atk = Math.round(def.atk * prestigeAtkScale);

          campUnits.push({
            id: this.nextId++,
            side: "enemy",
            enemyId: def.id,
            def,
            campIdx: idx,
            slotIdx,
            isRaider: false,
            homeX: x,
            homeZ: laneZ,
            x,
            z: laneZ,
            hp,
            maxHp,
            atk,
            range: def.range,
            speed: def.speed,
            cd: def.cd,
            atkTimer: 0.30,
            hitFlash: 0,
            atkAnim: 0,
            walkPhase: (slotIdx * 1.3 + idx) % 6.28,
            element: null,
            elementTimer: 0,
            poisonTick: 0,
            slowTimer: 0,
            provokedTimer: 0,
            aggroTargetId: null,
            _tokenAllyId: null,
            targetAlly: null,
            combatRole: "idle",
            boss: isBoss,
            elite: !!def.elite
          });
        });

        if (campUnits.length === 0) {
          this.capturedSet.add(idx);
        } else {
          this.relaxEnemyFormation(campUnits, camp.minX, camp.maxX);
          this.enemies.push(...campUnits);
        }
      }

      this.recomputeContiguousCapturedCamps();
      this.ensureFrontierInitialized();
      this.enemiesPopulated = true;
    }

    recomputeContiguousCapturedCamps() {
      let c = this.profile.capturedCamps;
      while (c < CAMPS.length && this.capturedSet.has(c)) {
        delete this.profile.campKilled[String(c)];
        delete this.profile.campBossHp[String(c)];
        c++;
      }
      this.profile.capturedCamps = c;
    }

    snapshotBossHps() {
      for (const e of this.enemies) {
        if (!e.isRaider && e.boss && e.hp > 0 && e.hp < e.maxHp) {
          this.profile.campBossHp[String(e.campIdx)] = Math.ceil(e.hp);
        }
      }
    }

    onCampCaptured(camp) {
      if (this.capturedSet.has(camp.idx)) return;
      const wasFrontierUnlocked = this.isFrontierUnlocked();
      this.capturedSet.add(camp.idx);
      delete this.profile.campKilled[String(camp.idx)];
      delete this.profile.campBossHp[String(camp.idx)];
      this.recomputeContiguousCapturedCamps();

      // 首次通关图一（占领第 3 据点森林巨熊）：立即筑起边界主城墙 + 驻守 3 兵 + 解锁 6 块农田/投石机地皮！
      if (!wasFrontierUnlocked && this.isFrontierUnlocked()) {
        this.ensureFrontierInitialized();
        this.spawnRing(WORLD.WALL_X, 0, 0x76d6ff, 9.0);
        this.spawnParticles(WORLD.WALL_X, 2.5, 0, 0xffe066, 26);
        this.addFloat(WORLD.WALL_X, 4.8, 0, "🏰 边界主城墙已建成！两侧农田/投石机地皮解锁!", "#8ce4ff", 16);
      }

      audio.campCapture();
      this.scene3d.screenShake = Math.max(this.scene3d.screenShake, camp.isBoss ? 0.55 : 0.25);
      this.spawnRing(camp.x, 0, 0x4cc4ff, camp.isBoss ? 8.5 : 5.5);
      this.addFloat(camp.x, 3.6, 0, `🚩 占领【${camp.name}】!`, "#7fe6ff", 16);

      // 爆出合并友好的金币喷泉！
      const coinPiles = (camp.isBoss ? 12 : 7) + this.profile.tech.loot_fountain;
      const totalGold = Math.round(camp.goldFountain * this.getGoldValueMult());
      const eachGold = Math.max(4, Math.round(totalGold / coinPiles));
      for (let i = 0; i < coinPiles; i++) {
        this.spawnDrop(camp.x, (Math.random() - 0.5) * 4.2, "gold", eachGold, camp.isBoss, camp.isBoss ? 2 : 1);
      }
      const rubyCnt = Math.max(0, Math.round((camp.ruby || 0) * this.getGemBonusMult()));
      const stoneCnt = Math.max(0, Math.round((camp.stone || 0) * this.getGemBonusMult()));
      if (rubyCnt > 0) this.spawnDrop(camp.x, -1.2, "ruby", rubyCnt, true, rubyCnt >= 4 ? 2 : 1);
      if (stoneCnt > 0) this.spawnDrop(camp.x, 1.2, "magicStone", stoneCnt, true, stoneCnt >= 4 ? 2 : 1);

      this.syncProfileToCloud("camp_capture");
      this.ui.onStateChanged();

      if (camp.idx === 2 && !this.profile.letterSeen.region1) {
        this.ui.openLetter("region1");
      } else if (camp.idx === 5 && !this.profile.letterSeen.region2) {
        this.ui.openLetter("region2");
      } else if (camp.idx === 8 && !this.profile.letterSeen.region3) {
        this.ui.openLetter("region3");
      } else if (camp.isFinal) {
        audio.victoryFanfare();
        this.ui.openVictory();
      }
    }

    startNextPrestige() {
      this.profile.prestige += 1;
      this.profile.capturedCamps = 0;
      this.profile.campKilled = {};
      this.profile.campBossHp = {};
      this.profile.raidProgress = 0;
      this.profile.castleHp = this.getCastleMaxHp();
      this.raidActive = false;
      this.wasInBattle = false;
      for (const a of this.allies) {
        if (a.state === "march" || a.state === "fight") {
          a.x = WORLD.RALLY_X;
          a.z = WORLD.LANE_ZS[a.laneRow % 5];
          a.hp = a.maxHp;
          a.state = "rallied";
        }
      }
      this.spawnAllUncapturedCamps();
      this.syncProfileToCloud("prestige");
      this.ui.onStateChanged();
      this.ui.showToast(`🔥 已开启第 ${this.profile.prestige + 1} 周目远征！全图近三百怪重整，金币收益飙升！`);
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

      if ((existing === "fire" && elem === "ice") || (existing === "ice" && elem === "fire")) {
        target.element = null;
        target.elementTimer = 0;
        const meltScale = 2.1 + t.elem_melt * 0.35;
        const burst = Math.round(baseDamage * meltScale * rMult);
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, 1.7, target.z, `💥 融化! -${burst}`, "#ff9642", 14);
        this.spawnRing(target.x, target.z, 0xff8c42, 3.2);
        this.spawnParticles(target.x, 0.8, target.z, 0xff7733, 10);
        this.spawnParticles(target.x, 0.8, target.z, 0x6ee8ff, 6);
        this.triggerElementStormBonus(target);
        audio.reaction();
        return burst;
      }

      if ((existing === "thunder" && elem === "poison") || (existing === "poison" && elem === "thunder")) {
        target.element = null;
        target.elementTimer = 0;
        const radius = 5.5 + t.elem_overload * 0.8;
        const aoeDmg = Math.round(baseDamage * (1.5 + t.elem_overload * 0.28) * rMult);
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, 1.7, target.z, `🌩️ 剧毒超载!`, "#d87cff", 14);
        this.spawnRing(target.x, target.z, 0xcf63ff, radius);
        this.spawnParticles(target.x, 0.8, target.z, 0xbf5eff, 10);
        this.triggerElementStormBonus(target);
        audio.reaction();
        for (const e of this.enemies) {
          if (e.id !== target.id && e.hp > 0 && Math.hypot(e.x - target.x, e.z - target.z) <= radius) {
            this.damageEnemy(e, aoeDmg, attacker, null, true);
          }
        }
        return Math.round(baseDamage * 1.55 * rMult);
      }

      if ((elem === "wind" && existing && existing !== "wind") || (existing === "wind" && elem !== "wind")) {
        const spreadElem = elem === "wind" ? existing : elem;
        const radius = 6.2 + t.elem_swirl * 0.8;
        const swirlDmg = Math.round(baseDamage * (0.95 + t.elem_swirl * 0.26) * rMult);
        target.element = spreadElem;
        target.elementTimer = 6.0;
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, 1.7, target.z, `🌀 扩散·${ELEMENT_DEFS[spreadElem].name}!`, "#6bffcf", 14);
        this.spawnRing(target.x, target.z, 0x5ff2b6, radius);
        this.spawnParticles(target.x, 0.8, target.z, 0x5ff2b6, 8);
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
      const critChance = 0.05 + Math.min(0.45, alc * 0.03);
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

      if (attacker && attacker.side === "ally") {
        enemy.provokedTimer = 7.0;
        enemy.aggroTargetId = attacker.id;
        for (const other of this.enemies) {
          if (other.id !== enemy.id && other.hp > 0 && other.campIdx === enemy.campIdx) {
            if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= 2.6) {
              other.provokedTimer = Math.max(other.provokedTimer || 0, 4.5);
              if (!other.aggroTargetId) other.aggroTargetId = attacker.id;
            }
          }
        }
      }

      this.addFloat(
        enemy.x + (Math.random() - 0.5) * 0.45,
        (enemy.boss ? 1.8 : 1.15),
        enemy.z,
        isCrit ? `暴击! -${dmg}` : `-${dmg}`,
        isCrit ? "#ffe152" : (element ? ELEMENT_DEFS[element].color : "#ffffff"),
        isCrit ? 13 : 10
      );

      if (enemy.hp <= 0) {
        this.onEnemyKilled(enemy, attacker);
      }
    }

    onEnemyKilled(enemy, attacker) {
      this.profile.stats.totalKills += 1;
      this.currentWaveKills += 1;
      this.spawnParticles(enemy.x, 0.7, enemy.z, parseInt(enemy.def.color.slice(1), 16) || 0xffffff, enemy.boss ? 16 : 6);

      if (!enemy.isRaider && enemy.campIdx >= 0) {
        const campKey = String(enemy.campIdx);
        if (!this.profile.campKilled[campKey]) this.profile.campKilled[campKey] = [];
        if (!this.profile.campKilled[campKey].includes(enemy.slotIdx)) {
          this.profile.campKilled[campKey].push(enemy.slotIdx);
        }
        if (enemy.boss) delete this.profile.campBossHp[campKey];
      }

      if (attacker && attacker.side === "ally" && this.profile.tech.kill_promotion > 0) {
        attacker.kills = (attacker.kills || 0) + 1;
        if (attacker.kills % 2 === 0 && (attacker.stars || 0) < 3) {
          attacker.stars += 1;
          const boost = 1.22 + this.profile.tech.kill_promotion * 0.10;
          attacker.maxHp = Math.round(attacker.maxHp * boost);
          attacker.hp = attacker.maxHp;
          attacker.atk = Math.round(attacker.atk * boost);
          this.spawnRing(attacker.x, attacker.z, 0xffe054, 1.3);
          this.addFloat(attacker.x, 1.8, attacker.z, `⭐ 晋升 ${attacker.stars}★!`, "#ffe666", 12);
          audio.classPromote();
        }
      }

      // 爆出小金币（多枚堆叠会自动合并为大金币防卡顿！）
      const goldVal = Math.max(4, Math.round(enemy.def.gold * this.getGoldValueMult()));
      const pieces = enemy.boss ? 5 : (Math.random() < 0.35 ? 2 : 1);
      const perPiece = Math.max(2, Math.round(goldVal / pieces));
      for (let i = 0; i < pieces; i++) {
        this.spawnDrop(enemy.x, enemy.z, "gold", perPiece, enemy.boss, enemy.boss ? 2 : 1);
      }
      const gemMult = this.getGemBonusMult();
      if (enemy.boss) {
        this.profile.stats.bossKills += 1;
        this.spawnDrop(enemy.x, enemy.z, "ruby", Math.max(2, Math.round((enemy.def.ruby || 4) * gemMult)), true, 2);
        this.spawnDrop(enemy.x, enemy.z, "magicStone", Math.max(2, Math.round((enemy.def.stone || 3) * gemMult)), true, 2);
      } else {
        if (Math.random() < (enemy.def.rubyChance || 0.08) * gemMult) this.spawnDrop(enemy.x, enemy.z, "ruby", 1, false, 1);
        if (Math.random() < (enemy.def.stoneChance || 0.06) * gemMult) this.spawnDrop(enemy.x, enemy.z, "magicStone", 1, false, 1);
      }

      if (enemy.isRaider) {
        const raidersLeft = this.enemies.filter((e) => e.isRaider && e.hp > 0).length;
        if (raidersLeft === 0 && this.raidActive) {
          this.onRaidRepelled();
        }
      } else if (enemy.campIdx >= 0) {
        const remainingInCamp = this.enemies.filter((e) => !e.isRaider && e.campIdx === enemy.campIdx && e.hp > 0);
        if (remainingInCamp.length === 0 && CAMPS[enemy.campIdx]) {
          this.onCampCaptured(CAMPS[enemy.campIdx]);
        }
      }
    }

    // =========================================================================
    // 迷你金币掉落 + 自动堆叠合并大金币（彻底防卡顿！）+ 点金手暴击
    // =========================================================================
    spawnDrop(x, z, type, amount, big = false, tier = 1) {
      const clampedX = Math.max(16, Math.min(WORLD.ENEMY_CASTLE_X, x));
      const clampedZ = Math.max(-5.2, Math.min(5.2, z));

      // 高数量兜底防卡顿：地上超过 68 个掉落物时，直接并入附近同类金币形成大金币！
      if (this.drops.length >= 68) {
        let nearest = null;
        let bestD = 3.8;
        for (const d of this.drops) {
          if (d.collected || d.type !== type) continue;
          const dist = Math.hypot(d.x - clampedX, d.z - clampedZ);
          if (dist < bestD) { bestD = dist; nearest = d; }
        }
        if (nearest) {
          nearest.amount += amount;
          nearest.mergedCount = (nearest.mergedCount || 1) + 1;
          if (nearest.mergedCount >= 4 && nearest.tier < 2) { nearest.tier = 2; nearest.big = true; }
          if (nearest.mergedCount >= 12 && nearest.tier < 3) { nearest.tier = 3; nearest.big = true; }
          return;
        }
      }

      const ang = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 2.2;
      this.drops.push({
        id: this.nextId++,
        x: clampedX,
        y: 0.75,
        z: clampedZ,
        vx: Math.cos(ang) * sp,
        vy: 4.8 + Math.random() * 2.6,
        vz: Math.sin(ang) * sp * 0.7,
        type,
        amount,
        big: big || tier >= 2,
        tier: tier || 1, // 1=小金币, 2=合并大金币, 3=闪耀巨型财宝堆
        mergedCount: 1,
        age: 0,
        collected: false,
        hoverHighlight: false
      });
    }

    // 同类相邻小金币自动合并成大金币（4 枚小金币 -> 1 枚大金币；4 枚大金币 -> 1 枚巨型金币堆！）
    mergeClusteredDrops() {
      const mergeTier = (targetTier, radius, minCluster) => {
        const candidates = this.drops.filter((d) => !d.collected && d.tier === targetTier && d.age >= 0.45 && d.y <= 0.06);
        const consumed = new Set();
        for (let i = 0; i < candidates.length; i++) {
          const seed = candidates[i];
          if (consumed.has(seed.id)) continue;
          const cluster = [seed];
          for (let j = i + 1; j < candidates.length; j++) {
            const other = candidates[j];
            if (consumed.has(other.id) || other.type !== seed.type) continue;
            if (Math.hypot(other.x - seed.x, other.z - seed.z) <= radius) {
              cluster.push(other);
              if (cluster.length >= 6) break;
            }
          }
          if (cluster.length >= minCluster) {
            let sumAmt = 0;
            let sumCnt = 0;
            let cx = 0;
            let cz = 0;
            for (const c of cluster) {
              sumAmt += c.amount;
              sumCnt += c.mergedCount || 1;
              cx += c.x;
              cz += c.z;
              consumed.add(c.id);
              if (c !== seed) c.collected = true;
            }
            seed.x = cx / cluster.length;
            seed.z = cz / cluster.length;
            seed.amount = sumAmt;
            seed.mergedCount = sumCnt;
            seed.tier = Math.min(3, targetTier + 1);
            seed.big = true;
            seed.vy = 2.8; // 合并时轻跳一下超有质感！
            this.spawnParticles(seed.x, 0.45, seed.z, seed.type === "gold" ? 0xffe466 : (seed.type === "ruby" ? 0xff5a82 : 0x56d0ff), 4);
          }
        }
      };

      mergeTier(1, 1.9, 4);
      mergeTier(2, 2.5, 4);
      this.drops = this.drops.filter((d) => !d.collected);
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

      audio.coinCollect(isClickCrit || drop.tier >= 2, drop.type !== "gold");

      const sp = this.scene3d.projectToScreen(drop.x, Math.max(0.4, drop.y + 0.35), drop.z);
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
        crit: isClickCrit || drop.tier >= 2
      });

      this.spawnParticles(drop.x, 0.5, drop.z, drop.type === "gold" ? 0xffe055 : (drop.type === "ruby" ? 0xff4c75 : 0x56d0ff), isClickCrit || drop.tier >= 2 ? 8 : 3);
      const bigTag = drop.tier >= 3 ? "👑 巨币" : (drop.tier === 2 ? "🪙 大币" : "");
      const label = drop.type === "gold"
        ? (isClickCrit ? `✨ ${bigTag || "暴击"} +${amt}` : `${bigTag ? bigTag + " " : ""}+${amt}`)
        : (drop.type === "ruby" ? `+${amt} 💎` : `+${amt} 🔷`);
      this.addFloat(
        drop.x + (Math.random() - 0.5) * 1.1,
        1.2 + Math.random() * 0.65,
        drop.z + (Math.random() - 0.5) * 0.5,
        label, color, drop.tier >= 2 || isClickCrit ? 14 : 11
      );
    }

    handleGroundHover(worldPos) {
      if (!worldPos || this.cloud.gameLocked || this.gameOver) return;
      const rad = this.getMagnetRadius();
      let near = false;
      const now = performance.now();
      for (const d of this.drops) {
        if (d.collected || d.age < 0.22) continue;
        const dist = Math.hypot(d.x - worldPos.x, d.z - worldPos.z);
        d.hoverHighlight = dist <= rad * 1.15;
        if (dist <= rad) {
          near = true;
          if (now - this.lastSweepAt >= 24) {
            this.lastSweepAt = now;
            this.collectDropByPlayer(d, false);
          }
        }
      }
      this.cursorNearDrop = near;
    }

    handleGroundClick(worldPos) {
      if (!worldPos || this.cloud.gameLocked || this.gameOver) return false;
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
        this.spawnRing(worldPos.x, worldPos.z, 0xffe466, rad * 0.72);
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
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, message: "当前不可操作" };
      const slot = BUILDING_SLOTS.find((s) => s.id === buildingId);
      if (!slot) return { ok: false, message: "未知建筑" };
      if (slot.requiresRegion1 && !this.isFrontierUnlocked()) {
        return { ok: false, message: "通关图一（迷雾森林）后即可建造前线农田与投石机！" };
      }
      const lv = this.profile.buildings[buildingId] || 0;
      if (lv >= slot.max) return { ok: false, message: "该建筑已达满级！" };
      const cost = slot.cost(lv);
      if (!this.canAfford(cost)) return { ok: false, message: "资源不足，快去点金币或收割农田吧！" };

      this.spend(cost);
      this.profile.buildings[buildingId] = lv + 1;
      audio.build();
      this.spawnRing(slot.x, slot.z, 0xffe066, 3.2);
      this.spawnParticles(slot.x, 1.8, slot.z, 0xffe066, 14);
      this.addFloat(slot.x, 3.8, slot.z, lv === 0 ? `🏗️ 建成 ${slot.name}!` : `⬆️ ${slot.name} Lv.${lv + 1}`, "#ffe67a", 14);
      this.syncProfileToCloud("build");
      this.ui.onStateChanged();
      return { ok: true, level: lv + 1 };
    }

    isTechNodeUnlocked(node) {
      if (!node.parents || node.parents.length === 0) return true;
      return node.parents.some((pid) => (this.profile.tech[pid] || 0) > 0);
    }

    upgradeTechNode(nodeId) {
      if (this.cloud.gameLocked || this.gameOver) return { ok: false, message: "当前不可操作" };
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

      this.rebuildDummies();
      this.syncCartCount();

      if (nodeId === "auto_train") {
        this.ui.showToast("⚙️ 已解锁【自动训兵】！城堡将自动补满整备队列，准备好了点「立即发兵」即可！");
      }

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
      if (typeof z === "string") {
        this.floats.push({ x, y, z: 0, text: z, color: text || "#fff", size: color || 12, vy: 1.7, life: 0.95, maxLife: 0.95 });
      } else {
        this.floats.push({ x, y, z, text, color: color || "#fff", size: size || 12, vy: 1.7, life: 0.95, maxLife: 0.95 });
      }
    }

    spawnRing(x, z, colorHex, maxRadius) {
      this.effects.push({ id: this.nextId++, x, z, colorHex, maxRadius, life: 0.45, maxLife: 0.45 });
    }

    spawnParticles(x, y, z, colorHex, count = 6) {
      if (this.particles.length > 180) return;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.3 + Math.random() * 3.6;
        this.particles.push({
          id: this.nextId++,
          x, y, z,
          vx: Math.cos(a) * sp,
          vy: 2.2 + Math.random() * 3.4,
          vz: Math.sin(a) * sp,
          colorHex,
          size: 0.12 + Math.random() * 0.09,
          life: 0.38 + Math.random() * 0.22,
          maxLife: 0.60
        });
      }
    }

    // =========================================================================
    // 攻击令牌分配（每名士兵最多同时被 2 只怪物攻击，其余外围举刀助威！）
    // =========================================================================
    assignEnemyAttackTokens() {
      const combatAllies = this.allies.filter(
        (a) => !a._retired && a.hp > 0 && (a.state === "march" || a.state === "fight")
      );
      const tokenCounts = new Map();
      for (const a of combatAllies) tokenCounts.set(a.id, 0);

      const aggroEnemies = [];
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        e.targetAlly = null;
        e.combatRole = "idle";

        const campDef = !e.isRaider ? CAMPS[e.campIdx] : null;
        const isProvoked = e.isRaider || (e.provokedTimer || 0) > 0;
        const searchRadius = e.isRaider ? 8.5 : (isProvoked ? 18.0 : 9.4);
        const canPassiveAggro = !e.isRaider && e.campIdx <= this.profile.capturedCamps;

        const cands = [];
        for (const a of combatAllies) {
          if (!isProvoked && !canPassiveAggro && campDef && a.x < campDef.minX - 5.2) continue;
          const dist = Math.hypot(e.x - a.x, (e.z - a.z) * 0.82);
          if (dist <= searchRadius) {
            let score = dist;
            if (a.def.taunt) score -= 3.6;
            if (e.aggroTargetId === a.id && !a.def.taunt) score -= 1.4;
            if (e._tokenAllyId === a.id) score -= 1.8;
            if (dist <= e.range + 0.45) score -= 2.0;
            cands.push({ ally: a, dist, score });
          }
        }

        if (cands.length > 0) {
          cands.sort((u, v) => u.score - v.score);
          e._cands = cands;
          aggroEnemies.push(e);
        } else {
          e._cands = null;
          e._tokenAllyId = null;
        }
      }

      // 优先级：Boss > 精英怪 > 已持令牌近身缠斗者 > 距离最近者
      aggroEnemies.sort((u, v) => {
        if (!!u.boss !== !!v.boss) return u.boss ? -1 : 1;
        if (!!u.elite !== !!v.elite) return u.elite ? -1 : 1;
        const uSticky = u._tokenAllyId === u._cands[0].ally.id && u._cands[0].dist <= u.range + 1.8 ? 1 : 0;
        const vSticky = v._tokenAllyId === v._cands[0].ally.id && v._cands[0].dist <= v.range + 1.8 ? 1 : 0;
        if (uSticky !== vSticky) return vSticky - uSticky;
        return u._cands[0].dist - v._cands[0].dist;
      });

      for (const e of aggroEnemies) {
        const primary = e._cands[0];
        let claimed = null;
        for (const c of e._cands) {
          // 仅可转火紧邻的前排同伴，不越过前排冲入后排秒脆皮
          if (c !== primary && (c.dist > primary.dist + 2.2 || (c.ally.def.healer && !primary.ally.def.healer))) {
            continue;
          }
          const used = tokenCounts.get(c.ally.id) || 0;
          if (used < MAX_ATTACK_TOKENS_PER_ALLY) {
            claimed = c.ally;
            tokenCounts.set(c.ally.id, used + 1);
            break;
          }
        }
        if (claimed) {
          e.targetAlly = claimed;
          e._tokenAllyId = claimed.id;
          e.combatRole = "attack";
        } else {
          e.targetAlly = primary.ally;
          e._tokenAllyId = null;
          e.combatRole = "cheer";
        }
      }
    }

    // =========================================================================
    // Boids 刚柔分离排斥（重叠肉球瞬间弹开成自然弧线阵型！）
    // =========================================================================
    applyUnitSeparation(dt) {
      const combatAllies = this.allies.filter(
        (a) => !a._retired && a.hp > 0 && (a.state === "march" || a.state === "fight")
      );
      const getRad = (u) => (u.boss ? 0.92 : (u.elite ? 0.56 : (u.side === "ally" ? 0.52 : 0.46)));
      const getMass = (u) => (u.boss ? 4.5 : (u.def.taunt ? 1.5 : 1.0));

      // 1. 友军之间分离排斥（肉球瞬间散开成战线）
      for (let i = 0; i < combatAllies.length; i++) {
        const u = combatAllies[i];
        const ru = getRad(u);
        for (let j = i + 1; j < combatAllies.length; j++) {
          const v = combatAllies[j];
          if (Math.abs(u.x - v.x) > 1.8) continue;
          const minD = ru + getRad(v);
          const dx = u.x - v.x;
          const dz = u.z - v.z;
          const d = Math.hypot(dx, dz);
          if (d < minD) {
            let nx, nz;
            if (d < 0.001) {
              const ang = ((u.id * 2.39996) % (Math.PI * 2));
              nx = Math.cos(ang);
              nz = Math.sin(ang);
            } else {
              nx = dx / d;
              nz = dz / d;
            }
            const overlap = minD - Math.max(0.001, d);
            const popRate = overlap > minD * 0.32 ? 22.0 : 15.0;
            const step = Math.min(overlap * 0.55, overlap * popRate * dt);
            const mu = getMass(u), mv = getMass(v), mt = mu + mv;
            u.x += nx * step * (mv / mt) * 0.85;
            u.z += nz * step * (mv / mt) * 1.18;
            v.x -= nx * step * (mu / mt) * 0.85;
            v.z -= nz * step * (mu / mt) * 1.18;
          }
        }
      }

      // 2. 敌军之间分离排斥（攻击者与外围助威圈均匀散开不叠模）
      const activeEnemies = this.enemies;
      for (let i = 0; i < activeEnemies.length; i++) {
        const u = activeEnemies[i];
        if (u.hp <= 0) continue;
        const ru = getRad(u);
        for (let j = i + 1; j < activeEnemies.length; j++) {
          const v = activeEnemies[j];
          if (v.hp <= 0 || Math.abs(u.x - v.x) > 2.1) continue;
          if (u.combatRole === "idle" && v.combatRole === "idle" && !u.isRaider && !v.isRaider) continue;
          const minD = ru + getRad(v);
          const dx = u.x - v.x;
          const dz = u.z - v.z;
          const d = Math.hypot(dx, dz);
          if (d < minD) {
            let nx, nz;
            if (d < 0.001) {
              const ang = ((u.id * 2.39996) % (Math.PI * 2));
              nx = Math.cos(ang);
              nz = Math.sin(ang);
            } else {
              nx = dx / d;
              nz = dz / d;
            }
            const overlap = minD - Math.max(0.001, d);
            const popRate = overlap > minD * 0.32 ? 22.0 : 15.0;
            const step = Math.min(overlap * 0.55, overlap * popRate * dt);
            const mu = getMass(u), mv = getMass(v), mt = mu + mv;
            u.x += nx * step * (mv / mt) * 0.90;
            u.z += nz * step * (mv / mt) * 1.15;
            v.x -= nx * step * (mu / mt) * 0.90;
            v.z -= nz * step * (mu / mt) * 1.15;
          }
        }
      }

      // 3. 敌我近战交锋体积碰撞（面对面挥砍，绝不贴图穿模）
      for (const a of combatAllies) {
        const ra = getRad(a);
        const ma = getMass(a);
        for (const e of activeEnemies) {
          if (e.hp <= 0 || Math.abs(a.x - e.x) > 2.1) continue;
          const minD = (ra + getRad(e)) * 0.86;
          const dx = a.x - e.x;
          const dz = a.z - e.z;
          const d = Math.hypot(dx, dz);
          if (d < minD) {
            const nx = d < 0.001 ? -1 : dx / d;
            const nz = d < 0.001 ? 0.2 : dz / d;
            const overlap = minD - Math.max(0.001, d);
            const step = Math.min(overlap * 0.52, overlap * 16.0 * dt);
            const me = getMass(e), mt = ma + me;
            a.x += nx * step * (me / mt);
            a.z += nz * step * (me / mt);
            e.x -= nx * step * (ma / mt);
            e.z -= nz * step * (ma / mt);
          }
        }
      }

      for (const a of combatAllies) a.z = Math.max(-4.65, Math.min(4.65, a.z));
      for (const e of activeEnemies) {
        if (e.hp > 0) e.z = Math.max(-4.65, Math.min(4.65, e.z));
      }
    }

    update(dt) {
      if (this.cloud.gameLocked || this.paused || this.gameOver) return;
      this.time += dt;

      if (!this.enemiesPopulated) {
        this.spawnAllUncapturedCamps();
      }

      // 1. 战后按缺额补兵：出征进行中绝不提前招兵防兵力叠加，待本波出征结束后自动/手动按缺额补齐！
      for (const d of this.dummies) {
        if (d.shake > 0) d.shake = Math.max(0, d.shake - dt);
      }
      if (this.isAutoTrainUnlocked() && !this.isExpeditionActive()) {
        this.castleSpawnTimer -= dt;
        if (this.castleSpawnTimer <= 0 && this.getTotalArmyCount() < this.getBatchTarget()) {
          const freeDummy = this.dummies.find((d) => !d.occupantId);
          if (freeDummy) {
            this.spawnRecruitForDummy(freeDummy);
            this.castleSpawnTimer = this.getCastleSpawnInterval();
          }
        }
      }

      // 2. 更新边界主城墙 3 名驻守兵、黄金农田产金币 & 守城投石机轰炸！
      this.updateWallAndFrontier(dt);

      // 3. 更新我方骑士全生命周期（近战顶正面、弓法绕侧翼、牧师稳后排）
      const trainRate = 1 / this.getTrainDuration();
      const marchMult = this.getMarchSpeedMult();
      const hasRaidersNearVillage = this.enemies.some((e) => e.isRaider && e.hp > 0 && e.x <= WORLD.RALLY_X + 7.5);

      for (const a of this.allies) {
        if (a._retired) continue;
        if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt);
        if (a.atkAnim > 0) a.atkAnim = Math.max(0, a.atkAnim - dt);
        if (a.inspiredTimer > 0) a.inspiredTimer = Math.max(0, a.inspiredTimer - dt);
        if (a.chargeTimer > 0) a.chargeTimer = Math.max(0, a.chargeTimer - dt);

        if (a.state === "walk_to_dummy") {
          const dummy = this.dummies.find((d) => d.id === a.dummyId);
          if (!dummy) { a.state = "walk_to_rally"; this.rebalanceRallySlots(); continue; }
          const tx = dummy.x - 0.72;
          const tz = dummy.z;
          const dx = tx - a.x, dz = tz - a.z;
          const dist = Math.hypot(dx, dz);
          const sp = 7.4 * marchMult;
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
            this.spawnParticles(dummy.x, 0.65, dummy.z, 0xd8ae6a, 2);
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
          const sp = 7.6 * marchMult;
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
          // 若反攻怪物已突破城墙冲入村庄门口，集结士兵立刻挺身护城！
          if (hasRaidersNearVillage) {
            a.state = "march";
            a.rallySlot = -1;
            this.wasInBattle = true;
          }
          continue;
        }

        if (a.state === "retreat") {
          const toHospital = !a._manualRetreat && (this.profile.buildings.hospital || 0) > 0;
          const tx = toHospital ? 1.2 : WORLD.RALLY_X;
          const tz = toHospital ? (WORLD.SOUTH_BUILD_Z - 1.5) : WORLD.LANE_ZS[a.laneRow % 5];
          const dx = tx - a.x, dz = tz - a.z;
          const dist = Math.hypot(dx, dz);
          const sp = 11.8 * marchMult;
          if (dist <= sp * dt + 0.25) {
            a.x = tx; a.z = tz;
            if (toHospital) {
              a.state = "healing";
            } else {
              a._manualRetreat = false;
              a.hp = a.maxHp;
              a.state = "rallied";
              this.rebalanceRallySlots();
              a.x = a.rallyX;
              a.z = a.rallyZ;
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
            this.rebalanceRallySlots();
            if (this.profile.tech.hospital_fervor > 0) a.inspiredTimer = 14.0;
            this.addFloat(1.2, 2.8, WORLD.SOUTH_BUILD_Z, "✚ 满血归队!", "#7dff9d", 11);
          }
          continue;
        }

        // 若全图所有怪物与反攻怪均已肃清，前线幸存骑士凯旋归队整编！
        if (this.enemies.length === 0) {
          a.hp = a.maxHp;
          a.state = "rallied";
          this.rebalanceRallySlots();
          a.x = a.rallyX;
          a.z = a.rallyZ;
          continue;
        }

        const fervorBoost = a.inspiredTimer > 0 ? (1 + this.profile.tech.hospital_fervor * 0.12) : 1;
        const chargeCdMult = a.chargeTimer > 0 ? (1 / (1 + this.profile.tech.charge_banner * 0.10)) : 1;

        if (a.def.healer) {
          let targetAlly = null;
          let lowest = 0.96;
          for (const o of this.allies) {
            if (o._retired || (o.state !== "march" && o.state !== "fight")) continue;
            const ratio = o.hp / o.maxHp;
            if (ratio < lowest && Math.hypot(o.x - a.x, o.z - a.z) <= a.range + 2.5) {
              lowest = ratio;
              targetAlly = o;
            }
          }
          a.atkTimer -= dt;
          const frontX = this.allies.reduce(
            (m, u) => (!u._retired && (u.state === "march" || u.state === "fight") && !u.def.healer ? Math.max(m, u.x) : m),
            WORLD.RALLY_X + 5
          );
          const desiredX = Math.min(WORLD.ENEMY_CASTLE_X - 9, frontX - 4.0);
          if (targetAlly && Math.hypot(targetAlly.x - a.x, targetAlly.z - a.z) <= a.range) {
            a.state = "fight";
            if (a.atkTimer <= 0) {
              a.atkTimer = a.cd * chargeCdMult;
              a.atkAnim = 0.22;
              const healAmt = Math.round(a.atk * 1.45 * fervorBoost);
              targetAlly.hp = Math.min(targetAlly.maxHp, targetAlly.hp + healAmt);
              this.spawnParticles(targetAlly.x, 0.7, targetAlly.z, 0xffe87a, 4);
              this.addFloat(targetAlly.x, 1.5, targetAlly.z, `+${healAmt}`, "#7eff9e", 10);
            }
          } else {
            if (Math.abs(a.x - desiredX) > 0.5) {
              a.state = "march";
              a.x += Math.sign(desiredX - a.x) * a.speed * marchMult * fervorBoost * dt;
              a.walkPhase += dt * 11;
            }
          }
          continue;
        }

        // 优先拦截正在攻城/逼近蓝城堡的魔王反攻怪物！
        let targetEnemy = null;
        let bestScore = Infinity;
        let targetDist = Infinity;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const dist = Math.hypot(e.x - a.x, (e.z - a.z) * 0.75);
          const sc = dist - (e.isRaider ? 12.0 : 0);
          if (sc < bestScore) {
            bestScore = sc;
            targetDist = dist;
            targetEnemy = e;
          }
        }

        a.atkTimer -= dt;
        const frontEnemyX = targetEnemy ? targetEnemy.x : (WORLD.ENEMY_CASTLE_X - 2);
        const speedBoost = Math.abs(frontEnemyX - a.x) > 10 ? 1.48 : 1.0;
        const sp = a.speed * marchMult * fervorBoost * speedBoost;

        // 区分站位：弓箭手 & 元素法师自动向南北双翼弧线展开，侧翼交叉火力输出！
        if (a.def.ranged && targetEnemy) {
          const flankDir = a.laneRow < 2 ? -1 : (a.laneRow > 2 ? 1 : (a.id % 2 === 0 ? 1 : -1));
          const flankZ = Math.max(-4.45, Math.min(4.45, targetEnemy.z * 0.22 + flankDir * (2.65 + (a.id % 2) * 0.85)));
          const standoffX = targetEnemy.x - a.range * 0.82;

          if (targetDist <= a.range) {
            a.state = "fight";
            if (Math.abs(a.z - flankZ) > 0.35 || targetDist < a.range * 0.52) {
              const tx = targetDist < a.range * 0.52 ? Math.min(a.x, standoffX) : a.x;
              const dx = tx - a.x, dz = flankZ - a.z;
              const dd = Math.hypot(dx, dz) || 1;
              a.x += (dx / dd) * sp * 0.56 * dt;
              a.z += (dz / dd) * sp * 0.56 * dt;
            }
            if (a.atkTimer <= 0) {
              a.atkTimer = a.cd * chargeCdMult;
              a.atkAnim = 0.22;
              const dmg = Math.round(a.atk * fervorBoost);
              if (a.def.ranged === "arrow") {
                const arrowElem = this.profile.tech.elem_affinity > 0 && Math.random() < this.profile.tech.elem_affinity * 0.08
                  ? ELEMENT_LIST[Math.floor(Math.random() * ELEMENT_LIST.length)]
                  : null;
                this.projectiles.push({
                  id: this.nextId++, x: a.x + 0.4, y: 0.85, z: a.z, target: targetEnemy, attacker: a,
                  speed: 22, dmg, kind: "arrow", element: arrowElem, colorHex: 0xffe999
                });
                audio.arrow();
              } else {
                const elem = this.chooseSmartMageElement(targetEnemy);
                this.projectiles.push({
                  id: this.nextId++, x: a.x + 0.4, y: 0.9, z: a.z, target: targetEnemy, attacker: a,
                  speed: 17, dmg, kind: "magic", element: elem, colorHex: parseInt(ELEMENT_DEFS[elem].color.slice(1), 16)
                });
                audio.magic();
              }
            }
          } else {
            a.state = "march";
            const dx = standoffX - a.x, dz = flankZ - a.z;
            const d = Math.hypot(dx, dz) || 1;
            a.x += (dx / d) * sp * dt;
            a.z += (dz / d) * sp * 0.88 * dt;
            a.walkPhase += dt * 11 * speedBoost;
          }
          a.z = Math.max(-4.65, Math.min(4.65, a.z));
          continue;
        }

        // 近战顶正面：盾剑骑士与见习骑士迎头卡住正面中路，长枪兵紧贴盾墙后半步贯穿突刺！
        if (targetEnemy && targetDist <= a.range) {
          a.state = "fight";
          if (a.atkTimer <= 0) {
            a.atkTimer = a.cd * chargeCdMult;
            a.atkAnim = 0.22;
            const dmg = Math.round(a.atk * fervorBoost);
            const meleeElem = this.profile.tech.elem_affinity > 0 && Math.random() < this.profile.tech.elem_affinity * 0.08
              ? ELEMENT_LIST[Math.floor(Math.random() * ELEMENT_LIST.length)]
              : null;

            if (a.def.pierce) {
              const targets = this.enemies
                .filter((e) => e.hp > 0 && Math.hypot(e.x - a.x, e.z - a.z) <= a.range + 1.8)
                .sort((u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z))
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
          if (targetEnemy) {
            const goalX = targetEnemy.x - (a.def.pierce ? 1.82 : 0.72);
            const goalZ = targetEnemy.z * (a.def.taunt ? 0.72 : 0.82);
            const dx = goalX - a.x;
            const dz = goalZ - a.z;
            const d = Math.hypot(dx, dz) || 1;
            a.x += (dx / d) * sp * dt;
            a.z += (dz / d) * sp * 0.68 * dt;
          } else if (a.x < WORLD.ENEMY_CASTLE_X - 2) {
            a.x += sp * dt;
          }
          a.z = Math.max(-4.65, Math.min(4.65, a.z));
          a.walkPhase += dt * 11 * speedBoost;
        }
      }
      this.allies = this.allies.filter((a) => !a._retired);

      // 4. 分配攻击令牌（每名士兵最多 2 只怪物攻击，其余外围举刀助威！）并更新敌军
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.atkAnim > 0) e.atkAnim = Math.max(0, e.atkAnim - dt);
        if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (!e.isRaider && e.provokedTimer > 0) {
          e.provokedTimer = Math.max(0, e.provokedTimer - dt);
          if (e.provokedTimer <= 0) e.aggroTargetId = null;
        }
        if (e.elementTimer > 0) {
          e.elementTimer -= dt;
          if (e.element === "poison") {
            e.poisonTick += dt;
            if (e.poisonTick >= 1.0) {
              e.poisonTick = 0;
              this.damageEnemy(e, Math.max(5, Math.round(e.maxHp * 0.032)), null, null, true);
            }
          }
          if (e.elementTimer <= 0) e.element = null;
        }
      }

      this.assignEnemyAttackTokens();

      const hospitalCap = this.getHospitalCap();
      let hospitalOccupied = this.allies.filter(
        (a) => !a._retired && (a.state === "healing" || (a.state === "retreat" && !a._manualRetreat))
      ).length;

      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const targetAlly = e.targetAlly;
        e.atkTimer -= dt;

        if (targetAlly && e.combatRole === "attack") {
          const dist = Math.hypot(e.x - targetAlly.x, e.z - targetAlly.z);
          if (dist <= e.range) {
            if (e.atkTimer <= 0) {
              e.atkTimer = e.cd * (e.slowTimer > 0 ? 1.3 : 1);
              e.atkAnim = 0.22;
              const cleaveMax = e.def.cleave || 1;
              const targets = cleaveMax > 1
                ? this.allies
                    .filter((a) => !a._retired && a.hp > 0 && (a.state === "march" || a.state === "fight") && Math.hypot(a.x - e.x, a.z - e.z) <= e.range + 1.8)
                    .sort((u, v) => Math.hypot(u.x - e.x, u.z - e.z) - Math.hypot(v.x - e.x, v.z - e.z))
                    .slice(0, cleaveMax)
                : [targetAlly];
              if (cleaveMax > 1 && targets.length > 0) {
                this.spawnRing(e.x, e.z, 0xff4252, e.range + 0.7);
              }
              for (const tAlly of targets) {
                const armor = tAlly.def.armor || 0;
                const dmg = Math.max(1, Math.round(e.atk * (1 - armor)));
                tAlly.hp -= dmg;
                tAlly.hitFlash = 0.14;
                if (tAlly.hp <= 0) {
                  const reviveChance = this.getHospitalReviveChance();
                  if (reviveChance > 0 && hospitalOccupied < hospitalCap && Math.random() < reviveChance) {
                    tAlly.hp = 1;
                    tAlly.state = "retreat";
                    tAlly._manualRetreat = false;
                    hospitalOccupied += 1;
                    this.spawnRing(tAlly.x, tAlly.z, 0x6bffa8, 1.5);
                    this.spawnParticles(tAlly.x, 0.7, tAlly.z, 0x6bffa8, 6);
                    this.addFloat(tAlly.x, 1.8, tAlly.z, "🏥 奇迹抢救复活!", "#7dffb0", 12);
                  } else {
                    tAlly.hp = 0;
                    tAlly._retired = true;
                    this.spawnParticles(tAlly.x, 0.6, tAlly.z, 0xd84c4c, 6);
                    this.addFloat(tAlly.x, 1.6, tAlly.z, "💀 阵亡", "#ff9a9a", 10);
                  }
                }
              }
            }
          } else {
            const sp = e.speed * (e.slowTimer > 0 ? 0.65 : 1);
            e.x += ((targetAlly.x - e.x) / dist) * sp * dt;
            e.z += ((targetAlly.z - e.z) / dist) * sp * 0.68 * dt;
            e.walkPhase += dt * 10;
          }
        } else if (targetAlly && e.combatRole === "cheer") {
          // 未拿到攻击令牌的怪物：退居外围半圆阵地蹦跳举刀助威，待前排同伴阵亡即刻顶上！
          e.atkTimer = Math.max(e.atkTimer, 0.28);
          const baseAng = ((e.id * 1.91) % 2.1) - 1.05;
          const cheerDist = 2.45 + (e.id % 3) * 0.42;
          const swayAng = baseAng + Math.sin(this.time * 1.8 + e.id) * 0.14;
          const gx = targetAlly.x + Math.cos(swayAng) * cheerDist;
          const gz = Math.max(-4.45, Math.min(4.45, targetAlly.z + Math.sin(swayAng) * cheerDist));
          const dx = gx - e.x;
          const dz = gz - e.z;
          const dd = Math.hypot(dx, dz);
          const sp = e.speed * (e.slowTimer > 0 ? 0.65 : 0.88);
          if (dd > 0.20) {
            e.x += (dx / dd) * sp * dt;
            e.z += (dz / dd) * sp * dt;
          }
          e.walkPhase += dt * 14;
        } else if (e.isRaider) {
          // 魔王反攻军团：一路向左推进 -> 先攻破 X=48 主城墙 -> 再攻破蓝城堡触发游戏结束！
          const wallStanding = this.profile.wallLevel > 0 && this.profile.wallHp > 0;
          const wallStopX = WORLD.WALL_X + e.range + 1.0;
          const castleStopX = WORLD.CASTLE_X + 4.8 + e.range * 0.5;
          const sp = e.speed * (e.slowTimer > 0 ? 0.65 : 1);

          if (wallStanding && e.x <= wallStopX && e.x >= WORLD.WALL_X - 0.8) {
            if (e.atkTimer <= 0) {
              e.atkTimer = e.cd * (e.slowTimer > 0 ? 1.3 : 1);
              e.atkAnim = 0.22;
              this.profile.wallHp = Math.max(0, this.profile.wallHp - e.atk);
              this.spawnParticles(WORLD.WALL_X + 0.8, 1.4, e.z, 0xb8a995, 4);
              this.addFloat(WORLD.WALL_X, 3.0, e.z, `-${e.atk}`, "#ff7a66", 11);
              if (this.profile.wallHp <= 0) {
                this.scene3d.screenShake = 0.65;
                this.spawnRing(WORLD.WALL_X, 0, 0xff3b4d, 7.5);
                this.spawnParticles(WORLD.WALL_X, 2.0, 0, 0x998877, 22);
                this.addFloat(WORLD.WALL_X, 4.4, 0, "💥 边界主城墙被攻破!! 敌军直扑蓝城堡!", "#ff4f5e", 16);
                this.ui.showToast("⚠️ 主城墙已被反攻怪群攻破！快发兵守住蓝色主城堡，被攻破将游戏结束！");
              }
            }
          } else if (e.x <= castleStopX) {
            if (e.atkTimer <= 0) {
              e.atkTimer = e.cd * (e.slowTimer > 0 ? 1.3 : 1);
              e.atkAnim = 0.22;
              this.profile.castleHp = Math.max(0, this.profile.castleHp - e.atk);
              this.scene3d.screenShake = Math.max(this.scene3d.screenShake, 0.22);
              this.spawnParticles(WORLD.CASTLE_X + 3.2, 2.0, e.z, 0xff6254, 6);
              this.addFloat(WORLD.CASTLE_X + 2.5, 4.2, e.z, `🏰 -${e.atk}`, "#ff4f5e", 13);
              if (this.profile.castleHp <= 0) {
                this.triggerGameOver();
                return;
              }
            }
          } else {
            e.x -= sp * dt;
            e.z += Math.sin(this.time * 2 + e.id) * 0.25 * dt;
            e.z = Math.max(-4.5, Math.min(4.5, e.z));
            e.walkPhase += dt * 10;
          }
        } else {
          const dx = e.homeX - e.x;
          const dz = (e.homeZ ?? e.z) - e.z;
          const hd = Math.hypot(dx, dz);
          if (hd > 0.35) {
            e.x += (dx / hd) * e.speed * 0.75 * dt;
            e.z += (dz / hd) * e.speed * 0.75 * dt;
            e.walkPhase += dt * 8;
          }
        }
      }

      this.allies = this.allies.filter((a) => !a._retired);
      this.enemies = this.enemies.filter((e) => e.hp > 0);

      // 4.5 帧末执行分离排斥，确保敌我阵型张弛有度、肉球瞬间弹开绝不叠模！
      this.applyUnitSeparation(dt);

      if (this.wasInBattle && !this.isExpeditionActive()) {
        this.wasInBattle = false;
        this.castleSpawnTimer = 0.06;
        this.rebalanceRallySlots();
        this.snapshotBossHps();
        this.syncProfileToCloud("wave_end");
        if (this.enemies.length > 0 && !this.gameOver) {
          const cap = this.getBatchTarget();
          const remain = this.getTotalArmyCount();
          const deficit = Math.max(0, cap - remain);
          this.ui.showToast(
            `⚔️ 本波出征结束（击杀 ${this.currentWaveKills} 只）！归队/抢救 ${remain} 人，${this.isAutoTrainUnlocked() ? `正在自动补兵 ${deficit} 人` : `请点击补兵 ${deficit} 人`}！`
          );
        }
      }

      // 5. 投射物更新（箭矢/法球 + 高抛物线投石机巨石 AOE！）
      for (const p of this.projectiles) {
        if (p.kind === "boulder") {
          p.t += dt / (p.duration || 0.72);
          if (p.t >= 1) {
            // 巨石落地爆炸 AOE！
            this.scene3d.screenShake = Math.max(this.scene3d.screenShake, 0.28);
            this.spawnRing(p.tx, p.tz, 0xffa447, p.splashRadius || 4.4);
            this.spawnParticles(p.tx, 0.6, p.tz, 0xb89668, 12);
            this.spawnParticles(p.tx, 0.7, p.tz, 0xff7c33, 6);
            audio.reaction();
            for (const e of this.enemies) {
              if (e.hp > 0 && Math.hypot(e.x - p.tx, e.z - p.tz) <= (p.splashRadius || 4.4)) {
                this.damageEnemy(e, p.dmg, null, null);
              }
            }
            p.dead = true;
          } else {
            const u = p.t;
            p.x = p.sx + (p.tx - p.sx) * u;
            p.z = p.sz + (p.tz - p.sz) * u;
            p.y = p.sy * (1 - u) + p.ty * u + 4 * (p.arcHeight || 6.0) * u * (1 - u);
          }
          continue;
        }

        if (!p.target || p.target.hp <= 0) { p.dead = true; continue; }
        const tx = p.target.x, ty = 0.75, tz = p.target.z;
        const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist <= p.speed * dt + 0.5) {
          this.damageEnemy(p.target, p.dmg, p.attacker, p.element || null);
          this.spawnParticles(tx, ty, tz, p.colorHex || 0xffe999, p.kind === "magic" ? 6 : 3);
          p.dead = true;
        } else {
          p.x += (dx / dist) * p.speed * dt;
          p.y += (dy / dist) * p.speed * dt;
          p.z += (dz / dist) * p.speed * dt;
        }
      }
      this.projectiles = this.projectiles.filter((p) => !p.dead);

      // 6. 掉落物 3D 弹跳物理 + 定时自动堆叠合并成大金币！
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

      this.coinMergeTimer += dt;
      if (this.coinMergeTimer >= 0.28) {
        this.coinMergeTimer = 0;
        if (this.drops.length >= 4) this.mergeClusteredDrops();
      }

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

      if (this.scene3d.followFrontline) {
        const frontX = this.allies.reduce((m, u) => ((u.state === "march" || u.state === "fight") ? Math.max(m, u.x) : m), 14);
        this.scene3d.camTargetX = Math.max(9, frontX - 2);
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
              if (Math.hypot(d.x - c.x, d.z - c.z) <= 1.95) {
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
                this.addFloat(c.homeX, 2.5, c.homeZ, `🛒 入库 ${parts.join(" ")}`, "#ffe566", 12);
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

    getCampRemainingCounts() {
      const counts = new Array(CAMPS.length).fill(0);
      for (const e of this.enemies) {
        if (!e.isRaider && e.hp > 0 && e.campIdx >= 0 && e.campIdx < CAMPS.length) counts[e.campIdx] += 1;
      }
      return counts;
    }

    getRenderSnapshot() {
      return {
        time: this.time,
        buildings: this.profile.buildings,
        frontierUnlocked: this.isFrontierUnlocked(),
        wallLevel: this.profile.wallLevel,
        wallHp: this.profile.wallHp,
        wallMaxHp: this.getWallMaxHp(),
        wallGarrison: this.profile.wallGarrison,
        castleHp: this.profile.castleHp,
        castleMaxHp: this.getCastleMaxHp(),
        raidProgress: this.profile.raidProgress,
        raidActive: this.raidActive,
        raiderCount: this.getRaiderCount(),
        catapultAnims: this.catapultAnims,
        dummies: this.dummies,
        capturedCamps: this.profile.capturedCamps,
        campRemaining: this.getCampRemainingCounts(),
        allies: this.allies,
        enemies: this.enemies,
        carts: this.carts,
        drops: this.drops,
        projectiles: this.projectiles,
        effects: this.effects,
        particles: this.particles,
        floats: this.floats,
        flyingCoins: this.flyingCoins,
        autoTrainUnlocked: this.isAutoTrainUnlocked(),
        expeditionActive: this.isExpeditionActive(),
        expeditionCount: this.getExpeditionCount(),
        totalArmyCount: this.getTotalArmyCount(),
        preparingCount: this.getVillagePreparingCount(),
        trainingCount: this.getTrainingCount(),
        ralliedCount: this.getRalliedCount(),
        activeBattleCount: this.getActiveBattleCount(),
        batchTarget: this.getBatchTarget(),
        healingCount: this.allies.filter((a) => !a._retired && a.state === "healing").length,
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
        this.snapshotBossHps();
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
      this.snapshotBossHps();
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
      this.enemiesPopulated = false;
      this.spawnAllUncapturedCamps();
      this.ui.onStateChanged();
      if (!this.profile.letterSeen.intro && !this._introPrompted) {
        this._introPrompted = true;
        this.ui.openLetter("intro");
      }
    }

    async resetSave() {
      this.profile = makeDefaultProfile();
      this.gameOver = false;
      this.raidActive = false;
      this.allies = [];
      this.enemies = [];
      this.drops = [];
      this.projectiles = [];
      this.carts = [];
      this.wasInBattle = false;
      this.currentWaveKills = 0;
      this.enemiesPopulated = false;
      this.rebuildDummies();
      this.syncCartCount();
      this.spawnAllUncapturedCamps();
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
