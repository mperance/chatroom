// Core Real-Time Triple-Map Engine for Tri-Realm Day-Night Siege (三界昼夜防线)
// Simultaneously simulates Roof, Lawn, and Pool in one continuous non-pausing loop.
(function (global) {
  const { PLANTS, ZOMBIES, DEFAULT_DECKS } = global.PVZCatalog;
  const { MAPS, MAP_ORDER, STAGE_W } = global.PVZMaps;
  const { buildWaveSpawns, getWavePlan } = global.PVZWaves;
  const AudioMgr = global.PVZAudio;

  let nextEntityId = 1;
  function uid() {
    return nextEntityId++;
  }

  class TriRealmEngine {
    constructor(callbacks = {}) {
      this.cb = callbacks;
      this.running = false;
      this.paused = false;
      this.gameOver = false;
      this.breachInfo = null;

      // Global shared state
      this.sun = 150;
      this.elapsedTime = 0;
      this.waveNumber = 0;
      this.dayNightCycle = 0; // Increments every 3 waves: 0=Day, 1=Night, 2=Day...
      this.isNight = false;
      this.swapCharges = 0; // Earned +1 on every Day/Night transition

      this.currentStageLabel = '1-1';
      this.currentStageTitle = '前院初临';

      // Wave scheduling (strict clear-before-next-wave progression!)
      this.wavePhase = 'opening'; // 'opening' | 'fighting' | 'interwave'
      this.waveTimer = 22.0;      // Relaxed opening prep time before Wave 1
      this.interWaveDelay = 6.5;  // Breather duration AFTER previous wave is 100% cleared
      this.pendingSpawns = [];    // { delay, mapId, row, zombieId }
      this.waveTotalZombies = 0;
      this.waveKilledZombies = 0;
      this.firstZombieGroanPlayed = false;

      // Sky sun scheduler (Day only)
      this.skySunTimer = 5.5;
      this.skySunCursor = 0;

      // Player stats
      this.stats = {
        zombiesKilled: 0,
        plantsPlanted: 0,
        sunCollected: 0,
        dayNightSwitches: 0,
        coffeeUsed: 0,
      };

      // Active decks (can be configured pre-game & swapped live on Day/Night transitions)
      this.decks = {
        roof: [...DEFAULT_DECKS.roof],
        lawn: [...DEFAULT_DECKS.lawn],
        pool: [...DEFAULT_DECKS.pool],
      };

      // Classroom cloud identity, teacher unlimited privileges, cloud profile & live pause lock
      this.cloud = {
        authenticated: false,
        user: null,
        sessionToken: '',
        isTeacher: false,
        isSuperAdmin: false,
        gameLocked: false,
        stageActive: true,
        saving: false,
        dirty: false,
        profile: this.makeDefaultCloudProfile(),
      };
      this._runSynced = { kills: 0, switches: 0, coffee: 0 };

      this.maps = {};
      this.activeMapId = 'lawn';
      this.initMaps();
    }

    makeDefaultCloudProfile() {
      return {
        version: 1,
        bestWave: 0,
        bestStage: '1-1',
        bestKills: 0,
        totalKills: 0,
        totalRuns: 0,
        totalSwitches: 0,
        totalCoffee: 0,
        preferredDecks: {
          roof: [...DEFAULT_DECKS.roof],
          lawn: [...DEFAULT_DECKS.lawn],
          pool: [...DEFAULT_DECKS.pool],
        },
        updatedAt: 0,
      };
    }

    isUnlimited() {
      return !!(this.cloud.isTeacher || this.cloud.isSuperAdmin);
    }

    isExternallyFrozen() {
      return !!(this.cloud.gameLocked || !this.cloud.stageActive);
    }

    mergeCloudProfile(raw) {
      const base = this.makeDefaultCloudProfile();
      if (!raw || typeof raw !== 'object') return base;
      base.bestWave = Math.max(0, Math.floor(Number(raw.bestWave) || 0));
      base.bestStage = String(raw.bestStage || '1-1').slice(0, 24) || '1-1';
      base.bestKills = Math.max(0, Math.floor(Number(raw.bestKills) || 0));
      base.totalKills = Math.max(0, Math.floor(Number(raw.totalKills) || 0));
      base.totalRuns = Math.max(0, Math.floor(Number(raw.totalRuns) || 0));
      base.totalSwitches = Math.max(0, Math.floor(Number(raw.totalSwitches) || 0));
      base.totalCoffee = Math.max(0, Math.floor(Number(raw.totalCoffee) || 0));
      if (raw.preferredDecks && typeof raw.preferredDecks === 'object') {
        for (const mId of MAP_ORDER) {
          const arr = raw.preferredDecks[mId];
          if (Array.isArray(arr) && arr.length === 8 && arr.every((id) => Boolean(PLANTS[id]))) {
            base.preferredDecks[mId] = [...arr];
          }
        }
      }
      base.updatedAt = Number(raw.updatedAt) || 0;
      return base;
    }

    getLocalProfileKey() {
      const uid = this.cloud.user && (this.cloud.user.userId || this.cloud.user.id);
      return uid ? `pvz_tri_realm_profile_${uid}` : 'pvz_tri_realm_profile_local';
    }

    saveLocalProfile() {
      try {
        localStorage.setItem(this.getLocalProfileKey(), JSON.stringify(this.cloud.profile));
      } catch (_) {}
    }

    loadLocalProfile() {
      try {
        const raw = localStorage.getItem(this.getLocalProfileKey()) || localStorage.getItem('pvz_tri_realm_profile_local');
        if (raw) {
          this.cloud.profile = this.mergeCloudProfile(JSON.parse(raw));
          if (!this.running && !this.gameOver) {
            for (const mId of MAP_ORDER) this.decks[mId] = [...this.cloud.profile.preferredDecks[mId]];
          }
        }
      } catch (_) {}
    }

    commitRunProgressToProfile(opts = {}) {
      const prof = this.cloud.profile;
      const dKills = Math.max(0, this.stats.zombiesKilled - this._runSynced.kills);
      const dSwitches = Math.max(0, this.stats.dayNightSwitches - this._runSynced.switches);
      const dCoffee = Math.max(0, this.stats.coffeeUsed - this._runSynced.coffee);
      this._runSynced.kills += dKills;
      this._runSynced.switches += dSwitches;
      this._runSynced.coffee += dCoffee;

      if (opts.incrementRun) prof.totalRuns += 1;
      if (this.waveNumber > prof.bestWave) {
        prof.bestWave = this.waveNumber;
        prof.bestStage = this.currentStageLabel || prof.bestStage;
      }
      if (this.stats.zombiesKilled > prof.bestKills) {
        prof.bestKills = this.stats.zombiesKilled;
      }
      prof.totalKills += dKills;
      prof.totalSwitches += dSwitches;
      prof.totalCoffee += dCoffee;
      prof.preferredDecks = {
        roof: [...this.decks.roof],
        lawn: [...this.decks.lawn],
        pool: [...this.decks.pool],
      };
      prof.updatedAt = Date.now();
    }

    async syncProfileToCloud() {
      this.saveLocalProfile();
      this.emit('profileUpdated', this.cloud);
      if (!this.cloud.authenticated) return;
      if (this.cloud.saving) {
        this.cloud.dirty = true;
        return;
      }
      this.cloud.saving = true;
      this.cloud.dirty = false;
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (this.cloud.sessionToken) headers.Authorization = `Bearer ${this.cloud.sessionToken}`;
        const res = await fetch('/api/pvz/profile', {
          method: 'PUT',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({ profile: this.cloud.profile }),
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && data.profile) {
            this.cloud.profile = this.mergeCloudProfile(data.profile);
            this.saveLocalProfile();
            this.emit('profileUpdated', this.cloud);
          }
        }
      } catch (_) {
      } finally {
        this.cloud.saving = false;
        if (this.cloud.dirty) {
          setTimeout(() => this.syncProfileToCloud(), 500);
        }
      }
    }

    setCloudIdentity(user, sessionToken) {
      if (sessionToken) this.cloud.sessionToken = String(sessionToken);
      if (user && (user.userId || user.id)) {
        const role = String(user.role || '').toLowerCase();
        this.cloud.authenticated = true;
        this.cloud.user = {
          userId: String(user.userId || user.id),
          account: String(user.account || ''),
          username: String(user.username || user.name || '同学'),
          role: role || 'student',
        };
        this.cloud.isSuperAdmin = Boolean(user.isSuperAdmin || role === 'super_admin');
        this.cloud.isTeacher = Boolean(this.cloud.isSuperAdmin || user.isTeacher || user.isAdmin || role === 'teacher');
      }
      this.emit('profileUpdated', this.cloud);
    }

    async loadCloudProfile() {
      try {
        const headers = {};
        if (this.cloud.sessionToken) headers.Authorization = `Bearer ${this.cloud.sessionToken}`;
        const res = await fetch('/api/pvz/profile?optional=1', {
          method: 'GET',
          credentials: 'same-origin',
          headers,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.gameEnabled === false) this.setTeacherLocked(true);
          else if (data.gameEnabled === true && this.cloud.gameLocked) this.setTeacherLocked(false);
          if (data.authenticated && data.self) {
            this.setCloudIdentity(data.self, this.cloud.sessionToken);
            if (data.profile) {
              this.cloud.profile = this.mergeCloudProfile(data.profile);
              this.saveLocalProfile();
              if (!this.running && !this.gameOver) {
                for (const mId of MAP_ORDER) this.decks[mId] = [...this.cloud.profile.preferredDecks[mId]];
              }
            } else {
              this.loadLocalProfile();
              this.syncProfileToCloud();
            }
            this.emit('profileUpdated', this.cloud);
            return;
          }
        }
      } catch (_) {}
      this.loadLocalProfile();
      this.emit('profileUpdated', this.cloud);
    }

    setTeacherLocked(locked) {
      this.cloud.gameLocked = Boolean(locked);
      AudioMgr.setForceMuted(this.isExternallyFrozen());
      if (this.cloud.gameLocked && this.running) {
        this.commitRunProgressToProfile();
        this.syncProfileToCloud();
      }
      this.emit('teacherLock', this.cloud.gameLocked);
    }

    setStageActive(active) {
      this.cloud.stageActive = Boolean(active);
      AudioMgr.setForceMuted(this.isExternallyFrozen());
      this.emit('stageActive', this.cloud.stageActive);
    }

    handleLogout() {
      this.cloud.authenticated = false;
      this.cloud.user = null;
      this.cloud.sessionToken = '';
      this.cloud.isTeacher = false;
      this.cloud.isSuperAdmin = false;
      this.cloud.profile = this.makeDefaultCloudProfile();
      this.emit('profileUpdated', this.cloud);
    }

    initMaps() {
      this.maps = {};
      for (const mapId of MAP_ORDER) {
        const cfg = MAPS[mapId];
        const grid = [];
        for (let r = 0; r < cfg.rows; r++) {
          const rowArr = [];
          for (let c = 0; c < cfg.cols; c++) {
            rowArr.push({
              row: r,
              col: c,
              terrain: cfg.rowTypes[r],
              base: null,
              main: null,
              shell: null,
              craterTimer: 0,
            });
          }
          grid.push(rowArr);
        }

        const mowers = [];
        for (let r = 0; r < cfg.rows; r++) {
          mowers.push({
            id: uid(),
            row: r,
            x: cfg.gridLeft - 46,
            state: 'idle', // idle | moving | gone
            isWater: cfg.rowTypes[r] === 'water',
          });
        }

        this.maps[mapId] = {
          id: mapId,
          cfg,
          grid,
          plants: [],
          zombies: [],
          projectiles: [],
          suns: [],
          effects: [],
          mowers,
          cooldowns: {},
          iceFlashTimer: 0,
          bloverTimer: 0,
        };
      }
    }

    startNewGame(customDecks) {
      nextEntityId = 1;
      if (customDecks) {
        for (const mId of MAP_ORDER) {
          if (Array.isArray(customDecks[mId]) && customDecks[mId].length === 8) {
            this.decks[mId] = [...customDecks[mId]];
          }
        }
      }
      this.running = true;
      this.paused = false;
      this.gameOver = false;
      this.breachInfo = null;
      this.sun = 150;
      this.elapsedTime = 0;
      this.waveNumber = 0;
      this.dayNightCycle = 0;
      this.isNight = false;
      this.swapCharges = 0;
      this.currentStageLabel = '1-1';
      this.currentStageTitle = '前院初临';
      this.wavePhase = 'opening';
      this.waveTimer = 22.0;
      this.interWaveDelay = 6.5;
      this.pendingSpawns = [];
      this.waveTotalZombies = 0;
      this.waveKilledZombies = 0;
      this.firstZombieGroanPlayed = false;
      this.skySunTimer = 4.0;
      this.skySunCursor = 1; // Start sky sun on Lawn (default view)
      this.stats = {
        zombiesKilled: 0,
        plantsPlanted: 0,
        sunCollected: 0,
        dayNightSwitches: 0,
        coffeeUsed: 0,
      };
      this._runSynced = { kills: 0, switches: 0, coffee: 0 };
      this.activeMapId = 'lawn';
      this.initMaps();
      this.commitRunProgressToProfile({ incrementRun: true });
      this.syncProfileToCloud();

      // Give heavy cooldown cards a brief opening recharge (like PvZ1; skipped for teacher unlimited mode)
      if (!this.isUnlimited()) {
        for (const mId of MAP_ORDER) {
          for (const pId of this.decks[mId]) {
            const def = PLANTS[pId];
            if (def && def.cooldown >= 25) {
              this.maps[mId].cooldowns[pId] = Math.min(12, def.cooldown * 0.4);
            }
          }
        }
      }

      AudioMgr.playSFX('readysetplant', 0, 0.85);
      AudioMgr.syncSceneBGM(this.activeMapId, this.isNight);
      this.emit('readyBanner');
      this.emit('banner', { text: '三界昼夜防线启动！滚轮上下切换 屋顶 / 草地 / 水池', style: 'info', duration: 3.6 });
    }

    setPaused(flag) {
      if (!this.running || this.gameOver) return;
      if (this.paused === !!flag) return;
      this.paused = !!flag;
      AudioMgr.playSFX('pause', 0, 0.7);
      this.emit('pauseChange', this.paused);
    }

    setActiveMap(mapId) {
      if (!this.maps[mapId] || this.activeMapId === mapId) return;
      this.activeMapId = mapId;
      AudioMgr.syncSceneBGM(this.activeMapId, this.isNight);
      this.emit('mapChange', mapId);
    }

    // Bidirectional sleep check:
    // - Day plants sleep at Night; Night plants sleep at Day
    // - Carrier tools (FlowerPot, LilyPad, CoffeeBean) never sleep
    // - CoffeeBean wakes ANY sleeping plant for the CURRENT Day/Night cycle ONLY
    isPlantSleeping(plant) {
      const def = PLANTS[plant.type];
      if (!def || def.activeTime === 'always') return false;
      if (plant.wokenCycle === this.dayNightCycle) return false;
      if (def.activeTime === 'day' && this.isNight) return true;
      if (def.activeTime === 'night' && !this.isNight) return true;
      return false;
    }

    getWavesUntilSwitch() {
      if (this.waveNumber <= 0) return 3;
      const posInCycle = ((this.waveNumber - 1) % 3) + 1; // 1, 2, 3
      return 4 - posInCycle; // 3 -> 2 -> 1 -> switches on next wave!
    }

    // Validate whether a plant card can be placed on (mapId, row, col)
    canPlantAt(mapId, row, col, plantId) {
      const map = this.maps[mapId];
      const def = PLANTS[plantId];
      if (!map || !def) return { ok: false, reason: '无效位置' };
      if (row < 0 || row >= map.cfg.rows || col < 0 || col >= map.cfg.cols) {
        return { ok: false, reason: '超出边界' };
      }
      const cell = map.grid[row][col];
      if (cell.craterTimer > 0) return { ok: false, reason: '弹坑尚未恢复！' };

      // 1. CoffeeBean: can be planted on ANY sleeping plant (Day or Night!)
      if (def.role === 'coffee') {
        const target = this.getSleepingPlantOnCell(cell);
        if (!target) return { ok: false, reason: '只能种在正在睡觉的植物上！' };
        if (target.coffeeWaking > 0) return { ok: false, reason: '正在唤醒中！' };
        return { ok: true, mode: 'coffee', target };
      }

      // 2. Upgrades on existing main plant (TwinSunflower, GatlingPea, GloomShroom, Spikerock)
      if (def.upgradeFrom) {
        if (!cell.main || cell.main.type !== def.upgradeFrom) {
          const baseDef = PLANTS[def.upgradeFrom];
          return { ok: false, reason: `需要种在${baseDef ? baseDef.name : def.upgradeFrom}上升级！` };
        }
        return { ok: true, mode: 'upgrade' };
      }

      // 3. Cattail upgrades LilyPad directly
      if (def.upgradeFromBase === 'LilyPad') {
        if (cell.terrain !== 'water' || !cell.base || cell.base.type !== 'LilyPad') {
          return { ok: false, reason: '香蒲必须种在睡莲上！' };
        }
        if (cell.main) return { ok: false, reason: '睡莲上已有植物！' };
        return { ok: true, mode: 'cattail' };
      }

      // 4. PumpkinHead outer shell
      if (def.role === 'shell') {
        if (cell.shell) return { ok: false, reason: '此处已有南瓜头！' };
        if (cell.terrain === 'water' && !cell.base) return { ok: false, reason: '水池需先放睡莲！' };
        if (cell.terrain === 'roof' && !cell.base) return { ok: false, reason: '屋顶需先放花盆！' };
        if (cell.main && (cell.main.type === 'Spikeweed' || cell.main.type === 'Spikerock')) {
          return { ok: false, reason: '地刺上不能套南瓜头！' };
        }
        return { ok: true, mode: 'shell' };
      }

      // 5. LilyPad (water carrier)
      if (plantId === 'LilyPad') {
        if (cell.terrain !== 'water') return { ok: false, reason: '睡莲只能种在水池里！' };
        if (cell.base || cell.main) return { ok: false, reason: '该水面已有植物！' };
        return { ok: true, mode: 'base' };
      }

      // 6. FlowerPot (roof carrier; also allowed on bare grass if desired)
      if (plantId === 'FlowerPot') {
        if (cell.terrain === 'water') return { ok: false, reason: '花盆不能种在水里！' };
        if (cell.base || cell.main) return { ok: false, reason: '此处已有植物！' };
        return { ok: true, mode: 'base' };
      }

      // 7. Water-only plants (SeaShroom, TangleKelp)
      if (def.waterOnly) {
        if (cell.terrain !== 'water') return { ok: false, reason: '水生植物只能种在水池里！' };
        if (cell.base || cell.main) return { ok: false, reason: '该水面已被占用！' };
        return { ok: true, mode: 'main' };
      }

      // 8. Ground-only plants (Spikeweed)
      if (def.groundOnly) {
        if (cell.terrain !== 'grass') return { ok: false, reason: '地刺只能种在草地上！' };
        if (cell.main || cell.base || cell.shell) return { ok: false, reason: '此处已被占用！' };
        return { ok: true, mode: 'main' };
      }

      // 9. Standard main plants
      if (cell.terrain === 'water') {
        if (!cell.base || cell.base.type !== 'LilyPad') {
          return { ok: false, reason: '水池中需先种植睡莲！' };
        }
        if (def.noWater) return { ok: false, reason: '该植物不能种在睡莲上！' };
      }
      if (cell.terrain === 'roof') {
        if (!cell.base || cell.base.type !== 'FlowerPot') {
          return { ok: false, reason: '屋顶需先种植花盆！' };
        }
      }
      if (cell.main) return { ok: false, reason: '该格已有植物！' };
      return { ok: true, mode: 'main' };
    }

    getSleepingPlantOnCell(cell) {
      if (cell.main && this.isPlantSleeping(cell.main)) return cell.main;
      if (cell.shell && this.isPlantSleeping(cell.shell)) return cell.shell;
      return null;
    }

    tryPlant(mapId, row, col, plantId) {
      if (!this.running || this.paused || this.gameOver || this.isExternallyFrozen()) return false;
      const map = this.maps[mapId];
      const def = PLANTS[plantId];
      if (!map || !def) return false;

      const unlimited = this.isUnlimited();
      const cd = map.cooldowns[plantId] || 0;
      if (cd > 0.05) {
        AudioMgr.playSFX('buzzer', 120);
        this.emit('toast', `${def.name} 正在冷却中`);
        return false;
      }
      if (!unlimited && this.sun < def.cost) {
        AudioMgr.playSFX('buzzer', 120);
        this.emit('toast', `阳光不足（需要 ${def.cost}）`);
        return false;
      }

      const check = this.canPlantAt(mapId, row, col, plantId);
      if (!check.ok) {
        AudioMgr.playSFX('buzzer', 120);
        this.emit('toast', check.reason);
        return false;
      }

      if (!unlimited) this.sun -= def.cost;
      map.cooldowns[plantId] = unlimited ? Math.min(0.45, def.cooldown) : def.cooldown;
      const cell = map.grid[row][col];
      const pos = map.cfg.getCellCenter(row, col);

      // CoffeeBean special placement
      if (check.mode === 'coffee') {
        const target = check.target;
        target.coffeeWaking = 0.85;
        this.stats.coffeeUsed++;
        this.stats.plantsPlanted++;
        AudioMgr.playSFX('coffee', 0, 0.9);
        this.spawnEffect(map, {
          img: PLANTS.CoffeeBean.eat,
          x: pos.x,
          y: pos.baseY - 46,
          width: 44,
          height: 98,
          duration: 0.88,
          zIndex: row * 20 + 18,
        });
        return true;
      }

      // Upgrade replaces main plant
      if (check.mode === 'upgrade' && cell.main) {
        this.removePlant(map, cell.main);
      }

      const plant = {
        id: uid(),
        type: plantId,
        mapId,
        row,
        col,
        slot: check.mode === 'base' ? 'base' : (check.mode === 'shell' ? 'shell' : 'main'),
        x: pos.x,
        baseY: pos.baseY,
        hp: def.hp,
        maxHp: def.hp,
        wokenCycle: -1,
        coffeeWaking: 0,
        age: 0,
        timer: def.firstSun || (def.fireInterval ? def.fireInterval * 0.45 : 0),
        burstLeft: 0,
        burstTimer: 0,
        state: 'idle', // idle | attack | digest | armed | growing | squashing | exploding | hiding
        stateTimer: 0,
        glowTimer: 0,
        armed: def.role !== 'mine',
        grown: false,
        crushCharges: def.crushCharges || 0,
        squashTargetX: pos.x,
        animOverride: null,
        animTimer: 0,
      };

      if (plant.slot === 'base') cell.base = plant;
      else if (plant.slot === 'shell') cell.shell = plant;
      else cell.main = plant;

      map.plants.push(plant);
      this.stats.plantsPlanted++;

      // Planting sound + soil/splash effect
      if (cell.terrain === 'water' && (plant.slot === 'base' || def.waterOnly)) {
        AudioMgr.playSFX('plant_water', 40);
        this.spawnEffect(map, {
          img: 'assets/ui/GrowSpray.gif',
          x: pos.x,
          y: pos.baseY + 4,
          width: 82,
          height: 50,
          duration: 0.45,
          zIndex: row * 20 + 2,
        });
      } else {
        AudioMgr.playRandomSFX(['plant', 'plant2'], 40);
        this.spawnEffect(map, {
          img: 'assets/ui/GrowSoil.gif',
          x: pos.x,
          y: pos.baseY + 2,
          width: 78,
          height: 44,
          duration: 0.42,
          zIndex: row * 20 + 2,
        });
      }

      // If instant plant is awake right now, arm its short fuse immediately
      if (def.role === 'instant' && !this.isPlantSleeping(plant)) {
        plant.state = 'exploding';
        plant.stateTimer = def.fuseTime || 0.7;
        if (plant.type === 'DoomShroom') {
          plant.animOverride = def.beginBoom;
          plant.animTimer = 0.9;
        }
        if (plant.type === 'Blover') {
          AudioMgr.playSFX('blover', 0, 0.9);
          map.bloverTimer = 1.1;
        }
      }

      return true;
    }

    tryShovel(mapId, row, col) {
      if (!this.running || this.paused || this.gameOver || this.isExternallyFrozen()) return false;
      const map = this.maps[mapId];
      if (!map || row < 0 || row >= map.cfg.rows || col < 0 || col >= map.cfg.cols) return false;
      const cell = map.grid[row][col];
      const target = cell.main || cell.shell || cell.base;
      if (!target) return false;
      this.removePlant(map, target);
      AudioMgr.playSFX('shovel', 40);
      return true;
    }

    removePlant(map, plant) {
      const cell = map.grid[plant.row][plant.col];
      if (cell.main === plant) cell.main = null;
      if (cell.shell === plant) cell.shell = null;
      if (cell.base === plant) cell.base = null;
      const idx = map.plants.indexOf(plant);
      if (idx >= 0) map.plants.splice(idx, 1);
    }

    // Live non-pausing card deck swap (consumes 1 swap charge earned at Day/Night switches; unlimited for teachers)
    applyLiveDeckSwap(newDecks) {
      const unlimited = this.isUnlimited();
      if (!unlimited && this.swapCharges <= 0) return false;
      let anyChanged = false;
      for (const mId of MAP_ORDER) {
        if (!Array.isArray(newDecks[mId]) || newDecks[mId].length !== 8) continue;
        const oldDeck = this.decks[mId];
        const nextDeck = [...newDecks[mId]];
        const map = this.maps[mId];
        for (let i = 0; i < 8; i++) {
          if (oldDeck[i] !== nextDeck[i]) {
            anyChanged = true;
            const pid = nextDeck[i];
            if (!oldDeck.includes(pid) && !unlimited) {
              const def = PLANTS[pid];
              // Brief recharge on newly swapped-in card to prevent instant-bomb swap abuse
              map.cooldowns[pid] = Math.max(map.cooldowns[pid] || 0, Math.min(8, (def ? def.cooldown : 7.5) * 0.4));
            }
          }
        }
        this.decks[mId] = nextDeck;
      }
      if (!anyChanged) return false;
      if (!unlimited) this.swapCharges = Math.max(0, this.swapCharges - 1);
      this.commitRunProgressToProfile();
      this.syncProfileToCloud();
      AudioMgr.playSFX('seedlift', 0, 0.85);
      this.emit('decksUpdated');
      this.emit('toast', '卡槽已实时更新！');
      return true;
    }

    collectSun(mapId, sunId) {
      if (!this.running || this.paused || this.gameOver || this.isExternallyFrozen()) return false;
      const map = this.maps[mapId];
      if (!map) return false;
      const s = map.suns.find((item) => item.id === sunId && !item.collecting);
      if (!s) return false;
      s.collecting = true;
      s.collectTimer = 0.42;
      s.startX = s.x;
      s.startY = s.y;
      this.sun = Math.min(9990, this.sun + s.value);
      this.stats.sunCollected += s.value;
      AudioMgr.playSFX('points', 35, 0.8);
      return true;
    }

    spawnSun(map, opts) {
      map.suns.push({
        id: uid(),
        x: opts.x,
        y: opts.y,
        targetX: opts.targetX ?? opts.x,
        targetY: opts.targetY ?? opts.y,
        vy: opts.vy ?? 0,
        vx: opts.vx ?? 0,
        fromSky: Boolean(opts.fromSky),
        value: opts.value || 25,
        age: 0,
        maxAge: 13.5,
        collecting: false,
        collectTimer: 0,
        startX: opts.x,
        startY: opts.y,
        small: (opts.value || 25) < 25,
      });
    }

    spawnEffect(map, fx) {
      map.effects.push(Object.assign({ id: uid(), age: 0, zIndex: 500 }, fx));
    }

    spawnZombie(mapId, row, zombieId, customX) {
      const map = this.maps[mapId];
      const def = ZOMBIES[zombieId];
      if (!map || !def) return null;
      const r = Math.max(0, Math.min(map.cfg.rows - 1, row));
      const startX = customX !== undefined ? customX : (STAGE_W + 25 + Math.random() * 55);
      const isWaterRow = map.cfg.rowTypes[r] === 'water';

      const z = {
        id: uid(),
        type: zombieId,
        mapId,
        row: r,
        x: startX,
        hp: def.hp,
        maxHp: def.hp,
        armor: def.armor || 0,
        maxArmor: def.armor || 0,
        balloonHp: def.balloonHp || 0,
        flying: Boolean(def.isFlying),
        submerged: false,
        inWater: false,
        hasPole: Boolean(def.canVault),
        vaulting: 0,
        angry: false,
        paperPause: 0,
        hasImp: Boolean(def.isGargantuar),
        throwTimer: 0,
        smashTimer: 0,
        summonTimer: def.isDancer ? 4.2 : 0,
        jackTimer: def.isJackBox ? (5.5 + Math.random() * 9.5) : 0,
        jackPopping: 0,
        slowTimer: 0,
        freezeTimer: 0,
        butterTimer: 0,
        hitFlash: 0,
        charmed: false,
        eating: false,
        dying: false,
        deathType: 'normal', // normal | boom
        deathTimer: 0,
        lostHead: false,
        isWaterRow,
        garlicCooldown: 0,
        chompSfxTimer: 0,
      };
      map.zombies.push(z);
      if (!this.firstZombieGroanPlayed) {
        this.firstZombieGroanPlayed = true;
        AudioMgr.playSFX('awooga', 0, 0.85);
      }
      return z;
    }

    // ==================== MAIN TICK ====================
    update(dt) {
      if (!this.running || this.paused || this.gameOver || this.isExternallyFrozen()) return;
      const clampedDt = Math.min(dt, 0.05);
      this.elapsedTime += clampedDt;

      // 1. Update wave progression & scheduled zombie spawns
      this.updateWaveDirector(clampedDt);

      // 2. Sky sun spawning during Day ONLY
      if (!this.isNight) {
        this.skySunTimer -= clampedDt;
        if (this.skySunTimer <= 0) {
          this.skySunTimer = 7.2 + Math.random() * 2.4;
          // Distribute sky suns across all 3 maps (with mild bias toward active map so player always sees sky suns)
          const targetMapId = Math.random() < 0.48
            ? this.activeMapId
            : MAP_ORDER[this.skySunCursor++ % MAP_ORDER.length];
          const m = this.maps[targetMapId];
          const col = Math.floor(Math.random() * m.cfg.cols);
          const row = Math.floor(Math.random() * m.cfg.rows);
          const cellPos = m.cfg.getCellCenter(row, col);
          this.spawnSun(m, {
            x: cellPos.x + (Math.random() * 34 - 17),
            y: 32,
            targetY: Math.min(545, cellPos.baseY - 12),
            fromSky: true,
            value: 25,
          });
        }
      }

      // 3. Simulate ALL THREE MAPS simultaneously every single frame!
      for (const mapId of MAP_ORDER) {
        this.updateMap(this.maps[mapId], clampedDt);
        if (this.gameOver) break;
      }
    }

    getAliveEnemyCount() {
      let aliveEnemies = 0;
      for (const mId of MAP_ORDER) {
        for (const z of this.maps[mId].zombies) {
          if (!z.dying && !z.charmed) aliveEnemies++;
        }
      }
      return aliveEnemies;
    }

    getRemainingWaveEnemies() {
      return this.pendingSpawns.length + this.getAliveEnemyCount();
    }

    updateWaveDirector(dt) {
      // Phase 1: Opening prep before Wave 1
      if (this.wavePhase === 'opening') {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.triggerNextWave();
        }
        return;
      }

      // Phase 2: Fighting current wave — strictly waits until ALL zombies in this wave are defeated!
      if (this.wavePhase === 'fighting') {
        for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
          const sp = this.pendingSpawns[i];
          sp.delay -= dt;
          if (sp.delay <= 0) {
            this.spawnZombie(sp.mapId, sp.row, sp.zombieId);
            this.pendingSpawns.splice(i, 1);
          }
        }

        // Only advance to breather once EVERY pending spawn has entered AND EVERY enemy zombie is defeated!
        if (this.pendingSpawns.length === 0 && this.getAliveEnemyCount() === 0) {
          this.wavePhase = 'interwave';
          this.waveTimer = this.interWaveDelay;
          const nextWave = this.waveNumber + 1;
          const nextCycle = Math.floor((nextWave - 1) / 3);
          const willSwitch = nextCycle !== this.dayNightCycle;
          const nextIsNight = nextCycle % 2 === 1;
          this.emit('banner', {
            text: willSwitch
              ? `✅ 第 ${this.waveNumber} 波已全灭！${Math.ceil(this.interWaveDelay)} 秒后进入第 ${nextWave} 波（${nextIsNight ? '🌙 即将切黑夜' : '☀️ 即将切白天'}）`
              : `✅ 第 ${this.waveNumber} 波已全灭！休整 ${Math.ceil(this.interWaveDelay)} 秒后进入第 ${nextWave} 波`,
            style: 'info',
            duration: 3.5,
          });
        }
        return;
      }

      // Phase 3: Inter-wave breather countdown -> launches next wave
      if (this.wavePhase === 'interwave') {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.triggerNextWave();
        }
      }
    }

    triggerNextWave() {
      this.waveNumber += 1;
      this.wavePhase = 'fighting';

      // Check Day/Night transition: switches every 3 waves (Waves 4, 7, 10, 13, ...)
      const nextCycle = Math.floor((this.waveNumber - 1) / 3);
      const nextIsNight = nextCycle % 2 === 1;
      if (nextCycle !== this.dayNightCycle) {
        this.dayNightCycle = nextCycle;
        this.isNight = nextIsNight;
        this.swapCharges += 1;
        this.stats.dayNightSwitches += 1;
        AudioMgr.syncSceneBGM(this.activeMapId, this.isNight);
        this.emit('dayNightChange', {
          isNight: this.isNight,
          cycle: this.dayNightCycle,
          wave: this.waveNumber,
          swapCharges: this.swapCharges,
        });
        this.emit('banner', {
          text: this.isNight
            ? `🌙 第 ${this.waveNumber} 波 · 黑夜降临！白天植物休眠 / 蘑菇苏醒 · 获得实时换卡机会`
            : `☀️ 第 ${this.waveNumber} 波 · 黎明破晓！黑夜蘑菇休眠 / 白天植物苏醒 · 获得实时换卡机会`,
          style: this.isNight ? 'night' : 'day',
          duration: 4.5,
        });
      }

      const { plan, spawns } = buildWaveSpawns(this.waveNumber, ZOMBIES, MAPS);
      this.currentStageLabel = plan.stageLabel;
      this.currentStageTitle = plan.stageTitle;
      this.pendingSpawns.push(...spawns);
      this.waveTotalZombies = spawns.length;
      this.waveKilledZombies = 0;
      this.waveTimer = 0;

      if (this.waveNumber > this.cloud.profile.bestWave || this.waveNumber % 3 === 1) {
        this.commitRunProgressToProfile();
        this.syncProfileToCloud();
      }

      if (plan.isFlag) {
        AudioMgr.playSFX('hugewave', 0, 0.9);
        AudioMgr.playSFX('siren', 0, 0.7);
        this.emit('banner', {
          text: `🚩 一大波僵尸正在接近！（${plan.stageLabel} · 第 ${this.waveNumber} 波）`,
          style: 'huge',
          duration: 4.0,
        });
      } else if (this.waveNumber === 1) {
        this.emit('banner', {
          text: `⚔️ 第 1 波（原版 ${plan.stageLabel}）僵尸来袭！`,
          style: 'info',
          duration: 2.6,
        });
      }
      this.emit('waveStart', plan);
    }

    updateMap(map, dt) {
      // Cooldowns
      for (const key in map.cooldowns) {
        if (map.cooldowns[key] > 0) {
          map.cooldowns[key] = Math.max(0, map.cooldowns[key] - dt);
        }
      }

      if (map.iceFlashTimer > 0) map.iceFlashTimer = Math.max(0, map.iceFlashTimer - dt);
      if (map.bloverTimer > 0) map.bloverTimer = Math.max(0, map.bloverTimer - dt);

      // Crater timers
      for (let r = 0; r < map.cfg.rows; r++) {
        for (let c = 0; c < map.cfg.cols; c++) {
          if (map.grid[r][c].craterTimer > 0) {
            map.grid[r][c].craterTimer = Math.max(0, map.grid[r][c].craterTimer - dt);
          }
        }
      }

      // Update plants
      for (let i = map.plants.length - 1; i >= 0; i--) {
        const plant = map.plants[i];
        if (!plant) continue;
        this.updatePlant(map, plant, dt);
      }

      // Update projectiles
      this.updateProjectiles(map, dt);

      // Update zombies
      this.updateZombies(map, dt);

      // Update mowers
      this.updateMowers(map, dt);

      // Update suns
      this.updateSuns(map, dt);

      // Update visual effects
      for (let i = map.effects.length - 1; i >= 0; i--) {
        const fx = map.effects[i];
        fx.age += dt;
        if (fx.age >= fx.duration) {
          map.effects.splice(i, 1);
        }
      }
    }

    // ==================== PLANT AI ====================
    updatePlant(map, plant, dt) {
      const def = PLANTS[plant.type];
      plant.age += dt;
      if (plant.glowTimer > 0) plant.glowTimer = Math.max(0, plant.glowTimer - dt);
      if (plant.animTimer > 0) {
        plant.animTimer -= dt;
        if (plant.animTimer <= 0) plant.animOverride = null;
      }

      // CoffeeBean waking countdown
      if (plant.coffeeWaking > 0) {
        plant.coffeeWaking -= dt;
        if (plant.coffeeWaking <= 0) {
          plant.coffeeWaking = 0;
          plant.wokenCycle = this.dayNightCycle;
          AudioMgr.playSFX('wakeup', 40, 0.85);
          // If it's an instant plant, trigger fuse immediately upon waking!
          if (def.role === 'instant') {
            plant.state = 'exploding';
            plant.stateTimer = def.fuseTime || 0.7;
            if (plant.type === 'DoomShroom') {
              plant.animOverride = def.beginBoom;
              plant.animTimer = 0.9;
            }
            if (plant.type === 'Blover') {
              AudioMgr.playSFX('blover', 0, 0.9);
              map.bloverTimer = 1.1;
            }
          }
        }
        return;
      }

      // Check bidirectional sleep!
      const sleeping = this.isPlantSleeping(plant);
      if (sleeping) {
        // Sleeping plants pause active abilities (walls/carriers remain physically intact)
        return;
      }

      // Instant plants waking up naturally when Day/Night switches
      if (def.role === 'instant') {
        if (plant.state !== 'exploding') {
          plant.state = 'exploding';
          plant.stateTimer = def.fuseTime || 0.7;
          if (plant.type === 'DoomShroom') {
            plant.animOverride = def.beginBoom;
            plant.animTimer = 0.9;
          }
          if (plant.type === 'Blover') {
            AudioMgr.playSFX('blover', 0, 0.9);
            map.bloverTimer = 1.1;
          }
        }
        plant.stateTimer -= dt;
        if (plant.stateTimer <= 0) {
          this.triggerInstantPlant(map, plant, def);
        }
        return;
      }

      // Economy plants: SunFlower, TwinSunflower, SunShroom
      if (def.role === 'eco') {
        if (plant.type === 'SunShroom' && !plant.grown && plant.age >= def.growTime) {
          plant.grown = true;
          AudioMgr.playSFX('plant2', 80, 0.65);
        }
        plant.timer -= dt;
        if (plant.timer <= 0) {
          plant.timer = def.sunInterval + (Math.random() * 2 - 1);
          plant.glowTimer = 1.1;
          const count = def.sunCount || 1;
          const val = plant.type === 'SunShroom' ? (plant.grown ? def.grownSunValue : def.sunValue) : def.sunValue;
          for (let k = 0; k < count; k++) {
            const dx = (k === 0 ? -1 : 1) * (14 + Math.random() * 14);
            this.spawnSun(map, {
              x: plant.x + (count > 1 ? dx : (Math.random() * 24 - 12)),
              y: plant.baseY - 46,
              targetY: plant.baseY - 4 + Math.random() * 12,
              vx: (Math.random() * 24 - 12),
              vy: -95,
              fromSky: false,
              value: val,
            });
          }
        }
        return;
      }

      // PotatoMine
      if (def.role === 'mine') {
        if (!plant.armed) {
          plant.timer += dt;
          if (plant.timer >= def.armTime) {
            plant.armed = true;
            AudioMgr.playSFX('plant2', 80, 0.65);
          }
          return;
        }
        const hitZ = map.zombies.find(
          (z) => !z.dying && !z.charmed && !z.flying && z.row === plant.row && Math.abs(z.x - plant.x) < 42
        );
        if (hitZ) {
          AudioMgr.playSFX('potato_mine', 0, 0.9);
          for (const z of map.zombies) {
            if (!z.dying && !z.charmed && !z.flying && z.row === plant.row && Math.abs(z.x - plant.x) < 68) {
              this.damageZombie(map, z, def.damage, { explosive: true, bypassArmor: true });
            }
          }
          this.spawnEffect(map, {
            img: def.boom,
            x: plant.x,
            y: plant.baseY - 26,
            width: 132,
            height: 94,
            duration: 0.95,
            zIndex: plant.row * 20 + 18,
          });
          this.removePlant(map, plant);
        }
        return;
      }

      // TangleKelp (water instant drag)
      if (def.role === 'kelp') {
        const hitZ = map.zombies.find(
          (z) => !z.dying && !z.charmed && !z.flying && z.row === plant.row && Math.abs(z.x - plant.x) < 48
        );
        if (hitZ) {
          AudioMgr.playSFX('zombie_entering_water', 0, 0.9);
          this.damageZombie(map, hitZ, 9999, { bypassArmor: true, silent: true });
          this.spawnEffect(map, {
            img: 'assets/ui/splash.png',
            x: hitZ.x,
            y: plant.baseY - 8,
            width: 96,
            height: 60,
            duration: 0.6,
            zIndex: plant.row * 20 + 18,
          });
          this.removePlant(map, plant);
        }
        return;
      }

      // Squash
      if (def.role === 'squash') {
        if (plant.state === 'squashing') {
          plant.stateTimer -= dt;
          plant.x += (plant.squashTargetX - plant.x) * Math.min(1, dt * 8);
          if (plant.stateTimer <= 0) {
            AudioMgr.playSFX('gargantuar_thump', 0, 0.8);
            for (const z of map.zombies) {
              if (!z.dying && !z.charmed && !z.flying && z.row === plant.row && Math.abs(z.x - plant.squashTargetX) < 68) {
                this.damageZombie(map, z, def.damage, { bypassArmor: true });
              }
            }
            this.removePlant(map, plant);
          }
          return;
        }
        const target = map.zombies.find(
          (z) => !z.dying && !z.charmed && !z.flying && z.row === plant.row && z.x > plant.x - 58 && z.x < plant.x + 95
        );
        if (target) {
          plant.state = 'squashing';
          plant.stateTimer = 0.68;
          plant.squashTargetX = target.x;
          plant.animOverride = def.attack;
          plant.animTimer = 0.72;
          AudioMgr.playSFX('squash_hmm', 0, 0.85);
        }
        return;
      }

      // Chomper
      if (def.role === 'chomper') {
        if (plant.state === 'digest') {
          plant.stateTimer -= dt;
          if (plant.stateTimer <= 0) plant.state = 'idle';
          return;
        }
        if (plant.state === 'attack') {
          plant.stateTimer -= dt;
          if (plant.stateTimer <= 0) {
            if (plant.nextDigest) {
              plant.state = 'digest';
              plant.stateTimer = def.chewTime;
              plant.nextDigest = false;
            } else {
              plant.state = 'idle';
            }
          }
          return;
        }
        const target = map.zombies.find(
          (z) => !z.dying && !z.charmed && !z.flying && !z.submerged && z.row === plant.row && z.x > plant.x - 10 && z.x < plant.x + 108
        );
        if (target) {
          const zDef = ZOMBIES[target.type];
          AudioMgr.playSFX('bigchomp', 0, 0.85);
          if (zDef.isGargantuar || zDef.isVehicle) {
            this.damageZombie(map, target, 120, { bypassArmor: false });
            plant.state = 'attack';
            plant.stateTimer = 0.7;
            plant.animOverride = def.attack;
            plant.animTimer = 0.7;
            plant.nextDigest = false;
          } else {
            this.damageZombie(map, target, 9999, { bypassArmor: true, silent: true });
            plant.state = 'attack';
            plant.stateTimer = 0.65;
            plant.animOverride = def.attack;
            plant.animTimer = 0.65;
            plant.nextDigest = true;
          }
        }
        return;
      }

      // Spikeweed / Spikerock
      if (def.role === 'spike') {
        plant.timer -= dt;
        if (plant.timer <= 0) {
          const victims = map.zombies.filter(
            (z) => !z.dying && !z.charmed && !z.flying && z.row === plant.row && Math.abs(z.x - plant.x) < 46
          );
          if (victims.length > 0) {
            plant.timer = def.tickInterval;
            for (const z of victims) {
              const zDef = ZOMBIES[z.type];
              if (zDef.isVehicle) {
                // Pop Zomboni!
                AudioMgr.playSFX('explosion', 0, 0.75);
                this.damageZombie(map, z, 9999, { bypassArmor: true, explosive: true });
                if (plant.type === 'Spikerock' && plant.crushCharges > 1) {
                  plant.crushCharges--;
                  plant.hp = Math.round((plant.crushCharges / 9) * plant.maxHp);
                } else {
                  this.removePlant(map, plant);
                  return;
                }
              } else {
                this.damageZombie(map, z, def.damage, { bypassShield: true });
              }
            }
          }
        }
        return;
      }

      // ScaredyShroom hiding check
      if (def.role === 'scaredy') {
        const scared = map.zombies.some(
          (z) => !z.dying && !z.charmed && Math.abs(z.row - plant.row) <= 1 && Math.abs(z.x - plant.x) < 125
        );
        plant.state = scared ? 'hiding' : 'idle';
        if (scared) return;
      }

      // Burst firing continuation (Repeater, GatlingPea, Cattail)
      if (plant.burstLeft > 0) {
        plant.burstTimer -= dt;
        if (plant.burstTimer <= 0) {
          plant.burstLeft--;
          plant.burstTimer = 0.16;
          this.firePlantShot(map, plant, def);
        }
      }

      // Primary fire cooldown
      if (['shooter', 'scaredy', 'fume', 'gloom', 'threepeater', 'splitpea', 'starfruit', 'cactus', 'cattail', 'pult'].includes(def.role)) {
        plant.timer -= dt;
        if (plant.timer <= 0) {
          const hasTarget = this.plantHasTarget(map, plant, def);
          if (hasTarget) {
            plant.timer = def.fireInterval + (Math.random() * 0.12 - 0.06);
            this.firePlantShot(map, plant, def);
            if (def.burst && def.burst > 1) {
              plant.burstLeft = def.burst - 1;
              plant.burstTimer = 0.16;
            }
          } else {
            plant.timer = 0.12;
          }
        }
      }
    }

    triggerInstantPlant(map, plant, def) {
      const pos = map.cfg.getCellCenter(plant.row, plant.col);

      if (plant.type === 'CherryBomb') {
        AudioMgr.playSFX('cherrybomb', 0, 0.9);
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && Math.abs(z.row - plant.row) <= 1 && Math.abs(z.x - plant.x) <= 135) {
            this.damageZombie(map, z, def.damage, { explosive: true, bypassArmor: true });
          }
        }
        this.spawnEffect(map, {
          img: def.boom,
          x: pos.x,
          y: pos.baseY - 40,
          width: 213,
          height: 196,
          duration: 0.9,
          zIndex: 600,
        });
      } else if (plant.type === 'Jalapeno') {
        AudioMgr.playSFX('jalapeno', 0, 0.9);
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && z.row === plant.row) {
            this.damageZombie(map, z, def.damage, { explosive: true, bypassArmor: true });
          }
        }
        this.spawnEffect(map, {
          img: def.attack,
          x: map.cfg.gridLeft + map.cfg.colW * 4.5,
          y: pos.baseY - 36,
          width: 755,
          height: 131,
          duration: 1.0,
          zIndex: plant.row * 20 + 19,
        });
      } else if (plant.type === 'IceShroom') {
        AudioMgr.playSFX('frozen', 0, 0.9);
        map.iceFlashTimer = 0.65;
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed) {
            this.damageZombie(map, z, def.damage, { bypassShield: true });
            z.freezeTimer = Math.max(z.freezeTimer, def.freezeDur);
            z.slowTimer = Math.max(z.slowTimer, def.slowDur);
          }
        }
        this.spawnEffect(map, {
          img: def.snow,
          x: pos.x,
          y: pos.baseY - 30,
          width: 120,
          height: 100,
          duration: 0.9,
          zIndex: 600,
        });
      } else if (plant.type === 'DoomShroom') {
        AudioMgr.playSFX('doomshroom', 0, 0.95);
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && Math.abs(z.row - plant.row) <= 2 && Math.abs(z.x - plant.x) <= 235) {
            this.damageZombie(map, z, def.damage, { explosive: true, bypassArmor: true });
          }
        }
        this.spawnEffect(map, {
          img: def.boom,
          x: pos.x,
          y: pos.baseY - 120,
          width: 283,
          height: 324,
          duration: 1.15,
          sheet: { axis: 'x', frames: 10 },
          zIndex: 650,
        });
        const cell = map.grid[plant.row][plant.col];
        if (cell.base) this.removePlant(map, cell.base);
        if (cell.shell) this.removePlant(map, cell.shell);
        cell.craterTimer = 75;
      } else if (plant.type === 'Blover') {
        // Blow away every BalloonZombie on this map!
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && z.flying) {
            this.damageZombie(map, z, 9999, { bypassArmor: true, silent: true });
          }
        }
      }

      this.removePlant(map, plant);
    }

    getRoofStraightLimitX(map, col) {
      if (map.id !== 'roof') return STAGE_W + 40;
      if (col >= 4) return STAGE_W + 40;
      // Sloped roof blocks low straight shots past the crest at col ~5.1
      return map.cfg.gridLeft + 5.15 * map.cfg.colW;
    }

    plantHasTarget(map, plant, def) {
      const alive = map.zombies.filter((z) => !z.dying && !z.charmed && z.x < STAGE_W + 15);
      if (alive.length === 0) return false;

      if (def.role === 'cattail') return true;
      if (def.role === 'starfruit') {
        return alive.some((z) => !z.flying && !z.submerged);
      }
      if (def.role === 'gloom') {
        return alive.some((z) => !z.flying && Math.abs(z.row - plant.row) <= 1 && Math.abs(z.x - plant.x) <= 135);
      }
      if (def.role === 'threepeater') {
        const limitX = this.getRoofStraightLimitX(map, plant.col);
        return alive.some(
          (z) => !z.flying && !z.submerged && Math.abs(z.row - plant.row) <= 1 && z.x > plant.x - 10 && z.x <= limitX
        );
      }
      if (def.role === 'splitpea') {
        const limitX = this.getRoofStraightLimitX(map, plant.col);
        return alive.some(
          (z) => !z.flying && !z.submerged && z.row === plant.row && ((z.x > plant.x - 10 && z.x <= limitX) || z.x < plant.x)
        );
      }
      if (def.role === 'cactus') {
        const limitX = this.getRoofStraightLimitX(map, plant.col);
        return alive.some((z) => !z.submerged && z.row === plant.row && z.x > plant.x - 10 && (z.flying || z.x <= limitX));
      }
      if (def.role === 'pult') {
        return alive.some((z) => !z.flying && z.row === plant.row && z.x > plant.x - 10);
      }
      if (def.role === 'fume') {
        const maxX = plant.x + (def.rangeCols || 4.3) * map.cfg.colW;
        return alive.some((z) => !z.flying && !z.submerged && z.row === plant.row && z.x > plant.x - 12 && z.x <= maxX);
      }
      // Standard straight shooter (Peashooter, SnowPea, Repeater, GatlingPea, PuffShroom, SeaShroom, ScaredyShroom)
      const rangeLimit = def.rangeCols ? plant.x + def.rangeCols * map.cfg.colW : STAGE_W + 40;
      const limitX = Math.min(rangeLimit, this.getRoofStraightLimitX(map, plant.col));
      return alive.some((z) => !z.flying && !z.submerged && z.row === plant.row && z.x > plant.x - 10 && z.x <= limitX);
    }

    firePlantShot(map, plant, def) {
      const startX = plant.x + 24;
      const startY = plant.baseY - 46;

      if (def.role === 'fume') {
        AudioMgr.playSFX('fume', 65, 0.7);
        plant.animOverride = def.attack;
        plant.animTimer = 0.55;
        const maxX = plant.x + (def.rangeCols || 4.3) * map.cfg.colW;
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && !z.flying && !z.submerged && z.row === plant.row && z.x > plant.x - 12 && z.x <= maxX) {
            this.damageZombie(map, z, def.damage, { bypassShield: true });
          }
        }
        this.spawnEffect(map, {
          img: def.bullet,
          x: plant.x + 175,
          y: plant.baseY - 44,
          width: 343,
          height: 62,
          duration: 0.48,
          sheet: { axis: 'y', frames: 8 },
          zIndex: plant.row * 20 + 16,
        });
        return;
      }

      if (def.role === 'gloom') {
        AudioMgr.playSFX('fume', 75, 0.75);
        plant.animOverride = def.attack;
        plant.animTimer = 0.6;
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && !z.flying && Math.abs(z.row - plant.row) <= 1 && Math.abs(z.x - plant.x) <= 135) {
            this.damageZombie(map, z, def.damage, { bypassShield: true });
          }
        }
        this.spawnEffect(map, {
          img: def.bullet,
          x: plant.x,
          y: plant.baseY - 35,
          width: 210,
          height: 200,
          duration: 0.56,
          sheet: { axis: 'y', frames: 12 },
          zIndex: plant.row * 20 + 16,
        });
        return;
      }

      if (def.role === 'pult') {
        const targets = map.zombies
          .filter((z) => !z.dying && !z.charmed && !z.flying && z.row === plant.row && z.x > plant.x - 10)
          .sort((a, b) => a.x - b.x);
        if (targets.length === 0) return;
        const target = targets[0];
        let pKind = def.proj;
        let dmg = def.damage;
        let img = def.projImg;
        if (plant.type === 'KernelPult') {
          const isButter = Math.random() < def.butterChance;
          pKind = isButter ? 'butter' : 'corn';
          dmg = isButter ? def.butterDamage : def.damage;
          img = isButter ? def.butterImg : def.projImg;
          plant.animOverride = isButter ? def.attackButter : def.attack;
          plant.animTimer = 0.52;
          AudioMgr.playRandomSFX(['kernelpult', 'kernelpult2'], 60, 0.72);
        } else {
          plant.animOverride = def.attack;
          plant.animTimer = 0.55;
          AudioMgr.playRandomSFX(['throw', 'throw2'], 60, 0.72);
        }
        const flightTime = Math.max(0.55, Math.min(1.05, Math.abs(target.x - startX) / 420));
        const predX = Math.max(plant.x + 25, target.x - (target.freezeTimer > 0 || target.butterTimer > 0 ? 0 : 14 * flightTime));
        const targetBaseY = map.cfg.getEntityY(plant.row, predX);
        map.projectiles.push({
          id: uid(),
          kind: pKind,
          lobbed: true,
          img,
          row: plant.row,
          startX: plant.x + 8,
          startY: plant.baseY - 62,
          targetX: predX,
          targetY: targetBaseY - 46,
          x: plant.x + 8,
          y: plant.baseY - 62,
          elapsed: 0,
          duration: flightTime,
          arcHeight: 105 + Math.abs(predX - plant.x) * 0.14,
          damage: dmg,
          splashDamage: def.splashDamage || 0,
          width: pKind === 'melon' ? 40 : (pKind === 'cabbage' ? 34 : 26),
          height: pKind === 'melon' ? 36 : (pKind === 'cabbage' ? 32 : 24),
        });
        return;
      }

      if (def.role === 'cattail') {
        const enemies = map.zombies.filter((z) => !z.dying && !z.charmed && z.x < STAGE_W + 25);
        if (enemies.length === 0) return;
        // Prioritize BalloonZombies first, then closest to house!
        enemies.sort((a, b) => {
          if (a.flying !== b.flying) return a.flying ? -1 : 1;
          return a.x - b.x;
        });
        const target = enemies[0];
        plant.animOverride = def.attack;
        plant.animTimer = 0.45;
        AudioMgr.playRandomSFX(['throw', 'throw2'], 60, 0.65);
        map.projectiles.push({
          id: uid(),
          kind: 'homing',
          img: def.projImg,
          row: plant.row,
          x: startX,
          y: startY,
          vx: 380,
          vy: 0,
          speed: 440,
          targetId: target.id,
          damage: def.damage,
          hitsFlying: true,
          width: 30,
          height: 16,
        });
        return;
      }

      if (def.role === 'cactus') {
        const hasBalloon = map.zombies.some((z) => !z.dying && !z.charmed && z.flying && z.row === plant.row && z.x > plant.x);
        plant.state = hasBalloon ? 'tall' : 'idle';
        plant.animOverride = hasBalloon ? def.attackTall : def.attack;
        plant.animTimer = 0.4;
        AudioMgr.playRandomSFX(['throw', 'throw2'], 60, 0.65);
        map.projectiles.push({
          id: uid(),
          kind: 'cactus',
          img: def.projImg,
          row: plant.row,
          originCol: plant.col,
          x: startX,
          y: hasBalloon ? startY - 46 : startY,
          vx: 460,
          vy: 0,
          damage: def.damage,
          hitsFlying: hasBalloon,
          limitX: hasBalloon ? STAGE_W + 40 : this.getRoofStraightLimitX(map, plant.col),
          width: 30,
          height: 16,
        });
        return;
      }

      if (def.role === 'starfruit') {
        AudioMgr.playRandomSFX(['throw', 'throw2'], 60, 0.65);
        const dirs = [
          [-1, 0],
          [0, -1],
          [0, 1],
          [0.86, -0.5],
          [0.86, 0.5],
        ];
        for (const [dx, dy] of dirs) {
          map.projectiles.push({
            id: uid(),
            kind: 'star',
            img: def.projImg,
            row: plant.row,
            x: plant.x,
            y: plant.baseY - 36,
            vx: dx * 380,
            vy: dy * 380,
            damage: def.damage,
            multiRow: true,
            width: 30,
            height: 30,
          });
        }
        return;
      }

      if (def.role === 'threepeater') {
        AudioMgr.playRandomSFX(['throw', 'throw2'], 60, 0.65);
        const rows = [plant.row - 1, plant.row, plant.row + 1].filter((r) => r >= 0 && r < map.cfg.rows);
        for (const r of rows) {
          const destY = map.cfg.getEntityY(r, startX) - 46;
          map.projectiles.push({
            id: uid(),
            kind: 'pea',
            img: 'assets/projectiles/PB00.gif',
            row: r,
            originCol: plant.col,
            x: startX,
            y: startY,
            targetLaneY: destY,
            vx: 440,
            vy: 0,
            damage: def.damage,
            limitX: this.getRoofStraightLimitX(map, plant.col),
            torchedIds: new Set(),
            width: 32,
            height: 32,
          });
        }
        return;
      }

      if (def.role === 'splitpea') {
        AudioMgr.playRandomSFX(['throw', 'throw2'], 60, 0.65);
        // 1 forward + 2 backward
        const limitX = this.getRoofStraightLimitX(map, plant.col);
        if (map.zombies.some((z) => !z.dying && !z.charmed && !z.flying && !z.submerged && z.row === plant.row && z.x > plant.x && z.x <= limitX)) {
          map.projectiles.push({
            id: uid(),
            kind: 'pea',
            img: 'assets/projectiles/PB00.gif',
            row: plant.row,
            originCol: plant.col,
            x: startX,
            y: startY,
            vx: 440,
            vy: 0,
            damage: def.damage,
            limitX,
            torchedIds: new Set(),
            width: 32,
            height: 32,
          });
        }
        if (map.zombies.some((z) => !z.dying && !z.charmed && !z.flying && !z.submerged && z.row === plant.row && z.x < plant.x)) {
          for (let b = 0; b < 2; b++) {
            map.projectiles.push({
              id: uid(),
              kind: 'pea',
              img: 'assets/projectiles/PB01.gif',
              row: plant.row,
              originCol: plant.col,
              x: plant.x - 16 - b * 24,
              y: startY,
              vx: -440,
              vy: 0,
              damage: def.damage,
              limitX: -20,
              torchedIds: new Set(),
              width: 32,
              height: 32,
            });
          }
        }
        return;
      }

      // Standard straight projectile (pea, snowpea, spore)
      const isSpore = def.proj === 'spore';
      const isSnow = def.proj === 'snowpea';
      AudioMgr.playSFX(isSpore ? 'puff' : 'throw', 55, 0.62);
      const maxX = def.rangeCols
        ? Math.min(plant.x + def.rangeCols * map.cfg.colW, this.getRoofStraightLimitX(map, plant.col))
        : this.getRoofStraightLimitX(map, plant.col);
      map.projectiles.push({
        id: uid(),
        kind: def.proj || 'pea',
        img: isSpore
          ? 'assets/projectiles/ShroomBullet.gif'
          : (isSnow ? 'assets/projectiles/PB-10.gif' : 'assets/projectiles/PB00.gif'),
        row: plant.row,
        originCol: plant.col,
        x: startX,
        y: isSpore ? plant.baseY - 28 : startY,
        vx: isSpore ? 380 : 445,
        vy: 0,
        damage: def.damage,
        limitX: maxX,
        torchedIds: new Set(),
        width: isSpore ? 26 : 32,
        height: isSpore ? 26 : 32,
      });
    }

    // ==================== PROJECTILES ====================
    updateProjectiles(map, dt) {
      for (let i = map.projectiles.length - 1; i >= 0; i--) {
        const p = map.projectiles[i];

        // 1. Lobbed parabolic projectiles (Cabbage, Corn, Butter, Melon)
        if (p.lobbed) {
          p.elapsed += dt;
          const t = Math.min(1, p.elapsed / p.duration);
          p.x = p.startX + (p.targetX - p.startX) * t;
          const linearY = p.startY + (p.targetY - p.startY) * t;
          p.y = linearY - 4 * p.arcHeight * t * (1 - t);

          if (t >= 1) {
            this.resolveLobbedHit(map, p);
            map.projectiles.splice(i, 1);
          }
          continue;
        }

        // 2. Homing projectile (Cattail)
        if (p.kind === 'homing') {
          let target = map.zombies.find((z) => z.id === p.targetId && !z.dying && !z.charmed);
          if (!target) {
            const cands = map.zombies.filter((z) => !z.dying && !z.charmed).sort((a, b) => a.x - b.x);
            target = cands[0];
            if (target) p.targetId = target.id;
          }
          if (target) {
            const ty = map.cfg.getEntityY(target.row, target.x) - (target.flying ? 92 : 52);
            const dx = target.x - p.x;
            const dy = ty - p.y;
            const dist = Math.hypot(dx, dy) || 1;
            p.vx = (dx / dist) * p.speed;
            p.vy = (dy / dist) * p.speed;
            p.angle = Math.atan2(dy, dx);
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (dist < 28) {
              this.damageZombie(map, target, p.damage, { hitsFlying: true, bypassShield: false });
              map.projectiles.splice(i, 1);
              continue;
            }
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          }
          if (p.x < -40 || p.x > STAGE_W + 60 || p.y < -40 || p.y > 640) {
            map.projectiles.splice(i, 1);
          }
          continue;
        }

        // 3. Straight / Star projectiles
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.targetLaneY !== undefined) {
          p.y += (p.targetLaneY - p.y) * Math.min(1, dt * 11);
        }

        // Torchwood interaction (for rightward/leftward peas & snowpeas)
        if (p.kind === 'pea' || p.kind === 'snowpea') {
          for (const pl of map.plants) {
            if (
              pl.type === 'Torchwood' &&
              pl.row === p.row &&
              !this.isPlantSleeping(pl) &&
              !p.torchedIds.has(pl.id) &&
              Math.abs(p.x - pl.x) < 22
            ) {
              p.torchedIds.add(pl.id);
              if (p.kind === 'pea') {
                p.kind = 'firepea';
                p.img = 'assets/projectiles/PB10.gif';
                p.damage = 40;
                p.splashDamage = 15;
                AudioMgr.playSFX('firepea', 55, 0.72);
              } else if (p.kind === 'snowpea') {
                p.kind = 'pea';
                p.img = 'assets/projectiles/PB00.gif';
              }
            }
          }
        }

        // Bounds & Roof slope collision
        if (p.vx > 0 && p.limitX && p.x >= p.limitX) {
          this.spawnHitSplat(map, p);
          map.projectiles.splice(i, 1);
          continue;
        }
        if (p.x < -30 || p.x > STAGE_W + 50 || p.y < -30 || p.y > 630) {
          map.projectiles.splice(i, 1);
          continue;
        }

        // Collision with zombies
        let hit = null;
        for (const z of map.zombies) {
          if (z.dying || z.charmed) continue;
          if (z.submerged) continue;
          if (z.flying && !p.hitsFlying) continue;
          if (!z.flying && p.hitsFlying && p.kind === 'cactus') continue;

          if (p.multiRow) {
            const zy = map.cfg.getEntityY(z.row, z.x) - 52;
            if (Math.abs(z.x - p.x) < 34 && Math.abs(zy - p.y) < 44) {
              hit = z;
              break;
            }
          } else if (z.row === p.row && Math.abs(z.x - p.x) < 30) {
            hit = z;
            break;
          }
        }

        if (hit) {
          const opts = {
            snow: p.kind === 'snowpea',
            fire: p.kind === 'firepea',
            hitsFlying: p.hitsFlying,
          };
          this.damageZombie(map, hit, p.damage, opts);
          if (p.kind === 'firepea' && p.splashDamage) {
            for (const other of map.zombies) {
              if (other !== hit && !other.dying && !other.charmed && !other.flying && other.row === hit.row && Math.abs(other.x - hit.x) < 62) {
                this.damageZombie(map, other, p.splashDamage, { fire: true });
              }
            }
          }
          this.spawnHitSplat(map, p);
          map.projectiles.splice(i, 1);
        }
      }
    }

    resolveLobbedHit(map, p) {
      // Find closest zombie on row near landing point (lobbed shots bypass ScreenDoor & hit Snorkel!)
      const candidates = map.zombies
        .filter((z) => !z.dying && !z.charmed && !z.flying && z.row === p.row && Math.abs(z.x - p.targetX) < 76)
        .sort((a, b) => Math.abs(a.x - p.targetX) - Math.abs(b.x - p.targetX));
      const direct = candidates[0];

      if (p.kind === 'melon') {
        AudioMgr.playRandomSFX(['melonimpact', 'melonimpact2'], 55, 0.8);
        if (direct) this.damageZombie(map, direct, p.damage, { bypassShield: true });
        for (const z of map.zombies) {
          if (z !== direct && !z.dying && !z.charmed && !z.flying && Math.abs(z.row - p.row) <= 1 && Math.abs(z.x - p.targetX) <= 105) {
            this.damageZombie(map, z, p.splashDamage || 26, { bypassShield: true });
          }
        }
        this.spawnEffect(map, {
          img: 'assets/plants/MelonPult/piece1.webp',
          x: p.targetX,
          y: p.targetY,
          width: 48,
          height: 48,
          duration: 0.35,
          zIndex: p.row * 20 + 18,
        });
      } else if (p.kind === 'butter') {
        AudioMgr.playSFX('butter', 50, 0.8);
        if (direct) {
          this.damageZombie(map, direct, p.damage, { bypassShield: true });
          direct.butterTimer = Math.max(direct.butterTimer, 3.6);
        }
        this.spawnEffect(map, {
          img: 'assets/plants/KernelPult/butter_hit.webp',
          x: p.targetX,
          y: p.targetY - 12,
          width: 44,
          height: 36,
          duration: 0.45,
          zIndex: p.row * 20 + 18,
        });
      } else if (p.kind === 'cabbage') {
        if (direct) this.damageZombie(map, direct, p.damage, { bypassShield: true });
        this.spawnEffect(map, {
          img: 'assets/plants/Cabbage/BulletHit.gif',
          x: p.targetX,
          y: p.targetY,
          width: 46,
          height: 46,
          duration: 0.35,
          zIndex: p.row * 20 + 18,
        });
      } else {
        if (direct) this.damageZombie(map, direct, p.damage, { bypassShield: true });
        this.spawnEffect(map, {
          img: 'assets/plants/KernelPult/corn_hit.webp',
          x: p.targetX,
          y: p.targetY,
          width: 32,
          height: 32,
          duration: 0.32,
          zIndex: p.row * 20 + 18,
        });
      }
    }

    spawnHitSplat(map, p) {
      const img = p.kind === 'spore'
        ? 'assets/projectiles/ShroomBulletHit.gif'
        : 'assets/projectiles/PeaBulletHit.gif';
      this.spawnEffect(map, {
        img,
        x: p.x,
        y: p.y,
        width: 44,
        height: 44,
        duration: 0.25,
        zIndex: p.row * 20 + 17,
      });
    }

    // ==================== ZOMBIE DAMAGE & AI ====================
    damageZombie(map, z, amount, opts = {}) {
      if (z.dying) return;
      const def = ZOMBIES[z.type];
      z.hitFlash = 0.12;

      // BalloonZombie flying state
      if (z.flying && !opts.explosive) {
        if (!opts.hitsFlying) return;
        z.balloonHp -= amount;
        AudioMgr.playSFX('balloon_pop', 40, 0.8);
        if (z.balloonHp <= 0) {
          z.flying = false;
          // If dropped over Pool water, drowns instantly!
          if (map.cfg.rowTypes[z.row] === 'water') {
            AudioMgr.playSFX('zombie_entering_water', 0, 0.8);
            this.killZombie(map, z, 'normal');
          }
        }
        return;
      }

      // Freeze / Snow / Fire status
      if (opts.snow) {
        z.slowTimer = Math.max(z.slowTimer, 10);
        AudioMgr.playSFX('snow_pea_sparkles', 90, 0.5);
      }
      if (opts.fire) {
        z.slowTimer = 0;
        z.freezeTimer = 0;
      }

      let remaining = amount;

      // Armor handling (Shield bypassed by lobbed/fume/spike/explosive!)
      if (z.armor > 0 && !opts.bypassArmor) {
        const isShieldBypassed = def.armorType === 'shield' && opts.bypassShield;
        if (!isShieldBypassed) {
          if (!opts.silent) {
            if (def.armorType === 'metal' || def.armorType === 'shield') {
              AudioMgr.playRandomSFX(['shieldhit', 'shieldhit2'], 55, 0.6);
            } else if (def.armorType === 'plastic') {
              AudioMgr.playRandomSFX(['plastichit', 'plastichit2'], 55, 0.6);
            } else {
              AudioMgr.playRandomSFX(['splat', 'splat2', 'splat3'], 55, 0.55);
            }
          }
          const absorbed = Math.min(z.armor, remaining);
          z.armor -= absorbed;
          remaining -= absorbed;

          // NewspaperZombie enrages when newspaper breaks!
          if (def.isNewspaper && z.armor <= 0 && !z.angry) {
            z.angry = true;
            z.paperPause = 0.9;
            AudioMgr.playSFX('newspaper_rip', 0, 0.8);
            AudioMgr.playSFX('newspaper_rarrgh', 0, 0.8);
          }
        }
      }

      if (remaining > 0) {
        if (!opts.silent && z.armor <= 0) {
          AudioMgr.playRandomSFX(['splat', 'splat2', 'splat3'], 60, 0.55);
        }
        z.hp -= remaining;
      }

      // Gargantuar throws Imp at <= 50% HP!
      if (def.isGargantuar && z.hasImp && z.hp <= def.hp * 0.5 && z.hp > 0 && z.x > map.cfg.gridLeft + 240) {
        z.hasImp = false;
        z.throwTimer = 1.1;
        AudioMgr.playSFX('imp', 0, 0.85);
        const landingX = Math.max(map.cfg.gridLeft + 110, z.x - 260);
        this.spawnZombie(map.id, z.row, 'Imp', landingX);
      }

      // Head drop threshold
      if (!z.lostHead && z.hp <= 70 && z.hp > 0 && def.head) {
        z.lostHead = true;
        this.spawnEffect(map, {
          img: def.head,
          x: z.x + 12,
          y: map.cfg.getEntityY(z.row, z.x) - 96,
          width: 96,
          height: 96,
          duration: 0.85,
          zIndex: z.row * 20 + 19,
        });
      }

      if (z.hp <= 0) {
        this.killZombie(map, z, opts.explosive ? 'boom' : 'normal');
      }
    }

    killZombie(map, z, deathType) {
      if (z.dying) return;
      z.dying = true;
      z.deathType = deathType;
      z.deathTimer = deathType === 'boom' ? 1.1 : 1.0;
      if (!z.charmed) {
        this.stats.zombiesKilled++;
        this.waveKilledZombies++;
      }
      const def = ZOMBIES[z.type];
      if (def.isGargantuar) {
        AudioMgr.playSFX('gargantudeath', 0, 0.85);
      }
    }

    updateZombies(map, dt) {
      for (let i = map.zombies.length - 1; i >= 0; i--) {
        const z = map.zombies[i];
        const def = ZOMBIES[z.type];

        if (z.hitFlash > 0) z.hitFlash = Math.max(0, z.hitFlash - dt);
        if (z.garlicCooldown > 0) z.garlicCooldown = Math.max(0, z.garlicCooldown - dt);
        if (z.chompSfxTimer > 0) z.chompSfxTimer = Math.max(0, z.chompSfxTimer - dt);

        if (z.dying) {
          z.deathTimer -= dt;
          if (z.deathTimer <= 0) map.zombies.splice(i, 1);
          continue;
        }

        // Frozen or butter-stunned
        if (z.freezeTimer > 0) {
          z.freezeTimer = Math.max(0, z.freezeTimer - dt);
          z.eating = false;
          continue;
        }
        if (z.butterTimer > 0) {
          z.butterTimer = Math.max(0, z.butterTimer - dt);
          z.eating = false;
          continue;
        }

        const speedMult = z.slowTimer > 0 ? 0.5 : 1.0;
        if (z.slowTimer > 0) z.slowTimer = Math.max(0, z.slowTimer - dt);

        // Newspaper enrage pause
        if (z.paperPause > 0) {
          z.paperPause -= dt;
          continue;
        }

        // Gargantuar throwing pause
        if (z.throwTimer > 0) {
          z.throwTimer -= dt;
          continue;
        }

        // Pool water entry detection
        if (def.isAquatic && map.id === 'pool') {
          const waterRight = map.cfg.gridLeft + map.cfg.cols * map.cfg.colW + 10;
          const waterLeft = map.cfg.gridLeft - 10;
          const nowInWater = z.x <= waterRight && z.x >= waterLeft;
          if (nowInWater && !z.inWater) {
            z.inWater = true;
            AudioMgr.playSFX('zombie_entering_water', 80, 0.65);
          } else if (!nowInWater && z.inWater) {
            z.inWater = false;
          }
          if (def.isSnorkel) {
            z.submerged = z.inWater && !z.eating;
          }
        }

        // DancingZombie summons BackupDancers
        if (def.isDancer && !z.charmed && z.x < map.cfg.gridLeft + map.cfg.cols * map.cfg.colW - 40) {
          z.summonTimer -= dt * speedMult;
          if (z.summonTimer <= 0) {
            z.summonTimer = 11.5;
            AudioMgr.playSFX('dancer', 120, 0.7);
            const offsets = [
              { dr: -1, dx: 0 },
              { dr: 1, dx: 0 },
              { dr: 0, dx: -72 },
              { dr: 0, dx: 72 },
            ];
            for (const o of offsets) {
              const nr = z.row + o.dr;
              if (nr >= 0 && nr < map.cfg.rows && map.cfg.rowTypes[nr] !== 'water') {
                const bx = Math.max(map.cfg.gridLeft + 30, Math.min(STAGE_W - 20, z.x + o.dx));
                this.spawnZombie(map.id, nr, 'BackupDancer', bx);
              }
            }
          }
        }

        // Jack-in-the-Box Zombie countdown & explosion
        if (def.isJackBox && !z.charmed && z.x < map.cfg.gridLeft + map.cfg.cols * map.cfg.colW) {
          if (z.jackPopping > 0) {
            z.jackPopping -= dt;
            if (z.jackPopping <= 0) {
              AudioMgr.playSFX('explosion', 0, 0.9);
              this.spawnEffect(map, {
                img: def.boom,
                x: z.x,
                y: map.cfg.getEntityY(z.row, z.x) - 55,
                width: 210,
                height: 200,
                duration: 0.85,
                zIndex: 620,
              });
              // Destroy plants in 3x3
              for (let pi = map.plants.length - 1; pi >= 0; pi--) {
                const pl = map.plants[pi];
                if (Math.abs(pl.row - z.row) <= 1 && Math.abs(pl.x - z.x) <= 115) {
                  this.removePlant(map, pl);
                }
              }
              this.killZombie(map, z, 'boom');
            }
            continue;
          }
          z.jackTimer -= dt * speedMult;
          if (z.jackTimer <= 0) {
            z.jackPopping = 0.75;
            AudioMgr.playSFX('jackinthebox', 0, 0.85);
            continue;
          }
        }

        // Vaulting (PoleVaultingZombie / DolphinRiderZombie)
        if (z.vaulting > 0) {
          z.vaulting -= dt;
          z.x -= 130 * dt;
          continue;
        }

        // Charmed zombies walk RIGHT and attack enemy zombies!
        if (z.charmed) {
          const foe = map.zombies.find(
            (o) => !o.dying && !o.charmed && !o.flying && o.row === z.row && o.x > z.x - 10 && o.x < z.x + 56
          );
          if (foe) {
            z.eating = true;
            this.damageZombie(map, foe, (def.dps || 100) * dt * speedMult, { silent: true });
            z.hp -= 50 * dt * speedMult;
            if (z.hp <= 0) this.killZombie(map, z, 'normal');
          } else {
            z.eating = false;
            z.x += (def.speed || 18) * speedMult * dt;
            if (z.x > STAGE_W + 60) map.zombies.splice(i, 1);
          }
          continue;
        }

        // Check plant collision (Flying zombies bypass all plants!)
        let targetPlant = null;
        if (!z.flying) {
          const col = Math.floor((z.x - map.cfg.gridLeft) / map.cfg.colW);
          if (col >= 0 && col < map.cfg.cols) {
            const cell = map.grid[z.row][col];
            const cellCenter = map.cfg.getCellCenter(z.row, col).x;
            if (Math.abs(z.x - cellCenter) < 38) {
              // Zombies cannot eat Spikeweed/Spikerock (they walk over them)
              const edibleMain = cell.main && cell.main.type !== 'Spikeweed' && cell.main.type !== 'Spikerock' ? cell.main : null;
              targetPlant = cell.shell || edibleMain || cell.base;
            }
          }
        }

        if (targetPlant) {
          // Zomboni crushes plants immediately!
          if (def.isVehicle) {
            const cell = map.grid[targetPlant.row][targetPlant.col];
            if (cell.shell) this.removePlant(map, cell.shell);
            if (cell.main && cell.main.type !== 'Spikeweed' && cell.main.type !== 'Spikerock') this.removePlant(map, cell.main);
            if (cell.base) this.removePlant(map, cell.base);
            z.eating = false;
          } else if (z.hasPole) {
            // PoleVaulting / DolphinRider vaults over first plant (blocked by TallNut!)
            const cell = map.grid[targetPlant.row][targetPlant.col];
            const isTallNut = cell.main && PLANTS[cell.main.type].blocksJump;
            z.hasPole = false;
            AudioMgr.playSFX(def.isAquatic ? 'dolphin_before_jumping' : 'polevault', 0, 0.8);
            if (!isTallNut) {
              z.vaulting = 0.65;
              z.eating = false;
              continue;
            }
          } else if (def.isGargantuar) {
            // Gargantuar smashes plants!
            z.eating = true;
            z.smashTimer += dt * speedMult;
            if (z.smashTimer >= 1.25) {
              z.smashTimer = 0;
              AudioMgr.playSFX('gargantuar_thump', 0, 0.9);
              const cell = map.grid[targetPlant.row][targetPlant.col];
              if (cell.main && cell.main.type === 'Spikerock' && cell.main.crushCharges > 1) {
                cell.main.crushCharges--;
              } else {
                if (cell.shell) this.removePlant(map, cell.shell);
                if (cell.main) this.removePlant(map, cell.main);
                if (cell.base) this.removePlant(map, cell.base);
              }
            }
            continue;
          } else {
            // Standard chomping!
            z.eating = true;
            z.submerged = false;
            const dps = z.angry && def.angryDps ? def.angryDps : def.dps;
            targetPlant.hp -= dps * dt * speedMult;

            if (z.chompSfxTimer <= 0) {
              z.chompSfxTimer = 0.65;
              AudioMgr.playRandomSFX(['chomp', 'chomp2', 'chompsoft'], 90, 0.45);
            }

            // Awake HypnoShroom charms zombie!
            if (targetPlant.type === 'HypnoShroom' && !this.isPlantSleeping(targetPlant)) {
              z.charmed = true;
              z.eating = false;
              AudioMgr.playSFX('mindcontrolled', 0, 0.9);
              this.removePlant(map, targetPlant);
              continue;
            }

            // Awake Garlic diverts zombie to adjacent valid row!
            if (targetPlant.type === 'Garlic' && !this.isPlantSleeping(targetPlant) && z.garlicCooldown <= 0) {
              z.garlicCooldown = 1.6;
              const validAdj = [z.row - 1, z.row + 1].filter((nr) => {
                if (nr < 0 || nr >= map.cfg.rows) return false;
                const rt = map.cfg.rowTypes[nr];
                return def.isAquatic ? rt === 'water' : rt !== 'water';
              });
              if (validAdj.length > 0) {
                z.row = validAdj[Math.floor(Math.random() * validAdj.length)];
                z.eating = false;
                AudioMgr.playSFX('chompsoft', 40, 0.7);
              }
            }

            if (targetPlant.hp <= 0) {
              AudioMgr.playSFX('gulp', 80, 0.65);
              this.removePlant(map, targetPlant);
            }
            continue;
          }
        } else {
          z.eating = false;
          z.smashTimer = 0;
        }

        // Advance leftward
        let baseSpeed = def.speed;
        if (z.angry && def.angrySpeed) baseSpeed = def.angrySpeed;
        else if (def.canVault && !z.hasPole && def.walkSpeed) baseSpeed = def.walkSpeed;
        else if (def.isFlying && !z.flying && def.walkSpeed) baseSpeed = def.walkSpeed;

        z.x -= baseSpeed * speedMult * dt;

        // Check Mower trigger or House Breach!
        if (z.x < map.cfg.gridLeft - 14) {
          const mower = map.mowers[z.row];
          if (mower && mower.state === 'idle') {
            mower.state = 'moving';
            AudioMgr.playSFX(mower.isWater ? 'pool_cleaner' : 'lawnmower', 0, 0.9);
            this.emit('banner', {
              text: `🚜 ${map.cfg.name} 第 ${z.row + 1} 路小推车已触发！`,
              style: 'warn',
              duration: 2.8,
            });
          } else if (z.x < map.cfg.gridLeft - 52) {
            this.triggerGameOver(map, z);
            return;
          }
        }
      }
    }

    updateMowers(map, dt) {
      for (const m of map.mowers) {
        if (m.state !== 'moving') continue;
        m.x += 520 * dt;
        for (const z of map.zombies) {
          if (!z.dying && !z.charmed && z.row === m.row && Math.abs(z.x - m.x) < 55) {
            this.killZombie(map, z, 'normal');
          }
        }
        if (m.x > STAGE_W + 80) {
          m.state = 'gone';
        }
      }
    }

    updateSuns(map, dt) {
      for (let i = map.suns.length - 1; i >= 0; i--) {
        const s = map.suns[i];
        if (s.collecting) {
          s.collectTimer -= dt;
          const p = 1 - Math.max(0, s.collectTimer / 0.42);
          const ease = 1 - Math.pow(1 - p, 3);
          s.x = s.startX + (44 - s.startX) * ease;
          s.y = s.startY + (28 - s.startY) * ease;
          if (s.collectTimer <= 0) {
            map.suns.splice(i, 1);
          }
          continue;
        }

        s.age += dt;
        if (s.fromSky) {
          if (s.y < s.targetY) {
            s.y = Math.min(s.targetY, s.y + 62 * dt);
          }
        } else {
          if (s.y < s.targetY || s.vy < 0) {
            s.vy += 320 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            if (s.y >= s.targetY) {
              s.y = s.targetY;
              s.vy = 0;
              s.vx = 0;
            }
          }
        }

        if (s.age >= s.maxAge) {
          map.suns.splice(i, 1);
        }
      }
    }

    triggerGameOver(map, zombie) {
      this.gameOver = true;
      this.running = false;
      this.breachInfo = {
        mapName: map.cfg.name,
        row: zombie.row + 1,
        zombieName: ZOMBIES[zombie.type].name,
      };
      AudioMgr.stopBGM();
      AudioMgr.playSFX('losemusic', 0, 0.9);
      setTimeout(() => AudioMgr.playSFX('scream', 0, 0.85), 600);
      this.commitRunProgressToProfile();
      this.syncProfileToCloud();
      this.emit('gameOver', {
        breach: this.breachInfo,
        wave: this.waveNumber,
        stage: this.currentStageLabel,
        stats: { ...this.stats },
        profile: { ...this.cloud.profile },
      });
    }

    // Tactical radar snapshot for the right-side 3-map live status dock
    getMapSummary(mapId) {
      const map = this.maps[mapId];
      let zombieCount = 0;
      let closestRatio = 0; // 0 = safe, 1 = breaching house
      for (const z of map.zombies) {
        if (z.dying || z.charmed) continue;
        zombieCount++;
        const progress = Math.max(0, Math.min(1, (STAGE_W - z.x) / (STAGE_W - map.cfg.gridLeft)));
        if (progress > closestRatio) closestRatio = progress;
      }
      const uncollectedSuns = map.suns.filter((s) => !s.collecting).length;
      const mowersLeft = map.mowers.filter((m) => m.state === 'idle').length;
      const sleepingCount = map.plants.filter((p) => this.isPlantSleeping(p)).length;
      return {
        mapId,
        zombieCount,
        closestRatio,
        danger: closestRatio >= 0.62,
        critical: closestRatio >= 0.82,
        uncollectedSuns,
        mowersLeft,
        plantCount: map.plants.length,
        sleepingCount,
      };
    }

    emit(event, payload) {
      if (this.cb && typeof this.cb[event] === 'function') {
        this.cb[event](payload);
      }
    }
  }

  global.TriRealmEngine = TriRealmEngine;
})(window);
