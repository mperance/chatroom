// 《三角舟行动》45° 俯视大世界模拟、驾驶物理、海战、AI 船队、海怪 Boss 与海上搜打撤核心引擎
window.SailGame = window.SailGame || {};

(function (G) {
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
  G.SAVE_KEY = 'sail_raiders_save_v3';
  function angleDiff(a, b) {
    let d = (b - a + Math.PI) % (Math.PI * 2);
    if (d < 0) d += Math.PI * 2;
    return d - Math.PI;
  }

  function makeSeededRand(seed) {
    let a = Number(seed) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  G.makeSeededRand = makeSeededRand;

  function pointToSegmentDist(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const t = clamp(((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return dist(px, py, x0 + t * dx, y0 + t * dy);
  }

  const RED_2X3_POOL = ['good_chest', 'good_royal_crown', 'good_atlantis_astrolabe', 'good_poseidon_statue', 'good_dragon_amber', 'good_golden_flagship'];
  const STARTING_GOLD = 3600;
  const FILTER_ID = 'good_seawater_filter';
  const CRAFT_ONLY_MSG = '需先升级庇护所「军需工坊 Lv.5」后在军需工坊制造！';

  class GameWorld {
    constructor(assets, economy, sound) {
      this.assets = assets;
      this.economy = economy;
      this.sound = sound;
      this.vfx = new G.VfxManager(assets);

      this.time = 0;
      this.paused = false;
      this.dockedPort = null;
      this.mode = 'harbor'; // 'harbor' (专属母港大厅实景) | 'raid' (八海搜打撤实战大地图)
      this.inGame = true;
      this.raidCityName = '';
      this.weaponCooldowns = {};
      this.repairChannel = null; // 《三角洲行动》同款持续读条打血通道
      this.dryFireNoticeCd = 0;

      // 全局风向（顺风加速、逆风略缓，每 45 秒缓慢偏转！）
      this.windAngle = -0.35;
      this.windTargetAngle = -0.35;
      this.windChangeTimer = 35;

      // 玩家核心状态
      this.gold = STARTING_GOLD;
      this.csPoints = Number(G.csPoints) || 0;
      this.unlimitedCsPoints = !!G.unlimitedCsPoints;
      this.bankBestHaul = 0;
      this.insuranceActive = false;
      this.wantedHeat = 0; // 0..100 悬赏热度
      this.shipId = 'ship_sloop';
      this.shipyardFleet = []; // 造船厂停泊的实船实例列表 [{ uid, shipId }]（开局 3 容量自带 2 艘小绿船！）
      this.activeShipUid = null;
      this.ownedShips = new Set(['ship_sloop']);
      this.flagId = 'flag_sunhaven';
      this.ownedFlags = new Set(['flag_sunhaven']);
      this.petId = null;
      this.ownedPets = new Set();
      this.petFireCd = 0;
      this.figureheadId = null;
      this.ownedFigureheads = new Set();
      this.crew = new Set(); // 永久传奇船员天赋集合
      this.ownedEscorts = new Set(); // AI 护航僚舰编队集合（最多 2 艘左右伴航！）
      this.escorts = [];
      this.critsLanded = 0;
      this.exploredCells = new Set(); // 27×18 = 486 九宫全图测绘探索进度格
      this.chartMilestones = new Set(); // 已领取的测绘里程碑 (15/35/60/85/100)
      this.foundDiscoveries = new Set(); // 9 处世界失落遗迹发现物已发现集合（每格 1 处）
      this.visitedPorts = new Set(['port_sunhaven']); // 已解锁快航的港口集合
      this.visitedRegions = new Set(['nw_7']); // 已踏足的九宫格海域集合
      this.regionBonuses = new Set(); // 已领取 75% 海域探索制霸赏金的海域集合
      this.equippedRigId = 'rig_t2';  // 每次出海前装备的武装舱/装备区挂架（可从仓库拖拽更换！）
      this.equippedPackId = 'pack_t2'; // 每次出海前购置/装备的货舱背包（可从仓库拖拽更换，沉船丢失，撤离保留！）
      this.selectedAmmoId = 'ammo_t1'; // 当前装填使用的 1~7 级火药弹药
      this.stashFloors = this._createEmptyStashFloors(); // 母港 4 层分层大仓库（每层 12×10 = 120 格，总计 480 格，沉船 100% 安全！）
      this.activeStashFloor = 0;
      this.cargo = new G.CargoGrid(5, 4, 'good'); // 货舱背包格（容积完全由 equippedPackId 决定，装战利品与备用火药！）
      this.armory = new G.CargoGrid(4, 3, 'module'); // 装备区武器库（容积由 equippedRigId 决定，装火炮与联动弹药！）
      this.safeBox = new G.CargoGrid(2, 1, 'good'); // 秘密保险箱（沉船 100% 不掉，装海洋之泪/大红/高阶红弹！）
      this.hideout = {
        shipyard_dock: 0,
        safe_box: 0,
        engine_room: 0,
        intel_center: 0,
        armory_bench: 0,
        workshop: 0,
      };
      this.wreckCrates = [];
      this.activeCrateId = null;
      this._searchTickTimer = 0;

      // 昼夜黄金黄昏循环 & 动态海面天气：'clear' | 'breeze' | 'mist' | 'shower'
      this.dayCycle = 0.18; // 0..0.45 晴昼, 0.45..0.72 浪漫黄昏, 0.72..1.0 星夜暖灯
      this.timeMode = 'auto';
      this.weather = 'clear';
      this.weatherTimer = 65;
      this.voyageLog = [];
      this.pendingEncounter = null;
      this.worldEvent = null;
      this.worldEventCd = 42;
      this.squallTimer = 0;

      this.player = {
        x: 1420, y: 1460,
        vx: 0, vy: 0,
        angle: 0,
        hp: 120, maxHp: 120,
        shield: 0, maxShield: 0,
        speed: 0,
        dashTimer: 0, dashCd: 0,
        smokeCd: 0, mineCd: 0, repairCd: 0, sonarCd: 0,
        combatTimer: 0,
        invuln: 0,
        burnTimer: 0,
        slowTimer: 0,
        wakePhase: 0,
        hitFlash: 0,
        recoilX: 0,
        recoilY: 0,
        inCurrent: false,
      };

      // 相机与画面演出（支持 [C] 广角海战视野平滑缩放！）
      this.cam = { x: 1420, y: 1460, shake: 0, halfW: 640, halfH: 360, zoom: 1.0, targetZoom: 1.0 };
      this.hitstop = 0;
      this.lightningFlash = 0;
      this.lightningTimer = 7;

      // 实体集合
      this.islands = assets.manifest.islands.map((i) => ({ ...i }));
      this.reefs = [];       // 珊瑚礁、风暴尖岩、极地浮冰、沉船龙骨残骸
      this.whirlpools = [];  // 漩涡危险区
      this.currents = [];    // 顺风海洋洋流高速商道！
      this.bottles = [];     // 奇遇漂流瓶！
      this.buoys = [];       // 海上撤离灯塔浮标！
      this.lootIslands = [];
      this.lootCleanupTimer = 0;
      this.loots = [];       // 漂浮可打捞宝货！
      this.enemies = [];     // 海盗 / 商船 / 铁甲猎舰 / 幽灵舰
      this.bosses = [];      // 章鱼王 & 翡翠海龙王
      this.laserBeams = [];
      this.projectiles = []; // 炮弹 / 迫击炮 / 鱼叉 / 鬼火 / 海龙雷球
      this.mines = [];       // 玩家投放的漂浮黑火药水雷
      this.smokes = [];      // 烟幕弹掩护区
      this.particles = [];   // 像素木屑/火星/水花/金币迸溅粒子！
      this.ripples = [];     // 水面柔和扩散像素涟漪环！
      this.lightningArcs = []; // 海神三叉戟连锁电弧瞬时连线！
      this.telegraphs = [];  // Boss 技能红圈预警与破浪触手实体！
      this.whales = [];      // 极地白鲸跃浪奇观！
      this.dolphins = [];    // 安全/商海跃浪海豚伴航群！
      this.lanterns = [];    // 港湾海面祈愿水灯群！
      this.wonders = [];     // 5 座绘本故事感互动海洋奇观！
      this.discoveries = (G.WORLD_DISCOVERIES || []).map((d) => ({ ...d })); // 8 处《小小航海士》式藏于迷雾的世界发现物遗迹！
      this.forts = [];       // 4 座可攻城爆破的骷髅海盗炮台要塞！
      this.fortsDestroyed = 0;
      this.gauntletBell = { id: 'gauntlet_bell', name: '海王试炼战钟碑', x: 7940, y: 2940, radius: 135 };
      this.gauntlet = { active: false, wave: 0, totalWaves: 3, enemies: [] };
      this.gauntletWins = 0;
      // 绘本海上流动神秘集市舰：黑猫大掌柜·墨墨的「月光黑帆商舰」（沿南中[2]号迷雾海域巡弋！）
      this.bazaarShip = { x: 4680, y: 5420, cx: 5200, cy: 5620, rx: 780, ry: 420, ang: 0.25, radius: 145, dir: 1 };
      this.bazaarTrades = 0;
      this.sonarFinds = 0;
      this.rumorsBought = 0;
      this.wondersVisited = new Set();
      this.turtleBlessTimer = 0;  // 巨龟顺风祝福 (+22%航速)
      this.obeliskBuffTimer = 0;  // 海神碑雷霆附魔 (+35%炮火与撞击伤害)
      this.floatTexts = [];  // 伤害 / 金币 / 连携跳字
      this.ambients = [];    // 游动鱼群、飞翔海鸥、漂浮水母、飘动云影、风暴乌云
      this.waypoint = null;  // 玩家点击小地图放置的导航航标 { x, y }
      this.autoPilot = false; // [H] 智能自动领航（自动顺风驶向海图航标，按 WASD 立刻接管！）
      this.nearBoss = null;  // 当前接近的深海 Boss 引用
      this.bottlesFound = 0;
      this.extractCount = 0;
      this.distanceSailed = 0;
      this.seaKingCelebrated = false;
      this.storyIndex = 0;       // 0..7 主线剧情章节进度
      this.visitedStorm = false;
      this.ramHitCount = 0;
      this.ramCd = 0;
      this.diceWins = 0;
      this.diceStreak = 0;
      this.bestDiceStreak = 0;
      this.lastDiceResult = null;
      this.killCombo = 0;
      this.killComboTimer = 0;
      this.maxKillCombo = 0;
      this.mysteryCratesOpened = 0;
      this.courier = null;          // { fromPort, toPort, toName, reward, timeLeft, totalTime }
      this.couriersCompleted = 0;
      this.achievements = new Set();
      this._storyCheckTimer = 0.5;

      // 海上搜打撤状态
      this.extraction = {
        active: false,
        buoy: null,
        progress: 0,
        duration: 8.0,
      };

      // 定时刷怪与沉船刷宝计时器
      this.spawnTimer = 2;
      this.wreckLootTimer = 3;
      this.autosaveTimer = 15;
      this.dividendTimer = 30;
      this.fishing = { active: false, phase: 0, dir: 1, sweetStart: 0.36, sweetEnd: 0.64, x: 0, y: 0, cd: 0, zone: 'safe' };
      this.caughtFish = new Set();
      this.fishCaughtTotal = 0;
      this.lastCaughtFish = null; // { id, name, x, y, age, life }
      this.treasureSpot = null; // { x, y, name, rewardGold, bonusItem }
      this.treasuresDug = 0;
      this.whaleSlain = false;
      this.currentBiome = 'safe';
      this.biomeBanner = null; // { title, sub, color, age, life }
      this.biomeNoticeCd = 0;

      // 输入状态
      this.keys = {};
      this.mouse = { x: 0, y: 0, worldX: 1100, worldY: 1680, down: false };

      // UI 回调钩子
      this.callbacks = {};
      this.net = G.NetClient ? new G.NetClient(this) : null;
      this.raidStats = null;
      this.raidPlayerKills = 0;

      this._initStarterLoadout();
      this._generateWorldProps();
      this._spawnInitialEcosystem();
      this.revealChartAt(this.player.x, this.player.y, 720);
    }

    // 碧海全景航图测绘系统：驶过海域自动点亮 28×18 = 504 海图网格 + 每海域 75% 探索制霸赏金！
    revealChartAt(wx, wy, radius = 640) {
      const cols = G.CHART_COLS || 28;
      const rows = G.CHART_ROWS || 18;
      const cw = G.WORLD_W / cols;
      const ch = G.WORLD_H / rows;
      const minC = Math.max(0, Math.floor((wx - radius) / cw));
      const maxC = Math.min(cols - 1, Math.floor((wx + radius) / cw));
      const minR = Math.max(0, Math.floor((wy - radius) / ch));
      const maxR = Math.min(rows - 1, Math.floor((wy + radius) / ch));
      let added = 0;
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const cx = (c + 0.5) * cw;
          const cy = (r + 0.5) * ch;
          if (Math.hypot(cx - wx, cy - wy) <= radius + Math.max(cw, ch) * 0.45) {
            const idx = r * cols + c;
            if (!this.exploredCells.has(idx)) {
              this.exploredCells.add(idx);
              added++;
            }
          }
        }
      }
      if (added > 0 && this.inGame) {
        const pct = this.getChartPercent();
        for (const ms of (G.CHART_MILESTONES || [])) {
          if (pct >= ms.pct && !this.chartMilestones.has(ms.pct)) {
            this.chartMilestones.add(ms.pct);
            this.gold += ms.reward;
            this.economy.recordEvent('gold', this.gold);
            this.sound.playHorn(true);
            this.sound.playCoin(4);
            this.vfx.spawn('fx_gold_fountain', this.player.x, this.player.y - 16, { scale: 1.25, layer: 'top' });
            this.addFloatText(this.player.x, this.player.y - 54, `🗺️ 八海测绘 ${ms.pct}%! +${ms.reward}G`, '#ffe57f', 1.25);
            this.logVoyage(`🗺️ 八海全景航图测绘达 ${ms.pct}%（${ms.title}）+${ms.reward}G`);
          }
        }
        // 单海域 75% 探索制霸赏金！
        for (const rg of (G.SEA_REGIONS || [])) {
          if (this.regionBonuses.has(rg.id)) continue;
          if (this.getRegionChartPercent(rg.id) >= 75) {
            this.regionBonuses.add(rg.id);
            this.gold += rg.reward;
            this.economy.recordEvent('gold', this.gold);
            this.sound.playFireworks();
            this.vfx.spawn('fx_victory_fireworks', this.player.x, this.player.y - 36, { scale: 1.5, layer: 'top' });
            this.addFloatText(this.player.x, this.player.y - 70, `🌍 「${rg.name}」制霸测绘! +${rg.reward}G`, '#ffe57f', 1.28);
            this.logVoyage(`🌍 「${rg.name}」测绘达 75% 获探索赏金 +${rg.reward}G`);
          }
        }
      }
      return added;
    }

    getRegionChartPercent(regionId) {
      const rg = (G.SEA_REGIONS || []).find((r) => r.id === regionId);
      if (!rg) return 0;
      const cols = G.CHART_COLS || 28;
      const rows = G.CHART_ROWS || 18;
      const cw = G.WORLD_W / cols;
      const ch = G.WORLD_H / rows;
      let total = 0, hit = 0;
      for (let r = 0; r < rows; r++) {
        const cy = (r + 0.5) * ch;
        if (cy < rg.y0 || cy >= rg.y1) continue;
        for (let c = 0; c < cols; c++) {
          const cx = (c + 0.5) * cw;
          if (cx < rg.x0 || cx >= rg.x1) continue;
          total++;
          if (this.exploredCells.has(r * cols + c)) hit++;
        }
      }
      return total > 0 ? Math.min(100, Math.round((hit / total) * 100)) : 0;
    }

    fastTravelToPort(portId) {
      const isl = this.islands.find((i) => i.id === portId && i.dockRadius > 0);
      if (!isl) return { ok: false, msg: '无效目标港口！' };
      if (!this.visitedPorts.has(portId)) return { ok: false, msg: `尚未踏足「${isl.name}」，请先亲自扬帆探索并靠港解锁航路！` };
      if (this.extraction.active) return { ok: false, msg: '海上撤离进行中，无法使用航路快航！' };
      if (this.player.combatTimer > 0) return { ok: false, msg: '正在激战中，请脱战后再启动远洋快航！' };
      const fee = portId === 'port_sunhaven' ? 0 : 40;
      if (this.gold < fee) return { ok: false, msg: `航路补给费不足（需 ${fee} G）！` };
      this.gold -= fee;
      const tx = clamp(isl.x + 185, 140, G.WORLD_W - 140);
      const ty = clamp(isl.y + 62, 140, G.WORLD_H - 140);
      this.player.x = tx; this.player.y = ty;
      this.player.vx = 0; this.player.vy = 0;
      this.cam.x = tx; this.cam.y = ty;
      this.waypoint = null;
      this.autoPilot = false;
      this._syncEscorts(true);
      this.revealChartAt(tx, ty, 680);
      this.sound.playDash();
      this.sound.playHarborBell();
      this.vfx.spawn('fx_tailwind_burst', tx, ty, { scale: 1.35, layer: 'top' });
      this.addFloatText(tx, ty - 44, `⚡ 已快航抵达「${isl.name}」外港!`, '#7de0dc', 1.2);
      this.saveGame();
      return { ok: true, msg: `⚡ 顺风航路快航抵达「${isl.name}」外港${fee > 0 ? `（消耗补给 ${fee}G）` : '（母港免费！）'}！` };
    }

    getChartPercent() {
      const total = (G.CHART_COLS || 28) * (G.CHART_ROWS || 18);
      return Math.min(100, Math.round((this.exploredCells.size / total) * 100));
    }

    _createEmptyStashFloors() {
      const n = G.STASH_FLOORS || 4;
      const cols = G.STASH_COLS || 12;
      const rows = G.STASH_ROWS || 10;
      return Array.from({ length: n }, () => new G.CargoGrid(cols, rows, 'any'));
    }

    get stash() {
      if (!this.stashFloors || this.stashFloors.length === 0) this.stashFloors = this._createEmptyStashFloors();
      const idx = clamp(this.activeStashFloor || 0, 0, this.stashFloors.length - 1);
      return this.stashFloors[idx];
    }

    set stash(grid) {
      if (!this.stashFloors || this.stashFloors.length === 0) this.stashFloors = this._createEmptyStashFloors();
      const idx = clamp(this.activeStashFloor || 0, 0, this.stashFloors.length - 1);
      this.stashFloors[idx] = grid;
    }

    setStashFloor(idx) {
      if (!this.stashFloors || this.stashFloors.length === 0) this.stashFloors = this._createEmptyStashFloors();
      this.activeStashFloor = clamp(Number(idx) || 0, 0, this.stashFloors.length - 1);
      return this.stash;
    }

    getStashFloor(idx) {
      if (!this.stashFloors) return null;
      return this.stashFloors[clamp(Number(idx) || 0, 0, this.stashFloors.length - 1)] || null;
    }

    getTotalStashItemCount() {
      return (this.stashFloors || []).reduce((s, fl) => s + fl.items.length, 0);
    }

    _orderedStashFloors() {
      const fls = this.stashFloors || [];
      const cur = clamp(this.activeStashFloor || 0, 0, Math.max(0, fls.length - 1));
      return [fls[cur], ...fls.filter((_, i) => i !== cur)].filter(Boolean);
    }

    placeItemInAnyStash(item) {
      if (!item) return false;
      for (const fl of this._orderedStashFloors()) {
        if (fl.placeAuto(item)) return true;
      }
      return false;
    }

    addItemToAnyStash(itemId, extra = {}) {
      for (const fl of this._orderedStashFloors()) {
        const added = fl.addItem(itemId, extra);
        if (added) return added;
      }
      return null;
    }

    addAmmoToAnyStash(ammoId, qty = 30) {
      let left = Math.floor(qty);
      let added = 0;
      for (const fl of this._orderedStashFloors()) {
        if (left <= 0) break;
        const got = fl.addAmmo(ammoId, left);
        added += got;
        left -= got;
      }
      return added;
    }

    moveItemToStashFloor(srcGrid, uid, targetFloorIdx) {
      const dest = this.getStashFloor(targetFloorIdx);
      if (!srcGrid || !dest) return { ok: false, msg: '无效仓库楼层' };
      const it = srcGrid.items.find((x) => x.uid === uid) || srcGrid.holding.find((x) => x.uid === uid);
      if (!it) return { ok: false, msg: '未找到物品' };
      if (srcGrid === dest) return { ok: false, msg: `该物品已在仓库第 ${targetFloorIdx + 1} 层` };
      if (it.kind === 'ammo') {
        const added = dest.addAmmo(it.id, it.qty || 1);
        if (added <= 0) return { ok: false, msg: `仓库第 ${targetFloorIdx + 1} 层空间不足！` };
        if (added >= (it.qty || 1)) srcGrid.removeItem(uid);
        else { it.qty -= added; srcGrid.invalidate(); }
        this.sound.playSnap(true);
        this.saveGame();
        return { ok: true, msg: `已移入仓库第 ${targetFloorIdx + 1} 层` };
      }
      const spot = dest.findSpot(it.baseW || it.w, it.baseH || it.h);
      if (!spot) return { ok: false, msg: `仓库第 ${targetFloorIdx + 1} 层空间不足！` };
      const moved = srcGrid.removeItem(uid);
      if (!moved) return { ok: false, msg: '移动失败' };
      dest.insertItemAt(moved, spot.x, spot.y, spot.rotated);
      this._recalcPlayerStats(false);
      this.sound.playSnap(true);
      this.saveGame();
      const meta = this.assets.getItemMeta(moved.id);
      return { ok: true, msg: `已将「${meta ? meta.name : moved.id}」移至仓库第 ${targetFloorIdx + 1} 层` };
    }

    _makeShipUid() {
      return 'sh_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }

    _syncOwnedShipsSet() {
      this.ownedShips = new Set((this.shipyardFleet || []).map((s) => s.shipId));
    }

    getShipyardCapacity() {
      const hb = this.getHideoutBonuses();
      return hb.shipyardCap || 3;
    }

    getActiveShipInstance() {
      if (!this.shipyardFleet || this.shipyardFleet.length === 0) return null;
      return this.shipyardFleet.find((s) => s.uid === this.activeShipUid) || null;
    }

    getShipUnlockState(shipId) {
      const meta = this.assets.getShipMeta(shipId);
      if (!meta || meta.role !== 'player') return { unlocked: false, reqLv: 0, reason: '无效船型' };
      const reqLv = Number(meta.reqShipyardLv) || 0;
      const curLv = Number(this.hideout && this.hideout.shipyard_dock) || 0;
      if (curLv >= reqLv) return { unlocked: true, reqLv, reason: '' };
      return { unlocked: false, reqLv, reason: `需升级「造船厂泊位」至 Lv.${reqLv}` };
    }

    selectDockedShip(uid) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港更换出航战船！' };
      const inst = (this.shipyardFleet || []).find((s) => s.uid === uid);
      if (!inst) return { ok: false, msg: '造船厂未找到该停泊船只' };
      this.activeShipUid = inst.uid;
      this.shipId = inst.shipId;
      this._recalcPlayerStats(true);
      this.sound.playSnap(true);
      this.saveGame();
      const meta = this.assets.getShipMeta(inst.shipId);
      return { ok: true, msg: `已将「${meta ? meta.name : inst.shipId}」调入出航战船槽！` };
    }

    buyShipToShipyard(shipId, autoEquip = false) {
      const meta = this.assets.getShipMeta(shipId);
      if (!meta || meta.role !== 'player') return { ok: false, msg: '无效船型' };
      const lock = this.getShipUnlockState(shipId);
      if (!lock.unlocked) return { ok: false, msg: `「${meta.name}」尚未解锁：${lock.reason}` };
      const cap = this.getShipyardCapacity();
      if ((this.shipyardFleet || []).length >= cap) {
        return { ok: false, msg: `造船厂泊位已满 (${this.shipyardFleet.length}/${cap})！请升级「造船厂泊位」扩容或退役旧船。` };
      }
      if (this.gold < meta.price) return { ok: false, msg: `金币不足，还差 ${G.formatGold(meta.price - this.gold)}` };
      this.gold -= meta.price;
      const inst = { uid: this._makeShipUid(), shipId };
      this.shipyardFleet.push(inst);
      this._syncOwnedShipsSet();
      if (autoEquip || !this.activeShipUid) {
        this.activeShipUid = inst.uid;
        this.shipId = inst.shipId;
      }
      this._recalcPlayerStats(true);
      this.sound.playHorn(true);
      this.sound.playCoin(3);
      this.saveGame();
      if ((shipId === 'ship_galleon' || shipId === 'ship_leviathan') && !this.seaKingCelebrated) {
        this.seaKingCelebrated = true;
        if (this.callbacks.onSeaKing) this.callbacks.onSeaKing(`购置终极座驾「${meta.name}」`);
      }
      return { ok: true, inst, msg: `已建造「${meta.name}」停入造船厂 (${this.shipyardFleet.length}/${cap})${autoEquip ? ' 并设为出航旗舰' : ''}！` };
    }

    sellDockedShip(uid) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港退役船只' };
      const idx = (this.shipyardFleet || []).findIndex((s) => s.uid === uid);
      if (idx < 0) return { ok: false, msg: '未找到该泊位战船' };
      const inst = this.shipyardFleet[idx];
      const meta = this.assets.getShipMeta(inst.shipId);
      const refund = Math.max(80, Math.round((meta ? meta.price : 200) * 0.65));
      this.shipyardFleet.splice(idx, 1);
      this._syncOwnedShipsSet();
      if (this.activeShipUid === uid) {
        const next = this.shipyardFleet[0] || null;
        this.activeShipUid = next ? next.uid : null;
        this.shipId = next ? next.shipId : 'ship_skiff';
      }
      this.gold += refund;
      this._recalcPlayerStats(true);
      this.sound.playCoin(2);
      this.saveGame();
      return { ok: true, refund, msg: `已退役「${meta ? meta.name : inst.shipId}」回收 +${G.formatGold(refund)}` };
    }

    _initStarterLoadout() {
      // 造船厂初始容量 3 泊位，开局赠送 2 艘小绿船 (ship_sloop)！
      const shipA = { uid: 'sh_init_1', shipId: 'ship_sloop' };
      const shipB = { uid: 'sh_init_2', shipId: 'ship_sloop' };
      this.shipyardFleet = [shipA, shipB];
      this.activeShipUid = shipA.uid;
      this.shipId = shipA.shipId;
      this._syncOwnedShipsSet();

      const hb = this.getHideoutBonuses();
      this.equippedRigId = 'rig_t2';
      this.equippedPackId = 'pack_t2';
      this.selectedAmmoId = 'ammo_t1';
      const rg = this.getEquippedRig();
      const pk = this.getEquippedPack();
      this.stashFloors = this._createEmptyStashFloors();
      this.activeStashFloor = 0;
      this.cargo = new G.CargoGrid(pk ? pk.cols : 5, pk ? pk.rows : 4, 'good');
      this.armory = new G.CargoGrid(rg ? rg.cols : 4, rg ? rg.rows : 3, 'module');
      this.safeBox = new G.CargoGrid(hb.safeCols, hb.safeRows, 'good');

      // 前期白装开局 + 弹药直装装备区紧贴火炮（适配新大格武器：2×1 回旋炮 + 2×2 燧发枪架 + 双弹药盒联动！）
      const swivel = this.armory.makeItem('mod_swivel');
      swivel.x = 0; swivel.y = 0; swivel.w = 2; swivel.h = 1;
      const ammoA = this.armory.makeItem('ammo_t1', { qty: 60 });
      ammoA.x = 2; ammoA.y = 0; ammoA.w = 1; ammoA.h = 1;
      const musket = this.armory.makeItem('mod_musket_rack');
      musket.x = 0; musket.y = 1; musket.w = 2; musket.h = 2;
      const ammoB = this.armory.makeItem('ammo_t1', { qty: 60 });
      ammoB.x = 2; ammoB.y = 1; ammoB.w = 1; ammoB.h = 1;
      const smoke = this.armory.makeItem('mod_smoke_gen');
      Object.assign(smoke, { x: 2, y: 2, w: 2, h: 1 });
      this.armory.items.push(swivel, ammoA, musket, ammoB, smoke);
      this.armory.invalidate();
      // 货舱随船标配 1 个绿阶简易维修包（体验三角洲读条打血！）
      this.cargo.addItem('kit_t2');
      this.cargo.invalidate();

      // 母港大仓库预置新手备品（含备用白装备舱、备用白货舱、绿长管蛇炮、疾风副帆、海雾烟幕器、绿维修包与 2 级弹！）
      this.stash.addItem('mod_culverin');
      this.stash.addItem('mod_powder');
      this.stash.addItem('mod_sail');
      this.stash.addItem('mod_smoke_gen');
      this.stash.addItem('kit_t2');
      this.stash.addAmmo('ammo_t2', 30);
      this.stash.addItem('rig_t1');
      this.stash.addItem('pack_t1');
      this.stash.invalidate();

      this._recalcPlayerStats(true);
    }

    // ==================== 港口永久设施 (Harbor Facilities) 六大基建增益汇总 ====================
    getHideoutBonuses() {
      const h = this.hideout || {};
      const pick = (id) => {
        const fac = (G.HARBOR_FACILITIES || G.HIDEOUT_FACILITIES || []).find((f) => f.id === id);
        const lv = Math.max(0, Math.min(fac ? fac.levels.length : 0, Number(h[id]) || 0));
        return lv > 0 && fac ? fac.levels[lv - 1] : null;
      };
      const sd = pick('shipyard_dock');
      const sb = pick('safe_box');
      const er = pick('engine_room');
      const ic = pick('intel_center');
      const ab = pick('armory_bench');
      const ws = pick('workshop');
      return {
        shipyardCap: sd ? sd.cap : 3,
        shipyardLv: Number(h.shipyard_dock) || 0,
        cargoAddCols: 0,
        cargoAddRows: 0,
        safeCols: sb ? sb.size[0] : 2,
        safeRows: sb ? sb.size[1] : 1,
        speedPct: er ? er.speedPct : 0,
        dashCdPct: er ? er.dashCdPct : 0,
        searchSpeed: ic ? ic.searchSpeed : 0,
        luckBonus: ic ? ic.luckBonus : 0,
        crateRadar: (Number(h.intel_center) || 0) >= 3,
        armoryAddCols: ab ? (ab.addCols || 0) : 0,
        armoryAddRows: ab ? (ab.addRows || 0) : 0,
        dmgPct: ab ? ab.dmgPct : 0,
        hpBonus: ab ? ab.hpBonus : 0,
        sellBonus: ws ? ws.sellBonus : 0,
        workshopLv: Number(h.workshop) || 0,
      };
    }

    getEquippedRig() {
      if (!this.equippedRigId) return null;
      return (G.ARMORY_RIGS || []).find((r) => r.id === this.equippedRigId) || null;
    }

    getEquippedPack() {
      if (!this.equippedPackId) return null;
      return (G.CARGO_PACKS || []).find((p) => p.id === this.equippedPackId) || null;
    }

    syncGridCapacities() {
      const hb = this.getHideoutBonuses();
      const rg = this.getEquippedRig();
      const pk = this.getEquippedPack();
      if (pk) this.cargo.resize(pk.cols, pk.rows);
      else this.cargo.resize(0, 0);
      if (rg) this.armory.resize(rg.cols, rg.rows);
      else this.armory.resize(0, 0);
      if (this.mode === 'harbor') {
        for (const grid of [this.cargo, this.armory]) {
          if (grid.holding.length > 0) {
            const leftover = [];
            for (const it of grid.holding) {
              if (!this.placeItemInAnyStash(it)) leftover.push(it);
            }
            grid.holding = leftover;
          }
        }
      }
      this.safeBox.resize(hb.safeCols, hb.safeRows);
    }

    // ==================== 装备舱(6档) / 货舱背包(6档) 购置与三角洲拖拽替换槽 ====================
    buyRig(rigId, toStash = false) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港购置装备舱！' };
      const rg = (G.ARMORY_RIGS || []).find((r) => r.id === rigId);
      if (!rg) return { ok: false, msg: '无效装备舱' };
      const lock = this.getMarketUnlockState(rigId);
      if (!lock.unlocked) return { ok: false, msg: `${rg.name}尚未解锁：${lock.reason}` };
      if (!toStash && this.equippedRigId === rigId) return { ok: false, msg: `当前已装备「${rg.name}」` };
      if (this.gold < rg.price) return { ok: false, msg: `金币不足，还差 ${G.formatGold(rg.price - this.gold)}` };

      if (toStash) {
        const added = this.addItemToAnyStash(rigId);
        if (!added) return { ok: false, msg: '母港 4 层仓库空间不足（装备舱占 2×2 格）！' };
        this.gold -= rg.price;
        this.sound.playCoin(2);
        this.saveGame();
        return { ok: true, msg: `购得「${rg.name}」已存入母港仓库，可在整备仓拖入装备舱槽更换！` };
      }

      this.gold -= rg.price;
      const oldRigId = this.equippedRigId;
      let oldNote = '';
      if (oldRigId) {
        const oldRg = (G.ARMORY_RIGS || []).find((r) => r.id === oldRigId);
        const stored = this.addItemToAnyStash(oldRigId);
        if (stored) oldNote = `（旧舱「${oldRg ? oldRg.name : oldRigId}」已存入母港仓库）`;
        else if (oldRg) {
          const refund = Math.round(oldRg.price * 0.5);
          this.gold += refund;
          oldNote = `（旧舱折旧回收 +${G.formatGold(refund)}）`;
        }
      }
      this.equippedRigId = rigId;
      this.syncGridCapacities();
      this._recalcPlayerStats(false);
      this.sound.playSnap(true);
      this.sound.playCoin(2);
      this.saveGame();
      return { ok: true, msg: `已装备「${rg.name}」(${rg.cols}×${rg.rows}格)${oldNote}` };
    }

    equipRigFromStash(uid, srcGrid = null) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港更换装备舱' };
      let grid = srcGrid;
      let it = grid ? grid.items.find((x) => x.uid === uid && x.kind === 'rig') : null;
      if (!it) {
        for (const fl of (this.stashFloors || [])) {
          const found = fl.items.find((x) => x.uid === uid && x.kind === 'rig');
          if (found) { grid = fl; it = found; break; }
        }
      }
      if (!it || !grid) return { ok: false, msg: '仓库中未找到该装备舱' };
      const newRg = (G.ARMORY_RIGS || []).find((r) => r.id === it.id);
      if (!newRg) return { ok: false, msg: '无效装备舱' };
      grid.removeItem(uid);
      const oldId = this.equippedRigId;
      this.equippedRigId = newRg.id;
      this.syncGridCapacities();
      if (oldId) {
        if (!grid.addItem(oldId)) this.addItemToAnyStash(oldId);
      }
      this._recalcPlayerStats(false);
      this.sound.playSnap(true);
      this.saveGame();
      return { ok: true, msg: `已换上装备舱「${newRg.name}」(${newRg.cols}×${newRg.rows}格)` };
    }

    unequipRigToStash(targetFloorIdx = null) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港卸下装备舱' };
      if (!this.equippedRigId) return { ok: false, msg: '当前未装备武装舱' };
      const oldId = this.equippedRigId;
      const oldRg = (G.ARMORY_RIGS || []).find((r) => r.id === oldId);
      const destFloor = targetFloorIdx != null ? this.getStashFloor(targetFloorIdx) : null;
      const placedRig = destFloor ? destFloor.addItem(oldId) : this.addItemToAnyStash(oldId);
      if (!placedRig) return { ok: false, msg: '母港仓库空间不足，无法卸下装备舱！' };
      // 把装备区原有武器与弹药一并安全退回仓库
      const contents = [...this.armory.items, ...this.armory.holding];
      this.armory.items = [];
      this.armory.holding = [];
      for (const c of contents) {
        if (!this.placeItemInAnyStash(c)) this.armory.holding.push(c);
      }
      this.equippedRigId = null;
      this.syncGridCapacities();
      this._recalcPlayerStats(false);
      this.sound.playSnap(false);
      this.saveGame();
      return { ok: true, msg: `已将「${oldRg ? oldRg.name : oldId}」及舱内武装卸回仓库` };
    }

    buyPack(packId, toStash = false) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港更换货舱背包！' };
      const pk = (G.CARGO_PACKS || []).find((p) => p.id === packId);
      if (!pk) return { ok: false, msg: '无效货舱背包' };
      const lock = this.getMarketUnlockState(packId);
      if (!lock.unlocked) return { ok: false, msg: `${pk.name}尚未解锁：${lock.reason}` };
      if (!toStash && this.equippedPackId === packId) return { ok: false, msg: `当前已装备「${pk.name}」` };
      if (this.gold < pk.price) return { ok: false, msg: `金币不足，还差 ${G.formatGold(pk.price - this.gold)}` };

      if (toStash) {
        const added = this.addItemToAnyStash(packId);
        if (!added) return { ok: false, msg: '母港 4 层仓库空间不足（货舱背包占 2×2 格）！' };
        this.gold -= pk.price;
        this.sound.playCoin(2);
        this.saveGame();
        return { ok: true, msg: `购得「${pk.name}」已存入母港仓库，可在整备仓拖入货舱槽更换！` };
      }

      this.gold -= pk.price;
      const oldPackId = this.equippedPackId;
      let oldNote = '';
      if (oldPackId) {
        const oldPk = (G.CARGO_PACKS || []).find((p) => p.id === oldPackId);
        const stored = this.addItemToAnyStash(oldPackId);
        if (stored) {
          oldNote = `（旧舱「${oldPk ? oldPk.name : oldPackId}」已存入母港仓库）`;
        } else if (oldPk) {
          const refund = Math.round(oldPk.price * 0.5);
          this.gold += refund;
          oldNote = `（旧舱折旧回收 +${G.formatGold(refund)}）`;
        }
      }
      this.equippedPackId = packId;
      this.syncGridCapacities();
      this.sound.playSnap(true);
      this.sound.playCoin(2);
      this.saveGame();
      return { ok: true, msg: `已装备「${pk.name}」(${pk.cols}×${pk.rows}格)${oldNote}` };
    }

    buyAndEquipPack(packId) {
      return this.buyPack(packId, false);
    }

    equipPackFromStash(uid, srcGrid = null) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港换包' };
      let grid = srcGrid;
      let it = grid ? grid.items.find((x) => x.uid === uid && x.kind === 'pack') : null;
      if (!it) {
        for (const fl of (this.stashFloors || [])) {
          const found = fl.items.find((x) => x.uid === uid && x.kind === 'pack');
          if (found) { grid = fl; it = found; break; }
        }
      }
      if (!it || !grid) return { ok: false, msg: '仓库中未找到该货舱背包' };
      const newPk = (G.CARGO_PACKS || []).find((p) => p.id === it.id);
      if (!newPk) return { ok: false, msg: '无效货舱背包' };
      grid.removeItem(uid);
      const oldId = this.equippedPackId;
      this.equippedPackId = newPk.id;
      this.syncGridCapacities();
      if (oldId) {
        if (!grid.addItem(oldId)) this.addItemToAnyStash(oldId);
      }
      this.sound.playSnap(true);
      this.saveGame();
      return { ok: true, msg: `已换上货舱背包「${newPk.name}」(${newPk.cols}×${newPk.rows}格)` };
    }

    unequipPackToStash(targetFloorIdx = null) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港卸下货舱背包' };
      if (!this.equippedPackId) return { ok: false, msg: '当前未装备货舱背包' };
      const oldId = this.equippedPackId;
      const oldPk = (G.CARGO_PACKS || []).find((p) => p.id === oldId);
      const destFloor = targetFloorIdx != null ? this.getStashFloor(targetFloorIdx) : null;
      const placedPack = destFloor ? destFloor.addItem(oldId) : this.addItemToAnyStash(oldId);
      if (!placedPack) return { ok: false, msg: '母港仓库空间不足，无法卸下货舱背包！' };
      const contents = [...this.cargo.items, ...this.cargo.holding];
      this.cargo.items = [];
      this.cargo.holding = [];
      for (const c of contents) {
        if (!this.placeItemInAnyStash(c)) this.cargo.holding.push(c);
      }
      this.equippedPackId = null;
      this.syncGridCapacities();
      this.sound.playSnap(false);
      this.saveGame();
      return { ok: true, msg: `已将「${oldPk ? oldPk.name : oldId}」及舱内物资卸回仓库` };
    }

    getMarketUnlockState(itemId) {
      const md = G.MODULES_DATA && G.MODULES_DATA[itemId];
      const ad = G.AMMO_TYPES && G.AMMO_TYPES[itemId];
      const kt = G.REPAIR_KITS && G.REPAIR_KITS[itemId];
      const rg = G.ARMORY_RIGS && G.ARMORY_RIGS.find((r) => r.id === itemId);
      const pk = G.CARGO_PACKS && G.CARGO_PACKS.find((p) => p.id === itemId);
      const cfg = md || ad || kt || rg || pk;
      if (!cfg || !cfg.reqArmoryLv) return { unlocked: true, reqLv: 0, reason: '' };
      const armLv = Number(this.hideout && this.hideout.armory_bench) || 0;
      if (armLv >= cfg.reqArmoryLv) return { unlocked: true, reqLv: cfg.reqArmoryLv, reason: '' };
      return {
        unlocked: false,
        reqLv: cfg.reqArmoryLv,
        reason: `需升级「军械船坞」至 Lv.${cfg.reqArmoryLv}（或在危险海域残骸缴获）`,
      };
    }

    buyHarborAmmo(ammoId, target = 'auto') {
      return this.buyAmmo(ammoId, target);
    }

    buyAmmo(ammoId, target = 'auto') {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港军需市集补给火药！' };
      const ad = G.AMMO_TYPES && G.AMMO_TYPES[ammoId];
      if (!ad) return { ok: false, msg: '无效火药类型' };
      if (ad.craftOnly) return { ok: false, msg: CRAFT_ONLY_MSG };
      const lock = this.getMarketUnlockState(ammoId);
      if (!lock.unlocked) return { ok: false, msg: `${ad.name}尚未解锁：${lock.reason}` };
      if (this.gold < ad.packPrice) return { ok: false, msg: `金币不足，购买 ${ad.name}×${ad.packQty} 还差 ${G.formatGold(ad.packPrice - this.gold)}` };
      let added = 0;
      let destName = '';
      // 优先直接装入装备区(武器库)以便紧贴火炮激活弹药联动！
      if (target !== 'stash' && this.armory && this.armory.cols > 0) {
        added = this.armory.addAmmo(ammoId, ad.packQty);
        if (added > 0) destName = '武器库装备区';
      }
      if (added < ad.packQty && target !== 'stash' && this.equippedPackId && this.cargo.cols > 0) {
        const cAdd = this.cargo.addAmmo(ammoId, ad.packQty - added);
        if (cAdd > 0) {
          added += cAdd;
          destName = destName ? '武器库+货舱' : '货舱背包';
        }
      }
      if (added < ad.packQty) {
        const rem = this.addAmmoToAnyStash(ammoId, ad.packQty - added);
        if (rem > 0) {
          added += rem;
          destName = destName ? `${destName}+母港仓库` : '母港仓库';
        }
      }
      if (added <= 0) return { ok: false, msg: '武器库、货舱与母港仓库均已满！请先清理空位。' };
      const ratio = added / ad.packQty;
      const cost = Math.max(1, Math.round(ad.packPrice * ratio));
      this.gold = Math.max(0, this.gold - cost);
      const counts = this.getAmmoCounts(false);
      if (!this.selectedAmmoId || (counts[this.selectedAmmoId] || 0) <= 0) {
        this.selectedAmmoId = ammoId;
      }
      this._recalcPlayerStats(false);
      this.sound.playCoin(2);
      this.saveGame();
      return { ok: true, added, msg: `购入 ${ad.name} ×${added}（已装入${destName}）` };
    }

    buyHarborModule(modId) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港军需市集采购军械！' };
      const md = G.MODULES_DATA && G.MODULES_DATA[modId];
      if (!md) return { ok: false, msg: '无效军械模块' };
      if (md.craftOnly) return { ok: false, msg: CRAFT_ONLY_MSG };
      const lock = this.getMarketUnlockState(modId);
      if (!lock.unlocked) return { ok: false, msg: `该高阶军械尚未解锁：${lock.reason}` };
      if (this.gold < md.price) return { ok: false, msg: `金币不足，还差 ${G.formatGold(md.price - this.gold)}` };
      let dest = '武器库';
      let placed = this.armory.addItem(modId);
      if (!placed) {
        placed = this.addItemToAnyStash(modId);
        dest = '母港仓库';
      }
      if (!placed) return { ok: false, msg: '武器库与母港仓库均空间不足！' };
      this.gold -= md.price;
      this._recalcPlayerStats(false);
      this.sound.playCoin(2);
      this.saveGame();
      const meta = this.assets.getItemMeta(modId);
      return { ok: true, msg: `购得「${meta ? meta.name : modId}」已放入${dest}` };
    }

    buyRepairKit(kitId, toStash = false) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港军需市集购买维修包！' };
      const kt = G.REPAIR_KITS && G.REPAIR_KITS[kitId];
      if (!kt) return { ok: false, msg: '无效维修包类型' };
      const lock = this.getMarketUnlockState(kitId);
      if (!lock.unlocked) return { ok: false, msg: `${kt.name}尚未解锁：${lock.reason}` };
      if (this.gold < kt.price) return { ok: false, msg: `金币不足，还差 ${G.formatGold(kt.price - this.gold)}` };
      let dest = '货舱背包';
      let placed = null;
      if (!toStash && this.equippedPackId && this.cargo && this.cargo.cols > 0) {
        placed = this.cargo.addItem(kitId);
      }
      if (!placed && !toStash && this.armory && this.armory.cols > 0) {
        placed = this.armory.addItem(kitId);
        if (placed) dest = '武器库装备区';
      }
      if (!placed) {
        placed = this.addItemToAnyStash(kitId);
        if (placed) dest = '母港仓库';
      }
      if (!placed) return { ok: false, msg: '货舱、武器库与母港仓库均空间不足！' };
      this.gold -= kt.price;
      this.sound.playCoin(2);
      this.saveGame();
      return { ok: true, item: placed, msg: `购得「${kt.name}」(${kt.maxHp}HP·${kt.healPerSec}HP/s) 已放入${dest}` };
    }

    getCarriedRepairKits(includeStash = false) {
      const out = [];
      const sources = [['cargo', this.cargo], ['armory', this.armory], ['safe', this.safeBox]];
      if (includeStash) {
        (this.stashFloors || []).forEach((fl, idx) => sources.push([`stash_${idx}`, fl]));
      }
      for (const [key, gr] of sources) {
        if (!gr) continue;
        for (const it of gr.items) {
          if (it.kind === 'kit' && (it.hpLeft || 0) > 0 && G.REPAIR_KITS && G.REPAIR_KITS[it.id]) {
            out.push({ item: it, gridKey: key, grid: gr, meta: G.REPAIR_KITS[it.id] });
          }
        }
      }
      out.sort((a, b) => (b.meta.tier - a.meta.tier) || ((b.item.hpLeft || 0) - (a.item.hpLeft || 0)));
      return out;
    }

    getEquippedWeaponCount() {
      if (!this.armory) return 0;
      return this.armory.items.filter((it) => G.MODULES_DATA[it.id] && G.MODULES_DATA[it.id].kind === 'weapon').length;
    }

    setCsPoints(points, unlimited = false) {
      this.csPoints = Math.max(0, Math.floor(Number(points) || 0));
      this.unlimitedCsPoints = !!unlimited;
      G.csPoints = this.csPoints;
      G.unlimitedCsPoints = this.unlimitedCsPoints;
      this.callbacks.onCsPointsChange?.(this.csPoints, this.unlimitedCsPoints);
    }

    _voucherTransferItems() {
      const maker = (this.stashFloors && this.stashFloors[0]) || this.armory;
      const list = [];
      if (this.equippedRigId) list.push(maker.makeItem(this.equippedRigId));
      if (this.equippedPackId) list.push(maker.makeItem(this.equippedPackId));
      for (const grid of [this.armory, this.cargo]) {
        if (!grid) continue;
        for (const it of [...grid.items, ...grid.holding]) list.push({ ...it });
      }
      return list;
    }

    _placeIntoStashFloors(floors, item) {
      if (!item || !floors || !floors.length) return false;
      const cur = clamp(this.activeStashFloor || 0, 0, floors.length - 1);
      const ordered = [floors[cur], ...floors.filter((_, i) => i !== cur)];
      for (const fl of ordered) {
        if (fl.placeAuto(item)) return true;
      }
      return false;
    }

    _fillVoucherArmory(armory, v) {
      if (!armory || !v) return false;
      armory.items = [];
      armory.holding = [];
      armory.invalidate();
      for (const mid of v.armoryModules) armory.addItem(mid);
      const expectedMods = v.armoryModules.length;
      if (armory.holding.length || armory.items.length < expectedMods) armory.smartAutoPack();
      const ammoGot = v.armoryAmmo ? armory.addAmmo(v.armoryAmmo.id, v.armoryAmmo.qty) : 0;
      return armory.holding.length === 0
        && armory.items.length === expectedMods + (ammoGot > 0 ? 1 : 0)
        && v.armoryModules.every((id) => armory.items.some((it) => it.id === id))
        && (!v.armoryAmmo || (ammoGot === v.armoryAmmo.qty && armory.getAmmoCount(v.armoryAmmo.id) === v.armoryAmmo.qty));
    }

    _fillVoucherCargo(cargo, v) {
      if (!cargo || !v) return false;
      cargo.items = [];
      cargo.holding = [];
      cargo.invalidate();
      if (v.cargoAmmo && cargo.addAmmo(v.cargoAmmo.id, v.cargoAmmo.qty) !== v.cargoAmmo.qty) return false;
      for (const kit of (v.cargoKits || [])) {
        for (let i = 0; i < kit.qty; i++) {
          if (!cargo.addItem(kit.id)) return false;
        }
      }
      return cargo.holding.length === 0
        && (!v.cargoAmmo || cargo.getAmmoCount(v.cargoAmmo.id) === v.cargoAmmo.qty)
        && (v.cargoKits || []).every((k) => cargo.items.filter((it) => it.id === k.id).length === k.qty);
    }

    canRedeemVoucher(tier) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港兑换制式卷！' };
      const v = (G.LOADOUT_VOUCHERS || []).find((x) => x.tier === Number(tier));
      if (!v) return { ok: false, msg: '无效的制式卷档位！' };
      if ((this.shipyardFleet || []).length >= this.getShipyardCapacity()) {
        return { ok: false, msg: '造船厂泊位已满，请先退役 1 艘旧船或扩建泊位再兑换制式卷！' };
      }
      const simFloors = (this.stashFloors || []).map((fl) => G.CargoGrid.deserialize(fl.serialize(), 'any'));
      for (const it of this._voucherTransferItems()) {
        if (!this._placeIntoStashFloors(simFloors, it)) {
          return { ok: false, msg: '母港仓库空间不足，无法暂存当前已装备物品，请先整理或清理仓库空位后再兑换制式卷！' };
        }
      }
      const rg = (G.ARMORY_RIGS || []).find((r) => r.id === v.rigId);
      const pk = (G.CARGO_PACKS || []).find((p) => p.id === v.packId);
      const simArmory = rg ? new G.CargoGrid(rg.cols, rg.rows, 'module') : null;
      const simCargo = pk ? new G.CargoGrid(pk.cols, pk.rows, 'good') : null;
      if (!this._fillVoucherArmory(simArmory, v) || !this._fillVoucherCargo(simCargo, v)) {
        return { ok: false, msg: '制式卷物资无法完整装入目标装备舱/背包，暂不可兑换！' };
      }
      if (!this.unlimitedCsPoints && this.csPoints < v.costPoints) {
        return { ok: false, code: 'INSUFFICIENT_POINTS', msg: `CS 积分不足！兑换「${v.name}」需要 ${v.costPoints} 积分（当前 ${this.csPoints} 积分）` };
      }
      return { ok: true, voucher: v };
    }

    applyVoucherLoadout(tier) {
      const v = (G.LOADOUT_VOUCHERS || []).find((x) => x.tier === Number(tier));
      if (!v) return { ok: false, msg: '无效的制式卷档位！' };
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港整备制式卷！' };
      const transferItems = this._voucherTransferItems();
      const simFloors = (this.stashFloors || []).map((fl) => G.CargoGrid.deserialize(fl.serialize(), 'any'));
      for (const it of transferItems) {
        if (!this._placeIntoStashFloors(simFloors, it)) {
          return { ok: false, msg: '母港仓库空间不足，无法安全转存当前装备！' };
        }
      }
      const realItems = this._voucherTransferItems();
      for (const it of realItems) this._placeIntoStashFloors(this.stashFloors, it);

      this.armory.items = [];
      this.armory.holding = [];
      this.cargo.items = [];
      this.cargo.holding = [];
      this.equippedRigId = v.rigId;
      this.equippedPackId = v.packId;
      this.syncGridCapacities();

      this._fillVoucherArmory(this.armory, v);
      this._fillVoucherCargo(this.cargo, v);
      this.selectedAmmoId = v.armoryAmmo.id;

      const inst = { uid: this._makeShipUid(), shipId: v.shipId };
      this.shipyardFleet.push(inst);
      this.activeShipUid = inst.uid;
      this.shipId = inst.shipId;
      this._syncOwnedShipsSet();

      this._recalcPlayerStats(true);
      this.sound.playHorn(true);
      this.sound.playCoin(3);
      this.logVoyage(`🎟️ 兑换「${v.name}」，已一键整备上舰`);
      this.saveGame();
      return { ok: true, voucher: v, msg: `🎟️ 成功兑换「${v.name}」并一键整备上舰！旧装备已安全转存母港仓库！` };
    }

    async buyVoucher(tier) {
      const pre = this.canRedeemVoucher(tier);
      if (!pre.ok) return pre;
      if (typeof G.purchaseVoucherBridge === 'function') {
        let remote = null;
        try {
          remote = await G.purchaseVoucherBridge(pre.voucher.tier);
        } catch (err) {
          return { ok: false, msg: `制式卷购买失败：${err && err.message ? err.message : '网络异常'}` };
        }
        if (!remote || !remote.ok) {
          if (remote && remote.csPoints != null) this.setCsPoints(remote.csPoints, remote.unlimitedPoints);
          return { ok: false, msg: (remote && remote.msg) || '制式卷购买失败，请重试' };
        }
        if (remote.csPoints != null || typeof remote.unlimitedPoints === 'boolean') {
          this.setCsPoints(remote.csPoints != null ? remote.csPoints : this.csPoints, remote.unlimitedPoints);
        }
        return this.applyVoucherLoadout(pre.voucher.tier);
      }
      if (!this.unlimitedCsPoints) {
        this.csPoints -= pre.voucher.costPoints;
        this.setCsPoints(this.csPoints, false);
      }
      return this.applyVoucherLoadout(pre.voucher.tier);
    }

    getAmmoCounts(includeStash = false) {
      const out = { total: 0 };
      for (const id of (G.AMMO_ORDER || [])) out[id] = 0;
      const grids = includeStash
        ? [this.armory, this.cargo, this.safeBox, ...(this.stashFloors || [])]
        : [this.armory, this.cargo, this.safeBox];
      for (const gr of grids) {
        if (!gr) continue;
        for (const it of gr.items) {
          if (it.kind === 'ammo' && out[it.id] !== undefined) {
            const q = it.qty || 0;
            out[it.id] += q;
            out.total += q;
          }
        }
      }
      return out;
    }

    selectAmmo(ammoId) {
      const ad = G.AMMO_TYPES && G.AMMO_TYPES[ammoId];
      if (!ad) return { ok: false, msg: '无效火药' };
      this.selectedAmmoId = ammoId;
      const cnt = this.getAmmoCounts(false)[ammoId] || 0;
      this.sound.playSnap(cnt > 0);
      return { ok: true, count: cnt, ammo: ad };
    }

    getActiveAmmo() {
      const counts = this.getAmmoCounts(false);
      if (this.selectedAmmoId && counts[this.selectedAmmoId] > 0) {
        return G.AMMO_TYPES[this.selectedAmmoId];
      }
      const order = [...(G.AMMO_ORDER || [])].reverse();
      for (const id of order) {
        if (counts[id] > 0) {
          this.selectedAmmoId = id;
          return G.AMMO_TYPES[id];
        }
      }
      return null;
    }

    consumeShotAmmo(ammoId, count = 1) {
      let left = count;
      if (this.armory) left -= this.armory.consumeAmmo(ammoId, left);
      if (left > 0 && this.cargo) left -= this.cargo.consumeAmmo(ammoId, left);
      if (left > 0 && this.safeBox) left -= this.safeBox.consumeAmmo(ammoId, left);
      return count - left;
    }

    getGridByKey(key) {
      if (key === 'stash') return this.stash;
      if (typeof key === 'string' && key.startsWith('stash_')) {
        const idx = Number(key.slice(6));
        return this.getStashFloor(idx);
      }
      if (key === 'cargo') return this.cargo;
      if (key === 'armory') return this.armory;
      if (key === 'safe') return this.safeBox;
      return null;
    }

    // ==================== 战区探索抛弃不值钱物品（防满舱错过大红！） ====================
    discardRaidItem(gridKey, uid) {
      const gr = this.getGridByKey(gridKey);
      if (!gr) return { ok: false, msg: '无效容器' };
      const it = gr.items.find((x) => x.uid === uid) || gr.holding.find((x) => x.uid === uid);
      if (!it) return { ok: false, msg: '未找到物品' };
      gr.removeItem(uid);
      this._recalcPlayerStats(false);
      this.sound.playSplash();
      const meta = this.assets.getItemMeta(it.id);
      if (this.mode === 'raid' && this.player) {
        const ang = (this.player.angle || 0) + Math.PI * 0.5;
        const sx = this.player.x + Math.cos(ang) * 44;
        const sy = this.player.y + Math.sin(ang) * 44;
        if (this.vfx) this.vfx.spawn('fx_water_splash', sx, sy, { scale: 0.72, layer: 'top' });
        this.spawnRipple(sx, sy, 34, '#7de0dc');
        this.addFloatText(sx, sy - 20, `🌊 抛弃「${meta ? meta.name : it.id}」`, '#93c5fd', 0.95);
      }
      return { ok: true, item: it, msg: `已抛弃入海：「${meta ? meta.name : it.id}」` };
    }

    discardCheapRaidLoot(maxTier = 2) {
      if (!this.cargo) return { ok: false, count: 0, msg: '货舱不可用' };
      const cheap = this.cargo.items.filter((it) => it.kind === 'good' && G.getItemTier(it.id).id <= maxTier);
      if (cheap.length === 0) return { ok: false, count: 0, msg: '货舱内没有可丢弃的低阶白/绿货品' };
      for (const it of cheap) this.cargo.removeItem(it.uid);
      this._recalcPlayerStats(false);
      this.sound.playSplash();
      if (this.mode === 'raid' && this.player) {
        const sx = this.player.x + 36, sy = this.player.y + 18;
        if (this.vfx) this.vfx.spawn('fx_water_splash', sx, sy, { scale: 0.85, layer: 'top' });
        this.spawnRipple(sx, sy, 46, '#7de0dc');
        this.addFloatText(sx, sy - 22, `🌊 抛弃 ${cheap.length} 件白绿低价货`, '#93c5fd', 1.0);
      }
      return { ok: true, count: cheap.length, msg: `已将 ${cheap.length} 件低阶白/绿货品抛弃入海，腾出货舱空位！` };
    }

    // ==================== 母港仓库/货舱/保险箱直接开启「满载藏宝箱」(good_chest)！ ====================
    countHarborChests() {
      const grids = [...(this.stashFloors || []), this.cargo, this.safeBox].filter(Boolean);
      let cnt = 0;
      for (const gr of grids) {
        for (const it of gr.items) if (it.id === 'good_chest') cnt++;
      }
      return cnt;
    }

    openTreasureChest(gridKey, uid) {
      if (this.mode !== 'harbor') return { ok: false, msg: '请返回母港仓库后再开启藏宝箱！' };
      const gr = this.getGridByKey(gridKey);
      if (!gr) return { ok: false, msg: '无效容器' };
      const chest = gr.items.find((x) => x.uid === uid && x.id === 'good_chest');
      if (!chest) return { ok: false, msg: '未找到该藏宝箱' };

      const hb = this.getHideoutBonuses();
      const bonusMult = 1 + (hb.sellBonus || 0);
      const goldGain = Math.round((180000 + Math.floor(Math.random() * 80000)) * bonusMult);
      gr.removeItem(uid);
      this.gold += goldGain;

      // 爆出 1 件惊喜随机珍宝或穿甲火药（严格遵循 1% 大红 / 10% 小金爆率！），直接放入腾出的空位或任意仓库层！
      const roll = Math.random();
      let bonusId = null;
      let bonusQty = 0;
      if (roll < 0.01) {
        bonusId = 'good_ocean_tear';
      } else if (roll < 0.11) {
        const golds = ['good_mermaid_tear', 'good_dragonscale', 'good_chalice', 'good_whale_crystal', 'good_phoenix_feather'];
        bonusId = golds[Math.floor(Math.random() * golds.length)];
      } else if (roll < 0.50) {
        bonusId = Math.random() < 0.40 ? 'ammo_t4' : 'ammo_t3';
        bonusQty = 20;
      } else {
        const epics = ['good_pearl', 'good_cat_idol', 'good_siren_harp'];
        bonusId = epics[Math.floor(Math.random() * epics.length)];
      }

      let bonusPlaced = null;
      let extraGold = 0;
      if (bonusId) {
        if (bonusQty > 0) {
          const got = gr.addAmmo(bonusId, bonusQty) || this.addAmmoToAnyStash(bonusId, bonusQty);
          if (got > 0) bonusPlaced = { id: bonusId, qty: got, baseW: 1, baseH: 1, kind: 'ammo' };
          else extraGold = 500;
        } else {
          const added = gr.addItem(bonusId, { originPort: 'harbor_chest', originX: 760, originY: 1620, buyPrice: 0 })
            || this.addItemToAnyStash(bonusId, { originPort: 'harbor_chest', originX: 760, originY: 1620, buyPrice: 0 });
          if (added) bonusPlaced = added;
          else extraGold = 800;
        }
      }
      if (extraGold > 0) this.gold += extraGold;

      this.economy.recordEvent('open_chest', 1);
      this.economy.recordEvent('gold', this.gold);
      this._recalcPlayerStats(false);
      this.sound.playHorn(true);
      this.sound.playCoin(4);
      this.sound.playFireworks();
      const bMeta = bonusPlaced ? this.assets.getItemMeta(bonusPlaced.id) : null;
      const bTier = bonusPlaced ? G.getItemTier(bonusPlaced.id) : null;
      const bonusNote = bonusPlaced
        ? ` + 惊喜爆出【${bTier.name}】「${bMeta ? bMeta.name : bonusPlaced.id}${bonusPlaced.qty ? `×${bonusPlaced.qty}` : ''}」`
        : (extraGold > 0 ? `（仓库满，额外折算 +${G.formatGold(extraGold)}）` : '');
      this.logVoyage(`开启「满载藏宝箱」获 +${G.formatGold(goldGain + extraGold)}${bonusNote}`);
      this.saveGame();
      return {
        ok: true,
        gold: goldGain + extraGold,
        bonusItem: bonusPlaced,
        bonusTier: bTier,
        msg: `🎁 开启藏宝箱！爆出 +${G.formatGold(goldGain + extraGold)}${bonusNote}！`,
      };
    }

    openAllHarborChests() {
      if (this.mode !== 'harbor') return { ok: false, count: 0, totalGold: 0, msg: '仅可在母港开启藏宝箱' };
      const keys = [];
      (this.stashFloors || []).forEach((_, idx) => keys.push(`stash_${idx}`));
      keys.push('cargo', 'safe');
      let count = 0;
      let totalGold = 0;
      let bestBonus = null;
      let bestTier = null;
      for (const k of keys) {
        const gr = this.getGridByKey(k);
        if (!gr) continue;
        const chestUids = gr.items.filter((i) => i.id === 'good_chest').map((i) => i.uid);
        for (const uid of chestUids) {
          const r = this.openTreasureChest(k, uid);
          if (r.ok) {
            count++;
            totalGold += r.gold;
            if (r.bonusTier && (!bestTier || r.bonusTier.id > bestTier.id)) {
              bestTier = r.bonusTier;
              bestBonus = r.bonusItem;
            }
          }
        }
      }
      if (count === 0) return { ok: false, count: 0, totalGold: 0, msg: '当前仓库与船舱没有可开启的藏宝箱' };
      return {
        ok: true,
        count,
        totalGold,
        bestBonus,
        bestTier,
        msg: `🎁 一键开启 ${count} 只藏宝箱，狂揽 +${G.formatGold(totalGold)} 及 ${count} 件随机惊喜珍宝！`,
      };
    }

    getHarborItemSellValue(it, ev = null) {
      if (!it) return 0;
      if (it.kind === 'good') {
        const value = this.getSellPriceAdjusted(it, 'port_sunhaven', ev || this.getCombinedEval());
        // 工坊盲盒奖品在母港直接回收时，含全部加成的到手价仍须低于制造成本。
        if (it.originPort === 'harbor_workshop' && it.buyPrice > 0) return Math.min(value, it.buyPrice - 1);
        return value;
      }
      if (it.kind === 'module') return Math.round((G.MODULES_DATA[it.id]?.price || 120) * 0.65);
      if (it.kind === 'ammo') {
        const ad = G.AMMO_TYPES[it.id];
        return Math.max(1, Math.round((ad ? ad.unitPrice : 2) * (it.qty || 1) * 0.55));
      }
      if (it.kind === 'kit') {
        const kt = G.REPAIR_KITS && G.REPAIR_KITS[it.id];
        const ratio = kt ? Math.max(0.1, (it.hpLeft || kt.maxHp) / kt.maxHp) : 1;
        return Math.max(20, Math.round((kt ? kt.price : 200) * 0.55 * ratio));
      }
      if (it.kind === 'pack') {
        const pk = (G.CARGO_PACKS || []).find((p) => p.id === it.id);
        return Math.round((pk ? pk.price : 100) * 0.6);
      }
      if (it.kind === 'rig') {
        const rg = (G.ARMORY_RIGS || []).find((r) => r.id === it.id);
        return Math.round((rg ? rg.price : 120) * 0.6);
      }
      return 50;
    }

    sellHarborItem(gridKey, uid) {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港卖出物品！' };
      const gr = this.getGridByKey(gridKey);
      if (!gr) return { ok: false, msg: '无效容器' };
      const it = gr.items.find((x) => x.uid === uid);
      if (!it) return { ok: false, msg: '未找到物品' };
      const val = this.getHarborItemSellValue(it);
      gr.removeItem(uid);
      this.gold += val;
      if (it.kind === 'good') this.economy.onPlayerSell('port_sunhaven', it.id, val);
      this._recalcPlayerStats(false);
      this.sound.playCoin(val >= 800 ? 4 : 2);
      this.saveGame();
      const meta = this.assets.getItemMeta(it.id);
      return { ok: true, payout: val, msg: `售出「${meta ? meta.name : it.id}」+${G.formatGold(val)}` };
    }

    sellAllHarborGoods(gridKey = 'cargo') {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港一键变现！' };
      const grids = gridKey === 'stash_all' ? (this.stashFloors || []) : [this.getGridByKey(gridKey)].filter(Boolean);
      if (grids.length === 0) return { ok: false, msg: '无效容器' };
      const ev = this.getCombinedEval();
      let count = 0;
      let total = 0;
      for (const gr of grids) {
        const targets = gr.items.filter((x) => x.kind === 'good' && x.id !== 'good_chest' && x.id !== FILTER_ID);
        for (const it of targets) {
          const val = this.getHarborItemSellValue(it, ev);
          total += val;
          count++;
          gr.removeItem(it.uid);
          this.economy.onPlayerSell('port_sunhaven', it.id, val);
        }
      }
      if (count === 0) return { ok: false, msg: '没有可卖出的战利品货物' };
      this.gold += total;
      this.economy.recordEvent('gold', this.gold);
      this._recalcPlayerStats(false);
      this.sound.playCoin(4);
      this.saveGame();
      return { ok: true, count, total, msg: `一键售出 ${count} 件战利品，入账 +${G.formatGold(total)}！` };
    }

    stashAllRaidLoot() {
      if (this.mode !== 'harbor') return { ok: false, msg: '仅可在母港入库' };
      let moved = 0;
      for (const gr of [this.cargo, this.safeBox]) {
        if (!gr) continue;
        const goods = gr.items.filter((x) => x.kind === 'good');
        for (const it of goods) {
          gr.removeItem(it.uid);
          if (this.placeItemInAnyStash(it)) moved++;
          else gr.placeAuto(it);
        }
      }
      if (moved === 0) return { ok: false, msg: '没有可转存的战利品（或全部 4 层仓库均已满）' };
      this.sound.playSnap(true);
      this.saveGame();
      return { ok: true, moved, msg: `已将 ${moved} 件战利品存入母港分层仓库！` };
    }

    // ==================== 四角部署：离线与共享海域复用安全外港出生规则 ====================
    _placeRaidShip(spawnCity, spawnSec) {
      const spawnAng = Math.random() * Math.PI * 2;
      const distOut = (spawnCity.islandRadius || 120) + 125;
      this.player.x = clamp(spawnCity.x + Math.cos(spawnAng) * distOut, spawnSec.x0 + 200, spawnSec.x1 - 200);
      this.player.y = clamp(spawnCity.y + Math.sin(spawnAng) * distOut, spawnSec.y0 + 200, spawnSec.y1 - 200);
      this._resolveObstacles(this.player, 42);
      // 推开紧贴出生点的敌舰，确保开局安全缓冲空间
      for (const e of this.enemies) {
        if (dist(e.x, e.y, this.player.x, this.player.y) < 380) {
          const pa = Math.atan2(e.y - this.player.y, e.x - this.player.x);
          e.x = clamp(this.player.x + Math.cos(pa) * 440, spawnSec.x0 + 180, spawnSec.x1 - 180);
          e.y = clamp(this.player.y + Math.sin(pa) * 440, spawnSec.y0 + 180, spawnSec.y1 - 180);
        }
      }
      this.player.vx = 0; this.player.vy = 0;
      this.player.angle = spawnAng;
      this.player.invuln = 2;
      this.cam.x = this.player.x;
      this.cam.y = this.player.y;
      this.raidCityName = spawnCity.name;
      this.revealChartAt(this.player.x, this.player.y, 760);
    }

    applyAssignedSector(num) {
      if (!G.SPAWN_SECTOR_NUMS.includes(num) || (this.raidStats && num === this.raidStats.startSector)) return;
      const city = this.islands.find(i => i.dockRadius > 0 && G.getSectorAt(i.x, i.y).num === num);
      if (!city) return;
      if (this.raidStats) this.raidStats.startSector = num;
      this._placeRaidShip(city, G.SECTOR_BY_NUM[num]);
      if (!this.mpConnected) {
        for (const isle of this.lootIslands) {
          if (!isle.crateId && dist(isle.x, isle.y, this.player.x, this.player.y) < 170) {
            Object.assign(isle, this._openSeaPoint(G.getSectorByNum(num)));
          }
        }
      }
      this.logVoyage(`共享海域部署至 [${num}号出生角]「${city.name}」`);
    }

    deployToSea() { return this.deployToRaid(); }

    deployToRaid() {
      if (this.mode === 'raid') return { ok: false, msg: '已在战区航行中！' };
      if (this.mpEnabled && !this.net.enabled) return { ok: false, msg: '老师已暂停共享海域' };
      if (!this.getActiveShipInstance()) {
        return { ok: false, msg: '出航前必须在造船厂指派 1 艘出航战船！可前往「军需市集 → 制式卷」兑换整备套，或购置战船。' };
      }
      if (!this.equippedRigId) {
        return { ok: false, msg: '出航前必须装备武装舱（装备区）！可前往「军需市集 → 制式卷」兑换整备套，或购置装备舱。' };
      }
      if (!this.equippedPackId) {
        return { ok: false, msg: '出航前必须装备货舱背包！可前往「军需市集 → 制式卷」兑换整备套，或购置货舱背包。' };
      }
      const ev = this.getCombinedEval();
      const weapons = ev.stats.weapons || [];
      const ammoCount = this.getAmmoCounts(false).total;
      const cities = this.islands.filter((i) => i.dockRadius > 0);
      // 九宫格硬性出生规则：全部出生位严格限定在 1 / 7 / 3 / 9 四个斜角区块（仅 1~2 级船！）
      const spawnCities = cities.filter((i) => {
        const sec = G.getSectorAt(i.x, i.y);
        return sec && sec.isSpawnSector;
      });
      const spawnCity = spawnCities[Math.floor(Math.random() * spawnCities.length)] || cities[0] || this.islands[0];

      this.laserBeams = [];
      this.projectiles = [];
      this.weaponCooldowns = {};
      this.repairChannel = null;
      this.mines = [];
      this.smokes = [];
      this.particles = [];
      this.ripples = [];
      this.lightningArcs = [];
      this.telegraphs = [];
      this.floatTexts = [];
      this.lootIslands = [];
      this.lootCleanupTimer = 0;
      this.loots = [];
      this.wreckCrates = [];
      this.activeCrateId = null;
      this.dockedPort = null;
      this.paused = false;
      this.extraction = { active: false, buoy: null, progress: 0, duration: 8.0 };
      this.waypoint = null;
      this.autoPilot = false;
      this.enemies = [];
      this.bosses = [];
      this._spawnInitialEcosystem();

      // 为全部资源海城外港刷新对应区块阶位的「城市补给残骸箱」与实装武器城防守卫舰！
      for (const city of cities) {
        const sec = G.getSectorAt(city.x, city.y);
        const zDanger = sec ? sec.danger : 0;
        const ang = ((city.x + city.y) % 628) / 100;
        const cx = clamp(city.x + Math.cos(ang) * (city.islandRadius + 95), sec.x0 + 180, sec.x1 - 180);
        const cy = clamp(city.y + Math.sin(ang) * (city.islandRadius + 95), sec.y0 + 180, sec.y1 - 180);
        const crateGrade = sec.isCore ? 'boss' : (zDanger >= 2 ? 'elite' : 'std');
        const guardRole = sec.isCore ? 'ghost' : (zDanger >= 2 ? 'ironclad' : 'pirate');
        this.spawnWreckCrate(cx, cy, {
          grade: crateGrade,
          danger: zDanger,
          name: `${city.name}·外港补给箱`,
          enemyRole: guardRole,
        });
        if (city.id !== spawnCity.id && this.enemies.length < 26) {
          const gx = clamp(cx + 130, sec.x0 + 180, sec.x1 - 180);
          const gy = clamp(cy + 85, sec.y0 + 180, sec.y1 - 180);
          const guard = this._spawnShipForSector(sec.num, { x: gx, y: gy, forceHostile: true });
          guard.name = `${city.name.slice(0, 4)}守备舰`;
          this._resolveObstacles(guard, guard.radius + 14);
        }
      }

      const spawnSec = G.getSectorAt(spawnCity.x, spawnCity.y);
      this.raidPlayerKills = 0;
      this.raidStats = {
        startAt: Date.now(), startSector: spawnSec.num,
        startUids: new Set([this.cargo, this.armory, this.safeBox].flatMap(g => [...g.items, ...g.holding].map(it => it.uid))),
        shipsSunk: 0, playersSunk: 0, cratesSearched: 0, searched: new Set(),
        lastAttackerId: '', lastAttackerName: '',
      };
      this._placeRaidShip(spawnCity, spawnSec);
      this._generateLootIslands();
      this.player.smokeCd = 0;
      this.player.burnTimer = 0;
      this.player.slowTimer = 0;
      this.player.combatTimer = 0;
      this._recalcPlayerStats(true);
      this.mode = 'raid';
      this.inGame = true;
      this.net?.deploy();
      this.sound.playHorn(true);
      this.vfx.spawn('fx_tailwind_burst', this.player.x, this.player.y, { scale: 1.35, layer: 'top' });

      const warnParts = [];
      if (weapons.length === 0) warnParts.push('未装火炮');
      if (ammoCount <= 0) warnParts.push('未带火药');
      this.logVoyage(`部署至 [${spawnSec.num}号出生角]「${spawnCity.name}」海域出航`);
      this.saveGame();
      return {
        ok: true,
        city: spawnCity,
        sector: spawnSec,
        msg: warnParts.join('、'),
      };
    }

    getCombinedEval() {
      return G.CargoGrid.mergeEvaluations(
        this.cargo.evaluate(),
        this.armory ? this.armory.evaluate() : null,
        this.safeBox ? this.safeBox.evaluate() : null
      );
    }

    getTotalLootWorth() {
      const ev = this.getCombinedEval();
      let sum = 0;
      for (const it of [...this.cargo.items, ...(this.safeBox ? this.safeBox.items : [])]) {
        if (it.kind === 'good') sum += this.economy.getSellPrice(it, 'port_sunhaven', ev);
      }
      return sum;
    }

    addSmartItem(itemId, extra = {}) {
      const kind = G.CargoGrid.resolveKind(itemId);
      if (kind === 'ammo') {
        const added = this.cargo.addAmmo(itemId, extra.qty || 30);
        return added > 0 ? { id: itemId, qty: added } : null;
      }
      const targetGrid = kind === 'good' ? this.cargo : (kind === 'module' ? this.armory : this.stash);
      return targetGrid ? targetGrid.addItem(itemId, extra) : null;
    }

    _harborGrids() {
      return [...this.stashFloors, this.cargo, this.safeBox].filter(Boolean);
    }

    countHarborItem(itemId) {
      let count = 0;
      for (const grid of this._harborGrids()) {
        for (const it of [...grid.items, ...grid.holding]) if (it.id === itemId) count += it.qty || 1;
      }
      return count;
    }

    consumeHarborItem(itemId, qty) {
      if (!Number.isInteger(qty) || qty < 1 || this.countHarborItem(itemId) < qty) return false;
      for (const grid of this._harborGrids()) {
        for (const it of [...grid.items, ...grid.holding]) {
          if (it.id !== itemId) continue;
          const amount = it.qty || 1;
          if (amount <= qty) grid.removeItem(it.uid);
          else { it.qty -= qty; grid.invalidate(); }
          qty -= Math.min(amount, qty);
          if (!qty) return true;
        }
      }
      return false;
    }

    upgradeHideout(facId) {
      const fac = (G.HARBOR_FACILITIES || G.HIDEOUT_FACILITIES || []).find((f) => f.id === facId);
      if (!fac) return { ok: false, msg: '无效港口设施' };
      const curLv = Number(this.hideout[facId]) || 0;
      if (curLv >= fac.levels.length) return { ok: false, msg: `「${fac.name}」已升至满级！` };
      const next = fac.levels[curLv];
      const reqItem = next.reqItem || null;
      const reqQty = next.reqQty || (reqItem ? 1 : 0);
      if (reqItem) {
        const have = this.countHarborItem(reqItem);
        if (have < reqQty) {
          const meta = this.assets.getItemMeta(reqItem);
          const tier = G.getItemTier(reqItem);
          const missingFilter = reqItem === FILTER_ID;
          const material = `「${meta.name}」×${reqQty}（当前持有 ${have} 个）！`;
          return {
            ok: false, missingMaterial: true, missingFilter, missingItemId: reqItem, need: reqQty, have,
            msg: missingFilter
              ? `升至满级需要${material}仅可在 [5] 核心区击败 Boss 或搜索核心区无人岛获得，无法购买！`
              : `升级 Lv.${next.lv} 需要【${tier.short}】${material}可出海搜刮小岛/残骸或在港口购得！`,
          };
        }
      }
      if (this.gold < next.cost) return { ok: false, msg: `金币不足，升级至 Lv.${next.lv} 还差 ${(next.cost - this.gold).toLocaleString()} G！` };
      this.gold -= next.cost;
      if (reqItem) this.consumeHarborItem(reqItem, reqQty);
      this.hideout[facId] = next.lv;
      this.syncGridCapacities();
      this._recalcPlayerStats(false);
      this.sound.playHorn(true);
      this.sound.playFireworks();
      this.logVoyage(`港口设施「${fac.name}」升至 Lv.${next.lv}`);
      this.saveGame();
      return { ok: true, level: next.lv, msg: `「${fac.name}」已升至 Lv.${next.lv}：${next.label}` };
    }

    craftWorkshopRecipe(recipeId) {
      const rec = (G.WORKSHOP_RECIPES || []).find((r) => r.id === recipeId);
      if (!rec) return { ok: false, msg: '无效制造配方' };
      const wsLv = Number(this.hideout.workshop) || 0;
      if (wsLv < rec.reqLv) return { ok: false, msg: `需先将「军需工坊」升至 Lv.${rec.reqLv} 解锁！` };
      if (this.gold < rec.cost) return { ok: false, msg: `金币不足，制造需要 ${rec.cost} G！` };

      if (rec.kind === 'module' || rec.kind === 'ammo') {
        if (rec.kind === 'module') {
          if (!this.addItemToAnyStash(rec.itemId)) return { ok: false, msg: '母港仓库需腾出 3×2 空位！' };
        } else {
          // 先确认能存下整批，避免仓库满时只制造部分弹药。
          const maxStack = G.AMMO_TYPES[rec.itemId].maxStack;
          const grids = [...this._orderedStashFloors(), this.cargo].filter(Boolean);
          const room = grids.reduce((sum, grid) => sum + (grid.findSpot(1, 1) ? maxStack : 0)
            + grid.items.reduce((n, it) => n + (it.id === rec.itemId ? maxStack - it.qty : 0), 0), 0);
          if (room < rec.qty) return { ok: false, msg: '母港仓库与货舱均已满，请先腾出 1 格空位！' };
          const left = rec.qty - this.addAmmoToAnyStash(rec.itemId, rec.qty);
          if (left) this.cargo.addAmmo(rec.itemId, left);
        }
        this.gold -= rec.cost;
        const tier = G.getItemTier(rec.itemId).id;
        if (tier >= 6) {
          this.sound.playTierReveal(tier);
          this.vfx.spawn('fx_crit_burst', this.player.x, this.player.y, { scale: 1.4, layer: 'top' });
        } else this.sound.playSnap(true);
        this.saveGame();
        return { ok: true, itemId: rec.itemId, msg: `工坊精造完成！${rec.name} 已入库！` };
      }
      if (rec.kind === 'mystery') {
        const r = Math.random();
        let pick = 'good_pearl';
        if (r < 0.01) {
          const reds = ['good_ocean_tear', ...RED_2X3_POOL];
          pick = reds[Math.floor(Math.random() * reds.length)];
        } else if (r < 0.11) {
          const golds = ['good_mermaid_tear', 'good_dragonscale', 'good_chalice', 'good_whale_crystal', 'good_phoenix_feather', 'good_relic'];
          pick = golds[Math.floor(Math.random() * golds.length)];
        } else if (r < 0.55) {
          const purples = ['good_pearl', 'good_contraband', 'good_cat_idol', 'good_siren_harp'];
          pick = purples[Math.floor(Math.random() * purples.length)];
        } else {
          const blues = ['good_ambergris', 'good_ambrosia', 'good_star_chart', 'good_goldbar'];
          pick = blues[Math.floor(Math.random() * blues.length)];
        }
        const added = this.addItemToAnyStash(pick, { originPort: 'harbor_workshop', originX: 760, originY: 1620, buyPrice: rec.cost })
          || (this.cargo && this.cargo.addItem(pick, { originPort: 'harbor_workshop', originX: 760, originY: 1620, buyPrice: rec.cost }));
        if (!added) return { ok: false, msg: '母港仓库空间放不下这件大货（大红需 2×3 空位）！请先卖出部分藏品！' };
        this.gold -= rec.cost;
        this.mysteryCratesOpened++;
        this._recalcPlayerStats(false);
        const tier = G.getItemTier(pick);
        this.sound.playTierReveal(tier.id);
        const m = this.assets.getItemMeta(pick);
        this.saveGame();
        return { ok: true, itemId: pick, msg: `绝密盲盒出货！开出【${tier.name}】「${m ? m.name : pick}」已存入母港仓库！` };
      }
      return { ok: false, msg: '未知配方' };
    }

    // ==================== 成长曲线分海域 AI 武器与弹药配装表（前期白/绿/蓝，高危区紫/金/红！） ====================
    _rollShipCombatLoadout(role, danger = 1) {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      if (role === 'merchant') {
        if (danger <= 1) {
          return {
            weapons: [pick(['mod_swivel', 'mod_musket_rack'])],
            mods: [pick(['mod_sail', 'mod_compass', 'mod_repair'])],
            ammoId: 'ammo_t1',
            ammoQty: 30,
          };
        }
        return {
          weapons: [pick(['mod_culverin', 'mod_chain_shot']), 'mod_swivel'],
          mods: [pick(['mod_sail', 'mod_armor'])],
          ammoId: 'ammo_t2',
          ammoQty: 34,
        };
      }
      if (role === 'raider') {
        if (danger <= 1) {
          return {
            weapons: ['mod_musket_rack', pick(['mod_chain_shot', 'mod_swivel'])],
            mods: ['mod_sail'],
            ammoId: danger === 0 ? 'ammo_t1' : 'ammo_t2',
            ammoQty: 30,
          };
        }
        if (danger === 2) {
          return {
            weapons: ['mod_harpoon', pick(['mod_scatter', 'mod_carronade'])],
            mods: ['mod_sail'],
            ammoId: 'ammo_t3',
            ammoQty: 32,
          };
        }
        return {
          weapons: ['mod_harpoon', pick(['mod_twin_brass', 'mod_flamethrower'])],
          mods: [pick(['mod_sail', 'mod_spyglass'])],
          ammoId: 'ammo_t4',
          ammoQty: 32,
        };
      }
      if (role === 'ironclad') {
        if (danger <= 2) {
          return {
            weapons: [pick(['mod_carronade', 'mod_twin_brass']), pick(['mod_cannon', 'mod_scatter'])],
            mods: ['mod_armor', 'mod_powder'],
            ammoId: danger <= 1 ? 'ammo_t2' : 'ammo_t3',
            ammoQty: 36,
          };
        }
        return {
          weapons: [pick(['mod_mortar', 'mod_freezer']), pick(['mod_carronade', 'mod_twin_brass'])],
          mods: ['mod_armor', 'mod_powder'],
          ammoId: 'ammo_t4',
          ammoQty: 36,
        };
      }
      if (role === 'ghost') {
        if (danger <= 2) {
          return {
            weapons: [pick(['mod_flamethrower', 'mod_freezer']), pick(['mod_mortar', 'mod_twin_brass'])],
            mods: [pick(['mod_bell', 'mod_spyglass'])],
            ammoId: 'ammo_t4',
            ammoQty: 32,
          };
        }
        const topW = Math.random() < 0.55 ? pick(['mod_soul_cannon', 'mod_trident']) : pick(['mod_flamethrower', 'mod_mortar']);
        const subW = pick(['mod_mortar', 'mod_freezer', 'mod_flamethrower']);
        const topU = pick(['mod_aegis_shield', 'mod_overclock_turbine', 'mod_spyglass', 'mod_bell']);
        const ammoId = Math.random() < 0.30 ? 'ammo_t6' : 'ammo_t5';
        return {
          weapons: [topW, subW],
          mods: [topU],
          ammoId,
          ammoQty: ammoId === 'ammo_t6' ? 18 : 28,
        };
      }
      // pirate (分海域白/绿/蓝严格递增，杜绝前期出现金/红武器！)
      if (danger === 0) {
        return {
          weapons: [pick(['mod_swivel', 'mod_musket_rack']), 'mod_swivel'],
          mods: [pick(['mod_repair', 'mod_lantern'])],
          ammoId: 'ammo_t1',
          ammoQty: 28,
        };
      }
      if (danger === 1) {
        return {
          weapons: [pick(['mod_culverin', 'mod_chain_shot', 'mod_cannon']), pick(['mod_swivel', 'mod_musket_rack'])],
          mods: [pick(['mod_powder', 'mod_repair'])],
          ammoId: Math.random() < 0.6 ? 'ammo_t2' : 'ammo_t1',
          ammoQty: 30,
        };
      }
      if (danger === 2) {
        return {
          weapons: [pick(['mod_carronade', 'mod_scatter', 'mod_twin_brass']), pick(['mod_cannon', 'mod_chain_shot'])],
          mods: [pick(['mod_powder', 'mod_armor'])],
          ammoId: Math.random() < 0.6 ? 'ammo_t3' : 'ammo_t2',
          ammoQty: 34,
        };
      }
      return {
        weapons: [pick(['mod_carronade', 'mod_twin_brass']), pick(['mod_flamethrower', 'mod_freezer', 'mod_scatter'])],
        mods: ['mod_powder'],
        ammoId: Math.random() < 0.45 ? 'ammo_t4' : 'ammo_t3',
        ammoQty: 34,
      };
    }

    // ==================== 三角洲同款：海面可搜索残骸箱（双舱：敌船武器库 + 敌船货舱！） ====================
    _rollEnemyArmoryLoadout(grade, enemyRole = null, forcedLoadout = null, danger = 1) {
      if (forcedLoadout && forcedLoadout.modules) return forcedLoadout;
      if (grade === 'boss') {
        const epicW = ['mod_soul_cannon', 'mod_trident', 'mod_flamethrower', 'mod_mortar'][Math.floor(Math.random() * 4)];
        const epicU = ['mod_aegis_shield', 'mod_overclock_turbine', 'mod_spyglass', 'mod_bell'][Math.floor(Math.random() * 4)];
        return {
          modules: [epicW, epicU],
          ammo: [{ id: 'ammo_t6', qty: 18 }, { id: 'ammo_t5', qty: 24 }],
        };
      }
      const role = enemyRole || (grade === 'elite' ? 'ironclad' : 'pirate');
      const rolled = this._rollShipCombatLoadout(role, danger);
      return {
        modules: [...rolled.weapons, ...rolled.mods],
        ammo: [{ id: rolled.ammoId, qty: rolled.ammoQty }],
      };
    }

    // 残骸每格独立抽取，箱子品质只改变抽取次数与紫及以下分布。
    _rollDeltaCrateItems(grade, luckBonus = 0, forcedItems = [], danger = G.getSectorAt(this.player.x, this.player.y).danger,
      redRate = danger >= 3 ? 0.10 : 0.05, isCore = redRate === 0.10, { isIslandLoot = false, isBossDrop = false } = {}) {
      const goldRate = isCore ? 0.18 : 0.12;
      const pools = {
        1: ['good_coffee', 'good_spice', 'good_rum', 'good_ice'],
        2: ['good_tuna', 'good_silk', 'good_porcelain'],
        3: ['good_ambergris', 'good_ambrosia', 'good_star_chart', 'good_goldbar'],
        4: ['good_pearl', 'good_contraband', 'good_cat_idol', 'good_siren_harp'],
        5: ['good_mermaid_tear', 'good_dragonscale', 'good_chalice', 'good_whale_crystal', 'good_phoenix_feather', 'good_relic'],
        6: ['good_ocean_tear', ...RED_2X3_POOL],
      };
      const pickFrom = (t) => pools[t][Math.floor(Math.random() * pools[t].length)];
      const ids = forcedItems.filter(id => id !== FILTER_ID &&
        (!isIslandLoot || isCore || G.getItemTier(id).id !== 6 || RED_2X3_POOL.includes(id)));

      const rollOne = () => {
        const r = Math.random();
        if (r < redRate) {
          if (isIslandLoot) {
            if (isCore) {
              const roll = Math.random();
              if (roll < 0.38) return FILTER_ID;
              if (roll < 0.50) return 'good_ocean_tear';
            }
            return RED_2X3_POOL[Math.floor(Math.random() * RED_2X3_POOL.length)];
          }
          if (isCore && isBossDrop && Math.random() < 0.40) return FILTER_ID;
          return Math.random() < 0.20 ? 'good_ocean_tear' : pickFrom(6);
        }
        if (r < redRate + goldRate) return pickFrom(5);
        if (grade === 'boss') {
          if (r < 0.62) return pickFrom(4);
          return pickFrom(3);
        }
        if (grade === 'elite') {
          if (r < 0.48) return pickFrom(4);
          if (r < 0.84) return pickFrom(3);
          return pickFrom(2);
        }
        if (danger <= 1) {
          if (r < 0.22) return pickFrom(4);
          if (r < 0.50) return pickFrom(3);
          if (r < 0.78) return pickFrom(2);
          return pickFrom(1);
        }
        if (r < 0.36) return pickFrom(4);
        if (r < 0.68) return pickFrom(3);
        if (r < 0.88) return pickFrom(2);
        return pickFrom(1);
      };

      const targetCount = grade === 'boss' ? 6 : (grade === 'elite' ? 5 : 4);
      while (ids.length < targetCount) ids.push(rollOne());
      if (isCore && isBossDrop && !isIslandLoot && !ids.includes(FILTER_ID) && Math.random() < 0.55) ids.push(FILTER_ID);
      return ids;
    }

    spawnWreckCrate(x, y, opts = {}) {
      const grade = opts.grade || 'std';
      const sector = G.getSectorAt(x, y);
      const danger = opts.danger ?? sector.danger;
      const isCore = !!sector.isCore;
      const redRate = opts.redRate ?? (isCore ? 0.10 : 0.05);
      const cols = grade === 'boss' ? 7 : 6;
      const rows = grade === 'boss' ? 6 : (grade === 'elite' ? 5 : 4);
      const hb = this.getHideoutBonuses();
      const speedFactor = 1 + hb.searchSpeed;

      // 1. 敌船货舱（按海域危险度分层产出，前期白/绿/蓝，高危区紫/小金/大红！）
      const itemIds = this._rollDeltaCrateItems(grade, hb.luckBonus, opts.forcedItems || [], danger, redRate, isCore, {
        isIslandLoot: !!opts.isIslandLoot, isBossDrop: !!opts.isBossDrop,
      });
      const layout = new G.CargoGrid(cols, rows, 'good');
      if (Math.random() < 0.42) {
        const kitId = grade === 'boss' ? (Math.random() < 0.25 ? 'kit_t5' : 'kit_t4')
          : grade === 'elite' ? (Math.random() < 0.35 ? 'kit_t4' : 'kit_t3')
          : danger >= 2 ? 'kit_t3' : 'kit_t2';
        itemIds.push(kitId);
      }
      itemIds.sort((a, b) => {
        const ma = this.assets.getItemMeta(a), mb = this.assets.getItemMeta(b);
        const sa = ma ? ma.size[0] * ma.size[1] : 1;
        const sb = mb ? mb.size[0] * mb.size[1] : 1;
        return sb - sa;
      });
      for (const gid of itemIds) {
        if (!G.GOODS_DATA[gid] && !(G.REPAIR_KITS && G.REPAIR_KITS[gid])) continue;
        const it = layout.makeItem(gid, { originPort: 'wreck_crate', originX: x, originY: y, buyPrice: 0 });
        // 多个大件同箱时扩行，避免摆不下的高阶货物被静默丢弃。
        if (!layout.placeAuto(it)) {
          layout.rows += it.baseH;
          layout.placeAuto(it);
        }
        const tier = G.getItemTier(gid);
        it.tier = tier.id;
        it.revealed = false;
        it.searchProg = 0;
        it.searchDur = Math.max(0.24, Number((tier.searchSec / speedFactor).toFixed(2)));
      }

      // 2. 敌船武器库（扩至 6×4 / 7×4 适配大格武器，并留出空间让玩家反向存入物资！）
      const armoryCols = (grade === 'boss' || grade === 'elite') ? 7 : 6;
      const armoryRows = 4;
      const armoryLayout = new G.CargoGrid(armoryCols, armoryRows, 'any');
      const loadout = opts.isIslandLoot ? this._rollIslandSupplies(isCore)
        : this._rollEnemyArmoryLoadout(grade, opts.enemyRole, opts.armoryLoadout, danger);
      const sortedMods = [...(loadout.modules || [])].sort((a, b) => {
        const ma = this.assets.getItemMeta(a), mb = this.assets.getItemMeta(b);
        const sa = ma && ma.size ? ma.size[0] * ma.size[1] : 1;
        const sb = mb && mb.size ? mb.size[0] * mb.size[1] : 1;
        return sb - sa;
      });
      for (const mid of sortedMods) {
        if (!G.MODULES_DATA[mid] || G.MODULES_DATA[mid].craftOnly) continue;
        const it = armoryLayout.addItem(mid, { originPort: 'wreck_armory', originX: x, originY: y, buyPrice: 0 });
        if (!it) continue;
        const tier = G.getItemTier(mid);
        it.tier = tier.id;
        it.revealed = false;
        it.searchProg = 0;
        it.searchDur = Math.max(0.26, Number((tier.searchSec / speedFactor).toFixed(2)));
      }
      for (const am of (loadout.ammo || [])) {
        if (!G.AMMO_TYPES?.[am.id] || G.AMMO_TYPES[am.id].craftOnly) continue;
        const it = armoryLayout.makeItem(am.id, { qty: am.qty || 24 });
        if (!armoryLayout.placeAuto(it)) continue;
        const tier = G.getItemTier(am.id);
        it.tier = tier.id;
        it.revealed = false;
        it.searchProg = 0;
        it.searchDur = Math.max(0.22, Number(((tier.searchSec * 0.85) / speedFactor).toFixed(2)));
      }

      const crate = {
        id: 'wc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        name: opts.name || (grade === 'boss' ? '传奇红金沉船宝库' : (grade === 'elite' ? '精英军械残骸箱' : '海盗战船残骸箱')),
        grade, isCore, redRate,
        isIslandLoot: !!opts.isIslandLoot, islandId: opts.islandId ?? null,
        x: clamp(x, 160, G.WORLD_W - 160),
        y: clamp(y, 160, G.WORLD_H - 160),
        radius: opts.isIslandLoot ? 112 : grade === 'boss' ? 148 : 132,
        cols,
        rows: layout.rows,
        items: layout.items,
        armoryCols,
        armoryRows,
        armoryItems: armoryLayout.items,
        priorityUid: null,
        age: 0,
        life: opts.isIslandLoot ? Infinity : 225,
        phase: Math.random() * 6,
      };
      this.wreckCrates.push(crate);
      if (!opts.skipCap && !crate.isIslandLoot) this._limitWreckCrates();
      return crate;
    }

    _rollIslandSupplies(isCore) {
      const pick = list => list[Math.floor(Math.random() * list.length)];
      const pool = isCore ? ['mod_spyglass', 'mod_bell', 'mod_aegis_shield', 'mod_overclock_turbine']
        : ['mod_sail', 'mod_repair', 'mod_smoke_gen', 'mod_armor', 'mod_powder'];
      return {
        modules: Math.random() < (isCore ? 0.65 : 0.4) ? [pick(pool)] : [],
        ammo: Math.random() < 0.65 ? [{ id: pick(isCore ? ['ammo_t4', 'ammo_t5'] : ['ammo_t2', 'ammo_t3']), qty: 18 }] : [],
      };
    }

    _openSeaPoint(sec, boss = false, rand = null, staticOnly = false) {
      const rng = typeof rand === 'function' ? rand : Math.random;
      const margin = boss ? 420 : 180;
      const clear = (x, y) =>
        this.islands.every(i => dist(x, y, i.x, i.y) >= (staticOnly
          ? Math.max(300, i.islandRadius + 240)
          : Math.max(280, i.islandRadius + (boss ? 280 : 120)))) &&
        this.buoys.every(b => dist(x, y, b.x, b.y) >= (boss ? 560 : 210)) &&
        this.reefs.every(r => dist(x, y, r.x, r.y) >= r.radius + (boss ? 260 : 100)) &&
        this.whirlpools.every(w => dist(x, y, w.x, w.y) >= w.radius + 150) &&
        this.lootIslands.every(i => dist(x, y, i.x, i.y) >= 240) &&
        (staticOnly || (
          this.bosses.every(b => dist(x, y, b.x, b.y) >= 300) &&
          this.wreckCrates.every(c => dist(x, y, c.x, c.y) >= 170) &&
          dist(x, y, this.player.x, this.player.y) >= 170
        ));
      for (let n = 0; n < 100; n++) {
        const x = sec.x0 + margin + rng() * (G.SECTOR_W - margin * 2);
        const y = sec.y0 + margin + rng() * (G.SECTOR_H - margin * 2);
        if (clear(x, y)) return { x, y };
      }
      // 连续随机点被挡时，逐行找空位，保证不会少岛或死循环。
      for (let y = sec.y0 + margin; y <= sec.y1 - margin; y += 100) {
        for (let x = sec.x0 + margin; x <= sec.x1 - margin; x += 100) {
          if (clear(x, y)) return { x, y };
        }
      }
      throw new Error(`海区 ${sec.num} 没有空余海面`);
    }

    _generateLootIslands(seed = null) {
      const useSeeded = seed !== null && seed !== undefined;
      const rand = useSeeded ? makeSeededRand(seed) : Math.random;
      this.lootIslands = [];
      for (const sec of G.SEA_REGIONS) {
        const sprites = sec.isCore ? ['prop_storm_spires', 'prop_sunken_ship_arch', 'prop_skull_totem_flame', 'prop_treasure_vault']
          : sec.num === 8 ? ['prop_ice_floe', 'prop_polar_beacon', 'prop_wreck_hull']
          : ['prop_coral_reef', 'prop_lighthouse_rock', 'prop_sea_shrine', 'prop_wreck_hull', 'prop_jelly_lantern_reef'];
        for (let n = 1; n <= 10; n++) {
          this.lootIslands.push({
            id: `isle_${sec.num}_${n}`, name: `[${sec.num}] 无人岛 ${n}`, sectorNum: sec.num, isCore: sec.isCore,
            ...this._openSeaPoint(sec, false, rand, useSeeded), radius: 52, searchRadius: 112,
            spriteId: sprites[Math.floor(rand() * sprites.length)],
            searched: false, crateId: null, phase: rand() * Math.PI * 2,
          });
        }
      }
    }

    beginCrateSearch(crate) {
      if (crate?.searchRadius) {
        const isle = crate;
        if (isle.searched) return null;
        crate = this.getCrateById(isle.crateId) || (this.mpConnected ? null : this.spawnWreckCrate(isle.x, isle.y, {
          isIslandLoot: true, islandId: isle.id, grade: isle.isCore ? 'boss' : 'std',
          isCore: isle.isCore, redRate: isle.isCore ? 0.10 : 0.05, name: isle.name, skipCap: true,
        }));
        if (!crate) return null;
        isle.crateId = crate.id;
      }
      if (!crate) return null;
      this.activeCrateId = crate.id;
      const stats = this.raidStats;
      if (stats && !stats.searched.has(crate.id)) {
        stats.searched.add(crate.id);
        stats.cratesSearched++;
      }
      this.sound.playCrateOpen ? this.sound.playCrateOpen() : this.sound.playSnap(false);
      return crate;
    }

    upsertSharedCrate(raw) {
      if (!raw?.id) return null;
      const isBoss = raw.grade === 'boss' || raw.isPlayerWreck;
      const radius = raw.isIslandLoot ? 112 : (isBoss ? 148 : 132);
      const cols = isBoss ? 7 : 6;
      const rows = isBoss ? 6 : 5;
      let c = this.getCrateById(raw.id);
      if (!c) {
        c = {
          id: raw.id, name: raw.name || (raw.isIslandLoot ? '无人岛宝箱' : '沉船残骸'), x: raw.x, y: raw.y,
          grade: raw.grade || 'elite', radius, age: 0, life: raw.life || (raw.isIslandLoot ? Infinity : 240),
          isShared: true,
          isPlayerWreck: !!raw.isPlayerWreck, isBossDrop: !!raw.isBossDrop,
          isIslandLoot: !!raw.isIslandLoot, islandId: raw.islandId ?? null,
          ownerName: raw.ownerName, killerName: raw.killerName,
          cols, rows, armoryCols: 7, armoryRows: 4, items: [], armoryItems: [],
          priorityUid: null, phase: Math.random() * 6,
        };
        this.wreckCrates.push(c);
      } else {
        Object.assign(c, {
          name: raw.name ?? c.name, x: raw.x ?? c.x, y: raw.y ?? c.y, grade: raw.grade || c.grade,
          isPlayerWreck: !!raw.isPlayerWreck, isBossDrop: !!raw.isBossDrop,
          isIslandLoot: !!raw.isIslandLoot, islandId: raw.islandId ?? c.islandId ?? null,
          radius,
        });
        c.cols = Math.max(c.cols || cols, cols);
        c.rows = Math.max(c.rows || rows, rows);
      }
      if (c.isIslandLoot && c.islandId) {
        const isle = this.lootIslands.find(i => i.id === c.islandId);
        if (isle) {
          isle.crateId = c.id;
          isle.searched = false;
        }
      }
      const slots = raw.slots || [
        ...(raw.items || []).map(it => ({ ...it, kind: 'loot' })),
        ...(raw.armoryItems || []).map(it => ({ ...it, kind: 'armory' })),
      ];
      const keep = it => slots.some(slot => slot.uid === it.slotUid);
      c.items = c.items.filter(keep);
      c.armoryItems = c.armoryItems.filter(keep);
      for (const slot of slots) this.addSharedSlot(c, slot);
      this.callbacks.onSharedChange?.(c.id);
      return c;
    }

    addSharedSlot(c, slot, put = null) {
      // 服务端字符串槽号只参与协议，拖拽与扫描仍使用本地唯一数字 uid。
      if (!slot.uid || [...c.items, ...c.armoryItems].some(it => it.slotUid === slot.uid)) return;
      if (![G.GOODS_DATA, G.MODULES_DATA, G.AMMO_TYPES, G.REPAIR_KITS].some(table => Object.hasOwn(table, slot.id))) return;
      const kind = G.CargoGrid.resolveKind(slot.id);
      const arm = put ? put.zone === 'armory' : slot.kind === 'armory' ||
        (slot.kind !== 'loot' && (kind === 'module' || kind === 'ammo'));
      const grid = new G.CargoGrid(arm ? c.armoryCols : c.cols, arm ? c.armoryRows : c.rows);
      grid.items = arm ? c.armoryItems : c.items;
      const it = grid.makeItem(slot.id, { qty: slot.qty, originPort: 'wreck_crate', originX: c.x, originY: c.y });
      const tier = G.getItemTier(it.id);
      Object.assign(it, { slotUid: slot.uid, tier: tier.id, revealed: false, searchProg: 0,
        searchDur: tier.searchSec * (kind === 'ammo' ? 0.85 : 1) / (1 + this.getHideoutBonuses().searchSpeed) });
      if (!put || !grid.insertItemAt(it, put.gx, put.gy, put.rotated)) {
        if (!grid.placeAuto(it)) {
          grid.rows += it.baseH;
          grid.placeAuto(it);
          if (arm) c.armoryRows = grid.rows;
          else c.rows = grid.rows;
        }
      }
    }

    removeSharedCrate(id) {
      const removed = this.getCrateById(id);
      if (!removed?.isShared) return;
      this.wreckCrates = this.wreckCrates.filter(c => c.id !== id);
      if (removed.isIslandLoot && removed.islandId) {
        const isle = this.lootIslands.find(i => i.id === removed.islandId);
        if (isle && isle.crateId === id) isle.crateId = null;
      }
      if (this.activeCrateId === id) {
        this.activeCrateId = null;
        this.callbacks.onCrateClosed?.('empty');
      }
    }

    removeSharedSlot(c, slotUid) {
      const it = [...c.items, ...c.armoryItems].find(i => i.slotUid === slotUid);
      if (it) this.removeCrateItem(c.id, it.uid);
    }

    // ==================== 进阶档轻量化分层同步：共享 Boss / AOI AI 船 / 无人岛 ====================
    applySharedSeaInit(d = {}) {
      this.mpConnected = true;
      this.applyAssignedSector(d.assignedSector);
      this.enemies = this.enemies.filter(e => e.isLocalOnly);
      this.bosses = [];
      this.wreckCrates = [];
      if (this.activeCrateId) {
        this.activeCrateId = null;
        this.callbacks.onCrateClosed?.('empty');
      }
      this.projectiles = this.projectiles.filter(p => p.from !== 'enemy');
      this.telegraphs = [];

      this._generateLootIslands(d.seaSeed ?? 1);
      const searched = new Set(d.searchedIslands || []);
      for (const isle of this.lootIslands) {
        if (searched.has(isle.id)) isle.searched = true;
      }
      this.syncSharedBosses(d.bosses || [], true);
      this.syncSharedShips(d.ships || [], [], true);
      for (const c of d.crates || []) this.upsertSharedCrate(c);
      this.logVoyage(`已同步共享海域世界（种子 ${d.seaSeed ?? 1}，4 只世界 Boss 与全服无人岛就绪）`);
    }

    handleSharedPveState(d = {}) {
      this.syncSharedBosses(d.bosses || [], false);
      this.syncSharedShips(d.ships || [], d.removedShips || [], false);
    }

    syncSharedBosses(list = [], full = false) {
      const now = Date.now();
      for (const raw of list || []) {
        if (!raw || raw.id == null) continue;
        let b = this.bosses.find(x => x.id === raw.id);
        if (!b) {
          if (!full && raw.maxHp == null) continue;
          const armorTier = raw.armorTier || 5;
          const maxArmorHp = raw.maxArmorHp ?? G.ARMOR_MAX_BY_TIER[armorTier] ?? 650;
          const maxHp = raw.maxHp ?? 1400;
          b = {
            id: raw.id, name: raw.name || raw.id, sectorNum: raw.sectorNum ?? G.getSectorAt(raw.x || 0, raw.y || 0).num,
            armorTier, maxArmorHp, armorHp: raw.armorHp ?? maxArmorHp, maxHp, hp: raw.hp ?? maxHp,
            x: raw.x || 0, y: raw.y || 0, homeX: raw.homeX ?? raw.x ?? 0, homeY: raw.homeY ?? raw.y ?? 0,
            vx: raw.vx || 0, vy: raw.vy || 0, radius: raw.radius || 56,
            attackCd: 99, hitFlash: 0, respawnTimer: raw.respawnSec ?? 0,
            dead: !!raw.dead, enraged: !!raw.enraged, phase: Math.random() * 10, burnTimer: 0,
            isShared: true, targetX: raw.x || 0, targetY: raw.y || 0, lastUpdateAt: now,
          };
          this.bosses.push(b);
        }
        b.isShared = true;
        if (raw.name != null) b.name = raw.name;
        if (raw.sectorNum != null) b.sectorNum = raw.sectorNum;
        if (raw.armorTier != null) b.armorTier = raw.armorTier;
        if (raw.maxHp != null) b.maxHp = raw.maxHp;
        if (raw.maxArmorHp != null) b.maxArmorHp = raw.maxArmorHp;
        if (Number.isFinite(raw.x)) b.targetX = raw.x;
        if (Number.isFinite(raw.y)) b.targetY = raw.y;
        if (full) {
          if (Number.isFinite(raw.x)) b.x = raw.x;
          if (Number.isFinite(raw.y)) b.y = raw.y;
        }
        if (raw.homeX != null) b.homeX = raw.homeX;
        if (raw.homeY != null) b.homeY = raw.homeY;
        if (Number.isFinite(raw.vx)) b.vx = raw.vx;
        if (Number.isFinite(raw.vy)) b.vy = raw.vy;
        if (raw.hp != null) b.hp = raw.hp;
        if (raw.armorHp != null) b.armorHp = raw.armorHp;
        if (raw.dead !== undefined) b.dead = !!raw.dead;
        if (raw.enraged !== undefined) b.enraged = !!raw.enraged;
        if (raw.respawnSec != null) b.respawnTimer = raw.respawnSec;
        b.lastUpdateAt = now;
      }
    }

    handleSharedBossRespawn(raw) {
      if (!raw) return;
      if (!this.bosses.some(b => b.id === raw.id)) this.syncSharedBosses([raw], true);
      const b = this.bosses.find(x => x.id === raw.id);
      if (!b) return;
      b.isShared = true;
      b.dead = false;
      b.enraged = false;
      b.maxHp = raw.maxHp ?? b.maxHp;
      b.maxArmorHp = raw.maxArmorHp ?? b.maxArmorHp;
      b.hp = raw.hp ?? b.maxHp;
      b.armorHp = raw.armorHp ?? b.maxArmorHp;
      b.x = raw.x ?? b.homeX;
      b.y = raw.y ?? b.homeY;
      b.targetX = b.x; b.targetY = b.y;
      b.homeX = raw.homeX ?? b.x;
      b.homeY = raw.homeY ?? b.y;
      b.vx = raw.vx || 0; b.vy = raw.vy || 0;
      b.respawnTimer = 0;
      b.burnTimer = b.burnTick = 0;
      b.lastUpdateAt = Date.now();
      this.vfx.spawn('fx_boss_shockwave', b.x, b.y, { scale: 1.8, layer: 'top' });
      this.logVoyage(`⚠️ 「${b.name}」已重整旗鼓，重返海域！`);
    }

    _makeSharedShip(raw) {
      const x = Number.isFinite(raw.x) ? raw.x : 1800;
      const y = Number.isFinite(raw.y) ? raw.y : 1800;
      const role = raw.role || 'pirate';
      const armorTier = clamp(Math.round(raw.armorTier || 1), 1, 6);
      const shipId = raw.shipId || (role === 'merchant' ? 'ship_sloop' : 'ship_pirate');
      const loadoutWeapons = Array.isArray(raw.loadoutWeapons) && raw.loadoutWeapons.length ? raw.loadoutWeapons : ['mod_swivel'];
      const loadoutMods = Array.isArray(raw.loadoutMods) ? raw.loadoutMods : [];
      const ammoId = raw.ammoId || 'ammo_t' + Math.min(6, armorTier);
      const ammoQty = raw.ammoQty ?? 28;
      const firstMeta = this.assets.getItemMeta(loadoutWeapons[0]);
      const ammoMeta = G.AMMO_TYPES && G.AMMO_TYPES[ammoId];
      const weaponLabel = raw.weaponLabel || `${firstMeta ? firstMeta.name.slice(0, 6) : '舷炮'}·${ammoMeta ? ammoMeta.short : '1级弹'}`;
      const maxWeaponRange = raw.maxWeaponRange || loadoutWeapons.reduce((mx, wid) => Math.max(mx, G.MODULES_DATA[wid]?.range || 380), 340);
      const hpByTier = { 1: 115, 2: 185, 3: 300, 4: 450, 5: 660, 6: 920 };
      const maxHp = raw.maxHp ?? hpByTier[armorTier] ?? 200;
      const maxArmorHp = raw.maxArmorHp ?? G.ARMOR_MAX_BY_TIER[armorTier] ?? 100;
      return {
        uid: raw.uid, isShared: true, role, shipId, armorTier,
        homeSectorNum: raw.homeSectorNum ?? G.getSectorAt(x, y).num,
        name: raw.name || shipId,
        faction: raw.faction || (role === 'merchant' ? 'neutral' : 'hostile'),
        danger: raw.danger ?? G.getSectorAt(x, y).danger,
        loadoutWeapons, loadoutMods, ammoId, ammoQty,
        weaponSlots: loadoutWeapons.map((id, idx) => ({ id, timer: 0.45 + idx * 0.3 })),
        weaponLabel, maxWeaponRange,
        x, y, targetX: x, targetY: y,
        vx: raw.vx || 0, vy: raw.vy || 0,
        angle: raw.angle || 0, targetAngle: raw.angle || 0,
        hp: raw.hp ?? maxHp, maxHp, armorHp: raw.armorHp ?? maxArmorHp, maxArmorHp,
        chaseTimer: 0, smokeTimer: 0, returnTimer: 0, fireCd: 1.2,
        speed: 150, radius: armorTier >= 5 ? 38 : 34,
        alerted: !!raw.alerted, destX: x, destY: y,
        lootPool: ['good_rum', 'good_spice', 'good_silk', 'good_pearl'],
        pulledOnce: false, hitFlash: 0, slowTimer: 0, wakePhase: 0,
        lastUpdateAt: Date.now(),
      };
    }

    syncSharedShips(list = [], removedShips = [], full = false) {
      if (removedShips && removedShips.length) {
        const removedSet = new Set(removedShips);
        this.enemies = this.enemies.filter(e => !(e.isShared && removedSet.has(e.uid)));
      }
      const now = Date.now();
      for (const s of list || []) {
        if (!s || s.uid == null) continue;
        let e = this.enemies.find(x => x.uid === s.uid);
        if (!e) {
          const ship = this._makeSharedShip(s);
          this.enemies.push(ship);
          continue;
        }
        if (e.isShared || full) e.isShared = true;
        if (Number.isFinite(s.x)) e.targetX = s.x;
        if (Number.isFinite(s.y)) e.targetY = s.y;
        if (full && Number.isFinite(s.x)) e.x = s.x;
        if (full && Number.isFinite(s.y)) e.y = s.y;
        if (Number.isFinite(s.vx)) e.vx = s.vx;
        if (Number.isFinite(s.vy)) e.vy = s.vy;
        if (Number.isFinite(s.angle)) {
          e.targetAngle = s.angle;
          if (full) e.angle = s.angle;
        }
        if (s.hp != null) e.hp = s.hp;
        if (s.armorHp != null) e.armorHp = s.armorHp;
        if (s.maxHp != null) e.maxHp = s.maxHp;
        if (s.maxArmorHp != null) e.maxArmorHp = s.maxArmorHp;
        if (s.alerted != null) e.alerted = !!s.alerted;
        if (s.faction) e.faction = s.faction;
        if (s.shipId) e.shipId = s.shipId;
        if (s.role) e.role = s.role;
        if (s.name) e.name = s.name;
        if (s.armorTier != null) e.armorTier = s.armorTier;
        if (Array.isArray(s.loadoutWeapons) && s.loadoutWeapons.length) {
          e.loadoutWeapons = s.loadoutWeapons;
          e.weaponSlots = s.loadoutWeapons.map((id, idx) => ({ id, timer: 0.4 + idx * 0.3 }));
        }
        if (s.loadoutMods) e.loadoutMods = s.loadoutMods;
        if (s.ammoId) e.ammoId = s.ammoId;
        if (s.ammoQty != null) e.ammoQty = s.ammoQty;
        if (s.weaponLabel) e.weaponLabel = s.weaponLabel;
        if (s.maxWeaponRange) e.maxWeaponRange = s.maxWeaponRange;
        e.lastUpdateAt = now;
      }
    }

    handleSharedPveAttack(d = {}) {
      if (d.entityKind === 'boss') {
        const b = this.bosses.find(x => x.id === d.entityId);
        if (b) {
          if (Number.isFinite(d.x)) b.targetX = d.x;
          if (Number.isFinite(d.y)) b.targetY = d.y;
        }
        const ax = Number.isFinite(d.x) ? d.x : (b ? b.x : 0);
        const ay = Number.isFinite(d.y) ? d.y : (b ? b.y : 0);
        if (dist(ax, ay, this.player.x, this.player.y) <= 950) {
          if (b?.id === 'monster_serpent' || (!b && d.armorTier >= 6)) {
            if (this.sound.playCannon) this.sound.playCannon(true);
          } else if (this.sound.playBossRoar) this.sound.playBossRoar();
        }
        for (const pr of d.projectiles || []) {
          const p = { kind: 'ghost_orb', ammoTier: d.armorTier || 5, ...pr, from: 'enemy', traveled: pr.traveled || 0 };
          if (!Number.isFinite(p.range)) p.range = 520;
          if (!Number.isFinite(p.radius)) p.radius = 11;
          if (!Number.isFinite(p.dmg)) p.dmg = 20;
          if (!Number.isFinite(p.vx)) p.vx = Math.cos(p.angle || 0) * 320;
          if (!Number.isFinite(p.vy)) p.vy = Math.sin(p.angle || 0) * 320;
          if (!Number.isFinite(p.x)) p.x = ax;
          if (!Number.isFinite(p.y)) p.y = ay;
          if (p.angle == null) p.angle = Math.atan2(p.vy, p.vx);
          this.projectiles.push(p);
        }
        for (const tg of d.telegraphs || []) {
          const t = { kind: 'tentacle', ...tg, age: 0, eruptAge: 0, erupted: false };
          if (!Number.isFinite(t.fuse)) t.fuse = 1.05;
          if (!Number.isFinite(t.dmg)) t.dmg = 26;
          if (!Number.isFinite(t.radius)) t.radius = 72;
          if (t.ammoTier == null) t.ammoTier = d.armorTier || 5;
          this.telegraphs.push(t);
        }
        return;
      }
      if (d.entityKind === 'ship') {
        const e = this.enemies.find(x => x.isShared && x.uid === d.entityId) || this.enemies.find(x => x.uid === d.entityId);
        if (!e) return;
        if (Number.isFinite(d.x)) { e.x += (d.x - e.x) * 0.5; e.targetX = d.x; }
        if (Number.isFinite(d.y)) { e.y += (d.y - e.y) * 0.5; e.targetY = d.y; }
        const tx = Number.isFinite(d.tx) ? d.tx : e.x + Math.cos(e.angle) * 300;
        const ty = Number.isFinite(d.ty) ? d.ty : e.y + Math.sin(e.angle) * 300;
        this._fireSharedAIShipWeapon(e, tx, ty, d.weaponId);
        if (dist(e.x, e.y, this.player.x, this.player.y) <= 900 && this.sound.playCannon) this.sound.playCannon(false);
      }
    }

    handleSharedPveHitFx(d = {}) {
      const isBoss = d.entityKind === 'boss';
      const target = isBoss
        ? this.bosses.find(b => b.id === d.entityId)
        : this.enemies.find(e => e.uid === d.entityId && e.isShared) || this.enemies.find(e => e.uid === d.entityId);
      if (!target) return;
      if (d.hp != null) target.hp = d.hp;
      if (d.armorHp != null) target.armorHp = d.armorHp;
      if (d.faction) target.faction = d.faction;
      target.hitFlash = 0.16;
      const selfId = this.net?.selfUserId || '';
      const isMine = !!selfId && d.attackerId === selfId;
      const hx = Number.isFinite(d.hx) ? d.hx : target.x;
      const hy = Number.isFinite(d.hy) ? d.hy : target.y;
      const near = dist(hx, hy, this.player.x, this.player.y) <= 900;
      if (isMine || near) {
        const y = target.y - (target.radius || 32) - 8;
        if (d.shattered) {
          this.sound.playArmorBreak();
          this.spawnParticles(hx, hy, 16, '#97e5ff', 205, 5);
          this.addFloatText(target.x, y - 18, '💥 碎甲!', '#97e5ff', 1.15);
        } else if (d.armorDmg > 0) {
          this.sound.playRicochet();
          this.spawnParticles(hx, hy, 5, '#94a3b8', 110, 3);
          this.addFloatText(target.x, y - (d.hpDmg > 0 ? 18 : 0), `🛡️ -${d.armorDmg}`, '#93c5fd');
        }
        if (d.isCrit) {
          if (isMine) this.critsLanded++;
          this.sound.playCrit();
          this.vfx.spawn('fx_crit_burst', hx, hy, { scale: 1, layer: 'top' });
        }
        if (d.hpDmg > 0) {
          if (!d.shattered) this.sound.playHit(d.hpDmg >= 40);
          this.vfx.spawn('fx_hull_hit', hx, hy, { scale: d.isCrit ? 0.65 : 0.48, layer: 'top' });
          const slayer = d.ammoTier >= 7 && isBoss;
          if (slayer) this.addFloatText(target.x, y, `🌈 弑神 -${d.hpDmg}`, 'rainbow', d.isCrit ? 1.65 : 1.4);
          else this.addFloatText(target.x, y, `${d.isCrit ? '💥 ' : ''}-${d.hpDmg}`, '#ffe57f', d.isCrit ? 1.2 : 1);
        } else if (!d.shattered && !(d.armorDmg > 0)) {
          this.sound.playRicochet();
          this.spawnParticles(hx, hy, 4, '#cbd5e1', 90, 3);
        }
      }
      if (d.enragedNow === true && isBoss) {
        target.enraged = true;
        this.sound.playBossRoar();
        this.vfx.spawn('fx_boss_shockwave', target.x, target.y + 12, { scale: 2.35, layer: 'top' });
        this.cam.shake = Math.max(this.cam.shake, 14);
        this.addFloatText(target.x, target.y - 76, '🔥 狂暴', '#ff5e57', 1.32);
        const pd = dist(this.player.x, this.player.y, target.x, target.y);
        if (pd < 240 && pd > 1) {
          const ka = Math.atan2(this.player.y - target.y, this.player.x - target.x);
          this.player.vx += Math.cos(ka) * 260;
          this.player.vy += Math.sin(ka) * 260;
        }
      }
    }

    handleSharedPveKilled(d = {}) {
      const selfId = this.net?.selfUserId || '';
      const isKiller = !!selfId && d.killerUserId === selfId;
      const isContributor = Array.isArray(d.contributors) && !!selfId && d.contributors.includes(selfId);
      const fmt = v => G.formatGold ? G.formatGold(v) : String(v);
      if (d.entityKind === 'boss') {
        const b = this.bosses.find(x => x.id === d.entityId);
        const bx = Number.isFinite(d.x) ? d.x : (b ? b.x : this.player.x);
        const by = Number.isFinite(d.y) ? d.y : (b ? b.y : this.player.y);
        if (b) {
          b.dead = true; b.enraged = false; b.hp = 0; b.armorHp = 0; b.respawnTimer = 110;
          b.vx = 0; b.vy = 0; b.x = bx; b.y = by;
        }
        const near = dist(this.player.x, this.player.y, bx, by) <= 1400;
        if (near || isKiller || isContributor) {
          this.vfx.spawn('fx_boss_shockwave', bx, by + 12, { scale: 2.65, layer: 'top' });
          this.vfx.spawn('fx_gold_fountain', bx, by - 16, { scale: 1.5, layer: 'top' });
          this.vfx.spawn('fx_victory_fireworks', bx, by - 36, { scale: 1.75, layer: 'top' });
          this.vfx.spawn('fx_ship_sink', bx, by, { scale: 0.95, layer: 'top' });
          this.sound.playHorn(true);
          this.sound.playFireworks();
          this.cam.shake = Math.max(this.cam.shake, 14);
        }
        if (isKiller || isContributor) {
          const reward = Number.isFinite(d.rewardGold) ? d.rewardGold : 35000;
          this.gold += reward;
          if (this.raidStats) this.raidStats.shipsSunk++;
          this.economy.recordEvent('slay_boss', 1);
          this.economy.recordEvent('gold', this.gold);
          if (d.entityId === 'monster_whale_phantom' || b?.id === 'monster_whale_phantom' || b?.monsterId === 'monster_whale_phantom') this.whaleSlain = true;
          this.sound.playCoin(4);
          this.addFloatText(bx, by - 68, `👑 +${fmt(reward)}`, '#ffe57f', 1.3);
          this.checkStoryAndAchievements();
          this.logVoyage(`👑 ${isKiller ? '击杀' : '助攻击杀'}「${d.name || b?.name || '深海巨兽'}」 +${fmt(reward)} G`);
        }
        return;
      }
      if (d.entityKind === 'ship') {
        const idx = this.enemies.findIndex(e => e.isShared && e.uid === d.entityId);
        const ship = idx >= 0 ? this.enemies[idx] : null;
        const sx = Number.isFinite(d.x) ? d.x : (ship ? ship.x : this.player.x);
        const sy = Number.isFinite(d.y) ? d.y : (ship ? ship.y : this.player.y);
        if (idx >= 0) this.enemies.splice(idx, 1);
        const near = dist(this.player.x, this.player.y, sx, sy) <= 1200;
        this.vfx.spawn('fx_ship_sink', sx, sy, { scale: 0.65, layer: 'top' });
        this.spawnRipple(sx, sy, 68, '#ffe57f');
        this.spawnParticles(sx, sy, 16, '#b87a4b', 160, 5);
        this.spawnParticles(sx, sy, 14, '#ffe57f', 180, 4);
        if (near) this.sound.playExplosion();
        if (isKiller) {
          const reward = Number.isFinite(d.rewardGold) ? d.rewardGold : 850;
          this.killCombo++;
          if (this.killCombo > this.maxKillCombo) this.maxKillCombo = this.killCombo;
          this.killComboTimer = this.flagId === 'flag_crimson' ? 23 : 18;
          this.gold += reward;
          if (this.raidStats) this.raidStats.shipsSunk++;
          this.sound.playCoin(this.killCombo >= 3 ? 4 : 3);
          this.vfx.spawn('fx_coin_spin', sx, sy - 24, { scale: 0.75, layer: 'top', vy: -24, life: 1.1 });
          this.addFloatText(sx, sy - 56, `+${fmt(reward)} G`, '#ffe57f', 1.15);
          const role = d.role || ship?.role || '';
          if (role === 'pirate' || role === 'raider') this.economy.recordEvent('sink_pirate', 1);
          this.economy.recordEvent('gold', this.gold);
          this.checkStoryAndAchievements();
          this.logVoyage(`击沉「${d.name || ship?.name || '海盗船'}」 +${fmt(reward)} G`);
        }
      }
    }

    requestSharedIslandOpen(isle, onOpened) {
      if (!isle) { onOpened?.(null); return; }
      if (!this.mpConnected) {
        const crate = this.beginCrateSearch(isle);
        onOpened?.(crate || null);
        return;
      }
      if (isle.searched) {
        this.callbacks.onToast?.('该无人岛已被全服搜刮一空', 'warn');
        onOpened?.(null);
        return;
      }
      const existing = isle.crateId ? this.getCrateById(isle.crateId) : null;
      if (existing) {
        const crate = this.beginCrateSearch(existing);
        onOpened?.(crate || null);
        return;
      }
      if (this.pendingIsland) {
        if (this.pendingIsland.islandId === isle.id) {
          this.pendingIsland.cbs.push(onOpened);
        } else {
          this.callbacks.onToast?.('正在开启另一座岛屿宝箱，请稍候…', 'warn');
          onOpened?.(null);
        }
        return;
      }
      const sector = G.getSectorAt(isle.x, isle.y);
      const isCore = !!isle.isCore;
      const grade = isCore ? 'boss' : 'std';
      const itemIds = this._rollDeltaCrateItems(grade, this.getHideoutBonuses().luckBonus, [], sector?.danger ?? 0, isCore ? 0.10 : 0.05, isCore, { isIslandLoot: true, isBossDrop: false });
      const slots = [];
      const pushSlot = (id, kind, qty = 1) => {
        const meta = this.assets.getItemMeta(id);
        slots.push({
          uid: `is_${Math.random().toString(36).slice(2, 9)}_${slots.length}`,
          id, kind, qty: qty || 1, tier: G.getItemTier(id).id, name: meta?.name || id,
        });
      };
      for (const id of itemIds) {
        if (G.GOODS_DATA[id] || (G.REPAIR_KITS && G.REPAIR_KITS[id])) pushSlot(id, 'loot', 1);
      }
      const supplies = this._rollIslandSupplies(isCore);
      for (const mid of (supplies.modules || [])) if (G.MODULES_DATA[mid]) pushSlot(mid, 'armory', 1);
      for (const am of (supplies.ammo || [])) if (G.AMMO_TYPES?.[am.id]) pushSlot(am.id, 'armory', am.qty || 18);

      this.pendingIsland = { islandId: isle.id, cbs: [onOpened], at: Date.now() };
      if (!this.net?.openIsland(isle, slots, (res) => this.handleSharedIslandOpenAck(res))) {
        const pending = this.pendingIsland;
        this.pendingIsland = null;
        this.callbacks.onToast?.('共享海域未连接', 'warn');
        for (const cb of (pending?.cbs || [])) cb?.(null);
      }
    }

    handleSharedIslandOpenAck(d = {}) {
      const pending = this.pendingIsland;
      this.pendingIsland = null;
      if (this.net) this.net.pendingIsland = null;
      const islandId = d.islandId || d.crate?.islandId || pending?.islandId;
      const isle = this.lootIslands.find(i => i.id === islandId);
      if (d.ok && d.crate) {
        const crate = this.upsertSharedCrate(d.crate);
        if (crate) {
          if (isle) { isle.crateId = crate.id; isle.searched = false; }
          const opened = this.beginCrateSearch(crate);
          for (const cb of (pending?.cbs || [])) cb?.(opened);
          return;
        }
      }
      if (isle && (d.searched === true || (d.ok === false && /搜|空/.test(d.reason || '')))) {
        isle.searched = true;
        isle.crateId = null;
      }
      this.callbacks.onToast?.(d.reason || (d.timeout ? '无人岛宝箱开启确认超时，请重试' : '无人岛宝箱数据异常，请重试'), 'warn');
      for (const cb of (pending?.cbs || [])) cb?.(null);
    }

    handleSharedIslandState(d = {}) {
      const isle = this.lootIslands.find(i => i.id === d.islandId);
      if (!isle) return;
      isle.searched = !!d.searched;
      isle.crateId = d.crateId || null;
    }

    takeSharedItem(crate, it, dest = null, action = {}, next = null) {
      if (!crate.isShared || this.activeCrateId !== crate.id || this.getCrateById(crate.id) !== crate ||
          (!crate.items.includes(it) && !crate.armoryItems.includes(it))) return { ok: false, msg: '共享箱已更新，请重新选择' };
      if (!it.revealed || it.pending || this.net?.pendingTake) return { ok: false, msg: '等待服务器确认拿取' };
      const grids = it.kind === 'module' ? [this.armory]
        : it.kind === 'ammo' ? [this.armory, this.cargo, this.safeBox]
        : it.kind === 'kit' ? [this.cargo, this.armory, this.safeBox]
        : it.tier >= 6 ? [this.safeBox, this.cargo] : [this.cargo, this.safeBox];
      // 共享槽必须整件拿取。优先合并能完整容纳的弹药堆。
      const stackFor = g => it.kind === 'ammo' && g.items.find(i => i.id === it.id &&
        (!action.mergeUid || i.uid === action.mergeUid) && i.qty + it.qty <= i.maxStack);
      const grid = dest || grids.find(g => stackFor(g) || g.findSpot(it.baseW, it.baseH));
      const stack = grid && (!dest || action.mergeUid) && stackFor(grid);
      if (dest && action.mergeUid && !stack) return { ok: false, msg: '此弹药堆无法容纳全部共享弹药，请拖到空位' };
      if (!grid?.acceptsKind(it.kind) || (!stack && !grid.findSpot(it.baseW, it.baseH))) {
        return { ok: false, msg: '需要足够空位才能拿走整件共享物资' };
      }
      const ok = this.net?.take(crate.id, it, slot => {
        if (slot) {
          const fresh = grid.makeItem(slot.id, { qty: slot.qty, originPort: 'wreck_crate', originX: crate.x, originY: crate.y });
          if (stack && grid.items.includes(stack) && stack.qty + fresh.qty <= stack.maxStack) {
            stack.qty += fresh.qty;
            grid.invalidate();
          } else if (!(dest && !action.mergeUid && grid.insertItemAt(fresh, action.gx, action.gy, action.rotated)) &&
                     !grid.placeAuto(fresh) && !grids.some(g => g !== grid && g.placeAuto(fresh))) {
            // 等待回包时玩家可能重排背包。保留已确认物资，避免覆盖格子。
            grid.holding.push(fresh);
          }
          this._recalcPlayerStats(false);
          this.sound.playCoin(it.tier >= 5 ? 4 : 2);
        }
        this.removeSharedSlot(crate, it.slotUid);
        this.callbacks.onSharedChange?.(crate.id);
        if (!slot) this.callbacks.onToast?.('物资已被取走', 'warn');
        if (next && this.activeCrateId === crate.id) next();
      });
      if (ok) this.callbacks.onSharedChange?.(crate.id);
      return { ok: !!ok, pending: !!ok, msg: ok ? '正在确认拿取…' : '共享海域未连接' };
    }

    getSearchableCrate() {
      return this.getSearchableTarget();
    }

    getSearchableTarget() {
      const ev = this.getCombinedEval();
      const extraRange = (ev.stats.lootRange || 0) * 0.55;
      let best = null, bestD = 1e9;
      for (const wc of this.wreckCrates) {
        const count = (wc.items ? wc.items.length : 0) + (wc.armoryItems ? wc.armoryItems.length : 0);
        if (count === 0) continue;
        const d = dist(this.player.x, this.player.y, wc.x, wc.y);
        if (d <= wc.radius + extraRange && d < bestD) {
          best = wc; bestD = d;
        }
      }
      for (const isle of this.lootIslands) {
        if (isle.searched || (isle.crateId && this.getCrateById(isle.crateId))) continue;
        const d = dist(this.player.x, this.player.y, isle.x, isle.y);
        if (d <= isle.searchRadius + extraRange && d < bestD) {
          best = isle;
          bestD = d;
        }
      }
      return best;
    }

    getCrateById(crateId) {
      return this.wreckCrates.find((c) => c.id === crateId) || null;
    }

    crateAcceptsKind(zone, kind) {
      if (zone === 'armory') return kind === 'module' || kind === 'ammo' || kind === 'kit';
      return kind === 'good' || kind === 'ammo' || kind === 'module' || kind === 'kit';
    }

    canPlaceInCrate(crate, zone, x, y, w, h, ignoreUid = -1) {
      if (!crate) return false;
      const cols = zone === 'armory' ? (crate.armoryCols || 6) : crate.cols;
      const rows = zone === 'armory' ? (crate.armoryRows || 4) : crate.rows;
      const list = zone === 'armory' ? (crate.armoryItems || []) : (crate.items || []);
      if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false;
      for (const it of list) {
        if (it.uid === ignoreUid) continue;
        if (x < it.x + it.w && x + w > it.x && y < it.y + it.h && y + h > it.y) return false;
      }
      return true;
    }

    // 搜刮物资时支持把船上的物资/装备反向放回物资箱（换物腾格、暂存或塞进空位！）
    putItemIntoCrate(crateId, zone, srcGrid, uid, gx, gy, rotated = false, mergeUid = null) {
      const crate = this.getCrateById(crateId);
      if (!crate || !srcGrid) return { ok: false, msg: '无效残骸箱或源容器' };
      const it = srcGrid.items.find((x) => x.uid === uid) || srcGrid.holding.find((x) => x.uid === uid);
      if (!it) return { ok: false, msg: '未找到要放入的物品' };
      if (!this.crateAcceptsKind(zone, it.kind)) {
        return { ok: false, msg: zone === 'armory' ? '敌船武器库仅接受火炮/配件/火药，货品请放进下方物资货舱！' : '目标物资箱不接受该类物品' };
      }
      const list = zone === 'armory' ? (crate.armoryItems || (crate.armoryItems = [])) : crate.items;
      if (!crate.isShared && mergeUid && it.kind === 'ammo') {
        const target = list.find((x) => x.uid === mergeUid && x.revealed && x.kind === 'ammo' && x.id === it.id);
        if (target) {
          const room = (target.maxStack || 60) - (target.qty || 0);
          const take = Math.min(room, it.qty || 1);
          if (take > 0) {
            target.qty = (target.qty || 0) + take;
            it.qty = (it.qty || 1) - take;
            if (it.qty <= 0) srcGrid.removeItem(uid);
            else srcGrid.invalidate();
            this._recalcPlayerStats(false);
            this.sound.playSnap(true);
            return { ok: true, merged: true, msg: `已将 ${take} 发火药合并存入物资箱` };
          }
        }
      }
      const rot = !!rotated;
      const nw = rot ? (it.baseH || it.h) : (it.baseW || it.w);
      const nh = rot ? (it.baseW || it.w) : (it.baseH || it.h);
      if (!this.canPlaceInCrate(crate, zone, gx, gy, nw, nh)) {
        return { ok: false, msg: '物资箱该位置空间不足！拖中按 R 或右键可旋转 90°' };
      }
      if (crate.isShared) {
        if (!this.net?.put({ crateId, item: it, grid: srcGrid, zone, gx, gy, rotated })) {
          return { ok: false, msg: '等待共享箱同步，请稍候' };
        }
        srcGrid.removeItem(uid);
        this._recalcPlayerStats(false);
        this.sound.playSnap(false);
        return { ok: true, pending: true, msg: '正在同步放回物资…' };
      }
      const removed = srcGrid.removeItem(uid);
      if (!removed) return { ok: false, msg: '取出失败' };
      removed.x = gx;
      removed.y = gy;
      removed.rotated = rot;
      removed.w = nw;
      removed.h = nh;
      removed.tier = G.getItemTier(removed.id).id;
      removed.revealed = true;
      removed.searchProg = 1;
      removed.searchDur = 1;
      list.push(removed);
      this._recalcPlayerStats(false);
      this.sound.playSnap(false);
      const meta = this.assets.getItemMeta(removed.id);
      return { ok: true, item: removed, msg: `📦 已将「${meta ? meta.name : removed.id}」放入物资箱` };
    }

    moveCrateItem(crateId, dstZone, uid, gx, gy, rotated = false, mergeUid = null) {
      const crate = this.getCrateById(crateId);
      if (!crate) return { ok: false, msg: '无效残骸箱' };
      let srcList = null;
      let it = crate.items.find((x) => x.uid === uid && x.revealed);
      if (it) srcList = crate.items;
      else if (crate.armoryItems) {
        it = crate.armoryItems.find((x) => x.uid === uid && x.revealed);
        if (it) srcList = crate.armoryItems;
      }
      if (!it || !srcList) return { ok: false, msg: '未找到已揭晓物资' };
      if (!this.crateAcceptsKind(dstZone, it.kind)) return { ok: false, msg: '目标箱格不接受该类物品' };
      const dstList = dstZone === 'armory' ? (crate.armoryItems || (crate.armoryItems = [])) : crate.items;
      if (!crate.isShared && mergeUid && it.kind === 'ammo' && mergeUid !== uid) {
        const target = dstList.find((x) => x.uid === mergeUid && x.revealed && x.kind === 'ammo' && x.id === it.id);
        if (target) {
          const room = (target.maxStack || 60) - (target.qty || 0);
          const take = Math.min(room, it.qty || 1);
          if (take > 0) {
            target.qty = (target.qty || 0) + take;
            it.qty = (it.qty || 1) - take;
            if (it.qty <= 0) {
              const idx = srcList.findIndex((x) => x.uid === uid);
              if (idx >= 0) srcList.splice(idx, 1);
            }
            this.sound.playSnap(true);
            return { ok: true, msg: '已合并物资箱内弹药' };
          }
        }
      }
      const rot = !!rotated;
      const nw = rot ? (it.baseH || it.h) : (it.baseW || it.w);
      const nh = rot ? (it.baseW || it.w) : (it.baseH || it.h);
      if (!this.canPlaceInCrate(crate, dstZone, gx, gy, nw, nh, srcList === dstList ? uid : -1)) {
        return { ok: false, msg: '物资箱空间不足' };
      }
      if (srcList !== dstList) {
        const idx = srcList.findIndex((x) => x.uid === uid);
        if (idx >= 0) srcList.splice(idx, 1);
        dstList.push(it);
      }
      it.x = gx; it.y = gy; it.rotated = rot; it.w = nw; it.h = nh;
      this.sound.playSnap(false);
      return { ok: true, msg: '已整理物资箱位置' };
    }

    removeCrateItem(crateId, uid) {
      const wc = this.getCrateById(crateId);
      if (!wc) return null;
      let removed = null;
      let idx = wc.items.findIndex((i) => i.uid === uid);
      if (idx >= 0) {
        [removed] = wc.items.splice(idx, 1);
      } else if (wc.armoryItems) {
        idx = wc.armoryItems.findIndex((i) => i.uid === uid);
        if (idx >= 0) [removed] = wc.armoryItems.splice(idx, 1);
      }
      if (!removed) return null;
      if (wc.priorityUid === uid) wc.priorityUid = null;
      const totalLeft = wc.items.length + (wc.armoryItems ? wc.armoryItems.length : 0);
      if (totalLeft === 0) {
        this._markIslandSearched(wc);
        this.wreckCrates = this.wreckCrates.filter((c) => c.id !== crateId);
        if (this.activeCrateId === crateId) {
          this.activeCrateId = null;
          if (this.callbacks.onCrateClosed) this.callbacks.onCrateClosed('empty');
        }
      }
      return removed;
    }

    getNearbyThreats(range = 640) {
      const p = this.player;
      let count = 0, nearestDist = Infinity, nearestName = '';
      for (const e of this.enemies) {
        if (e.faction !== 'hostile') continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d <= range) {
          count++;
          if (d < nearestDist) { nearestDist = d; nearestName = e.name; }
        }
      }
      for (const r of this.remotePlayers || []) {
        if (r.inSmoke || r.hp <= 0) continue;
        const d = dist(p.x, p.y, r.x, r.y);
        if (d <= range) {
          count++;
          if (d < nearestDist) { nearestDist = d; nearestName = '玩家 ' + r.username; }
        }
      }
      for (const b of this.bosses) {
        if (b.dead) continue;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d <= range + 140) {
          count++;
          if (d < nearestDist) { nearestDist = d; nearestName = b.name; }
        }
      }
      return { count, nearestDist: Math.round(nearestDist), nearestName };
    }

    _markIslandSearched(crate) {
      if (!crate.isIslandLoot) return;
      const isle = this.lootIslands.find(i => i.id === crate.islandId);
      if (isle) isle.searched = true;
    }

    _limitWreckCrates() {
      const ordinary = this.wreckCrates.filter(c => !c.isShared && !c.isIslandLoot);
      let excess = ordinary.length - 22;
      if (excess <= 0) return;
      for (const c of ordinary) {
        if (c.id === this.activeCrateId) continue;
        this.wreckCrates.splice(this.wreckCrates.indexOf(c), 1);
        if (--excess <= 0) break;
      }
    }

    _cleanupMapLoot() {
      this.loots = this.loots.filter(l => l.age <= 90).slice(-32);
      this.wreckCrates = this.wreckCrates.filter(c => c.isShared || c.isIslandLoot || c.id === this.activeCrateId || c.age <= 150);
      this._limitWreckCrates();
    }

    _updateWreckCrates(dt) {
      const ev = this.getCombinedEval();
      const extraRange = (ev.stats.lootRange || 0) * 0.55;
      for (let i = this.wreckCrates.length - 1; i >= 0; i--) {
        const wc = this.wreckCrates[i];
        wc.age += dt;
        if (wc.isShared) continue; // 共享箱由服务器统一过期
        const left = wc.items.length + (wc.armoryItems ? wc.armoryItems.length : 0);
        if (left === 0) {
          this._markIslandSearched(wc);
          this.wreckCrates.splice(i, 1);
        }
      }

      if (!this.activeCrateId) return;
      const active = this.getCrateById(this.activeCrateId);
      const totalLeft = active ? (active.items.length + (active.armoryItems ? active.armoryItems.length : 0)) : 0;
      if (!active || totalLeft === 0) {
        this.activeCrateId = null;
        if (this.callbacks.onCrateClosed) this.callbacks.onCrateClosed('empty');
        return;
      }

      const d = dist(this.player.x, this.player.y, active.x, active.y);
      if (d > active.radius + extraRange + 95) {
        this.activeCrateId = null;
        if (this.callbacks.onCrateClosed) this.callbacks.onCrateClosed('moved_away');
        return;
      }

      const allCrateItems = [...(active.armoryItems || []), ...active.items];
      let target = active.priorityUid
        ? allCrateItems.find((i) => i.uid === active.priorityUid && !i.revealed)
        : null;
      if (!target) target = allCrateItems.find((i) => !i.revealed);
      if (!target) return;

      const speedBoost = 1 + this.getHideoutBonuses().searchSpeed;
      const tier = G.getItemTier(target.id);
      const baseSec = target.kind === 'ammo' ? tier.searchSec * 0.85 : tier.searchSec;
      target.searchDur = Math.max(0.22, Number((baseSec / speedBoost).toFixed(2)));
      target.searchProg += dt;

      this._searchTickTimer -= dt;
      if (this._searchTickTimer <= 0) {
        this._searchTickTimer = 0.28;
        this.sound.playSearchTick();
      }

      if (target.searchProg >= target.searchDur) {
        target.searchProg = target.searchDur;
        target.revealed = true;
        if (active.priorityUid === target.uid) active.priorityUid = null;
        this.sound.playTierReveal(tier.id);
        if (this.callbacks.onCrateItemRevealed) {
          this.callbacks.onCrateItemRevealed(active, target, tier);
        }
      }
    }

    _generateWorldProps() {
      // 确定性伪随机，保证海图障碍排布美观、不卡住任何港口航道！
      let seed = 20261230;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      const clearOfIslands = (x, y, pad = 250) => {
        for (const isl of this.islands) {
          if (dist(x, y, isl.x, isl.y) < isl.islandRadius + pad) return false;
        }
        for (const dc of (this.discoveries || [])) {
          if (dist(x, y, dc.x, dc.y) < 180) return false;
        }
        return true;
      };

      // 1. 热带珊瑚礁群（四角出生区 [1/3/7/9] 与 [2/4] 柔和点缀）
      for (let i = 0; i < 40; i++) {
        const x = 350 + rand() * (G.WORLD_W - 700);
        const y = 320 + rand() * (G.WORLD_H - 640);
        const sec = G.getSectorAt(x, y);
        if (sec.num === 5 || sec.num === 8 || sec.num === 6) continue;
        if (!clearOfIslands(x, y, 250)) continue;
        this.reefs.push({ x, y, kind: 'prop_coral_reef', radius: 34, zone: sec.id });
      }

      // 2. 风暴/黑礁/熔岩火山尖岩 & 半沉沉船龙骨残骸（中央 [5] 核心区与 [6] 黑礁海！）
      for (let i = 0; i < 38; i++) {
        const x = 3700 + rand() * 6800;
        const y = 2480 + rand() * 2240;
        const sec = G.getSectorAt(x, y);
        if (sec.num !== 5 && sec.num !== 6) continue;
        if (!clearOfIslands(x, y, 220)) continue;
        const kind = i % 3 === 0 ? 'prop_wreck_hull' : 'prop_storm_spires';
        this.reefs.push({ x, y, kind, radius: kind === 'prop_wreck_hull' ? 34 : 38, zone: sec.id });
      }

      // 2B. 正北 [8] 极冰白鲸峡漂浮浮冰块！
      for (let i = 0; i < 22; i++) {
        const x = 3760 + rand() * 3280;
        const y = 240 + rand() * 1920;
        if (!clearOfIslands(x, y, 210)) continue;
        this.reefs.push({ x, y, kind: 'prop_ice_floe', radius: 30, zone: 'n_8' });
      }

      // 2C. 8 条串联九宫格「四角 → 四正 → 中央核心」的远洋翡翠顺风洋流航道！
      this.currents = [
        { x1: 1850, y1: 1220, x2: 4720, y2: 1280, width: 135, name: '[7]→[8] 极冰北流' },
        { x1: 8360, y1: 1260, x2: 6040, y2: 1320, width: 135, name: '[9]→[8] 东方西风流' },
        { x1: 1460, y1: 1620, x2: 1880, y2: 3120, width: 135, name: '[7]→[4] 南下香料流' },
        { x1: 9020, y1: 1680, x2: 8620, y2: 2920, width: 135, name: '[9]→[6] 黑礁急流' },
        { x1: 2120, y1: 5860, x2: 4780, y2: 5860, width: 135, name: '[1]→[2] 沙漠迷雾流' },
        { x1: 8360, y1: 5880, x2: 5980, y2: 5860, width: 135, name: '[3]→[2] 珊瑚星流' },
        { x1: 2420, y1: 3580, x2: 4680, y2: 3560, width: 135, name: '[4]→[5] 突入核心流' },
        { x1: 7940, y1: 3560, x2: 6020, y2: 3560, width: 135, name: '[6]→[5] 黑礁冲锋流' },
      ];

      // 2D. 18 只散落九宫格全图的奇遇漂流瓶
      for (let i = 0; i < 18; i++) {
        const x = 580 + rand() * (G.WORLD_W - 1160);
        const y = 380 + rand() * (G.WORLD_H - 760);
        if (!clearOfIslands(x, y, 200)) continue;
        this.bottles.push({ uid: 'bt_' + i, x, y, phase: rand() * 6 });
      }

      // 3. 9 座活跃大漩涡（集中在 [5] 核心区与 [2/4/6/8] 中危边界！）
      const wpSpots = [
        [4580, 3980], [6120, 3120], [5400, 2780], [5380, 4420],
        [4180, 1780], [2960, 3260], [7860, 3940], [6340, 5420], [4520, 5360],
      ];
      for (const [wx, wy] of wpSpots) {
        this.whirlpools.push({ x: wx, y: wy, radius: 135, pull: 96, phase: rand() * 30 });
      }

      // 4. 九宫格全覆盖：9 座绿色撤离灯塔（1~9 每个区块各 1 座！拦截舰严格匹配该区块等级！）
      this.buoys = [
        { id: 'buoy_7', sectorNum: 7, name: '[7] 晨光角撤离点', x: 760,   y: 620,  radius: 145 },
        { id: 'buoy_8', sectorNum: 8, name: '[8] 极冰峡撤离点', x: 5400,  y: 540,  radius: 145 },
        { id: 'buoy_9', sectorNum: 9, name: '[9] 樱花角撤离点', x: 10040, y: 620,  radius: 145 },
        { id: 'buoy_4', sectorNum: 4, name: '[4] 香料海撤离点', x: 620,   y: 3600, radius: 145 },
        { id: 'buoy_5', sectorNum: 5, name: '[5] 核心区撤离点', x: 4340,  y: 3040, radius: 145 },
        { id: 'buoy_6', sectorNum: 6, name: '[6] 黑礁海撤离点', x: 10180, y: 3600, radius: 145 },
        { id: 'buoy_1', sectorNum: 1, name: '[1] 沙丘角撤离点', x: 760,   y: 6580, radius: 145 },
        { id: 'buoy_2', sectorNum: 2, name: '[2] 迷雾海撤离点', x: 5400,  y: 6660, radius: 145 },
        { id: 'buoy_3', sectorNum: 3, name: '[3] 珊瑚角撤离点', x: 10040, y: 6580, radius: 145 },
      ];

      // 4B. 3 座荒海木筏补给驿站（环绕核心区外缘！）+ 港口门碑与奇景
      this.supplyRafts = [
        { id: 'supply_raft_north', name: '极冰南缘木筏补给站', x: 4220, y: 2040, radius: 140 },
        { id: 'supply_raft_west',  name: '香料东缘木筏补给站', x: 3220, y: 4220, radius: 140 },
        { id: 'supply_raft_east',  name: '黑礁西缘木筏补给站', x: 7580, y: 4520, radius: 140 },
      ];
      this.supplyRaft = this.supplyRafts[0];
      this.waymarkers = [
        { kind: 'prop_mermaid_statue', x: 1680, y: 1050, glow: 'warm', label: '🧜 晨光海神女神像' },
        { kind: 'prop_royal_archway', x: 1740, y: 1180, glow: 'warm', label: '🏛️ 晨光黄金凯旋海门' },
        { kind: 'prop_harbor_arch_banner', x: 1660, y: 1120, glow: 'warm', label: '🎏 晨光欢庆彩旗门' },
        { kind: 'prop_seagull_post', x: 1600, y: 1260, glow: 'warm', label: '📮 晨光海鸥邮桩' },
        { kind: 'prop_sea_turtle_family', x: 8540, y: 5620, glow: 'cyan', label: '🐢 珊瑚碧海海龟群' },
        { kind: 'prop_sea_shrine', x: 8620, y: 1220, glow: 'warm', label: '⛩️ 樱花祈福灯笼龛' },
        { kind: 'prop_spice_bazaar_boat', x: 1680, y: 3440, glow: 'warm', label: '⛵ 翡翠香料花船' },
        { kind: 'prop_lighthouse_rock', x: 3560, y: 2380, glow: 'warm', label: '核心区西北界灯塔' },
        { kind: 'prop_lighthouse_rock', x: 7240, y: 4820, glow: 'warm', label: '核心区东南界灯塔' },
        { kind: 'prop_harbor_crane', x: 2520, y: 1720, glow: 'warm', label: '🏗️ 铁锚蒸汽吊机礁' },
        { kind: 'prop_golden_anchor_shrine', x: 2560, y: 1960, glow: 'warm', label: '⚓ 铁锚黄金船锚坛' },
        { kind: 'prop_jelly_lantern_reef', x: 5060, y: 5660, glow: 'cyan', label: '🪼 迷雾荧光水母礁' },
        { kind: 'prop_ice_narwhal_arch', x: 5080, y: 1240, glow: 'cyan', label: '❄️ 极冰独角鲸水晶门' },
        { kind: 'prop_polar_beacon', x: 5680, y: 1120, glow: 'cyan', label: '❄️ 极冰水晶灯柱' },
        { kind: 'prop_aurora_jelly_swarm', x: 5760, y: 1520, glow: 'cyan', label: '🪼 极光彩翼水母群' },
        { kind: 'prop_penguins', x: 4920, y: 1020, glow: 'cyan', label: '🐧 企鹅浮冰之家' },
        { kind: 'prop_starlight_bell', x: 6420, y: 1860, glow: 'cyan', label: '🔔 极光星海祈福钟塔' },
        { kind: 'prop_skull_totem_flame', x: 8140, y: 3160, glow: 'cyan', label: '💀 骷髅黑市鬼火柱' },
        { kind: 'prop_ghost_buoy', x: 3640, y: 3560, glow: 'cyan', label: '☠️ 核心禁区西界碑' },
        { kind: 'prop_ghost_buoy', x: 7160, y: 3560, glow: 'cyan', label: '☠️ 核心禁区东界碑' },
        { kind: 'prop_sunken_ship_arch', x: 5080, y: 3560, glow: 'cyan', label: '☠️ 龙渊沉船古骨门' },
        { kind: 'prop_ghost_lantern_boat', x: 5680, y: 3260, glow: 'cyan', label: '👻 幽灵提灯引路舟' },
        { kind: 'prop_octopus_idol', x: 5820, y: 4080, glow: 'cyan', label: '🐙 章鱼海妖核心碑' },
      ];
      this.tugs = [
        { cx: 1420, cy: 1180, rx: 220, ry: 155, ang: 0.4, spd: 0.24, x: 1640, y: 1180, dir: 1 },
        { cx: 2780, cy: 1820, rx: 225, ry: 155, ang: 3.1, spd: -0.22, x: 2555, y: 1820, dir: -1 },
        { cx: 8940, cy: 1260, rx: 225, ry: 155, ang: 1.6, spd: 0.22, x: 8940, y: 1415, dir: 1 },
        { cx: 1660, cy: 5920, rx: 220, ry: 150, ang: 4.5, spd: -0.22, x: 1660, y: 5770, dir: -1 },
      ];
      this.regattas = [
        { cx: 1120, cy: 1420, rx: 140, ry: 95, ang: 1.2, spd: 0.30, x: 1160, y: 1500, dir: 1 },
        { cx: 8940, cy: 6160, rx: 160, ry: 95, ang: 2.4, spd: -0.28, x: 8820, y: 6200, dir: -1 },
        { cx: 1980, cy: 3820, rx: 150, ry: 90, ang: 4.1, spd: -0.26, x: 1900, y: 3780, dir: -1 },
        { cx: 5380, cy: 6120, rx: 155, ry: 95, ang: 0.8, spd: 0.26, x: 5480, y: 6180, dir: 1 },
      ];
      this.skyBalloon = { x: 2240, y: 2040, vx: 34, vy: 8, dropTimer: 26 };

      // 5. 活态环境生物：浅海鱼群、空中滑翔海鸥、飘动云影（全部按视口裁剪零卡顿！）
      for (let i = 0; i < 36; i++) {
        this.ambients.push({
          type: 'fish', x: 300 + rand() * 8200, y: 260 + rand() * 6600,
          vx: (rand() - 0.5) * 26, vy: (rand() - 0.5) * 18, phase: rand() * 36,
        });
      }
      for (let i = 0; i < 32; i++) {
        this.ambients.push({
          type: 'gull', x: rand() * G.WORLD_W, y: rand() * G.WORLD_H,
          vx: 36 + rand() * 28, vy: (rand() - 0.5) * 18, phase: rand() * 36,
        });
      }
      for (let i = 0; i < 28; i++) {
        this.ambients.push({
          type: 'cloud', x: rand() * G.WORLD_W, y: rand() * G.WORLD_H,
          rx: 130 + rand() * 160, ry: 60 + rand() * 60, speed: 14 + rand() * 14,
        });
      }
      // 正中 [5] 核心区与四周漂浮水母、雷暴乌云、[8] 正北极冰白鲸群！
      for (let i = 0; i < 16; i++) {
        this.ambients.push({
          type: 'jelly', x: 3600 + rand() * 6800, y: 360 + rand() * 6480,
          vx: (rand() - 0.5) * 14, vy: (rand() - 0.5) * 14, phase: rand() * 32,
        });
      }
      for (let i = 0; i < 10; i++) {
        this.ambients.push({
          type: 'storm_cloud', x: 3750 + rand() * 3300, y: 2550 + rand() * 2100,
          vx: 10 + rand() * 12, vy: 0, phase: rand() * 30,
        });
      }
      // [8] 正北·极冰峡 6 头跃浪白鲸奇观！
      for (let i = 0; i < 6; i++) {
        this.whales.push({
          x: 3880 + rand() * 3040, y: 420 + rand() * 1760,
          timer: 2 + rand() * 7, showTime: 0,
        });
      }

      // 四角温暖海域 8 群跃浪蓝海豚伴航奇观！
      for (let i = 0; i < 8; i++) {
        this.dolphins.push({
          x: 680 + rand() * 9400, y: 680 + rand() * 5800,
          timer: 1.5 + rand() * 6, showTime: 0, flip: i % 2 === 1,
        });
      }

      // 各海城外海浪漫祈愿水灯群（黄昏/星夜氛围封神！）
      this.lanterns = [
        { x: 1460, y: 1480, phase: 0.4 },
        { x: 2740, y: 2040, phase: 2.1 },
        { x: 8920, y: 1560, phase: 1.2 },
        { x: 1960, y: 3860, phase: 3.8 },
        { x: 1680, y: 6180, phase: 5.0 },
        { x: 5380, y: 6140, phase: 2.8 },
        { x: 8920, y: 6160, phase: 4.1 },
      ];

      // 5 座绘本故事感互动海洋奇观（分布于九宫关键航道与核心区，游近触发祝福/预言/全海航线/附魔/财宝！）
      this.wonders = [
        { id: 'wonder_turtle_isle', name: '🐢 万年巨龟浮岛', desc: '游近触发满血恢复 + 18秒顺风疾速祝福',
          x: 2420, y: 1280, homeX: 2420, homeY: 1280, radius: 124, cd: 0, maxCd: 60, drift: true, glow: 'emerald' },
        { id: 'wonder_mermaid_rock', name: '🐚 人鱼海螺歌礁', desc: '游近聆听商讯预言并获赠夜明珠或人鱼星泪',
          x: 1280, y: 3420, homeX: 1280, homeY: 3420, radius: 120, cd: 0, maxCd: 90, drift: false, glow: 'pink' },
        { id: 'prop_golden_compass_monument', name: '🧭 黄金罗盘神坛', desc: '游近点亮 1350px 广域航图并自动标出全海暴利商线！',
          x: 4520, y: 4160, homeX: 4520, homeY: 4160, radius: 126, cd: 0, maxCd: 70, drift: false, glow: 'gold' },
        { id: 'wonder_sea_obelisk', name: '🔱 远古海神碑', desc: '游近获得 35 秒海神雷霆附魔 (+35%炮火伤害!)',
          x: 6260, y: 1420, homeX: 6260, homeY: 1420, radius: 120, cd: 0, maxCd: 75, drift: false, glow: 'cyan' },
        { id: 'wonder_volcano_arch', name: '🌋 风暴火山拱礁', desc: '游近发掘核心区火山拱门下的隐秘沉金宝箱',
          x: 6180, y: 3260, homeX: 6180, homeY: 3260, radius: 126, cd: 0, maxCd: 95, drift: false, glow: 'magma' },
      ];

      // 4 座可攻城爆破的海上骷髅炮台要塞（2 座守卫 [5] 核心区 + 2 座位于 [4/6] 中危航道！）
      this.forts = [
        { id: 'fort_core_nw',  name: '[5] 核心北翼黑曜炮垒', x: 4680, y: 2880, hp: 460, maxHp: 460, radius: 56, fireCd: 1.55, hitFlash: 0, dead: false, respawnTimer: 0 },
        { id: 'fort_core_se',  name: '[5] 核心南翼龙渊炮垒', x: 6160, y: 4420, hp: 460, maxHp: 460, radius: 56, fireCd: 1.55, hitFlash: 0, dead: false, respawnTimer: 0 },
        { id: 'fort_west',     name: '[4] 香料海盗炮台要塞', x: 2680, y: 3120, hp: 360, maxHp: 360, radius: 56, fireCd: 1.75, hitFlash: 0, dead: false, respawnTimer: 0 },
        { id: 'fort_east',     name: '[6] 黑礁黄金炮台要塞', x: 8860, y: 3820, hp: 400, maxHp: 400, radius: 56, fireCd: 1.70, hitFlash: 0, dead: false, respawnTimer: 0 },
      ];
    }

    getTimePhase() {
      if (this.timeMode === 'day') return 0.2;
      if (this.timeMode === 'sunset') return 0.58;
      if (this.timeMode === 'night') return 0.88;
      return this.dayCycle;
    }

    getTimeLabel() {
      const ph = this.getTimePhase();
      if (ph < 0.45) return { name: '☀️ 晴朗白昼', id: 'day' };
      if (ph < 0.72) return { name: '🌅 浪漫黄昏', id: 'sunset' };
      return { name: '🌙 暖灯夜海 (+30%摸金)', id: 'night' };
    }

    cycleTimeMode() {
      const order = ['auto', 'sunset', 'night', 'day'];
      const idx = order.indexOf(this.timeMode);
      this.timeMode = order[(idx + 1) % order.length];
      return this.timeMode;
    }

    recruitCrew(crewId) {
      const meta = G.CREW_MEMBERS.find((c) => c.id === crewId);
      if (!meta) return { ok: false, msg: '无效船员' };
      if (this.crew.has(crewId)) return { ok: false, msg: '该传奇船员已在舰上！' };
      if (this.gold < meta.price) return { ok: false, msg: `金币不足，还差 ${meta.price - this.gold} G` };
      this.gold -= meta.price;
      this.crew.add(crewId);
      this._recalcPlayerStats(false);
      if (crewId === 'crew_engineer') this.player.hp = Math.min(this.player.maxHp, this.player.hp + 60);
      this.sound.playHorn(true);
      this.saveGame();
      return { ok: true, msg: `🎉 成功招募「${meta.name}」！天赋已永久生效！` };
    }

    hireEscort(escortId) {
      const meta = (G.ESCORT_SHIPS || []).find((e) => e.id === escortId);
      if (!meta) return { ok: false, msg: '无效护航舰型号' };
      if (this.ownedEscorts.has(escortId)) return { ok: false, msg: '该护航僚舰已在你的舰队编队中！' };
      if (this.gold < meta.price) return { ok: false, msg: `金币不足，建造并招募该僚舰还差 ${meta.price - this.gold} G` };
      this.gold -= meta.price;
      this.ownedEscorts.add(escortId);
      this._syncEscorts(true);
      this.checkStoryAndAchievements();
      this.sound.playHorn(true);
      this.sound.playCoin(3);
      this.logVoyage(`⚓ 招募护航僚舰「${meta.name}」加入编队！`);
      this.saveGame();
      return { ok: true, msg: `⚓ 「${meta.name}」已入列！现将紧随旗舰左右伴航并自动开火护航！` };
    }

    healEscorts() {
      for (const esc of this.escorts) {
        esc.dead = false;
        esc.respawnTimer = 0;
        esc.hp = esc.maxHp;
        esc.armorHp = esc.maxArmorHp;
      }
    }

    _syncEscorts(snapToPlayer = false) {
      const p = this.player;
      const keep = [];
      for (const meta of (G.ESCORT_SHIPS || [])) {
        if (!this.ownedEscorts.has(meta.id)) continue;
        let existing = this.escorts.find((e) => e.id === meta.id);
        if (!existing) {
          const back = -Math.cos(p.angle) * 76, backY = -Math.sin(p.angle) * 76;
          const sideX = -Math.sin(p.angle) * meta.side * 74, sideY = Math.cos(p.angle) * meta.side * 74;
          const ship = this.assets.getShipMeta(meta.shipId);
          const armorTier = clamp(Math.round(ship.armorTier || ship.tier || 1), 1, 6);
          const maxArmorHp = G.ARMOR_MAX_BY_TIER[armorTier];
          existing = {
            id: meta.id, name: meta.name, shipId: meta.shipId, side: meta.side,
            armorTier, maxArmorHp, armorHp: maxArmorHp,
            x: clamp(p.x + back + sideX, 120, G.WORLD_W - 120),
            y: clamp(p.y + backY + sideY, 120, G.WORLD_H - 120),
            vx: 0, vy: 0, angle: p.angle,
            hp: meta.hp, maxHp: meta.hp, dmg: meta.dmg, cd: meta.cd, range: meta.range,
            weapon: meta.weapon, radius: 28, fireCd: 0.6, hitFlash: 0,
            dead: false, respawnTimer: 0, wakePhase: Math.random() * 20,
          };
        } else if (snapToPlayer && !existing.dead) {
          existing.x = clamp(p.x - Math.cos(p.angle) * 76 - Math.sin(p.angle) * meta.side * 74, 120, G.WORLD_W - 120);
          existing.y = clamp(p.y - Math.sin(p.angle) * 76 + Math.cos(p.angle) * meta.side * 74, 120, G.WORLD_H - 120);
        }
        keep.push(existing);
      }
      this.escorts = keep;
    }

    _updateEscorts(dt) {
      if (!this.escorts.length) return;
      const p = this.player;
      for (const esc of this.escorts) {
        if (esc.dead) {
          esc.respawnTimer -= dt;
          if (esc.respawnTimer <= 0) {
            esc.dead = false;
            esc.hp = esc.maxHp;
            esc.armorHp = esc.maxArmorHp;
            esc.x = clamp(p.x - Math.cos(p.angle) * 76 - Math.sin(p.angle) * esc.side * 74, 120, G.WORLD_W - 120);
            esc.y = clamp(p.y - Math.sin(p.angle) * 76 + Math.cos(p.angle) * esc.side * 74, 120, G.WORLD_H - 120);
            this.vfx.spawn('sea_splash', esc.x, esc.y + 8, { scale: 0.72, layer: 'water' });
            this.addFloatText(esc.x, esc.y - 38, `⚓ ${esc.name.split(' ')[0]} 整修归队！`, '#7de0dc');
          }
          continue;
        }
        esc.hitFlash = Math.max(0, esc.hitFlash - dt);
        esc.fireCd = Math.max(0, esc.fireCd - dt);

        // 流畅 V 字编队伴航目标点（居玩家左/右后侧）
        const formX = clamp(p.x - Math.cos(p.angle) * 76 - Math.sin(p.angle) * esc.side * 78, 120, G.WORLD_W - 120);
        const formY = clamp(p.y - Math.sin(p.angle) * 76 + Math.cos(p.angle) * esc.side * 78, 120, G.WORLD_H - 120);
        const dx = formX - esc.x, dy = formY - esc.y;
        const dForm = Math.hypot(dx, dy);
        if (dForm > 640) {
          // 远距离传送/撤离后自动瞬时编队跟上
          esc.x = formX; esc.y = formY; esc.vx = 0; esc.vy = 0;
        } else if (dForm > 14) {
          const spd = Math.min(265, Math.max(95, dForm * 2.5));
          const desA = Math.atan2(dy, dx);
          esc.angle += angleDiff(esc.angle, desA) * Math.min(1, dt * 6.5);
          esc.vx = (dx / dForm) * spd;
          esc.vy = (dy / dForm) * spd;
          esc.x = clamp(esc.x + esc.vx * dt, 100, G.WORLD_W - 100);
          esc.y = clamp(esc.y + esc.vy * dt, 100, G.WORLD_H - 100);
          esc.wakePhase = (esc.wakePhase + dt * 16) % 29;
        } else {
          esc.vx *= 0.85; esc.vy *= 0.85;
          esc.angle += angleDiff(esc.angle, p.angle) * Math.min(1, dt * 4);
        }
        this._resolveObstacles(esc, esc.radius);

        // 脱战自动小幅修补僚舰船体
        if (p.combatTimer <= 0 && esc.hp < esc.maxHp) {
          esc.hp = Math.min(esc.maxHp, esc.hp + 5 * dt);
        }

        // 自动索敌开火（优先攻击附近敌对海盗、海怪 Boss、骷髅炮台要塞！）
        if (esc.fireCd <= 0) {
          let target = null, bestD = esc.range;
          for (const e of this.enemies) {
            if (e.faction !== 'hostile') continue;
            const d = dist(esc.x, esc.y, e.x, e.y);
            if (d < bestD) { bestD = d; target = e; }
          }
          for (const b of this.bosses) {
            if (b.dead) continue;
            const d = dist(esc.x, esc.y, b.x, b.y);
            if (d < bestD) { bestD = d; target = b; }
          }
          for (const ft of this.forts) {
            if (ft.dead) continue;
            const d = dist(esc.x, esc.y, ft.x, ft.y);
            if (d < bestD) { bestD = d; target = ft; }
          }
          if (target) {
            esc.fireCd = esc.cd;
            const aim = Math.atan2(target.y - esc.y, target.x - esc.x);
            const mx = esc.x + Math.cos(aim) * 22, my = esc.y + Math.sin(aim) * 22;
            const isFrost = esc.weapon === 'frost';
            this.projectiles.push({
              from: 'player', escort: true, kind: isFrost ? 'frost_shard' : 'cannon',
              x: mx, y: my,
              vx: Math.cos(aim) * (isFrost ? 470 : 450),
              vy: Math.sin(aim) * (isFrost ? 470 : 450),
              dmg: esc.dmg, ammoTier: esc.armorTier, slow: isFrost ? 0.35 : 0,
              range: esc.range + 60, traveled: 0, radius: 9, angle: aim,
            });
            this.vfx.spawn('fx_broadside_flash', mx, my, { scale: 0.4, angle: aim, layer: 'top' });
          }
        }
      }
    }

    buyGood(portId, goodId, grid = this.cargo, placement = null) {
      const gd = G.GOODS_DATA[goodId];
      if (!gd || gd.lootOnly || goodId === FILTER_ID) return { ok: false, msg: '该藏品无法购买！' };
      const port = this.islands.find(i => i.id === portId);
      if (!port || !(this.economy.prices[portId]?.[goodId]?.stock > 0)) return { ok: false, msg: '该货物已售罄！' };
      const price = this.getBuyPriceAdjusted(portId, goodId);
      if (this.gold < price) return { ok: false, msg: '金币不足！' };
      const item = grid.makeItem(goodId, { originPort: portId, originX: port.x, originY: port.y, buyPrice: price });
      const placed = placement ? grid.insertItemAt(item, placement.gx, placement.gy, placement.rotated) : grid.placeAuto(item);
      if (!placed) return { ok: false, msg: '货舱空间不足！' };
      this.gold -= price;
      this.economy.onPlayerBuy(portId, goodId);
      return { ok: true, item, ev: this._recalcPlayerStats(false) };
    }

    getBuyPriceAdjusted(portId, goodId) {
      const raw = this.economy.getBuyPrice(portId, goodId);
      return this.crew.has('crew_trader') ? Math.max(15, Math.round(raw * 0.92)) : raw;
    }

    getSellPriceAdjusted(cargoItem, portId, cargoEval = null) {
      const ev = cargoEval || this.getCombinedEval();
      const hb = this.getHideoutBonuses();
      let val = this.economy.getSellPrice(cargoItem, portId, ev);
      if (this.crew.has('crew_trader')) val = Math.round(val * 1.12);
      if (ev.stats && ev.stats.tradeBonus > 0) val = Math.round(val * (1 + ev.stats.tradeBonus));
      if (hb.sellBonus > 0) val = Math.round(val * (1 + hb.sellBonus));
      if (this.flagId === 'flag_sunhaven') val = Math.round(val * 1.04);
      else if (this.flagId === 'flag_emerald') val = Math.round(val * 1.06);
      else if (this.flagId === 'flag_dragon') val = Math.round(val * 1.10);
      if (this.petId === 'pet_ghostcat') val = Math.round(val * 1.08);
      if (this.squallTimer > 0 && (cargoItem.originPort === 'storm_loot' || cargoItem.originPort === 'wreck_crate')) val = Math.round(val * 1.35);
      return val;
    }

    selectOrBuyPet(petId) {
      const meta = (G.SHIP_PETS || []).find((p) => p.id === petId);
      if (!meta) return { ok: false, msg: '无效伴航宠物' };
      if (!this.ownedPets.has(petId)) {
        if (this.gold < meta.price) return { ok: false, msg: `金币不足，领养「${meta.name}」还差 ${meta.price - this.gold} G` };
        this.gold -= meta.price;
        this.ownedPets.add(petId);
      }
      this.petId = petId;
      this.sound.playHorn(true);
      this.saveGame();
      return { ok: true, msg: `🐾 「${meta.name}」已登船伴航！专属宠伴加成即刻生效！` };
    }

    selectOrBuyFigurehead(figId) {
      const meta = (G.SHIP_FIGUREHEADS || []).find((f) => f.id === figId);
      if (!meta) return { ok: false, msg: '无效船首像' };
      if (!this.ownedFigureheads.has(figId)) {
        if (this.gold < meta.price) return { ok: false, msg: `金币不足，锻造「${meta.name}」还差 ${meta.price - this.gold} G` };
        this.gold -= meta.price;
        this.ownedFigureheads.add(figId);
      }
      this.figureheadId = figId;
      this.sound.playHorn(true);
      this.saveGame();
      return { ok: true, msg: `🦁 已为旗舰装上「${meta.name}」！流派灵魂特效已激活！` };
    }

    selectOrBuyFlag(flagId) {
      const meta = G.SHIP_FLAGS.find((f) => f.id === flagId);
      if (!meta) return { ok: false, msg: '无效旗帜' };
      if (!this.ownedFlags.has(flagId)) {
        if (meta.requireBoss && (this.economy.stats.bossesSlain || 0) < 1) {
          return { ok: false, msg: '需在风暴区击败任意深海海怪 Boss 即可免费解锁「碧海龙王传世旗」！' };
        }
        if (this.gold < meta.price) return { ok: false, msg: `金币不足，定制该旗帜还差 ${meta.price - this.gold} G` };
        this.gold -= meta.price;
        this.ownedFlags.add(flagId);
      }
      this.flagId = flagId;
      this.sound.playHorn(true);
      this.saveGame();
      return { ok: true, msg: `🚩 已升起「${meta.name}」！战术旗帜天赋即时生效！` };
    }

    buyBlackMarketCrate() {
      const cost = 12000;
      if (this.gold < cost) return { ok: false, msg: `金币不足，开启黑市走私盲盒需要 ${G.formatGold(cost)}！` };
      const r = Math.random();
      let pick = 'good_pearl';
      if (r < 0.01) {
        const reds = ['good_ocean_tear', 'good_chest', 'good_royal_crown'];
        pick = reds[Math.floor(Math.random() * reds.length)];
      } else if (r < 0.11) {
        const golds = ['good_relic', 'good_dragonscale', 'good_chalice'];
        pick = golds[Math.floor(Math.random() * golds.length)];
      } else if (r < 0.52) {
        const purples = ['good_pearl', 'good_contraband', 'good_cat_idol'];
        pick = purples[Math.floor(Math.random() * purples.length)];
      } else {
        const blues = ['good_ambrosia', 'good_star_chart', 'good_goldbar', 'kit_t3'];
        pick = blues[Math.floor(Math.random() * blues.length)];
      }
      const added = this.addSmartItem(pick, { originPort: 'port_blackmarket', originX: 3420, originY: 2440, buyPrice: cost });
      if (!added) return { ok: false, msg: '对应货舱空间不足！请先清理空位！' };
      this.gold -= cost;
      this.mysteryCratesOpened++;
      this._recalcPlayerStats(false);
      const tier = G.getItemTier(pick);
      this.sound.playTierReveal(tier.id);
      this.sound.playCoin(3);
      const meta = this.assets.getItemMeta(pick);
      this.saveGame();
      return { ok: true, itemId: pick, itemName: meta ? meta.name : pick, msg: `🎁 黑市走私盲盒开出【${tier.name}】「${meta ? meta.name : pick}」！` };
    }

    spawnParticles(x, y, count, color, speed = 120, size = 4) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length > 220) this.particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.85);
        this.particles.push({
          x, y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color, size: size * (0.7 + Math.random() * 0.6),
          age: 0, life: 0.35 + Math.random() * 0.35,
        });
      }
    }

    getCaptainRank() {
      const worth = this.gold + this.getTotalLootWorth();
      const bosses = this.economy.stats.bossesSlain || 0;
      if (this.shipId === 'ship_galleon' || this.shipId === 'ship_leviathan' || worth >= 16000 || bosses >= 2) {
        return { title: '传奇海王', color: '#ffe57f', icon: 'rank_seaking' };
      }
      if (worth >= 6000 || bosses >= 1) return { title: '碧海大亨', color: '#ffad54', icon: 'rank_tycoon' };
      if (worth >= 2000 || this.economy.stats.piratesSunk >= 2) return { title: '黄金船长', color: '#7de0dc', icon: 'rank_captain' };
      return { title: '见习船长', color: '#c7d6ef', icon: 'rank_novice' };
    }

    setWaypoint(wx, wy) {
      if (wx == null) { this.waypoint = null; this.autoPilot = false; return; }
      this.waypoint = { x: clamp(wx, 100, G.WORLD_W - 100), y: clamp(wy, 100, G.WORLD_H - 100) };
      this.sound.playSnap(false);
    }

    toggleCameraZoom() {
      this.cam.targetZoom = (this.cam.targetZoom || 1.0) < 0.95 ? 1.0 : 0.80;
      this.sound.playSnap(this.cam.targetZoom < 0.95);
      return this.cam.targetZoom < 0.95;
    }

    getSaveSummary() {
      try {
        const raw = localStorage.getItem(G.SAVE_KEY);
        if (!raw) return null;
        const d = JSON.parse(raw);
        const sm = this.assets.getShipMeta(d.shipId || 'ship_sloop');
        const total = (G.CHART_COLS || 28) * (G.CHART_ROWS || 18);
        const chartPct = Array.isArray(d.exploredCells) ? Math.min(100, Math.round((d.exploredCells.length / total) * 100)) : 0;
        const fleetCount = Array.isArray(d.shipyardFleet) ? d.shipyardFleet.length : (Array.isArray(d.ownedShips) ? d.ownedShips.length : 2);
        const stashCount = Array.isArray(d.stashFloors)
          ? d.stashFloors.reduce((s, fl) => s + (Array.isArray(fl && fl.items) ? fl.items.length : 0), 0)
          : (d.stash && Array.isArray(d.stash.items) ? d.stash.items.length : 0);
        return {
          gold: d.gold || 0,
          shipId: d.shipId || 'ship_sloop',
          shipName: sm ? sm.name : '翡翠轻帆船',
          shipSprite: sm && sm.dirs && sm.dirs.e ? sm.dirs.e.file : 'assets/pxl/out/ships_player/sprites/ship_sloop_e.png',
          fleetCount,
          extractCount: d.extractCount || 0,
          stashCount,
          chartPct,
        };
      } catch (_) { return null; }
    }

    toggleAutoPilot() {
      if (!this.waypoint) {
        this.autoPilot = false;
        return { ok: false, active: false, msg: '先点击小地图、大地图(V)或顶部商讯条设好金色航标，再按 [H] 开启自动领航！' };
      }
      this.autoPilot = !this.autoPilot;
      this.sound.playSnap(this.autoPilot);
      return { ok: true, active: this.autoPilot, msg: this.autoPilot ? '🧭 自动领航已开启！松开键盘也会自动驶向金色航标（按 WASD 随时接管）！' : '🧭 已关闭自动领航，切回手动掌舵' };
    }

    spawnRipple(x, y, maxR = 46, color = '#7de0dc') {
      if (this.ripples.length > 48) this.ripples.shift();
      this.ripples.push({ x, y, r: 8, maxR, color, age: 0, life: 0.72 });
    }

    _spawnInitialEcosystem() {
      // 九宫格严格分阶生态：
      // - 四角 [1, 3, 7, 9]：仅刷 1级 & 2级船（每角 1艘1级 + 1艘2级 = 8 艘）
      // - 四正 [2, 4, 6, 8]：仅刷 3级 & 4级船（每区 1艘3级 + 1艘4级 = 8 艘）
      // - 正中 [5] 核心区：强力 5级 & 6级重甲旗舰（2艘5级 + 2艘6级 = 4 艘！）
      for (const num of G.SPAWN_SECTOR_NUMS) {
        this._spawnShipForSector(num, { tier: 1 });
        this._spawnShipForSector(num, { tier: 2 });
      }
      for (const num of G.MID_SECTOR_NUMS) {
        this._spawnShipForSector(num, { tier: 3 });
        this._spawnShipForSector(num, { tier: 4 });
      }
      this._spawnShipForSector(5, { tier: 5 });
      this._spawnShipForSector(5, { tier: 5 });
      this._spawnShipForSector(5, { tier: 6 });
      this._spawnShipForSector(5, { tier: 6 });

      const pool = ['monster_lavaturtle', 'monster_whale_phantom', 'monster_frostcrab', 'monster_serpent'];
      const sectors = [...G.MID_SECTOR_NUMS];
      const draw = list => list.splice(Math.floor(Math.random() * list.length), 1)[0];
      for (let i = 0; i < 4; i++) {
        const sec = G.getSectorByNum(i ? draw(sectors) : 5);
        const { x, y } = this._openSeaPoint(sec, true);
        this.bosses.push(this._makeBoss(i ? draw(pool) : 'monster_kraken', x, y));
      }

      // 九宫格海面无主沉船残骸箱（四角白绿蓝试水 + 四正精英箱 + 核心区绝密大红宝库！）
      this.spawnWreckCrate(2180, 1540, { grade: 'std', danger: 0, name: '[7] 晨光失事商船残骸' });
      this.spawnWreckCrate(2620, 3640, { grade: 'elite', danger: 2, name: '[4] 香料海精英军械箱' });
      this.spawnWreckCrate(8160, 3620, { grade: 'elite', danger: 2, name: '[6] 黑礁海盗秘密军械箱' });
      this.spawnWreckCrate(5180, 3560, { grade: 'boss', danger: 3, name: '[5] 核心区绝密大红宝库' });
      this.spawnWreckCrate(5720, 3760, { grade: 'boss', danger: 3, name: '[5] 龙渊旗舰重装残骸' });
      this.spawnLoot(1920, 1380, 'good_rum', false);
      this.spawnLoot(2320, 3420, 'good_spice', false);
    }

    _makeBoss(id, x, y) {
      const meta = this.assets.manifest.monsters.find((m) => m.id === id);
      const { num, isCore } = G.getSectorAt(x, y);
      const armorTier = isCore ? 6 : 5;
      const maxArmorHp = isCore ? 950 : 650;
      const maxHp = isCore ? 1800 : 1150 + Math.floor(Math.random() * 251);
      return {
        id,
        name: meta ? meta.name : id,
        armorTier, maxArmorHp, armorHp: maxArmorHp, sectorNum: num,
        x, y, homeX: x, homeY: y,
        vx: 0, vy: 0,
        hp: maxHp, maxHp,
        radius: 56,
        attackCd: 1.56,
        hitFlash: 0,
        respawnTimer: 0,
        dead: false,
        enraged: false,
        phase: Math.random() * 10,
      };
    }

    // 按明确战船等级 (1~6级) 分配严格匹配的实装火炮、战斗配件与穿甲弹药！
    _rollShipLoadoutForTier(tier, role = 'pirate') {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      if (tier <= 1) {
        return {
          weapons: [pick(['mod_swivel', 'mod_musket_rack'])],
          mods: [pick(['mod_lantern', 'mod_repair'])],
          ammoId: 'ammo_t1',
          ammoQty: 26,
        };
      }
      if (tier === 2) {
        return {
          weapons: [pick(['mod_culverin', 'mod_chain_shot', 'mod_cannon'])],
          mods: [pick(['mod_powder', 'mod_repair', 'mod_smoke_gen'])],
          ammoId: 'ammo_t2',
          ammoQty: 28,
        };
      }
      if (tier === 3) {
        return {
          weapons: [pick(['mod_carronade', 'mod_scatter', 'mod_twin_brass', 'mod_harpoon']), 'mod_swivel'],
          mods: [pick(['mod_sail', 'mod_armor', 'mod_powder'])],
          ammoId: 'ammo_t3',
          ammoQty: 30,
        };
      }
      if (tier === 4) {
        return {
          weapons: [pick(['mod_freezer', 'mod_flamethrower', 'mod_mortar']), pick(['mod_carronade', 'mod_twin_brass'])],
          mods: [pick(['mod_armor', 'mod_powder', 'mod_spyglass'])],
          ammoId: 'ammo_t4',
          ammoQty: 30,
        };
      }
      if (tier === 5) {
        return {
          weapons: [pick(['mod_trident', 'mod_flamethrower', 'mod_mortar']), pick(['mod_freezer', 'mod_mortar'])],
          mods: [pick(['mod_aegis_shield', 'mod_spyglass', 'mod_powder'])],
          ammoId: 'ammo_t5',
          ammoQty: 10,
        };
      }
      // Tier 6 核心终极 6 级红甲战列旗舰！
      return {
        weapons: [pick(['mod_soul_cannon', 'mod_trident']), pick(['mod_mortar', 'mod_flamethrower'])],
        mods: [pick(['mod_aegis_shield', 'mod_overclock_turbine'])],
        ammoId: 'ammo_t6',
        ammoQty: 5,
      };
    }

    // 在指定九宫格区块 [1..9] 内生成严格匹配该区块等级的战船（1/3/7/9=1~2级 · 2/4/6/8=3~4级 · 5=5~6级！）
    _spawnShipForSector(sectorNum, opts = {}) {
      const sec = G.getSectorByNum(sectorNum);
      const minT = sec.minTier || 1;
      const maxT = sec.maxTier || 2;
      const tier = opts.tier != null
        ? Math.max(minT, Math.min(maxT, Math.round(opts.tier)))
        : (Math.random() < 0.5 ? minT : maxT);
      const x = opts.x != null
        ? clamp(opts.x, sec.x0 + 180, sec.x1 - 180)
        : (sec.x0 + 260 + Math.random() * (sec.x1 - sec.x0 - 520));
      const y = opts.y != null
        ? clamp(opts.y, sec.y0 + 180, sec.y1 - 180)
        : (sec.y0 + 240 + Math.random() * (sec.y1 - sec.y0 - 480));
      const role = opts.role || (
        tier >= 5 ? 'ghost'
          : (tier === 4 ? 'ironclad'
          : (tier === 3 ? (Math.random() < 0.5 ? 'raider' : 'pirate')
          : (opts.forceHostile ? 'pirate' : (Math.random() < 0.35 ? 'merchant' : 'pirate'))))
      );
      return this._spawnAIShip(role, x, y, { forcedTier: tier, sector: sec, forceHostile: !!opts.forceHostile, name: opts.name });
    }

    _spawnAIShip(role, spawnX = null, spawnY = null, extra = {}) {
      // 1. 决定所在九宫格区块与严格等级（若未指定坐标，自动匹配角色所属区块！）
      let sec = extra.sector || null;
      if (!sec) {
        if (spawnX != null && spawnY != null) {
          sec = G.getSectorAt(spawnX, spawnY);
        } else if (role === 'ghost') {
          sec = G.getSectorByNum(5);
        } else if (role === 'ironclad' || role === 'raider') {
          sec = G.getSectorByNum(G.MID_SECTOR_NUMS[Math.floor(Math.random() * G.MID_SECTOR_NUMS.length)]);
        } else if (role === 'merchant') {
          sec = G.getSectorByNum(G.SPAWN_SECTOR_NUMS[Math.floor(Math.random() * G.SPAWN_SECTOR_NUMS.length)]);
        } else {
          // pirate: 55% 在 1/3/7/9 起步角，45% 在 2/4/6/8 中危区
          const pool = Math.random() < 0.55 ? G.SPAWN_SECTOR_NUMS : G.MID_SECTOR_NUMS;
          sec = G.getSectorByNum(pool[Math.floor(Math.random() * pool.length)]);
        }
      }
      const x = clamp(spawnX != null ? spawnX : (sec.x0 + 260 + Math.random() * (sec.x1 - sec.x0 - 520)), sec.x0 + 160, sec.x1 - 160);
      const y = clamp(spawnY != null ? spawnY : (sec.y0 + 240 + Math.random() * (sec.y1 - sec.y0 - 480)), sec.y0 + 160, sec.y1 - 160);
      sec = G.getSectorAt(x, y);

      // 2. 严格锁定护甲等级在区块允许范围 [sec.minTier .. sec.maxTier] 内！
      let desiredTier = extra.forcedTier != null ? extra.forcedTier : (
        role === 'ghost' ? (Math.random() < 0.5 ? 6 : 5)
          : (role === 'ironclad' ? 4
          : (role === 'raider' ? 3
          : (role === 'merchant' ? 1 : (Math.random() < 0.5 ? sec.minTier : sec.maxTier))))
      );
      const armorTier = Math.max(sec.minTier, Math.min(sec.maxTier, Math.round(desiredTier)));
      const danger = sec.danger;

      // 3. 按严格等级选择对应外形的船只精灵与基础属性
      const shipByTier = {
        1: role === 'merchant' ? 'ship_skiff' : 'ship_skiff',
        2: role === 'merchant' ? 'ship_sloop' : 'ship_pirate',
        3: role === 'raider' ? 'ship_raider' : (Math.random() < 0.5 ? 'ship_clipper' : 'ship_pirate'),
        4: Math.random() < 0.55 ? 'ship_ironclad' : 'ship_frigate',
        5: Math.random() < 0.55 ? 'ship_ghost' : 'ship_galleon',
        6: Math.random() < 0.5 ? 'ship_leviathan' : 'ship_ghost',
      };
      const shipId = shipByTier[armorTier] || 'ship_pirate';
      const meta = this.assets.getShipMeta(shipId);
      const loadout = this._rollShipLoadoutForTier(armorTier, role);

      const faction = (!extra.forceHostile && role === 'merchant') ? 'neutral' : 'hostile';
      const lootPool = armorTier >= 5
        ? ['good_relic', 'good_chest', 'good_dragonscale', 'good_pearl']
        : (armorTier >= 3 ? ['good_contraband', 'good_goldbar', 'good_pearl', 'good_ambergris'] : ['good_rum', 'good_spice', 'good_silk', 'good_tuna']);

      const hasArmorMod = loadout.mods.includes('mod_armor');
      const hasSailMod = loadout.mods.includes('mod_sail') || loadout.mods.includes('mod_overclock_turbine');
      const maxArmorHp = G.ARMOR_MAX_BY_TIER[armorTier] + (hasArmorMod ? 45 : 0);
      const hpByTier = { 1: 115, 2: 185, 3: 300, 4: 450, 5: 660, 6: 920 };
      const maxHp = Math.round((hpByTier[armorTier] || 200) * (role === 'merchant' ? 0.92 : 1.0)) + (hasArmorMod ? 55 : 0);
      const spdByTier = { 1: 132, 2: 148, 3: 178, 4: 196, 5: 182, 6: 164 };
      const speed = (spdByTier[armorTier] || 155) + (hasSailMod ? 18 : 0);

      const weaponSlots = loadout.weapons.map((wid, idx) => ({
        id: wid,
        timer: 0.45 + idx * 0.35 + Math.random() * 0.35,
      }));
      const firstMeta = this.assets.getItemMeta(loadout.weapons[0]);
      const ammoMeta = G.AMMO_TYPES && G.AMMO_TYPES[loadout.ammoId];
      const weaponLabel = `${firstMeta ? firstMeta.name.slice(0, 6) : '舷炮'}${loadout.weapons.length > 1 ? '+' : ''}·${ammoMeta ? ammoMeta.short : '1级弹'}`;
      const maxWeaponRange = loadout.weapons.reduce((mx, wid) => Math.max(mx, (G.MODULES_DATA[wid]?.range || 380)), 340);

      const tierNames = {
        1: role === 'merchant' ? '轻型商帆艇' : '近海劫掠艇',
        2: role === 'merchant' ? '武装商队船' : '绿甲海盗船',
        3: role === 'raider' ? '蓝甲突击快艇' : '精锐海盗巡洋舰',
        4: '紫甲重装猎舰',
        5: '金甲核心幽灵舰',
        6: '红甲龙渊终极战列舰',
      };

      const ship = {
        uid: Math.random().toString(36).slice(2, 9),
        role,
        shipId,
        armorTier,
        homeSectorNum: sec.num,
        name: extra.name || tierNames[armorTier] || meta.name,
        faction,
        danger,
        loadoutWeapons: loadout.weapons,
        loadoutMods: loadout.mods,
        ammoId: loadout.ammoId,
        ammoQty: loadout.ammoQty,
        weaponSlots,
        weaponLabel,
        maxWeaponRange,
        x,
        y,
        vx: 0, vy: 0,
        angle: Math.random() * Math.PI * 2,
        hp: maxHp,
        maxHp,
        maxArmorHp, armorHp: maxArmorHp,
        chaseTimer: 0, smokeTimer: 0, returnTimer: 0,
        speed: speed * (role === 'merchant' ? 0.86 : 1.0),
        radius: armorTier >= 5 ? 38 : 34,
        fireCd: 1.2 + Math.random() * 0.6,
        alerted: false,
        destX: sec.x0 + 280 + Math.random() * (sec.x1 - sec.x0 - 560),
        destY: sec.y0 + 260 + Math.random() * (sec.y1 - sec.y0 - 520),
        lootPool,
        pulledOnce: false,
        hitFlash: 0,
        slowTimer: 0,
        wakePhase: Math.random() * 29,
      };
      this._resolveObstacles(ship, ship.radius + 14);
      if (this.enemies.length >= 28) {
        let farIdx = -1, farD = -1;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (this.gauntlet && this.gauntlet.active && this.gauntlet.enemies.includes(e)) continue;
          const d = dist(e.x, e.y, this.player.x, this.player.y);
          if (d > farD) { farD = d; farIdx = i; }
        }
        if (farIdx >= 0) this.enemies.splice(farIdx, 1);
      }
      this.enemies.push(ship);
      return ship;
    }

    spawnLoot(x, y, itemId, isLegendary = false, isVault = false) {
      if (this.loots.length >= 32) this.loots.splice(0, this.loots.length - 31);
      this.loots.push({
        uid: Math.random().toString(36).slice(2, 9),
        x: clamp(x, 160, G.WORLD_W - 160),
        y: clamp(y, 160, G.WORLD_H - 160),
        itemId,
        isLegendary: isLegendary || itemId === 'good_chest' || itemId === 'good_relic',
        isVault,
        age: 0,
        life: 165,
        phase: Math.random() * 6,
      });
    }

    addFloatText(x, y, text, color = '#ffe38f', scale = 1) {
      this.floatTexts.push({ x, y, vy: -38, text, color, scale, age: 0, life: 1.35 });
    }

    logVoyage(entry) {
      const mins = Math.floor(this.time / 60);
      const secs = Math.floor(this.time % 60);
      const stamp = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      this.voyageLog.unshift(`[${stamp}] ${entry}`);
      if (this.voyageLog.length > 14) this.voyageLog.length = 14;
    }

    resolveEncounter(encId, choice) {
      const enc = (G.ENCOUNTERS || []).find((e) => e.id === encId);
      this.pendingEncounter = null;
      if (!enc) return { ok: false, msg: '无效奇遇事件' };
      const p = this.player;
      let msg = '';
      if (enc.id === 'enc_distress') {
        if (choice === 'A' && this.gold >= 100) {
          this.gold -= 100;
          this.wantedHeat = Math.max(0, this.wantedHeat - 30);
          const gifts = ['good_silk', 'good_ambrosia', 'good_ambergris'];
          const pick = gifts[Math.floor(Math.random() * gifts.length)];
          const added = this.cargo.addItem(pick, { originPort: 'bottle_gift', originX: p.x, originY: p.y, buyPrice: 0 });
          if (!added) this.gold += 340;
          const m = this.assets.getItemMeta(pick);
          msg = added ? `🤝 义举得报！获赠「${m ? m.name : pick}」且悬赏通缉 -30！` : '🤝 义举得报！获赠感谢金 +340G 且悬赏通缉 -30！';
        } else {
          this.gold += 260;
          this.wantedHeat = Math.min(100, this.wantedHeat + 15);
          msg = '💰 打捞弃货入袋 +260G！（悬赏通缉略升 +15）';
        }
      } else if (enc.id === 'enc_map') {
        if (choice === 'A') {
          const rx = clamp(p.x + (Math.random() < 0.5 ? -420 : 420), 480, G.WORLD_W - 480);
          const ry = clamp(p.y + (Math.random() - 0.5) * 480, 380, G.WORLD_H - 380);
          const pick = Math.random() < 0.55 ? 'good_chest' : 'good_relic';
          this.spawnLoot(rx, ry, pick, true, true);
          this.setWaypoint(rx, ry);
          msg = '🧭 藏宝图已标出「黄金秘宝浮箱」精确坐标！跟着金色箭头去捞宝吧！';
        } else {
          this.gold += 220;
          msg = '🪙 藏宝图转手售出，稳赚 +220G！';
        }
      } else if (enc.id === 'enc_mermaid') {
        if (choice === 'A') {
          p.hp = p.maxHp; p.burnTimer = 0;
          this.turtleBlessTimer = Math.max(this.turtleBlessTimer, 20);
          msg = '🐚 人鱼歌谣抚平了船体创伤！全船满血 + 20 秒 +22% 顺风疾速！';
        } else {
          const added = this.cargo.addItem('good_pearl', { originPort: 'mermaid_bottle', originX: p.x, originY: p.y, buyPrice: 0 });
          if (!added) this.gold += 360;
          msg = added ? '💎 收入 1 颗璀璨「深海夜明珠」进货舱！' : '💎 货舱已满，夜明珠现场折现 +360G！';
        }
      } else if (enc.id === 'enc_royal') {
        if (choice === 'A') {
          this.wantedHeat = 0;
          this.obeliskBuffTimer = Math.max(this.obeliskBuffTimer, 30);
          msg = '⚓ 皇家特许生效！悬赏通缉全部清零，并获 30 秒 +35% 炮火增幅！';
        } else {
          this.gold += 240;
          msg = '💰 领取皇家航行津贴 +240G！';
        }
      } else if (enc.id === 'enc_craft') {
        if (choice === 'A') {
          const mods = ['mod_powder', 'mod_repair', 'mod_lantern', 'mod_magnet'];
          const pick = mods[Math.floor(Math.random() * mods.length)];
          const added = this.addSmartItem(pick);
          if (!added) this.gold += 280;
          const m = this.assets.getItemMeta(pick);
          msg = added ? `🔧 免费装配铁锚实验件「${m ? m.name : pick}」至独立武器库！` : '🔧 武器库已满，实验件折算酬金 +280G！';
        } else {
          this.gold += 280;
          msg = '📜 图纸寄回铁锚船坞，获得工匠酬金 +280G！';
        }
      } else {
        if (choice === 'A') {
          if (Math.random() < 0.65) {
            const added = this.cargo.addItem('good_dragonscale', { originPort: 'ghost_bet', originX: p.x, originY: p.y, buyPrice: 0 });
            if (!added) this.gold += 520;
            msg = added ? '🎲 豪赌大胜！幽灵船长震撼赐予稀世神材「海龙翠鳞」！' : '🎲 豪赌大胜！赢得幽灵船长秘藏 +520G！';
          } else {
            const gh = this._spawnAIShip('ghost');
            gh.x = clamp(p.x + 360, 420, G.WORLD_W - 420); gh.y = clamp(p.y + 120, 360, G.WORLD_H - 360);
            gh.alerted = true;
            msg = '👻 赌约引来了一艘满载秘宝的「幽灵风暴舰」！击沉它就能夺走双倍宝藏！';
          }
        } else {
          p.hp = Math.min(p.maxHp, p.hp + 40);
          this.gold += 150;
          msg = '🎩 优雅致敬！幽灵船长回赠 +40HP 与 150G 古银币！';
        }
      }
      this.economy.recordEvent('gold', this.gold);
      this._recalcPlayerStats(false);
      this.sound.playCoin(3);
      this.vfx.spawn('fx_gold_fountain', p.x, p.y - 12, { scale: 0.95, layer: 'top' });
      this.logVoyage(msg.slice(0, 34));
      this.saveGame();
      return { ok: true, msg };
    }

    _recalcPlayerStats(healToFull = false) {
      const meta = this.assets.getShipMeta(this.shipId);
      const ev = this.getCombinedEval();
      const hb = this.getHideoutBonuses();
      const prevMax = this.player.maxHp || meta.hp;
      const crewHp = this.crew.has('crew_engineer') ? 60 : 0;
      this.player.maxHp = meta.hp + ev.stats.hpBonus + crewHp + hb.hpBonus;
      if (healToFull) this.player.hp = this.player.maxHp;
      else this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.max(0, this.player.maxHp - prevMax));
      const p = this.player;
      p.armorTier = clamp(Math.round(meta.armorTier || meta.tier || 1), 1, 6);
      p.maxArmorHp = G.ARMOR_MAX_BY_TIER[p.armorTier] + (this.armory.items.some(it => it.id === 'mod_armor') ? 45 : 0);
      p.armorHp = healToFull ? p.maxArmorHp : Math.min(p.maxArmorHp, p.armorHp ?? 0);
      const prevMaxSh = this.player.maxShield || 0;
      this.player.maxShield = ev.stats.shieldBonus || 0;
      if (healToFull || this.player.maxShield > prevMaxSh) this.player.shield = this.player.maxShield;
      else this.player.shield = Math.min(this.player.maxShield, this.player.shield || 0);
      this.economy.recordEvent('synergy', ev.stats.synergyCount);
      this.economy.recordEvent('gold', this.gold);
      return ev;
    }

    upgradeShip(shipId) {
      const meta = this.assets.getShipMeta(shipId);
      if (!meta || meta.role !== 'player') return { ok: false, msg: '无效船型' };
      const existing = (this.shipyardFleet || []).find((s) => s.shipId === shipId);
      if (existing) {
        return this.selectDockedShip(existing.uid);
      }
      return this.buyShipToShipyard(shipId, true);
    }

    // 触发技能：顺风疾驰 (Space) —— 必须在武器库装备「疾风副帆」或「蒸汽涡轮增压器」方可使用！
    triggerDash() {
      if (this.paused || this.dockedPort || this.player.dashCd > 0) return false;
      const ev = this.getCombinedEval();
      if (!ev.stats.hasDashMod) {
        if (this.callbacks.onToast) this.callbacks.onToast('未装技能配件', 'warn');
        return false;
      }
      const hb = this.getHideoutBonuses();
      this.player.dashTimer = 0.72 + ev.stats.dashBonus;
      const baseCd = this.crew.has('crew_navigator') ? 2.85 : 3.8;
      this.player.dashCd = Math.max(1.2, baseCd * (1 - (ev.stats.dashCdReduce || 0)) * (1 - hb.dashCdPct));
      this.sound.playDash();
      const bx = this.player.x - Math.cos(this.player.angle) * 24;
      const by = this.player.y - Math.sin(this.player.angle) * 20;
      this.vfx.spawn('fx_tailwind_burst', bx, by, { scale: 1.25, angle: this.player.angle, layer: 'top' });
      this.vfx.spawn('sea_splash', this.player.x, this.player.y + 12, { scale: 0.55, layer: 'water' });
      return true;
    }

    // 港口限时跑商特快急单（不占货舱格！自动标航标、准时送达立奖巨金，提前 40% 时间送达再加 20% 极速奖金！）
    getCourierOfferForPort(portId) {
      const from = this.economy.tradePorts.find((p) => p.id === portId);
      if (!from) return null;
      const others = this.economy.tradePorts.filter((p) => p.id !== portId);
      const idx = (Math.floor(this.time / 45) + this.couriersCompleted + portId.length) % others.length;
      const dest = others[idx];
      const d = dist(from.x, from.y, dest.x, dest.y);
      const isDanger = dest.zone === 'danger';
      const reward = Math.round((320 + d * 0.16) * (isDanger ? 1.25 : 1.0));
      const totalTime = Math.round(Math.max(68, Math.min(125, d / 26 + 22)));
      return { fromPort: from.id, toPort: dest.id, toName: dest.name, toX: dest.x, toY: dest.y, reward, totalTime, isDanger };
    }

    acceptCourier(portId) {
      if (this.courier) return { ok: false, msg: `你身上已有一份送往「${this.courier.toName}」的急单，先交付完成吧！` };
      const offer = this.getCourierOfferForPort(portId);
      if (!offer) return { ok: false, msg: '本港暂无急单' };
      this.courier = { ...offer, timeLeft: offer.totalTime };
      this.setWaypoint(offer.toX, offer.toY);
      this.sound.playHorn(false);
      return { ok: true, courier: this.courier, msg: `⚡ 已接取特快急单：限时 ${offer.totalTime}s 驶抵「${offer.toName}」领取 +${offer.reward}G！（金色航标已自动标好！）` };
    }

    checkCourierDelivery(portId) {
      if (!this.courier || this.courier.toPort !== portId) return null;
      const c = this.courier;
      this.courier = null;
      const fast = c.timeLeft >= c.totalTime * 0.4;
      const payout = fast ? Math.round(c.reward * 1.2) : c.reward;
      this.gold += payout;
      this.couriersCompleted++;
      this.economy.recordEvent('gold', this.gold);
      this.sound.playHorn(true);
      this.sound.playCoin(4);
      this.saveGame();
      return { payout, fast, toName: c.toName };
    }

    // 主动技 Q：释放海雾烟幕 —— 必须在武器库装备「海雾烟幕发生器」方可使用！
    triggerSmokescreen() {
      if (this.paused || this.dockedPort || this.player.smokeCd > 0) return false;
      const ev = this.getCombinedEval();
      if (!ev.stats.hasSmokeMod) {
        if (this.callbacks.onToast) this.callbacks.onToast('未装技能配件', 'warn');
        return false;
      }
      this.player.smokeCd = this.flagId === 'flag_ghost' ? 9.75 : 13;
      this.smokes.push({ x: this.player.x, y: this.player.y, radius: 175, life: 6.5, age: 0 });
      this.vfx.spawn('fx_smokescreen', this.player.x, this.player.y, { scale: 1.15, layer: 'top', fps: 8 });
      this.sound.playSmoke();
      return true;
    }

    // 主动技 E：投放潜航鱼雷水雷 —— 必须在武器库装备「潜航鱼雷水雷架」方可使用！
    triggerMine() {
      if (this.paused || this.dockedPort || this.player.mineCd > 0) return false;
      const ev = this.getCombinedEval();
      if (!ev.stats.hasTorpedoMod) {
        if (this.callbacks.onToast) this.callbacks.onToast('未装技能配件', 'warn');
        return false;
      }
      this.player.mineCd = 9.5;
      const bx = this.player.x - Math.cos(this.player.angle) * 42;
      const by = this.player.y - Math.sin(this.player.angle) * 42;
      this.mines.push({ x: bx, y: by, age: 0, armTime: 0.45, life: 28, radius: 42, dmg: 185, armorPen: 0.78 });
      this.sound.playTorpedo();
      this.vfx.spawn('sea_splash', bx, by, { scale: 0.5, layer: 'water' });
      return true;
    }

    // 每次按 F 只选一个耐久池，读条中途不切换。
    triggerRepair() {
      if (this.paused || this.dockedPort) return false;
      if (this.repairChannel) {
        this.cancelRepairChannel();
        return true;
      }
      const p = this.player;
      const repairType = p.hp < p.maxHp - 0.5 ? 'hp' : 'armor';
      const missing = repairType === 'hp' ? p.maxHp - p.hp : p.maxArmorHp - p.armorHp;
      if (missing <= 0.5) return false;
      const kits = this.getCarriedRepairKits(false);
      if (!kits.length) {
        this.callbacks.onToast?.('未携带维修包', 'warn');
        return false;
      }
      const pick = kits[0];
      const kt = pick.meta;
      const figBoost = this.figureheadId === 'fig_mermaid' ? 1.2 : 1.0;
      const healPerSec = Math.round(kt.healPerSec * figBoost);
      const plannedHeal = Math.min(pick.item.hpLeft, missing);
      this.repairChannel = {
        active: true,
        repairType,
        itemUid: pick.item.uid,
        gridKey: pick.gridKey,
        kitId: kt.id,
        kitName: kt.name,
        kitShort: kt.short,
        kitColor: kt.color,
        healPerSec,
        healedSoFar: 0,
        plannedHeal,
        fxTimer: 0,
      };
      this.sound.playRepairTick();
      return true;
    }

    cancelRepairChannel(reason = '') {
      if (!this.repairChannel) return;
      this.repairChannel = null;
      if (reason) this.addFloatText(this.player.x, this.player.y - 40, reason, '#cbd5e1', 0.92);
    }

    _updateRepairChannel(dt) {
      const rc = this.repairChannel;
      if (!rc) return;
      const gr = this.getGridByKey(rc.gridKey);
      const kitItem = gr ? gr.items.find((x) => x.uid === rc.itemUid && x.kind === 'kit') : null;
      const kt = G.REPAIR_KITS && G.REPAIR_KITS[rc.kitId];
      if (!kitItem || !kt || !(kitItem.hpLeft > 0)) {
        this.cancelRepairChannel();
        return;
      }
      const p = this.player;
      const hull = rc.repairType === 'hp';
      const key = hull ? 'hp' : 'armorHp';
      const max = hull ? p.maxHp : p.maxArmorHp;
      const need = Math.max(0, max - p[key]);
      rc.plannedHeal = rc.healedSoFar + Math.min(kitItem.hpLeft, need);
      const step = Math.min(dt * rc.healPerSec, kitItem.hpLeft, need);
      p[key] = Math.min(max, p[key] + step);
      kitItem.hpLeft = Math.max(0, kitItem.hpLeft - step);
      rc.healedSoFar += step;
      if (kt.cureBurn && this.player.burnTimer > 0) this.player.burnTimer = 0;
      if (kt.cureSlow && this.player.slowTimer > 0) this.player.slowTimer = 0;

      rc.fxTimer += dt;
      if (rc.fxTimer >= 0.72) {
        rc.fxTimer = 0;
        this.sound.playRepairTick();
        this.vfx.spawn('fx_ship_repair', this.player.x, this.player.y, { scale: 0.52, layer: 'top' });
      }
      const exhausted = kitItem.hpLeft < 1e-6;
      if (exhausted) gr.removeItem(kitItem.uid);
      if (exhausted || p[key] >= max) {
        this.repairChannel = null;
        this.sound.playRepairDone();
        if (hull && p.hp >= p.maxHp && p.armorHp < p.maxArmorHp - 0.5) {
          this.callbacks.onToast?.('血量已满，再按 F 修甲', 'info');
        } else if (exhausted) {
          this.callbacks.onToast?.('维修包耗尽', 'warn');
        }
      }
    }

    // 主动技 X：深海寻宝声纳脉冲（释放自研 fx_sonar_pulse，拓宽海图测绘并从海底震出一只可搜索沉船秘宝箱！）
    triggerSonar() {
      if (this.paused || this.dockedPort || this.player.sonarCd > 0) return null;
      const ev = this.getCombinedEval();
      const boosted = !!ev.stats.sonarBoost;
      this.player.sonarCd = boosted ? 15 : 30;
      const p = this.player;
      this.sound.playSonar();
      this.vfx.spawn('fx_sonar_pulse', p.x, p.y + 4, { scale: boosted ? 2.15 : 1.75, layer: 'water' });
      this.spawnRipple(p.x, p.y + 4, boosted ? 145 : 110, '#4bf2d8');
      this.revealChartAt(p.x, p.y, boosted ? 840 : 620);

      const zone = G.getZoneAt(p.x, p.y);
      const tx = clamp(p.x + Math.cos(p.angle) * 165, 180, G.WORLD_W - 180);
      const ty = clamp(p.y + Math.sin(p.angle) * 165, 180, G.WORLD_H - 180);
      const isDanger = zone === 'storm' || zone === 'volcano' || zone === 'blacksea';
      const grade = (isDanger && boosted) ? 'boss' : ((isDanger || boosted) ? 'elite' : 'std');
      const crate = this.spawnWreckCrate(tx, ty, { grade, name: '📡 声纳震出的海底沉船箱' });
      this.vfx.spawn('sea_splash', tx, ty, { scale: 0.72, layer: 'water' });
      this.sonarFinds++;
      this.addFloatText(tx, ty - 34, `📡 声纳震出海底沉船箱！靠近按 [G] 搜索！`, '#7de0dc', 1.15);
      this.checkStoryAndAchievements();
      return { ok: true, crateId: crate.id, x: tx, y: ty };
    }

    // 主动趣味技 R：四海黄金垂钓台（按一次抛竿浮标落海，指针滑入青金甜点区再按 [R] 黄金拉竿起钓！）
    triggerFishing() {
      if (this.paused || this.dockedPort) return null;
      const p = this.player;
      const f = this.fishing;
      if (f.active) {
        // 执行拉竿判定！
        const hit = f.phase >= f.sweetStart && f.phase <= f.sweetEnd;
        const bx = f.x, by = f.y, z = f.zone;
        f.active = false;
        f.cd = hit ? 3.5 : 1.5;
        if (!hit) {
          this.sound.playSplash();
          this.vfx.spawn('sea_splash', bx, by, { scale: 0.55, layer: 'water' });
          this.addFloatText(bx, by - 28, '🌊 差一点！鱼儿甩尾溜走啦！', '#9eb3d6', 1.0);
          return { ok: true, caught: false };
        }
        // 黄金起钓成功！按海域判定钓起的传说奇鱼
        const fishList = G.SEA_FISH || [];
        const fish = fishList.find((x) => x.zone === z) || fishList[0];
        if (!fish) return { ok: false };
        const isFirst = !this.caughtFish.has(fish.id);
        this.caughtFish.add(fish.id);
        this.fishCaughtTotal++;
        this.gold += fish.gold;
        this.economy.recordEvent('gold', this.gold);
        this.sound.playFishCatch();
        this.sound.playCoin(3);
        this.vfx.spawn('fx_fish_catch', bx, by + 6, { scale: 1.45, layer: 'top' });
        this.spawnRipple(bx, by + 6, '#4bf2d8', 58);
        this.lastCaughtFish = { id: fish.id, name: fish.name, x: bx, y: by - 14, age: 0, life: 2.2 };

        // 触发 4 大海域专属奇鱼祝福！
        let extraTxt = '';
        if (fish.id === 'fish_sun_koi') {
          p.hp = Math.min(p.maxHp, p.hp + 24);
          extraTxt = ' +24HP';
        } else if (fish.id === 'fish_emerald_marlin') {
          this.turtleBlessTimer = Math.max(this.turtleBlessTimer, 15);
          extraTxt = ' +15s顺风!';
        } else if (fish.id === 'fish_aurora_whale') {
          this.revealChartAt(p.x, p.y, 760);
          extraTxt = ' 航图大亮!';
        } else if (fish.id === 'fish_abyss_angler') {
          if (Math.random() < 0.40) {
            const rel = ['good_pearl', 'good_star_chart', 'good_chalice', 'good_siren_harp'][Math.floor(Math.random() * 4)];
            this.spawnLoot(bx, by, rel, true, false);
            extraTxt = ' 钩出深海秘宝!';
          }
        }
        this.addFloatText(bx, by - 46, `🎣 钓起「${fish.name}」+${fish.gold}G!${extraTxt}`, '#ffe57f', 1.25);
        if (isFirst) this.logVoyage(`🎣 首次在${fish.zoneName}钓起传说奇鱼「${fish.name}」(+${fish.gold}G)`);
        if (this.caughtFish.size >= 4 && !this.achievements.has('ach_master_angler')) {
          this.gold += 1500;
          this.economy.recordEvent('gold', this.gold);
          this.vfx.spawn('fx_gold_fountain', p.x, p.y - 16, { scale: 1.35, layer: 'top' });
        }
        this.checkStoryAndAchievements();
        this.saveGame();
        return { ok: true, caught: true, fish };
      }

      if (f.cd > 0) {
        if (this.callbacks.onToast) this.callbacks.onToast(`🎣 鱼线整理中，还需 ${Math.ceil(f.cd)} 秒再次抛竿！`, 'info');
        return { ok: false };
      }
      // 抛竿落水：浮标落在船首正前方 78px 海面（适配八大海域全部 4 类奇鱼！）
      const bx = clamp(p.x + Math.cos(p.angle) * 78, 120, G.WORLD_W - 120);
      const by = clamp(p.y + Math.sin(p.angle) * 78, 120, G.WORLD_H - 120);
      const rawZ = G.getZoneAt(p.x, p.y);
      const z = (rawZ === 'nw_7' || rawZ === 'ne_9' || rawZ === 'sw_1' || rawZ === 'se_3') ? 'safe'
        : ((rawZ === 'w_4' || rawZ === 's_2') ? 'trade'
        : (rawZ === 'n_8' ? 'frost' : 'storm'));
      f.active = true;
      f.phase = 0.05;
      f.dir = 1;
      f.x = bx; f.y = by;
      f.zone = z;
      f.sweetStart = z === 'storm' ? 0.39 : 0.35;
      f.sweetEnd = z === 'storm' ? 0.61 : 0.65;
      p.vx *= 0.25; p.vy *= 0.25;
      this.sound.playFishCast();
      this.spawnRipple(bx, by + 6, '#7de0dc', 42);
      this.addFloatText(bx, by - 26, '🎣 浮标落水！盯紧甜点区按 [R] 拉竿！', '#7de0dc', 1.0);
      return { ok: true, cast: true, zone: z };
    }

    // 酒馆古藏宝图掘宝合约（260G 购入 -> 海面刷出黄金「X」沉船藏宝环礁 + 自动设航标 -> 航近爆发 fx_treasure_dig 掘宝！）
    buyTreasureMap() {
      if (this.treasureSpot) {
        this.setWaypoint(this.treasureSpot.x, this.treasureSpot.y);
        return { ok: true, existing: true, msg: `🗺️ 已重新为你标注当前黄金「X」藏宝点（${this.treasureSpot.name}）航标！` };
      }
      const cost = 260;
      if (this.gold < cost) return { ok: false, msg: `金币不足，购买古藏宝图需要 ${cost} G！` };
      this.gold -= cost;
      const sites = [
        { name: '翡翠浅滩沉金沙洲', x: 3260, y: 1620 },
        { name: '沙漠绿洲古船暗礁', x: 1840, y: 5520 },
        { name: '白鲸冰峡晶雪宝礁', x: 6320, y: 1580 },
        { name: '迷雾群岛沉没金沙', x: 4860, y: 4680 },
        { name: '黑礁海盗埋金秘洲', x: 7040, y: 5460 },
        { name: '樱花东海沉船珊瑚洲', x: 5280, y: 1680 },
      ];
      const pick = sites[Math.floor(Math.random() * sites.length)];
      const items = ['good_chest', 'good_royal_crown', 'good_chalice', 'good_siren_harp', 'good_mermaid_tear', 'good_star_chart'];
      this.treasureSpot = {
        x: pick.x, y: pick.y, name: pick.name,
        rewardGold: 3600 + Math.floor(Math.random() * 1600),
        bonusItem: items[Math.floor(Math.random() * items.length)],
      };
      this.setWaypoint(pick.x, pick.y);
      this.sound.playSnap(true);
      this.saveGame();
      return { ok: true, spot: this.treasureSpot, msg: `🗺️ 购得古藏宝图！黄金「X」环礁现身「${pick.name}」，已自动设好导航航标！` };
    }

    // 触发海上撤离信标：拦截船只严格按当前九宫格区块等级刷出（1/3/7/9=1~2级 · 2/4/6/8=3~4级 · 5=5~6级！）
    triggerExtraction() {
      if (this.paused || this.dockedPort || this.extraction.active) return false;
      const nearBuoy = this.buoys.find((b) => dist(this.player.x, this.player.y, b.x, b.y) <= b.radius + 35);
      if (!nearBuoy) return false;
      this.extraction.active = true;
      this.extraction.buoy = nearBuoy;
      this.net?.sendExtractStart(nearBuoy);
      this.extraction.progress = 0;
      this.sound.playHorn(false);
      this.vfx.spawn('fx_signal_flare', nearBuoy.x, nearBuoy.y - 10, { scale: 0.9, layer: 'top' });
      const sec = G.getSectorAt(nearBuoy.x, nearBuoy.y);
      this.addFloatText(nearBuoy.x, nearBuoy.y - 60, `撤离倒计时 8 秒`, '#ffe38f', 1.2);
      // 拦截舰严格匹配当前区块等级（四角仅刷 1 艘 1~2 级轻船，不会太强！）
      if (!this.mpConnected) {
        const interceptCount = sec.isCore ? 2 : 1;
        for (let k = 0; k < interceptCount; k++) {
          const ang = (k === 0 ? 0.25 : -2.6) + (Math.random() - 0.5) * 0.5;
          const ix = clamp(nearBuoy.x + Math.cos(ang) * 460, sec.x0 + 180, sec.x1 - 180);
          const iy = clamp(nearBuoy.y + Math.sin(ang) * 420, sec.y0 + 180, sec.y1 - 180);
          const ic = this._spawnShipForSector(sec.num, { x: ix, y: iy, forceHostile: true, name: `[${sec.num}区]撤离拦截舰` });
          ic.alerted = true;
          ic.isExtractionInterceptor = true;
        }
      }
      return true;
    }

    // 荒海木筏补给驿站判定 & 海王试炼战钟碑判定
    isNearSupplyRaft() {
      const list = this.supplyRafts && this.supplyRafts.length ? this.supplyRafts : (this.supplyRaft ? [this.supplyRaft] : []);
      return list.some((rf) => dist(this.player.x, this.player.y, rf.x, rf.y) <= rf.radius);
    }

    isNearGauntletBell() {
      return this.gauntletBell && dist(this.player.x, this.player.y, this.gauntletBell.x, this.gauntletBell.y) <= this.gauntletBell.radius;
    }

    isNearBazaarShip() {
      return this.bazaarShip && dist(this.player.x, this.player.y, this.bazaarShip.x, this.bazaarShip.y) <= this.bazaarShip.radius;
    }

    getBazaarDeals() {
      const slot = Math.floor(this.time / 90);
      const rareMods = ['mod_trident', 'mod_flamethrower', 'mod_spyglass', 'mod_abacus', 'mod_freezer'];
      const dealMod = rareMods[slot % rareMods.length];
      const baseModP = G.MODULES_DATA[dealMod]?.price || 600;
      return [
        { id: 'good_cat_idol', price: 380, tag: '猫商限定' },
        { id: 'mod_anchor_charm', price: 490, tag: '漩涡免疫' },
        { id: dealMod, price: Math.round(baseModP * 0.78), tag: '🔥 限时78折!' },
      ];
    }

    buyFromBazaar(itemId, price) {
      if (G.MODULES_DATA[itemId]?.craftOnly || G.AMMO_TYPES[itemId]?.craftOnly) return { ok: false, msg: CRAFT_ONLY_MSG };
      if (!this.getBazaarDeals().some(d => d.id === itemId && d.price === price)) return { ok: false, msg: '集市暂无该商品！' };
      if (this.gold < price) return { ok: false, msg: `金币不足，喵～还差 ${price - this.gold} G！` };
      const added = this.addSmartItem(itemId, {
        originPort: 'moonlight_bazaar', originX: this.bazaarShip.x, originY: this.bazaarShip.y, buyPrice: price,
      });
      if (!added) return { ok: false, msg: '船长货舱/武器库满啦喵！先腾出空格再来挑宝贝吧！' };
      this.gold -= price;
      this.bazaarTrades++;
      this._recalcPlayerStats(false);
      this.checkStoryAndAchievements();
      this.sound.playCoin(3);
      const m = this.assets.getItemMeta(itemId);
      this.logVoyage(`🐈‍⬛ 在月光猫商集市购得「${m ? m.name : itemId}」`);
      this.saveGame();
      return { ok: true, msg: `🐈‍⬛ 墨墨摇响金铃：“多谢惠顾喵！这件「${m ? m.name : itemId}」已安全入舱！”` };
    }

    sellExoticToBazaar(uid) {
      let fromSafe = false;
      let it = this.cargo.items.find((x) => x.uid === uid);
      if (!it && this.safeBox) {
        it = this.safeBox.items.find((x) => x.uid === uid);
        fromSafe = !!it;
      }
      if (!it || it.kind !== 'good') return { ok: false, msg: '无效宝货' };
      const ev = this.getCombinedEval();
      const baseVal = this.getSellPriceAdjusted(it, 'port_sunhaven', ev);
      const tier = G.getItemTier(it.id);
      const isExotic = tier.id >= 4;
      const payout = Math.round(baseVal * (isExotic ? 1.40 : 1.05));
      (fromSafe ? this.safeBox : this.cargo).removeItem(uid);
      this.gold += payout;
      this.bazaarTrades++;
      this.economy.onPlayerSell('port_sunhaven', it.id, payout);
      this._recalcPlayerStats(false);
      this.checkStoryAndAchievements();
      this.sound.playCoin(4);
      this.saveGame();
      return { ok: true, payout, msg: `🐈‍⬛ 黑猫大掌柜眼睛发亮，以 140% 珍品溢价收下并支付 +${payout.toLocaleString()} G！` };
    }

    startGauntlet() {
      if (this.gauntlet.active) return { ok: false, msg: '海王试炼正在激烈进行中，先击沉本波敌舰吧！' };
      this.gauntlet = { active: true, wave: 1, totalWaves: 3, enemies: [] };
      this.sound.playHorn(true);
      this.vfx.spawn('fx_boss_shockwave', this.gauntletBell.x, this.gauntletBell.y, { scale: 1.85, layer: 'top' });
      this.addFloatText(this.gauntletBell.x, this.gauntletBell.y - 68, '🔔 海王试炼战钟敲响！第 1 / 3 波来袭！', '#ffe57f', 1.25);
      this._spawnGauntletWave(1);
      return { ok: true, msg: '⚔️ 海王试炼正式打响！击败全部 3 波海盗/铁甲/幽灵舰队赢取传奇宝箱与海王圣杯！' };
    }

    _spawnGauntletWave(wave) {
      const gb = this.gauntletBell;
      const roles = wave === 1 ? ['pirate', 'raider'] : (wave === 2 ? ['ironclad', 'ironclad'] : ['ghost', 'ghost']);
      const list = [];
      roles.forEach((role, idx) => {
        const ang = (idx / roles.length) * Math.PI * 2 + wave * 0.8;
        const sh = this._spawnAIShip(role);
        sh.isLocalOnly = true;
        sh.x = clamp(gb.x + Math.cos(ang) * 320, 200, G.WORLD_W - 200);
        sh.y = clamp(gb.y + Math.sin(ang) * 260, 200, G.WORLD_H - 200);
        sh.name = `⚔️ 试炼W${wave}·${sh.name}`;
        sh.alerted = true;
        list.push(sh);
      });
      this.gauntlet.enemies = list;
    }

    _updateGauntlet() {
      if (!this.gauntlet.active) return;
      this.gauntlet.enemies = this.gauntlet.enemies.filter((e) => this.enemies.includes(e) && e.hp > 0);
      if (this.gauntlet.enemies.length > 0) return;
      const gb = this.gauntletBell;
      const wave = this.gauntlet.wave;
      const waveBonus = wave === 1 ? 600 : (wave === 2 ? 1100 : 2000);
      this.gold += waveBonus;
      this.economy.recordEvent('gold', this.gold);
      this.sound.playHorn(true);
      this.sound.playCoin(4);
      this.vfx.spawn('fx_gold_fountain', this.player.x, this.player.y - 16, { scale: 1.3, layer: 'top' });

      if (wave < this.gauntlet.totalWaves) {
        this.gauntlet.wave = wave + 1;
        this.addFloatText(this.player.x, this.player.y - 54, `⚔️ 第 ${wave} 波全灭 +${waveBonus}G！第 ${wave + 1} 波逼近！`, '#ffe57f', 1.22);
        this._spawnGauntletWave(wave + 1);
      } else {
        this.gauntlet.active = false;
        this.gauntletWins++;
        this.spawnLoot(gb.x - 45, gb.y + 42, 'good_chest', true, true);
        this.spawnLoot(gb.x + 45, gb.y + 42, 'good_chalice', true, true);
        this.sound.playFireworks();
        this.vfx.spawn('fx_victory_fireworks', gb.x, gb.y - 36, { scale: 1.65, layer: 'top' });
        this.addFloatText(gb.x, gb.y - 72, `👑 海王试炼全胜通关！+${waveBonus}G + 圣杯宝箱！`, '#ffe57f', 1.32);
        this.logVoyage(`⚔️ 打穿 3 波海王试炼狂揽 +3,700G 与海王圣杯！`);
        this.checkStoryAndAchievements();
        this.saveGame();
      }
    }

    _triggerChainLightning(originX, originY, firstTarget, baseDmg, maxBounces = 2, ammoTier = 1) {
      if (maxBounces <= 0) return;
      const visited = new Set([firstTarget]);
      let cx = originX, cy = originY;
      let curDmg = Math.max(10, Math.round(baseDmg * 0.72));
      for (let b = 0; b < maxBounces; b++) {
        let best = null, bestType = '', bestD = 265;
        for (const e of this.enemies) {
          if (visited.has(e) || e.hp <= 0 || e.faction !== 'hostile') continue;
          const d = dist(cx, cy, e.x, e.y);
          if (d < bestD) { bestD = d; best = e; bestType = 'enemy'; }
        }
        for (const bs of this.bosses) {
          if (visited.has(bs) || bs.dead) continue;
          const d = dist(cx, cy, bs.x, bs.y);
          if (d < bestD) { bestD = d; best = bs; bestType = 'boss'; }
        }
        for (const ft of this.forts) {
          if (visited.has(ft) || ft.dead) continue;
          const d = dist(cx, cy, ft.x, ft.y);
          if (d < bestD) { bestD = d; best = ft; bestType = 'fort'; }
        }
        if (!best) break;
        visited.add(best);
        this.lightningArcs.push({ x1: cx, y1: cy, x2: best.x, y2: best.y, age: 0, life: 0.24 });
        this.vfx.spawn('fx_chain_lightning', best.x, best.y, { scale: 0.76, layer: 'top' });
        if (bestType === 'enemy') this._damageEnemy(best, curDmg, best.x, best.y, false, 0, ammoTier);
        else if (bestType === 'boss') this._damageBoss(best, curDmg, false, 0, ammoTier);
        else if (bestType === 'fort') this._damageFort(best, curDmg, false);
        cx = best.x; cy = best.y;
        curDmg = Math.max(8, Math.round(curDmg * 0.8));
      }
    }

    // 进港靠岸判定（首次靠港自动解锁该港「⚡ 航路快航」！）
    getDockablePort() {
      for (const isl of this.islands) {
        if (isl.dockRadius > 0 && dist(this.player.x, this.player.y, isl.x, isl.y) <= isl.dockRadius) {
          if (!this.visitedPorts.has(isl.id)) {
            this.visitedPorts.add(isl.id);
          }
          return isl;
        }
      }
      return null;
    }

    _fireLaser(shot) {
      const { x, y, angle, range, rainbow, isCrit, dmg, armorPen, ammoTier, burnDmg } = shot;
      if (this.sound.playLaser) this.sound.playLaser(rainbow);
      else this.sound.playLightning();
      const dx = Math.cos(angle), dy = Math.sin(angle);
      // 取射线与实心岛屿碰撞圆最近的入射点。
      let length = range;
      for (const island of this.islands) {
        const ax = island.x - x, ay = island.y - y;
        const along = ax * dx + ay * dy;
        const cross = ax * dy - ay * dx;
        const square = island.islandRadius ** 2 - cross ** 2;
        if (square < 0) continue;
        const half = Math.sqrt(square);
        if (along + half >= 0) length = Math.min(length, Math.max(0, along - half));
      }
      const x2 = x + dx * length, y2 = y + dy * length;
      this.laserBeams.push({ x0: x, y0: y, x1: x2, y1: y2, rainbow, isCrit, age: 0, life: 0.26, width: rainbow ? 12 : 9 });
      if (this.mpConnected) this.net.sendFire({ ...shot, x2, y2, vx: dx * 1800, vy: dy * 1800 });
      if (!length) return;

      const hit = (target, remote = false) => {
        if (target.dead || target.hp <= 0 || pointToSegmentDist(target.x, target.y, x, y, x2, y2) > (target.radius || 30) + shot.radius) return false;
        if (!remote && burnDmg && !target.isShared) {
          target.burnTimer = 4;
          target.burnDps = burnDmg;
          target.burnTier = ammoTier;
        }
        this.vfx.spawn('fx_crit_burst', target.x, target.y, { scale: isCrit ? 1.25 : 0.65, layer: 'top' });
        this.spawnParticles(target.x, target.y, 10, rainbow ? '#62ffef' : '#ff2e55', 175, 3);
        return true;
      };
      // 击沉会立即从 enemies 删除目标，使用快照避免漏击相邻船。
      for (const e of [...this.enemies]) if (hit(e)) this._damageEnemy(e, dmg, e.x, e.y, isCrit, armorPen, ammoTier, { burnDps: burnDmg || 0, burnTier: ammoTier });
      for (const b of this.bosses) if (hit(b)) this._damageBoss(b, dmg, isCrit, armorPen, ammoTier, { burnDps: burnDmg || 0, burnTier: ammoTier });
      for (const f of (this.forts || [])) if (hit(f)) this._damageFort(f, dmg, isCrit, armorPen);
      if (this.mpConnected) {
        for (const p of this.remotePlayers) {
          if (hit(p, true)) this._hitRemoteShip(p, { ...shot, x: p.x, y: p.y });
        }
      }
    }

    // 玩家开火：依次触发独立武器库内所有冷却就绪的火炮，每门炮消耗 1 发当前选中火药并按弹药等级计算伤害与破甲！
    firePlayerWeapons(targetX, targetY) {
      if (this.mode !== 'raid' || this.paused || this.dockedPort) return false;
      const ev = this.getCombinedEval();
      if (!ev.stats.weapons || ev.stats.weapons.length === 0) return false;
      const hb = this.getHideoutBonuses();
      const aimAngle = Math.atan2(targetY - this.player.y, targetX - this.player.x);
      let firedAny = false;

      const dmgScale = (this.crew.has('crew_gunner') ? 1.15 : 1.0)
        * (1 + hb.dmgPct)
        * (this.obeliskBuffTimer > 0 ? 1.35 : 1.0)
        * (this.flagId === 'flag_dragon' ? 1.10 : 1.0)
        * (this.figureheadId === 'fig_lion' ? 1.12 : 1.0);
      const rangeScale = this.crew.has('crew_gunner') ? 1.18 : 1.0;
      const critMult = (this.figureheadId === 'fig_kraken' ? 2.15 : 1.8) + (ev.stats.critDmgBonus || 0);

      let outOfAmmoTriggered = false;
      for (const w of ev.stats.weapons) {
        if ((this.weaponCooldowns[w.uid] || 0) > 0) continue;
        const activeAmmo = this.getActiveAmmo();
        if (!activeAmmo) {
          outOfAmmoTriggered = true;
          break;
        }
        if (this.consumeShotAmmo(activeAmmo.id, 1) <= 0) {
          outOfAmmoTriggered = true;
          break;
        }
        if (this.repairChannel) this.cancelRepairChannel('开火中断维修');
        this.weaponCooldowns[w.uid] = w.cd;
        firedAny = true;

        const isCrit = (w.critChance || 0) > 0 && Math.random() < w.critChance;
        const ammoDmgMult = activeAmmo.dmgMult || 1.0;
        const ammoTier = activeAmmo.penTier || activeAmmo.tier;
        const armorPen = Math.min(ammoTier >= 7 ? 1 : 0.98, (activeAmmo.armorPen || 0) + (w.bonusArmorPen || 0));
        const ammoBurn = Math.max(w.burnDmg || 0, activeAmmo.burn ? 16 : 0);
        const wDmg = Math.round(w.dmg * dmgScale * ammoDmgMult * (isCrit ? critMult : 1.0));
        const wRange = Math.round(w.range * rangeScale);
        const mx = this.player.x + Math.cos(aimAngle) * 26;
        const my = this.player.y + Math.sin(aimAngle) * 26;

        const firstShot = this.projectiles.length;
        if (w.weaponType === 'soul') {
          this.sound.playFrost();
          this.cam.shake = Math.max(this.cam.shake, 4.8);
          this.projectiles.push({
            from: 'player', kind: 'soul_bolt',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, lifesteal: w.lifesteal || 0.18, isCrit,
            range: wRange, traveled: 0, radius: 11, angle: aimAngle,
          });
          this.vfx.spawn('fx_soul_leech', mx, my, { scale: 0.56, layer: 'top' });
          this.spawnParticles(mx, my, 6, '#8a5bd6', 120, 3.5);
        } else if (w.weaponType === 'laser') {
          this._fireLaser({
            x: mx, y: my, angle: aimAngle, radius: 10, kind: 'laser', dmg: wDmg, ammoTier, armorPen,
            range: wRange, rainbow: !!activeAmmo.rainbow, isCrit, burnDmg: ammoBurn, weaponName: '天枢聚能激光炮',
          });
        } else if (w.weaponType === 'trident') {
          this.sound.playLightning();
          this.cam.shake = Math.max(this.cam.shake, 5);
          this.projectiles.push({
            from: 'player', kind: 'trident_bolt',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, chainCount: w.chainCount || 2, isCrit,
            range: wRange, traveled: 0, radius: 12, angle: aimAngle,
          });
          this.vfx.spawn('fx_chain_lightning', mx, my, { scale: 0.52, layer: 'top' });
          this.spawnParticles(mx, my, 6, '#4bf2d8', 130, 3.5);
        } else if (w.weaponType === 'flame') {
          this.sound.playFlame();
          this.cam.shake = Math.max(this.cam.shake, 5.5);
          this.projectiles.push({
            from: 'player', kind: 'flame_bolt',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: Math.max(w.burnDmg || 12, ammoBurn), phoenixNova: !!w.phoenixNova, isCrit,
            range: wRange, traveled: 0, radius: 13, angle: aimAngle,
          });
          this.vfx.spawn(w.phoenixNova ? 'fx_phoenix_nova' : 'fx_greek_fire', mx, my, { scale: w.phoenixNova ? 0.95 : 0.96, angle: w.phoenixNova ? 0 : aimAngle, layer: 'top' });
          this.spawnParticles(mx, my, 8, '#ff7a3b', 135, 4);
        } else if (w.weaponType === 'harpoon') {
          this.sound.playHarpoon();
          this.projectiles.push({
            from: 'player', kind: 'harpoon',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, slow: w.slow, pullLoot: w.pullLoot, isCrit,
            range: wRange, traveled: 0, radius: 10, angle: aimAngle,
          });
        } else if (w.weaponType === 'frost') {
          this.sound.playFrost();
          this.cam.shake = Math.max(this.cam.shake, 4.5);
          this.projectiles.push({
            from: 'player', kind: 'frost_shard',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, slow: w.slow, isCrit,
            range: wRange, traveled: 0, radius: 11, angle: aimAngle,
          });
          this.vfx.spawn('fx_broadside_flash', mx, my, { scale: 0.48, angle: aimAngle, layer: 'top' });
          this.spawnParticles(mx, my, 5, '#7de0dc', 100, 3.5);
        } else if (w.weaponType === 'mortar') {
          this.sound.playCannon(true);
          this.cam.shake = Math.max(this.cam.shake, 7);
          const d = Math.min(wRange, dist(this.player.x, this.player.y, targetX, targetY));
          const tx = this.player.x + Math.cos(aimAngle) * d;
          const ty = this.player.y + Math.sin(aimAngle) * d;
          const flightTime = Math.max(0.45, d / w.projSpeed);
          this.projectiles.push({
            from: 'player', kind: 'mortar',
            sx: mx, sy: my, x: mx, y: my, tx, ty,
            age: 0, flightTime, dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, aoe: w.aoe, isCrit, radius: 14,
          });
          this.vfx.spawn('fx_cannon_shot', mx, my, { scale: 0.55, angle: aimAngle, layer: 'top' });
        } else if (w.weaponType === 'chain_shot') {
          this.sound.playCannon(false);
          this.cam.shake = Math.max(this.cam.shake, 4.2);
          this.projectiles.push({
            from: 'player', kind: 'chain_shot',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, slow: w.slow || 0.32, isCrit,
            range: wRange, traveled: 0, radius: 10, angle: aimAngle,
          });
          this.vfx.spawn('fx_broadside_flash', mx, my, { scale: 0.45, angle: aimAngle, layer: 'top' });
        } else if (w.weaponType === 'carronade') {
          this.sound.playCannon(true);
          this.cam.shake = Math.max(this.cam.shake, 6.2);
          this.projectiles.push({
            from: 'player', kind: 'carronade_shot',
            x: mx, y: my,
            vx: Math.cos(aimAngle) * w.projSpeed,
            vy: Math.sin(aimAngle) * w.projSpeed,
            dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, knockback: w.knockback || 115, isCrit,
            range: wRange, traveled: 0, radius: 12, angle: aimAngle,
          });
          this.vfx.spawn('fx_cannon_shot', mx, my, { scale: 0.62, angle: aimAngle, layer: 'top' });
        } else if (w.weaponType === 'twin_brass') {
          this.sound.playCannon(false);
          this.cam.shake = Math.max(this.cam.shake, 4.8);
          const perpX = -Math.sin(aimAngle) * 8;
          const perpY = Math.cos(aimAngle) * 8;
          for (const side of [-1, 1]) {
            const a = aimAngle + side * ((w.spread || 0.08) * 0.45) + (Math.random() - 0.5) * 0.025;
            this.projectiles.push({
              from: 'player', kind: 'cannon',
              x: mx + perpX * side, y: my + perpY * side,
              vx: Math.cos(a) * w.projSpeed,
              vy: Math.sin(a) * w.projSpeed,
              dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, isCrit,
              range: wRange, traveled: 0, radius: 9, angle: a,
            });
          }
          this.vfx.spawn('fx_broadside_flash', mx, my, { scale: 0.55, angle: aimAngle, layer: 'top' });
        } else {
          const isBurst = w.weaponType === 'scatter' || w.weaponType === 'musket';
          this.sound.playCannon(w.weaponType === 'scatter');
          this.cam.shake = Math.max(this.cam.shake, w.weaponType === 'scatter' ? 6 : (w.weaponType === 'swivel' || w.weaponType === 'musket' ? 2.5 : 4));
          const count = w.count || 1;
          const projKind = w.weaponType === 'swivel' ? 'swivel_shot' : (w.weaponType === 'musket' ? 'musket_shot' : (w.weaponType === 'culverin' ? 'culverin_shot' : w.weaponType));
          const rad = w.weaponType === 'musket' ? 5 : (w.weaponType === 'swivel' ? 6 : (w.weaponType === 'scatter' || w.weaponType === 'culverin' ? 7 : 10));
          for (let i = 0; i < count; i++) {
            const offset = count === 1 ? 0 : ((i / (count - 1)) - 0.5) * (w.spread || 0.24);
            const a = aimAngle + offset + (Math.random() - 0.5) * 0.04;
            this.projectiles.push({
              from: 'player', kind: projKind,
              x: mx, y: my,
              vx: Math.cos(a) * w.projSpeed,
              vy: Math.sin(a) * w.projSpeed,
              dmg: wDmg, armorPen, ammoTier, burnDmg: ammoBurn, isCrit, range: wRange, traveled: 0,
              radius: rad, angle: a,
            });
          }
          this.vfx.spawn(isBurst ? 'fx_cannon_shot' : 'fx_broadside_flash', mx, my, {
            scale: 0.52, angle: aimAngle, layer: 'top',
          });
        }
        for (let i = firstShot; i < this.projectiles.length; i++) {
          const pr = this.projectiles[i];
          pr.rainbow = !!activeAmmo.rainbow;
          if (this.mpConnected) {
            pr.weaponName = this.assets.getItemMeta(w.id)?.name || w.weaponType;
            this.net.sendFire(pr);
          }
        }
      }
      if (outOfAmmoTriggered && !firedAny && this.dryFireNoticeCd <= 0) {
        this.dryFireNoticeCd = 1.6;
        this.sound.playSnap(false);
        this.addFloatText(this.player.x, this.player.y - 44, '火药耗尽！搜敌船武器库补给或撤离回港！', '#ff6b6b', 1.12);
        if (this.callbacks.onToast) this.callbacks.onToast('火药耗尽', 'warn');
      }
      if (firedAny) {
        this.player.combatTimer = 5.0;
        this.player.recoilX = -Math.cos(aimAngle) * 7;
        this.player.recoilY = -Math.sin(aimAngle) * 7;
        this.spawnParticles(this.player.x + Math.cos(aimAngle) * 24, this.player.y + Math.sin(aimAngle) * 24, 6, '#ffe57f', 110, 3.5);
      }
      return firedAny;
    }

    update(dt) {
      this.net?.update(dt);
      if (this.laserBeams.length) this.laserBeams = this.laserBeams.filter(beam => (beam.age += dt) < beam.life);
      if (this.mpEnabled && (!this.net.active || (this.mode === 'raid' && !this.mpConnected))) return;
      this.dryFireNoticeCd = Math.max(0, (this.dryFireNoticeCd || 0) - dt);
      if (this.mode === 'harbor') {
        this.time += dt;
        this.dayCycle = (this.dayCycle + dt / 360) % 1;
        this.sound.setMusicMood('harbor');
        this.sound.setAmbientMood('harbor');
        this.sound.setStormIntensity(0);
        this.vfx.update(dt);
        return;
      }
      if (!this.inGame || this.paused || this.dockedPort) {
        if (this.mpConnected) {
          this.player.invuln = Math.max(0, this.player.invuln - dt);
          this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);
          this.vfx.update(dt);
        }
        return;
      }
      if (this.hitstop > 0) { this.hitstop -= dt; return; }

      this.time += dt;
      this.lootCleanupTimer += dt;
      if (this.lootCleanupTimer >= 75) {
        this.lootCleanupTimer %= 75;
        this._cleanupMapLoot();
      }
      // 柔和昼夜轮换 + 动态海面天气切换（每 75~95 秒柔和流转）
      this.dayCycle = (this.dayCycle + dt / 270) % 1;
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 75 + Math.random() * 25;
        const modes = ['clear', 'breeze', 'mist', 'shower'];
        this.weather = modes[Math.floor(Math.random() * modes.length)];
      }
      if (this.weather === 'shower' && this.player.burnTimer > 0) {
        this.player.burnTimer = Math.max(0, this.player.burnTimer - dt * 1.4);
      }
      this.squallTimer = Math.max(0, this.squallTimer - dt);
      this.turtleBlessTimer = Math.max(0, this.turtleBlessTimer - dt);
      this.obeliskBuffTimer = Math.max(0, this.obeliskBuffTimer - dt);
      if (this.killComboTimer > 0) {
        this.killComboTimer = Math.max(0, this.killComboTimer - dt);
        if (this.killComboTimer <= 0) this.killCombo = 0;
      }
      if (this.courier) {
        this.courier.timeLeft -= dt;
        if (this.courier.timeLeft <= 0) {
          this.courier = null;
          if (this.callbacks.onToast) this.callbacks.onToast('急单超时', 'warn');
        }
      }
      const p = this.player;
      const ev = this.getCombinedEval();
      const hb = this.getHideoutBonuses();
      const shipMeta = this.assets.getShipMeta(this.shipId);

      // 冷却与状态衰减
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);
      p.smokeCd = Math.max(0, p.smokeCd - dt);
      p.mineCd = Math.max(0, p.mineCd - dt);
      p.repairCd = Math.max(0, p.repairCd - dt);
      p.sonarCd = Math.max(0, p.sonarCd - dt);
      p.combatTimer = Math.max(0, p.combatTimer - dt);
      p.invuln = Math.max(0, p.invuln - dt);
      p.hitFlash = Math.max(0, p.hitFlash - dt);
      p.slowTimer = Math.max(0, p.slowTimer - dt);
      this.cam.shake = Math.max(0, this.cam.shake - dt * 22);
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);

      for (const uidKey of Object.keys(this.weaponCooldowns)) {
        const nextCd = this.weaponCooldowns[uidKey] - dt;
        if (nextCd <= 0) delete this.weaponCooldowns[uidKey];
        else this.weaponCooldowns[uidKey] = nextCd;
      }
      this._updateRepairChannel(dt);

      // 动态风向缓慢演进
      this.windChangeTimer -= dt;
      if (this.windChangeTimer <= 0) {
        this.windChangeTimer = 38 + Math.random() * 25;
        this.windTargetAngle = Math.random() * Math.PI * 2;
      }
      this.windAngle += angleDiff(this.windAngle, this.windTargetAngle) * dt * 0.25;

      // 经济与突发商讯推进
      this.economy.update(dt);

      // 1. 丝滑 8 方向俯视驾驶物理（手感轻快、顺风加速、支持 [H] 自动领航！）
      let ix = 0, iy = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) iy -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) iy += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) ix -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) ix += 1;

      if (ix !== 0 || iy !== 0) {
        this.autoPilot = false; // 手动按键立刻无缝接管掌舵！
      } else if (this.autoPilot && this.waypoint) {
        const dx = this.waypoint.x - p.x, dy = this.waypoint.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 65) {
          ix = dx / d; iy = dy / d;
          // 轻微避礁偏转，避免自动巡航贴在礁石上摩擦
          for (const r of this.reefs) {
            const rd = dist(p.x, p.y, r.x, r.y);
            if (rd < r.radius + 78 && rd > 1) {
              ix += ((p.x - r.x) / rd) * 1.1;
              iy += ((p.y - r.y) / rd) * 1.1;
            }
          }
        }
      }

      const flagSpd = this.flagId === 'flag_dragon' ? 1.08 : (this.flagId === 'flag_emerald' ? 1.06 : 1.0);
      const figSpd = this.figureheadId === 'fig_mermaid' ? 1.09 : 1.0;
      const weatherSpd = (G.WEATHER_MODES && G.WEATHER_MODES[this.weather]) ? G.WEATHER_MODES[this.weather].speedMult : 1.0;
      const crewSpd = (this.crew.has('crew_navigator') ? 1.12 : 1.0) * (1 + hb.speedPct) * (this.turtleBlessTimer > 0 ? 1.22 : 1.0) * flagSpd * figSpd * weatherSpd;
      // 八海超大地图丝滑巡航手感：开放海域基础巡航 +18% 更轻快！
      const baseMaxSpeed = (shipMeta.speed + ev.stats.speedBonus) * 1.18 * ev.stats.speedMult * crewSpd * (1 - ev.stats.weightSlow);
      const windDot = Math.cos(p.angle - this.windAngle);
      const windFactor = 1.0 + windDot * 0.16; // 顺风 +16%，逆风 -16%
      const dashFactor = p.dashTimer > 0 ? 1.72 : 1.0;
      const slowFactor = p.slowTimer > 0 ? 0.56 : 1.0;
      const repairSlow = this.repairChannel ? 0.75 : 1.0;
      const targetMaxSpeed = baseMaxSpeed * windFactor * dashFactor * slowFactor * repairSlow;

      if (ix !== 0 || iy !== 0) {
        const len = Math.hypot(ix, iy);
        ix /= len; iy /= len;
        const desiredAngle = Math.atan2(iy, ix);
        p.angle += angleDiff(p.angle, desiredAngle) * Math.min(1, dt * (shipMeta.turn * 3.1));
        const accel = targetMaxSpeed * 4.4;
        p.vx += ix * accel * dt;
        p.vy += iy * accel * dt;
        const spd = Math.hypot(p.vx, p.vy);
        if (spd > targetMaxSpeed) {
          p.vx = (p.vx / spd) * targetMaxSpeed;
          p.vy = (p.vy / spd) * targetMaxSpeed;
        }
      } else {
        // 柔和海洋水阻力
        const drag = Math.pow(0.08, dt);
        p.vx *= drag;
        p.vy *= drag;
      }

      // 漩涡拉扯物理（装备猫商限定「海神定风锚符」完全免疫！）
      for (const wp of this.whirlpools) {
        wp.phase += dt * 10;
        if (ev.stats.antiWhirlpool) continue;
        const d = dist(p.x, p.y, wp.x, wp.y);
        if (d < wp.radius && d > 12) {
          const pullStr = (1 - d / wp.radius) * wp.pull;
          const a = Math.atan2(wp.y - p.y, wp.x - p.x);
          // 切向旋转 + 向心拉扯
          p.vx += (Math.cos(a) * pullStr - Math.sin(a) * pullStr * 0.65) * dt * 2.2;
          p.vy += (Math.sin(a) * pullStr + Math.cos(a) * pullStr * 0.65) * dt * 2.2;
          if (d < 28 && p.invuln <= 0) {
            this._damagePlayer(10, wp.x, wp.y, '漩涡暗流');
            if (this.mode !== 'raid') return;
            p.invuln = 0.7;
          }
        }
      }

      const prevPx = p.x, prevPy = p.y;
      p.x = clamp(p.x + p.vx * dt, 90, G.WORLD_W - 90);
      p.y = clamp(p.y + p.vy * dt, 90, G.WORLD_H - 90);
      this.distanceSailed += Math.hypot(p.x - prevPx, p.y - prevPy) * 0.02;
      // 实时测绘航图：驱雾黄金灯 & 行情金罗盘可显著拓宽航图测绘视野！
      const chartRadius = 620 + ev.stats.visionBonus + (ev.stats.marketRadar ? 180 : 0);
      this.revealChartAt(p.x, p.y, chartRadius);

      // 顺风海洋洋流高速带加成（八海跨洋快车道 +88 px/s！）
      p.inCurrent = false;
      for (const cur of this.currents) {
        const dx = cur.x2 - cur.x1, dy = cur.y2 - cur.y1;
        const len2 = dx * dx + dy * dy;
        const tProj = clamp(((p.x - cur.x1) * dx + (p.y - cur.y1) * dy) / len2, 0, 1);
        const cx = cur.x1 + dx * tProj, cy = cur.y1 + dy * tProj;
        if (dist(p.x, p.y, cx, cy) <= cur.width * 0.58) {
          const len = Math.sqrt(len2);
          p.x = clamp(p.x + (dx / len) * 88 * dt, 90, G.WORLD_W - 90);
          p.y = clamp(p.y + (dy / len) * 88 * dt, 90, G.WORLD_H - 90);
          p.inCurrent = true;
          break;
        }
      }

      // 后坐力弹性回位
      p.recoilX *= Math.pow(0.002, dt);
      p.recoilY *= Math.pow(0.002, dt);

      // 抵达导航航标自动消除并关闭自动巡航
      if (this.waypoint && dist(p.x, p.y, this.waypoint.x, this.waypoint.y) < 120) {
        this.waypoint = null;
        this.autoPilot = false;
        this.sound.playSnap(true);
        this.addFloatText(p.x, p.y - 42, '📍 已抵达航标', '#ffe57f');
      }

      // 检测奇遇漂流瓶拾取、5 座海洋奇观交互与 8 处《小小航海士》世界发现物遗迹！
      this._updateBottles(dt);
      this._updateWonders(dt);
      this._updateDiscoveries(dt);

      // 精钢破浪撞角 (mod_ram)：顺风疾驰冲撞敌舰/Boss 造成 95 破甲巨伤+猛烈击退！
      this.ramCd = Math.max(0, this.ramCd - dt);
      if (p.dashTimer > 0 && ev.stats.ramDamage > 0 && this.ramCd <= 0) {
        const ramDmg = Math.round(ev.stats.ramDamage * (ev.stats.ramMult || 1.0) * (this.obeliskBuffTimer > 0 ? 1.35 : 1.0) * (this.figureheadId === 'fig_lion' ? 1.25 : 1.0));
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const e = this.enemies[i];
          if (dist(p.x, p.y, e.x, e.y) < e.radius + 36) {
            this.ramCd = 0.65;
            this.ramHitCount++;
            const ka = Math.atan2(e.y - p.y, e.x - p.x);
            e.x = clamp(e.x + Math.cos(ka) * 70, 140, G.WORLD_W - 140);
            e.y = clamp(e.y + Math.sin(ka) * 70, 140, G.WORLD_H - 140);
            this.cam.shake = Math.max(this.cam.shake, 11);
            this.vfx.spawn('fx_boss_shockwave', e.x, e.y, { scale: 1.15, layer: 'top' });
            this._damageEnemy(e, ramDmg, e.x, e.y);
            break;
          }
        }
        if (this.ramCd <= 0) {
          for (const b of this.bosses) {
            if (!b.dead && dist(p.x, p.y, b.x, b.y) < b.radius + 38) {
              this.ramCd = 0.75;
              this.ramHitCount++;
              this.cam.shake = Math.max(this.cam.shake, 12);
              this.vfx.spawn('fx_boss_shockwave', b.x, b.y, { scale: 1.35, layer: 'top' });
              this._damageBoss(b, ramDmg);
              break;
            }
          }
        }
        if (this.ramCd <= 0) {
          for (const ft of this.forts) {
            if (!ft.dead && dist(p.x, p.y, ft.x, ft.y) < ft.radius + 38) {
              this.ramCd = 0.75;
              this.ramHitCount++;
              this.cam.shake = Math.max(this.cam.shake, 12);
              this.vfx.spawn('fx_boss_shockwave', ft.x, ft.y, { scale: 1.35, layer: 'top' });
              this._damageFort(ft, ramDmg);
              break;
            }
          }
        }
      }

      const curZoneNow = G.getZoneAt(p.x, p.y);
      if (curZoneNow === 'core_5' || this.isNearSupplyRaft()) this.visitedStorm = true;

      // 保留发现物横幅，海区名称常驻 HUD。
      if (this.biomeBanner) {
        this.biomeBanner.age += dt;
        if (this.biomeBanner.age >= this.biomeBanner.life) this.biomeBanner = null;
      }
      const curB = curZoneNow;
      if (!this.visitedRegions.has(curB)) this.visitedRegions.add(curB);
      this.currentBiome = curB;

      // 定时检查 7 章故事主线与 10 枚像素荣誉勋章解锁！
      this._storyCheckTimer -= dt;
      if (this._storyCheckTimer <= 0) {
        this._storyCheckTimer = 0.55;
        this.checkStoryAndAchievements();
      }

      // 每 30 秒结算一次全海已投资港口商行分红！
      this.dividendTimer -= dt;
      if (this.dividendTimer <= 0) {
        this.dividendTimer = 30;
        const div = this.economy.getTotalDividendPerCycle();
        if (div > 0) {
          this.gold += div;
          this.economy.recordEvent('gold', this.gold);
          this.sound.playCoin(2);
          this.vfx.spawn('fx_gold_fountain', p.x, p.y - 10, { scale: 0.85, layer: 'top' });
          this.addFloatText(p.x, p.y - 58, `🏛️ 商行分红 +${div}G`, '#ffe57f', 1.12);
          this.spawnParticles(p.x, p.y - 24, 6, '#ffe57f', 90, 4);
        }
      }

      // 检测接近 Boss 警示状态
      this.nearBoss = null;
      for (const b of this.bosses) {
        if (!b.dead && dist(p.x, p.y, b.x, b.y) < 520) { this.nearBoss = b; break; }
      }

      p.speed = Math.hypot(p.vx, p.vy);
      if (p.speed > 18) p.wakePhase = (p.wakePhase + dt * (14 + p.speed * 0.08)) % 29;
      // 疾速航行或顺风洋流时船首迸溅清新白色像素浪花！
      if ((p.speed > 135 || p.inCurrent) && Math.random() < dt * 16) {
        const bx = p.x + Math.cos(p.angle) * 24;
        const by = p.y + Math.sin(p.angle) * 20;
        this.spawnParticles(bx, by, 1, p.inCurrent ? '#7de0dc' : '#dffcf8', 58, 3);
      }

      // 岛屿与暗礁平滑滑动碰撞（绝不卡死在岛边！）
      this._resolveObstacles(p, 28);

      // 脱战自动回血（修船木锤包）+ 海神庇护晶盾仪自动充能 + 甲板燃烧扣血
      if (p.combatTimer <= 0 && ev.stats.regenRate > 0 && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + ev.stats.regenRate * dt);
      }
      if (p.combatTimer <= 0 && p.maxShield > 0 && p.shield < p.maxShield) {
        const wasLow = p.shield < p.maxShield * 0.95;
        p.shield = Math.min(p.maxShield, p.shield + 28 * dt);
        if (wasLow && p.shield >= p.maxShield) {
          this.vfx.spawn('fx_aegis_shield', p.x, p.y - 6, { scale: 1.05, layer: 'top' });
          this.sound.playSnap(true);
        }
      }
      if (p.burnTimer > 0) {
        p.burnTimer -= dt;
        p.hp = Math.max(1, p.hp - 5.5 * dt);
      }

      // 鼠标按住瞄准射击，或按 J 智能锁敌连射（笔记本触控板玩家同样丝滑无敌！）
      if (this.mouse.down || this.keys['KeyJ']) {
        let tx = this.mouse.worldX, ty = this.mouse.worldY;
        if (!this.mouse.down) {
          let best = null, bestD = 500;
          for (const e of this.enemies) {
            if (e.faction !== 'hostile') continue;
            const d = dist(p.x, p.y, e.x, e.y);
            if (d < bestD) { bestD = d; best = e; }
          }
          for (const b of this.bosses) {
            if (b.dead) continue;
            const d = dist(p.x, p.y, b.x, b.y);
            if (d < bestD) { bestD = d; best = b; }
          }
          tx = best ? best.x : p.x + Math.cos(p.angle) * 320;
          ty = best ? best.y : p.y + Math.sin(p.angle) * 320;
        }
        this.firePlayerWeapons(tx, ty);
      }

      // 2. 更新风暴/熔岩禁区氛围（雷电 + 声场 + 自适应配乐情绪切换！）
      const zone = G.getZoneAt(p.x, p.y);
      const isDangerSea = zone === 'core_5';
      this.sound.setStormIntensity(isDangerSea ? 1 : ((zone === 'n_8' || zone === 'e_6') ? 0.38 : 0));
      this.sound.setAmbientMood((isDangerSea || this.weather === 'shower') ? 'storm' : 'sea');
      const hasLiveBoss = !!(this.nearBoss && !this.nearBoss.dead);
      this.sound.setMusicMood(hasLiveBoss ? 'boss' : ((isDangerSea || this.extraction.active) ? 'storm' : ((zone === 'n_8' || zone === 's_2') ? 'frost' : 'calm')));
      if (zone === 'core_5') {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningTimer = 7 + Math.random() * 9;
          this.lightningFlash = 0.75;
          this.sound.playThunder();
          const lx = p.x + (Math.random() - 0.5) * 680;
          const ly = p.y + (Math.random() - 0.5) * 420;
          this.vfx.spawn('fx_storm_lightning', lx, ly, { scale: 0.9, layer: 'top' });
        }
      }

      // 3. 悬赏热度与违禁品检测
      const baseHeat = ev.stats.contrabandHeat;
      const heatDecay = this.flagId === 'flag_royal' ? 1.1 : 0.55;
      if (this.wantedHeat > baseHeat) this.wantedHeat = Math.max(baseHeat, this.wantedHeat - dt * heatDecay);
      else this.wantedHeat = Math.max(this.wantedHeat, baseHeat);

      // 4. 更新海上撤离浮标读条！
      if (this.extraction.active && this.extraction.buoy) {
        const d = dist(p.x, p.y, this.extraction.buoy.x, this.extraction.buoy.y);
        if (d <= this.extraction.buoy.radius + 45) {
          this.extraction.progress += dt;
          if (this.extraction.progress >= this.extraction.duration) {
            if (this.net?.pendingTake || this.net?.pendingPut) {
              this.extraction.progress = this.extraction.duration;
            } else {
              this._completeSeaExtraction();
              return;
            }
          }
        } else {
          this.extraction.progress = Math.max(0, this.extraction.progress - dt * 1.4);
          if (this.extraction.progress <= 0) {
            this.extraction.active = false;
            this.addFloatText(p.x, p.y - 40, '撤离中断', '#ff8575');
          }
        }
      }

      // 5. 更新漂浮宝货 & 三角洲实时残骸搜索箱！
      this._updateLoots(dt, ev);
      this._updateWreckCrates(dt);
      // 6. 更新水雷与烟幕
      this._updateMinesAndSmokes(dt);
      // 7. 更新玩家 AI 护航僚舰编队、所有敌我船队、海怪 Boss、炮台要塞与海王试炼波次
      this._updateEscorts(dt);
      this._updateAIShips(dt, ev);
      this._updateBosses(dt, ev);
      this._updateForts(dt);
      this._updateGauntlet();
      // 8. 更新所有飞行炮弹与命中
      this._updateProjectiles(dt);
      if (this.mode !== 'raid') return;
      // 9. 动态补刷外海敌人与沉船秘宝
      this._updateSpawners(dt);
      // 10. 更新环境生物、VFX 与跳字
      this._updateAmbientsAndEffects(dt);

      // 平滑相机跟踪 + 鼠标微前瞻 + 广角缩放平滑插值
      const lookX = this.mouse.down ? clamp((this.mouse.worldX - p.x) * 0.14, -90, 90) : 0;
      const lookY = this.mouse.down ? clamp((this.mouse.worldY - p.y) * 0.14, -60, 60) : 0;
      this.cam.x += (p.x + lookX - this.cam.x) * Math.min(1, dt * 6.5);
      this.cam.y += (p.y + lookY - this.cam.y) * Math.min(1, dt * 6.5);
      const tz = this.cam.targetZoom || 1.0;
      this.cam.zoom += (tz - this.cam.zoom) * Math.min(1, dt * 7.5);

      // 自动存档
      this.autosaveTimer -= dt;
      if (this.autosaveTimer <= 0) {
        this.autosaveTimer = 20;
        this.saveGame();
      }
    }

    _resolveObstacles(ent, entRadius) {
      for (const isl of this.islands) {
        const minD = isl.islandRadius + entRadius;
        const dx = ent.x - isl.x, dy = ent.y - isl.y;
        const d = Math.hypot(dx, dy);
        if (d < minD && d > 0.01) {
          const push = minD - d;
          ent.x += (dx / d) * push;
          ent.y += (dy / d) * push;
        }
      }
      for (const r of this.reefs) {
        const minD = r.radius + entRadius;
        const dx = ent.x - r.x, dy = ent.y - r.y;
        const d = Math.hypot(dx, dy);
        if (d < minD && d > 0.01) {
          const push = minD - d;
          ent.x += (dx / d) * push;
          ent.y += (dy / d) * push;
        }
      }
    }

    _updateLoots(dt, ev) {
      const p = this.player;
      const pullRadius = 115 + ev.stats.lootRange + (this.petId === 'pet_macaw' ? 80 : 0);
      for (let i = this.loots.length - 1; i >= 0; i--) {
        const lt = this.loots[i];
        lt.age += dt;
        if (lt.age >= lt.life) { this.loots.splice(i, 1); continue; }
        const d = dist(p.x, p.y, lt.x, lt.y);
        if (d < pullRadius) {
          // 磁力吸向玩家船身！
          const pullSpd = 180 + (1 - d / pullRadius) * 260;
          lt.x += ((p.x - lt.x) / Math.max(1, d)) * pullSpd * dt;
          lt.y += ((p.y - lt.y) / Math.max(1, d)) * pullSpd * dt;
        }
        if (d < 46) {
          const meta = this.assets.getItemMeta(lt.itemId);
          const added = this.cargo.addItem(lt.itemId, {
            originPort: 'storm_loot', originX: lt.x, originY: lt.y, buyPrice: 0,
          });
          if (added) {
            if (this.petId === 'pet_macaw') { this.gold += 25; this.economy.recordEvent('gold', this.gold); }
            this.sound.playCoin(lt.isLegendary ? 4 : 2);
            this.vfx.spawn('fx_loot_collect', lt.x, lt.y, { scale: 0.72, layer: 'top' });
            this._recalcPlayerStats(false);
            this.loots.splice(i, 1);
          } else {
            // 货舱满了：直接折算部分打捞赏金，绝不让玩家干瞪眼浪费战利品！
            const salvageGold = Math.round((G.GOODS_DATA[lt.itemId]?.basePrice || 120) * 0.55);
            this.gold += salvageGold;
            this.sound.playCoin(1);
            this.vfx.spawn('fx_loot_collect', lt.x, lt.y, { scale: 0.55, layer: 'top' });
            this.addFloatText(p.x, p.y - 42, `货舱已满！现场变卖 +${salvageGold}G`, '#ffd354');
            this.loots.splice(i, 1);
          }
        }
      }
    }

    _updateMinesAndSmokes(dt) {
      for (let i = this.smokes.length - 1; i >= 0; i--) {
        this.smokes[i].age += dt;
        if (this.smokes[i].age >= this.smokes[i].life) this.smokes.splice(i, 1);
      }
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i];
        m.age += dt;
        if (m.age >= m.life) { this.mines.splice(i, 1); continue; }
        if (m.age < m.armTime) continue;

        let triggered = false;
        for (const e of this.enemies) {
          if (dist(m.x, m.y, e.x, e.y) < m.radius + e.radius) { triggered = true; break; }
        }
        if (!triggered) {
          for (const b of this.bosses) {
            if (!b.dead && dist(m.x, m.y, b.x, b.y) < m.radius + b.radius) { triggered = true; break; }
          }
        }
        if (triggered) {
          this.vfx.spawn('fx_powder_keg', m.x, m.y, { scale: 0.78, layer: 'top' });
          this.sound.playCannon(true);
          this.sound.playHit(true);
          this.cam.shake = Math.max(this.cam.shake, 11);
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            if (dist(m.x, m.y, e.x, e.y) < 145) this._damageEnemy(e, 115, m.x, m.y);
          }
          for (const b of this.bosses) {
            if (!b.dead && dist(m.x, m.y, b.x, b.y) < 165) this._damageBoss(b, 130);
          }
          for (const ft of this.forts) {
            if (!ft.dead && dist(m.x, m.y, ft.x, ft.y) < 165) this._damageFort(ft, 145);
          }
          this.mines.splice(i, 1);
        }
      }
    }

    _playerInSmoke() {
      return this.smokes.some((s) => dist(this.player.x, this.player.y, s.x, s.y) <= s.radius);
    }

    // AI 船只实装武器开火：全面强化 AI 射速、弹速与精准度，并携带真实弹药穿甲等级！
    // 传入 onlyWeaponId 时（服务端 sail_pve_attack 还原共享 AI 船开火）：跳过冷却/射程门控直接发射指定武器。
    _fireAIShipWeapons(e, targetX, targetY, onlyWeaponId = null) {
      const slots = onlyWeaponId
        ? [{ id: onlyWeaponId, timer: 0 }]
        : (e.weaponSlots || []);
      if (slots.length === 0) return false;
      const dToTarget = dist(e.x, e.y, targetX, targetY);
      const ammo = (G.AMMO_TYPES && G.AMMO_TYPES[e.ammoId]) || { tier: 1, penTier: 1, short: '1级弹', dmgMult: 1.00, armorPen: 0, burn: false };
      const hasPowder = Array.isArray(e.loadoutMods) && e.loadoutMods.includes('mod_powder');
      const powderDmg = hasPowder ? 1.22 : 1.0;
      const powderRate = hasPowder ? 1.24 : 1.0;
      const enemyDmgFactor = 0.78;
      const aiAmmoScale = ammo.dmgMult || 1;
      const ammoTier = ammo.penTier || ammo.tier || 1;
      const armorPen = ammo.armorPen || 0;
      let firedAny = false;

      for (const slot of slots) {
        if (!onlyWeaponId && slot.timer > 0) continue;
        const md = G.MODULES_DATA && G.MODULES_DATA[slot.id];
        if (!md || md.kind !== 'weapon') continue;
        const effRange = Math.max(300, (md.range || 380) * 1.08);
        if (!onlyWeaponId && dToTarget > effRange) continue;

        if (!onlyWeaponId) slot.timer = Math.max(0.62, (md.cd * 1.18) / powderRate);
        firedAny = true;

        const aim = Math.atan2(targetY - e.y, targetX - e.x) + (onlyWeaponId ? 0 : (Math.random() - 0.5) * 0.07);
        const mx = e.x + Math.cos(aim) * 26;
        const my = e.y + Math.sin(aim) * 26;
        const shotDmg = Math.max(5, Math.round(md.dmg * aiAmmoScale * powderDmg * enemyDmgFactor));
        const shotBurn = Math.max(md.burnDmg || 0, ammo.burn ? 12 : 0);
        const wMeta = this.assets.getItemMeta(slot.id);
        const sourceLabel = `${e.name}·${wMeta ? wMeta.name : slot.id}(${ammo.short})`;
        const speedScale = 0.92;

        if (md.weaponType === 'mortar') {
          const d = Math.min(effRange, dToTarget);
          const tx = e.x + Math.cos(aim) * d;
          const ty = e.y + Math.sin(aim) * d;
          this.projectiles.push({
            from: 'enemy', kind: 'mortar', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            sx: mx, sy: my, x: mx, y: my, tx, ty,
            age: 0, flightTime: Math.max(0.65, d / ((md.projSpeed || 330) * 0.9)),
            dmg: shotDmg, burnDmg: shotBurn, aoe: (md.aoe || 84) * 0.85, radius: 13,
          });
          this.vfx.spawn('fx_cannon_shot', mx, my, { scale: 0.48, angle: aim, layer: 'top' });
        } else if (md.weaponType === 'flame') {
          this.projectiles.push({
            from: 'enemy', kind: 'flame_bolt', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, burnDmg: Math.max(10, shotBurn), range: effRange + 40, traveled: 0, radius: 11, angle: aim,
          });
          this.vfx.spawn('fx_greek_fire', mx, my, { scale: 0.72, angle: aim, layer: 'top' });
        } else if (md.weaponType === 'frost') {
          this.projectiles.push({
            from: 'enemy', kind: 'frost_shard', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, slow: md.slow || 0.42, burnDmg: shotBurn, range: effRange + 40, traveled: 0, radius: 10, angle: aim,
          });
          this.vfx.spawn('fx_broadside_flash', mx, my, { scale: 0.42, angle: aim, layer: 'top' });
        } else if (md.weaponType === 'trident') {
          this.projectiles.push({
            from: 'enemy', kind: 'trident_bolt', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, burnDmg: shotBurn, range: effRange + 40, traveled: 0, radius: 11, angle: aim,
          });
          this.vfx.spawn('fx_chain_lightning', mx, my, { scale: 0.45, angle: aim, layer: 'top' });
        } else if (md.weaponType === 'soul') {
          this.projectiles.push({
            from: 'enemy', kind: 'soul_bolt', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, lifesteal: md.lifesteal || 0.18, burnDmg: shotBurn, range: effRange + 40, traveled: 0, radius: 11, angle: aim,
          });
          this.vfx.spawn('fx_soul_leech', mx, my, { scale: 0.48, layer: 'top' });
        } else if (md.weaponType === 'harpoon') {
          this.projectiles.push({
            from: 'enemy', kind: 'harpoon', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, slow: md.slow || 0.45, burnDmg: shotBurn, range: effRange + 40, traveled: 0, radius: 9, angle: aim,
          });
        } else if (md.weaponType === 'chain_shot') {
          this.projectiles.push({
            from: 'enemy', kind: 'chain_shot', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, slow: md.slow || 0.32, burnDmg: shotBurn, range: effRange + 40, traveled: 0, radius: 9, angle: aim,
          });
          this.vfx.spawn('fx_broadside_flash', mx, my, { scale: 0.38, angle: aim, layer: 'top' });
        } else if (md.weaponType === 'carronade') {
          this.projectiles.push({
            from: 'enemy', kind: 'carronade_shot', ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
            x: mx, y: my, vx: Math.cos(aim) * md.projSpeed * speedScale, vy: Math.sin(aim) * md.projSpeed * speedScale,
            dmg: shotDmg, knockback: md.knockback || 115, burnDmg: shotBurn, range: effRange + 30, traveled: 0, radius: 11, angle: aim,
          });
          this.vfx.spawn('fx_cannon_shot', mx, my, { scale: 0.52, angle: aim, layer: 'top' });
        } else {
          const count = md.count || 1;
          const projKind = md.weaponType === 'swivel' ? 'swivel_shot'
            : (md.weaponType === 'musket' ? 'musket_shot'
            : (md.weaponType === 'culverin' ? 'culverin_shot'
            : (e.role === 'ghost' ? 'ghost_orb' : 'enemy_cannon')));
          const rad = md.weaponType === 'musket' ? 5 : (md.weaponType === 'swivel' ? 6 : (md.weaponType === 'scatter' ? 6 : 9));
          for (let k = 0; k < count; k++) {
            const off = count === 1 ? 0 : ((k / (count - 1)) - 0.5) * (md.spread || 0.22);
            const a = aim + off + (onlyWeaponId ? 0 : (Math.random() - 0.5) * 0.025);
            this.projectiles.push({
              from: 'enemy', kind: projKind, ownerShip: e, weaponId: slot.id, sourceLabel, ammoTier, armorPen,
              x: mx, y: my,
              vx: Math.cos(a) * (md.projSpeed || 440) * speedScale,
              vy: Math.sin(a) * (md.projSpeed || 440) * speedScale,
              dmg: shotDmg, burnDmg: shotBurn, range: effRange + 40, traveled: 0, radius: rad, angle: a,
            });
          }
          this.vfx.spawn(count >= 3 ? 'fx_cannon_shot' : 'fx_broadside_flash', mx, my, {
            scale: 0.42, angle: aim, layer: 'top',
          });
        }
      }
      return firedAny;
    }

    _fireSharedAIShipWeapon(e, tx, ty, weaponId) {
      return this._fireAIShipWeapons(e, tx, ty, weaponId || e.weaponSlots?.[0]?.id || e.loadoutWeapons?.[0] || 'mod_swivel');
    }

    _updateAIShips(dt, ev) {
      const p = this.player;
      const cargoVal = this.cargo.estimateCargoValue(this.economy);
      const inSmoke = this._playerInSmoke();
      const now = Date.now();
      const sharedA = 1 - Math.exp(-10 * dt);

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (this.mpConnected && e.isShared) {
          const lead = Math.min(0.28, Math.max(0, (now - (e.lastUpdateAt || now)) / 1000));
          const tx = (e.targetX ?? e.x) + (e.vx || 0) * lead;
          const ty = (e.targetY ?? e.y) + (e.vy || 0) * lead;
          e.x += (tx - e.x) * sharedA;
          e.y += (ty - e.y) * sharedA;
          e.angle += angleDiff(e.angle || 0, e.targetAngle ?? e.angle ?? 0) * sharedA;
          e.wakePhase = ((e.wakePhase || 0) + dt * 16) % 29;
          e.wakeTimer = (e.wakeTimer || 0) - dt;
          if (e.wakeTimer <= 0 && Math.hypot(e.vx || 0, e.vy || 0) > 35 && dist(e.x, e.y, p.x, p.y) < 1500) {
            e.wakeTimer = 0.2;
            this.spawnRipple(e.x, e.y, 18, '#b2f7f4');
          }
          continue;
        }
        e.fireCd = Math.max(0, e.fireCd - dt);
        if (e.weaponSlots) {
          for (const sl of e.weaponSlots) sl.timer = Math.max(0, sl.timer - dt);
        }
        if (e.burnTimer > 0) {
          e.burnTimer = Math.max(0, e.burnTimer - dt);
          e.burnTick = (e.burnTick || 0) + dt;
          if (e.burnTick >= 0.75) {
            e.burnTick = 0;
            const bd = Math.round((e.burnDps || 12) * 0.75);
            this.spawnParticles(e.x, e.y - 10, 4, '#ff7a3b', 70, 3.5);
            this._damageEnemy(e, bd, e.x, e.y, false, 0, e.burnTier);
            if (!this.enemies.includes(e)) continue;
          }
        }

        const dToPlayer = dist(e.x, e.y, p.x, p.y);
        const home = G.getSectorByNum(e.homeSectorNum);
        const baseRange = home.isCore ? 295 : home.isSpawnSector ? 220 : 255;
        const aggroDist = (baseRange + Math.min(45, cargoVal * 0.08)) *
          (1 - ev.stats.stealthBonus) * (this.petId === 'pet_ghostcat' ? 0.85 : 1) *
          (this.flagId === 'flag_ghost' && e.role === 'ghost' ? 0.8 : 1) * (this.weather === 'mist' ? 0.82 : 1);
        e.returnTimer = Math.max(0, e.returnTimer - dt);
        e.smokeTimer = inSmoke ? e.smokeTimer + dt : 0;
        if (!e.alerted && !inSmoke && !e.returnTimer && e.faction === 'hostile' && dToPlayer < aggroDist) {
          e.alerted = true;
          this.vfx.spawn('fx_alert_mark', e.x, e.y - 44, { scale: 0.65, layer: 'top' });
        }
        e.chaseTimer = e.alerted && dToPlayer > 260 ? e.chaseTimer + dt : 0;
        const outside = !e.isExtractionInterceptor && (e.x < home.x0 - 280 || e.x > home.x1 + 280 ||
          e.y < home.y0 - 280 || e.y > home.y1 + 280);
        if (e.alerted && (dToPlayer > 460 || e.chaseTimer > 7 || e.smokeTimer > 1.2 || outside)) {
          e.alerted = false;
          e.chaseTimer = 0;
          e.returnTimer = 3;
          const away = Math.atan2(e.y - p.y, e.x - p.x);
          e.destX = clamp(e.x + Math.cos(away) * 660, home.x0 + 200, home.x1 - 200);
          e.destY = clamp(e.y + Math.sin(away) * 660, home.y0 + 200, home.y1 - 200);
        }

        let targetX = e.destX, targetY = e.destY;
        let desiredSpd = e.speed;

        if (e.alerted) {
          // 聪明海战走位：依据所装武器射程动态保持理想交战距离！
          const idealDist = Math.min(310, Math.max(185, (e.maxWeaponRange || 360) * 0.62));
          const ang = Math.atan2(p.y - e.y, p.x - e.x);
          if (dToPlayer > idealDist + 55) {
            targetX = p.x; targetY = p.y;
          } else {
            const orbitAng = ang + Math.PI * 0.44;
            targetX = e.x + Math.cos(orbitAng) * 200;
            targetY = e.y + Math.sin(orbitAng) * 200;
          }

          // 使用该船实际装备的武器库武器与弹药开火！
          if (!inSmoke && dToPlayer < (e.maxWeaponRange || 420) + 30) {
            this._fireAIShipWeapons(e, p.x, p.y);
          }
        } else {
          // 活态海洋生态：海盗未锁定玩家时，若遇到附近商船会按自身真实武器火力拦截交火！
          let chasedMerchant = false;
          if ((e.role === 'pirate' || e.role === 'raider') && e.fireCd <= 0) {
            const prey = this.enemies.find((other) => other.role === 'merchant' && dist(e.x, e.y, other.x, other.y) < 320);
            if (prey) {
              chasedMerchant = true;
              targetX = prey.x; targetY = prey.y;
              e.fireCd = 2.6;
              const aim = Math.atan2(prey.y - e.y, prey.x - e.x);
              const firstMd = G.MODULES_DATA[e.loadoutWeapons && e.loadoutWeapons[0]];
              const ammoM = (G.AMMO_TYPES && G.AMMO_TYPES[e.ammoId]?.dmgMult) || 1.0;
              const skirmishDmg = Math.max(10, Math.round((firstMd ? firstMd.dmg : 16) * ammoM * 0.55));
              this.vfx.spawn('fx_broadside_flash', e.x + Math.cos(aim) * 20, e.y + Math.sin(aim) * 20, { scale: 0.35, angle: aim, layer: 'top' });
              const hit = this._resolveArmorDamage(skirmishDmg, prey.armorTier, prey.armorHp, G.AMMO_TYPES[e.ammoId]?.penTier);
              prey.armorHp = hit.newArmorHp;
              prey.hp -= hit.hpDmg;
              prey.hitFlash = 0.14;
              if (prey.hp <= 0) {
                const pidx = this.enemies.indexOf(prey);
                if (pidx >= 0) {
                  this.enemies.splice(pidx, 1);
                  if (pidx < i) i--;
                }
                const drop = prey.lootPool[Math.floor(Math.random() * prey.lootPool.length)];
                this.spawnLoot(prey.x, prey.y, drop, false);
                this.vfx.spawn('fx_ship_sink', prey.x, prey.y, { scale: 0.52, layer: 'top' });
              }
            }
          }
          // 巡航：严格留在所属九宫格区块内（防止 5~6 级核心战舰越界进入 1/3/7/9 出生角！）
          if (!chasedMerchant && dist(e.x, e.y, e.destX, e.destY) < 220) {
            e.destX = home.x0 + 260 + Math.random() * (home.x1 - home.x0 - 520);
            e.destY = home.y0 + 240 + Math.random() * (home.y1 - home.y0 - 480);
          }
          desiredSpd *= 0.72;
        }

        if (e.slowTimer > 0) desiredSpd *= 0.52;
        const moveAng = Math.atan2(targetY - e.y, targetX - e.x);
        e.angle += angleDiff(e.angle, moveAng) * Math.min(1, dt * 3.0);
        e.vx = Math.cos(e.angle) * desiredSpd;
        e.vy = Math.sin(e.angle) * desiredSpd;
        e.x = clamp(e.x + e.vx * dt, 160, G.WORLD_W - 160);
        e.y = clamp(e.y + e.vy * dt, 160, G.WORLD_H - 160);
        this._resolveObstacles(e, e.radius);
        e.wakePhase = (e.wakePhase + dt * 16) % 29;
      }
    }

    _updateBosses(dt, ev) {
      const p = this.player;
      const inSmoke = this._playerInSmoke();
      const now = Date.now();
      const sharedA = 1 - Math.exp(-10 * dt);
      for (const b of this.bosses) {
        if (this.mpConnected && b.isShared) {
          b.phase = (b.phase || 0) + dt * 2.64;
          b.hitFlash = Math.max(0, (b.hitFlash || 0) - dt);
          if (b.dead) {
            b.respawnTimer = Math.max(0, (b.respawnTimer || 0) - dt);
            continue;
          }
          const lead = Math.min(0.28, Math.max(0, (now - (b.lastUpdateAt || now)) / 1000));
          const tx = (b.targetX ?? b.x) + (b.vx || 0) * lead;
          const ty = (b.targetY ?? b.y) + (b.vy || 0) * lead;
          b.x += (tx - b.x) * sharedA;
          b.y += (ty - b.y) * sharedA;
          b.wakeTimer = (b.wakeTimer || 0) - dt;
          if (b.wakeTimer <= 0 && dist(b.x, b.y, p.x, p.y) < 1400) {
            b.wakeTimer = 0.35;
            this.spawnRipple(b.x, b.y, 34, '#b2f7f4');
          }
          continue;
        }
        if (b.dead) {
          b.respawnTimer -= dt;
          if (b.respawnTimer <= 0) {
            b.dead = false;
            b.enraged = false;
            b.hp = b.maxHp;
            b.armorHp = b.maxArmorHp;
            b.attackCd = 1.56;
            b.burnTimer = b.burnTick = 0;
            b.x = b.homeX; b.y = b.homeY;
          }
          continue;
        }
        b.phase += dt * 2.64;
        b.hitFlash = Math.max(0, b.hitFlash - dt);
        b.attackCd = Math.max(0, b.attackCd - dt);
        if (b.burnTimer > 0) {
          b.burnTimer = Math.max(0, b.burnTimer - dt);
          b.burnTick = (b.burnTick || 0) + dt;
          if (b.burnTick >= 0.75) {
            b.burnTick = 0;
            this.spawnParticles(b.x, b.y - 14, 5, '#ff7a3b', 80, 4);
            this._damageBoss(b, Math.round((b.burnDps || 12) * 0.75), false, 0, b.burnTier);
            if (b.dead) continue;
          }
        }

        const d = dist(b.x, b.y, p.x, p.y);
        const aggro = (460 + ev.stats.cursedCount * 180) * (1 - ev.stats.stealthBonus * 0.75) * (this.petId === 'pet_ghostcat' ? 0.85 : 1.0) * (this.flagId === 'flag_ghost' ? 0.8 : 1.0);

        if (d < aggro && !inSmoke) {
          // 追逐游弋
          const ang = Math.atan2(p.y - b.y, p.x - b.x);
          const spd = (b.id === 'monster_serpent' ? 92 : 64) * (b.enraged ? 1.32 : 1.2);
          if (d > 140) {
            b.x += Math.cos(ang) * spd * dt;
            b.y += Math.sin(ang) * spd * dt;
          }
          if (b.attackCd <= 0) {
            if (b.id === 'monster_kraken') {
              // 章鱼王：先在玩家航路上生成 2 处（狂暴二阶段 3 处！）预警红圈，再破浪冲出猩红触手砸击！
              b.attackCd = (b.enraged ? 2.4 : 3.1) * 0.78;
              this.sound.playBossRoar();
              const slams = b.enraged ? 3 : 2;
              for (let k = 0; k < slams; k++) {
                const tx = p.x + p.vx * (0.32 + k * 0.34) + (k > 0 ? (Math.random() - 0.5) * 115 : 0);
                const ty = p.y + p.vy * (0.32 + k * 0.34) + (k > 0 ? (Math.random() - 0.5) * 115 : 0);
                this.telegraphs.push({ kind: 'tentacle', x: tx, y: ty, radius: 66, age: 0, fuse: b.enraged ? 0.92 : 1.05, eruptAge: 0, erupted: false, ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 30 : 26) * 1.35) });
              }
            } else if (b.id === 'monster_frostcrab') {
              // 极冰水晶巨蟹王：扇形冰锥齐射（附带减速！）+ 极寒冰环爆发预警！
              b.attackCd = (b.enraged ? 2.25 : 2.95) * 0.78;
              this.sound.playBossRoar();
              const offsets = b.enraged ? [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5] : [-0.36, -0.12, 0.12, 0.36];
              for (const off of offsets) {
                const a = ang + off;
                this.projectiles.push({
                  from: 'enemy', kind: 'frost_shard',
                  x: b.x + Math.cos(a) * 42, y: b.y + Math.sin(a) * 42,
                  vx: Math.cos(a) * (b.enraged ? 375 : 335), vy: Math.sin(a) * (b.enraged ? 375 : 335),
                  ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 24 : 19) * 1.35), slow: 0.42, range: 520, traveled: 0, radius: 11, angle: a,
                });
              }
              this.telegraphs.push({ kind: 'frost_ring', x: p.x + p.vx * 0.4, y: p.y + p.vy * 0.4, radius: 78, age: 0, fuse: b.enraged ? 0.95 : 1.15, eruptAge: 0, erupted: false, ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 30 : 24) * 1.35) });
            } else if (b.id === 'monster_whale_phantom') {
              // 幽灵星海巨鲸王：发射极光幽魂球扇形弹幕 + 召唤第 13 套自研 PixelFX 星海潮汐漩涡！
              b.attackCd = (b.enraged ? 2.1 : 2.85) * 0.78;
              this.sound.playBossRoar();
              const offsets = b.enraged ? [-0.46, -0.23, 0, 0.23, 0.46] : [-0.30, 0, 0.30];
              for (const off of offsets) {
                const a = ang + off;
                this.projectiles.push({
                  from: 'enemy', kind: 'ghost_orb',
                  x: b.x + Math.cos(a) * 48, y: b.y + Math.sin(a) * 48,
                  vx: Math.cos(a) * (b.enraged ? 350 : 300), vy: Math.sin(a) * (b.enraged ? 350 : 300),
                  ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 25 : 20) * 1.35), range: 540, traveled: 0, radius: 12, angle: a,
                });
              }
              this.telegraphs.push({ kind: 'maelstrom', x: p.x + p.vx * 0.35, y: p.y + p.vy * 0.35, radius: 86, age: 0, fuse: b.enraged ? 0.92 : 1.15, eruptAge: 0, erupted: false, ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 30 : 24) * 1.35) });
            } else if (b.id === 'monster_lavaturtle') {
              // 熔岩火山海龙龟：喷吐炽热熔岩弹 + 火山熔岩环预警轰炸！
              b.attackCd = (b.enraged ? 2.2 : 2.95) * 0.78;
              this.sound.playBossRoar();
              const offsets = b.enraged ? [-0.45, -0.22, 0, 0.22, 0.45] : [-0.28, 0, 0.28];
              for (const off of offsets) {
                const a = ang + off;
                this.projectiles.push({
                  from: 'enemy', kind: 'flame_bolt',
                  x: b.x + Math.cos(a) * 44, y: b.y + Math.sin(a) * 44,
                  vx: Math.cos(a) * (b.enraged ? 370 : 325), vy: Math.sin(a) * (b.enraged ? 370 : 325),
                  ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 26 : 21) * 1.35), range: 520, traveled: 0, radius: 12, angle: a,
                });
              }
              const rings = b.enraged ? 2 : 1;
              for (let r = 0; r < rings; r++) {
                this.telegraphs.push({ kind: 'magma_ring', x: p.x + p.vx * (0.35 + r * 0.3), y: p.y + p.vy * (0.35 + r * 0.3), radius: 80, age: 0, fuse: b.enraged ? 0.98 : 1.15, eruptAge: 0, erupted: false, ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 34 : 28) * 1.35) });
              }
            } else {
              // 翡翠海龙王：三连扇形（狂暴二阶段五连！）幽青雷水球 + 落雷预警打击！
              b.attackCd = (b.enraged ? 2.15 : 2.8) * 0.78;
              this.sound.playCannon(true);
              const offsets = b.enraged ? [-0.46, -0.23, 0, 0.23, 0.46] : [-0.26, 0, 0.26];
              for (const off of offsets) {
                const a = ang + off;
                this.projectiles.push({
                  from: 'enemy', kind: 'ghost_orb',
                  x: b.x + Math.cos(a) * 40, y: b.y + Math.sin(a) * 40,
                  vx: Math.cos(a) * (b.enraged ? 385 : 355), vy: Math.sin(a) * (b.enraged ? 385 : 355),
                  ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 25 : 22) * 1.35), range: 540, traveled: 0, radius: 11, angle: a,
                });
              }
              if (Math.random() < (b.enraged ? 0.8 : 0.55)) {
                this.telegraphs.push({ kind: 'lightning', x: p.x + p.vx * 0.5, y: p.y + p.vy * 0.5, radius: 74, age: 0, fuse: b.enraged ? 0.98 : 1.15, eruptAge: 0, erupted: false, ammoTier: b.armorTier, dmg: Math.round((b.enraged ? 34 : 30) * 1.35) });
              }
            }
          }
        } else {
          // 围绕领地优雅巡航
          const rx = b.homeX + Math.cos(b.phase * 0.35) * 180;
          const ry = b.homeY + Math.sin(b.phase * 0.28) * 130;
          b.x += (rx - b.x) * dt * 0.72;
          b.y += (ry - b.y) * dt * 0.72;
        }
        const home = G.getSectorByNum(b.sectorNum);
        b.x = clamp(b.x, home.x0 + b.radius, home.x1 - b.radius);
        b.y = clamp(b.y, home.y0 + b.radius, home.y1 - b.radius);
      }
    }

    _hitRemoteShip(target, pr) {
      this.net.sendPvpHit(target.userId, pr);
      // 只预估命中反馈，船血由对方快照确认。晶盾先承伤。
      const absorbed = Math.min(target.shield || 0, pr.dmg);
      target.shield = (target.shield || 0) - absorbed;
      if (pr.dmg > absorbed) this._hitArmor(target, pr.dmg - absorbed, pr.ammoTier, pr.armorPen, pr.x, pr.y, pr.isCrit);
    }

    _hitRemoteShips(pr, radius, splash = false) {
      if (!this.mpConnected || pr.escort) return false;
      for (const target of this.remotePlayers) {
        if (target.inSmoke || target.hp <= 0 || Math.abs(target.x - pr.x) > radius + 30 ||
            Math.abs(target.y - pr.y) > radius + 30 || dist(pr.x, pr.y, target.x, target.y) > radius + 30) continue;
        this._hitRemoteShip(target, pr);
        if (!splash) return true;
      }
      return false;
    }

    _damageEscort(esc, pr) {
      esc.hp -= this._hitArmor(esc, pr.dmg, pr.ammoTier, pr.armorPen, esc.x, esc.y);
      if (esc.hp > 0) return;
      esc.dead = true;
      esc.respawnTimer = 35;
      this.vfx.spawn('fx_ship_sink', esc.x, esc.y, { scale: 0.55, layer: 'top' });
    }

    _updateProjectiles(dt) {
      const p = this.player;
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];

        // 高抛迫击炮专属弧线逻辑（支持玩家与装备迫击炮的敌舰双向轰炸！）
        if (pr.kind === 'mortar') {
          pr.age += dt;
          const u = Math.min(1, pr.age / pr.flightTime);
          pr.x = pr.sx + (pr.tx - pr.sx) * u;
          pr.y = pr.sy + (pr.ty - pr.sy) * u;
          if (pr.rainbow) {
            (pr.trail ||= []).push([pr.x, pr.y - (pr.z || 0)]);
            if (pr.trail.length > 8) pr.trail.shift();
          }
          pr.z = Math.sin(u * Math.PI) * 95;
          if (u >= 1) {
            this.vfx.spawn('fx_powder_keg', pr.tx, pr.ty, { scale: 0.72, layer: 'top' });
            this.vfx.spawn('sea_splash', pr.tx, pr.ty, { scale: 0.85, layer: 'water' });
            this.sound.playHit(true);
            this.cam.shake = Math.max(this.cam.shake, 8);
            if (pr.from === 'player') {
              this._hitRemoteShips(pr, pr.aoe, true);
              for (let j = this.enemies.length - 1; j >= 0; j--) {
                const e = this.enemies[j];
                if (dist(pr.tx, pr.ty, e.x, e.y) <= pr.aoe + e.radius) this._damageEnemy(e, pr.dmg, pr.tx, pr.ty, !!pr.isCrit, pr.armorPen || 0, pr.ammoTier || 0, { burnDps: pr.burnDmg || 0, burnTier: pr.ammoTier || 0 });
              }
              for (const b of this.bosses) {
                if (!b.dead && dist(pr.tx, pr.ty, b.x, b.y) <= pr.aoe + b.radius) this._damageBoss(b, pr.dmg, !!pr.isCrit, pr.armorPen || 0, pr.ammoTier || 0, { burnDps: pr.burnDmg || 0, burnTier: pr.ammoTier || 0 });
              }
              for (const ft of this.forts) {
                if (!ft.dead && dist(pr.tx, pr.ty, ft.x, ft.y) <= pr.aoe + ft.radius) this._damageFort(ft, pr.dmg, !!pr.isCrit, pr.armorPen || 0);
              }
            } else {
              for (const esc of this.escorts) {
                if (!esc.dead && dist(pr.tx, pr.ty, esc.x, esc.y) <= pr.aoe + esc.radius) {
                  this._damageEscort(esc, pr);
                }
              }
              if (dist(pr.tx, pr.ty, p.x, p.y) <= pr.aoe + 26) {
                if (pr.burnDmg) p.burnTimer = Math.max(p.burnTimer, 3.0);
                this._damagePlayer(pr.dmg, pr.tx, pr.ty, pr.sourceLabel || '敌舰迫击炮轰击', pr.ammoTier || 0, pr.armorPen || 0);
              }
            }
            this.projectiles.splice(i, 1);
          }
          continue;
        }

        const stepX = pr.vx * dt, stepY = pr.vy * dt;
        if (!pr.trail) pr.trail = [];
        pr.trail.push([pr.x, pr.y]);
        if (pr.trail.length > (pr.rainbow ? 8 : 5)) pr.trail.shift();
        pr.x += stepX; pr.y += stepY;
        pr.traveled += Math.hypot(stepX, stepY);

        if (pr.traveled >= pr.range) {
          this.vfx.spawn('sea_splash', pr.x, pr.y, { scale: 0.45, layer: 'water' });
          this.spawnRipple(pr.x, pr.y, 34, '#dffcf8');
          this.projectiles.splice(i, 1);
          continue;
        }

        // 命中岛屿/礁石阻挡
        let hitRock = false;
        for (const r of this.reefs) {
          if (dist(pr.x, pr.y, r.x, r.y) < r.radius) { hitRock = true; break; }
        }
        if (hitRock) {
          this.vfx.spawn('sea_splash', pr.x, pr.y, { scale: 0.45, layer: 'water' });
          this.projectiles.splice(i, 1);
          continue;
        }

        if (pr.from === 'player') {
          let hit = false;
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            if (dist(pr.x, pr.y, e.x, e.y) < e.radius + pr.radius) {
              if (pr.slow && !e.isShared) e.slowTimer = 3.2;
              if (pr.kind === 'frost_shard') this.vfx.spawn('fx_frost_nova', pr.x, pr.y, { scale: 0.72, layer: 'top' });
              if (pr.kind === 'soul_bolt') {
                this.vfx.spawn('fx_soul_leech', pr.x, pr.y, { scale: 0.85, layer: 'top' });
                const heal = Math.max(4, Math.round(pr.dmg * (pr.lifesteal || 0.18)));
                p.hp = Math.min(p.maxHp, p.hp + heal);
                this.addFloatText(p.x, p.y - 42, `+${heal}`, '#6fd17e', 1.0);
              }
              if (pr.kind === 'trident_bolt') {
                this.vfx.spawn('fx_chain_lightning', pr.x, pr.y, { scale: 0.85, layer: 'top' });
                this._triggerChainLightning(e.x, e.y, e, pr.dmg, pr.chainCount || 2, pr.ammoTier);
              }
              if (pr.burnDmg && !e.isShared) { e.burnTimer = 4.0; e.burnDps = pr.burnDmg; e.burnTier = pr.ammoTier; }
              if (pr.knockback && !e.isShared) {
                const ka = Math.atan2(pr.vy || 0, pr.vx || 1);
                e.x = clamp(e.x + Math.cos(ka) * (pr.knockback * 0.24), 160, G.WORLD_W - 160);
                e.y = clamp(e.y + Math.sin(ka) * (pr.knockback * 0.24), 160, G.WORLD_H - 160);
                this._resolveObstacles(e, e.radius);
              }
              if (pr.phoenixNova) this.vfx.spawn('fx_phoenix_nova', pr.x, pr.y, { scale: 0.92, layer: 'top' });
              // 夺宝鱼叉核心爽点：命中敌船直接扯落一件可打捞浮货！
              if (pr.pullLoot && !e.pulledOnce && e.lootPool?.length) {
                e.pulledOnce = true;
                const item = e.lootPool[Math.floor(Math.random() * e.lootPool.length)];
                this.spawnLoot((e.x + p.x) * 0.5, (e.y + p.y) * 0.5, item, false);
              }
              this._damageEnemy(e, pr.dmg, pr.x, pr.y, !!pr.isCrit, pr.armorPen || 0, pr.ammoTier || 0, { burnDps: pr.burnDmg || 0, burnTier: pr.ammoTier || 0, slow: pr.slow ? 3.2 : 0 });
              hit = true; break;
            }
          }
          if (!hit) {
            for (const b of this.bosses) {
              if (!b.dead && dist(pr.x, pr.y, b.x, b.y) < b.radius + pr.radius) {
                if (pr.kind === 'frost_shard') this.vfx.spawn('fx_frost_nova', pr.x, pr.y, { scale: 0.85, layer: 'top' });
                if (pr.kind === 'soul_bolt') {
                  this.vfx.spawn('fx_soul_leech', pr.x, pr.y, { scale: 0.96, layer: 'top' });
                  const heal = Math.max(5, Math.round(pr.dmg * (pr.lifesteal || 0.18)));
                  p.hp = Math.min(p.maxHp, p.hp + heal);
                  this.addFloatText(p.x, p.y - 42, `+${heal}`, '#6fd17e', 1.05);
                }
                if (pr.kind === 'trident_bolt') {
                  this.vfx.spawn('fx_chain_lightning', pr.x, pr.y, { scale: 0.95, layer: 'top' });
                  this._triggerChainLightning(b.x, b.y, b, pr.dmg, pr.chainCount || 2, pr.ammoTier);
                }
                if (pr.burnDmg && !b.isShared) { b.burnTimer = 4.0; b.burnDps = pr.burnDmg; b.burnTier = pr.ammoTier; }
                this._damageBoss(b, pr.dmg, !!pr.isCrit, pr.armorPen || 0, pr.ammoTier || 0, { burnDps: pr.burnDmg || 0, burnTier: pr.ammoTier || 0 });
                hit = true; break;
              }
            }
          }
          if (!hit) {
            for (const ft of this.forts) {
              if (!ft.dead && dist(pr.x, pr.y, ft.x, ft.y) < ft.radius + pr.radius) {
                if (pr.kind === 'soul_bolt') {
                  this.vfx.spawn('fx_soul_leech', pr.x, pr.y, { scale: 0.9, layer: 'top' });
                  const heal = Math.max(4, Math.round(pr.dmg * (pr.lifesteal || 0.18)));
                  p.hp = Math.min(p.maxHp, p.hp + heal);
                  this.addFloatText(p.x, p.y - 42, `+${heal}`, '#6fd17e', 1.0);
                }
                if (pr.kind === 'trident_bolt') {
                  this.vfx.spawn('fx_chain_lightning', pr.x, pr.y, { scale: 0.9, layer: 'top' });
                  this._triggerChainLightning(ft.x, ft.y, ft, pr.dmg, pr.chainCount || 2, pr.ammoTier);
                }
                if (pr.burnDmg) { ft.burnTimer = 4.0; ft.burnDps = pr.burnDmg; }
                this._damageFort(ft, pr.dmg, !!pr.isCrit, pr.armorPen || 0);
                hit = true; break;
              }
            }
          }
          if (hit || this._hitRemoteShips(pr, pr.radius)) this.projectiles.splice(i, 1);
        } else {
          let hitEscort = false;
          for (const esc of this.escorts) {
            if (!esc.dead && dist(pr.x, pr.y, esc.x, esc.y) < esc.radius + pr.radius) {
              this._damageEscort(esc, pr);
              hitEscort = true;
              this.projectiles.splice(i, 1);
              break;
            }
          }
          if (!hitEscort && dist(pr.x, pr.y, p.x, p.y) < 30 + pr.radius) {
            if (pr.slow) p.slowTimer = Math.max(p.slowTimer, 2.6);
            if (pr.burnDmg) p.burnTimer = Math.max(p.burnTimer, 3.2);
            if (pr.knockback) {
              const ka = Math.atan2(pr.vy || 0, pr.vx || 1);
              p.vx += Math.cos(ka) * pr.knockback * 0.8;
              p.vy += Math.sin(ka) * pr.knockback * 0.8;
            }
            if (pr.lifesteal && pr.ownerShip && pr.ownerShip.hp > 0 && this.enemies.includes(pr.ownerShip)) {
              const heal = Math.max(4, Math.round(pr.dmg * pr.lifesteal));
              pr.ownerShip.hp = Math.min(pr.ownerShip.maxHp, pr.ownerShip.hp + heal);
              this.vfx.spawn('fx_soul_leech', pr.ownerShip.x, pr.ownerShip.y, { scale: 0.6, layer: 'top' });
            }
            this._damagePlayer(pr.dmg, pr.x, pr.y, pr.sourceLabel || '敌舰炮击', pr.ammoTier || 0, pr.armorPen || 0);
            this.projectiles.splice(i, 1);
          }
        }
      }
    }

    _updateForts(dt) {
      const p = this.player;
      const inSmoke = this._playerInSmoke();
      for (const ft of this.forts) {
        if (ft.dead) {
          ft.respawnTimer -= dt;
          if (ft.respawnTimer <= 0) {
            ft.dead = false;
            ft.hp = ft.maxHp;
          }
          continue;
        }
        ft.hitFlash = Math.max(0, ft.hitFlash - dt);
        ft.fireCd = Math.max(0, ft.fireCd - dt);
        if (ft.burnTimer > 0) {
          ft.burnTimer = Math.max(0, ft.burnTimer - dt);
          ft.burnTick = (ft.burnTick || 0) + dt;
          if (ft.burnTick >= 0.75) {
            ft.burnTick = 0;
            this.spawnParticles(ft.x, ft.y - 14, 5, '#ff7a3b', 75, 4);
            this._damageFort(ft, Math.round((ft.burnDps || 12) * 0.75), false);
            if (ft.dead) continue;
          }
        }
        const d = dist(p.x, p.y, ft.x, ft.y);
        if (d < 440 && !inSmoke && ft.fireCd <= 0) {
          ft.fireCd = 2.05;
          const aim = Math.atan2(p.y - ft.y, p.x - ft.x);
          for (const off of [-0.12, 0.12]) {
            const a = aim + off;
            this.projectiles.push({
              from: 'enemy', kind: 'enemy_cannon',
              x: ft.x + Math.cos(a) * 34, y: ft.y + Math.sin(a) * 34,
              vx: Math.cos(a) * 335, vy: Math.sin(a) * 335,
              dmg: 18, range: 470, traveled: 0, radius: 10, angle: a,
            });
          }
          this.vfx.spawn('fx_broadside_flash', ft.x + Math.cos(aim) * 32, ft.y + Math.sin(aim) * 32, { scale: 0.55, angle: aim, layer: 'top' });
        }
      }
    }

    _damageFort(ft, dmg, isCrit = false, armorPen = 0) {
      if (ft.dead) return;
      const effArmor = Math.max(0, 0.35 * (1 - Math.min(1, armorPen || 0)));
      const finalDmg = Math.max(4, Math.round(dmg * (1 - effArmor)));
      ft.hp -= finalDmg;
      ft.hitFlash = 0.16;
      if (isCrit) { this.critsLanded++; this.sound.playCrit(); this.vfx.spawn('fx_crit_burst', ft.x, ft.y, { scale: 1.05, layer: 'top' }); this.spawnParticles(ft.x, ft.y, 10, '#ffe57f', 165, 4.5); }
      this.sound.playHit(true);
      this.vfx.spawn('fx_hull_hit', ft.x, ft.y, { scale: 0.58, layer: 'top' });
      this.spawnParticles(ft.x, ft.y, 7, '#8d99b8', 130, 4);
      this.addFloatText(ft.x, ft.y - 54, isCrit ? `💥 -${finalDmg}` : `-${finalDmg}`, isCrit ? '#ffe57f' : '#ffe082', isCrit ? 1.28 : 1.08);
      if (ft.hp <= 0) {
        if (this.raidStats) this.raidStats.shipsSunk++;
        ft.dead = true;
        ft.respawnTimer = 150;
        this.fortsDestroyed++;
        this.vfx.spawn('fx_boss_shockwave', ft.x, ft.y, { scale: 2.1, layer: 'top' });
        this.vfx.spawn('fx_gold_fountain', ft.x, ft.y - 12, { scale: 1.35, layer: 'top' });
        this.vfx.spawn('fx_ship_sink', ft.x, ft.y, { scale: 0.95, layer: 'top' });
        this.sound.playHorn(true);
        this.sound.playCoin(4);
        this.hitstop = 0.065;
        this.cam.shake = 14;
        const bounty = 4500;
        this.gold += bounty;
        this.economy.recordEvent('gold', this.gold);
        this.addFloatText(ft.x, ft.y - 68, `🏰 +${bounty}G`, '#ffe57f', 1.25);
        this.spawnWreckCrate(ft.x, ft.y + 38, {
          grade: 'boss',
          name: `🏰 ${ft.name}·金库残骸`,
          forcedItems: ['good_chest', Math.random() < 0.25 ? 'good_ocean_tear' : 'good_royal_crown'],
        });
        this.checkStoryAndAchievements();
        this.logVoyage(`🏰 摧毁「${ft.name}」留下金库残骸 +${bounty}G`);
      }
    }

    // 酒馆请水手喝一杯打听神秘沉金坐标 (80G) — 按需开启寻宝之旅！
    buyTavernRumor() {
      const cost = 80;
      if (this.gold < cost) return { ok: false, msg: `请酒馆水手喝酒需要 ${cost} G！` };
      this.gold -= cost;
      this.rumorsBought++;
      const spots = [
        [3460, 2680, '翡翠商海暗礁南侧'], [2620, 5260, '黄金沙漠湾外海珊瑚浅滩'],
        [7260, 1880, '极冰风暴交界冰湾'], [9280, 2460, '沉船坟场南翼暗流'],
        [6840, 5580, '骷髅黑礁深海火山尖岩旁'], [4880, 4420, '迷雾群岛沉没古航道'],
      ];
      const pickSpot = spots[(this.rumorsBought + Math.floor(this.time)) % spots.length];
      const rx = pickSpot[0] + Math.round((Math.random() - 0.5) * 140);
      const ry = pickSpot[1] + Math.round((Math.random() - 0.5) * 140);
      const pool = ['good_chest', 'good_relic', 'good_dragonscale', 'good_ambergris', 'good_pearl'];
      const item = pool[Math.floor(Math.random() * pool.length)];
      this.spawnLoot(rx, ry, item, true, true);
      this.setWaypoint(rx, ry);
      this.sound.playCoin(2);
      const meta = this.assets.getItemMeta(item);
      this.saveGame();
      return {
        ok: true,
        itemId: item,
        x: rx, y: ry,
        msg: `🍺 醉醺醺的老水手压低声音：“${pickSpot[2]}浮出了一只装着「${meta ? meta.name : item}」的沉金浮箱！”（金色航标已为你标好！）`,
      };
    }

    // 额外穿甲值保留给旧武器接口，双池比例只由弹甲等级差决定。
    _resolveArmorDamage(rawFleshDmg, targetArmorTier, targetArmorHp, ammoTier = 1, extraArmorPen = 0) {
      const armorTier = clamp(Math.round(targetArmorTier || 1), 1, 6);
      const full = Math.max(1, Math.round(rawFleshDmg));
      if (!(targetArmorHp > 0)) {
        return { hpDmg: full, armorDmg: 0, newArmorHp: 0, shattered: false, mode: 'flesh', armorTier };
      }
      const gap = armorTier - Math.max(1, Math.round(ammoTier || 1));
      const armorMult = gap > 0 ? G.ARMOR_DECAY_BY_GAP[Math.min(5, gap)]
        : gap === 0 ? 1 : gap === -1 ? 1.15 : 1.30;
      const armorDmg = Math.max(1, Math.round(rawFleshDmg * armorMult));
      const newArmorHp = Math.max(0, targetArmorHp - armorDmg);
      const shattered = newArmorHp === 0;
      let hpDmg = 0;
      if (gap <= 0) {
        const fleshMult = ammoTier >= 7 ? 1 : gap === 0 ? 0.85 : gap === -1 ? 0.95 : 1;
        hpDmg = Math.max(1, Math.round(rawFleshDmg * fleshMult));
      } else if (shattered) {
        hpDmg = Math.round(rawFleshDmg * ((armorDmg - targetArmorHp) / armorDmg));
      }
      return { hpDmg, armorDmg, newArmorHp, shattered, mode: gap > 0 ? 'armor' : 'penetrate', armorTier };
    }

    _hitArmor(target, raw, ammoTier, armorPen, hx, hy, crit = false) {
      const hit = this._resolveArmorDamage(raw, target.armorTier, target.armorHp, ammoTier, armorPen);
      target.armorHp = hit.newArmorHp;
      target.hitFlash = 0.16;
      const y = target.y - (target.radius || 32) - 8;
      if (hit.shattered) {
        this.sound.playArmorBreak();
        this.spawnParticles(hx, hy, 16, '#97e5ff', 205, 5);
        this.addFloatText(target.x, y - 18, '💥 碎甲!', '#97e5ff', 1.15);
      } else if (hit.armorDmg) {
        this.sound.playRicochet();
        this.spawnParticles(hx, hy, 5, '#94a3b8', 110, 3);
        this.addFloatText(target.x, y - (hit.hpDmg ? 18 : 0), `🛡️ -${hit.armorDmg}`, '#93c5fd');
      } else {
        this.sound.playHit(hit.hpDmg >= 40);
      }
      if (crit) {
        this.critsLanded++;
        this.sound.playCrit();
        this.vfx.spawn('fx_crit_burst', hx, hy, { scale: 1, layer: 'top' });
      }
      if (hit.hpDmg) {
        this.vfx.spawn('fx_hull_hit', hx, hy, { scale: crit ? 0.65 : 0.48, layer: 'top' });
        const slayer = ammoTier >= 7 && this.bosses.includes(target);
        if (slayer) this.addFloatText(target.x, y, `🌈 弑神 -${hit.hpDmg}`, 'rainbow', crit ? 1.65 : 1.4);
        else this.addFloatText(target.x, y, `${crit ? '💥 ' : ''}-${hit.hpDmg}`, target === this.player ? '#ff6b6b' : '#ffe57f', crit ? 1.2 : 1);
      }
      return hit.hpDmg;
    }

    _damageEnemy(e, dmg, hx, hy, isCrit = false, armorPen = 0, ammoTier = 0, extra = null) {
      if (e.hp <= 0) return;
      if (this.mpConnected && e.isShared) {
        e.hitFlash = 0.12;
        const x = Number.isFinite(hx) ? hx : e.x, y = Number.isFinite(hy) ? hy : e.y;
        this.spawnParticles(x, y, 6, ammoTier >= 7 ? '#62ffef' : '#ffd166', 125, 3.5);
        this.vfx.spawn('fx_hull_hit', x, y, { scale: isCrit ? 0.55 : 0.4, layer: 'top' });
        this.net?.sendPveHit('ship', e.uid, {
          dmg, ammoTier, pen: armorPen, isCrit, hx: x, hy: y,
          burnDps: extra?.burnDps || 0, burnTier: extra?.burnTier || 0, slow: extra?.slow || 0,
        });
        return;
      }
      e.hp -= this._hitArmor(e, dmg, ammoTier, armorPen, hx, hy, isCrit);
      if (!e.returnTimer && e.smokeTimer <= 1.2 && dist(e.x, e.y, this.player.x, this.player.y) <= 460) e.alerted = true;
      if (e.faction === 'neutral') {
        e.faction = 'hostile';
        this.wantedHeat = Math.min(100, this.wantedHeat + 30);
        this.addFloatText(this.player.x, this.player.y - 48, '☠️ 通缉 +30', '#ff7066');
      }
      if (e.hp <= 0) {
        if (this.raidStats) this.raidStats.shipsSunk++;
        const idx = this.enemies.indexOf(e);
        if (idx >= 0) this.enemies.splice(idx, 1);
        this.vfx.spawn('fx_ship_sink', e.x, e.y, { scale: 0.65, layer: 'top' });
        this.spawnRipple(e.x, e.y, 68, '#ffe57f');
        this.spawnParticles(e.x, e.y, 18, '#ffe57f', 180, 5);
        this.spawnParticles(e.x, e.y, 14, '#b87a4b', 160, 5);
        this.sound.playExplosion();
        this.hitstop = 0.045;
        this.cam.shake = Math.max(this.cam.shake, 10);

        this.killCombo++;
        if (this.killCombo > this.maxKillCombo) this.maxKillCombo = this.killCombo;
        this.killComboTimer = this.flagId === 'flag_crimson' ? 23 : 18;
        const comboMult = this.killCombo >= 4 ? 2.0 : (this.killCombo === 3 ? 1.5 : (this.killCombo === 2 ? 1.25 : 1.0));
        const flagBountyMult = this.flagId === 'flag_crimson' ? 1.25 : 1.0;
        const catBountyMult = this.getCombinedEval().stats.bountyMult || 1.0;
        const baseBounty = e.role === 'ghost' ? 3800 : (e.role === 'ironclad' ? 2400 : (e.role === 'raider' ? 1200 : (e.role === 'pirate' ? 850 : 450)));
        const bountyGold = Math.round(baseBounty * comboMult * flagBountyMult * catBountyMult);
        this.gold += bountyGold;
        this.sound.playCoin(this.killCombo >= 3 ? 4 : 3);
        this.vfx.spawn('fx_coin_spin', e.x, e.y - 24, { scale: 0.75, layer: 'top', vy: -24, life: 1.1 });
        const crateGrade = (e.role === 'ghost' || e.role === 'ironclad' || (e.shipId === 'ship_galleon')) ? 'elite' : 'std';
        const exactLoadout = (e.loadoutWeapons && e.loadoutWeapons.length > 0)
          ? {
            modules: [...e.loadoutWeapons, ...(e.loadoutMods || [])],
            ammo: e.ammoId ? [{ id: e.ammoId, qty: e.ammoQty || 28 }] : [],
          }
          : null;
        this.spawnWreckCrate(e.x, e.y, {
          grade: crateGrade,
          danger: e.danger,
          enemyRole: e.role,
          armoryLoadout: exactLoadout,
          name: `${e.name}残骸`,
        });
        if (e.role === 'pirate' || e.role === 'raider') this.economy.recordEvent('sink_pirate', 1);
        this.economy.recordEvent('gold', this.gold);
      }
    }

    _damageBoss(b, dmg, isCrit = false, armorPen = 0, ammoTier = 0, extra = null) {
      if (b.dead) return;
      const figMult = this.figureheadId === 'fig_kraken' ? 1.15 : 1;
      if (this.mpConnected && b.isShared) {
        b.hitFlash = 0.12;
        if (ammoTier >= 7) {
          for (const color of ['#ff4080', '#ffc540', '#48ffe6', '#b378ff']) this.spawnParticles(b.x, b.y, 2, color, 210, 4);
        } else {
          this.spawnParticles(b.x, b.y, 4, '#ffd166', 120, 3);
        }
        // 7 级彩弹 3.2× Boss 倍率由服务端统一乘算，这里只带船首像加成，避免双倍乘算。
        this.net?.sendPveHit('boss', b.id, {
          dmg: Math.round(dmg * figMult * 100) / 100, ammoTier, pen: armorPen, isCrit, hx: b.x, hy: b.y,
          burnDps: extra?.burnDps || 0, burnTier: extra?.burnTier || 0,
        });
        return;
      }
      const bossDmgMult = ammoTier >= 7 ? (G.AMMO_TYPES.ammo_t7?.bossDmgMult || 3.2) : 1;
      const raw = dmg * bossDmgMult * figMult;
      if (ammoTier >= 7) {
        for (const color of ['#ff4080', '#ffc540', '#48ffe6', '#b378ff']) this.spawnParticles(b.x, b.y, 5, color, 210, 4);
      }
      b.hp -= this._hitArmor(b, raw, ammoTier, armorPen, b.x, b.y, isCrit);

      // Boss 血量首次跌破 50%：触发「狂暴二阶段」震波咆哮！
      if (b.hp > 0 && b.hp <= b.maxHp * 0.5 && !b.enraged) {
        b.enraged = true;
        b.attackCd = Math.min(b.attackCd, 0.65);
        this.sound.playBossRoar();
        this.vfx.spawn('fx_boss_shockwave', b.x, b.y + 12, { scale: 2.35, layer: 'top' });
        this.cam.shake = Math.max(this.cam.shake, 14);
        this.addFloatText(b.x, b.y - 76, `🔥 狂暴`, '#ff5e57', 1.32);
        const pd = dist(this.player.x, this.player.y, b.x, b.y);
        if (pd < 240 && pd > 1) {
          const ka = Math.atan2(this.player.y - b.y, this.player.x - b.x);
          this.player.vx += Math.cos(ka) * 260;
          this.player.vy += Math.sin(ka) * 260;
        }
      }

      if (b.hp <= 0) {
        if (this.raidStats) this.raidStats.shipsSunk++;
        b.dead = true;
        b.enraged = false;
        b.respawnTimer = 110;
        this.vfx.spawn('fx_boss_shockwave', b.x, b.y + 12, { scale: 2.65, layer: 'top' });
        this.vfx.spawn('fx_gold_fountain', b.x, b.y - 16, { scale: 1.5, layer: 'top' });
        this.vfx.spawn('fx_victory_fireworks', b.x, b.y - 36, { scale: 1.75, layer: 'top' });
        this.vfx.spawn('fx_ship_sink', b.x, b.y, { scale: 0.95, layer: 'top' });
        this.vfx.spawn('fx_loot_chest', b.x, b.y, { scale: 0.95, layer: 'top' });
        this.sound.playHorn(true);
        this.sound.playFireworks();
        this.hitstop = 0.08;
        this.cam.shake = 16;

        const reward = 35000;
        this.gold += reward;
        this.economy.recordEvent('slay_boss', 1);
        this.economy.recordEvent('gold', this.gold);
        this.addFloatText(b.x, b.y - 68, `👑 +${G.formatGold(reward)}`, '#ffe57f', 1.3);

        // Boss 宝库按击沉点所在海区抽取货舱珍宝。
        if (b.id === 'monster_whale_phantom') this.whaleSlain = true;
        this.spawnWreckCrate(b.x, b.y, {
          isBossDrop: true,
          grade: 'boss',
          name: `👑 ${b.name}·秘宝残骸`,
        });
        this.checkStoryAndAchievements();
        this.logVoyage(`👑 击杀「${b.name}」+${G.formatGold(reward)} 留下 Boss 秘宝残骸！`);
      }
    }

    _damagePlayer(rawDmg, hx, hy, source, ammoTier = 0, armorPen = 0, attackerId = '', attackerName = '') {
      const p = this.player;
      if (p.invuln > 0) return;
      if (this.raidStats) {
        this.raidStats.lastAttackerId = attackerId;
        this.raidStats.lastAttackerName = attackerName;
      }
      const ev = this.getCombinedEval();
      let dmg = rawDmg;
      p.combatTimer = 5.5;
      // 海神庇护晶盾仪：优先用碧青晶盾吸收来袭炮火与海怪震波！
      if (p.shield > 0) {
        const absorbed = Math.min(p.shield, dmg);
        p.shield = Math.max(0, p.shield - absorbed);
        dmg -= absorbed;
        this.vfx.spawn('fx_aegis_shield', p.x, p.y - 6, { scale: 1.15, layer: 'top' });
        this.sound.playShieldBlock();
        this.addFloatText(p.x, p.y - 46, `🔷 -${Math.round(absorbed)}`, '#4bf2d8', 1.05);
        if (dmg <= 0) return;
      }
      dmg = this._hitArmor(p, dmg, ammoTier, armorPen, hx, hy);
      this.cam.shake = Math.max(this.cam.shake, dmg ? 7 : 3);
      if (!dmg) return;
      p.hp -= dmg;

      // 携带黑火药桶被命中时偶发甲板起火（高风险连携风味！）
      if (ev.stats.powderCount > 0 && Math.random() < 0.16) {
        p.burnTimer = 3.2;
        this.addFloatText(p.x, p.y - 54, '🔥 起火', '#ff8a47');
      }

      // 检查无护甲保护的青花瓷是否磕碰
      const cracked = this.cargo.onHullHit(dmg);
      if (cracked.length) {
        this.addFloatText(p.x, p.y - 58, '💔 瓷器破损', '#8cc5ff');
      }

      if (p.hp <= 0) {
        this._handlePlayerSunk(source);
      }
    }

    _handlePlayerSunk(source) {
      this.vfx.spawn('fx_ship_sink', this.player.x, this.player.y, { scale: 0.85, layer: 'top' });
      this.sound.playCannon(true);
      this.extraction.active = false;
      this.repairChannel = null;
      this.activeCrateId = null;

      // 硬核三角洲撤离结算：沉船损失本次出航战船实例、装备舱、货舱背包、随船物资与武器库武装！
      // 造船厂其余停泊船只 + 母港 4 层仓库 + 秘密保险箱 + 金币 + 港口设施 100% 永久保留！
      const lostShipInst = this.getActiveShipInstance();
      const lostShipMeta = lostShipInst ? this.assets.getShipMeta(lostShipInst.shipId) : this.assets.getShipMeta(this.shipId);
      const lostShipName = lostShipMeta ? lostShipMeta.name : '出航战船';
      const lostRig = this.getEquippedRig();
      const lostRigName = lostRig ? lostRig.name : '无装备舱';
      const lostPack = this.getEquippedPack();
      const lostPackName = lostPack ? lostPack.name : '无背包';
      const { cargoItems, armoryItems, safeItems } = this._raidInventory();
      this.net?.sendSunk(this.raidStats?.lastAttackerId || '', this.raidStats?.lastAttackerName || '');
      const lostCargoCount = cargoItems.length;
      const lostArmoryCount = armoryItems.length;
      let lostVal = (lostPack ? lostPack.price : 0) + (lostRig ? lostRig.price : 0);
      for (const it of [...cargoItems, ...armoryItems]) lostVal += it.totalValue;

      if (lostShipInst) {
        this.shipyardFleet = this.shipyardFleet.filter((s) => s.uid !== lostShipInst.uid);
        this._syncOwnedShipsSet();
        const spare = this.shipyardFleet[0] || null;
        this.activeShipUid = spare ? spare.uid : null;
        this.shipId = spare ? spare.shipId : 'ship_skiff';
      }

      this.cargo.items = [];
      this.cargo.holding = [];
      this.cargo.invalidate();
      this.armory.items = [];
      this.armory.holding = [];
      this.armory.invalidate();
      this.equippedRigId = null;
      this.equippedPackId = null;
      this.syncGridCapacities();

      const safeCount = safeItems.length;
      const safeVal = safeItems.reduce((s, it) => s + it.totalValue, 0);
      const stashCount = this.getTotalStashItemCount();
      const spareShipsLeft = this.shipyardFleet.length;

      this.insuranceActive = false;
      this.wantedHeat = 0;
      this.player.vx = 0; this.player.vy = 0;
      this.player.burnTimer = 0;
      this.player.slowTimer = 0;
      this.player.invuln = 0.1; // 同一帧剩余的敌方炮弹不能再击沉备用船。
      this.mode = 'harbor';
      this._recalcPlayerStats(true);
      this.logVoyage(`「${lostShipName}」于外海沉没（损失 ${lostRigName}/${lostPackName}，造船厂余 ${spareShipsLeft} 艘备用船）`);
      this.saveGame();

      if (this.callbacks.onSunk) {
        this.callbacks.onSunk({
          source, cargoItems, armoryItems, safeItems,
          lostShipName,
          lostRigName,
          lostPackName,
          lostCount: lostCargoCount,
          lostArmoryCount,
          lostVal,
          refund: 0,
          safeCount,
          safeVal,
          stashCount,
          spareShipsLeft,
        });
      }
    }

    _raidInventory() {
      const ev = this.getCombinedEval();
      const list = grid => [...grid.items, ...grid.holding].map(it => {
        const meta = this.assets.getItemMeta(it.id);
        const qty = it.qty || 1;
        // 港口估价已经按整堆弹药计价，维修包按剩余耐久折算。
        const totalValue = this.getHarborItemSellValue(it, ev);
        return {
          uid: it.uid, id: it.id, name: meta?.name || it.id, iconSrc: meta?.file || '',
          kind: it.kind, qty, w: it.w, h: it.h, tierObj: G.getItemTier(it.id),
          unitValue: totalValue / qty, totalValue, isNew: !this.raidStats?.startUids.has(it.uid),
        };
      }).sort((a, b) => b.tierObj.id - a.tierObj.id || b.totalValue - a.totalValue);
      return { cargoItems: list(this.cargo), safeItems: list(this.safeBox), armoryItems: list(this.armory) };
    }

    sellAllExtractedGoods() {
      let count = 0, earned = 0;
      if (this.mode !== 'harbor') return { count, earned };
      // 先整批锁价，避免同种货物陆续卖出压低行情，导致到账金额与按钮不符。
      const goods = this._raidInventory().cargoItems.filter(i => i.kind === 'good');
      for (const it of goods) {
        if (!this.cargo.removeItem(it.uid)) continue;
        count++;
        earned += it.totalValue;
        this.economy.onPlayerSell('port_sunhaven', it.id, it.totalValue);
      }
      if (count) {
        this.gold += earned;
        this.economy.recordEvent('gold', this.gold);
        this._recalcPlayerStats(false);
        this.sound.playCoin(4);
        this.saveGame();
      }
      return { count, earned };
    }

    // 撤离成功！带回全部货舱背包、战利品、扒来的敌船火炮武器、剩余火药与保险箱，安全返抵母港大厅！
    _completeSeaExtraction() {
      this.extraction.active = false;
      this.repairChannel = null;
      this.activeCrateId = null;
      this.sound.playExtractVictory ? this.sound.playExtractVictory() : this.sound.playHorn(true);
      this.sound.playCoin(4);

      const { cargoItems, safeItems, armoryItems } = this._raidInventory();
      const goods = [...cargoItems, ...safeItems].filter(it => it.kind === 'good');
      const all = [...cargoItems, ...safeItems, ...armoryItems];
      const sum = items => items.reduce((n, it) => n + it.totalValue, 0);
      const lootCount = goods.length, armoryCount = armoryItems.length;
      const lootGrossValue = sum(goods), totalCarryValue = sum(all);
      const newLootValue = sum(all.filter(it => it.isNew));
      const topLoot = goods.reduce((best, it) => !best || it.totalValue > best.totalValue ? it : best, null);
      const buoy = this.extraction.buoy || this.player;
      const { num, name } = G.getSectorAt(buoy.x, buoy.y);
      const stats = this.raidStats;
      const durationSec = Math.max(0, Math.floor((Date.now() - (stats?.startAt || Date.now())) / 1000));
      this.net?.sendExtractComplete({ totalValue: totalCarryValue, lootCount, topItemName: topLoot?.name || '' });
      const pack = this.getEquippedPack();

      this.extractCount++;
      this.player.vx = 0; this.player.vy = 0;
      this._recalcPlayerStats(true);
      this.player.burnTimer = 0;
      this.player.slowTimer = 0;
      this.mode = 'harbor';
      this.sound.playFireworks();
      this.logVoyage(`成功撤离返抵母港！带回 ${lootCount} 件战利品（估价 ${lootGrossValue.toLocaleString()} G）`);
      this.saveGame();

      if (this.callbacks.onExtracted) {
        this.callbacks.onExtracted({
          chestsOpened: 0,
          chestGold: 0,
          lootCount,
          armoryCount,
          packName: pack ? pack.name : '无',
          cargoEst: lootGrossValue, cargoItems, safeItems, armoryItems,
          lootGrossValue, newLootValue, totalCarryValue, topLoot, durationSec,
          extractSector: { num, name }, shipsSunk: stats?.shipsSunk || 0,
          playersSunk: stats?.playersSunk || 0, cratesSearched: stats?.cratesSearched || 0,
          totalGold: this.gold,
        });
      }
    }

    _updateSpawners(dt) {
      if (this.mpConnected) return; // 联网共享海域的敌舰与船队奇遇全部由服务端统一刷新
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 11;
        // 按九宫格分区补齐敌船：每角最多 2 艘 1~2 级、每正区最多 2 艘 3~4 级、中央核心 5 区最多 5 艘 5~6 级！
        if (this.enemies.length < 24) {
          for (const sec of G.SEA_REGIONS) {
            if (this.enemies.length >= 24) break;
            const inSec = this.enemies.filter((e) => e.homeSectorNum === sec.num).length;
            const cap = sec.isCore ? 5 : 2;
            if (inSec < cap) this._spawnShipForSector(sec.num);
          }
        }
      }

      // 定期触发全海开放世界奇遇事件！（皇家运金船队 / 幽灵运宝舰 / 极地鱼群 / 黄金风暴潮）
      this.worldEventCd -= dt;
      if (this.worldEventCd <= 0) {
        this.worldEventCd = 58 + Math.random() * 25;
        const ev = G.WORLD_EVENTS[Math.floor(Math.random() * G.WORLD_EVENTS.length)];
        this.worldEvent = ev;
        if (ev.id === 'we_convoy') {
          const conv = this._spawnShipForSector(4, { role: 'merchant', tier: 3, x: 1880, y: 4180, name: '👑 [4区] 皇家运金商舰' });
          conv.destX = 1880; conv.destY = 2820;
          conv.lootPool = ['good_chest', 'good_goldbar', 'good_silk'];
        } else if (ev.id === 'we_ghost') {
          const gh = this._spawnShipForSector(5, { role: 'ghost', tier: 6, x: 5860, y: 3180, name: '👻 [5区核心] 运宝幽灵旗舰' });
          gh.lootPool = ['good_chest', 'good_relic'];
        } else if (ev.id === 'we_migration') {
          for (let k = 0; k < 3; k++) {
            this.spawnLoot(5400 + (k - 1) * 140, 1760 + (Math.random() - 0.5) * 110, k === 1 ? 'good_pearl' : 'good_tuna', k === 1);
          }
        } else if (ev.id === 'we_squall') {
          this.squallTimer = 60;
        } else if (ev.id === 'we_armada') {
          const lead = this._spawnShipForSector(6, { role: 'ironclad', tier: 4, x: 8680, y: 3680, name: '🏴‍☠️ [6区] 黑旗突袭旗舰' });
          lead.destX = 7820; lead.destY = 3020;
          lead.lootPool = ['good_chest', 'good_goldbar', 'good_pearl'];
          for (const dy of [-110, 110]) {
            const esc = this._spawnShipForSector(6, { role: 'raider', tier: 3, x: 8820, y: 3680 + dy, name: '🏴‍☠️ [6区] 黑旗护航快艇' });
            esc.destX = 7900; esc.destY = 3020 + dy;
            esc.lootPool = ['good_goldbar', 'good_contraband', 'good_pearl'];
          }
        }
      }

      // 沉船坟场礁定时刷新传奇宝货（搜打撤源源不断的诱惑！）
      this.wreckLootTimer -= dt;
      if (this.wreckLootTimer <= 0) {
        this.wreckLootTimer = 26;
        const wreck = this.islands.find((i) => i.id === 'landmark_shipwreck');
        if (wreck) {
          const nearCount = this.loots.filter((l) => dist(l.x, l.y, wreck.x, wreck.y) < 360).length;
          if (nearCount < 4) {
            const ang = Math.random() * Math.PI * 2;
            const d = 135 + Math.random() * 140;
            const pool = ['good_chest', 'good_relic', 'good_pearl', 'good_goldbar'];
            const pick = pool[Math.floor(Math.random() * pool.length)];
            this.spawnLoot(wreck.x + Math.cos(ang) * d, wreck.y + Math.sin(ang) * d, pick, pick === 'good_chest' || pick === 'good_relic');
          }
        }
      }
    }

    _updateBottles(dt) {
      const p = this.player;
      for (let i = this.bottles.length - 1; i >= 0; i--) {
        const bt = this.bottles[i];
        bt.phase += dt * 3;
        if (dist(p.x, p.y, bt.x, bt.y) < 52) {
          this.bottles.splice(i, 1);
          this.bottlesFound++;
          this.sound.playCoin(3);
          this.vfx.spawn('fx_loot_collect', bt.x, bt.y, { scale: 0.7, layer: 'top' });
          this.spawnParticles(bt.x, bt.y, 12, '#4bf2d8', 130, 4);
          // 非激战/非撤离时弹出绘本二选一奇遇卡！战斗中则直接秒发即时奖励绝不打断手感！
          if (!this.extraction.active && p.combatTimer <= 0 && this.callbacks.onEncounter && G.ENCOUNTERS && G.ENCOUNTERS.length) {
            const enc = G.ENCOUNTERS[(this.bottlesFound - 1) % G.ENCOUNTERS.length];
            this.pendingEncounter = enc;
            this.callbacks.onEncounter(enc);
            continue;
          }
          const roll = Math.random();
          let msg = '';
          if (roll < 0.34) {
            const bonus = 160 + Math.floor(Math.random() * 220);
            this.gold += bonus;
            this.economy.recordEvent('gold', this.gold);
            msg = `🍾 拾获老水手漂流瓶：藏着私房钱 +${bonus} 金币！`;
          } else if (roll < 0.66) {
            const ang = Math.random() * Math.PI * 2;
            const tx = clamp(p.x + Math.cos(ang) * 260, 200, G.WORLD_W - 200);
            const ty = clamp(p.y + Math.sin(ang) * 260, 200, G.WORLD_H - 200);
            this.spawnLoot(tx, ty, Math.random() < 0.4 ? 'good_relic' : 'good_pearl', true);
            this.setWaypoint(tx, ty);
            msg = '🍾 拾获藏宝图漂流瓶：附近海面浮出无主秘宝，已自动标注金色导航！';
          } else if (roll < 0.85) {
            const heal = 45;
            p.hp = Math.min(p.maxHp, p.hp + heal);
            msg = `🍾 拾获老船匠漂流瓶：按图修补船底，船体恢复 +${heal} HP！`;
          } else {
            this.economy.newsCooldown = 0.5;
            msg = '🍾 拾获商帮密信漂流瓶：即将截获一条全海暴利商讯！';
          }
          this.addFloatText(p.x, p.y - 44, '🍾 漂流瓶奇遇!', '#7de0dc', 1.15);
        }
      }
      // 保持八大海面上总有 12~18 只奇遇漂流瓶
      if (this.bottles.length < 12 && Math.random() < dt * 0.25) {
        this.bottles.push({
          uid: 'bt_' + Date.now(),
          x: 680 + Math.random() * 9800,
          y: 380 + Math.random() * 6400,
          phase: 0,
        });
      }
    }

    // 《小小航海士》世界发现物 / 失落古遗迹探索判定！
    _updateDiscoveries(dt) {
      const p = this.player;
      for (const dc of (this.discoveries || [])) {
        if (this.foundDiscoveries.has(dc.id)) continue;
        if (dist(p.x, p.y, dc.x, dc.y) <= 195) {
          this.foundDiscoveries.add(dc.id);
          this.gold += dc.reward;
          this.economy.recordEvent('gold', this.gold);
          this.revealChartAt(dc.x, dc.y, 920);
          this.sound.playHorn(true);
          this.sound.playFireworks();
          this.sound.playCoin(4);
          this.vfx.spawn('fx_victory_fireworks', dc.x, dc.y - 36, { scale: 1.75, layer: 'top' });
          this.vfx.spawn('fx_gold_fountain', dc.x, dc.y - 14, { scale: 1.35, layer: 'top' });
          if (dc.loot) this.spawnLoot(dc.x + 36, dc.y + 34, dc.loot, true, true);
          this.biomeBanner = {
            title: `🗿 新发现物 · ${dc.name}！`,
            sub: `发现赏金 +${dc.reward}G（已收录 ${this.foundDiscoveries.size}/${this.discoveries.length} 处世界遗迹）`,
            color: '#ffe57f', age: 0, life: 3.8,
          };
          this.addFloatText(dc.x, dc.y - 62, `🗿 发现「${dc.name}」! +${dc.reward}G`, '#ffe57f', 1.32);
          this.logVoyage(`🗿 发现世界失落遗迹「${dc.name}」(+${dc.reward}G)`);
          this.checkStoryAndAchievements();
          this.saveGame();
        }
      }
    }

    _updateWonders(dt) {
      const p = this.player;
      for (const wd of this.wonders) {
        if (wd.cd > 0) wd.cd = Math.max(0, wd.cd - dt);
        if (wd.drift) {
          // 万年巨龟浮岛在翡翠商海优雅悠游！
          wd.x = wd.homeX + Math.sin(this.time * 0.14) * 140;
          wd.y = wd.homeY + Math.cos(this.time * 0.11) * 90;
        }
        if (wd.cd <= 0 && dist(p.x, p.y, wd.x, wd.y) <= wd.radius) {
          wd.cd = wd.maxCd;
          this.wondersVisited.add(wd.id);
          this.sound.playHorn(true);
          this.vfx.spawn('fx_loot_collect', wd.x, wd.y - 12, { scale: 0.9, layer: 'top' });
          let msg = '';
          if (wd.id === 'wonder_turtle_isle') {
            p.hp = p.maxHp;
            p.burnTimer = 0;
            this.turtleBlessTimer = 18;
            this.spawnParticles(p.x, p.y, 16, '#6fd17e', 140, 4.5);
            this.addFloatText(p.x, p.y - 48, '🐢 巨龟祝福：满血 + 18秒顺风疾速!', '#8df2b2', 1.18);
            msg = '🐢 温柔的万年巨龟为你恢复全部船体，并赐予 18 秒 +22% 顺风护佑！';
          } else if (wd.id === 'wonder_mermaid_rock') {
            const giftId = Math.random() < 0.42 ? 'good_mermaid_tear' : 'good_pearl';
            const giftName = giftId === 'good_mermaid_tear' ? '人鱼碧蓝星泪' : '深海夜明珠';
            const added = this.cargo.addItem(giftId, { originPort: 'mermaid_rock', originX: wd.x, originY: wd.y, buyPrice: 0 });
            if (!added) { this.gold += 380; this.economy.recordEvent('gold', this.gold); }
            const best = this.economy.getBestOpportunity();
            if (best) {
              const bp = this.islands.find((i) => i.id === best.portId);
              if (bp) this.waypoint = { x: bp.x, y: bp.y };
            }
            this.sound.playCoin(3);
            this.addFloatText(p.x, p.y - 48, added ? `🐚 人鱼赠「${giftName}」!` : '🐚 人鱼赠金 +380G!', '#f0a6d4', 1.15);
            msg = `🐚 人鱼海螺唱响预言：已为你标注全海最高暴利港口${best ? `「${best.portName}」` : ''}，并获赠${added ? `「${giftName}」` : ' 380 金币'}！`;
          } else if (wd.id === 'prop_golden_compass_monument') {
            this.revealChartAt(wd.x, wd.y, 1350);
            const best = this.economy.getBestOpportunity();
            if (best) {
              const bp = this.islands.find((i) => i.id === best.portId);
              if (bp) this.setWaypoint(bp.x, bp.y);
            }
            this.sound.playSonar();
            this.sound.playFireworks();
            this.vfx.spawn('fx_sonar_pulse', wd.x, wd.y, { scale: 2.0, layer: 'water' });
            this.vfx.spawn('fx_victory_fireworks', wd.x, wd.y - 36, { scale: 1.55, layer: 'top' });
            this.addFloatText(p.x, p.y - 50, '🧭 黄金罗盘神坛：点亮950px海图+标出暴利航线!', '#ffe57f', 1.22);
            msg = best
              ? `🧭 碧海中央黄金罗盘神坛共鸣！瞬间测绘 950px 辽阔海图，并已标注头号暴利商路：「${best.goodName}」→「${best.portName}」(${Math.round(best.mult * 100)}%)！`
              : '🧭 碧海中央黄金罗盘神坛共鸣！瞬间为你点亮 950px 辽阔全景海图！';
          } else if (wd.id === 'wonder_sea_obelisk') {
            this.obeliskBuffTimer = 35;
            this.vfx.spawn('fx_boss_shockwave', wd.x, wd.y, { scale: 1.45, layer: 'top' });
            this.addFloatText(p.x, p.y - 48, '🔱 海神雷霆附魔：35秒炮火+35%!', '#4bf2d8', 1.2);
            msg = '🔱 远古海神碑点亮三叉戟神纹！35 秒内全船火炮与撞角伤害狂增 +35%！';
          } else if (wd.id === 'wonder_volcano_arch') {
            const pick = Math.random() < 0.48 ? 'good_chest' : 'good_goldbar';
            this.spawnLoot(wd.x - 42, wd.y + 42, pick, pick === 'good_chest');
            this.spawnParticles(wd.x, wd.y, 18, '#ff944d', 150, 4.5);
            this.addFloatText(wd.x, wd.y - 44, pick === 'good_chest' ? '🌋 发现火山秘宝：传奇藏宝箱!' : '🌋 发现火山沉金：皇家金锭堆!', '#ffe57f', 1.2);
            msg = `🌋 你在风暴火山拱礁下发现了炽热的沉船秘宝「${pick === 'good_chest' ? '满载藏宝箱' : '皇家金锭堆'}」！快打捞撤离！`;
          }
          this.checkStoryAndAchievements();
        }
      }
    }

    _updateAmbientsAndEffects(dt) {
      for (const a of this.ambients) {
        if (a.type === 'cloud') {
          a.x += a.speed * dt;
          if (a.x > G.WORLD_W + 240) a.x = -240;
        } else {
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.phase += dt * 12;
          if (a.x > G.WORLD_W + 80) a.x = -80;
          if (a.x < -80) a.x = G.WORLD_W + 80;
          if (a.y > G.WORLD_H + 80) a.y = -80;
          if (a.y < -80) a.y = G.WORLD_H + 80;
        }
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.93; pt.vy *= 0.93;
        if (pt.age >= pt.life) this.particles.splice(i, 1);
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.age += dt;
        rp.r = 8 + (rp.maxR - 8) * Math.min(1, rp.age / rp.life);
        if (rp.age >= rp.life) this.ripples.splice(i, 1);
      }
      for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
        this.lightningArcs[i].age += dt;
        if (this.lightningArcs[i].age >= this.lightningArcs[i].life) this.lightningArcs.splice(i, 1);
      }
      // 更新极地白鲸跃浪与安全/商海蓝海豚伴航群！
      for (const wh of this.whales) {
        if (wh.showTime > 0) {
          wh.showTime -= dt;
        } else {
          wh.timer -= dt;
          if (wh.timer <= 0) {
            wh.showTime = 3.2;
            wh.timer = 7 + Math.random() * 9;
            this.vfx.spawn('sea_splash', wh.x, wh.y + 10, { scale: 0.72, layer: 'water' });
          }
        }
      }
      for (const dp of this.dolphins) {
        if (dp.showTime > 0) {
          dp.showTime -= dt;
          dp.x += (dp.flip ? 28 : -28) * dt;
        } else {
          dp.timer -= dt;
          if (dp.timer <= 0) {
            dp.showTime = 2.6;
            dp.timer = 6 + Math.random() * 8;
            // 若玩家在内海/商海/沙漠湾，偶发在玩家附近 220px 欢快跃浪伴航！
            const pSec = G.getSectorAt(this.player.x, this.player.y);
            if (pSec && pSec.isSpawnSector && Math.random() < 0.55) {
              dp.x = clamp(this.player.x + (Math.random() - 0.5) * 320, 320, 5400);
              dp.y = clamp(this.player.y + (Math.random() - 0.5) * 260, 320, 6800);
            }
            this.vfx.spawn('sea_splash', dp.x, dp.y + 8, { scale: 0.52, layer: 'water' });
          }
        }
      }
      for (let i = this.telegraphs.length - 1; i >= 0; i--) {
        const tg = this.telegraphs[i];
        if (!tg.erupted) {
          tg.age += dt;
          if (tg.age >= tg.fuse) {
            tg.erupted = true;
            if (tg.kind === 'lightning') {
              this.vfx.spawn('fx_storm_lightning', tg.x, tg.y, { scale: 0.95, layer: 'top' });
              this.sound.playThunder();
              this.lightningFlash = 0.55;
              this.cam.shake = Math.max(this.cam.shake, 9);
              if (dist(this.player.x, this.player.y, tg.x, tg.y) < tg.radius + 14) {
                this._damagePlayer(tg.dmg, tg.x, tg.y, '翡翠海龙天雷轰击', tg.ammoTier);
              }
            } else if (tg.kind === 'frost_ring') {
              this.vfx.spawn('fx_frost_nova', tg.x, tg.y, { scale: 1.48, layer: 'top' });
              this.vfx.spawn('sea_geyser', tg.x, tg.y, { scale: 0.72, layer: 'water' });
              this.sound.playSplash();
              this.spawnParticles(tg.x, tg.y, 14, '#9ef7f0', 140, 4);
              if (dist(this.player.x, this.player.y, tg.x, tg.y) < tg.radius + 16) {
                this.player.slowTimer = Math.max(this.player.slowTimer, 2.8);
                this._damagePlayer(tg.dmg, tg.x, tg.y, '极冰巨蟹王寒冰新星', tg.ammoTier);
              }
            } else if (tg.kind === 'maelstrom') {
              this.vfx.spawn('fx_spectral_maelstrom', tg.x, tg.y, { scale: 1.55, layer: 'top' });
              this.sound.playSonar();
              this.cam.shake = Math.max(this.cam.shake, 10);
              this.spawnParticles(tg.x, tg.y, 16, '#8a5bd6', 155, 4.2);
              if (dist(this.player.x, this.player.y, tg.x, tg.y) < tg.radius + 16) {
                this.player.slowTimer = Math.max(this.player.slowTimer, 2.5);
                this._damagePlayer(tg.dmg, tg.x, tg.y, '星海巨鲸潮汐漩涡', tg.ammoTier);
              }
            } else if (tg.kind === 'magma_ring') {
              this.vfx.spawn('fx_phoenix_nova', tg.x, tg.y, { scale: 1.45, layer: 'top' });
              this.vfx.spawn('fx_boss_shockwave', tg.x, tg.y, { scale: 1.35, layer: 'top' });
              this.sound.playCannon(true);
              this.cam.shake = Math.max(this.cam.shake, 10);
              this.spawnParticles(tg.x, tg.y, 16, '#ff7a3b', 160, 4.5);
              if (dist(this.player.x, this.player.y, tg.x, tg.y) < tg.radius + 16) {
                this.player.burnTimer = Math.max(this.player.burnTimer, 3.0);
                this._damagePlayer(tg.dmg, tg.x, tg.y, '熔岩海龙龟火山喷发', tg.ammoTier);
              }
            } else {
              this.vfx.spawn('fx_kraken_tentacles', tg.x, tg.y, { scale: 0.92, layer: 'top' });
              this.vfx.spawn('sea_geyser', tg.x, tg.y, { scale: 0.7, layer: 'water' });
              this.sound.playSplash();
              if (dist(this.player.x, this.player.y, tg.x, tg.y) < tg.radius + 18) {
                this._damagePlayer(tg.dmg, tg.x, tg.y, '章鱼王触手砸击', tg.ammoTier);
              }
            }
          }
        } else {
          tg.eruptAge += dt;
          if (tg.eruptAge >= 0.85) this.telegraphs.splice(i, 1);
        }
      }

      for (const tg of (this.tugs || [])) {
        const prevX = tg.x;
        tg.ang += tg.spd * dt;
        tg.x = tg.cx + Math.cos(tg.ang) * tg.rx;
        tg.y = tg.cy + Math.sin(tg.ang) * tg.ry;
        tg.dir = tg.x >= prevX ? 1 : -1;
      }
      if (this.bazaarShip) {
        const bs = this.bazaarShip;
        const prevX = bs.x;
        bs.ang += 0.042 * dt;
        bs.x = bs.cx + Math.cos(bs.ang) * bs.rx;
        bs.y = bs.cy + Math.sin(bs.ang) * bs.ry;
        bs.dir = bs.x >= prevX ? 1 : -1;
      }
      for (const rg of (this.regattas || [])) {
        const prevX = rg.x;
        rg.ang += rg.spd * dt;
        rg.x = rg.cx + Math.cos(rg.ang) * rg.rx;
        rg.y = rg.cy + Math.sin(rg.ang) * rg.ry;
        rg.dir = rg.x >= prevX ? 1 : -1;
      }
      if (this.skyBalloon) {
        const sb = this.skyBalloon;
        sb.x += sb.vx * dt;
        sb.y += Math.sin(this.time * 0.45) * 18 * dt;
        if (sb.x > 8600) { sb.x = 780; sb.y = 950 + Math.random() * 5200; }
        sb.dropTimer -= dt;
        if (sb.dropTimer <= 0 && this.inGame) {
          sb.dropTimer = 34;
          const dropPool = ['good_pearl', 'good_star_chart', 'good_coffee', 'good_spice'];
          this.spawnLoot(sb.x, sb.y + 34, dropPool[Math.floor(Math.random() * dropPool.length)], false);
        }
      }
      // 翡翠迷你海龙宝宝伴航自动喷吐可爱碧水弹！
      if (this.inGame && this.petId === 'pet_seadragon') {
        this.petFireCd = Math.max(0, this.petFireCd - dt);
        if (this.petFireCd <= 0) {
          let tgt = null, bestD = 340;
          for (const e of this.enemies) {
            if (e.faction !== 'hostile') continue;
            const d = dist(this.player.x, this.player.y, e.x, e.y);
            if (d < bestD) { bestD = d; tgt = e; }
          }
          for (const b of this.bosses) {
            if (b.dead) continue;
            const d = dist(this.player.x, this.player.y, b.x, b.y);
            if (d < bestD) { bestD = d; tgt = b; }
          }
          if (tgt) {
            this.petFireCd = 2.4;
            const px = this.player.x + Math.cos(this.time * 2.1) * 44;
            const py = this.player.y + 22 + Math.sin(this.time * 3.5) * 6;
            const aim = Math.atan2(tgt.y - py, tgt.x - px);
            this.projectiles.push({
              from: 'player', escort: true, kind: 'frost_shard',
              x: px, y: py, vx: Math.cos(aim) * 460, vy: Math.sin(aim) * 460,
              dmg: 20, slow: 0.25, range: 390, traveled: 0, radius: 7, angle: aim,
            });
            this.spawnParticles(px, py, 5, '#7de0dc', 95, 3);
            this.spawnRipple(px, py + 6, '#7de0dc', 24);
          }
        }
      }
      this.vfx.update(dt);
      // 黄金垂钓台浮标节拍指针推进 + 高速开船自动收竿防卡战斗
      if (this.fishing) {
        if (this.fishing.cd > 0) this.fishing.cd = Math.max(0, this.fishing.cd - dt);
        if (this.fishing.active) {
          const spd = this.fishing.zone === 'storm' ? 1.55 : 1.22;
          this.fishing.phase += dt * spd * this.fishing.dir;
          if (this.fishing.phase >= 1) { this.fishing.phase = 1; this.fishing.dir = -1; }
          if (this.fishing.phase <= 0) { this.fishing.phase = 0; this.fishing.dir = 1; }
          if (this.inGame && (this.player.speed > 75 || dist(this.player.x, this.player.y, this.fishing.x, this.fishing.y) > 180)) {
            this.fishing.active = false;
            this.fishing.cd = 1.0;
          }
        }
      }
      if (this.lastCaughtFish) {
        this.lastCaughtFish.age += dt;
        if (this.lastCaughtFish.age >= this.lastCaughtFish.life) this.lastCaughtFish = null;
      }
      // 黄金「X」藏宝图环礁接近自动掘宝！（爆发第 12 套自研 PixelFX fx_treasure_dig + 巨金 + 传说珍品！）
      if (this.inGame && this.treasureSpot) {
        const ts = this.treasureSpot;
        if (dist(this.player.x, this.player.y, ts.x, ts.y) <= 108) {
          this.treasureSpot = null;
          this.treasuresDug++;
          this.gold += ts.rewardGold;
          this.economy.recordEvent('gold', this.gold);
          this.sound.playHorn(true);
          this.sound.playCoin(4);
          this.vfx.spawn('fx_treasure_dig', ts.x, ts.y + 4, { scale: 1.8, layer: 'top' });
          this.vfx.spawn('fx_gold_fountain', ts.x, ts.y - 12, { scale: 1.25, layer: 'top' });
          this.spawnRipple(ts.x, ts.y + 4, '#ffe57f', 78);
          this.spawnLoot(ts.x + 26, ts.y + 10, ts.bonusItem, true, true);
          const bm = this.assets.getItemMeta(ts.bonusItem);
          this.addFloatText(ts.x, ts.y - 52, `🗺️ 黄金「X」掘宝大吉! +${ts.rewardGold}G & ${bm ? bm.name : '稀世秘宝'}!`, '#ffe57f', 1.3);
          this.logVoyage(`🗺️ 掘开「${ts.name}」黄金藏宝点 +${ts.rewardGold}G`);
          this.checkStoryAndAchievements();
          this.saveGame();
        }
      }
      for (let i = this.floatTexts.length - 1; i >= 0; i--) {
        const ft = this.floatTexts[i];
        ft.age += dt;
        ft.y += ft.vy * dt;
        ft.vy *= 0.94;
        if (ft.age >= ft.life) this.floatTexts.splice(i, 1);
      }
    }

    getCurrentStory() {
      return G.STORY_CHAPTERS[this.storyIndex] || null;
    }

    checkStoryAndAchievements() {
      const ev = this.getCombinedEval();
      const st = this.economy.stats;

      // 1. 检查当前主线章节完成条件
      const cur = this.getCurrentStory();
      if (cur) {
        let done = false;
        if (cur.id === 'st_1' && st.sellGold > 0) done = true;
        else if (cur.id === 'st_2' && ev.stats.synergyCount >= 2) done = true;
        else if (cur.id === 'st_3' && (this.crew.size >= 1 || this.ownedShips.size >= 2)) done = true;
        else if (cur.id === 'st_4' && st.piratesSunk >= 1) done = true;
        else if (cur.id === 'st_5' && this.visitedStorm) done = true;
        else if (cur.id === 'st_6' && (this.extractCount >= 1 || st.chestsOpened >= 1)) done = true;
        else if (cur.id === 'st_7' && st.bossesSlain >= 1) done = true;

        if (done) {
          this.gold += cur.rewardGold;
          this.economy.recordEvent('gold', this.gold);
          this.storyIndex++;
          this.sound.playHorn(true);
          this.sound.playCoin(3);
          this.sound.playFireworks();
          this.vfx.spawn('fx_victory_fireworks', this.player.x, this.player.y - 36, { scale: 1.5, layer: 'top' });
          const next = this.getCurrentStory();
          const msg = next
            ? `📖 主线 Ch.${cur.ch}「${cur.title}」达成！奖励 +${cur.rewardGold}G → 开启 Ch.${next.ch}「${next.title}」`
            : `👑 全 7 章主线「碧海秘宝录」通关！狂揽 +${cur.rewardGold}G，正式加冕传奇海王！`;
          this.saveGame();
        }
      }

      // 2. 检查 14 枚像素荣誉成就勋章
      const hasLv3Port = this.economy.tradePorts.some((tp) => this.economy.getPortInvestLevel(tp.id) >= 3);
      const myWorth = this.gold + this.getTotalLootWorth();
      const lbRank = this.economy.getLeaderboard(myWorth).playerRank;
      const checks = [
        ['ach_first_gold', st.sellGold >= 500],
        ['ach_synergy_4',  ev.stats.synergyCount >= 4],
        ['ach_ram_kill',   this.ramHitCount >= 1],
        ['ach_extract',    this.extractCount >= 1],
        ['ach_chest',      st.chestsOpened >= 1],
        ['ach_bottle',     this.bottlesFound >= 3],
        ['ach_crew_all',   this.crew.size >= 4],
        ['ach_boss',       st.bossesSlain >= 1],
        ['ach_rich',       this.gold >= 10000],
        ['ach_flagship',   this.ownedShips.has('ship_galleon') || this.ownedShips.has('ship_leviathan')],
        ['ach_wonder',     this.wondersVisited.size >= 2],
        ['ach_tycoon_invest', hasLv3Port],
        ['ach_fort_raid',  this.fortsDestroyed >= 1],
        ['ach_rank_one',   lbRank === 1],
        ['ach_armada',     this.ownedEscorts.size >= 2],
        ['ach_cartographer', this.getChartPercent() >= 60],
        ['ach_gauntlet',     this.gauntletWins >= 1],
        ['ach_cat_vip',      this.bazaarTrades >= 1],
        ['ach_sonar_hunter', this.sonarFinds >= 2],
        ['ach_master_angler', this.caughtFish.size >= 4],
        ['ach_treasure_hunter', this.treasuresDug >= 1],
        ['ach_whale_slayer', this.whaleSlain],
        ['ach_discover_4', this.foundDiscoveries.size >= 4],
        ['ach_world_explorer', this.visitedRegions.size >= 9 && this.foundDiscoveries.size >= 9],
      ];
      for (const [aid, ok] of checks) {
        if (ok && !this.achievements.has(aid)) {
          this.achievements.add(aid);
          const meta = G.ACHIEVEMENTS.find((a) => a.id === aid);
          if (meta) {
            this.sound.playCoin(3);
          }
        }
      }
      if (this.achievements.size >= 12 && !this.achievements.has('ach_grand_master')) {
        this.achievements.add('ach_grand_master');
      }
      if (this.achievements.size >= 15 && !this.achievements.has('ach_220_legend')) {
        this.achievements.add('ach_220_legend');
      }

    }

    // 酒馆海盗快骰小游戏（双骰比大 / 双倍暴富 / 豹子获胜 3 倍狂喜！）
    playTavernDice(bet) {
      const wager = Math.max(10, Math.round(Number(bet) || 0));
      if (this.gold < wager) return { ok: false, msg: `金币不足，至少需要 ${wager} G 筹码！` };
      const roll = () => 1 + Math.floor(Math.random() * 6);
      const p1 = roll(), p2 = roll();
      const e1 = roll(), e2 = roll();
      const pSum = p1 + p2, eSum = e1 + e2;
      let outcome = 'lose', net = -wager, jackpot = false;
      if (pSum > eSum) {
        outcome = 'win';
        jackpot = (p1 === p2);
        net = jackpot ? wager * 2 : wager;
        this.gold += net;
        this.diceWins++;
        this.diceStreak++;
        if (this.diceStreak > this.bestDiceStreak) this.bestDiceStreak = this.diceStreak;
        this.economy.recordEvent('gold', this.gold);
        this.sound.playCoin(jackpot ? 4 : 2);
      } else if (pSum === eSum) {
        outcome = 'tie';
        net = 0;
        this.sound.playSnap(false);
      } else {
        this.gold -= wager;
        this.diceStreak = 0;
        this.sound.playHit(false);
      }
      const res = { ok: true, wager, playerDice: [p1, p2], pirateDice: [e1, e2], pSum, eSum, outcome, net, jackpot, streak: this.diceStreak };
      this.lastDiceResult = res;
      this.saveGame();
      return res;
    }

    investCurrentPort(portId) {
      const res = this.economy.investPort(portId, this.gold);
      if (!res.ok) return res;
      this.gold -= res.tier.cost;
      this.sound.playHorn(true);
      this.sound.playCoin(4);
      this.saveGame();
      const port = this.islands.find((i) => i.id === portId);
      return {
        ok: true,
        tier: res.tier,
        msg: `🏛️ 「${port ? port.name : portId}」升级为 ${res.tier.title}！本港卖价 +${Math.round(res.tier.sellBonus * 100)}%，每 30 秒分红 +${res.tier.dividend}G！`,
      };
    }

    exportSaveCode() {
      this.saveGame();
      try {
        const raw = localStorage.getItem(G.SAVE_KEY) || '';
        return raw;
      } catch (_) { return ''; }
    }

    importSaveCode(rawStr) {
      try {
        const parsed = JSON.parse(String(rawStr || '').trim());
        if (!parsed || typeof parsed !== 'object' || parsed.v !== 2 || !parsed.cargo) {
          return { ok: false, msg: '存档码格式无效，请确认完整复制了存档 JSON！' };
        }
        localStorage.setItem(G.SAVE_KEY, JSON.stringify(parsed));
        const ok = this.loadGame();
        return ok ? { ok: true, msg: '💾 存档导入成功！金币、旗舰、船员与货舱均已恢复！' }
          : { ok: false, msg: '存档解析失败' };
      } catch (_) {
        return { ok: false, msg: '存档码 JSON 解析错误，请检查是否缺少括号！' };
      }
    }

    saveGame() {
      try {
        const payload = {
          v: 2,
          gold: this.gold,
          shipId: this.shipId,
          activeShipUid: this.activeShipUid,
          shipyardFleet: (this.shipyardFleet || []).map((s) => ({ uid: s.uid, shipId: s.shipId })),
          ownedShips: Array.from(this.ownedShips),
          flagId: this.flagId,
          ownedFlags: Array.from(this.ownedFlags),
          petId: this.petId,
          ownedPets: Array.from(this.ownedPets),
          figureheadId: this.figureheadId,
          ownedFigureheads: Array.from(this.ownedFigureheads),
          crew: Array.from(this.crew),
          ownedEscorts: Array.from(this.ownedEscorts),
          critsLanded: this.critsLanded,
          exploredCells: Array.from(this.exploredCells),
          chartCols: G.CHART_COLS,
          chartMilestones: Array.from(this.chartMilestones),
          foundDiscoveries: Array.from(this.foundDiscoveries),
          visitedPorts: Array.from(this.visitedPorts),
          visitedRegions: Array.from(this.visitedRegions),
          regionBonuses: Array.from(this.regionBonuses),
          maxKillCombo: this.maxKillCombo,
          mysteryCratesOpened: this.mysteryCratesOpened,
          couriersCompleted: this.couriersCompleted,
          fortsDestroyed: this.fortsDestroyed,
          gauntletWins: this.gauntletWins,
          bazaarTrades: this.bazaarTrades,
          sonarFinds: this.sonarFinds,
          caughtFish: Array.from(this.caughtFish),
          fishCaughtTotal: this.fishCaughtTotal,
          treasureSpot: this.treasureSpot,
          treasuresDug: this.treasuresDug,
          whaleSlain: this.whaleSlain,
          rumorsBought: this.rumorsBought,
          voyageLog: this.voyageLog.slice(0, 14),
          timeMode: this.timeMode,
          insuranceActive: this.insuranceActive,
          wantedHeat: this.wantedHeat,
          bottlesFound: this.bottlesFound,
          extractCount: this.extractCount,
          distanceSailed: Math.round(this.distanceSailed),
          storyIndex: this.storyIndex,
          visitedStorm: this.visitedStorm,
          ramHitCount: this.ramHitCount,
          diceWins: this.diceWins,
          diceStreak: this.diceStreak,
          bestDiceStreak: this.bestDiceStreak,
          wondersVisited: Array.from(this.wondersVisited),
          achievements: Array.from(this.achievements),
          portInvest: { ...this.economy.portInvest },
          player: { x: this.player.x, y: this.player.y, hp: this.player.hp },
          equippedRigId: this.equippedRigId,
          equippedPackId: this.equippedPackId,
          selectedAmmoId: this.selectedAmmoId,
          activeStashFloor: this.activeStashFloor || 0,
          stashFloors: (this.stashFloors || []).map((fl) => fl.serialize()),
          stash: this.stashFloors && this.stashFloors[0] ? this.stashFloors[0].serialize() : null,
          cargo: this.cargo.serialize(),
          armory: this.armory.serialize(),
          safeBox: this.safeBox.serialize(),
          hideout: { ...this.hideout },
          ecoStats: this.economy.stats,
          bounties: this.economy.bounties.map((b) => ({ id: b.id, progress: b.progress, claimed: b.claimed })),
        };
        localStorage.setItem(G.SAVE_KEY, JSON.stringify(payload));
      } catch (_) {}
    }

    clearLegacySaves() {
      try {
        localStorage.removeItem('sail_raiders_save_v1');
        localStorage.removeItem('sail_raiders_save_v2');
      } catch (_) {}
    }

    hasSave() {
      try { return !!localStorage.getItem(G.SAVE_KEY); } catch (_) { return false; }
    }

    loadGame() {
      try {
        const raw = localStorage.getItem(G.SAVE_KEY);
        if (!raw) return false;
        const d = JSON.parse(raw);
        this.gold = d.gold != null ? d.gold : 450;
        this.shipId = d.shipId || 'ship_sloop';
        if (Array.isArray(d.shipyardFleet)) {
          this.shipyardFleet = d.shipyardFleet.filter((s) => s && s.shipId).map((s, idx) => ({
            uid: s.uid || `sh_ld_${idx}`,
            shipId: s.shipId,
          }));
          const foundAct = this.shipyardFleet.find((s) => s.uid === d.activeShipUid) || this.shipyardFleet.find((s) => s.shipId === this.shipId) || this.shipyardFleet[0] || null;
          this.activeShipUid = foundAct ? foundAct.uid : null;
          this.shipId = foundAct ? foundAct.shipId : (d.shipId || 'ship_skiff');
        } else {
          // 兼容迁移旧版 ownedShips 存档：若只有 1 艘新手绿船，自动补足第 2 艘小绿船！
          const legList = Array.isArray(d.ownedShips) && d.ownedShips.length ? d.ownedShips : [this.shipId];
          this.shipyardFleet = legList.map((sid, idx) => ({ uid: `sh_mig_${idx}`, shipId: sid }));
          if (this.shipyardFleet.length === 1 && this.shipyardFleet[0].shipId === 'ship_sloop') {
            this.shipyardFleet.push({ uid: 'sh_mig_spare', shipId: 'ship_sloop' });
          }
          const act = this.shipyardFleet.find((s) => s.shipId === this.shipId) || this.shipyardFleet[0];
          this.activeShipUid = act ? act.uid : null;
          this.shipId = act ? act.shipId : 'ship_sloop';
        }
        this._syncOwnedShipsSet();
        this.flagId = d.flagId || 'flag_sunhaven';
        this.ownedFlags = new Set(d.ownedFlags || ['flag_sunhaven']);
        this.petId = d.petId || null;
        this.ownedPets = new Set(d.ownedPets || []);
        this.figureheadId = d.figureheadId || null;
        this.ownedFigureheads = new Set(d.ownedFigureheads || []);
        this.crew = new Set(d.crew || []);
        this.ownedEscorts = new Set(d.ownedEscorts || []);
        this.critsLanded = d.critsLanded || 0;
        this.exploredCells = new Set(Array.isArray(d.exploredCells) && d.chartCols === G.CHART_COLS ? d.exploredCells : []);
        this.chartMilestones = new Set(Array.isArray(d.chartMilestones) ? d.chartMilestones : []);
        this.foundDiscoveries = new Set(Array.isArray(d.foundDiscoveries) ? d.foundDiscoveries : []);
        this.visitedPorts = new Set(Array.isArray(d.visitedPorts) && d.visitedPorts.length ? d.visitedPorts : ['port_sunhaven']);
        this.visitedRegions = new Set(Array.isArray(d.visitedRegions) && d.visitedRegions.length ? d.visitedRegions : ['nw_7']);
        this.regionBonuses = new Set(Array.isArray(d.regionBonuses) ? d.regionBonuses : []);
        this.maxKillCombo = d.maxKillCombo || 0;
        this.mysteryCratesOpened = d.mysteryCratesOpened || 0;
        this.couriersCompleted = d.couriersCompleted || 0;
        this.fortsDestroyed = d.fortsDestroyed || 0;
        this.gauntletWins = d.gauntletWins || 0;
        this.bazaarTrades = d.bazaarTrades || 0;
        this.sonarFinds = d.sonarFinds || 0;
        this.caughtFish = new Set(Array.isArray(d.caughtFish) ? d.caughtFish : []);
        this.fishCaughtTotal = d.fishCaughtTotal || 0;
        this.treasureSpot = d.treasureSpot || null;
        this.treasuresDug = d.treasuresDug || 0;
        this.whaleSlain = !!d.whaleSlain;
        this.rumorsBought = d.rumorsBought || 0;
        this.voyageLog = Array.isArray(d.voyageLog) ? d.voyageLog.slice(0, 14) : [];
        this.timeMode = d.timeMode || 'auto';
        this.insuranceActive = !!d.insuranceActive;
        this.wantedHeat = d.wantedHeat || 0;
        this.bottlesFound = d.bottlesFound || 0;
        this.extractCount = d.extractCount || 0;
        this.distanceSailed = d.distanceSailed || 0;
        this.storyIndex = d.storyIndex || 0;
        this.visitedStorm = !!d.visitedStorm;
        this.ramHitCount = d.ramHitCount || 0;
        this.diceWins = d.diceWins || 0;
        this.diceStreak = d.diceStreak || 0;
        this.bestDiceStreak = d.bestDiceStreak || 0;
        this.wondersVisited = new Set(d.wondersVisited || []);
        this.achievements = new Set(d.achievements || []);
        this.economy.resetInvestments();
        if (d.portInvest) {
          for (const [pid, lv] of Object.entries(d.portInvest)) {
            if (this.economy.portInvest[pid] !== undefined) this.economy.portInvest[pid] = Math.max(0, Math.min(3, Number(lv) || 0));
          }
        }
        this.hideout = Object.assign(
          { shipyard_dock: 0, safe_box: 0, engine_room: 0, intel_center: 0, armory_bench: 0, workshop: 0 },
          d.hideout || {}
        );
        this.equippedPackId = d.equippedPackId !== undefined ? d.equippedPackId : 'pack_t3';
        if (d.equippedRigId !== undefined) {
          this.equippedRigId = d.equippedRigId;
        } else {
          // 兼容迁移旧存档：根据原武器库大小自动匹配合适装备舱，绝不挤掉旧武器！
          const oldCols = (d.armory && d.armory.cols) || 4;
          const oldRows = (d.armory && d.armory.rows) || 3;
          const fitRig = (G.ARMORY_RIGS || []).find((r) => r.cols >= oldCols && r.rows >= oldRows) || (G.ARMORY_RIGS || [])[G.ARMORY_RIGS.length - 1];
          this.equippedRigId = fitRig ? fitRig.id : 'rig_t2';
        }
        this.selectedAmmoId = d.selectedAmmoId || 'ammo_t1';
        const stCols = G.STASH_COLS || 12;
        const stRows = G.STASH_ROWS || 10;
        const stNum = G.STASH_FLOORS || 4;
        if (Array.isArray(d.stashFloors) && d.stashFloors.length > 0) {
          this.stashFloors = Array.from({ length: stNum }, (_, idx) => {
            const rawF = d.stashFloors[idx];
            const gr = rawF ? G.CargoGrid.deserialize(rawF, 'any') : new G.CargoGrid(stCols, stRows, 'any');
            if (gr.cols < stCols || gr.rows < stRows) gr.resize(Math.max(gr.cols, stCols), Math.max(gr.rows, stRows));
            return gr;
          });
          this.activeStashFloor = clamp(Number(d.activeStashFloor) || 0, 0, stNum - 1);
        } else {
          this.stashFloors = this._createEmptyStashFloors();
          this.activeStashFloor = 0;
          if (d.stash) {
            const legacy = G.CargoGrid.deserialize(d.stash, 'any');
            legacy.resize(Math.max(legacy.cols, stCols), Math.max(legacy.rows, stRows));
            this.stashFloors[0] = legacy;
          }
        }
        const pk = this.getEquippedPack();
        const rawCargo = G.CargoGrid.deserialize(d.cargo || { cols: pk ? pk.cols : 5, rows: pk ? pk.rows : 4, items: [] }, 'good');
        this.cargo = new G.CargoGrid(pk ? pk.cols : 0, pk ? pk.rows : 0, 'good');
        this.armory = d.armory ? G.CargoGrid.deserialize(d.armory, 'module') : new G.CargoGrid(4, 3, 'module');
        this.safeBox = d.safeBox ? G.CargoGrid.deserialize(d.safeBox, 'good') : new G.CargoGrid(2, 1, 'good');
        for (const it of rawCargo.items) {
          if (it.kind === 'module') {
            if (!this.armory.insertItemAt(it, it.x, it.y, it.rotated)) {
              if (!this.armory.placeAuto(it)) this.stash.placeAuto(it);
            }
          } else {
            const meta = this.assets.getGoodMeta(it.id);
            if (meta && (it.baseW !== meta.size[0] || it.baseH !== meta.size[1])) {
              it.baseW = meta.size[0]; it.baseH = meta.size[1]; it.rotated = false;
              it.w = it.baseW; it.h = it.baseH;
            }
            if (!this.cargo.insertItemAt(it, it.x, it.y, it.rotated)) {
              if (!this.cargo.placeAuto(it)) this.stash.placeAuto(it);
            }
          }
        }
        if (d.selectedAmmoId === undefined && this.getAmmoCounts(true).total <= 0) {
          if (!this.cargo.addAmmo('ammo_t2', 60)) this.stash.addAmmo('ammo_t2', 60);
        }
        this.mode = 'harbor';
        this.inGame = true;
        this.syncGridCapacities();
        if (d.player) {
          this.player.x = clamp(d.player.x || 940, 120, G.WORLD_W - 120);
          this.player.y = clamp(d.player.y || 1680, 120, G.WORLD_H - 120);
          this.cam.x = this.player.x; this.cam.y = this.player.y;
        }
        if (d.ecoStats) Object.assign(this.economy.stats, d.ecoStats);
        if (d.bounties) {
          for (const sb of d.bounties) {
            const tb = this.economy.bounties.find((x) => x.id === sb.id);
            if (tb) { tb.progress = sb.progress; tb.claimed = sb.claimed; }
          }
        }
        this._recalcPlayerStats(true);
        this._syncEscorts(true);
        this.revealChartAt(this.player.x, this.player.y, 720);
        if (d.player && d.player.hp) this.player.hp = Math.min(this.player.maxHp, d.player.hp);
        return true;
      } catch (_) { return false; }
    }

    resetNewGame() {
      if (!G.canResetSave() && this.hasSave()) return false;
      this.laserBeams = [];
      try {
        localStorage.removeItem(G.SAVE_KEY);
        localStorage.removeItem('sail_raiders_save_v2');
        localStorage.removeItem('sail_raiders_save_v1');
      } catch (_) {}
      this.gold = STARTING_GOLD;
      this.mode = 'harbor';
      this.inGame = true;
      this.raidCityName = '';
      this.weaponCooldowns = {};
      this.repairChannel = null;
      this.shipId = 'ship_sloop';
      this.shipyardFleet = []; // 造船厂停泊的实船实例列表 [{ uid, shipId }]（开局 3 容量自带 2 艘小绿船！）
      this.activeShipUid = null;
      this.ownedShips = new Set(['ship_sloop']);
      this.flagId = 'flag_sunhaven';
      this.ownedFlags = new Set(['flag_sunhaven']);
      this.petId = null;
      this.ownedPets = new Set();
      this.figureheadId = null;
      this.ownedFigureheads = new Set();
      this.crew = new Set();
      this.ownedEscorts = new Set();
      this.escorts = [];
      this.critsLanded = 0;
      this.exploredCells = new Set();
      this.chartMilestones = new Set();
      this.foundDiscoveries = new Set();
      this.visitedPorts = new Set(['port_sunhaven']);
      this.visitedRegions = new Set(['nw_7']);
      this.regionBonuses = new Set();
      this.killCombo = 0;
      this.killComboTimer = 0;
      this.maxKillCombo = 0;
      this.mysteryCratesOpened = 0;
      this.courier = null;
      this.couriersCompleted = 0;
      this.fortsDestroyed = 0;
      this.gauntlet = { active: false, wave: 0, totalWaves: 3, enemies: [] };
      this.gauntletWins = 0;
      this.bazaarTrades = 0;
      this.sonarFinds = 0;
      this.fishing = { active: false, phase: 0, dir: 1, sweetStart: 0.36, sweetEnd: 0.64, x: 0, y: 0, cd: 0, zone: 'safe' };
      this.caughtFish = new Set();
      this.fishCaughtTotal = 0;
      this.lastCaughtFish = null;
      this.treasureSpot = null;
      this.treasuresDug = 0;
      this.whaleSlain = false;
      this.lightningArcs = [];
      this.rumorsBought = 0;
      this.voyageLog = [];
      this.pendingEncounter = null;
      this.weather = 'clear';
      this.weatherTimer = 65;
      this.timeMode = 'auto';
      this.insuranceActive = false;
      this.wantedHeat = 0;
      this.bottlesFound = 0;
      this.extractCount = 0;
      this.distanceSailed = 0;
      this.storyIndex = 0;
      this.visitedStorm = false;
      this.ramHitCount = 0;
      this.diceWins = 0;
      this.diceStreak = 0;
      this.bestDiceStreak = 0;
      this.lastDiceResult = null;
      this.wondersVisited = new Set();
      this.turtleBlessTimer = 0;
      this.obeliskBuffTimer = 0;
      this.seaKingCelebrated = false;
      this.achievements = new Set();
      this.dividendTimer = 30;
      this.economy.resetInvestments();
      this.economy.stats = { sellGold: 0, piratesSunk: 0, chestsOpened: 0, bossesSlain: 0, maxSynergy: 0, totalEarned: 0 };
      this.economy._initBounties();
      this.player.x = 1420; this.player.y = 1460;
      this.player.vx = 0; this.player.vy = 0;
      this.cam.x = 1420; this.cam.y = 1460;
      this.hideout = { shipyard_dock: 0, safe_box: 0, engine_room: 0, intel_center: 0, armory_bench: 0, workshop: 0 };
      this.wreckCrates = [];
      this.activeCrateId = null;
      this.lootIslands = [];
      this.lootCleanupTimer = 0;
      this._initStarterLoadout();
      this.revealChartAt(this.player.x, this.player.y, 720);
    }
  }

  G.GameWorld = GameWorld;
})(window.SailGame);
