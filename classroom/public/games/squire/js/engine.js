/* 《再派见习骑士来！》2.5D HD-2D 核心玩法引擎（手动/自动训兵 + 手动发兵 + 严格兵力上限 + 全图115怪平铺持久击杀 + 点击暴击捡金币） */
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
      gold: 40,
      ruby: 0,
      magicStone: 0,
      capturedCamps: 0,
      prestige: 0,
      campKilled: {},
      campBossHp: {},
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
          const uniq = Array.from(new Set(arr.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 0 && n < 30)));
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
      this.capturedSet = new Set();
      this.enemiesPopulated = false;
      this.wasInBattle = false;
      this.currentWaveKills = 0;
      this.cursorNearDrop = false;
      this.lastSweepAt = 0;

      this.rebuildDummies();
      this.syncCartCount();
    }

    isUnlimited() {
      return !!(this.cloud.isTeacher || this.cloud.isSuperAdmin);
    }

    isAutoTrainUnlocked() {
      return (this.profile.tech.auto_train || 0) > 0;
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

    getVillagePreparingCount() {
      let n = 0;
      for (const a of this.allies) {
        if (a.state === "walk_to_dummy" || a.state === "train" || a.state === "walk_to_rally" || a.state === "rallied") n++;
      }
      return n;
    }

    getRalliedCount() {
      let n = 0;
      for (const a of this.allies) if (a.state === "rallied") n++;
      return n;
    }

    getTrainingCount() {
      let n = 0;
      for (const a of this.allies) if (a.state === "train") n++;
      return n;
    }

    getActiveBattleCount() {
      let n = 0;
      for (const a of this.allies) if (a.state === "march" || a.state === "fight") n++;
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

    rollPromotedJob() {
      const b = this.profile.buildings;
      const jobBuildings = [
        { job: "knight", lv: b.barracks_knight || 0 },
        { job: "archer", lv: b.barracks_archer || 0 },
        { job: "lancer", lv: b.barracks_lancer || 0 },
        { job: "mage", lv: b.barracks_mage || 0 },
        { job: "priest", lv: b.barracks_priest || 0 }
      ].filter((item) => item.lv > 0);

      if (jobBuildings.length === 0) return "squire";

      const pool = jobBuildings.map((jb) => ({
        job: jb.job,
        weight: jb.job === "priest" ? (1 + jb.lv * 2) : (2 + jb.lv * 2)
      }));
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
        rallyX: WORLD.RALLY_X - (dummy.col % 3) * 1.15,
        rallyZ: dummy.z,
        hp: Math.round(def.hp * this.getGlobalHpMult()),
        maxHp: Math.round(def.hp * this.getGlobalHpMult()),
        atk: Math.round(def.atk * this.getGlobalAtkMult()),
        range: def.range,
        speed: def.speed,
        cd: def.cd,
        atkTimer: 0.15,
        trainProgress: 0,
        state: "walk_to_dummy", // walk_to_dummy | train | walk_to_rally | rallied | march | fight | retreat | healing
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

    // 玩家手动点击「点击训兵」按钮 / 蓝城堡 / 训练木桩！
    manualTrainClick(specificDummyId = null) {
      if (this.cloud.gameLocked) return { ok: false, reason: "locked", message: "老师已暂停游戏" };
      const target = this.getBatchTarget();
      const preparing = this.getVillagePreparingCount();

      // 1. 如果直接点了正在训练中的指定木桩 -> 大幅加速该木桩训练！
      if (specificDummyId) {
        const d = this.dummies.find((item) => item.id === specificDummyId);
        if (d && d.occupantId) {
          const occ = this.allies.find((a) => a.id === d.occupantId && a.state === "train");
          if (occ) {
            occ.trainProgress = Math.min(1, occ.trainProgress + 0.38);
            d.shake = 0.24;
            this.spawnParticles(d.x, 1.0, d.z, 0xffe066, 6);
            this.addFloat(d.x, 2.2, d.z, "⚡ 特训加速!", "#ffe87a", 12);
            audio.dummyTap();
            if (occ.trainProgress >= 1) this.completeTrainingAndClassChange(occ);
            return { ok: true, action: "boost" };
          }
        }
      }

      // 2. 若整备队列未满编，优先派 1 名新兵到指定空木桩或首个空木桩！
      if (preparing < target) {
        let freeDummy = specificDummyId
          ? this.dummies.find((d) => d.id === specificDummyId && !d.occupantId)
          : null;
        if (!freeDummy) freeDummy = this.dummies.find((d) => !d.occupantId);
        if (freeDummy) {
          this.spawnRecruitForDummy(freeDummy);
          this.spawnRing(WORLD.CASTLE_X + 3.2, 0, 0x67c8ff, 2.4);
          this.spawnParticles(freeDummy.x, 1.0, freeDummy.z, 0x77d0ff, 5);
          this.addFloat(WORLD.CASTLE_X + 3.4, 2.6, 0, `🗡️ 招募新兵 (${preparing + 1}/${target})`, "#8fe0ff", 12);
          audio.dummyTap();
          return { ok: true, action: "spawn" };
        }
      }

      // 3. 所有木桩均已被占用或整备已满 -> 若有正在训练的士兵，一键加速所有正在训练的木桩！
      const trainingAllies = this.allies.filter((a) => a.state === "train");
      if (trainingAllies.length > 0) {
        for (const u of trainingAllies) {
          u.trainProgress = Math.min(1, u.trainProgress + 0.28);
          const d = this.dummies.find((item) => item.id === u.dummyId);
          if (d) {
            d.shake = 0.22;
            this.spawnParticles(d.x, 0.9, d.z, 0xffe066, 3);
          }
          if (u.trainProgress >= 1) this.completeTrainingAndClassChange(u);
        }
        audio.dummyTap();
        return { ok: true, action: "boost_all" };
      }

      // 4. 若都在赶路去木桩或已满编整备完毕
      const rallied = this.getRalliedCount();
      if (rallied >= target) {
        return {
          ok: false,
          reason: "full",
          message: this.getActiveBattleCount() > 0
            ? `下一波已整备满编 (${rallied}/${target})，等待前线本波结束即可发兵！`
            : `已满编集结 (${rallied}/${target})！快点「🎺 立即发兵」吹号冲锋！`
        };
      }
      return { ok: true, action: "walking" };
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

      const dummy = this.dummies.find((d) => d.id === unit.dummyId);
      if (dummy && dummy.occupantId === unit.id) dummy.occupantId = null;
      unit.dummyId = null;

      this.profile.stats.totalTrained += 1;
      if (newJob !== "squire") {
        this.spawnRing(unit.x, unit.z, 0xffe066, 1.4);
        this.spawnParticles(unit.x, 1.0, unit.z, 0xffe066, 7);
        this.addFloat(unit.x, 2.3, unit.z, `✨ ${def.name}!`, "#ffe47a", 12);
        audio.classPromote();
      } else {
        this.spawnParticles(unit.x, 0.9, unit.z, 0x99d6ff, 4);
      }
    }

    // 永远由玩家手动点击触发出征！且严格遵守战场同时出战人数上限（初期最多 5 只）！
    launchRalliedWave() {
      if (this.cloud.gameLocked) return { ok: false, message: "老师已暂停游戏" };
      const activeBattle = this.getActiveBattleCount();
      if (activeBattle > 0) {
        return {
          ok: false,
          reason: "in_battle",
          message: `前线尚有 ${activeBattle} 名骑士正在作战！请等本波结束，或点击「撤回重整」后再派下一波。`
        };
      }
      if (this.enemies.length === 0) {
        return { ok: false, reason: "no_enemies", message: "全图怪物已清空！点击凯旋弹窗可开启下一周目远征！" };
      }

      const readyUnits = this.allies.filter((a) => a.state === "rallied").slice(0, this.getBatchTarget());
      if (readyUnits.length === 0) {
        return {
          ok: false,
          reason: "no_ready",
          message: this.isAutoTrainUnlocked()
            ? "右侧集结线暂无就绪士兵，稍等片刻木桩练完即刻到位！"
            : "还没有就绪士兵！先点击「🗡️ 点击训兵」或蓝城堡/木桩训练骑士！"
        };
      }

      const chargeDur = this.profile.tech.charge_banner > 0 ? 8.0 : 0;
      for (const u of readyUnits) {
        u.state = "march";
        if (chargeDur > 0) u.chargeTimer = chargeDur;
      }
      this.wasInBattle = true;
      this.currentWaveKills = 0;
      this.profile.stats.totalWaves += 1;
      this.spawnRing(WORLD.RALLY_X, 0, 0xffe066, 6.2);
      this.addFloat(WORLD.RALLY_X, 3.2, 0, `🎺 ${readyUnits.length} 人骑士团出征!!`, "#ffe67a", 16);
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
        this.addFloat(WORLD.RALLY_X + 4, 3.0, 0, `🏳️ 召回 ${count} 名骑士回城重整`, "#ffd682", 14);
        return { ok: true, count };
      }
      return { ok: false, count: 0 };
    }

    // =========================================================================
    // 全图 12 据点 115 只怪物同步平铺 & 击杀进度持久保留！
    // =========================================================================
    spawnAllUncapturedCamps() {
      this.enemies = [];
      this.capturedSet = new Set();
      for (let i = 0; i < this.profile.capturedCamps; i++) this.capturedSet.add(i);

      const prestigeHpScale = Math.pow(2.45, this.profile.prestige);
      const prestigeAtkScale = Math.pow(1.75, this.profile.prestige);

      for (let idx = this.profile.capturedCamps; idx < CAMPS.length; idx++) {
        const camp = CAMPS[idx];
        const killedArr = this.profile.campKilled[String(idx)] || [];
        const killedSet = new Set(killedArr);
        const list = camp.enemies;
        const n = list.length;

        let spawnedInCamp = 0;
        list.forEach((eid, slotIdx) => {
          if (killedSet.has(slotIdx)) return;
          const def = ENEMY_DEFS[eid] || ENEMY_DEFS.slime;
          const isBoss = !!def.boss;
          const t = isBoss ? 0.92 : (slotIdx / Math.max(1, n - 1));
          // 在营地区间内自然错落平铺，铺满 5 条纵深战道！
          const jitterX = isBoss ? 0 : (((slotIdx * 37) % 11) - 5) * 0.14;
          const x = Math.max(camp.minX, Math.min(camp.maxX, camp.minX + t * (camp.maxX - camp.minX) + jitterX));
          const laneZ = isBoss ? 0 : WORLD.LANE_ZS[slotIdx % 5] + (((slotIdx * 19) % 7) - 3) * 0.12;
          const maxHp = Math.round(def.hp * prestigeHpScale);
          const savedBossHp = isBoss ? (this.profile.campBossHp[String(idx)] || 0) : 0;
          const hp = savedBossHp > 0 ? Math.min(maxHp, savedBossHp) : maxHp;
          const atk = Math.round(def.atk * prestigeAtkScale);

          this.enemies.push({
            id: this.nextId++,
            side: "enemy",
            enemyId: def.id,
            def,
            campIdx: idx,
            slotIdx,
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
            boss: isBoss,
            elite: !!def.elite
          });
          spawnedInCamp++;
        });

        if (spawnedInCamp === 0) {
          this.capturedSet.add(idx);
        }
      }

      this.recomputeContiguousCapturedCamps();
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
        if (e.boss && e.hp > 0 && e.hp < e.maxHp) {
          this.profile.campBossHp[String(e.campIdx)] = Math.ceil(e.hp);
        }
      }
    }

    onCampCaptured(camp) {
      if (this.capturedSet.has(camp.idx)) return;
      this.capturedSet.add(camp.idx);
      delete this.profile.campKilled[String(camp.idx)];
      delete this.profile.campBossHp[String(camp.idx)];
      this.recomputeContiguousCapturedCamps();

      audio.campCapture();
      this.scene3d.screenShake = Math.max(this.scene3d.screenShake, camp.isBoss ? 0.55 : 0.25);
      this.spawnRing(camp.x, 0, 0x4cc4ff, camp.isBoss ? 8.5 : 5.5);
      this.addFloat(camp.x, 3.8, 0, `🚩 占领【${camp.name}】!`, "#7fe6ff", 16);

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
      this.wasInBattle = false;
      // 保留全部村庄建筑、科技树和资源，将当前前线大军回收至集结线待命！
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
      this.ui.showToast(`🔥 已开启第 ${this.profile.prestige + 1} 周目远征！全图百怪重整，金币收益飙升！`);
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
        this.addFloat(target.x, target.def.scale + 1.5, target.z, `💥 融化! -${burst}`, "#ff9642", 16);
        this.spawnRing(target.x, target.z, 0xff8c42, 3.6);
        this.spawnParticles(target.x, 1.0, target.z, 0xff7733, 12);
        this.spawnParticles(target.x, 1.0, target.z, 0x6ee8ff, 8);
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
        this.addFloat(target.x, target.def.scale + 1.5, target.z, `🌩️ 剧毒超载!`, "#d87cff", 16);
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

      if ((elem === "wind" && existing && existing !== "wind") || (existing === "wind" && elem !== "wind")) {
        const spreadElem = elem === "wind" ? existing : elem;
        const radius = 6.2 + t.elem_swirl * 0.8;
        const swirlDmg = Math.round(baseDamage * (0.95 + t.elem_swirl * 0.26) * rMult);
        target.element = spreadElem;
        target.elementTimer = 6.0;
        this.profile.stats.reactionsTriggered += 1;
        this.addFloat(target.x, target.def.scale + 1.5, target.z, `🌀 扩散·${ELEMENT_DEFS[spreadElem].name}!`, "#6bffcf", 15);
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
      // 受到任何攻击（含弓箭手/法师远程打击）立即进入反击仇恨状态，并惊动身旁紧邻同伴！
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
        enemy.x + (Math.random() - 0.5) * 0.6,
        enemy.def.scale + 0.5,
        enemy.z,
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
      this.currentWaveKills += 1;
      this.spawnParticles(enemy.x, 1.0, enemy.z, parseInt(enemy.def.color.slice(1), 16) || 0xffffff, enemy.boss ? 22 : 9);

      // 持久记录该据点被击杀的怪物编号（波次间及刷新后均保留进度！）
      const campKey = String(enemy.campIdx);
      if (!this.profile.campKilled[campKey]) this.profile.campKilled[campKey] = [];
      if (!this.profile.campKilled[campKey].includes(enemy.slotIdx)) {
        this.profile.campKilled[campKey].push(enemy.slotIdx);
      }
      if (enemy.boss) delete this.profile.campBossHp[campKey];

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
          this.addFloat(attacker.x, 2.5, attacker.z, `⭐ 晋升 ${attacker.stars}★!`, "#ffe666", 13);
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

      // 检查该据点是否全部清光 -> 立即占领！
      const remainingInCamp = this.enemies.filter((e) => e.campIdx === enemy.campIdx && e.hp > 0);
      if (remainingInCamp.length === 0 && CAMPS[enemy.campIdx]) {
        this.onCampCaptured(CAMPS[enemy.campIdx]);
      }
    }

    // =========================================================================
    // 战利品掉落、点击暴击 & 鼠标划过磁吸收集（核心解压手感！）
    // =========================================================================
    spawnDrop(x, z, type, amount, big = false) {
      if (this.drops.length > 160) {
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

      audio.coinCollect(isClickCrit, drop.type !== "gold");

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
      this.addFloat(slot.x, 4.2, slot.z, lv === 0 ? `🏗️ 建成 ${slot.name}!` : `⬆️ ${slot.name} Lv.${lv + 1}`, "#ffe67a", 15);
      this.syncProfileToCloud("build");
      this.ui.onStateChanged();
      return { ok: true, level: lv + 1 };
    }

    isTechNodeUnlocked(node) {
      if (!node.parents || node.parents.length === 0) return true;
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

      // 0. 确保所有未占领据点的怪物全部平铺在地图上
      if (!this.enemiesPopulated) {
        this.spawnAllUncapturedCamps();
      }

      // 1. 仅在点亮【自动训兵流水线】后，城堡才会自动派见习骑士进空闲木桩（绝不超过当前编队上限）！
      for (const d of this.dummies) {
        if (d.shake > 0) d.shake = Math.max(0, d.shake - dt);
      }
      if (this.isAutoTrainUnlocked()) {
        this.castleSpawnTimer -= dt;
        if (this.castleSpawnTimer <= 0 && this.getVillagePreparingCount() < this.getBatchTarget()) {
          const freeDummy = this.dummies.find((d) => !d.occupantId);
          if (freeDummy) {
            this.spawnRecruitForDummy(freeDummy);
            this.castleSpawnTimer = this.getCastleSpawnInterval();
          }
        }
      }

      // 2. 绝不自动发兵！已练好的士兵在右侧集结线静候玩家点击「立即发兵」!

      // 3. 更新我方骑士全生命周期
      const trainRate = 1 / this.getTrainDuration();
      const marchMult = this.getMarchSpeedMult();
      let healingNow = this.allies.filter((a) => a.state === "healing").length;
      const hospitalCap = this.getHospitalCap();

      for (const a of this.allies) {
        if (a._retired) continue;
        if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt);
        if (a.atkAnim > 0) a.atkAnim = Math.max(0, a.atkAnim - dt);
        if (a.inspiredTimer > 0) a.inspiredTimer = Math.max(0, a.inspiredTimer - dt);
        if (a.chargeTimer > 0) a.chargeTimer = Math.max(0, a.chargeTimer - dt);

        if (a.state === "walk_to_dummy") {
          const dummy = this.dummies.find((d) => d.id === a.dummyId);
          if (!dummy) { a.state = "walk_to_rally"; continue; }
          const tx = dummy.x - 0.85;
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
              if (healingNow < hospitalCap) {
                a.state = "healing";
                healingNow += 1;
              }
            } else {
              a._manualRetreat = false;
              a.hp = a.maxHp;
              if (this.getVillagePreparingCount() < this.getBatchTarget()) {
                a.state = "rallied";
              } else {
                a._retired = true;
              }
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
            if (this.getVillagePreparingCount() < this.getBatchTarget()) {
              a.state = "walk_to_rally";
              a.rallyX = WORLD.RALLY_X - Math.random() * 1.4;
              a.rallyZ = WORLD.LANE_ZS[a.laneRow % 5];
              if (this.profile.tech.hospital_fervor > 0) a.inspiredTimer = 14.0;
              this.addFloat(1.2, 3.2, WORLD.SOUTH_BUILD_Z, "✚ 满血归队!", "#7dff9d", 12);
            } else {
              // 整备队列已满编时，伤员痊愈归还城堡预备役（保证绝不超编！）
              a._retired = true;
              this.addFloat(1.2, 3.0, WORLD.SOUTH_BUILD_Z, "✚ 痊愈入城", "#9be8ff", 11);
            }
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
              const healAmt = Math.round(a.atk * 1.45 * fervorBoost);
              targetAlly.hp = Math.min(targetAlly.maxHp, targetAlly.hp + healAmt);
              this.spawnParticles(targetAlly.x, 1.0, targetAlly.z, 0xffe87a, 5);
              this.addFloat(targetAlly.x, 2.2, targetAlly.z, `+${healAmt}`, "#7eff9e", 11);
            }
          } else {
            const frontX = this.allies.reduce((m, u) => ((u.state === "march" || u.state === "fight") && !u.def.healer ? Math.max(m, u.x) : m), WORLD.RALLY_X + 6);
            const desiredX = Math.min(WORLD.ENEMY_CASTLE_X - 9, frontX - 4.2);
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
          const frontEnemyX = targetEnemy ? targetEnemy.x : (WORLD.ENEMY_CASTLE_X - 2);
          const speedBoost = a.x < frontEnemyX - 10 ? 1.48 : 1.0;
          const sp = a.speed * marchMult * fervorBoost * speedBoost;
          if (targetEnemy) {
            const dx = targetEnemy.x - a.x;
            const dz = targetEnemy.z - a.z;
            const d = Math.hypot(dx, dz) || 1;
            a.x += (dx / d) * sp * dt;
            a.z += (dz / d) * sp * 0.55 * dt;
          } else if (a.x < WORLD.ENEMY_CASTLE_X - 2) {
            a.x += sp * dt;
          }
          a.z = Math.max(-4.8, Math.min(4.8, a.z));
          a.walkPhase += dt * 11 * speedBoost;
        }
      }
      this.allies = this.allies.filter((a) => !a._retired);

      // 4. 更新全图平铺的敌方怪物（索敌范围增至 9.4 格，受远程/近战攻击触发 18 格仇恨反击，Boss 带范围顺劈！）
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.atkAnim > 0) e.atkAnim = Math.max(0, e.atkAnim - dt);
        if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.provokedTimer > 0) {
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
              if (e.hp <= 0) continue;
            }
          }
          if (e.elementTimer <= 0) e.element = null;
        }

        let targetAlly = null;
        let bestScore = Infinity;
        const campDef = CAMPS[e.campIdx];
        const isProvoked = (e.provokedTimer || 0) > 0;
        const searchRadius = isProvoked ? 18.0 : 9.4;
        const canPassiveAggro = e.campIdx <= this.profile.capturedCamps;
        for (const a of this.allies) {
          if (a._retired || a.hp <= 0 || (a.state !== "march" && a.state !== "fight")) continue;
          // 未被攻击的后方据点仅在我方推进逼近其领地边缘时被动接敌；一旦遭到远程或近战打击则无视边界立刻反击！
          if (!isProvoked && !canPassiveAggro && campDef && a.x < campDef.minX - 5.2) continue;
          const dist = Math.hypot(e.x - a.x, (e.z - a.z) * 0.8);
          if (dist <= searchRadius) {
            let score = dist;
            if (a.def.taunt) score -= 3.6;
            if (e.aggroTargetId === a.id && !a.def.taunt) score -= 1.6;
            if (dist <= e.range + 0.4) score -= 2.2;
            if (score < bestScore) {
              bestScore = score;
              targetAlly = a;
            }
          }
        }

        e.atkTimer -= dt;
        if (targetAlly) {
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
                this.spawnRing(e.x, e.z, 0xff4252, e.range + 0.9);
              }
              for (const tAlly of targets) {
                const armor = tAlly.def.armor || 0;
                const dmg = Math.max(1, Math.round(e.atk * (1 - armor)));
                tAlly.hp -= dmg;
                tAlly.hitFlash = 0.14;
                if (tAlly.hp <= 0) {
                  const reviveChance = this.getHospitalReviveChance();
                  if (reviveChance > 0 && Math.random() < reviveChance) {
                    tAlly.hp = 1;
                    tAlly.state = "retreat";
                    tAlly._manualRetreat = false;
                    this.spawnRing(tAlly.x, tAlly.z, 0x6bffa8, 1.8);
                    this.spawnParticles(tAlly.x, 1.0, tAlly.z, 0x6bffa8, 8);
                    this.addFloat(tAlly.x, 2.3, tAlly.z, "🏥 奇迹抢救复活!", "#7dffb0", 13);
                  } else {
                    tAlly.hp = 0;
                    tAlly._retired = true;
                    this.spawnParticles(tAlly.x, 0.9, tAlly.z, 0xd84c4c, 8);
                    this.addFloat(tAlly.x, 2.1, tAlly.z, "💀 阵亡", "#ff9a9a", 11);
                  }
                }
              }
            }
          } else {
            const sp = e.speed * (e.slowTimer > 0 ? 0.65 : 1);
            e.x += ((targetAlly.x - e.x) / dist) * sp * dt;
            e.z += ((targetAlly.z - e.z) / dist) * sp * 0.6 * dt;
            e.walkPhase += dt * 10;
          }
        } else {
          // 没遇敌时守在自己领地原位微微巡逻，保留持久掉血进度绝不偷回血！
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

      // 检测本波出征是否全部结束（全员撤回医院）
      const activeNow = this.getActiveBattleCount();
      if (this.wasInBattle && activeNow === 0) {
        this.wasInBattle = false;
        this.snapshotBossHps();
        this.syncProfileToCloud("wave_end");
        if (this.enemies.length > 0) {
          this.ui.showToast(`⚔️ 本波出征结束（击杀 ${this.currentWaveKills} 只，战果已保留）！点金币升级后再次发兵！`);
        }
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

    getCampRemainingCounts() {
      const counts = new Array(CAMPS.length).fill(0);
      for (const e of this.enemies) {
        if (e.hp > 0 && e.campIdx >= 0 && e.campIdx < CAMPS.length) counts[e.campIdx] += 1;
      }
      return counts;
    }

    getRenderSnapshot() {
      return {
        time: this.time,
        buildings: this.profile.buildings,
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
        preparingCount: this.getVillagePreparingCount(),
        trainingCount: this.getTrainingCount(),
        ralliedCount: this.getRalliedCount(),
        activeBattleCount: this.getActiveBattleCount(),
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
