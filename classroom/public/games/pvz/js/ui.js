// DOM Renderer, Interactive Controls, Smooth Mouse-Wheel Map Switching & Non-Pausing Live Card-Swap UI
(function (global) {
  const { PLANTS, PLANT_ORDER, DEFAULT_DECKS, ZOMBIES } = global.PVZCatalog;
  const { MAPS, MAP_ORDER, STAGE_W, STAGE_H } = global.PVZMaps;
  const AudioMgr = global.PVZAudio;

  class TriRealmUI {
    constructor(engine) {
      this.engine = engine;
      this.selectedPlantId = null;
      this.shovelActive = false;

      // Deck modal state ('pregame' | 'live' | null)
      this.deckMode = null;
      this.deckEditTab = 'lawn';
      this.deckFilter = 'all';
      this.draftDecks = {
        roof: [...DEFAULT_DECKS.roof],
        lawn: [...DEFAULT_DECKS.lawn],
        pool: [...DEFAULT_DECKS.pool],
      };

      // Mouse wheel throttle so trackpads/fast wheels step cleanly 1 map per flick
      this.lastWheelTime = 0;

      // Cached DOM node pools per map for high-FPS zero-flicker rendering
      this.domPools = {
        roof: { plants: new Map(), zombies: new Map(), projs: new Map(), suns: new Map(), fx: new Map(), mowers: new Map(), craters: new Map() },
        lawn: { plants: new Map(), zombies: new Map(), projs: new Map(), suns: new Map(), fx: new Map(), mowers: new Map(), craters: new Map() },
        pool: { plants: new Map(), zombies: new Map(), projs: new Map(), suns: new Map(), fx: new Map(), mowers: new Map(), craters: new Map() },
      };

      this.bannerTimer = 0;
      this.toastTimer = 0;
      this.readyAnimTimer = 0;
      this.hoverCell = null;

      this.cacheElements();
      this.bindEvents();
      this.bindClassroomBridge();
      this.fitCabinet();
      this.buildSeedSlots();
    }

    cacheElements() {
      this.cabinet = document.getElementById('game-cabinet');
      this.titleScreen = document.getElementById('title-screen');
      this.sunCountEl = document.getElementById('sun-count');
      this.activeMapDeckTag = document.getElementById('active-map-deck-tag');
      this.seedSlotsWrap = document.getElementById('seed-slots-wrap');
      this.shovelBtn = document.getElementById('shovel-btn');
      this.dayNightPill = document.getElementById('day-night-pill');
      this.dnMain = document.getElementById('dn-main');
      this.dnSub = document.getElementById('dn-sub');
      this.waveStageEl = document.getElementById('wave-stage');
      this.waveNumEl = document.getElementById('wave-num');
      this.swapBtn = document.getElementById('swap-btn');
      this.swapCountLabel = document.getElementById('swap-count-label');
      this.muteBtn = document.getElementById('mute-btn');
      this.pauseBtn = document.getElementById('pause-btn');

      this.stageViewport = document.getElementById('stage-viewport');
      this.mapsSlider = document.getElementById('maps-slider');
      this.stageBanner = document.getElementById('stage-banner');
      this.readySetPlantEl = document.getElementById('ready-set-plant');
      this.stageToast = document.getElementById('stage-toast');
      this.pregameBackdrop = document.getElementById('pregame-backdrop');
      this.pregameBgImg = document.getElementById('pregame-bg-img');
      this.paradeTitle = document.getElementById('parade-title');
      this.paradeStage = document.getElementById('parade-zombies-stage');

      this.scenes = {};
      for (const mId of MAP_ORDER) {
        const el = document.getElementById(`scene-${mId}`);
        this.scenes[mId] = {
          root: el,
          entityLayer: el.querySelector('.entity-layer'),
          sunLayer: el.querySelector('.sun-layer'),
          hoverTile: el.querySelector('.hover-tile'),
          hoverGhost: el.querySelector('.hover-ghost'),
          iceOverlay: el.querySelector('.map-ice-overlay'),
          bloverOverlay: el.querySelector('.map-blover-overlay'),
        };
      }

      this.radarCards = {};
      document.querySelectorAll('.radar-card').forEach((card) => {
        const mId = card.dataset.map;
        this.radarCards[mId] = {
          root: card,
          thumb: card.querySelector('.radar-thumb'),
          zombies: card.querySelector('.r-zombies'),
          sleep: card.querySelector('.r-sleep'),
          mowers: card.querySelector('.r-mowers'),
          sunAlert: card.querySelector('.radar-sun-alert'),
          bar: card.querySelector('.radar-bar-fill'),
        };
      });

      this.deckModal = document.getElementById('deck-modal');
      this.deckModalTitle = document.getElementById('deck-modal-title');
      this.deckLiveBadge = document.getElementById('deck-live-badge');
      this.deckPreviewRow = document.getElementById('deck-preview-row');
      this.plantPoolGrid = document.getElementById('plant-pool-grid');
      this.deckTooltip = document.getElementById('deck-tooltip');
      this.btnDeckConfirm = document.getElementById('btn-deck-confirm');
      this.btnDeckCancel = document.getElementById('btn-deck-cancel');
      this.btnDeckClear = document.getElementById('btn-deck-clear');
      this.btnDeckReset = document.getElementById('btn-deck-reset');

      this.pauseOverlay = document.getElementById('pause-overlay');
      this.gameoverOverlay = document.getElementById('gameover-overlay');
      this.teacherLockOverlay = document.getElementById('teacher-lock-overlay');
      this.titleCloudBar = document.getElementById('title-cloud-bar');
      this.radarIdentityLine = document.getElementById('radar-identity-line');
      this.gameoverRecordLine = document.getElementById('gameover-record-line');
    }

    fitCabinet() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scale = Math.min((vw - 12) / 1280, (vh - 12) / 668, 1.35);
      this.cabinetScale = Math.max(0.45, scale);
      this.cabinet.style.transform = `scale(${this.cabinetScale})`;
    }

    bindEvents() {
      window.addEventListener('resize', () => this.fitCabinet());
      window.addEventListener('pointerdown', () => AudioMgr.unlock(), { once: true });

      // Title Screen button -> ALWAYS enters classic PvZ Opening Seed Chooser first!
      document.getElementById('btn-start-direct').addEventListener('click', () => {
        AudioMgr.unlock();
        AudioMgr.playSFX('buttonclick', 0, 0.8);
        AudioMgr.playBGM('menu');
        this.titleScreen.style.display = 'none';
        this.openDeckModal('pregame');
      });

      // Shovel
      this.shovelBtn.addEventListener('click', () => {
        if (!this.engine.running || this.engine.paused) return;
        this.selectedPlantId = null;
        this.shovelActive = !this.shovelActive;
        AudioMgr.playSFX('shovel', 40, 0.75);
        this.updateSelectionVisuals();
      });

      // Live Non-Pausing Card Swap Button
      this.swapBtn.addEventListener('click', () => {
        if (!this.engine.running || this.engine.paused || this.engine.gameOver || this.engine.isExternallyFrozen()) return;
        if (this.deckMode === 'live') {
          this.closeDeckModal();
          return;
        }
        if (!this.engine.isUnlimited() && this.engine.swapCharges <= 0) {
          AudioMgr.playSFX('buzzer', 120);
          this.showToast('每次昼夜切换（每3波）会解锁 1 次实时换卡机会！');
          return;
        }
        this.openDeckModal('live');
      });

      // Mute & Pause
      this.muteBtn.addEventListener('click', () => {
        const muted = AudioMgr.toggleMute();
        this.muteBtn.textContent = muted ? '🔇' : '🔊';
      });

      this.pauseBtn.addEventListener('click', () => {
        this.engine.setPaused(!this.engine.paused);
      });

      document.getElementById('btn-resume').addEventListener('click', () => {
        this.engine.setPaused(false);
      });

      document.getElementById('btn-restart-pause').addEventListener('click', () => {
        this.pauseOverlay.classList.remove('open');
        this.closeDeckModal();
        this.clearAllDOMPools();
        this.engine.startNewGame(this.engine.decks);
        this.syncMapView('lawn');
        this.buildSeedSlots();
      });

      // Game Over buttons
      document.getElementById('btn-retry-same').addEventListener('click', () => {
        this.gameoverOverlay.classList.remove('open');
        this.clearAllDOMPools();
        this.engine.startNewGame(this.engine.decks);
        this.syncMapView('lawn');
        this.buildSeedSlots();
      });

      document.getElementById('btn-retry-deck').addEventListener('click', () => {
        this.gameoverOverlay.classList.remove('open');
        this.clearAllDOMPools();
        this.draftDecks = {
          roof: [...this.engine.decks.roof],
          lawn: [...this.engine.decks.lawn],
          pool: [...this.engine.decks.pool],
        };
        AudioMgr.playBGM('menu');
        this.openDeckModal('pregame');
      });

      // Mouse Wheel Vertical Switching on Stage & Radar!
      const handleWheel = (e) => {
        if (!this.engine.running || this.engine.paused || this.engine.gameOver || this.engine.isExternallyFrozen()) return;
        if (this.deckMode) return; // Allow scrolling inside plant pool when deck drawer is open
        e.preventDefault();
        const now = performance.now();
        if (now - this.lastWheelTime < 150) return;
        if (Math.abs(e.deltaY) < 4) return;
        this.lastWheelTime = now;
        const curIdx = MAP_ORDER.indexOf(this.engine.activeMapId);
        const dir = e.deltaY > 0 ? 1 : -1; // wheel down -> Pool, wheel up -> Roof
        const nextIdx = Math.max(0, Math.min(MAP_ORDER.length - 1, curIdx + dir));
        if (nextIdx !== curIdx) {
          this.switchMap(MAP_ORDER[nextIdx]);
        }
      };
      this.stageViewport.addEventListener('wheel', handleWheel, { passive: false });
      document.getElementById('tri-radar').addEventListener('wheel', handleWheel, { passive: false });

      // Radar click jump
      for (const mId of MAP_ORDER) {
        this.radarCards[mId].root.addEventListener('click', () => {
          if (!this.engine.running || this.engine.paused) return;
          this.switchMap(mId);
        });
      }

      // Stage pointer move / click / right-click cancel
      this.stageViewport.addEventListener('mousemove', (e) => this.onStagePointerMove(e));
      this.stageViewport.addEventListener('mouseleave', () => this.clearHover());
      this.stageViewport.addEventListener('click', (e) => this.onStageClick(e));
      this.stageViewport.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.selectedPlantId || this.shovelActive) {
          this.selectedPlantId = null;
          this.shovelActive = false;
          this.updateSelectionVisuals();
          this.clearHover();
          AudioMgr.playSFX('tap', 60, 0.6);
        }
      });

      // Deck Modal controls
      document.querySelectorAll('.deck-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
          this.deckEditTab = tab.dataset.tab;
          AudioMgr.playSFX('tap', 40, 0.6);
          this.renderDeckModal();
        });
      });

      document.querySelectorAll('.filter-pill').forEach((pill) => {
        pill.addEventListener('click', () => {
          this.deckFilter = pill.dataset.filter;
          document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
          this.renderDeckPool();
        });
      });

      this.btnDeckClear.addEventListener('click', () => {
        this.draftDecks[this.deckEditTab] = [];
        AudioMgr.playSFX('tap', 40, 0.7);
        this.renderDeckModal();
      });

      this.btnDeckReset.addEventListener('click', () => {
        this.draftDecks = {
          roof: [...DEFAULT_DECKS.roof],
          lawn: [...DEFAULT_DECKS.lawn],
          pool: [...DEFAULT_DECKS.pool],
        };
        AudioMgr.playSFX('tap', 40, 0.7);
        this.renderDeckModal();
      });

      this.btnDeckCancel.addEventListener('click', () => {
        AudioMgr.playSFX('tap', 40, 0.7);
        if (this.deckMode === 'pregame') {
          this.closeDeckModal();
          this.titleScreen.style.display = 'flex';
        } else {
          this.closeDeckModal();
        }
      });

      this.btnDeckConfirm.addEventListener('click', () => {
        for (const mId of MAP_ORDER) {
          if (this.draftDecks[mId].length !== 8) {
            AudioMgr.playSFX('buzzer', 120);
            this.showToast(`${MAPS[mId].name} 需选满 8 张植物卡！`);
            this.deckEditTab = mId;
            this.renderDeckModal();
            return;
          }
        }
        if (this.deckMode === 'pregame') {
          this.closeDeckModal();
          this.clearAllDOMPools();
          this.engine.startNewGame(this.draftDecks);
          this.syncMapView('lawn');
          this.buildSeedSlots();
        } else if (this.deckMode === 'live') {
          const ok = this.engine.applyLiveDeckSwap(this.draftDecks);
          if (!ok) {
            this.showToast('未修改任何卡牌（保留换卡次数）');
          }
          this.closeDeckModal();
          this.buildSeedSlots();
        }
      });

      // Keyboard Shortcuts
      window.addEventListener('keydown', (e) => {
        if (this.engine.isExternallyFrozen()) return;
        if (this.titleScreen.style.display !== 'none') return;
        if (e.code === 'Space' || e.code === 'Escape') {
          if (this.deckMode === 'live' && e.code === 'Escape') {
            e.preventDefault();
            this.closeDeckModal();
            return;
          }
          if (this.engine.running && !this.engine.gameOver) {
            e.preventDefault();
            this.engine.setPaused(!this.engine.paused);
          }
          return;
        }
        if (!this.engine.running || this.engine.paused || this.engine.gameOver) return;

        if (e.code === 'Tab') {
          e.preventDefault();
          if (this.deckMode === 'live') this.closeDeckModal();
          else if (this.engine.isUnlimited() || this.engine.swapCharges > 0) this.openDeckModal('live');
          else this.showToast('下次昼夜切换后将解锁实时换卡机会！');
          return;
        }
        if (this.deckMode) return;

        if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          e.preventDefault();
          const idx = MAP_ORDER.indexOf(this.engine.activeMapId);
          if (idx > 0) this.switchMap(MAP_ORDER[idx - 1]);
        } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
          e.preventDefault();
          const idx = MAP_ORDER.indexOf(this.engine.activeMapId);
          if (idx < MAP_ORDER.length - 1) this.switchMap(MAP_ORDER[idx + 1]);
        } else if (e.code === 'KeyQ' || e.code === 'KeyX') {
          this.selectedPlantId = null;
          this.shovelActive = !this.shovelActive;
          AudioMgr.playSFX('shovel', 40, 0.75);
          this.updateSelectionVisuals();
        } else if (e.key >= '1' && e.key <= '8') {
          const slotIdx = parseInt(e.key, 10) - 1;
          const deck = this.engine.decks[this.engine.activeMapId];
          if (deck && deck[slotIdx]) {
            this.selectPlantCard(deck[slotIdx]);
          }
        }
      });
    }

    switchMap(mapId) {
      if (this.engine.activeMapId === mapId) return;
      this.clearHover();
      this.selectedPlantId = null;
      this.shovelActive = false;
      this.engine.setActiveMap(mapId);
      this.syncMapView(mapId);
      this.buildSeedSlots();
      AudioMgr.playSFX('tap', 40, 0.55);
    }

    syncMapView(mapId) {
      const idx = MAP_ORDER.indexOf(mapId);
      this.mapsSlider.style.transform = `translate3d(0, ${-idx * STAGE_H}px, 0)`;
      this.activeMapDeckTag.textContent = MAPS[mapId].shortName;
      for (const mId of MAP_ORDER) {
        this.radarCards[mId].root.classList.toggle('active', mId === mapId);
      }
      this.updateSelectionVisuals();
    }

    buildSeedSlots() {
      const mapId = this.engine.activeMapId;
      const deck = this.engine.decks[mapId];
      this.seedSlotsWrap.innerHTML = '';
      this.seedSlotEls = [];

      deck.forEach((plantId, idx) => {
        const def = PLANTS[plantId];
        if (!def) return;
        const slot = document.createElement('div');
        slot.className = 'seed-slot';
        slot.dataset.plant = plantId;
        slot.title = `${def.name} (${def.cost}阳光) — ${def.desc}`;

        const timeIcon = def.activeTime === 'day' ? '☀️' : (def.activeTime === 'night' ? '🌙' : '⭐');
        slot.innerHTML = `
          <div class="card-sprite" style="background-image:url('${def.card}')"></div>
          <span class="card-time-badge">${timeIcon}</span>
          <span class="card-hotkey">${idx + 1}</span>
          <span class="card-cost">${def.cost}</span>
          <div class="card-cd-mask"></div>
        `;
        slot.addEventListener('click', () => this.selectPlantCard(plantId));
        this.seedSlotsWrap.appendChild(slot);
        this.seedSlotEls.push({ el: slot, plantId, mask: slot.querySelector('.card-cd-mask') });
      });
      this.updateSelectionVisuals();
    }

    selectPlantCard(plantId) {
      if (!this.engine.running || this.engine.paused || this.engine.gameOver || this.engine.isExternallyFrozen()) return;
      const def = PLANTS[plantId];
      const map = this.engine.maps[this.engine.activeMapId];
      if (!def || !map) return;

      if (this.selectedPlantId === plantId) {
        this.selectedPlantId = null;
        this.updateSelectionVisuals();
        this.clearHover();
        return;
      }
      if ((map.cooldowns[plantId] || 0) > 0.05) {
        AudioMgr.playSFX('buzzer', 120);
        this.showToast(`${def.name} 冷却中`);
        return;
      }
      if (!this.engine.isUnlimited() && this.engine.sun < def.cost) {
        AudioMgr.playSFX('buzzer', 120);
        this.showToast(`阳光不足（需要 ${def.cost}）`);
        return;
      }

      this.shovelActive = false;
      this.selectedPlantId = plantId;
      AudioMgr.playSFX('seedlift', 40, 0.75);
      this.updateSelectionVisuals();
    }

    updateSelectionVisuals() {
      this.shovelBtn.classList.toggle('selected', this.shovelActive);
      if (this.seedSlotEls) {
        for (const item of this.seedSlotEls) {
          item.el.classList.toggle('selected', this.selectedPlantId === item.plantId);
        }
      }
      this.stageViewport.style.cursor = this.shovelActive ? 'crosshair' : (this.selectedPlantId ? 'pointer' : 'default');
    }

    getStageCoords(e) {
      const rect = this.stageViewport.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * STAGE_W;
      const y = ((e.clientY - rect.top) / rect.height) * STAGE_H;
      return { x, y };
    }

    onStagePointerMove(e) {
      if (!this.engine.running || this.engine.paused || this.engine.gameOver) {
        this.clearHover();
        return;
      }
      if (!this.selectedPlantId && !this.shovelActive) {
        this.clearHover();
        return;
      }
      const { x, y } = this.getStageCoords(e);
      const mapId = this.engine.activeMapId;
      const cfg = MAPS[mapId];
      const cell = cfg.screenToCell(x, y);
      const scene = this.scenes[mapId];

      if (!cell) {
        this.clearHover();
        return;
      }
      this.hoverCell = cell;
      const pos = cfg.getCellCenter(cell.row, cell.col);
      const slope = cfg.colSlopeOffset ? (cfg.colSlopeOffset[cell.col] || 0) : 0;
      const rowH = cfg.rowHeights ? cfg.rowHeights[cell.row] : cfg.rowH;

      scene.hoverTile.style.display = 'block';
      scene.hoverTile.style.left = `${cfg.gridLeft + cell.col * cfg.colW}px`;
      scene.hoverTile.style.top = `${cfg.rowTops[cell.row] + slope}px`;
      scene.hoverTile.style.width = `${cfg.colW}px`;
      scene.hoverTile.style.height = `${rowH}px`;

      if (this.selectedPlantId) {
        const check = this.engine.canPlantAt(mapId, cell.row, cell.col, this.selectedPlantId);
        scene.hoverTile.classList.toggle('invalid', !check.ok);
        const def = PLANTS[this.selectedPlantId];
        scene.hoverGhost.src = def.idle;
        scene.hoverGhost.style.display = 'block';
        scene.hoverGhost.style.width = `${def.width}px`;
        scene.hoverGhost.style.height = `${def.height}px`;
        scene.hoverGhost.style.left = `${pos.x - def.width * 0.5 + (def.offsetX || 0)}px`;
        scene.hoverGhost.style.top = `${pos.baseY - def.height + (def.offsetY || 0)}px`;
      } else {
        scene.hoverTile.classList.remove('invalid');
        scene.hoverGhost.style.display = 'none';
      }
    }

    clearHover() {
      this.hoverCell = null;
      for (const mId of MAP_ORDER) {
        this.scenes[mId].hoverTile.style.display = 'none';
        this.scenes[mId].hoverGhost.style.display = 'none';
      }
    }

    onStageClick(e) {
      if (!this.engine.running || this.engine.paused || this.engine.gameOver) return;
      // Ignore if click was on a sun (sun handles its own click)
      if (e.target && e.target.closest('.ent-sun')) return;

      const { x, y } = this.getStageCoords(e);
      const mapId = this.engine.activeMapId;
      const cell = MAPS[mapId].screenToCell(x, y);
      if (!cell) return;

      if (this.shovelActive) {
        if (this.engine.tryShovel(mapId, cell.row, cell.col)) {
          this.shovelActive = false;
          this.updateSelectionVisuals();
          this.clearHover();
        }
        return;
      }

      if (this.selectedPlantId) {
        const planted = this.engine.tryPlant(mapId, cell.row, cell.col, this.selectedPlantId);
        if (planted) {
          this.selectedPlantId = null;
          this.updateSelectionVisuals();
          this.clearHover();
        }
      }
    }

    // ==================== DECK MODAL (PRE-GAME CLASSIC CHOOSER & LIVE NON-PAUSING SWAP) ====================
    openDeckModal(mode) {
      this.deckMode = mode;
      this.deckEditTab = mode === 'live' ? this.engine.activeMapId : 'lawn';
      this.draftDecks = {
        roof: [...(mode === 'live' ? this.engine.decks.roof : this.draftDecks.roof)],
        lawn: [...(mode === 'live' ? this.engine.decks.lawn : this.draftDecks.lawn)],
        pool: [...(mode === 'live' ? this.engine.decks.pool : this.draftDecks.pool)],
      };

      const unlimited = this.engine.isUnlimited();
      this.deckModalTitle.textContent = mode === 'pregame'
        ? '🌻 选择你的植物！（三界各自独立 8 张卡）'
        : (unlimited
          ? '⚡ 昼夜实时换卡（👑 教师无限换卡特权）'
          : `⚡ 昼夜实时换卡（剩余 ${this.engine.swapCharges} 次机会）`);
      this.deckLiveBadge.style.display = mode === 'live' ? 'inline-block' : 'none';
      this.btnDeckConfirm.textContent = mode === 'pregame'
        ? '一起摇滚吧！（进入防线）'
        : (unlimited ? '确认应用换卡（免消耗）' : '确认应用换卡（消耗1次）');
      this.btnDeckCancel.textContent = mode === 'pregame' ? '返回主界面' : '先收起（保留次数）';

      this.deckModal.classList.toggle('pregame-mode', mode === 'pregame');
      this.pregameBackdrop.classList.toggle('open', mode === 'pregame');
      this.deckModal.classList.add('open');
      this.renderDeckModal();
    }

    closeDeckModal() {
      this.deckMode = null;
      this.deckModal.classList.remove('open');
      this.deckModal.classList.remove('pregame-mode');
      this.pregameBackdrop.classList.remove('open');
    }

    renderPregameParade(mapId) {
      const cfg = MAPS[mapId];
      this.pregameBgImg.src = cfg.dayBg;
      this.paradeTitle.textContent = `${cfg.icon} ${cfg.name} · 即将来袭僵尸预览`;

      const previews = {
        lawn: [
          { id: 'Zombie', left: 38, top: 60, w: 130 },
          { id: 'ConeheadZombie', left: 150, top: 110, w: 132 },
          { id: 'PoleVaultingZombie', left: 26, top: 210, w: 175 },
          { id: 'BucketheadZombie', left: 158, top: 270, w: 132 },
          { id: 'NewspaperZombie', left: 45, top: 375, w: 132 },
          { id: 'FootballZombie', left: 145, top: 415, w: 135 },
        ],
        pool: [
          { id: 'Zombie', left: 40, top: 45, w: 126 },
          { id: 'DuckyTubeZombie1', left: 152, top: 165, w: 125 },
          { id: 'DuckyTubeZombie2', left: 32, top: 230, w: 125 },
          { id: 'SnorkelZombie', left: 155, top: 290, w: 128 },
          { id: 'DolphinRiderZombie', left: 36, top: 350, w: 170 },
          { id: 'BucketheadZombie', left: 150, top: 430, w: 128 },
        ],
        roof: [
          { id: 'ConeheadZombie', left: 42, top: 68, w: 130 },
          { id: 'BucketheadZombie', left: 155, top: 125, w: 130 },
          { id: 'ScreenDoorZombie', left: 36, top: 215, w: 132 },
          { id: 'BalloonZombie', left: 152, top: 245, w: 132 },
          { id: 'FootballZombie', left: 32, top: 365, w: 135 },
          { id: 'Gargantuar', left: 112, top: 365, w: 185 },
        ],
      };

      this.paradeStage.innerHTML = '';
      for (const item of previews[mapId] || []) {
        const zDef = ZOMBIES[item.id];
        if (!zDef) continue;
        const img = document.createElement('img');
        img.className = 'parade-zombie';
        img.src = zDef.walk;
        img.style.left = `${item.left}px`;
        img.style.top = `${item.top}px`;
        img.style.width = `${item.w}px`;
        this.paradeStage.appendChild(img);
      }
    }

    renderDeckModal() {
      document.querySelectorAll('.deck-tab').forEach((t) => {
        t.classList.toggle('active', t.dataset.tab === this.deckEditTab);
      });
      for (const mId of MAP_ORDER) {
        document.getElementById(`tab-cnt-${mId}`).textContent = this.draftDecks[mId].length;
      }
      if (this.deckMode === 'pregame') {
        this.renderPregameParade(this.deckEditTab);
      }

      // Render 8 preview slots for current tab
      const curDeck = this.draftDecks[this.deckEditTab];
      this.deckPreviewRow.innerHTML = '';
      for (let i = 0; i < 8; i++) {
        const pid = curDeck[i];
        const slot = document.createElement('div');
        slot.className = 'deck-preview-slot' + (pid ? ' filled' : '');
        if (pid) {
          const def = PLANTS[pid];
          const badge = def.activeTime === 'day' ? '☀️' : (def.activeTime === 'night' ? '🌙' : '⭐');
          slot.innerHTML = `
            <div class="card-sprite" style="width:100%;height:100%;background:url('${def.card}') 0 0 / 100% 200% no-repeat;"></div>
            <span style="position:absolute;left:3px;top:1px;font-size:10px;">${badge}</span>
            <span style="position:absolute;right:3px;bottom:1px;font-size:10px;font-weight:900;background:rgba(255,245,210,0.9);color:#1a1004;padding:0 3px;border-radius:3px;">${def.cost}</span>
          `;
          slot.title = `点击卸下 ${def.name}`;
          slot.addEventListener('click', () => {
            curDeck.splice(i, 1);
            AudioMgr.playSFX('tap', 35, 0.65);
            this.renderDeckModal();
          });
        } else {
          slot.innerHTML = `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:11px;color:#998b6c;">空位 ${i + 1}</div>`;
        }
        this.deckPreviewRow.appendChild(slot);
      }

      this.renderDeckPool();
    }

    renderDeckPool() {
      const curDeck = this.draftDecks[this.deckEditTab];
      this.plantPoolGrid.innerHTML = '';

      for (const pid of PLANT_ORDER) {
        const def = PLANTS[pid];
        if (this.deckFilter !== 'all' && def.activeTime !== this.deckFilter) continue;

        const isPicked = curDeck.includes(pid);
        const card = document.createElement('div');
        card.className = 'pool-card' + (isPicked ? ' picked' : '');
        const badge = def.activeTime === 'day' ? '☀️' : (def.activeTime === 'night' ? '🌙' : '⭐');
        card.innerHTML = `
          <div class="card-sprite" style="background-image:url('${def.card}')"></div>
          <span class="pool-badge">${badge}</span>
          <div class="pool-name"><span>${def.name}</span><span>${def.cost}</span></div>
        `;
        card.addEventListener('mouseenter', () => {
          const timeText = def.activeTime === 'day' ? '[☀️白天活跃/黑夜睡觉]' : (def.activeTime === 'night' ? '[🌙黑夜活跃/白天睡觉]' : '[⭐全天候]');
          this.deckTooltip.textContent = `${def.name} ${timeText} (${def.cost}阳光) — ${def.desc}`;
        });
        card.addEventListener('click', () => {
          const existIdx = curDeck.indexOf(pid);
          if (existIdx >= 0) {
            curDeck.splice(existIdx, 1);
            AudioMgr.playSFX('tap', 35, 0.65);
            this.renderDeckModal();
            return;
          }
          if (curDeck.length >= 8) {
            AudioMgr.playSFX('buzzer', 120);
            this.showToast('当前地图卡槽已满8张，请先点击上方卡槽卸下旧卡！');
            return;
          }
          curDeck.push(pid);
          AudioMgr.playSFX('seedlift', 35, 0.72);
          this.renderDeckModal();
        });
        this.plantPoolGrid.appendChild(card);
      }
    }

    // ==================== BANNERS, TOASTS & OVERLAYS ====================
    showReadySetPlant() {
      this.readyAnimTimer = 2.1;
      this.readySetPlantEl.style.display = 'block';
      this.readySetPlantEl.style.backgroundPosition = '0px 0px';
    }

    showBanner({ text, style = 'info', duration = 3.2 }) {
      this.stageBanner.textContent = text;
      this.stageBanner.className = `show ${style}`;
      this.bannerTimer = duration;
    }

    showToast(text) {
      this.stageToast.textContent = text;
      this.stageToast.classList.add('show');
      this.toastTimer = 2.0;
    }

    onPauseChange(paused) {
      this.pauseOverlay.classList.toggle('open', paused);
      this.pauseBtn.textContent = paused ? '▶ 继续' : '⏸ 暂停';
    }

    onGameOver(info) {
      this.closeDeckModal();
      document.getElementById('gameover-breach-text').textContent =
        `防线在【${info.breach.mapName} 第 ${info.breach.row} 路】被 ${info.breach.zombieName} 突破！`;
      document.getElementById('stat-stage').textContent = info.stage;
      document.getElementById('stat-waves').textContent = `第 ${info.wave} 波`;
      document.getElementById('stat-kills').textContent = `${info.stats.zombiesKilled} 只`;
      document.getElementById('stat-cycles').textContent = `${info.stats.dayNightSwitches} 次 / ${info.stats.coffeeUsed} 颗`;
      if (this.gameoverRecordLine && info.profile) {
        this.gameoverRecordLine.textContent = `☁️ 历史最高纪录：原版 ${info.profile.bestStage} · 第 ${info.profile.bestWave} 波 · 单局最高 ${info.profile.bestKills} 杀`;
      }
      this.gameoverOverlay.classList.add('open');
    }

    onTeacherLock(locked) {
      if (this.teacherLockOverlay) {
        this.teacherLockOverlay.classList.toggle('open', Boolean(locked));
      }
      if (locked) {
        this.closeDeckModal();
        this.selectedPlantId = null;
        this.shovelActive = false;
        this.clearHover();
      }
    }

    onProfileUpdated(cloud) {
      const prof = cloud.profile || this.engine.cloud.profile;
      const recStr = prof && prof.bestWave > 0
        ? `最佳：原版 ${prof.bestStage} · 第 ${prof.bestWave} 波 · 最高 ${prof.bestKills} 杀`
        : '尚无历史战绩 · 准备开启首战';
      if (this.titleCloudBar) {
        if (cloud.authenticated && cloud.user) {
          const roleText = cloud.isSuperAdmin
            ? `👑 ${cloud.user.username}（超管 · ∞ 无限阳光/无限换卡）`
            : (cloud.isTeacher
              ? `👩‍🏫 ${cloud.user.username}（老师 · ∞ 无限阳光/无限换卡）`
              : `🎓 ${cloud.user.username}（学生 · 云端自动同步战绩与卡组）`);
          this.titleCloudBar.textContent = `${roleText} ｜ ${recStr}`;
        } else {
          this.titleCloudBar.textContent = `☁️ 云课堂模式就绪 ｜ ${recStr}`;
        }
      }
      if (this.radarIdentityLine) {
        if (cloud.authenticated && cloud.user) {
          this.radarIdentityLine.textContent = cloud.isSuperAdmin
            ? `👑 ${cloud.user.username} · ∞ 无限阳光`
            : (cloud.isTeacher
              ? `👩‍🏫 ${cloud.user.username} · ∞ 无限阳光`
              : `🎓 ${cloud.user.username} · 最高 W${prof.bestWave || 0}`);
        } else {
          this.radarIdentityLine.textContent = '本地档案 · 最高 W' + (prof.bestWave || 0);
        }
      }
      if (!this.engine.running && !this.engine.gameOver && !this.deckMode && prof && prof.preferredDecks) {
        this.draftDecks = {
          roof: [...prof.preferredDecks.roof],
          lawn: [...prof.preferredDecks.lawn],
          pool: [...prof.preferredDecks.pool],
        };
      }
    }

    bindClassroomBridge() {
      let receivedInit = false;
      window.addEventListener('message', (event) => {
        if (event.origin !== window.location.origin) return;
        const msg = event.data || {};
        if (msg.type === 'PVZ_INIT') {
          receivedInit = true;
          this.engine.setCloudIdentity(msg.user, msg.sessionToken);
          this.engine.loadCloudProfile();
        } else if (msg.type === 'PVZ_GAME_LOCKED') {
          this.engine.setTeacherLocked(Boolean(msg.locked));
        } else if (msg.type === 'PVZ_SET_ACTIVE') {
          this.engine.setStageActive(Boolean(msg.active));
          if (msg.active) {
            setTimeout(() => this.fitCabinet(), 30);
          }
        } else if (msg.type === 'PVZ_SET_MUTE') {
          const forceMute = Boolean(msg.muted || (msg.bgmMuted && msg.sfxMuted));
          AudioMgr.setForceMuted(forceMute || this.engine.isExternallyFrozen());
        } else if (msg.type === 'PVZ_LOGOUT') {
          this.engine.handleLogout();
        }
      });

      const isEmbed = window.parent && window.parent !== window;
      if (typeof BroadcastChannel === 'function') {
        try {
          const ch = new BroadcastChannel('qionglang_game_config');
          ch.addEventListener('message', (ev) => {
            const cfg = ev.data && ev.data.gameConfig;
            if (cfg && typeof cfg.pvzEnabled === 'boolean') {
              this.engine.setTeacherLocked(!cfg.pvzEnabled);
            }
          });
        } catch (_) {}
      }
      if (isEmbed) {
        try {
          window.parent.postMessage({ type: 'PVZ_READY' }, window.location.origin);
        } catch (_) {}
        setTimeout(() => {
          if (!receivedInit) this.engine.loadCloudProfile();
        }, 500);
      } else {
        this.engine.loadCloudProfile();
      }
    }

    clearAllDOMPools() {
      for (const mId of MAP_ORDER) {
        this.scenes[mId].entityLayer.innerHTML = '';
        this.scenes[mId].sunLayer.innerHTML = '';
        const pool = this.domPools[mId];
        pool.plants.clear();
        pool.zombies.clear();
        pool.projs.clear();
        pool.suns.clear();
        pool.fx.clear();
        pool.mowers.clear();
        pool.craters.clear();
      }
    }

    // ==================== PER-FRAME RENDER ====================
    render(dt) {
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.stageBanner.classList.remove('show');
      }
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) this.stageToast.classList.remove('show');
      }
      if (this.readyAnimTimer > 0) {
        this.readyAnimTimer -= dt;
        const elapsed = 2.1 - this.readyAnimTimer;
        const frame = elapsed < 0.7 ? 0 : (elapsed < 1.35 ? 1 : 2);
        this.readySetPlantEl.style.backgroundPosition = `0px ${-frame * 108}px`;
        if (this.readyAnimTimer <= 0) {
          this.readySetPlantEl.style.display = 'none';
        }
      }

      if (!this.engine.running && !this.engine.gameOver) return;

      // Sync body night class for smooth crossfade on all 3 map backgrounds
      document.body.classList.toggle('is-night', this.engine.isNight);

      // Update Top HUD
      const unlimited = this.engine.isUnlimited();
      this.sunCountEl.textContent = unlimited ? '∞' : this.engine.sun;
      this.dayNightPill.className = this.engine.isNight ? 'night' : 'day';
      this.dnMain.textContent = this.engine.isNight ? '🌙 黑夜' : '☀️ 白昼';
      const left = this.engine.getWavesUntilSwitch();
      this.dnSub.textContent = this.engine.waveNumber === 0
        ? '第4波切黑夜'
        : `${left}波后切${this.engine.isNight ? '白天' : '黑夜'}`;

      this.waveStageEl.textContent = this.engine.waveNumber === 0
        ? `原版 ${this.engine.currentStageLabel}`
        : `原版 ${this.engine.currentStageLabel} · W${this.engine.waveNumber}`;
      if (this.engine.wavePhase === 'opening') {
        this.waveNumEl.textContent = `首波准备 ${Math.max(1, Math.ceil(this.engine.waveTimer))}s`;
      } else if (this.engine.wavePhase === 'interwave') {
        this.waveNumEl.textContent = `已清空 · 下波 ${Math.max(1, Math.ceil(this.engine.waveTimer))}s`;
      } else {
        this.waveNumEl.textContent = `本波剩余 ${this.engine.getRemainingWaveEnemies()} 只`;
      }

      this.swapBtn.classList.toggle('available', unlimited || this.engine.swapCharges > 0);
      this.swapCountLabel.textContent = unlimited
        ? '∞ 无限可换'
        : (this.engine.swapCharges > 0 ? `${this.engine.swapCharges} 次可换` : '昼夜切换解锁');

      // Update active map's 8 card slots
      const activeMap = this.engine.maps[this.engine.activeMapId];
      if (this.seedSlotEls) {
        for (const item of this.seedSlotEls) {
          const def = PLANTS[item.plantId];
          const cd = activeMap.cooldowns[item.plantId] || 0;
          const canAfford = unlimited || this.engine.sun >= def.cost;
          const disabled = cd > 0.05 || !canAfford;
          item.el.classList.toggle('disabled', disabled);
          const sleepNow = (def.activeTime === 'day' && this.engine.isNight) || (def.activeTime === 'night' && !this.engine.isNight);
          item.el.classList.toggle('sleeping-warn', sleepNow);
          const effMaxCd = unlimited ? Math.min(0.45, def.cooldown) : def.cooldown;
          item.mask.style.height = cd > 0.05 ? `${Math.min(100, (cd / Math.max(0.1, effMaxCd)) * 100)}%` : '0%';
        }
      }

      // Render ALL 3 maps (so switching with wheel has zero pop-in!) and update Right Radar
      for (const mId of MAP_ORDER) {
        this.renderMap(this.engine.maps[mId]);
        this.renderRadarCard(mId);
      }
    }

    renderRadarCard(mapId) {
      const card = this.radarCards[mapId];
      const sum = this.engine.getMapSummary(mapId);
      const cfg = MAPS[mapId];
      const bg = this.engine.isNight ? cfg.nightBg : cfg.dayBg;
      if (card.thumb.dataset.bg !== bg) {
        card.thumb.dataset.bg = bg;
        card.thumb.style.backgroundImage = `url('${bg}')`;
      }
      card.zombies.textContent = `🧟 ${sum.zombieCount}`;
      card.sleep.textContent = `💤 ${sum.sleepingCount}`;
      card.mowers.textContent = `🚜 ${sum.mowersLeft}`;
      card.sunAlert.textContent = `☀️ 待收阳光 ×${sum.uncollectedSuns}`;
      card.sunAlert.classList.toggle('has-sun', sum.uncollectedSuns > 0);
      card.bar.style.width = `${Math.round(sum.closestRatio * 100)}%`;
      card.root.classList.toggle('danger', sum.danger && mapId !== this.engine.activeMapId);
    }

    getPlantSpriteInfo(plant, map) {
      const def = PLANTS[plant.type];
      const sleeping = this.engine.isPlantSleeping(plant);
      let src = def.idle;
      let isSleepingDay = false;

      if (sleeping) {
        if (def.sleep) {
          src = def.sleep;
        } else {
          src = def.sleepStatic || def.idle;
          isSleepingDay = true;
        }
      } else if (plant.animOverride) {
        src = plant.animOverride;
      } else if (plant.type === 'SunFlower' || plant.type === 'TwinSunflower') {
        src = plant.glowTimer > 0 && def.glow ? def.glow : def.idle;
      } else if (plant.type === 'SunShroom') {
        src = plant.grown ? def.grown : def.idle;
      } else if (plant.type === 'PotatoMine') {
        src = plant.armed ? def.idle : def.notReady;
      } else if (plant.type === 'Chomper') {
        src = plant.state === 'digest' ? def.digest : def.idle;
      } else if (plant.type === 'ScaredyShroom') {
        src = plant.state === 'hiding' ? def.cry : def.idle;
      } else if (plant.type === 'Cactus') {
        src = plant.state === 'tall' ? def.tall : def.idle;
      } else if (def.dmg1 && def.dmg2) {
        const ratio = plant.hp / plant.maxHp;
        if (ratio < 0.34) src = def.dmg2;
        else if (ratio < 0.67) src = def.dmg1;
      }

      return { src, sleeping, isSleepingDay };
    }

    getZombieSpriteSrc(z) {
      const def = ZOMBIES[z.type];
      if (z.dying) {
        if (z.deathType === 'boom' && def.boomDie) return def.boomDie;
        if (def.isGargantuar && !z.hasImp && def.dieNoImp) return def.dieNoImp;
        return def.die || def.walk;
      }
      if (def.isGargantuar) {
        if (z.throwTimer > 0 && def.throwAnim) return def.throwAnim;
        if (z.eating) return z.hasImp ? def.attack : def.attackNoImp;
        return z.hasImp ? def.walk : def.walkNoImp;
      }
      if (def.isVehicle) {
        const ratio = z.hp / z.maxHp;
        if (ratio < 0.34 && def.dmg2) return def.dmg2;
        if (ratio < 0.67 && def.dmg1) return def.dmg1;
        return def.walk;
      }
      if (def.isJackBox && z.jackPopping > 0 && def.openBox) {
        return def.openBox;
      }
      if (def.isFlying) {
        if (z.flying) return def.walk;
        return z.eating ? def.attack : def.groundWalk;
      }
      if (z.vaulting > 0 && def.jump) {
        return def.jump;
      }
      if (def.isNewspaper && z.paperPause > 0 && def.lostPaper) {
        return def.lostPaper;
      }
      if (z.lostHead) {
        if (z.eating && def.lostHeadAttack) return def.lostHeadAttack;
        if (def.lostHead) return def.lostHead;
      }
      if (def.isAquatic && z.inWater) {
        if (z.eating) {
          if (z.armor <= 0 && def.noArmorAttack) return def.noArmorAttack;
          return def.attack;
        }
        if (def.canVault && !z.hasPole && def.walkAfter) return def.walkAfter;
        if (z.armor <= 0 && def.noArmorWalk) return def.noArmorWalk;
        return def.swim || def.walk;
      }
      if (z.eating) {
        if (z.armor <= 0 && def.noArmorAttack) return def.noArmorAttack;
        return def.attack;
      }
      if (def.canVault && !z.hasPole && def.walkAfter) return def.walkAfter;
      if (z.armor <= 0 && def.noArmorWalk) return def.noArmorWalk;
      return def.walk;
    }

    renderMap(map) {
      const scene = this.scenes[map.id];
      const pool = this.domPools[map.id];
      const layer = scene.entityLayer;

      scene.iceOverlay.style.opacity = map.iceFlashTimer > 0 ? Math.min(1, map.iceFlashTimer * 1.5) : 0;
      scene.bloverOverlay.style.opacity = map.bloverTimer > 0 ? Math.min(1, map.bloverTimer) : 0;

      // 1. Craters
      const activeCraters = new Set();
      for (let r = 0; r < map.cfg.rows; r++) {
        for (let c = 0; c < map.cfg.cols; c++) {
          if (map.grid[r][c].craterTimer > 0) {
            const key = `${r}_${c}`;
            activeCraters.add(key);
            if (!pool.craters.has(key)) {
              const pos = map.cfg.getCellCenter(r, c);
              const img = document.createElement('img');
              img.className = 'ent-crater';
              img.src = 'assets/ui/crater1.png';
              img.style.width = '76px';
              img.style.height = '54px';
              img.style.left = `${pos.x - 38}px`;
              img.style.top = `${pos.baseY - 40}px`;
              img.style.zIndex = `${r * 20 + 1}`;
              layer.appendChild(img);
              pool.craters.set(key, img);
            }
          }
        }
      }
      for (const [k, el] of pool.craters) {
        if (!activeCraters.has(k)) {
          el.remove();
          pool.craters.delete(k);
        }
      }

      // 2. Mowers
      const activeMowers = new Set();
      for (const m of map.mowers) {
        if (m.state === 'gone') continue;
        activeMowers.add(m.id);
        let el = pool.mowers.get(m.id);
        if (!el) {
          el = document.createElement('img');
          el.className = 'ent-mower';
          el.style.width = '74px';
          el.style.height = '60px';
          layer.appendChild(el);
          pool.mowers.set(m.id, el);
        }
        const cfg = map.cfg;
        const src = m.isWater
          ? (m.state === 'moving' ? cfg.poolMowerMove : cfg.poolMowerIdle)
          : (m.state === 'moving' ? cfg.mowerMove : cfg.mowerIdle);
        if (el.dataset.src !== src) {
          el.dataset.src = src;
          el.src = src;
        }
        const y = cfg.getEntityY(m.row, m.x) - 52;
        el.style.transform = `translate3d(${Math.round(m.x - 36)}px, ${Math.round(y)}px, 0)`;
        el.style.zIndex = `${m.row * 20 + 12}`;
      }
      for (const [id, el] of pool.mowers) {
        if (!activeMowers.has(id)) {
          el.remove();
          pool.mowers.delete(id);
        }
      }

      // 3. Plants
      const activePlants = new Set();
      for (const p of map.plants) {
        // Hide underlying LilyPad when Cattail sits on it (Cattail sprite already includes pad)
        const cell = map.grid[p.row][p.col];
        if (p.slot === 'base' && p.type === 'LilyPad' && cell.main && cell.main.type === 'Cattail') {
          continue;
        }
        activePlants.add(p.id);
        const def = PLANTS[p.type];
        let rec = pool.plants.get(p.id);
        if (!rec) {
          const wrap = document.createElement('div');
          wrap.className = 'ent-plant';
          wrap.style.width = `${def.width}px`;
          wrap.style.height = `${def.height}px`;

          const img = document.createElement('img');
          img.className = 'plant-img';
          wrap.appendChild(img);

          if (p.slot !== 'base' && def.role !== 'spike' && !def.waterOnly) {
            const sh = document.createElement('img');
            sh.className = 'plant-shadow';
            sh.src = 'assets/ui/plantshadow32.png';
            wrap.appendChild(sh);
          }

          const zzz = document.createElement('div');
          zzz.className = 'sleep-zzz';
          zzz.textContent = 'Zzz';
          zzz.style.display = 'none';
          wrap.appendChild(zzz);

          const coffeeBadge = document.createElement('div');
          coffeeBadge.className = 'awake-coffee-badge';
          coffeeBadge.textContent = '☕';
          coffeeBadge.style.display = 'none';
          wrap.appendChild(coffeeBadge);

          layer.appendChild(wrap);
          rec = { wrap, img, zzz, coffeeBadge };
          pool.plants.set(p.id, rec);
        }

        const { src, sleeping, isSleepingDay } = this.getPlantSpriteInfo(p, map);
        if (rec.img.dataset.src !== src) {
          rec.img.dataset.src = src;
          rec.img.src = src;
        }
        rec.wrap.classList.toggle('sleeping-day', isSleepingDay);
        rec.wrap.classList.toggle('sun-glow', !sleeping && p.glowTimer > 0);
        rec.zzz.style.display = sleeping ? 'block' : 'none';
        // Show coffee icon if woken against its natural time of day for this cycle
        const isCaffeinated =
          p.wokenCycle === this.engine.dayNightCycle &&
          ((def.activeTime === 'day' && this.engine.isNight) || (def.activeTime === 'night' && !this.engine.isNight));
        rec.coffeeBadge.style.display = isCaffeinated ? 'block' : 'none';

        const liftY = (p.slot === 'main' && cell.base) ? -9 : 0;
        const px = Math.round(p.x - def.width * 0.5 + (def.offsetX || 0));
        const py = Math.round(p.baseY - def.height + (def.offsetY || 0) + liftY);
        rec.wrap.style.transform = `translate3d(${px}px, ${py}px, 0)`;

        const slotZ = p.slot === 'base' ? 3 : (p.slot === 'shell' ? 9 : 6);
        rec.wrap.style.zIndex = `${p.row * 20 + slotZ}`;
      }
      for (const [id, rec] of pool.plants) {
        if (!activePlants.has(id)) {
          rec.wrap.remove();
          pool.plants.delete(id);
        }
      }

      // 4. Zombies
      const activeZombies = new Set();
      for (const z of map.zombies) {
        activeZombies.add(z.id);
        const def = ZOMBIES[z.type];
        let rec = pool.zombies.get(z.id);
        if (!rec) {
          const wrap = document.createElement('div');
          wrap.className = 'ent-zombie';
          wrap.style.width = `${def.width}px`;
          wrap.style.height = `${def.height}px`;

          const img = document.createElement('img');
          img.className = 'zombie-img';
          wrap.appendChild(img);

          const butter = document.createElement('img');
          butter.className = 'butter-cap';
          butter.src = 'assets/plants/KernelPult/butter_spilt.webp';
          butter.style.display = 'none';
          wrap.appendChild(butter);

          const ice = document.createElement('img');
          ice.className = 'ice-trap';
          ice.src = 'assets/plants/IceShroom/icetrap.gif';
          ice.style.display = 'none';
          wrap.appendChild(ice);

          layer.appendChild(wrap);
          rec = { wrap, img, butter, ice };
          pool.zombies.set(z.id, rec);
        }

        const src = this.getZombieSpriteSrc(z);
        if (rec.img.dataset.src !== src) {
          rec.img.dataset.src = src;
          rec.img.src = src;
        }
        rec.wrap.classList.toggle('charmed', z.charmed);
        rec.wrap.classList.toggle('frozen', z.freezeTimer > 0);
        rec.wrap.classList.toggle('slowed', z.slowTimer > 0 && z.freezeTimer <= 0);
        rec.wrap.classList.toggle('hit-flash', z.hitFlash > 0);
        rec.butter.style.display = z.butterTimer > 0 ? 'block' : 'none';
        rec.ice.style.display = z.freezeTimer > 0 ? 'block' : 'none';

        const baseY = map.cfg.getEntityY(z.row, z.x);
        const flyLift = z.flying ? -36 : 0;
        const swimSink = (def.isAquatic && z.inWater) ? 14 : 0;
        const zx = Math.round(z.x - def.anchorX);
        const zy = Math.round(baseY - def.anchorY + flyLift + swimSink);
        rec.wrap.style.transform = `translate3d(${zx}px, ${zy}px, 0)`;
        rec.wrap.style.zIndex = `${z.row * 20 + (z.flying ? 15 : 10)}`;
      }
      for (const [id, rec] of pool.zombies) {
        if (!activeZombies.has(id)) {
          rec.wrap.remove();
          pool.zombies.delete(id);
        }
      }

      // 5. Projectiles
      const activeProjs = new Set();
      for (const pr of map.projectiles) {
        activeProjs.add(pr.id);
        let el = pool.projs.get(pr.id);
        if (!el) {
          el = document.createElement('img');
          el.className = 'ent-proj';
          el.style.width = `${pr.width}px`;
          el.style.height = `${pr.height}px`;
          el.src = pr.img;
          el.dataset.src = pr.img;
          layer.appendChild(el);
          pool.projs.set(pr.id, el);
        }
        if (el.dataset.src !== pr.img) {
          el.dataset.src = pr.img;
          el.src = pr.img;
        }
        const rot = pr.angle ? ` rotate(${(pr.angle * 180) / Math.PI}deg)` : (pr.lobbed ? ` rotate(${Math.round(pr.elapsed * 320)}deg)` : '');
        el.style.transform = `translate3d(${Math.round(pr.x - pr.width * 0.5)}px, ${Math.round(pr.y - pr.height * 0.5)}px, 0)${rot}`;
        el.style.zIndex = `${pr.row * 20 + 14}`;
      }
      for (const [id, el] of pool.projs) {
        if (!activeProjs.has(id)) {
          el.remove();
          pool.projs.delete(id);
        }
      }

      // 6. Visual Effects (supports both animated GIFs and multi-frame spritesheets)
      const activeFx = new Set();
      for (const fx of map.effects) {
        activeFx.add(fx.id);
        let el = pool.fx.get(fx.id);
        if (!el) {
          if (fx.sheet) {
            el = document.createElement('div');
            el.className = 'ent-fx';
            el.style.width = `${fx.width}px`;
            el.style.height = `${fx.height}px`;
            el.style.backgroundImage = `url('${fx.img}')`;
            el.style.backgroundRepeat = 'no-repeat';
            el.style.backgroundSize = fx.sheet.axis === 'x'
              ? `${fx.sheet.frames * 100}% 100%`
              : `100% ${fx.sheet.frames * 100}%`;
          } else {
            el = document.createElement('img');
            el.className = 'ent-fx';
            el.src = fx.img;
            el.style.width = `${fx.width}px`;
            el.style.height = `${fx.height}px`;
          }
          el.style.transform = `translate3d(${Math.round(fx.x - fx.width * 0.5)}px, ${Math.round(fx.y - fx.height * 0.5)}px, 0)`;
          el.style.zIndex = `${fx.zIndex || 500}`;
          layer.appendChild(el);
          pool.fx.set(fx.id, el);
        }
        if (fx.sheet) {
          const frame = Math.min(fx.sheet.frames - 1, Math.floor((fx.age / fx.duration) * fx.sheet.frames));
          if (fx.sheet.axis === 'x') {
            el.style.backgroundPosition = `${-frame * fx.width}px 0px`;
          } else {
            el.style.backgroundPosition = `0px ${-frame * fx.height}px`;
          }
        }
      }
      for (const [id, el] of pool.fx) {
        if (!activeFx.has(id)) {
          el.remove();
          pool.fx.delete(id);
        }
      }

      // 7. Interactive Manual-Pickup Suns (per-map!)
      const activeSuns = new Set();
      for (const s of map.suns) {
        activeSuns.add(s.id);
        let el = pool.suns.get(s.id);
        if (!el) {
          el = document.createElement('div');
          el.className = 'ent-sun' + (s.small ? ' small' : '');
          const img = document.createElement('img');
          img.src = 'assets/ui/Sun.gif';
          el.appendChild(img);
          const sunId = s.id;
          const mId = map.id;
          el.addEventListener('mousedown', (ev) => {
            ev.stopPropagation();
            this.engine.collectSun(mId, sunId);
          });
          scene.sunLayer.appendChild(el);
          pool.suns.set(s.id, el);
        }
        const half = s.small ? 27 : 38;
        el.style.transform = `translate3d(${Math.round(s.x - half)}px, ${Math.round(s.y - half)}px, 0)`;
        el.classList.toggle('blinking', !s.collecting && s.age > s.maxAge - 3.5);
        el.style.pointerEvents = s.collecting ? 'none' : 'auto';
      }
      for (const [id, el] of pool.suns) {
        if (!activeSuns.has(id)) {
          el.remove();
          pool.suns.delete(id);
        }
      }
    }
  }

  global.TriRealmUI = TriRealmUI;
})(window);
