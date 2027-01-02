// 《三角舟行动》像素风全交互 UI：HUD、背包乱斗网格货舱排版器、4标签港口界面、撤离与沉船结算
window.SailGame = window.SailGame || {};

(function (G) {
  const $ = (id) => document.getElementById(id);

  const escapeText = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const coins = n => (n || 0).toLocaleString('en-US') + ' G';

  function sparklineSVG(hist, color = '#7de0dc') {
    if (!hist || hist.length < 2) return '';
    const w = 68, h = 22;
    const min = Math.min(...hist, 0.55);
    const max = Math.max(...hist, 1.8);
    const span = Math.max(0.1, max - min);
    const pts = hist.map((v, i) => {
      const x = (i / (hist.length - 1)) * (w - 4) + 2;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="spark"><polyline fill="none" stroke="${color}" stroke-width="2" points="${pts}"/></svg>`;
  }

  function itemDescription(id, meta) {
    const combat = G.AMMO_TYPES[id] || G.REPAIR_KITS[id] || G.MODULES_DATA[id];
    return combat?.desc || meta.synergy || meta.desc || '';
  }

  // 旧连携标签包含百分比减伤，双池结算只保留铁甲板的耐久增益。
  function synergyLabel(label) {
    return label.includes('减伤') ? '🛡️ 铁甲板 · 护甲上限 +45' : label.replace(/%破甲/g, '%攻城穿甲');
  }

  class GameUI {
    constructor(world, renderer) {
      this.world = world;
      this.renderer = renderer;
      this.assets = world.assets;
      this.economy = world.economy;
      this.sound = world.sound;

      this.activeModal = null; // null | 'cargo' | 'crate' | 'map' | 'summary'
      this.harborTab = 'overview'; // 'overview' | 'loadout' | 'market' | 'facilities' | 'ships'
      this.harborMarketSub = 'vouchers'; // 'vouchers' | 'rigs' | 'packs' | 'ammo' | 'kits' | 'weapons' | 'sell'
      this._voucherRedeeming = false;
      this._csSyncSnap = { points: world.csPoints, unlimited: world.unlimitedCsPoints, gPoints: G.csPoints, gUnlimited: !!G.unlimitedCsPoints };
      this.portTab = 'market';
      this.codexTab = 'medals';
      this.selectedUid = null;
      this.draggingUid = null;
      this.dragState = null;
      this._panelDrag = null;
      this._modalOffset = { x: 0, y: 0 };
      this._suppressClickUntil = 0;
      this._activeBoardCellPx = 56;
      this._lastAmmoSig = '';
      this.toastTimer = 0;

      this._bindGlobalEvents();
      this._bindHarborEvents();
      this.syncResetPermissionUI();
      this._bindCallbacks();
      this._initDraggablePanels();
      this._initTabletopDrag();
      this._initItemTooltipEngine();
    }

    _bindCallbacks() {
      this.world.callbacks.onResetPermissionChange = () => {
        this.syncResetPermissionUI();
        if (!this.world.inGame) this.showTitleScreen();
        if (this.activeModal === 'codex' && this.codexTab === 'settings') this.openCodexModal();
      };
      this.world.callbacks.onToast = (msg, type = 'info') => {
        this.showToast(msg, type);
      };
      this.world.callbacks.onExtracted = (data) => {
        this.syncModeUI();
        this.openSummaryModal('extract', data);
      };
      this.world.callbacks.onSunk = (data) => {
        this.syncModeUI();
        this.openSummaryModal('sunk', data);
      };
      this.world.callbacks.onSeaKing = (reason) => {
        this.openSummaryModal('seaking', { reason, totalGold: this.world.gold });
      };
      this.world.callbacks.onEncounter = (enc) => {
        this.openEncounterModal(enc);
      };
      this.world.callbacks.onCrateItemRevealed = (crate, item, tier) => {
        this._onCrateItemRevealed(crate, item, tier);
      };
      this.world.callbacks.onSharedChange = (id) => {
        if (this.world.activeCrateId === id || this.activeModal === 'cargo') this._refreshActiveCargoView();
      };
      this.world.callbacks.onPvpKill = (name, count) => {
        const el = $('pvp-banner');
        el.textContent = `⚔️ 击沉 ${name} ×${count}`;
        el.hidden = false;
        clearTimeout(this._pvpTimer);
        this._pvpTimer = setTimeout(() => { el.hidden = true; }, 1800);
      };
      this.world.callbacks.onCrateClosed = () => {
        if (this.activeModal === 'crate') this.closeModal();
      };
      this.world.callbacks.onCsPointsChange = () => {
        this.syncCsPointsUI();
        if (this.world.mode === 'harbor' && this.harborTab === 'market' && this.harborMarketSub === 'vouchers') this.renderHarborMarket();
      };
    }

    _clearInputs() {
      this.world.keys = {};
      this.world.mouse.down = false;
    }

    _bindGlobalEvents() {
      const canvas = this.renderer.canvas;

      window.addEventListener('blur', () => {
        this._clearInputs();
        this._cancelItemDrag();
        this._endPanelDrag();
        this._hideItemTooltip();
      });

      window.addEventListener('contextmenu', (e) => {
        if (this.dragState && this.dragState.active) {
          e.preventDefault();
          this._rotateActiveDrag();
        }
      });

      window.addEventListener('keydown', (e) => {
        if (!this.world.inGame) {
          const ts = $('title-screen');
          if (ts && ts.style.display === 'flex' && (e.code === 'Enter' || e.code === 'Space')) {
            e.preventDefault();
            this.enterHarborFromTitle(false);
          }
          return;
        }
        // 正在输入框/存档码文本框内输入时绝不触发快捷键！
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
          if (e.code === 'Escape' && this.activeModal) { this.closeModal(); e.preventDefault(); }
          return;
        }
        this.world.keys[e.code] = true;

        if (e.code === 'Escape') {
          this._hideItemTooltip();
          if (this.dragState && this.dragState.active) { this._cancelItemDrag(); e.preventDefault(); return; }
          if (this.activeModal) { this.closeModal(); e.preventDefault(); return; }
          if (this.world.mode === 'harbor' && this.harborTab !== 'overview') {
            this.harborTab = 'overview';
            this.syncModeUI();
            e.preventDefault();
          }
          return;
        }
        if (e.code === 'KeyM') {
          const muted = this.sound.toggleMute();
          this.showToast(muted ? '已静音' : '声音已开启');
          if ($('harbor-mute')) $('harbor-mute').textContent = muted ? '🔇' : '🔊';
          return;
        }
        if (e.code === 'KeyN') {
          const on = this.sound.toggleMusic();
          this.showToast(on ? '🎵 航海背景配乐已开启' : '🎵 航海背景配乐已静音（保留海浪与海战音效）');
          if ($('harbor-music')) $('harbor-music').textContent = on ? '🎵' : '🎵✕';
          return;
        }
        if (e.code === 'KeyR' && this.dragState && this.dragState.active) {
          e.preventDefault();
          this._rotateActiveDrag();
          return;
        }
        if (e.code === 'KeyR' && this.selectedUid && (this.world.mode === 'harbor' && this.harborTab === 'loadout' || this.activeModal === 'cargo' || this.activeModal === 'crate')) {
          e.preventDefault();
          const g = this._findGridForUid(this.selectedUid);
          if (g && g.rotateItem(this.selectedUid)) {
            this.sound.playSnap(false);
            this.world._recalcPlayerStats(false);
            this._refreshActiveCargoView();
          } else {
            this.showToast('当前位置空间不足，先拖到空位再旋转！', 'warn');
          }
          return;
        }
        if ((e.code === 'Delete' || e.code === 'Backspace') && this.selectedUid && this.world.mode === 'raid' && (this.activeModal === 'cargo' || this.activeModal === 'crate')) {
          e.preventDefault();
          const srcGrid = this._findGridForUid(this.selectedUid);
          const gKey = this._getGridKeyForGrid(srcGrid);
          if (gKey && gKey !== 'stash' && !gKey.startsWith('stash_')) {
            const res = this.world.discardRaidItem(gKey, this.selectedUid);
            if (res.ok) {
              this.selectedUid = null;
              this.showToast(res.msg, 'warn');
              this._refreshActiveCargoView();
            }
          }
          return;
        }

        // 母港模式下的简洁快捷键
        if (this.world.mode === 'harbor') {
          if (e.code === 'KeyB' && !this.activeModal) {
            e.preventDefault();
            this.harborTab = this.harborTab === 'loadout' ? 'overview' : 'loadout';
            this.syncModeUI();
          }
          return;
        }

        // 战区模式快捷键
        if (e.code === 'KeyC' && !this.activeModal) {
          this.world.toggleCameraZoom();

          return;
        }
        if (e.code === 'KeyV') {
          e.preventDefault();
          if (this.activeModal === 'map') this.closeModal();
          else if (!this.activeModal) this.openMapModal();
          return;
        }
        if (e.code === 'KeyB' || e.code === 'KeyK' || e.code === 'Tab') {
          e.preventDefault();
          if (this.activeModal === 'cargo') this.closeModal();
          else if (!this.activeModal) this.openCargoModal();
          return;
        }
        // 实时搜刮残骸中允许紧急疾驰 / 烟幕 / 抢修脱险
        if (this.activeModal === 'crate') {
          if (e.code === 'Space') { e.preventDefault(); this.world.triggerDash(); }
          if (e.code === 'KeyQ') { this.world.triggerSmokescreen(); }
          if (e.code === 'KeyF' && !e.repeat) { this.world.triggerRepair(); }
          return;
        }
        if (this.activeModal) return;

        // 战区实时切换 1~7 级火药弹药！
        if (/^Digit[1-7]$/.test(e.code) || /^[1-7]$/.test(e.key)) {
          const idx = Number(/^Digit[1-7]$/.test(e.code) ? e.code.slice(5) : e.key) - 1;
          const aid = G.AMMO_ORDER && G.AMMO_ORDER[idx];
          if (aid) {
            const res = this.world.selectAmmo(aid);
            if (res.ok) {
              this._lastAmmoSig = '';
              this._renderAmmoBar();
              if (!res.count) this.showToast('该弹药已耗尽', 'warn');
            }
          }
          return;
        }

        if (e.code === 'Space') { e.preventDefault(); this.world.triggerDash(); }
        if (e.code === 'KeyQ') { this.world.triggerSmokescreen(); }
        if (e.code === 'KeyE') { this.world.triggerMine(); }
        if (e.code === 'KeyF' && !e.repeat) { this.world.triggerRepair(); }
        if (e.code === 'KeyX' && !e.repeat && this.world.getCombinedEval().stats.sonarBoost) { this.world.triggerSonar(); }
        if (e.code === 'KeyT') { this.world.triggerExtraction(); }
        if (e.code === 'KeyG' || e.code === 'Enter') {
          const crate = this.world.getSearchableTarget();
          if (crate) { this.openCrateModal(crate); return; }
          const nearBuoy = this.world.buoys.find((b) => Math.hypot(this.world.player.x - b.x, this.world.player.y - b.y) <= b.radius + 35);
          if (nearBuoy) { this.world.triggerExtraction(); return; }
        }
      });

      window.addEventListener('keyup', (e) => {
        this.world.keys[e.code] = false;
      });

      canvas.addEventListener('mousemove', (e) => {
        const rect = canvas.getBoundingClientRect();
        this.world.mouse.x = e.clientX - rect.left;
        this.world.mouse.y = e.clientY - rect.top;
        this._syncMouseWorld();
      });

      canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !this.world.inGame || this.world.mode !== 'raid' || this.activeModal) return;
        this.sound.init();
        this.world.mouse.down = true;
        this._syncMouseWorld();
        this.world.firePlayerWeapons(this.world.mouse.worldX, this.world.mouse.worldY);
      });

      canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.world.inGame && this.world.mode === 'raid' && !this.activeModal) this.world.triggerDash();
      });

      window.addEventListener('mouseup', () => {
        this.world.mouse.down = false;
      });

      if ($('btn-dash')) $('btn-dash').onclick = () => this.world.triggerDash();
      if ($('btn-smoke')) $('btn-smoke').onclick = () => this.world.triggerSmokescreen();
      if ($('btn-mine')) $('btn-mine').onclick = () => this.world.triggerMine();
      if ($('btn-repair')) $('btn-repair').onclick = () => this.world.triggerRepair();
      if ($('btn-cargo')) $('btn-cargo').onclick = () => this.activeModal === 'cargo' ? this.closeModal() : this.openCargoModal();
      if ($('btn-mute')) $('btn-mute').onclick = () => {
        const m = this.sound.toggleMute();
        const ico = $('btn-mute').querySelector('.k-icon');
        if (ico) ico.textContent = m ? '🔇' : '🔊';
        if ($('harbor-mute')) $('harbor-mute').textContent = m ? '🔇' : '🔊';
      };
      if ($('btn-open-map')) $('btn-open-map').onclick = () => this.activeModal === 'map' ? this.closeModal() : this.openMapModal();
      if ($('btn-mini-mode')) $('btn-mini-mode').onclick = () => {
        this.renderer.minimapMode = this.renderer.minimapMode === 'radar' ? 'world' : 'radar';
        $('btn-mini-mode').textContent = this.renderer.minimapMode === 'radar' ? '雷达' : '全局';
      };
      if ($('btn-zoom')) $('btn-zoom').onclick = () => {
        this.world.toggleCameraZoom();

      };
      if ($('btn-context')) $('btn-context').onclick = () => {
        const crate = this.world.getSearchableTarget();
        if (crate) { this.openCrateModal(crate); return; }
        this.world.triggerExtraction();
      };
      if ($('modal-close')) $('modal-close').onclick = () => this.closeModal();

      const mm = $('minimap');
      if (mm) {
        mm.title = '左键点击海图设导航航标 · 右键清除';
        mm.style.cursor = 'pointer';
        mm.onclick = (e) => {
          const rect = mm.getBoundingClientRect();
          const rx = (e.clientX - rect.left) / rect.width;
          const ry = (e.clientY - rect.top) / rect.height;
          const isRadar = this.renderer && this.renderer.minimapMode === 'radar';
          const winW = isRadar ? 4400 : G.WORLD_W;
          const winH = isRadar ? 2900 : G.WORLD_H;
          const vx0 = isRadar ? Math.max(0, Math.min(G.WORLD_W - winW, this.world.player.x - winW / 2)) : 0;
          const vy0 = isRadar ? Math.max(0, Math.min(G.WORLD_H - winH, this.world.player.y - winH / 2)) : 0;
          this.world.setWaypoint(vx0 + rx * winW, vy0 + ry * winH);
        };
        mm.oncontextmenu = (e) => {
          e.preventDefault();
          this.world.setWaypoint(null);
        };
      }
    }

    // ==================== 专属母港大厅事件绑定与视图总控 ====================
    _bindHarborEvents() {
      const tabsEl = $('harbor-tabs');
      if (tabsEl && tabsEl.querySelectorAll) {
        tabsEl.querySelectorAll('.h-tab').forEach((btn) => {
          btn.onclick = () => {
            this.sound.init();
            this.selectedUid = null;
            this.harborTab = btn.dataset.htab || 'overview';
            this.syncModeUI();
          };
        });
      }
      if ($('btn-harbor-deploy')) {
        $('btn-harbor-deploy').onclick = () => {
          this.sound.init();
          const res = this.world.deployToSea();
          if (!res.ok) {
            this.showToast(res.msg, 'warn');
            this.harborTab = 'market';
            this.harborMarketSub = 'vouchers';
            this.syncModeUI();
            return;
          }
          this.harborTab = 'overview';
          this.selectedUid = null;
          this.syncModeUI();
          if (res.msg) this.showToast(res.msg, 'warn');
        };
      }
      if ($('harbor-mute')) {
        $('harbor-mute').onclick = () => {
          const m = this.sound.toggleMute();
          $('harbor-mute').textContent = m ? '🔇' : '🔊';
          if ($('btn-title-mute')) $('btn-title-mute').textContent = m ? '🔇 音效：关' : '🔊 音效：开';
        };
      }
      if ($('harbor-music')) {
        $('harbor-music').onclick = () => {
          this.sound.init();
          const on = this.sound.toggleMusic();
          $('harbor-music').textContent = on ? '🎵' : '🎵✕';
          this.showToast(on ? '🎵 航海背景配乐已开启' : '🎵 背景配乐已暂停（保留海浪与海战音效）');
        };
      }
      if ($('harbor-title')) {
        $('harbor-title').onclick = () => {
          this.world.saveGame();
          this.showTitleScreen();
        };
      }
      if ($('btn-title-mute')) {
        $('btn-title-mute').onclick = () => {
          this.sound.init();
          const m = this.sound.toggleMute();
          $('btn-title-mute').textContent = m ? '🔇 音效：关' : '🔊 音效：开';
          if ($('harbor-mute')) $('harbor-mute').textContent = m ? '🔇' : '🔊';
        };
      }
      if ($('btn-title-guide')) {
        $('btn-title-guide').onclick = () => {
          const pop = $('title-guide-pop');
          if (!pop) return;
          pop.style.display = pop.style.display === 'block' ? 'none' : 'block';
        };
      }
      if ($('harbor-reset')) {
        let armed = false;
        $('harbor-reset').onclick = () => {
          if (!G.canResetSave()) return;
          if (!armed) {
            armed = true;
            $('harbor-reset').textContent = '确认重置?';
            setTimeout(() => { armed = false; if ($('harbor-reset')) $('harbor-reset').textContent = '重置'; }, 3500);
            return;
          }
          armed = false;
          $('harbor-reset').textContent = '重置';
          this.world.resetNewGame();
          this.harborTab = 'overview';
          this.syncModeUI();
          this.showToast('已重置为初始母港存档', 'gold');
        };
      }
    }

    // ==================== 游戏开始界面（活态像素母港背景 + 开始/继续/重置） ====================
    showTitleScreen() {
      this._cancelItemDrag();
      if (this.activeModal) this.closeModal();
      this.world.net?.leave();
      this.world.mode = 'harbor';
      this.world.inGame = false;
      const hub = $('harbor-hub');
      const hud = $('hud');
      const ts = $('title-screen');
      if (hub) hub.style.display = 'none';
      if (hud) hud.style.display = 'none';
      if (ts) ts.style.display = 'flex';
      if ($('btn-title-mute')) $('btn-title-mute').textContent = this.sound.muted ? '🔇 音效：关' : '🔊 音效：开';

      const slot = $('title-body-slot');
      if (!slot) return;
      const sum = this.world.hasSave() && this.world.getSaveSummary ? this.world.getSaveSummary() : null;
      if (sum) {
        slot.innerHTML = `
          <div class="title-save-card">
            <div class="title-save-l">
              <img src="${sum.shipSprite}" alt="${sum.shipName}" />
              <div>
                <strong>${sum.shipName}</strong>
                <small>造船厂 ${sum.fleetCount} 艘 · 仓库 ${sum.stashCount} 件 · 撤离 ${sum.extractCount} 次</small>
              </div>
            </div>
            <div class="gold-pill">${G.goldHtml(sum.gold)}</div>
          </div>
          <div class="title-cta-stack" style="margin-top:12px;">
            <button class="title-cta-primary" id="btn-title-continue">⛵ 继续航程 · 进入母港</button>
            ${G.canResetSave() ? `<button class="px-btn" id="btn-title-new" style="width:100%;">↺ 清档重置 · 开启新航程</button>` : ''}
          </div>`;
        if ($('btn-title-continue')) $('btn-title-continue').onclick = () => this.enterHarborFromTitle(false);
        if ($('btn-title-new')) {
          let armed = false;
          $('btn-title-new').onclick = () => {
            if (!G.canResetSave()) return;
            if (!armed) {
              armed = true;
              $('btn-title-new').textContent = '⚠️ 再点一次确认清空旧档并重开！';
              $('btn-title-new').style.borderColor = '#ff6b6b';
              setTimeout(() => {
                armed = false;
                if ($('btn-title-new')) {
                  $('btn-title-new').textContent = '↺ 清档重置 · 开启新航程';
                  $('btn-title-new').style.borderColor = '';
                }
              }, 3500);
              return;
            }
            this.enterHarborFromTitle(true);
          };
        }
      } else {
        slot.innerHTML = `
          <div class="title-cta-stack">
            <button class="title-cta-primary" id="btn-title-start">⛵ 开始游戏 · 进入母港</button>
          </div>`;
        if ($('btn-title-start')) $('btn-title-start').onclick = () => this.enterHarborFromTitle(true);
      }
    }

    enterHarborFromTitle(startFresh = false) {
      if (startFresh && this.world.hasSave() && !G.canResetSave()) return;
      this.sound.init();
      this.sound.playHarborBell();
      if (startFresh) {
        this.world.resetNewGame();
      } else if (this.world.hasSave()) {
        this.world.loadGame();
      }
      this.world.mode = 'harbor';
      this.world.inGame = true;
      this.harborTab = 'overview';
      this.selectedUid = null;
      const ts = $('title-screen');
      if (ts) ts.style.display = 'none';
      this.syncModeUI();
    }

    _scopeEl(id) {
      const root = this.activeModal ? $('modal-body') : $('harbor-panel-body');
      if (root && root.querySelector) {
        const found = root.querySelector(`#${id}`);
        if (found && found.id === id) return found;
      }
      return $(id);
    }

    syncResetPermissionUI() {
      const reset = $('harbor-reset');
      if (!reset) return;
      const allowed = G.canResetSave();
      reset.style.display = allowed ? '' : 'none';
      reset.disabled = !allowed;
    }

    syncModeUI() {
      this._hideItemTooltip();
      this.syncResetPermissionUI();
      const hub = $('harbor-hub');
      const hud = $('hud');
      const ts = $('title-screen');
      const hBody = $('harbor-panel-body');
      if (!this.world.inGame) {
        if (hub) hub.style.display = 'none';
        if (hud) hud.style.display = 'none';
        if (hBody) hBody.innerHTML = '';
        if (ts) ts.style.display = 'flex';
        return;
      }
      if (ts) ts.style.display = 'none';
      if (this.world.mode === 'harbor') {
        if (hub) hub.style.display = 'flex';
        if (hud) hud.style.display = 'none';
        this.renderHarborUI();
      } else {
        if (hub) hub.style.display = 'none';
        if (hBody) hBody.innerHTML = '';
        if (hud) hud.style.display = 'block';
        this._lastAmmoSig = '';
        this._renderAmmoBar();
      }
    }

    syncCsPointsUI() {
      const w = this.world;
      const snap = this._csSyncSnap || { points: w.csPoints, unlimited: w.unlimitedCsPoints, gPoints: G.csPoints, gUnlimited: !!G.unlimitedCsPoints };
      if ((G.csPoints !== snap.gPoints || !!G.unlimitedCsPoints !== snap.gUnlimited)
        && w.csPoints === snap.points && !!w.unlimitedCsPoints === snap.unlimited) {
        w.csPoints = Math.max(0, Math.floor(Number(G.csPoints) || 0));
        w.unlimitedCsPoints = !!G.unlimitedCsPoints;
      } else {
        G.csPoints = w.csPoints;
        G.unlimitedCsPoints = !!w.unlimitedCsPoints;
      }
      this._csSyncSnap = { points: w.csPoints, unlimited: w.unlimitedCsPoints, gPoints: G.csPoints, gUnlimited: !!G.unlimitedCsPoints };
      const pill = $('harbor-cs-points');
      if (pill) {
        const txt = w.unlimitedCsPoints ? '🏆 无限积分' : `🏆 ${w.csPoints} 积分`;
        if (pill.textContent !== txt) pill.textContent = txt;
        pill.title = '与 CS 武器库与开箱中心实时同步';
      }
    }

    renderHarborUI() {
      this._hideItemTooltip();
      const w = this.world;
      if ($('harbor-gold')) $('harbor-gold').innerHTML = G.goldHtml(w.gold);
      this.syncCsPointsUI();
      const tabsEl = $('harbor-tabs');
      if (tabsEl && tabsEl.querySelectorAll) {
        tabsEl.querySelectorAll('.h-tab').forEach((b) => {
          b.classList.toggle('active', b.dataset.htab === this.harborTab);
        });
      }
      const drawer = $('harbor-drawer');
      const overviewBar = $('harbor-overview-bar');
      const hBody = $('harbor-panel-body');
      if (this.harborTab === 'overview') {
        if (drawer) drawer.style.display = 'none';
        if (hBody) hBody.innerHTML = '';
        if (overviewBar) overviewBar.style.display = 'flex';
        this.renderHarborOverview();
      } else {
        if (drawer) drawer.style.display = 'flex';
        if (overviewBar) overviewBar.style.display = 'none';
        if (this.harborTab === 'loadout') this.renderHarborLoadout();
        else if (this.harborTab === 'market') this.renderHarborMarket();
        else if (this.harborTab === 'facilities') this.renderHarborFacilities();
        else if (this.harborTab === 'ships') this.renderHarborShips();
      }
    }

    renderHarborOverview() {
      const w = this.world;
      const activeShip = w.getActiveShipInstance ? w.getActiveShipInstance() : null;
      const shipMeta = activeShip ? this.assets.getShipMeta(activeShip.shipId) : this.assets.getShipMeta(w.shipId);
      const rig = w.getEquippedRig ? w.getEquippedRig() : null;
      const pack = w.getEquippedPack();
      const wCount = w.getEquippedWeaponCount ? w.getEquippedWeaponCount() : 0;
      const ammoTotal = w.getAmmoCounts(false).total;
      const activeAmmo = w.getActiveAmmo();
      const needsVoucher = !activeShip || !rig || !pack || wCount <= 0 || ammoTotal <= 0;
      const fleetLen = (w.shipyardFleet || []).length;
      const fleetCap = w.getShipyardCapacity ? w.getShipyardCapacity() : 3;

      const card = $('harbor-ready-card');
      if (card) {
        const totalStash = w.getTotalStashItemCount ? w.getTotalStashItemCount() : w.stash.items.length;
        const floorCnt = (w.stashFloors || []).length || 4;
        const shipArmorTier = (shipMeta && (shipMeta.armorTier || shipMeta.tier)) || 1;
        const carriedKits = w.getCarriedRepairKits ? w.getCarriedRepairKits(false) : [];
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:14px;color:#ffe494;">当前出航整备</strong>
            <span style="font-size:11.5px;color:#94a3b8;">造船厂 ${fleetLen}/${fleetCap} 艘 · 仓库 ${totalStash} 件(${floorCnt}层)</span>
          </div>
          <div class="ready-grid">
            <div class="ready-kv ${activeShip ? '' : 'warn'}">
              <span>出航战船（等级/血/甲/速）</span>
              <b>${activeShip && shipMeta ? `[${shipArmorTier}级船] ${shipMeta.name} (${shipMeta.hp}血/${shipArmorTier}级甲${w.player.maxArmorHp}/${shipMeta.speed}速)` : '未指派战船！'}</b>
            </div>
            <div class="ready-kv ${rig ? '' : 'warn'}">
              <span>装备舱 · 武器库</span>
              <b>${rig ? `${rig.name} (${rig.cols}×${rig.rows} · ${wCount}炮)` : '未装备武装舱！'}</b>
            </div>
            <div class="ready-kv ${pack ? '' : 'warn'}">
              <span>货舱背包（沉船丢失）</span>
              <b>${pack ? `${pack.name} (${pack.cols}×${pack.rows})` : '未装备背包！'}</b>
            </div>
            <div class="ready-kv ${ammoTotal > 0 && carriedKits.length > 0 ? '' : 'warn'}">
              <span>随船火药 &amp; 维修包</span>
              <b>${ammoTotal > 0 ? `${ammoTotal}发 ${activeAmmo ? activeAmmo.short : ''}` : '火药为0!'} · ${carriedKits.length > 0 ? `${carriedKits.length}个修包` : '未带维修包!'}</b>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="btn-ov-loadout" class="px-btn sm">整备仓换装</button>
            <button id="btn-ov-ships" class="px-btn sm">造船厂(${fleetLen}/${fleetCap})</button>
            <button id="btn-ov-market" class="px-btn sm cyan">买舱 / 火药 / 维修包</button>
            ${needsVoucher ? `<button id="btn-ov-voucher" class="px-btn sm gold">🎟️ 制式卷整备</button>` : ''}
          </div>`;
        if ($('btn-ov-loadout')) $('btn-ov-loadout').onclick = () => { this.harborTab = 'loadout'; this.syncModeUI(); };
        if ($('btn-ov-ships')) $('btn-ov-ships').onclick = () => { this.harborTab = 'ships'; this.syncModeUI(); };
        if ($('btn-ov-market')) $('btn-ov-market').onclick = () => { this.harborTab = 'market'; this.harborMarketSub = !rig ? 'rigs' : (!pack ? 'packs' : 'ammo'); this.syncModeUI(); };
        if ($('btn-ov-voucher')) $('btn-ov-voucher').onclick = () => {
          this.harborTab = 'market';
          this.harborMarketSub = 'vouchers';
          this.syncModeUI();
        };
      }
      const depBtn = $('btn-harbor-deploy');
      if (depBtn) {
        const ready = !!activeShip && !!rig && !!pack;
        depBtn.disabled = !ready;
        depBtn.textContent = !activeShip ? '请先在造船厂选船' : (!rig ? '请先装备武装舱' : (!pack ? '请先装备货舱背包' : '⛵ 部署出航'));
      }
    }

    // ==================== 母港 TAB 1: 整备仓（左4层大仓库 × 右三角洲三联替换槽 + 武器库/货舱/保险箱！） ====================
    renderHarborLoadout() {
      this._cancelItemDrag();
      const body = $('harbor-panel-body');
      if (!body) return;
      const w = this.world;
      const activeShip = w.getActiveShipInstance ? w.getActiveShipInstance() : null;
      const shipMeta = activeShip ? this.assets.getShipMeta(activeShip.shipId) : null;
      const rig = w.getEquippedRig ? w.getEquippedRig() : null;
      const rigMeta = rig ? this.assets.getRigMeta(rig.id) : null;
      const pack = w.getEquippedPack();
      const packMeta = pack ? this.assets.getPackMeta(pack.id) : null;

      const stashFloors = w.stashFloors || [w.stash];
      const activeFl = w.activeStashFloor || 0;
      // 固定格距，切换任意装备舱/货舱/点击物品时界面格式绝不晃动变形！
      const stashCell = 38;
      const armCell = 40;
      const cargoCell = 40;
      const safeCell = 44;

      const stashPack = this._buildGridMarkup({
        grid: w.stash, boardId: 'stash-board', svgPreviewId: 'stash-preview-svg',
        extraClass: 'stash-board', cellPx: stashCell, includeTray: false,
      });
      const armPack = rig ? this._buildGridMarkup({
        grid: w.armory, boardId: 'armory-board', svgPreviewId: 'armory-preview-svg',
        extraClass: 'armory-board', cellPx: armCell, includeTray: false,
      }) : null;
      const cargoPack = pack ? this._buildGridMarkup({
        grid: w.cargo, boardId: 'cg-board', svgPreviewId: 'cg-preview-svg',
        cellPx: cargoCell, includeTray: false,
      }) : null;
      const safePack = this._buildGridMarkup({
        grid: w.safeBox, boardId: 'safe-board', svgPreviewId: 'safe-preview-svg',
        extraClass: 'safe-board', cellPx: safeCell, includeTray: false,
      });

      const stashFloorGoodsVal = w.stash.items.filter((i) => i.kind === 'good' && i.id !== 'good_chest' && i.id !== 'good_seawater_filter').reduce((s, i) => s + w.getHarborItemSellValue(i), 0);
      const stashAllGoodsVal = stashFloors.reduce((sum, fl) => sum + fl.items.filter((i) => i.kind === 'good' && i.id !== 'good_chest' && i.id !== 'good_seawater_filter').reduce((s, i) => s + w.getHarborItemSellValue(i), 0), 0);
      const cargoGoodsVal = w.cargo.items.filter((i) => i.kind === 'good' && i.id !== 'good_chest' && i.id !== 'good_seawater_filter').reduce((s, i) => s + w.getHarborItemSellValue(i), 0);
      const chestCount = w.countHarborChests ? w.countHarborChests() : 0;
      const totalStashCnt = w.getTotalStashItemCount ? w.getTotalStashItemCount() : w.stash.items.length;
      const ammoTotal = w.getAmmoCounts(false).total;

      const floorTabsHtml = stashFloors.map((fl, idx) =>
        `<button class="floor-tab ${idx === activeFl ? 'active' : ''}" data-stash-floor="${idx}" title="切换至仓库第 ${idx + 1} 层（也可直接将物品拖到楼层标签上跨层存放！）">${idx + 1}层 (${fl.items.length})</button>`
      ).join('');

      const fleet = w.shipyardFleet || [];
      const fleetCap = w.getShipyardCapacity ? w.getShipyardCapacity() : 3;
      const shipTier = shipMeta ? Math.round(shipMeta.armorTier || shipMeta.tier || 1) : 1;
      const shipArmorHp = w.player.maxArmorHp;
      const carriedKitCnt = w.getCarriedRepairKits ? w.getCarriedRepairKits(false).length : 0;
      const dockStripHtml = fleet.map((inst, idx) => {
        const sm = this.assets.getShipMeta(inst.shipId);
        if (!sm) return '';
        const st = Math.round(sm.armorTier || sm.tier || 1);
        const isAct = activeShip && activeShip.uid === inst.uid;
        return `
          <button class="dock-mini-chip ${isAct ? 'active' : ''}" data-dock-ship-uid="${inst.uid}" data-dock-ship-id="${inst.shipId}" title="点击或拖入左侧战船槽换船 · ${st}级船 · 血${sm.hp}/${st}级甲${G.ARMOR_MAX_BY_TIER[st]}/速${sm.speed}">
            <img src="${sm.dirs.e.file}" alt="${sm.name}" />
            <span>#${idx + 1} [${st}级] ${sm.name.slice(0, 5)}</span>
            ${this._tierPillHtml(inst.shipId)}
          </button>`;
      }).join('');

      body.innerHTML = `
        <div class="loadout-split">
          <div class="loadout-col">
            <div class="col-head">
              <span>母港大仓库 · 第 ${activeFl + 1}/${stashFloors.length} 层 (${w.stash.cols}×${w.stash.rows} · 共 ${totalStashCnt} 件)</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${chestCount > 0 ? `<button id="btn-open-all-chests" class="px-btn sm gold">🎁 开宝箱 (${chestCount})</button>` : ''}
                <button id="btn-stash-all" class="px-btn sm">战利品全入库</button>
                ${stashFloorGoodsVal > 0 ? `<button id="btn-sell-stash-goods" class="px-btn sm gold">卖本层 ${G.goldHtml(stashFloorGoodsVal, '+')}</button>` : ''}
                ${stashAllGoodsVal > stashFloorGoodsVal ? `<button id="btn-sell-all-stash-goods" class="px-btn sm gold">卖全库 ${G.goldHtml(stashAllGoodsVal, '+')}</button>` : ''}
              </div>
            </div>
            <div class="stash-floor-bar" id="stash-floor-bar">
              <div class="stash-floor-tabs">${floorTabsHtml}</div>
              <button id="btn-auto-stash" class="px-btn sm">整理本层</button>
            </div>
            <div style="display:flex;justify-content:center;">${stashPack.boardHtml}</div>
            <div class="sell-scale" id="sell-drop-zone">
              <div class="sell-scale-l">
                <span class="sell-scale-ico">⚖️</span>
                <div>
                  <strong id="sell-scale-title" data-default-text="拖入此处直接卖出变现">拖入此处直接卖出变现</strong>
                  <small id="sell-scale-sub" data-default-text="仓库内装备舱/货舱可直接拖到右侧替换槽换装；拖到 1~4 层标签可跨层存放">仓库内装备舱/货舱可直接拖到右侧替换槽换装；拖到 1~4 层标签可跨层存放</small>
                </div>
              </div>
              ${cargoGoodsVal > 0 ? `<button id="btn-sell-cargo-goods" class="px-btn sm gold">卖货舱 ${G.goldHtml(cargoGoodsVal, '+')}</button>` : ''}
            </div>
            <div class="sel-slot-fixed">${this._buildSelectedCardHtml('harbor')}</div>
          </div>

          <div class="loadout-col wood">
            <!-- 三角洲槽位 1：出航战船替换槽 + 造船厂停泊快换 -->
            <div class="delta-slot-row">
              <div class="eq-slot ${activeShip ? `tier-${shipTier}` : 'empty'}" id="slot-ship" title="战船出航槽：点击右侧泊位船只或拖入此槽更换战船">
                <div class="eq-slot-tag"><span>⚓ ${shipTier}级船</span>${activeShip ? this._tierPillHtml(activeShip.shipId) : ''}</div>
                ${activeShip && shipMeta
                  ? `<img src="${shipMeta.dirs.e.file}" alt="${shipMeta.name}" />
                     <div class="eq-slot-name">${shipMeta.name}</div>
                     <div class="eq-slot-sub">${shipTier}级甲(${shipArmorHp}) · ${shipMeta.speed}速</div>`
                  : `<span style="font-size:22px;opacity:0.5;">⛵</span><div class="eq-slot-name" style="color:#ff8e8b;">未指派战船</div><div class="eq-slot-sub">点右侧选船</div>`}
              </div>

              <div class="ship-stat-panel">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="font-size:12.5px;color:#ffe494;">造船厂泊位 (${fleet.length}/${fleetCap} 艘 · 火药 ${ammoTotal} 发 · 修包 ${carriedKitCnt} 个)</strong>
                  <div style="display:flex;gap:5px;">
                    <button id="btn-go-shipyard" class="px-btn sm cyan">造船厂</button>
                    ${(!activeShip || !rig || !pack || w.getEquippedWeaponCount() === 0 || ammoTotal <= 0) ? `<button id="btn-ld-voucher" class="px-btn sm gold">🎟️ 制式卷整备</button>` : ''}
                  </div>
                </div>
                <div class="ship-bars-3">
                  <div class="s-bar-kv">
                    <span>船体血量 <b>${shipMeta ? shipMeta.hp : 0}</b></span>
                    <div class="s-bar-track"><i style="width:${Math.min(100, Math.round(((shipMeta ? shipMeta.hp : 0) / 820) * 100))}%;background:#4ade80;"></i></div>
                  </div>
                  <div class="s-bar-kv">
                    <span>${shipTier}级护甲 <b>${shipArmorHp}</b></span>
                    <div class="s-bar-track"><i style="width:${Math.min(100, Math.round((shipArmorHp / G.ARMOR_MAX_BY_TIER[6]) * 100))}%;background:#38bdf8;"></i></div>
                  </div>
                  <div class="s-bar-kv">
                    <span>航行速度 <b>${shipMeta ? shipMeta.speed : 0}</b></span>
                    <div class="s-bar-track"><i style="width:${Math.min(100, Math.round(((shipMeta ? shipMeta.speed : 0) / 215) * 100))}%;background:#facc15;"></i></div>
                  </div>
                </div>
                <div class="dock-mini-strip" id="ship-dock-strip">
                  ${dockStripHtml || `<span style="font-size:11.5px;color:#ff8e8b;">造船厂已空！请前往「军需市集 → 制式卷」整备或购船</span>`}
                </div>
              </div>
            </div>

            <!-- 三角洲槽位 2：左置装备舱替换槽 + 右侧武器库/装备区 -->
            <div class="delta-slot-row">
              <div class="eq-slot ${rig ? `tier-${rig.tier}` : 'empty'}" id="slot-rig" title="${rig ? '可从左侧仓库拖入新装备舱直接更换，或拖回仓库卸下' : '从左侧仓库拖入装备舱至此槽，或在军需市集购买'}">
                <div class="eq-slot-tag"><span>⚔️ 装备舱</span>${rig ? this._tierPillHtml(rig.id) : ''}</div>
                ${rig && rigMeta
                  ? `<img src="${rigMeta.file}" alt="${rig.name}" />
                     <div class="eq-slot-name">${rig.name}</div>
                     <div class="eq-slot-sub">${rig.cols}×${rig.rows} (${rig.cols * rig.rows}格)</div>`
                  : `<span style="font-size:22px;opacity:0.45;">⚔️</span><div class="eq-slot-name" style="color:#ff8e8b;">空装备舱槽</div><div class="eq-slot-sub">拖入仓库装备舱</div>`}
              </div>

              <div>
                <div class="crate-section-hd">
                  <span style="color:#93c5fd;">⚔️ 武器库 / 装备区 (${rig ? `${w.armory.cols}×${w.armory.rows} · 装火炮/火药/技能模块 · 连携 ×${armPack.ev.links.length}` : '未装备武装舱'})</span>
                  <div style="display:flex;gap:5px;">
                    <button id="btn-go-rigs" class="px-btn sm">买装备舱</button>
                    ${rig ? `<button id="btn-auto-armory" class="px-btn sm">整理武器库</button>` : ''}
                  </div>
                </div>
                <div class="board-stage-arm">
                  ${armPack ? armPack.boardHtml : `<div class="empty-tip" style="padding:18px;border:1.5px dashed #f25f5c;border-radius:10px;width:100%;">请从左侧仓库拖入装备舱到「⚔️ 装备舱」槽位，或前往军需市集购买！</div>`}
                </div>
              </div>
            </div>

            <!-- 三角洲槽位 3：左置货舱替换槽 + 右侧货舱背包 -->
            <div class="delta-slot-row">
              <div class="eq-slot ${pack ? `tier-${pack.tier}` : 'empty'}" id="slot-pack" title="${pack ? '可从左侧仓库拖入新货舱背包直接更换，或拖回仓库卸下' : '从左侧仓库拖入货舱背包至此槽，或在军需市集购买'}">
                <div class="eq-slot-tag"><span>🎒 货舱槽</span>${pack ? this._tierPillHtml(pack.id) : ''}</div>
                ${pack && packMeta
                  ? `<img src="${packMeta.file}" alt="${pack.name}" />
                     <div class="eq-slot-name">${pack.name}</div>
                     <div class="eq-slot-sub">${pack.cols}×${pack.rows} (${pack.cols * pack.rows}格)</div>`
                  : `<span style="font-size:22px;opacity:0.45;">🎒</span><div class="eq-slot-name" style="color:#ff8e8b;">空货舱槽</div><div class="eq-slot-sub">拖入仓库货舱</div>`}
              </div>

              <div>
                <div class="crate-section-hd">
                  <span style="color:#ffe494;">🎒 货舱背包 (${pack ? `${pack.cols}×${pack.rows} · 装战利品/维修包/备用弹药` : '未装备货舱'})</span>
                  <div style="display:flex;gap:5px;">
                    <button id="btn-go-packs" class="px-btn sm">买货舱</button>
                    ${pack ? `<button id="btn-auto-cargo" class="px-btn sm">整理货舱</button>` : ''}
                  </div>
                </div>
                <div class="board-stage-cargo">
                  ${cargoPack ? cargoPack.boardHtml : `<div class="empty-tip" style="padding:18px;border:1.5px dashed #f25f5c;border-radius:10px;width:100%;">请从左侧仓库拖入货舱背包到「🎒 货舱槽」，或点击「买货舱」、前往「制式卷」整备！</div>`}
                </div>
              </div>
            </div>

            <div class="safe-panel" style="width:100%;">
              <div style="width:100%;display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                <strong style="color:#ff808e;">🔐 秘密保险箱 (${w.safeBox.cols}×${w.safeBox.rows} · 沉船 100% 不掉)</strong>
                <span style="color:#94a3b8;font-size:11px;">可锁海洋之泪、大红或高阶红火药</span>
              </div>
              ${safePack.boardHtml}
            </div>
          </div>
        </div>`;

      this._bindGridEvents({ boardId: 'stash-board', grid: w.stash, cellPx: stashCell, sourceKey: 'stash', portId: 'harbor' });
      if (rig) this._bindGridEvents({ boardId: 'armory-board', grid: w.armory, cellPx: armCell, sourceKey: 'armory', portId: 'harbor' });
      if (pack) this._bindGridEvents({ boardId: 'cg-board', grid: w.cargo, cellPx: cargoCell, sourceKey: 'hold', portId: 'harbor' });
      this._bindGridEvents({ boardId: 'safe-board', grid: w.safeBox, cellPx: safeCell, sourceKey: 'safe', portId: 'harbor' });
      this._bindSelectedCardButtons('harbor');

      // 绑定左置替换槽的拖出卸下与造船厂快换点击/拖拽
      const slotRigEl = $('slot-rig');
      if (slotRigEl && rig) {
        slotRigEl.onmousedown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          this._beginItemDrag({
            source: 'slot_rig', itemId: rig.id, uid: null,
            baseW: 2, baseH: 2, rotated: false, originEl: slotRigEl, portId: 'harbor', cellPx: stashCell,
          }, e);
        };
      }
      const slotPackEl = $('slot-pack');
      if (slotPackEl && pack) {
        slotPackEl.onmousedown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          this._beginItemDrag({
            source: 'slot_pack', itemId: pack.id, uid: null,
            baseW: 2, baseH: 2, rotated: false, originEl: slotPackEl, portId: 'harbor', cellPx: stashCell,
          }, e);
        };
      }
      const dockStrip = $('ship-dock-strip');
      if (dockStrip && dockStrip.querySelectorAll) {
        dockStrip.querySelectorAll('[data-dock-ship-uid]').forEach((btn) => {
          const sUid = btn.dataset.dockShipUid;
          const sId = btn.dataset.dockShipId;
          btn.onmousedown = (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            this._beginItemDrag({
              source: 'dock_ship', itemId: sId, shipUid: sUid, uid: null,
              baseW: 2, baseH: 1, rotated: false, originEl: btn, portId: 'harbor', cellPx: 44,
            }, e);
          };
          btn.onclick = () => {
            if (Date.now() < this._suppressClickUntil) return;
            const res = w.selectDockedShip(sUid);
            this.showToast(res.msg, res.ok ? 'gold' : 'warn');
            this.renderHarborUI();
          };
        });
      }

      const floorBar = $('stash-floor-bar');
      if (floorBar && floorBar.querySelectorAll) {
        floorBar.querySelectorAll('[data-stash-floor]').forEach((b) => {
          b.onclick = () => {
            w.setStashFloor(Number(b.dataset.stashFloor));
            this.selectedUid = null;
            this.sound.playSnap(false);
            this.renderHarborLoadout();
          };
        });
      }
      if ($('btn-open-all-chests')) $('btn-open-all-chests').onclick = () => {
        const res = w.openAllHarborChests();
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        if (res.ok && res.bestBonus && res.bestTier && res.bestTier.id >= 5) {
          this._showDeltaRevealBanner(res.bestBonus, res.bestTier);
        }
        this.renderHarborUI();
      };
      if ($('btn-auto-stash')) $('btn-auto-stash').onclick = () => {
        w.stash.smartAutoPack(); w._recalcPlayerStats(false); this.sound.playSnap(true); this.renderHarborLoadout();
      };
      if ($('btn-stash-all')) $('btn-stash-all').onclick = () => {
        const res = w.stashAllRaidLoot();
        this.showToast(res.msg, res.ok ? 'gold' : 'info');
        this.renderHarborUI();
      };
      if ($('btn-sell-stash-goods')) $('btn-sell-stash-goods').onclick = () => {
        const res = w.sellAllHarborGoods('stash');
        this.showToast(res.msg, res.ok ? 'gold' : 'info');
        this.renderHarborUI();
      };
      if ($('btn-sell-all-stash-goods')) $('btn-sell-all-stash-goods').onclick = () => {
        const res = w.sellAllHarborGoods('stash_all');
        this.showToast(res.msg, res.ok ? 'gold' : 'info');
        this.renderHarborUI();
      };
      if ($('btn-sell-cargo-goods')) $('btn-sell-cargo-goods').onclick = () => {
        const res = w.sellAllHarborGoods('cargo');
        this.showToast(res.msg, res.ok ? 'gold' : 'info');
        this.renderHarborUI();
      };
      if ($('btn-go-shipyard')) $('btn-go-shipyard').onclick = () => { this.harborTab = 'ships'; this.syncModeUI(); };
      if ($('btn-go-rigs')) $('btn-go-rigs').onclick = () => { this.harborTab = 'market'; this.harborMarketSub = 'rigs'; this.syncModeUI(); };
      if ($('btn-go-packs')) $('btn-go-packs').onclick = () => { this.harborTab = 'market'; this.harborMarketSub = 'packs'; this.syncModeUI(); };
      if ($('btn-ld-voucher')) $('btn-ld-voucher').onclick = () => {
        this.harborTab = 'market';
        this.harborMarketSub = 'vouchers';
        this.syncModeUI();
      };
      if ($('btn-auto-armory')) $('btn-auto-armory').onclick = () => {
        w.armory.smartAutoPack(); w._recalcPlayerStats(false); this.sound.playSnap(true); this.renderHarborLoadout();
      };
      if ($('btn-auto-cargo')) $('btn-auto-cargo').onclick = () => {
        w.cargo.smartAutoPack(); w._recalcPlayerStats(false); this.sound.playSnap(true); this.renderHarborLoadout();
      };
    }

    // ==================== 母港 TAB 2: 军需市集（6档装备舱 / 6档货舱背包 / 7级火药 / 火炮配件 / 变现回收） ====================
    _craftOnlyCard(meta, data) {
      return `<div class="m-item-card tier-${data.rainbow ? 7 : this._itemTierNum(meta.id)} ${data.rainbow ? 'tier-7' : 'laser-card'}" data-tip-item="${meta.id}">
        ${this._tipBadgeHtml(meta.id)}
        <div class="m-item-top"><img src="${meta.file}" alt="${meta.name}" />
          <div><strong>${meta.name} ${this._tierPillHtml(meta.id)}</strong>
          <small>🔒 庇护所限定${data.rainbow ? '制造' : '红武'} · 需军需工坊 Lv.${data.reqWorkshopLv}</small></div>
        </div>
        <div class="m-item-desc">${data.desc}</div>
        <button class="px-btn sm cyan" data-go-workshop="${meta.id}">前往庇护所制造</button>
      </div>`;
    }

    _bindWorkshopLinks(body) {
      body.querySelectorAll('[data-go-workshop]').forEach(button => {
        button.onclick = () => {
          if (this.world.mode === 'harbor') {
            this.harborTab = 'facilities';
            this.syncModeUI();
          } else {
            this.portTab = 'hideout';
            this.renderPortModal();
          }
          body.querySelector('.workshop-grid')?.scrollIntoView?.({ block: 'nearest' });
        };
      });
    }

    renderHarborMarket() {
      this._hideItemTooltip();
      const body = $('harbor-panel-body');
      if (!body) return;
      const w = this.world;
      const sub = this.harborMarketSub || 'rigs';

      const subs = [
        ['vouchers', '🎟️ 制式卷'],
        ['rigs', '装备舱 (6档)'],
        ['packs', '货舱背包 (6档)'],
        ['ammo', '1~7级火药'],
        ['kits', '维修包 (4阶)'],
        ['weapons', '火炮与配件'],
        ['sell', '战利品变现'],
      ];
      const subHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <div class="harbor-subtabs" style="margin-bottom:0;">
            ${subs.map(([k, lbl]) => `<button class="sub-pill ${sub === k ? 'active' : ''}" data-msub="${k}">${lbl}</button>`).join('')}
          </div>
        </div>`;

      let contentHtml = '';
      if (sub === 'vouchers') {
        const itemChip = (id, text) => {
          const meta = this.assets.getItemMeta(id);
          const tierColor = G.getItemTier(id)?.color || '#cbd5e1';
          return `<div class="voucher-item-chip" data-tip-item="${id}" style="display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;background:rgba(10,20,29,0.78);border:1px solid rgba(184,135,59,0.28);border-left:3px solid ${tierColor};font-size:11px;color:#dbeafe;">
            ${meta && meta.file ? `<img src="${meta.file}" alt="${text}" style="width:22px;height:22px;image-rendering:pixelated;object-fit:contain;" />` : ''}
            <span>${text}</span>
            ${this._tipBadgeHtml(id, true)}
          </div>`;
        };
        contentHtml = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 14px;margin-bottom:12px;border-radius:10px;background:linear-gradient(90deg,rgba(14,116,144,0.22),rgba(15,23,40,0.9));border:1.5px solid rgba(56,189,248,0.45);">
            <strong style="color:#7dd3fc;font-size:13.5px;">🏆 当前 CS 积分：${w.unlimitedCsPoints ? '无限积分' : w.csPoints}（与聊天室 CS 开箱积分 100% 实时同步）</strong>
          </div>
          <div class="market-grid-3">${(G.LOADOUT_VOUCHERS || []).map((v) => {
            const sm = this.assets.getShipMeta(v.shipId);
            const rg = (G.ARMORY_RIGS || []).find((r) => r.id === v.rigId);
            const pk = (G.CARGO_PACKS || []).find((p) => p.id === v.packId);
            const rgMeta = this.assets.getRigMeta(v.rigId);
            const pkMeta = this.assets.getPackMeta(v.packId);
            const icons = [
              `<div style="display:flex;align-items:center;gap:5px;padding:4px 6px;border-radius:6px;background:rgba(15,23,40,0.65);font-size:11px;color:#fff;"><img src="${rgMeta.file}" alt="${rg.name}" style="width:22px;height:22px;image-rendering:pixelated;object-fit:contain;" /><span>装备舱 ${rg.cols}×${rg.rows}</span></div>`,
              `<div style="display:flex;align-items:center;gap:5px;padding:4px 6px;border-radius:6px;background:rgba(15,23,40,0.65);font-size:11px;color:#fff;"><img src="${pkMeta.file}" alt="${pk.name}" style="width:22px;height:22px;image-rendering:pixelated;object-fit:contain;" /><span>背包 ${pk.cols}×${pk.rows}</span></div>`,
              ...v.armoryModules.map((id) => itemChip(id, this.assets.getItemMeta(id)?.name || id)),
              itemChip(v.armoryAmmo.id, `${G.AMMO_TYPES[v.armoryAmmo.id].short}×${v.armoryAmmo.qty}（武器库）`),
              ...(v.cargoAmmo ? [itemChip(v.cargoAmmo.id, `${G.AMMO_TYPES[v.cargoAmmo.id].short}×${v.cargoAmmo.qty}（背包）`)] : []),
              ...(v.cargoKits || []).map((k) => itemChip(k.id, `${G.REPAIR_KITS[k.id].short}×${k.qty}（背包）`)),
            ].join('');
            const tierIcon = v.tier === 1 ? '⚪' : (v.tier === 2 ? '🟢' : '🔵');
            const cur = w.shipId === v.shipId && w.equippedRigId === v.rigId && w.equippedPackId === v.packId;
            return `
              <div class="m-item-card ${cur ? 'active-eq' : ''}" style="border-top:3px solid ${v.color};">
                <div>
                  <div style="height:4px;border-radius:99px;background:${v.color};margin:-4px -4px 10px -4px;"></div>
                  <div class="m-item-top">
                    <img src="${sm.file}" alt="${sm.name}" style="width:56px;height:48px;" />
                    <div>
                      <strong style="color:${v.color};font-size:15px;">${tierIcon} ${v.name}</strong>
                      <small>${v.subtitle} · <b style="color:${v.color};">${v.costPoints} 积分</b></small>
                    </div>
                  </div>
                  <div style="margin-top:8px;font-size:12px;color:#e2e8f0;">旗舰：<b>${sm.name}</b>（${sm.tier || v.tier} 级船）</div>
                  <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">${icons}</div>
                  <div class="m-item-desc" style="margin-top:8px;">${v.desc}<br>旧装备 100% 自动转存 4 层母港仓库，绝不丢弃。</div>
                </div>
                <div class="m-item-foot">
                  <b style="color:${v.color};font-size:13px;">${v.costPoints} CS 积分</b>
                  <button class="px-btn sm gold" data-buy-voucher="${v.tier}" ${this._voucherRedeeming ? 'disabled' : ''}>${this._voucherRedeeming ? '⏳ 兑换处理中…' : `🎟️ 消耗 ${v.costPoints} 积分兑换`}</button>
                </div>
              </div>`;
          }).join('')}</div>`;
      } else if (sub === 'rigs') {
        contentHtml = `<div class="market-grid-3">${(G.ARMORY_RIGS || []).map((rg) => {
          const meta = this.assets.getRigMeta(rg.id);
          const isCur = w.equippedRigId === rg.id;
          const lock = w.getMarketUnlockState ? w.getMarketUnlockState(rg.id) : { unlocked: true };
          const canBuy = lock.unlocked && w.gold >= rg.price;
          return `
            <div class="m-item-card tier-${this._itemTierNum(rg.id)} ${isCur ? 'active-eq' : ''}" data-tip-item="${rg.id}" data-tip-w="${rg.cols}×${rg.rows} 装备格" style="${lock.unlocked ? '' : 'opacity:0.62;'}">
              <div class="m-item-top">
                <img src="${meta.file}" alt="${rg.name}" />
                <div>
                  <strong>${rg.name} ${this._tierPillHtml(rg.id)}</strong>
                  <small>装备区 ${rg.cols}×${rg.rows} = ${rg.cols * rg.rows} 格</small>
                </div>
              </div>
              <div class="m-item-desc">${rg.desc}</div>
              <div class="m-item-foot">
                <b style="color:#ffe494;font-size:14px;">${G.goldHtml(rg.price)}</b>
                ${!lock.unlocked
                  ? `<span class="tag" title="${lock.reason}">🔒 军械船坞 Lv.${lock.reqLv}</span>`
                  : `<div style="display:flex;gap:5px;">
                      <button class="px-btn sm ${canBuy ? '' : 'disabled'}" data-buy-rig-stash="${rg.id}" ${canBuy ? '' : 'disabled'}>存仓库</button>
                      ${isCur
                        ? `<span class="cur-badge">已装备</span>`
                        : `<button class="px-btn sm ${canBuy ? 'gold' : 'disabled'}" data-buy-rig="${rg.id}" ${canBuy ? '' : 'disabled'}>购置装备</button>`}
                    </div>`}
              </div>
            </div>`;
        }).join('')}</div>`;
      } else if (sub === 'packs') {
        contentHtml = `<div class="market-grid-3">${(G.CARGO_PACKS || []).map((pk) => {
          const meta = this.assets.getPackMeta(pk.id);
          const isCur = w.equippedPackId === pk.id;
          const lock = w.getMarketUnlockState ? w.getMarketUnlockState(pk.id) : { unlocked: true };
          const canBuy = lock.unlocked && w.gold >= pk.price;
          return `
            <div class="m-item-card tier-${this._itemTierNum(pk.id)} ${isCur ? 'active-eq' : ''}" data-tip-item="${pk.id}" data-tip-w="${pk.cols}×${pk.rows} 货舱格" style="${lock.unlocked ? '' : 'opacity:0.62;'}">
              <div class="m-item-top">
                <img src="${meta.file}" alt="${pk.name}" />
                <div>
                  <strong>${pk.name} ${this._tierPillHtml(pk.id)}</strong>
                  <small>货舱 ${pk.cols}×${pk.rows} = ${pk.cols * pk.rows} 格</small>
                </div>
              </div>
              <div class="m-item-desc">${pk.desc}</div>
              <div class="m-item-foot">
                <b style="color:#ffe494;font-size:14px;">${G.goldHtml(pk.price)}</b>
                ${!lock.unlocked
                  ? `<span class="tag" title="${lock.reason}">🔒 军械船坞 Lv.${lock.reqLv}</span>`
                  : `<div style="display:flex;gap:5px;">
                      <button class="px-btn sm ${canBuy ? '' : 'disabled'}" data-buy-pack-stash="${pk.id}" ${canBuy ? '' : 'disabled'}>存仓库</button>
                      ${isCur
                        ? `<span class="cur-badge">已装备</span>`
                        : `<button class="px-btn sm ${canBuy ? 'gold' : 'disabled'}" data-buy-pack="${pk.id}" ${canBuy ? '' : 'disabled'}>购置装备</button>`}
                    </div>`}
              </div>
            </div>`;
        }).join('')}</div>`;
      } else if (sub === 'ammo') {
        const counts = w.getAmmoCounts(true);
        const raidCounts = w.getAmmoCounts(false);
        contentHtml = `<div class="market-grid-3">${(G.AMMO_ORDER || []).map((aid) => {
          const ad = G.AMMO_TYPES[aid];
          const meta = this.assets.getAmmoMeta(aid);
          if (ad.craftOnly) return this._craftOnlyCard(meta, ad);
          const lock = w.getMarketUnlockState ? w.getMarketUnlockState(aid) : { unlocked: true };
          const canBuy = lock.unlocked && w.gold >= ad.packPrice;
          return `
            <div class="m-item-card tier-${this._itemTierNum(aid)}" data-tip-item="${aid}" style="${lock.unlocked ? '' : 'opacity:0.62;'}">
              ${this._tipBadgeHtml(aid)}
              <div class="m-item-top">
                <img src="${meta.file}" alt="${ad.name}" />
                <div>
                  <strong>${ad.name} ${this._tierPillHtml(aid)}</strong>
                  <small>${ad.penTier || ad.tier}级穿甲 · 伤害 ${Math.round(ad.dmgMult * 100)}%${ad.burn ? ' · 灼烧' : ''}</small>
                </div>
              </div>
              <div class="m-item-desc">${ad.desc}<br>单发 <b style="color:${ad.color};">${G.goldHtml(ad.unitPrice)}</b> · 每箱 <b>${ad.packQty} 发</b> · 随船 ${raidCounts[aid] || 0} / 总库存 ${counts[aid] || 0}</div>
              <div class="m-item-foot">
                <b style="color:#ffe494;font-size:14px;">${G.goldHtml(ad.packPrice)} / 箱</b>
                ${lock.unlocked
                  ? `<button class="px-btn sm ${canBuy ? 'cyan' : 'disabled'}" data-buy-ammo="${aid}" ${canBuy ? '' : 'disabled'}>+ 买 ${ad.packQty} 发入装备区</button>`
                  : `<span class="tag" title="${lock.reason}">🔒 军械船坞 Lv.${lock.reqLv}</span>`}
              </div>
            </div>`;
        }).join('')}</div>`;
      } else if (sub === 'kits') {
        const carriedKits = w.getCarriedRepairKits ? w.getCarriedRepairKits(false) : [];
        const allKits = w.getCarriedRepairKits ? w.getCarriedRepairKits(true) : [];
        contentHtml = `<div class="market-grid-3">${(G.REPAIR_KIT_ORDER || []).map((kid) => {
          const kt = G.REPAIR_KITS[kid];
          const meta = this.assets.getRepairKitMeta ? this.assets.getRepairKitMeta(kid) : this.assets.getItemMeta(kid);
          const lock = w.getMarketUnlockState ? w.getMarketUnlockState(kid) : { unlocked: true };
          const canBuy = lock.unlocked && w.gold >= kt.price;
          const raidCnt = carriedKits.filter((e) => e.item.id === kid).length;
          const totalCnt = allKits.filter((e) => e.item.id === kid).length;
          const cureTxt = kt.cureSlow ? ' · 灭火+解减速' : (kt.cureBurn ? ' · 熄灭灼烧' : '');
          return `
            <div class="m-item-card tier-${this._itemTierNum(kid)}" data-tip-item="${kid}" style="${lock.unlocked ? '' : 'opacity:0.62;'}">
              ${this._tipBadgeHtml(kid)}
              <div class="m-item-top">
                <img src="${meta.file}" alt="${kt.name}" />
                <div>
                  <strong>${kt.name} ${this._tierPillHtml(kid)}</strong>
                  <small>耐久 ${kt.maxHp} · 修血 / 修甲 ${kt.healPerSec} HP/s${cureTxt}</small>
                </div>
              </div>
              <div class="m-item-desc">${kt.desc}<br>占地 <b>${kt.size[0]}×${kt.size[1]} 格</b> · 随船 ${raidCnt} 个 / 总库存 ${totalCnt} 个</div>
              <div class="m-item-foot">
                <b style="color:#ffe494;font-size:14px;">${G.goldHtml(kt.price)}</b>
                ${!lock.unlocked
                  ? `<span class="tag" title="${lock.reason}">🔒 军械船坞 Lv.${lock.reqLv}</span>`
                  : `<div style="display:flex;gap:5px;">
                      <button class="px-btn sm ${canBuy ? '' : 'disabled'}" data-buy-kit-stash="${kid}" ${canBuy ? '' : 'disabled'}>存仓库</button>
                      <button class="px-btn sm ${canBuy ? 'gold' : 'disabled'}" data-buy-kit="${kid}" ${canBuy ? '' : 'disabled'}>购入带船</button>
                    </div>`}
              </div>
            </div>`;
        }).join('')}</div>`;
      } else if (sub === 'weapons') {
        const mods = [...this.assets.manifest.modules].sort((a, b) => {
          const ta = G.MODULES_DATA[a.id]?.tier || 1, tb = G.MODULES_DATA[b.id]?.tier || 1;
          if (ta !== tb) return ta - tb;
          return (G.MODULES_DATA[a.id]?.price || 0) - (G.MODULES_DATA[b.id]?.price || 0);
        });
        contentHtml = `<div class="market-grid-3">${mods.map((m) => {
          const md = G.MODULES_DATA[m.id];
          if (md.craftOnly) return this._craftOnlyCard(m, md);
          const lock = w.getMarketUnlockState ? w.getMarketUnlockState(m.id) : { unlocked: true };
          const canBuy = lock.unlocked && w.gold >= md.price;
          const statTxt = md.kind === 'weapon'
            ? `伤害 ${md.dmg}${md.count > 1 ? `×${md.count}` : ''} · 冷却 ${md.cd}s · 射程 ${md.range} · 占 ${m.size[0]}×${m.size[1]}`
            : `战斗配件 · 占 ${m.size[0]}×${m.size[1]}`;
          return `
            <div class="m-item-card tier-${this._itemTierNum(m.id)}" data-tip-item="${m.id}" style="${lock.unlocked ? '' : 'opacity:0.62;'}">
              ${this._tipBadgeHtml(m.id)}
              <div class="m-item-top">
                <img src="${m.file}" alt="${m.name}" />
                <div>
                  <strong>${m.name} ${this._tierPillHtml(m.id)}</strong>
                  <small>${statTxt}</small>
                </div>
              </div>
              <div class="m-item-desc">${md.desc}</div>
              <div class="m-item-foot">
                <b style="color:#ffe494;font-size:14px;">${G.goldHtml(md.price)}</b>
                ${lock.unlocked
                  ? `<button class="px-btn sm ${canBuy ? 'gold' : 'disabled'}" data-buy-mod="${m.id}" ${canBuy ? '' : 'disabled'}>购入武器库</button>`
                  : `<span class="tag" title="${lock.reason}">🔒 军械船坞 Lv.${lock.reqLv}</span>`}
              </div>
            </div>`;
        }).join('')}</div>`;
      } else {
        const ev = w.getCombinedEval();
        const rows = [];
        const sources = [['cargo', '货舱'], ['safe', '保险箱']];
        (w.stashFloors || []).forEach((_, idx) => sources.push([`stash_${idx}`, `母港仓库 ${idx + 1}层`]));
        for (const [key, label] of sources) {
          const gr = w.getGridByKey(key);
          if (!gr) continue;
          for (const it of gr.items) {
            if (it.kind !== 'good') continue;
            const meta = this.assets.getItemMeta(it.id);
            const val = w.getHarborItemSellValue(it, ev);
            rows.push({ key, label, it, meta, val });
          }
        }
        const totalSell = rows.reduce((s, r) => s + r.val, 0);
        contentHtml = rows.length === 0
          ? `<div class="empty-tip">暂无可回收战利品。部署出航搜刮敌船残骸带回母港即可高价变现！</div>`
          : `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span style="font-size:13px;color:#b7c4d8;">共 ${rows.length} 件战利品 · 总估值 <b style="color:#ffe494;">${G.goldHtml(totalSell)}</b></span>
              <button id="btn-mk-sell-all" class="px-btn sm gold">一键全部变现 (${G.goldHtml(totalSell, '+')})</button>
            </div>
            <div class="market-grid-3">${rows.map((r) => `
              <div class="m-item-card">
                <div class="m-item-top">
                  <img src="${r.meta.file}" alt="${r.meta.name}" />
                  <div>
                    <strong>${r.meta.name} ${this._tierPillHtml(r.it.id)}</strong>
                    <small>${r.label} · ${r.it.w}×${r.it.h}格</small>
                  </div>
                </div>
                <div class="m-item-foot">
                  <b style="color:#4ade80;font-size:14px;">${G.goldHtml(r.val, '+')}</b>
                  <div style="display:flex;gap:5px;">
                    ${r.it.id === 'good_chest' ? `<button class="px-btn sm cyan" data-open-chest-grid="${r.key}" data-open-chest-uid="${r.it.uid}">🎁 开箱</button>` : ''}
                    <button class="px-btn sm gold" data-sell-grid="${r.key}" data-sell-uid="${r.it.uid}">卖出</button>
                  </div>
                </div>
              </div>`).join('')}</div>`;
      }

      body.innerHTML = subHtml + contentHtml;
      this._bindWorkshopLinks(body);
      body.querySelectorAll('[data-msub]').forEach((b) => {
        b.onclick = () => { this.harborMarketSub = b.dataset.msub; this.renderHarborMarket(); };
      });
      body.querySelectorAll('[data-buy-voucher]').forEach((b) => {
        b.onclick = async () => {
          if (this._voucherRedeeming) return;
          const tier = Number(b.dataset.buyVoucher);
          this._voucherRedeeming = tier;
          this.renderHarborMarket();
          try {
            const res = await w.buyVoucher(tier);
            this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          } finally {
            this._voucherRedeeming = false;
            this.syncCsPointsUI();
            if (this.harborTab === 'market' && this.harborMarketSub === 'vouchers') this.renderHarborMarket();
            else this.renderHarborUI();
          }
        };
      });
      body.querySelectorAll('[data-buy-rig]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyRig(b.dataset.buyRig, false);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-rig-stash]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyRig(b.dataset.buyRigStash, true);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-pack]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyPack(b.dataset.buyPack, false);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-pack-stash]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyPack(b.dataset.buyPackStash, true);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-ammo]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyAmmo(b.dataset.buyAmmo);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-kit]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyRepairKit(b.dataset.buyKit, false);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-kit-stash]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyRepairKit(b.dataset.buyKitStash, true);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-buy-mod]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyHarborModule(b.dataset.buyMod);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-open-chest-uid]').forEach((b) => {
        b.onclick = () => {
          const res = w.openTreasureChest(b.dataset.openChestGrid, Number(b.dataset.openChestUid));
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          if (res.ok && res.bonusItem && res.bonusTier && res.bonusTier.id >= 5) {
            this._showDeltaRevealBanner(res.bonusItem, res.bonusTier);
          }
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-sell-uid]').forEach((b) => {
        b.onclick = () => {
          const res = w.sellHarborItem(b.dataset.sellGrid, Number(b.dataset.sellUid));
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      if ($('btn-mk-sell-all')) $('btn-mk-sell-all').onclick = () => {
        let sum = 0;
        for (const k of ['cargo', 'safe', 'stash_all']) {
          const r = w.sellAllHarborGoods(k);
          if (r.ok) sum += r.total;
        }
        this.showToast(sum > 0 ? `全部战利品已变现 +${G.formatGold(sum)}！` : '暂无可卖出货物', 'gold');
        this.renderHarborUI();
      };
    }

    // ==================== 母港 TAB 3: 港口设施（极简 5 项永久基建 + 4 项军需自造） ====================
    renderHarborFacilities() {
      const body = $('harbor-panel-body');
      this._renderFacilities(body, () => this.renderHarborUI());
    }

    _renderFacilities(body, refresh) {
      if (!body) return;
      const w = this.world;
      const hb = w.getHideoutBonuses();
      const have = w.countHarborItem('good_seawater_filter');
      const filterIcon = this.assets.getGoodMeta('good_seawater_filter').file;
      const facCards = (G.HARBOR_FACILITIES || []).map((f) => {
        const lv = Number(w.hideout[f.id]) || 0;
        const maxLv = f.levels.length;
        const curTier = lv > 0 ? f.levels[lv - 1] : null;
        const nextTier = lv < maxLv ? f.levels[lv] : null;
        const pips = Array.from({ length: maxLv }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
        const reqItem = nextTier?.reqItem || null;
        const reqQty = nextTier?.reqQty || (reqItem ? 1 : 0);
        const haveMat = reqItem ? w.countHarborItem(reqItem) : 0;
        const enough = haveMat >= reqQty;
        const canUp = nextTier && w.gold >= nextTier.cost && enough;
        const meta = reqItem && this.assets.getItemMeta(reqItem);
        const tier = reqItem && G.getItemTier(reqItem);
        const curText = curTier
          ? curTier.label
          : (f.id === 'safe_box'
            ? '2×1（2格）基础保险箱'
            : (f.id === 'shipyard_dock' ? '3 个造船厂泊位（白/绿/蓝船开放建造）' : 'Lv.0 尚未扩建'));
        return `
          <div class="fac-card ${!nextTier ? 'maxed' : ''}" style="border-top-color:${f.color};">
            <div class="fac-hd">
              <strong>${f.name}</strong>
              <span class="tag gold">Lv.${lv}/${maxLv}</span>
            </div>
            <div class="fac-lv-pips">${pips}</div>
            <div class="fac-cur">${curText}</div>
            <div class="fac-next">${nextTier ? `下一级：${nextTier.label}` : '已达满级'}</div>
            ${reqItem ? `<div class="fac-req-row ${enough ? 'enough' : 'missing'}" style="border-color:${tier.border}80">
              <img src="${meta.file}" alt="" />
              <b style="color:${tier.color}">${tier.short}</b>
              ${meta.name} ×${reqQty}
              <span>${enough ? '已备齐' : '缺 ' + (reqQty - haveMat)}</span>
            </div>` : ''}
            ${nextTier
              ? `<button class="px-btn sm ${canUp ? 'gold' : 'disabled'}" data-upgrade-fac="${f.id}" ${canUp ? '' : 'disabled'}>升级 Lv.${nextTier.lv} (${G.goldHtml(nextTier.cost)})</button>`
              : `<span class="cur-badge" style="text-align:center;">已满级</span>`}
          </div>`;
      }).join('');

      const wsLv = hb.workshopLv;
      const wsCards = (G.WORKSHOP_RECIPES || []).map((r) => {
        const unlocked = wsLv >= r.reqLv;
        const canCraft = unlocked && w.gold >= r.cost;
        return `
          <div class="ws-card tier-${r.itemId ? this._itemTierNum(r.itemId) : 1} ${r.rainbow ? 'tier-7' : r.kind === 'module' ? 'laser-card' : ''} ${unlocked ? '' : 'locked'}" ${r.itemId ? `data-tip-item="${r.itemId}"` : ''}>
            ${r.itemId ? this._tipBadgeHtml(r.itemId) : ''}
            <div>
              ${r.itemId ? `<img class="recipe-icon" src="${this.assets.getItemMeta(r.itemId).file}" alt="" />` : ''}
              <strong class="${r.rainbow ? 'rainbow-pill' : ''}">${r.name}</strong>
              <small>${r.desc}</small>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
              <span style="font-size:12.5px;font-weight:800;color:#ffe494;">${G.goldHtml(r.cost)}</span>
              ${unlocked
                ? `<button class="px-btn sm ${canCraft ? 'cyan' : 'disabled'}" data-craft="${r.id}" ${canCraft ? '' : 'disabled'}>制造</button>`
                : `<span class="tag">需工坊 Lv.${r.reqLv}</span>`}
            </div>
          </div>`;
      }).join('');

      body.innerHTML = `
        <div class="filter-banner">
          <img src="${filterIcon}" alt="海水过滤器" />
          <div><strong>海水过滤器 ×${have}</strong>
          <small>满级升级必要核心 · 唯一 3×3 大红 · 无法购买 · 仅 [5] 核心区击败 Boss 或搜索核心区无人岛产出（升级阶梯：Lv.1 绿 → Lv.2 蓝 → Lv.3 紫 → Lv.4 小金 → 满级 海水过滤器）</small></div>
        </div>
        <h3 class="sec-h">庇护所 · 港口永久设施（沉船永不丢失）</h3>
        <div class="hideout-grid">${facCards}</div>
        <h3 class="sec-h">军需工坊制造（工坊 Lv.${wsLv} · 成品直存母港仓库）</h3>
        <div class="workshop-grid">${wsCards}</div>`;

      body.querySelectorAll('[data-upgrade-fac]').forEach((b) => {
        b.onclick = () => {
          const res = w.upgradeHideout(b.dataset.upgradeFac);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          refresh();
        };
      });
      body.querySelectorAll('[data-craft]').forEach((b) => {
        b.onclick = () => {
          const res = w.craftWorkshopRecipe(b.dataset.craft);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          if (res.itemId) {
            const tier = G.getItemTier(res.itemId);
            const gm = this.assets.getItemMeta(res.itemId);
            const recipe = G.WORKSHOP_RECIPES.find(r => r.id === b.dataset.craft);
            if (tier.id >= 5 && gm) this._showDeltaRevealBanner({ id: res.itemId, qty: recipe.qty, kind: gm.kind, baseW: gm.size[0], baseH: gm.size[1] }, tier);
          }
          refresh();
        };
      });
    }

    // ==================== 母港 TAB 4: 造船厂（泊位实船停泊管理 + 6 阶白~红平衡战船建造！） ====================
    renderHarborShips() {
      const body = $('harbor-panel-body');
      if (!body) return;
      const w = this.world;
      const fleet = w.shipyardFleet || [];
      const cap = w.getShipyardCapacity ? w.getShipyardCapacity() : 3;
      const activeInst = w.getActiveShipInstance ? w.getActiveShipInstance() : null;
      const full = fleet.length >= cap;

      const berthCards = fleet.map((inst, idx) => {
        const s = this.assets.getShipMeta(inst.shipId);
        if (!s) return '';
        const isAct = activeInst && activeInst.uid === inst.uid;
        const t = Math.round(s.armorTier || s.tier || 1);
        const armorHp = G.ARMOR_MAX_BY_TIER[t];
        const refund = Math.max(80, Math.round((s.price || 200) * 0.65));
        return `
          <div class="berth-card tier-${t} ${isAct ? 'active' : ''}">
            <div style="width:100%;display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#94a3b8;">
              <span>泊位 #${idx + 1} · ${t}级船</span>
              ${this._tierPillHtml(inst.shipId)}
            </div>
            <img src="${s.dirs.e.file}" alt="${s.name}" />
            <strong style="font-size:13.5px;color:#f6efe0;">${s.name}</strong>
            <div class="s-stats">血 ${s.hp} · ${t}级甲(${armorHp}) · 速 ${s.speed}</div>
            <div style="display:flex;gap:6px;width:100%;justify-content:center;margin-top:4px;">
              ${isAct
                ? `<span class="cur-badge">⚓ 当前出航</span>`
                : `<button class="px-btn sm cyan" data-pick-ship="${inst.uid}">调入战船槽</button>`}
              <button class="px-btn sm" style="border-color:#f25f5c;color:#ff9aa6;" data-sell-ship="${inst.uid}">退役 ${G.goldHtml(refund, '+')}</button>
            </div>
          </div>`;
      }).join('');

      const emptyCount = Math.max(0, cap - fleet.length);
      const emptyCards = Array.from({ length: Math.min(emptyCount, 6) }, (_, i) => `
        <div class="berth-card empty-berth">
          <span>⚓ 空泊位 #${fleet.length + i + 1}</span>
          <small>可在下方造船厂建造新船停泊</small>
        </div>`).join('');

      const playerShips = this.assets.manifest.ships.filter((s) => s.role === 'player');
      body.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <h3 class="sec-h" style="margin-bottom:0;">⚓ 我的造船厂停泊泊位（${fleet.length} / ${cap} 艘 · 升级「造船厂泊位」可停更多战船）</h3>
          <button id="btn-expand-shipyard" class="px-btn sm gold">扩建造船厂泊位</button>
        </div>
        <div class="berth-grid">${berthCards}${emptyCards}</div>

        <h3 class="sec-h">造船厂建造目录（航速：4级最快 &gt; 3/5级 &gt; 6级 &gt; 2/1级 · 护甲：6级最硬，低级弹先磨甲，碎甲后全额伤船）</h3>
        <div class="ship-grid three">${playerShips.map((s) => {
          const lock = w.getShipUnlockState ? w.getShipUnlockState(s.id) : { unlocked: true };
          const canBuy = lock.unlocked && !full && w.gold >= s.price;
          const t = Math.round(s.armorTier || s.tier || 1);
          const armorHp = G.ARMOR_MAX_BY_TIER[t];
          return `
            <div class="ship-card" style="${lock.unlocked ? '' : 'opacity:0.62;'}">
              <img src="${s.dirs.e.file}" alt="${s.name}" />
              <strong>[${t}级船] ${s.name} ${this._tierPillHtml(s.id)}</strong>
              <div class="ship-bars-3" style="width:100%;margin:4px 0;">
                <div class="s-bar-kv"><span>血 <b>${s.hp}</b></span><div class="s-bar-track"><i style="width:${Math.min(100, Math.round((s.hp / 820) * 100))}%;background:#4ade80;"></i></div></div>
                <div class="s-bar-kv"><span>${t}级甲 <b>${armorHp}</b></span><div class="s-bar-track"><i style="width:${Math.min(100, Math.round((armorHp / G.ARMOR_MAX_BY_TIER[6]) * 100))}%;background:#38bdf8;"></i></div></div>
                <div class="s-bar-kv"><span>速 <b>${s.speed}</b></span><div class="s-bar-track"><i style="width:${Math.min(100, Math.round((s.speed / 215) * 100))}%;background:#facc15;"></i></div></div>
              </div>
              <small>${s.desc}</small>
              ${!lock.unlocked
                ? `<span class="tag" title="${lock.reason}">🔒 造船厂 Lv.${lock.reqLv}</span>`
                : (full
                  ? `<button class="px-btn sm disabled" disabled>泊位已满 (${fleet.length}/${cap})</button>`
                  : `<button class="px-btn sm ${canBuy ? 'gold' : 'disabled'}" data-build-ship="${s.id}" ${canBuy ? '' : 'disabled'}>建造入坞 ${G.goldHtml(s.price)}</button>`)}
            </div>`;
        }).join('')}</div>`;

      if ($('btn-expand-shipyard')) $('btn-expand-shipyard').onclick = () => { this.harborTab = 'facilities'; this.syncModeUI(); };
      body.querySelectorAll('[data-pick-ship]').forEach((b) => {
        b.onclick = () => {
          const res = w.selectDockedShip(b.dataset.pickShip);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-sell-ship]').forEach((b) => {
        b.onclick = () => {
          const res = w.sellDockedShip(b.dataset.sellShip);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
      body.querySelectorAll('[data-build-ship]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyShipToShipyard(b.dataset.buildShip, false);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderHarborUI();
        };
      });
    }

    // ==================== 战区底部 1~7 级火药快速切换条 ====================
    _renderAmmoBar() {
      const bar = $('ammo-bar');
      if (!bar) return;
      const counts = this.world.getAmmoCounts(false);
      const selId = this.world.selectedAmmoId;
      const sig = `${selId}|` + (G.AMMO_ORDER || []).map((id) => counts[id] || 0).join(',');
      if (sig === this._lastAmmoSig) return;
      this._lastAmmoSig = sig;

      bar.innerHTML = (G.AMMO_ORDER || []).map((aid, idx) => {
        const ad = G.AMMO_TYPES[aid];
        const meta = this.assets.getAmmoMeta(aid);
        const cnt = counts[aid] || 0;
        const active = selId === aid;
        return `
          <button class="ammo-slot ${ad.rainbow ? 'rainbow' : ''} ${active ? 'active' : ''} ${cnt <= 0 ? 'empty' : ''}" data-sel-ammo="${aid}" data-tip-item="${aid}" aria-label="[${idx + 1}] ${ad.name} 发射药">
            <span class="a-key">${idx + 1}</span>
            <img src="${meta.file}" alt="${ad.short}" />
            <span class="a-cnt" style="color:${cnt > 0 ? ad.color : '#f25f5c'}">${cnt}</span>
          </button>`;
      }).join('');

      bar.querySelectorAll('[data-sel-ammo]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.selectAmmo(b.dataset.selAmmo);
          if (res.ok) {
            this._lastAmmoSig = '';
            this._renderAmmoBar();
            this.showToast(`切换弹药：${res.ammo.name}（余 ${res.count} 发）`, res.count > 0 ? 'gold' : 'warn');
          }
        };
      });
    }

    _syncMouseWorld() {
      const z = this.world.cam.zoom || 1.0;
      this.world.mouse.worldX = (this.world.mouse.x - this.world.cam.halfW) / z + this.world.cam.x;
      this.world.mouse.worldY = (this.world.mouse.y - this.world.cam.halfH) / z + this.world.cam.y;
    }

    showToast(msg, type = 'info') {
      const el = $('toast-bar');
      if (!el) return;
      el.textContent = msg;
      el.className = `toast show ${type}`;
      this.toastTimer = this.world.mode === 'raid' ? 1.8 : 4.2;
    }

    // ==================== 每帧轻量刷新 HUD ====================
    updateHUD(dt) {
      const world = this.world;
      const status = !world.mpEnabled ? '⛵ 离线单人海域'
        : world.net.enabled === false ? '共享海域已暂停'
        : world.mode === 'raid' && !world.mpConnected ? '🌊 正在连接共享海域…'
        : `🌊 共享海域 · ${world.mpOnlineCount} 人在航`;
      if (status !== this._seaStatus) {
        this._seaStatus = status;
        for (const id of ['hud-sea-status', 'harbor-sea-status', 'title-sea-status']) {
          const badge = $(id);
          if (badge) badge.textContent = status;
        }
      }
      if (!this.world.inGame) return;
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0 && $('toast-bar')) $('toast-bar').classList.remove('show');
      }
      if (this.world.mode === 'harbor') {
        if ($('harbor-gold')) $('harbor-gold').innerHTML = G.goldHtml(this.world.gold);
        this.syncCsPointsUI();
        return;
      }

      this._syncMouseWorld();
      const w = this.world;
      const p = w.player;
      const shipMeta = this.assets.getShipMeta(w.shipId);
      const zone = G.getZoneAt(p.x, p.y);
      const zInfo = G.ZONE_INFO[zone];

      if (this.activeModal === 'crate') this._tickCrateSearchUI();
      if (this.activeModal === 'map' && w.mpEnabled) {
        this._mapTimer = (this._mapTimer || 0) - dt;
        if (this._mapTimer <= 0) this._updateSharedMap();
      }

      // 精简战区血条、战利品估值、火药余量与区域
      const armorFill = $('hud-armor-fill');
      const armorSig = `${p.armorTier}/${p.armorHp}/${p.maxArmorHp}`;
      if (armorFill && armorSig !== this._armorSig) {
        this._armorSig = armorSig;
        const current = Math.ceil(p.armorHp);
        armorFill.style.width = (100 * p.armorHp / p.maxArmorHp) + '%';
        armorFill.style.backgroundColor = G.AMMO_TYPES[`ammo_t${p.armorTier}`].color;
        const meter = armorFill.parentElement;
        if (meter) {
          meter.title = `${p.armorTier}级甲 · ${current} / ${p.maxArmorHp}`;
          meter.setAttribute('aria-valuemax', p.maxArmorHp);
          meter.setAttribute('aria-valuenow', current);
        }
      }
      const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
      if ($('hud-hp-fill')) {
        $('hud-hp-fill').style.width = hpPct + '%';
        const hpWrap = $('hud-hp-fill').parentElement;
        if (hpWrap && hpWrap.classList) hpWrap.classList.toggle('low-hp', hpPct <= 30 && p.hp > 0);
      }
      if ($('hud-hp-text')) {
        $('hud-hp-text').textContent = (p.maxShield > 0 && p.shield > 0)
          ? `${Math.ceil(p.hp)} / ${p.maxHp} (+${Math.ceil(p.shield)}🔷)`
          : `${Math.ceil(p.hp)} / ${p.maxHp}`;
      }
      if ($('hud-ship-name')) {
        const st = Math.round(shipMeta.armorTier || shipMeta.tier || 1);
        $('hud-ship-name').textContent = `[${st}级船] ${shipMeta.name}`;
      }
      if ($('hud-gold')) $('hud-gold').innerHTML = G.goldHtml(w.gold);
      const cargoVal = w.getTotalLootWorth ? w.getTotalLootWorth() : 0;
      if ($('hud-cargo-val')) $('hud-cargo-val').innerHTML = G.goldHtml(cargoVal);
      const ammoTotal = w.getAmmoCounts ? w.getAmmoCounts(false).total : 0;
      if ($('hud-ammo-total')) {
        $('hud-ammo-total').textContent = `${ammoTotal} 发`;
        $('hud-ammo-total').style.color = ammoTotal > 0 ? '#ffe494' : '#ff6b6b';
      }
      if ($('hud-zone') && zInfo) {
        const cleanZoneName = zInfo.name.replace(/^[^\]]+\]\s*/, '');
        const tag = zInfo.isCore ? '核心5~6级' : (zInfo.isSpawnSector ? '出生1~2级' : zInfo.tierLabel);
        $('hud-zone').textContent = `[${zInfo.num}区·${tag}] ${cleanZoneName}`;
        $('hud-zone').style.color = zInfo.color;
      }

      // 1~7 级火药弹药选择条实时同步
      this._renderAmmoBar();

      // Boss 血条提示
      const bossBar = $('boss-banner');
      if (bossBar) {
        if (w.nearBoss && !w.nearBoss.dead && !this.activeModal) {
          bossBar.style.display = 'flex';
          bossBar.classList.toggle('enraged', !!w.nearBoss.enraged);
          const bTier = w.nearBoss.armorTier || 5;
          if ($('boss-name')) $('boss-name').textContent = `[${bTier}级甲] ${w.nearBoss.name}`;
          if ($('boss-hp-fill')) $('boss-hp-fill').style.width = Math.max(0, (w.nearBoss.hp / w.nearBoss.maxHp) * 100) + '%';
          const bArmor = $('boss-armor-fill');
          if (bArmor) {
            const fallbackMax = (G.ARMOR_MAX_BY_TIER && G.ARMOR_MAX_BY_TIER[bTier]) || w.nearBoss.maxHp || 1;
            const maxBArmor = Math.max(1, w.nearBoss.maxArmorHp || fallbackMax);
            const bCur = Math.max(0, w.nearBoss.armorHp != null ? w.nearBoss.armorHp : maxBArmor);
            bArmor.style.width = (100 * bCur / Math.max(1, maxBArmor)) + '%';
            const tierColor = (G.AMMO_TYPES && G.AMMO_TYPES[`ammo_t${bTier}`] && G.AMMO_TYPES[`ammo_t${bTier}`].color) || '#38bdf8';
            bArmor.style.backgroundColor = bCur > 0 ? tierColor : '#27313c';
            if (bArmor.parentElement) {
              bArmor.parentElement.setAttribute?.('aria-valuemax', Math.round(maxBArmor));
              bArmor.parentElement.setAttribute?.('aria-valuenow', Math.round(bCur));
            }
            if ($('boss-armor-lbl')) {
              $('boss-armor-lbl').textContent = bCur > 0 ? `🛡️ ${bTier}级甲` : '⚠️ 已破甲';
              $('boss-armor-lbl').style.color = bCur > 0 ? '#e3f3ff' : '#ff8e8b';
            }
          }
        } else {
          bossBar.style.display = 'none';
        }
      }

      if ($('wind-arrow')) $('wind-arrow').style.transform = `rotate(${(w.windAngle * 180 / Math.PI).toFixed(1)}deg)`;

      // 撤离读条提示
      const extBar = $('extract-hud');
      if (extBar) {
        if (w.extraction.active) {
          extBar.style.display = 'block';
          const left = Math.max(0, w.extraction.duration - w.extraction.progress);
          const pct = Math.min(100, (w.extraction.progress / w.extraction.duration) * 100);
          if ($('extract-fill')) $('extract-fill').style.width = pct + '%';
          if ($('extract-text')) $('extract-text').textContent = `撤离信号已激活 · 坚守光圈 ${left.toFixed(1)}s 返抵母港`;
        } else {
          extBar.style.display = 'none';
        }
      }

      // 分阶段维修进度条 (#repair-hud)
      const repHud = $('repair-hud');
      if (repHud) {
        if (w.repairChannel && w.repairChannel.active) {
          repHud.style.display = 'block';
          const rc = w.repairChannel;
          const pct = Math.max(0, Math.min(100, (rc.healedSoFar / Math.max(1, rc.plannedHeal)) * 100));
          const armor = rc.repairType === 'armor';
          repHud.classList.toggle('repair-armor', armor);
          if ($('repair-fill')) $('repair-fill').style.width = pct + '%';
          if ($('repair-text')) $('repair-text').textContent = armor ? `🛡️ 修甲 ${rc.healPerSec}/s` : `🔧 修血 ${rc.healPerSec} HP/s`;
        } else {
          repHud.style.display = 'none';
        }
      }

      // 技能装备锁定状态同步（未装对应模块/维修包时显式锁定）
      const evStats = w.getCombinedEval ? w.getCombinedEval().stats : {};
      const kitsNow = w.getCarriedRepairKits ? w.getCarriedRepairKits(false) : [];
      if ($('btn-dash')) $('btn-dash').classList.toggle('locked', !evStats.hasDashMod);
      if ($('btn-smoke')) $('btn-smoke').classList.toggle('locked', !evStats.hasSmokeMod);
      if ($('btn-mine')) $('btn-mine').classList.toggle('locked', !evStats.hasTorpedoMod);
      const repBtn = $('btn-repair');
      if (repBtn) {
        const isChan = !!(w.repairChannel && w.repairChannel.active);
        repBtn.classList.toggle('locked', kitsNow.length === 0 && !isChan);
        repBtn.classList.toggle('channeling', isChan);
        const armor = isChan ? w.repairChannel.repairType === 'armor' : p.hp >= p.maxHp - 0.5 && p.armorHp < p.maxArmorHp - 0.5;
        repBtn.classList.toggle('repair-armor', armor && isChan);
        const icon = repBtn.querySelector('.k-icon');
        if (icon) icon.textContent = armor ? '🛡️' : '🔧';
        const lbl = repBtn.querySelector('.k-lbl');
        if (lbl) lbl.textContent = isChan ? `${armor ? '修甲' : '修血'} ${w.repairChannel.healPerSec}/s` : (kitsNow.length ? `${armor ? '修甲' : '维修'}×${kitsNow.length}` : '无修包');
      }

      const dashModItem = (w.armory && w.armory.items || []).find((i) => G.MODULES_DATA[i.id] && G.MODULES_DATA[i.id].unlocksDash);
      const dashTipId = dashModItem ? dashModItem.id : 'mod_sail';
      if ($('btn-dash') && $('btn-dash').dataset && $('btn-dash').dataset.tipItem !== dashTipId) $('btn-dash').dataset.tipItem = dashTipId;
      const bestKitId = this._bestRepairKitId();
      if ($('btn-repair') && $('btn-repair').dataset && $('btn-repair').dataset.tipItem !== bestKitId) $('btn-repair').dataset.tipItem = bestKitId;

      this._setSkillCD('btn-dash', p.dashCd, 3.8);
      this._setSkillCD('btn-smoke', p.smokeCd, 13);
      this._setSkillCD('btn-mine', p.mineCd, 9.5);
      this._setSkillCD('btn-repair', p.repairCd, 2);

      // 战区极简情景按钮：仅响应「搜索敌船残骸 [G]」与「绿色撤离灯塔 [T]」
      const ctxBtn = $('btn-context');
      if (ctxBtn) {
        const nearCrate = w.getSearchableTarget();
        const nearBuoy = w.buoys.find((b) => Math.hypot(p.x - b.x, p.y - b.y) <= b.radius + 35);
        if (nearCrate && !this.activeModal) {
          ctxBtn.style.display = 'inline-flex';
          ctxBtn.className = 'context-btn port';
          ctxBtn.textContent = `[G] 搜索 ${nearCrate.name}`;
        } else if (nearBuoy && !w.extraction.active && !this.activeModal) {
          ctxBtn.style.display = 'inline-flex';
          ctxBtn.className = 'context-btn extract';
          ctxBtn.textContent = `[T] 撤离 · 8 秒`;
        } else {
          ctxBtn.style.display = 'none';
        }
      }
    }

    _setSkillCD(id, cd, maxCd) {
      const btn = $(id);
      if (!btn) return;
      const mask = btn.querySelector('.cd-mask');
      if (!mask) return;
      this._skillCdPrev = this._skillCdPrev || {};
      const prev = this._skillCdPrev[id] || 0;
      this._skillCdPrev[id] = cd;
      if (cd > 0.05) {
        const pct = Math.max(0, Math.min(100, (cd / Math.max(0.1, maxCd)) * 100));
        mask.style.height = '100%';
        if (mask.style.setProperty) mask.style.setProperty('--cdp', pct.toFixed(1) + '%');
        mask.textContent = cd.toFixed(1);
        btn.classList.toggle('on-cd', true);
      } else {
        mask.style.height = '0%';
        mask.textContent = '';
        btn.classList.toggle('on-cd', false);
        if (prev > 0.05) {
          btn.classList.remove('cd-ready');
          btn.classList.add('cd-ready');
          clearTimeout(this['_cdReadyTimer_' + id]);
          this['_cdReadyTimer_' + id] = setTimeout(() => btn.classList.remove('cd-ready'), 900);
        }
      }
    }

    // ==================== 可自由拖动 HUD 面板 & 可拖移弹窗窗口 ====================
    _initDraggablePanels() {
      const LAYOUT_KEY = 'sail_hud_layout_v1';
      const panelIds = ['hud-tl', 'hud-tr', 'story-pill', 'hud-bottom'];

      const readLayout = () => {
        try {
          const raw = localStorage.getItem(LAYOUT_KEY);
          return raw ? JSON.parse(raw) : {};
        } catch (_) {
          return {};
        }
      };
      const writeLayout = (obj) => {
        try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(obj)); } catch (_) {}
      };
      this._savePanelPos = (id, left, top) => {
        const map = readLayout();
        map[id] = { left: Math.round(left), top: Math.round(top) };
        writeLayout(map);
      };
      this._clearPanelPos = (id) => {
        const map = readLayout();
        delete map[id];
        writeLayout(map);
      };

      // 恢复用户上次拖拽保存的 HUD 面板位置
      const saved = readLayout();
      for (const id of panelIds) {
        const el = $(id);
        const pos = saved[id];
        if (!el || !pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') continue;
        const maxL = Math.max(8, (window.innerWidth || 1280) - 140);
        const maxT = Math.max(8, (window.innerHeight || 720) - 70);
        el.style.left = Math.max(6, Math.min(maxL, pos.left)) + 'px';
        el.style.top = Math.max(6, Math.min(maxT, pos.top)) + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.transform = 'none';
      }

      // 绑定所有 HUD 面板把手 (⋮⋮)
      if (document.querySelectorAll) {
        document.querySelectorAll('[data-grip]').forEach((grip) => {
          const pid = grip.dataset.grip;
          grip.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            const panel = $(pid);
            if (!panel) return;
            e.preventDefault();
            e.stopPropagation();
            const r = panel.getBoundingClientRect();
            this._panelDrag = {
              kind: 'hud',
              id: pid,
              el: panel,
              startX: e.clientX,
              startY: e.clientY,
              origLeft: r.left,
              origTop: r.top,
              width: r.width || 240,
              height: r.height || 64,
              moved: false,
            };
          });
          grip.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const panel = $(pid);
            if (!panel) return;
            panel.style.left = '';
            panel.style.top = '';
            panel.style.right = '';
            panel.style.bottom = '';
            panel.style.transform = '';
            this._clearPanelPos(pid);
            this.showToast('↺ 已恢复该面板默认位置', 'info');
          });
        });
      }

      // 绑定主弹窗标题栏拖动 (#modal-head -> #modal-win)
      const mHead = $('modal-head');
      if (mHead) {
        mHead.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          if (e.target && e.target.closest && e.target.closest('button')) return;
          const win = $('modal-win');
          if (!win) return;
          e.preventDefault();
          this._panelDrag = {
            kind: 'modal',
            el: win,
            startX: e.clientX,
            startY: e.clientY,
            baseOx: this._modalOffset.x,
            baseOy: this._modalOffset.y,
            moved: false,
          };
        });
        mHead.addEventListener('dblclick', (e) => {
          if (e.target && e.target.closest && e.target.closest('button')) return;
          const win = $('modal-win');
          if (!win) return;
          this._modalOffset = { x: 0, y: 0 };
          win.style.transform = '';
          this.showToast('↺ 窗口已归中对齐', 'info');
        });
      }

      window.addEventListener('mousemove', (e) => {
        const pd = this._panelDrag;
        if (!pd) return;
        const dx = e.clientX - pd.startX;
        const dy = e.clientY - pd.startY;
        if (!pd.moved && Math.hypot(dx, dy) < 3) return;
        pd.moved = true;
        pd.el.classList.add('panel-dragging');

        if (pd.kind === 'hud') {
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const nl = Math.max(6, Math.min(vw - Math.min(pd.width, vw - 12) - 6, pd.origLeft + dx));
          const nt = Math.max(6, Math.min(vh - Math.min(pd.height, vh - 12) - 6, pd.origTop + dy));
          pd.el.style.left = nl + 'px';
          pd.el.style.top = nt + 'px';
          pd.el.style.right = 'auto';
          pd.el.style.bottom = 'auto';
          pd.el.style.transform = 'none';
          pd.curLeft = nl;
          pd.curTop = nt;
        } else if (pd.kind === 'modal') {
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const limX = Math.max(120, vw * 0.42);
          const limY = Math.max(90, vh * 0.36);
          const ox = Math.max(-limX, Math.min(limX, pd.baseOx + dx));
          const oy = Math.max(-limY, Math.min(limY, pd.baseOy + dy));
          this._modalOffset = { x: ox, y: oy };
          pd.el.style.transform = `translate(${Math.round(ox)}px, ${Math.round(oy)}px)`;
        }
      });

      window.addEventListener('mouseup', () => this._endPanelDrag());
    }

    _endPanelDrag() {
      const pd = this._panelDrag;
      if (!pd) return;
      pd.el.classList.remove('panel-dragging');
      if (pd.moved) {
        this._suppressClickUntil = Date.now() + 200;
        if (pd.kind === 'hud' && typeof pd.curLeft === 'number') {
          this._savePanelPos(pd.id, pd.curLeft, pd.curTop);
        }
      }
      this._panelDrag = null;
    }

    resetHudLayout() {
      try { localStorage.removeItem('sail_hud_layout_v1'); } catch (_) {}
      for (const id of ['hud-tl', 'hud-tr', 'story-pill', 'hud-bottom']) {
        const el = $(id);
        if (!el) continue;
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
        el.style.transform = '';
      }
      this._modalOffset = { x: 0, y: 0 };
      const win = $('modal-win');
      if (win) win.style.transform = '';
      this.showToast('↺ 全部 HUD 面板与窗口已恢复默认经典布局！', 'gold');
    }

    // ==================== 《深空当铺》物理浮空拖拽引擎 ====================
    _initTabletopDrag() {
      window.addEventListener('mousemove', (e) => {
        const d = this.dragState;
        if (!d) return;
        if (!d.active) {
          if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
          this._activateItemDrag(e.clientX, e.clientY);
        }
        this._updateItemDrag(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', (e) => {
        if (!this.dragState) return;
        this._finishItemDrag(e.clientX, e.clientY);
      });
    }

    _findGridForUid(uid) {
      const grids = [...(this.world.stashFloors || []), this.world.cargo, this.world.safeBox, this.world.armory].filter(Boolean);
      for (const g of grids) {
        if (g.items.some((i) => i.uid === uid) || g.holding.some((i) => i.uid === uid)) return g;
      }
      return null;
    }

    _getGridByKey(key) {
      return this.world.getGridByKey(key) || this.world.cargo;
    }

    _getGridKeyForGrid(grid) {
      if (!grid) return null;
      if (grid === this.world.cargo) return 'cargo';
      if (grid === this.world.safeBox) return 'safe';
      if (grid === this.world.armory) return 'armory';
      const flIdx = (this.world.stashFloors || []).indexOf(grid);
      if (flIdx >= 0) return `stash_${flIdx}`;
      if (grid === this.world.stash) return 'stash';
      return null;
    }

    _showDeltaRevealBanner(item, tier) {
      const el = $('delta-red-banner');
      if (!el || !tier || tier.id < 5) return;
      const meta = this.assets.getItemMeta(item.id);
      if (!meta) return;
      const val = G.GOODS_DATA[item.id]?.basePrice
        || G.MODULES_DATA[item.id]?.price
        || (G.AMMO_TYPES[item.id] ? G.AMMO_TYPES[item.id].unitPrice * (item.qty || 20) : 0);
      const isAmmo = item.kind === 'ammo';
      el.className = tier.id >= 6 ? 'show' : 'gold-tier show';
      const headline = tier.rainbow ? '虹彩弑神弹出炉' : tier.id < 6 ? '小金出货' : isAmmo ? '红弹出货' : '大红出货';
      el.innerHTML = `
        <img src="${meta.file}" alt="${meta.name}" />
        <div>
          <strong>${headline}</strong>
          <small>${meta.name} [${item.baseW}×${item.baseH}${isAmmo ? ` · ×${item.qty || 20}` : ''}] · 估价 ${G.goldHtml(val)}</small>
        </div>`;
      clearTimeout(this._redBannerTimer);
      this._redBannerTimer = setTimeout(() => {
        if (el) el.classList.remove('show');
      }, 1800);
    }

    _onCrateItemRevealed(crate, item, tier) {
      if (tier && tier.id >= 6) this._showDeltaRevealBanner(item, tier);
      if (this.activeModal === 'crate' && this.world.activeCrateId === crate.id) {
        this._lastRevealedUid = item.uid;
        this._refreshCrateLeftPane(crate);
      }
    }

    _beginItemDrag(opts, e) {
      if (!e || e.button !== 0) return;
      this._hideItemTooltip();
      this._cancelItemDrag();
      const isDockShip = opts.source === 'dock_ship';
      const meta = isDockShip ? this.assets.getShipMeta(opts.itemId) : this.assets.getItemMeta(opts.itemId);
      if (!meta) return;
      const baseW = opts.baseW || (meta.size ? meta.size[0] : (isDockShip ? 2 : 1));
      const baseH = opts.baseH || (meta.size ? meta.size[1] : 1);
      const rotated = !!opts.rotated;
      this.dragState = {
        source: opts.source, // 'shop' | 'hold' | 'safe' | 'armory' | 'stash' | 'tray' | 'armory_tray' | 'crate' | 'slot_rig' | 'slot_pack' | 'dock_ship'
        crateId: opts.crateId || null,
        shipUid: opts.shipUid || null,
        itemId: opts.itemId,
        uid: opts.uid || null,
        baseW,
        baseH,
        rotated,
        w: rotated ? baseH : baseW,
        h: rotated ? baseW : baseH,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        active: false,
        originEl: opts.originEl || null,
        buyPrice: opts.buyPrice || 0,
        portId: opts.portId || (this.world.dockedPort ? this.world.dockedPort.id : null),
        cellPx: opts.cellPx || this._activeBoardCellPx || 56,
        hoverAction: null,
      };
    }

    _activateItemDrag(cx, cy) {
      const d = this.dragState;
      if (!d) return;
      d.active = true;
      d.lastX = cx;
      d.lastY = cy;
      this._hideItemTooltip();
      if (d.originEl) d.originEl.classList.add('is-lifted');
      for (const bid of ['stash-board', 'cg-board', 'safe-board', 'armory-board', 'crate-board', 'crate-armory-board']) {
        const b = this._scopeEl(bid);
        if (b) b.classList.add('dragging');
      }
      const isSlotSource = d.source === 'slot_rig' || d.source === 'slot_pack' || d.source === 'dock_ship';
      const itemKind = d.source === 'dock_ship' ? 'ship' : G.CargoGrid.resolveKind(d.itemId);
      if (d.source === 'dock_ship' && this._scopeEl('slot-ship')) this._scopeEl('slot-ship').classList.add('drop-ready');
      if (d.source === 'stash' && itemKind === 'rig' && this._scopeEl('slot-rig')) this._scopeEl('slot-rig').classList.add('drop-ready');
      if (d.source === 'stash' && itemKind === 'pack' && this._scopeEl('slot-pack')) this._scopeEl('slot-pack').classList.add('drop-ready');

      const scale = this._scopeEl('sell-drop-zone');
      if (scale && !isSlotSource && d.source !== 'shop' && d.source !== 'crate') scale.classList.add('drop-ready');
      const discardZone = this._scopeEl('discard-drop-zone');
      if (discardZone && this.world.mode === 'raid' && !isSlotSource && d.source !== 'shop' && d.source !== 'crate') discardZone.classList.add('drop-ready');
      const floorBar = this._scopeEl('stash-floor-bar');
      if (floorBar && this.world.mode === 'harbor' && d.source !== 'shop' && d.source !== 'crate' && d.source !== 'dock_ship' && floorBar.querySelectorAll) {
        floorBar.querySelectorAll('.floor-tab').forEach((t) => {
          if (d.source === 'slot_rig' || d.source === 'slot_pack' || Number(t.dataset.stashFloor) !== this.world.activeStashFloor) {
            t.classList.add('drop-ready');
          }
        });
      }
      this.sound.playSnap(false);
      this._renderGhostCard('', '');
    }

    _renderGhostCard(pillText, pillClass) {
      const d = this.dragState;
      const ghost = $('drag-ghost');
      if (!d || !ghost) return;
      const isDockShip = d.source === 'dock_ship';
      const meta = isDockShip ? this.assets.getShipMeta(d.itemId) : this.assets.getItemMeta(d.itemId);
      if (!meta) return;
      const imgSrc = isDockShip ? meta.dirs.e.file : meta.file;
      const isMod = !isDockShip && !G.GOODS_DATA[d.itemId];
      const tier = G.getItemTier ? G.getItemTier(d.itemId) : { id: 1 };
      const cellPx = Math.min(58, d.cellPx || 54);
      ghost.className = `${isMod ? 'module' : ''} tier-${tier.id}`;
      ghost.style.width = Math.max(isDockShip ? 96 : 54, d.w * cellPx - 4) + 'px';
      ghost.style.height = Math.max(54, d.h * cellPx - 4) + 'px';
      ghost.style.display = 'flex';
      ghost.innerHTML = `
        <img src="${imgSrc}" class="${d.rotated ? 'rot90' : ''}" />
        <span class="dg-lbl">${meta.name.slice(0, isDockShip ? 7 : 5)}</span>
        ${pillText ? `<span class="dg-pill ${pillClass || ''}">${pillText}</span>` : ''}`;
    }

    _clearDragHoverVisuals() {
      for (const bid of ['stash-board', 'cg-board', 'safe-board', 'armory-board', 'crate-board', 'crate-armory-board']) {
        const b = this._scopeEl(bid);
        if (b) {
          b.querySelectorAll('.cg-cell.preview-ok, .cg-cell.preview-bad').forEach((c) => {
            c.classList.remove('preview-ok', 'preview-bad');
          });
        }
      }
      for (const sid of ['stash-preview-svg', 'cg-preview-svg', 'safe-preview-svg', 'armory-preview-svg']) {
        const s = this._scopeEl(sid);
        if (s) s.innerHTML = '';
      }
      for (const slotId of ['slot-ship', 'slot-rig', 'slot-pack']) {
        const sl = this._scopeEl(slotId);
        if (sl) sl.classList.remove('drop-hover');
      }
      const scale = this._scopeEl('sell-drop-zone');
      if (scale) {
        scale.classList.remove('drop-hover');
        const st = this._scopeEl('sell-scale-title');
        const ss = this._scopeEl('sell-scale-sub');
        if (st && st.dataset.defaultText) st.textContent = st.dataset.defaultText;
        if (ss && ss.dataset.defaultText) ss.textContent = ss.dataset.defaultText;
      }
      const discardZone = this._scopeEl('discard-drop-zone');
      if (discardZone) {
        discardZone.classList.remove('drop-hover');
        const dt = this._scopeEl('discard-zone-title');
        const ds = this._scopeEl('discard-zone-sub');
        if (dt && dt.dataset.defaultText) dt.textContent = dt.dataset.defaultText;
        if (ds && ds.dataset.defaultText) ds.textContent = ds.dataset.defaultText;
      }
      const floorBar = this._scopeEl('stash-floor-bar');
      if (floorBar && floorBar.querySelectorAll) {
        floorBar.querySelectorAll('.floor-tab').forEach((t) => t.classList.remove('drop-hover'));
      }
      for (const tid of ['hold-tray-zone', 'armory-tray-zone']) {
        const t = this._scopeEl(tid);
        if (t) t.classList.remove('drop-hover');
      }
    }

    _updateItemDrag(cx, cy) {
      const d = this.dragState;
      if (!d || !d.active) return;
      const ghost = $('drag-ghost');
      const vx = cx - d.lastX;
      d.lastX = cx;
      d.lastY = cy;
      const tilt = Math.max(-11, Math.min(11, vx * 0.75));
      if (ghost) {
        const gw = parseFloat(ghost.style.width) || 60;
        const gh = parseFloat(ghost.style.height) || 60;
        ghost.style.left = (cx - gw / 2) + 'px';
        ghost.style.top = (cy - gh / 2) + 'px';
        ghost.style.transform = `rotate(${tilt.toFixed(1)}deg) scale(1.04)`;
      }

      this._clearDragHoverVisuals();
      d.hoverAction = null;

      const hitRect = (el, pad = 0) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return null;
        if (cx >= r.left - pad && cx <= r.right + pad && cy >= r.top - pad && cy <= r.bottom + pad) return r;
        return null;
      };

      // 0) 《三角洲行动》风格左置三联替换槽检测（战船槽 / 装备舱槽 / 货舱槽）
      if (d.source === 'dock_ship') {
        const shipSlot = $('slot-ship');
        if (hitRect(shipSlot, 10)) {
          shipSlot.classList.add('drop-hover');
          d.hoverAction = { type: 'equip_ship', shipUid: d.shipUid };
          this._renderGhostCard('⚓ 松手调入战船出航槽', 'good');
        } else {
          this._renderGhostCard('⚓ 拖入左侧「战船槽」换船', '');
        }
        return;
      }

      if (d.source === 'slot_rig' || d.source === 'slot_pack') {
        const unequipType = d.source === 'slot_rig' ? 'unequip_rig' : 'unequip_pack';
        const fBar = $('stash-floor-bar');
        if (this.world.mode === 'harbor' && fBar && fBar.querySelectorAll) {
          for (const tab of fBar.querySelectorAll('.floor-tab')) {
            if (hitRect(tab, 5)) {
              const fIdx = Number(tab.dataset.stashFloor);
              if (!Number.isNaN(fIdx)) {
                tab.classList.add('drop-hover');
                d.hoverAction = { type: unequipType, floorIdx: fIdx };
                this._renderGhostCard(`📦 松手卸回仓库第 ${fIdx + 1} 层`, 'good');
                return;
              }
            }
          }
        }
        if (hitRect($('stash-board'), 10)) {
          d.hoverAction = { type: unequipType, floorIdx: this.world.activeStashFloor };
          this._renderGhostCard(`📦 松手卸回母港仓库第 ${this.world.activeStashFloor + 1} 层`, 'good');
          return;
        }
        this._renderGhostCard('📦 拖到左侧母港仓库或楼层标签卸下', '');
        return;
      }

      const itemKind = G.CargoGrid.resolveKind(d.itemId);
      const rotTip = d.baseW !== d.baseH ? ' · R/右键旋转' : '';

      if (this.world.mode === 'harbor' && d.source === 'stash' && itemKind === 'rig') {
        const rigSlot = $('slot-rig');
        if (hitRect(rigSlot, 10)) {
          rigSlot.classList.add('drop-hover');
          d.hoverAction = { type: 'equip_rig', uid: d.uid };
          this._renderGhostCard('⚔️ 松手更换装备舱', 'good');
          return;
        }
      }
      if (this.world.mode === 'harbor' && d.source === 'stash' && itemKind === 'pack') {
        const packSlot = $('slot-pack');
        if (hitRect(packSlot, 10)) {
          packSlot.classList.add('drop-hover');
          d.hoverAction = { type: 'equip_pack', uid: d.uid };
          this._renderGhostCard('🎒 松手更换货舱背包', 'good');
          return;
        }
      }

      // 0.5) 战区模式下优先检测「抛弃入海区 (#discard-drop-zone)」避免被上方保险箱边缘截胡！
      const discardZoneTop = this._scopeEl('discard-drop-zone');
      if (this.world.mode === 'raid' && d.source !== 'shop' && d.source !== 'crate' && hitRect(discardZoneTop, 8)) {
        discardZoneTop.classList.add('drop-hover');
        const srcGrid = this._findGridForUid(d.uid);
        const it = srcGrid ? (srcGrid.items.find((i) => i.uid === d.uid) || srcGrid.holding.find((i) => i.uid === d.uid)) : null;
        if (it) {
          const meta = this.assets.getItemMeta(it.id);
          const dt = this._scopeEl('discard-zone-title');
          const ds = this._scopeEl('discard-zone-sub');
          if (dt) dt.textContent = `🗑️ 松手抛弃「${meta ? meta.name : it.id}」入海！`;
          if (ds) ds.textContent = '松开鼠标立即抛弃，腾出格子装大红战利品';
          d.hoverAction = { type: 'discard', uid: it.uid };
          this._renderGhostCard(`🌊 松手抛弃「${meta ? meta.name.slice(0, 6) : ''}」入海`, 'bad');
          return;
        }
      }

      // 1) 依次检测所有可放置网格棋盘：母港仓库 / 秘密保险箱 / 货舱背包 / 武器库
      const boardCandidates = [
        { key: 'stash',  el: this._scopeEl('stash-board'),  svgId: 'stash-preview-svg',  grid: this.world.stash,   label: '母港仓库' },
        { key: 'safe',   el: this._scopeEl('safe-board'),   svgId: 'safe-preview-svg',   grid: this.world.safeBox, label: '秘密保险箱' },
        { key: 'cargo',  el: this._scopeEl('cg-board'),     svgId: 'cg-preview-svg',     grid: this.world.cargo,   label: '货舱背包' },
        { key: 'armory', el: this._scopeEl('armory-board'), svgId: 'armory-preview-svg', grid: this.world.armory,  label: '武器库' },
      ];

      for (const bc of boardCandidates) {
        const bRect = hitRect(bc.el, 6);
        if (!bRect || !bc.grid || bc.grid.cols <= 0 || bc.grid.rows <= 0) continue;
        const cellPx = Number(bc.el.dataset.cellPx) || d.cellPx || 50;
        const gx = Math.max(0, Math.min(Math.max(0, bc.grid.cols - d.w), Math.round((cx - bRect.left) / cellPx - d.w / 2)));
        const gy = Math.max(0, Math.min(Math.max(0, bc.grid.rows - d.h), Math.round((cy - bRect.top) / cellPx - d.h / 2)));
        const sameGrid = (d.source === 'stash' && bc.key === 'stash') || (d.source === 'hold' && bc.key === 'cargo') || (d.source === 'safe' && bc.key === 'safe') || (d.source === 'armory' && bc.key === 'armory');
        const ignoreUid = sameGrid ? (d.uid || -1) : -1;
        // 若是 1×1 火药堆叠拖到同类未满弹药堆上，允许直接合并！
        const mergeTarget = itemKind === 'ammo'
          ? bc.grid.items.find((it) => it.uid !== ignoreUid && it.kind === 'ammo' && it.id === d.itemId && it.x === gx && it.y === gy && (it.qty || 0) < (it.maxStack || 60))
          : null;
        const preview = mergeTarget
          ? { ok: true, touchedLinks: [], delta: 0 }
          : bc.grid.previewPlacement(d.itemId, gx, gy, d.w, d.h, ignoreUid);
        const canAfford = d.source !== 'shop' || this.world.gold >= d.buyPrice;
        const ok = preview.ok && canAfford;

        for (let dy = 0; dy < d.h; dy++) {
          for (let dx = 0; dx < d.w; dx++) {
            const c = bc.el.querySelector(`.cg-cell[data-gx="${gx + dx}"][data-gy="${gy + dy}"]`);
            if (c) c.classList.add(ok ? 'preview-ok' : 'preview-bad');
          }
        }

        const psvg = $(bc.svgId);
        if (psvg && ok && preview.touchedLinks && preview.touchedLinks.length > 0) {
          psvg.innerHTML = preview.touchedLinks.map((lk) => {
            const a = preview.probeItems.find((i) => i.uid === lk.fromUid);
            const b = preview.probeItems.find((i) => i.uid === lk.toUid);
            if (!a || !b) return '';
            const ax = (a.x + a.w / 2) * cellPx, ay = (a.y + a.h / 2) * cellPx;
            const bx = (b.x + b.w / 2) * cellPx, by = (b.y + b.h / 2) * cellPx;
            return `
              <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="${lk.color}" stroke-width="6" stroke-opacity="0.45" stroke-linecap="round"/>
              <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#ffffff" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>`;
          }).join('');
        }

        const synTag = preview.touchedLinks && preview.touchedLinks.length > 0
          ? ` · ✨${preview.touchedLinks[0].label.slice(0, 12)}`
          : '';
        if (ok) {
          d.hoverAction = { type: 'board', targetKey: bc.key, gx, gy, preview, mergeUid: mergeTarget ? mergeTarget.uid : null };
          let pill = '';
          if (mergeTarget) pill = `✓ 松手合并同类火药堆`;
          else if (bc.key === 'safe') pill = `🔐 松手锁入秘密保险箱（沉船不掉）${synTag}`;
          else if (d.source === 'crate') pill = `✓ 松手装入${bc.label}${synTag}`;
          else pill = synTag ? `✓ 松手落位${synTag}` : `✓ 松手放入${bc.label}${rotTip}`;
          this._renderGhostCard(pill, 'good');
        } else {
          const reason = preview.reason === 'wrong_kind' ? 'wrong_kind' : (!canAfford ? 'gold' : 'space');
          d.hoverAction = { type: 'board_invalid', reason, targetKey: bc.key };
          const pill = reason === 'wrong_kind'
            ? (itemKind === 'module'
              ? '✕ 武装请放入装备区(武器库)或母港仓库'
              : (itemKind === 'rig'
                ? '✕ 装备舱请拖入「⚔️ 装备舱」槽位换装，或放回母港仓库'
                : (itemKind === 'pack'
                  ? '✕ 货舱背包请拖入「🎒 货舱槽」换装，或放回母港仓库'
                  : '✕ 货品放货舱/保险箱/仓库；弹药可放入装备区(武器库)与火炮联动！')))
            : (reason === 'gold' ? `✕ 金币不足 (需 ${G.formatGold(d.buyPrice)})` : (bc.key === 'safe' ? `✕ 保险箱格子不够（在港口设施升级）` : `✕ 空间重叠${rotTip}`));
          this._renderGhostCard(pill, 'bad');
        }
        return;
      }

      // 1.2) 搜刮物资箱模式下：检测将自己船上的物资反向放入残骸箱，或在箱内整理位置！
      if (this.activeModal === 'crate' && this.world.activeCrateId) {
        const activeCrate = this.world.getCrateById(this.world.activeCrateId);
        if (activeCrate) {
          const crateBoards = [
            { zone: 'armory', el: $('crate-armory-board'), cols: activeCrate.armoryCols || 6, rows: activeCrate.armoryRows || 4, items: activeCrate.armoryItems || [], label: '敌船武器库' },
            { zone: 'cargo',  el: $('crate-board'),        cols: activeCrate.cols, rows: activeCrate.rows, items: activeCrate.items || [], label: '物资箱' },
          ];
          for (const cc of crateBoards) {
            const cRect = hitRect(cc.el, 6);
            if (!cRect || cc.cols <= 0 || cc.rows <= 0) continue;
            const cellPx = Number(cc.el.dataset.cellPx) || d.cellPx || 44;
            const gx = Math.max(0, Math.min(Math.max(0, cc.cols - d.w), Math.round((cx - cRect.left) / cellPx - d.w / 2)));
            const gy = Math.max(0, Math.min(Math.max(0, cc.rows - d.h), Math.round((cy - cRect.top) / cellPx - d.h / 2)));
            const accepts = this.world.crateAcceptsKind(cc.zone, itemKind);
            const ignoreUid = d.source === 'crate' ? (d.uid || -1) : -1;
            const mergeTarget = !activeCrate.isShared && accepts && itemKind === 'ammo'
              ? cc.items.find((it) => it.uid !== ignoreUid && it.revealed && it.kind === 'ammo' && it.id === d.itemId && it.x === gx && it.y === gy && (it.qty || 0) < (it.maxStack || 60))
              : null;
            const canPut = accepts && (!!mergeTarget || this.world.canPlaceInCrate(activeCrate, cc.zone, gx, gy, d.w, d.h, ignoreUid));

            for (let dy = 0; dy < d.h; dy++) {
              for (let dx = 0; dx < d.w; dx++) {
                const c = cc.el.querySelector(`.cg-cell[data-gx="${gx + dx}"][data-gy="${gy + dy}"]`);
                if (c) c.classList.add(canPut ? 'preview-ok' : 'preview-bad');
              }
            }
            if (canPut) {
              d.hoverAction = {
                type: d.source === 'crate' ? 'crate_move' : 'crate_deposit',
                crateId: activeCrate.id,
                zone: cc.zone,
                gx,
                gy,
                mergeUid: mergeTarget ? mergeTarget.uid : null,
              };
              const pill = mergeTarget
                ? `📦 松手合并弹药到${cc.label}`
                : (d.source === 'crate' ? `✓ 松手整理${cc.label}位置${rotTip}` : `📦 松手把船上物资放入${cc.label}${rotTip}`);
              this._renderGhostCard(pill, 'good');
            } else {
              const reason = !accepts ? 'wrong_kind' : 'space';
              d.hoverAction = { type: 'crate_invalid', reason, zone: cc.zone };
              const pill = reason === 'wrong_kind'
                ? '✕ 敌船武器库仅放火炮/火药，货品请拖入下方物资箱！'
                : `✕ ${cc.label}此处空间不足${rotTip}`;
              this._renderGhostCard(pill, 'bad');
            }
            return;
          }
        }
      }

      // 1.5) 母港模式下检测拖到仓库楼层标签 (1层~4层) 跨层存放！
      const floorBar = $('stash-floor-bar');
      if (this.world.mode === 'harbor' && d.source !== 'shop' && d.source !== 'crate' && floorBar && floorBar.querySelectorAll) {
        for (const tab of floorBar.querySelectorAll('.floor-tab')) {
          if (hitRect(tab, 4)) {
            const fIdx = Number(tab.dataset.stashFloor);
            if (!Number.isNaN(fIdx) && !(d.source === 'stash' && fIdx === this.world.activeStashFloor)) {
              tab.classList.add('drop-hover');
              d.hoverAction = { type: 'stash_floor', floorIdx: fIdx, uid: d.uid };
              this._renderGhostCard(`📦 松手移至仓库第 ${fIdx + 1} 层`, 'good');
              return;
            }
          }
        }
      }

      // 2) 检测悬停在母港卖出区 (#sell-drop-zone)
      const scale = $('sell-drop-zone');
      if (d.source !== 'shop' && d.source !== 'crate' && (this.world.mode === 'harbor' || this.world.dockedPort) && hitRect(scale, 6)) {
        scale.classList.add('drop-hover');
        const srcGrid = this._findGridForUid(d.uid);
        const it = srcGrid ? (srcGrid.items.find((i) => i.uid === d.uid) || srcGrid.holding.find((i) => i.uid === d.uid)) : null;
        if (it) {
          const meta = this.assets.getItemMeta(it.id);
          const gain = this.world.getHarborItemSellValue(it);
          const st = $('sell-scale-title');
          const ss = $('sell-scale-sub');
          if (st) st.textContent = `松手卖出「${meta.name}」= +${G.formatGold(gain)}`;
          if (ss) ss.textContent = '松开鼠标立即成交并计入母港金库';
          d.hoverAction = { type: 'sell', uid: it.uid };
          this._renderGhostCard(`⚖️ 松手卖出 +${G.formatGold(gain)}`, 'good');
          return;
        }
      }

      // 2.5) 战区模式下检测拖到窗口外海面直接抛弃！
      if (this.world.mode === 'raid' && d.source !== 'shop' && d.source !== 'crate') {
        const winEl = $('modal-win');
        const winRect = winEl ? winEl.getBoundingClientRect() : null;
        const outsideWin = winRect && winRect.width > 0 && winRect.height > 0
          && (cx < winRect.left + 4 || cx > winRect.right - 4 || cy < winRect.top + 4 || cy > winRect.bottom - 4);
        if (outsideWin) {
          const srcGrid = this._findGridForUid(d.uid);
          const it = srcGrid ? (srcGrid.items.find((i) => i.uid === d.uid) || srcGrid.holding.find((i) => i.uid === d.uid)) : null;
          if (it) {
            const meta = this.assets.getItemMeta(it.id);
            d.hoverAction = { type: 'discard', uid: it.uid };
            this._renderGhostCard(`🌊 松手直接抛弃「${meta ? meta.name.slice(0, 6) : ''}」入海`, 'bad');
            return;
          }
        }
      }

      // 3) 检测悬停在整理托盘 (#hold-tray-zone / #armory-tray-zone)
      const holdTray = $('hold-tray-zone');
      if ((d.source === 'hold' || d.source === 'safe') && hitRect(holdTray, 6)) {
        holdTray.classList.add('drop-hover');
        d.hoverAction = { type: 'tray', targetKey: 'cargo', uid: d.uid };
        this._renderGhostCard('🪵 松手暂存到货舱整理托盘', 'good');
        return;
      }
      const armTray = $('armory-tray-zone');
      if (d.source === 'armory' && hitRect(armTray, 6)) {
        armTray.classList.add('drop-hover');
        d.hoverAction = { type: 'tray', targetKey: 'armory', uid: d.uid };
        this._renderGhostCard('🪵 松手暂存到武器整备托盘', 'good');
        return;
      }

      // 4) 空白区浮空提示
      const hint = d.source === 'shop'
        ? `拖进右侧货舱买入 (${d.buyPrice}G)${rotTip}`
        : (d.source === 'crate'
          ? `拖进右侧「🎒 货舱 / ⚔️ 武器库 / 🔐 保险箱」${rotTip}`
          : (d.source === 'stash' && itemKind === 'rig'
            ? '⚔️ 拖入右侧「⚔️ 装备舱」槽位直接更换'
            : (d.source === 'stash' && itemKind === 'pack'
              ? '🎒 拖入右侧「🎒 货舱槽」直接更换'
              : (this.world.mode === 'raid'
                ? `拖入空位${this.activeModal === 'crate' ? ' / 左侧物资箱' : ''} · 拖到抛弃区或窗外海面直接丢弃${rotTip}`
                : `拖到空格排布${this.world.dockedPort ? ' · 拖上黄金天平卖出' : ''}${rotTip}`))));
      this._renderGhostCard(hint, '');
    }

    _rotateActiveDrag() {
      const d = this.dragState;
      if (!d || !d.active) return;
      if (d.baseW === d.baseH) {
        this.showToast('该物品为正方形格子，无需旋转', 'info');
        return;
      }
      d.rotated = !d.rotated;
      d.w = d.rotated ? d.baseH : d.baseW;
      d.h = d.rotated ? d.baseW : d.baseH;
      this.sound.playSnap(false);
      this._updateItemDrag(d.lastX, d.lastY);
    }

    _finishItemDrag(cx, cy) {
      const d = this.dragState;
      if (!d) return;
      if (!d.active) {
        this.dragState = null;
        return;
      }
      this._updateItemDrag(cx, cy);
      this._suppressClickUntil = Date.now() + 200;
      const action = d.hoverAction;
      const port = this.world.dockedPort;
      let shouldRefresh = false;

      if (action && action.type === 'equip_ship' && this.world.mode === 'harbor') {
        const res = this.world.selectDockedShip(action.shipUid);
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'equip_rig' && this.world.mode === 'harbor') {
        const res = this.world.equipRigFromStash(action.uid);
        if (res.ok && this.selectedUid === action.uid) this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'equip_pack' && this.world.mode === 'harbor') {
        const res = this.world.equipPackFromStash(action.uid);
        if (res.ok && this.selectedUid === action.uid) this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'unequip_rig' && this.world.mode === 'harbor') {
        const res = this.world.unequipRigToStash(action.floorIdx);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'unequip_pack' && this.world.mode === 'harbor') {
        const res = this.world.unequipPackToStash(action.floorIdx);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'board') {
        const destGrid = this._getGridByKey(action.targetKey);
        const prevSyn = this.world.getCombinedEval().stats.synergyCount;

        if (d.source === 'shop' && port && destGrid) {
          const result = this.world.buyGood(port.id, d.itemId, destGrid, { ...action, rotated: d.rotated });
          if (!result.ok) this.showToast(result.msg, 'warn');
          else {
            const evNow = result.ev;
            this.selectedUid = result.item.uid;
            this.sound.playCoin(1);
            this.sound.playSnap(evNow.stats.synergyCount > prevSyn);
            const meta = this.assets.getItemMeta(d.itemId);
            if (evNow.stats.synergyCount > prevSyn) {
              this.showToast(`✨ 拖入买入「${meta.name}」并触发新连携（×${evNow.stats.synergyCount}）！`, 'gold');
            }
            shouldRefresh = true;
          }
        } else if (d.source === 'crate' && destGrid) {
          const crate = this.world.getCrateById(d.crateId);
          const allCrate = crate ? [...(crate.armoryItems || []), ...crate.items] : [];
          const cItem = allCrate.find((i) => i.uid === d.uid && i.revealed) || null;
          if (cItem && destGrid.acceptsKind(cItem.kind)) {
            if (crate.isShared) {
              const res = this.world.takeSharedItem(crate, cItem, destGrid, { ...action, rotated: d.rotated });
              if (!res.ok) this.showToast(res.msg, 'warn');
            } else if (action.mergeUid && cItem.kind === 'ammo') {
              const targetStack = destGrid.items.find((i) => i.uid === action.mergeUid);
              if (targetStack) {
                const room = (targetStack.maxStack || 60) - (targetStack.qty || 0);
                const take = Math.min(room, cItem.qty || 1);
                if (take > 0) {
                  targetStack.qty += take;
                  cItem.qty = (cItem.qty || 1) - take;
                  if (cItem.qty <= 0) this.world.removeCrateItem(d.crateId, d.uid);
                  destGrid.invalidate();
                  this.sound.playSnap(true);
                  shouldRefresh = true;
                }
              }
            } else if (destGrid.canPlace(action.gx, action.gy, d.w, d.h)) {
              this.world.removeCrateItem(d.crateId, d.uid);
              const fresh = destGrid.makeItem(cItem.id, {
                originPort: 'wreck_crate', originX: crate.x, originY: crate.y, buyPrice: 0, qty: cItem.qty, hpLeft: cItem.hpLeft,
              });
              destGrid.insertItemAt(fresh, action.gx, action.gy, d.rotated);
              const evNow = this.world._recalcPlayerStats(false);
              this.selectedUid = fresh.uid;
              const tier = G.getItemTier(fresh.id);
              this.sound.playCoin(tier.id >= 5 ? 4 : 2);
              this.sound.playSnap(evNow.stats.synergyCount > prevSyn);
              shouldRefresh = true;
            }
          }
        } else if (destGrid) {
          const srcGrid = this._findGridForUid(d.uid);
          const srcItem = srcGrid ? (srcGrid.items.find((i) => i.uid === d.uid) || srcGrid.holding.find((i) => i.uid === d.uid)) : null;
          if (action.mergeUid && srcItem && srcItem.kind === 'ammo') {
            const targetStack = destGrid.items.find((i) => i.uid === action.mergeUid);
            if (targetStack) {
              const room = (targetStack.maxStack || 60) - (targetStack.qty || 0);
              const take = Math.min(room, srcItem.qty || 1);
              if (take > 0) {
                targetStack.qty += take;
                srcItem.qty = (srcItem.qty || 1) - take;
                if (srcItem.qty <= 0) srcGrid.removeItem(srcItem.uid);
                srcGrid.invalidate();
                destGrid.invalidate();
                this.sound.playSnap(true);
                shouldRefresh = true;
              }
            }
          } else if (srcGrid === destGrid) {
            if (destGrid.moveItem(d.uid, action.gx, action.gy, d.rotated)) {
              const evNow = this.world._recalcPlayerStats(false);
              this.selectedUid = d.uid;
              this.sound.playSnap(evNow.stats.synergyCount > prevSyn);
              shouldRefresh = true;
            }
          } else if (srcGrid && srcItem && destGrid.acceptsKind(srcItem.kind)) {
            if (destGrid.canPlace(action.gx, action.gy, d.w, d.h)) {
              const moved = srcGrid.removeItem(d.uid);
              if (moved) {
                destGrid.insertItemAt(moved, action.gx, action.gy, d.rotated);
                this.world._recalcPlayerStats(false);
                this.selectedUid = moved.uid;
                this.sound.playSnap(true);
                shouldRefresh = true;
              }
            }
          }
        }
      } else if (action && action.type === 'crate_deposit') {
        const srcGrid = this._findGridForUid(d.uid);
        const res = this.world.putItemIntoCrate(action.crateId, action.zone, srcGrid, d.uid, action.gx, action.gy, d.rotated, action.mergeUid);
        if (res.ok && this.selectedUid === d.uid) this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'crate_move') {
        const res = this.world.moveCrateItem(action.crateId, action.zone, d.uid, action.gx, action.gy, d.rotated, action.mergeUid);
        if (!res.ok) this.showToast(res.msg, 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'crate_invalid') {
        const msg = action.reason === 'wrong_kind'
          ? '敌船武器库仅放火炮/配件/火药，普通货品请放入下方物资箱！'
          : '物资箱此处空间不足！拖中按 R 或右键可旋转 90°';
        this.showToast(msg, 'warn');
      } else if (action && action.type === 'board_invalid') {
        const msg = action.reason === 'wrong_kind'
          ? '目标容器不接受该类物品（武装舱/货舱请拖入左侧对应替换槽，火炮与火药放武器库，货品放货舱/保险箱/仓库）'
          : (action.reason === 'gold' ? '金币不足！' : '此处空间不足！拖中按 R 或右键可旋转 90°');
        this.showToast(msg, 'warn');
      } else if (action && action.type === 'stash_floor' && this.world.mode === 'harbor') {
        const srcGrid = this._findGridForUid(action.uid);
        const res = this.world.moveItemToStashFloor(srcGrid, action.uid, action.floorIdx);
        if (res.ok && this.selectedUid === action.uid) this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        shouldRefresh = true;
      } else if (action && action.type === 'discard' && this.world.mode === 'raid') {
        const srcGrid = this._findGridForUid(action.uid);
        const gKey = this._getGridKeyForGrid(srcGrid);
        if (gKey) {
          const res = this.world.discardRaidItem(gKey, action.uid);
          if (res.ok) {
            if (this.selectedUid === action.uid) this.selectedUid = null;
            this.showToast(res.msg, 'warn');
            shouldRefresh = true;
          }
        }
      } else if (action && action.type === 'sell' && (this.world.mode === 'harbor' || port)) {
        const srcGrid = this._findGridForUid(action.uid);
        const gridKey = this._getGridKeyForGrid(srcGrid) || 'cargo';
        const res = this.world.sellHarborItem(gridKey, action.uid);
        if (res.ok) {
          if (this.selectedUid === action.uid) this.selectedUid = null;
          this.showToast(res.msg, 'gold');
          shouldRefresh = true;
        }
      } else if (action && action.type === 'tray') {
        const srcGrid = this._findGridForUid(action.uid);
        const destGrid = this._getGridByKey(action.targetKey);
        if (srcGrid && destGrid) {
          const it = srcGrid.removeItem(action.uid);
          if (it) {
            destGrid.holding.push(it);
            destGrid.invalidate();
            this.world._recalcPlayerStats(false);
            this.sound.playSnap(false);
            shouldRefresh = true;
          }
        }
      }

      this._cancelItemDrag();
      if (shouldRefresh) this._refreshActiveCargoView();
    }

    _cancelItemDrag() {
      const d = this.dragState;
      if (d && d.originEl) d.originEl.classList.remove('is-lifted');
      for (const bid of ['stash-board', 'cg-board', 'safe-board', 'armory-board', 'crate-board', 'crate-armory-board']) {
        const b = this._scopeEl(bid);
        if (b) b.classList.remove('dragging');
      }
      for (const slotId of ['slot-ship', 'slot-rig', 'slot-pack']) {
        const sl = this._scopeEl(slotId);
        if (sl) sl.classList.remove('drop-ready', 'drop-hover');
      }
      const scale = this._scopeEl('sell-drop-zone');
      if (scale) scale.classList.remove('drop-ready', 'drop-hover');
      const discardZone = this._scopeEl('discard-drop-zone');
      if (discardZone) discardZone.classList.remove('drop-ready', 'drop-hover');
      const floorBar = this._scopeEl('stash-floor-bar');
      if (floorBar && floorBar.querySelectorAll) {
        floorBar.querySelectorAll('.floor-tab').forEach((t) => t.classList.remove('drop-ready', 'drop-hover'));
      }
      for (const tid of ['hold-tray-zone', 'armory-tray-zone']) {
        const t = $(tid);
        if (t) t.classList.remove('drop-hover');
      }
      this._clearDragHoverVisuals();
      const ghost = $('drag-ghost');
      if (ghost) {
        ghost.style.display = 'none';
        ghost.style.transform = '';
      }
      this.dragState = null;
    }

    _refreshActiveCargoView() {
      this._hideItemTooltip();
      if (this.world.mode === 'harbor' && !this.activeModal) {
        this.renderHarborUI();
        return;
      }
      if (this.activeModal === 'port') this.renderPortModal();
      else if (this.activeModal === 'cargo') this.renderCargoPanel();
      else if (this.activeModal === 'armory') this.renderArmoryPanel();
      else if (this.activeModal === 'hideout') this.renderHideoutPanel();
      else if (this.activeModal === 'crate') this.renderCrateModal();
      this._lastAmmoSig = '';
      this._renderAmmoBar();
    }

    // ==================== 弹窗总控 ====================
    closeModal() {
      const wasSummary = this.activeModal === 'summary';
      this._cancelItemDrag();
      this._endPanelDrag();
      this.activeModal = null;
      this.world.activeCrateId = null;
      this.world.dockedPort = null;
      this.world.paused = false;
      this.selectedUid = null;
      this._modalOffset = { x: 0, y: 0 };
      const win = $('modal-win');
      if (win) win.style.transform = '';
      const bd = $('modal-backdrop');
      if (bd) {
        bd.classList.remove('live-search', 'raid-summary');
        bd.style.display = 'none';
        $('harbor-hub').inert = false;
        $('hud').inert = false;
        if (wasSummary && this.world.mode === 'harbor') $('btn-harbor-deploy').focus?.({ preventScroll: true });
      }
      if ($('modal-body')) $('modal-body').innerHTML = '';
      this._clearInputs();
      this._hideItemTooltip();
      this.world._recalcPlayerStats(false);
      this.world.saveGame();
    }

    _renderQuickSwitchTabs(activeKey) {
      const tabs = [
        { id: 'cargo', label: `🎒 货舱 & 保险箱 (${this.world.cargo.items.length + this.world.safeBox.items.length})` },
        { id: 'armory', label: `⚔️ 独立武器库 (${this.world.armory.items.length})` },
        { id: 'hideout', label: '🏛️ 船长特勤处 (升级基地)' },
      ];
      $('modal-tabs').innerHTML = tabs.map((t) =>
        `<button class="tab-btn ${activeKey === t.id ? 'active' : ''}" data-qtab="${t.id}">${t.label}</button>`
      ).join('');
      $('modal-tabs').querySelectorAll('.tab-btn').forEach((b) => {
        b.onclick = () => {
          const k = b.dataset.qtab;
          if (k === 'cargo') this.openCargoModal();
          else if (k === 'armory') this.openArmoryModal();
          else if (k === 'hideout') this.openHideoutModal();
        };
      });
    }

    openCargoModal() {
      this.activeModal = 'cargo';
      this.world.activeCrateId = null;
      this.world.paused = true;
      this.selectedUid = null;
      this._clearInputs();
      const bd = $('modal-backdrop');
      bd.classList.remove('live-search');
      bd.style.display = 'flex';
      $('modal-title').textContent = '战船整备舱 · 武器库 & 货舱背包 & 秘密保险箱 (B / Esc 返回)';
      $('modal-npc-bar').style.display = 'none';
      $('modal-tabs').innerHTML = '';
      this.renderCargoPanel();
    }

    openArmoryModal() {
      this.activeModal = 'armory';
      this.world.activeCrateId = null;
      this.world.paused = true;
      this.selectedUid = null;
      this._clearInputs();
      const bd = $('modal-backdrop');
      bd.classList.remove('live-search');
      bd.style.display = 'flex';
      $('modal-title').textContent = '⚔️ 独立武器库 & 舰船武装连携台（绝不占贸易货舱格！）';
      $('modal-npc-bar').style.display = 'none';
      this._renderQuickSwitchTabs('armory');
      this.renderArmoryPanel();
    }

    openHideoutModal() {
      this.activeModal = 'hideout';
      this.world.activeCrateId = null;
      this.world.paused = true;
      this.selectedUid = null;
      this._clearInputs();
      const bd = $('modal-backdrop');
      bd.classList.remove('live-search');
      bd.style.display = 'flex';
      $('modal-title').textContent = '🏛️ 船长特勤处 · 六大部门永久升级 & 海上工坊制造';
      $('modal-npc-bar').style.display = 'none';
      this._renderQuickSwitchTabs('hideout');
      this.renderHideoutPanel();
    }

    openCrateModal(crate) {
      if (!crate) return;
      if (crate.searchRadius && this.world.mpConnected && !this.world.getCrateById(crate.crateId)) {
        this.world.requestSharedIslandOpen(crate, (opened) => {
          if (opened) this.openCrateModal(opened);
        });
        return;
      }
      crate = this.world.beginCrateSearch(crate);
      if (!crate) return;
      this.activeModal = 'crate';
      this.world.paused = false; // 纯正三角洲实时不暂停！海面全速运转！
      this.selectedUid = null;
      this._lastRevealedUid = null;
      const bd = $('modal-backdrop');
      bd.classList.add('live-search');
      bd.style.display = 'flex';
      const gradeTag = crate.isIslandLoot ? '无人岛物资' : crate.grade === 'boss' ? '🔴 绝密红金宝库' : (crate.grade === 'elite' ? '🟣 精英军械残骸' : '📦 战船漂浮残骸');
      $('modal-title').textContent = `🔍 实时搜刮 · ${crate.name} [${gradeTag}]`;
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'none';
      this.renderCrateModal();
    }

    openPortModal(port) {
      this.activeModal = 'port';
      this.world.dockedPort = port;
      this.world.paused = true;
      this.portTab = 'market';
      this.selectedUid = null;
      this._clearInputs();
      this.sound.playHarborBell();
      // 进安全港自动扑灭火势并小幅休整；全部护航僚舰一并整修归队！检查是否有本港特快急单可即时交单领巨金！
      this.world.player.burnTimer = 0;
      this.world.healEscorts();
      if (port.zone === 'safe') {
        const bonusHeal = this.world.flagId === 'flag_sunhaven' ? 40 : 25;
        this.world.player.hp = Math.min(this.world.player.maxHp, this.world.player.hp + bonusHeal);
      }
      const delivered = this.world.checkCourierDelivery(port.id);
      if (delivered) {
        this.showToast(
          delivered.fast
            ? `⚡ 极速送达「${delivered.toName}」商行急单！含 20% 极速奖共获 +${delivered.payout} G！`
            : `⚡ 准时送达「${delivered.toName}」商行急单！获得报酬 +${delivered.payout} G！`,
          'gold'
        );
      }

      $('modal-backdrop').style.display = 'flex';
      $('modal-title').textContent = `🏝️ ${port.name} · ${port.zone === 'danger' ? '黑市危险港' : (port.zone === 'safe' ? '安全自由港' : '繁荣贸易港')}`;
      $('modal-npc-bar').style.display = 'flex';
      $('npc-portrait').src = this.assets.getPortraitSrc(port.npc);
      // 绘本故事感动态台词：感知突发商讯、大股东星级、携带传奇宝箱、夜海灯火与港口风土！
      const newsNow = this.economy.activeNews;
      const invLv = this.economy.getPortInvestLevel(port.id);
      const hasChest = this.world.cargo.items.some((i) => i.id === 'good_chest');
      let speech = port.greeting;
      if (newsNow && newsNow.port === port.id) {
        speech = `🔥 船长你来得太及时啦！本港此刻正值「${newsNow.title}」——${newsNow.text}`;
      } else if (hasChest) {
        speech = `✨ 哇哦！你货舱里那只金光闪闪的「满载藏宝箱」简直晃花我的眼！快在交易所顶部一键开箱爆金币吧！`;
      } else if (invLv >= 2) {
        speech = `🏛️ 尊贵的 Lv.${invLv} 商行大股东船长驾临「${port.name}」！全港特产库容已为你扩满，交货尊享 +${invLv * 6}% VIP 收购价！`;
      } else if (this.world.getTimeLabel().id === 'night') {
        speech = `🌙 星夜港湾的水灯亮起来啦！夜航不仅氛围迷人，在夜海摸金撤离开启藏宝箱还能额外白赚 +30% 赏金哦！`;
      } else {
        const lines = (G.PORT_LORE_GREETINGS && G.PORT_LORE_GREETINGS[port.id]) || [port.greeting];
        speech = lines[Math.floor((this.world.time + this.world.couriersCompleted) / 15) % lines.length];
      }
      $('npc-speech').textContent = speech;
      this.renderPortModal();
    }

    renderPortModal() {
      this._cancelItemDrag();
      const cargoCnt = this.world.cargo.items.length + (this.world.safeBox ? this.world.safeBox.items.length : 0);
      const armCnt = this.world.armory ? this.world.armory.items.length : 0;
      const tabs = [
        { id: 'market', label: '⚖️ 掌柜交易台' },
        { id: 'cargo', label: `🎒 货舱与保险箱 (${cargoCnt})` },
        { id: 'armory', label: `⚔️ 武器库 (${armCnt})` },
        { id: 'hideout', label: '🏛️ 特勤处' },
        { id: 'shipyard', label: '🚢 造船厂' },
        { id: 'tavern', label: '📜 行情与悬赏' },
      ];
      $('modal-tabs').innerHTML = tabs.map((t) =>
        `<button class="tab-btn ${this.portTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
      ).join('');
      $('modal-tabs').querySelectorAll('.tab-btn').forEach((b) => {
        b.onclick = () => { this.portTab = b.dataset.tab; this.selectedUid = null; this.renderPortModal(); };
      });

      if (this.portTab === 'market') this._renderMarketTab();
      else if (this.portTab === 'cargo') this.renderCargoPanel();
      else if (this.portTab === 'armory') this.renderArmoryPanel();
      else if (this.portTab === 'hideout') this.renderHideoutPanel();
      else if (this.portTab === 'shipyard') this._renderShipyardTab();
      else if (this.portTab === 'tavern') this._renderTavernTab();
    }

    // ==================== 共享胡桃木/保险箱/武器库网格 HTML & 物理拖拽绑定 ====================
    _sizePipsHtml(w, h) {
      const cells = Array.from({ length: w * h }, () => '<i></i>').join('');
      return `<span class="size-pips" style="grid-template-columns:repeat(${w}, 4px);">${cells}</span>`;
    }

    _tierPillHtml(itemId) {
      const tier = G.getItemTier ? G.getItemTier(itemId) : { id: 1, short: '白' };
      return `<span class="tier-pill t${tier.id}${tier.rainbow ? ' rainbow-pill' : ''}">${tier.short}</span>`;
    }

    _buildGridMarkup(opts) {
      const grid = opts.grid;
      const cellPx = opts.cellPx || 54;
      const boardId = opts.boardId || 'cg-board';
      const svgPreviewId = opts.svgPreviewId || 'cg-preview-svg';
      const extraClass = opts.extraClass || '';
      const portId = opts.portId || null;
      const ev = grid.evaluate();
      const combEv = this.world.getCombinedEval();
      const gridW = grid.cols * cellPx;
      const gridH = grid.rows * cellPx;
      if (boardId === 'cg-board') this._activeBoardCellPx = cellPx;

      const svgLines = ev.links.map((lk) => {
        const a = grid.items.find((i) => i.uid === lk.fromUid);
        const b = grid.items.find((i) => i.uid === lk.toUid);
        if (!a || !b) return '';
        const ax = (a.x + a.w / 2) * cellPx, ay = (a.y + a.h / 2) * cellPx;
        const bx = (b.x + b.w / 2) * cellPx, by = (b.y + b.h / 2) * cellPx;
        return `
          <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="${lk.color}" stroke-width="5" stroke-opacity="0.38" stroke-linecap="round"/>
          <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="${lk.color}" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="round"/>
          <circle cx="${(ax + bx) / 2}" cy="${(ay + by) / 2}" r="4.5" fill="${lk.color}" stroke="#0f121b" stroke-width="1.5"/>`;
      }).join('');

      let cellsHtml = '';
      for (let y = 0; y < grid.rows; y++) {
        for (let x = 0; x < grid.cols; x++) {
          cellsHtml += `<div class="cg-cell" data-gx="${x}" data-gy="${y}" style="left:${x * cellPx}px;top:${y * cellPx}px;width:${cellPx}px;height:${cellPx}px;"></div>`;
        }
      }

      const itemsHtml = grid.items.map((it) => {
        const meta = this.assets.getItemMeta(it.id);
        const tier = G.getItemTier ? G.getItemTier(it.id) : { id: 1, short: '白', color: '#cbd5e1' };
        const isSel = it.uid === this.selectedUid;
        const tags = ev.itemBonuses[it.uid]?.tags || [];
        const hasSyn = tags.length > 0;
        const tierLabel = it.id === 'good_seawater_filter' ? '3×3 绝密大红'
          : it.kind === 'good' && tier.id === 6 && it.baseW === 2 && it.baseH === 3 ? '2×3 红' : tier.short;
        let priceBadge = '';
        if (it.id === 'good_chest' && (portId === 'harbor' || this.world.mode === 'harbor')) {
          priceBadge = `<span class="cg-price-tag" style="color:#ffe494;border:1px solid #facc15;">可开启!</span>`;
        } else if (portId && portId !== 'harbor' && it.kind === 'good') {
          if (it.id === 'good_chest') {
            priceBadge = `<span class="cg-price-tag" style="color:#ff808e;border:1px solid #ff4757;">开箱!</span>`;
          } else {
            const sp = this.world.getSellPriceAdjusted(it, portId, combEv);
            priceBadge = `<span class="cg-price-tag">${G.goldHtml(sp)}</span>`;
          }
        }
        const qtyBadge = it.kind === 'ammo'
          ? `<span class="cg-qty">×${it.qty || 0}</span>`
          : (it.kind === 'kit' ? `<span class="cg-qty" style="color:${tier.color};">${Math.round(it.hpLeft || (G.REPAIR_KITS && G.REPAIR_KITS[it.id]?.maxHp) || 120)}HP</span>` : '');
        return `
          <div class="cg-item ${it.kind} tier-${tier.id} ${isSel ? 'selected' : ''} ${hasSyn ? 'synergized' : ''}"
               data-uid="${it.uid}" data-size="${it.w}x${it.h}" data-tip-item="${it.id}" data-tip-port="${portId || ''}"
               style="left:${it.x * cellPx + 2}px;top:${it.y * cellPx + 2}px;width:${it.w * cellPx - 4}px;height:${it.h * cellPx - 4}px;"
               aria-label="${meta.name} ${tier.name}品质 ${it.w}×${it.h}格">
            ${priceBadge}
            ${qtyBadge}
            <img src="${meta.file}" class="${it.rotated ? 'rot90' : ''}" />
            <span class="cg-lbl">${meta.name.slice(0, it.w >= 2 ? 6 : 4)}</span>
            <span class="cg-tier-dot${tier.rainbow ? ' rainbow-pill' : ''}" style="color:${tier.color}">${tierLabel}</span>
            ${hasSyn ? `<span class="cg-star">✨</span>` : ''}
          </div>`;
      }).join('');

      const boardHtml = `
        <div class="cg-board ${extraClass}" id="${boardId}" data-cell-px="${cellPx}" style="width:${gridW}px;height:${gridH}px;">
          ${cellsHtml}
          ${itemsHtml}
          <svg class="cg-svg" width="${gridW}" height="${gridH}" viewBox="0 0 ${gridW} ${gridH}">${svgLines}</svg>
          <svg class="cg-svg" id="${svgPreviewId}" width="${gridW}" height="${gridH}" viewBox="0 0 ${gridW} ${gridH}"></svg>
        </div>`;

      let trayHtml = '';
      if (opts.includeTray) {
        const trayId = opts.trayId || 'hold-tray-zone';
        const trayTitle = opts.trayTitle || `🪵 柜台整理托盘（${grid.holding.length} · 拖入暂存）`;
        const holdHtml = grid.holding.length === 0
          ? `<div class="hold-empty">把格子里的物品拖到这里暂存腾位，排好后再拖回舱内！</div>`
          : grid.holding.map((it) => {
            const meta = this.assets.getItemMeta(it.id);
            const tier = G.getItemTier ? G.getItemTier(it.id) : { id: 1, short: '白', color: '#cbd5e1' };
            const isSel = it.uid === this.selectedUid;
            return `
              <div class="hold-chip ${isSel ? 'selected' : ''}" style="border-color:${tier.color};" data-uid="${it.uid}" data-tray-src="${opts.traySrc || 'tray'}" data-tip-item="${it.id}">
                <img src="${meta.file}" />
                <span>${meta.name} (${it.baseW}×${it.baseH})</span>
              </div>`;
          }).join('');
        trayHtml = `
          <div class="hold-tray" id="${trayId}">
            <div class="tray-title">${trayTitle}</div>
            <div class="tray-items">${holdHtml}</div>
          </div>`;
      }

      return { ev, gridW, gridH, boardHtml, trayHtml };
    }

    _buildSelectedCardHtml(portId = null) {
      let selInfoHtml = `<div class="sel-hint">按住物品跨舱自由拖拽（拖中按 <b>R</b> 或 <b>右键</b> 旋转 90°）</div>`;
      if (!this.selectedUid) return selInfoHtml;
      const srcGrid = this._findGridForUid(this.selectedUid);
      if (!srcGrid) return selInfoHtml;
      const selItem = srcGrid.items.find((i) => i.uid === this.selectedUid) || srcGrid.holding.find((i) => i.uid === this.selectedUid);
      if (!selItem) return selInfoHtml;
      const meta = this.assets.getItemMeta(selItem.id);
      const tier = G.getItemTier ? G.getItemTier(selItem.id) : { id: 1, name: '普通', color: '#cbd5e1' };
      const combEv = this.world.getCombinedEval();
      const desc = itemDescription(selItem.id, meta);
      const activeTags = (combEv.itemBonuses[selItem.uid]?.tags || []).map(synergyLabel).join(' · ');
      const inHarbor = portId === 'harbor' || this.world.mode === 'harbor';
      const sellVal = inHarbor ? this.world.getHarborItemSellValue(selItem, combEv) : 0;
      const inSafe = srcGrid === this.world.safeBox;
      const canMoveSafe = (selItem.kind === 'good' || selItem.kind === 'ammo' || selItem.kind === 'kit') && srcGrid === this.world.cargo;
      const inStash = (this.world.stashFloors || [this.world.stash]).includes(srcGrid);
      const canEquipRig = inHarbor && selItem.kind === 'rig' && inStash;
      const canEquipPack = inHarbor && selItem.kind === 'pack' && inStash;
      const canOpenChest = inHarbor && selItem.id === 'good_chest';
      const extraTag = selItem.kind === 'ammo'
        ? ` · ×${selItem.qty}`
        : (selItem.kind === 'kit' ? ` · 剩${Math.round(selItem.hpLeft || selItem.maxHp || 120)}HP` : '');
      return `
        <div class="sel-card" style="border-color:${tier.color};max-width:100%;">
          <img src="${meta.file}" />
          <div class="sel-meta">
            <strong>${meta.name} ${this._tierPillHtml(selItem.id)} <small>[${selItem.w}×${selItem.h}${extraTag}]</small></strong>
            <p>${desc}</p>
            ${activeTags ? `<div class="sel-active">✨ 已生效：${activeTags}</div>` : ''}
          </div>
          <div class="sel-btns">
            ${canOpenChest ? `<button id="btn-open-chest-sel" class="px-btn sm gold">🎁 开启藏宝箱</button>` : ''}
            ${selItem.baseW !== selItem.baseH ? `<button id="btn-rot-sel" class="px-btn sm cyan">旋转(R)</button>` : ''}
            ${canEquipRig ? `<button id="btn-equip-rig" class="px-btn sm cyan">装备此武装舱</button>` : ''}
            ${canEquipPack ? `<button id="btn-equip-pack" class="px-btn sm gold">装备此背包</button>` : ''}
            ${canMoveSafe ? `<button id="btn-to-safe" class="px-btn sm" style="border-color:#ff4757;color:#ff9aa6;">锁进保险箱</button>` : ''}
            ${inSafe ? `<button id="btn-to-cargo" class="px-btn sm">移回货舱</button>` : ''}
            ${inHarbor ? `<button id="btn-sell-harbor-sel" class="px-btn sm gold">卖出 ${G.goldHtml(sellVal, '+')}</button>` : ''}
            ${!inHarbor && this.world.mode === 'raid' ? `<button id="btn-discard-sel" class="px-btn sm" style="border-color:#f25f5c;color:#ff8e8b;">🗑️ 丢弃入海</button>` : ''}
          </div>
        </div>`;
    }

    // ==================== 全场景统一「悬停动图战术提示卡」引擎 ====================
    _getTipEl() {
      let tipEl = $('cg-tooltip');
      if (!tipEl && typeof document !== 'undefined' && document.createElement) {
        tipEl = document.createElement('div');
        tipEl.id = 'cg-tooltip';
        if (document.body && document.body.appendChild) document.body.appendChild(tipEl);
      }
      return tipEl || null;
    }

    _initItemTooltipEngine() {
      this._tipLastKey = '';
      this._tipRenderCount = 0;
      if (this._tipEngineBound || typeof window === 'undefined' || !window.addEventListener) return;
      this._tipEngineBound = true;
      window.addEventListener('pointerover', (e) => this._onTipPointerOver(e));
      window.addEventListener('pointermove', (e) => this._onTipPointerMove(e));
      window.addEventListener('pointerout', (e) => this._onTipPointerOut(e));
      window.addEventListener('scroll', () => this._hideItemTooltip(), true);
    }

    _getItemDemo(itemId) {
      const demos = G.ITEM_DEMOS;
      return (demos && typeof demos === 'object' && itemId && demos[itemId]) ? demos[itemId] : null;
    }

    _isDemoCapable(itemId) {
      if (!itemId) return false;
      return !!(G.MODULES_DATA[itemId] || (G.REPAIR_KITS && G.REPAIR_KITS[itemId]) || (G.AMMO_TYPES && G.AMMO_TYPES[itemId]));
    }

    _itemTierNum(id) {
      const t = (id && G.getItemTier) ? G.getItemTier(id) : null;
      return (t && t.id) || (G.MODULES_DATA[id] && G.MODULES_DATA[id].tier) || 1;
    }

    _tipBadgeHtml(id, compact = false) {
      if (!this._isDemoCapable(id)) return '';
      return compact
        ? `<span class="tip-demo-chip" aria-hidden="true">▶</span>`
        : `<span class="tip-demo-badge" aria-hidden="true">▶ 悬停预览</span>`;
    }

    _findTipHost(node) {
      let el = node;
      let guard = 0;
      while (el && guard++ < 32) {
        if (el.dataset && el.dataset.tipItem) return el;
        el = el.parentElement || null;
      }
      return null;
    }

    _bestRepairKitId() {
      const kits = this.world.getCarriedRepairKits ? this.world.getCarriedRepairKits(false) : [];
      const top = kits && kits[0] && kits[0].item;
      return (top && G.REPAIR_KITS && G.REPAIR_KITS[top.id]) ? top.id : 'kit_t2';
    }

    _resolveHostTipItem(host, itemId) {
      if (!host) return itemId;
      if (host.id === 'btn-dash' && this.world.armory) {
        const equipped = (this.world.armory.items || []).find((i) => G.MODULES_DATA[i.id] && G.MODULES_DATA[i.id].unlocksDash);
        return equipped ? equipped.id : (itemId || 'mod_sail');
      }
      if (host.id === 'btn-repair') return this._bestRepairKitId();
      return itemId;
    }

    _findTipItemInstance(host) {
      const uid = Number(host && (host.dataset.tipUid || host.dataset.uid || host.dataset.crateUid));
      if (!uid) return null;
      if (host.dataset.crateUid) {
        const crate = this.world.getCrateById ? this.world.getCrateById(host.dataset.tipCrate || this.world.activeCrateId) : null;
        const list = crate ? [...(crate.armoryItems || []), ...(crate.items || [])] : [];
        return list.find((i) => i.uid === uid && i.revealed) || null;
      }
      const grids = [...(this.world.stashFloors || []), this.world.stash, this.world.cargo, this.world.safeBox, this.world.armory].filter(Boolean);
      for (const g of grids) {
        const found = (g.items || []).find((i) => i.uid === uid) || (g.holding || []).find((i) => i.uid === uid);
        if (found) return found;
      }
      return null;
    }

    _instanceTipDetail(it, portId) {
      const gd = G.GOODS_DATA && G.GOODS_DATA[it.id];
      const md = G.MODULES_DATA && G.MODULES_DATA[it.id];
      const ad = G.AMMO_TYPES && G.AMMO_TYPES[it.id];
      const kt = G.REPAIR_KITS && G.REPAIR_KITS[it.id];
      let wgt = 1;
      try { wgt = this.world.getItemWeight ? this.world.getItemWeight(it) : (gd ? gd.weight : (md ? md.weight : 1)); } catch (_) { wgt = (gd && gd.weight) || (md && md.weight) || 1; }
      let valStr = `装备区模块 · ${wgt}t`;
      if (it.kind === 'ammo' && ad) {
        valStr = `弹药 ×${it.qty || 0} · ${ad.penTier || ad.tier}级穿甲 · 贴火炮享联动`;
      } else if (it.kind === 'kit' && kt) {
        valStr = `剩余 ${Math.round(it.hpLeft || kt.maxHp)}/${kt.maxHp}HP · 维修 ${kt.healPerSec}/s`;
      } else if (it.kind === 'rig') {
        valStr = `装备舱 · 拖入「⚔️ 装备舱」槽更换`;
      } else if (it.kind === 'pack') {
        valStr = `货舱背包 · 拖入「🎒 货舱槽」更换`;
      } else if (it.kind === 'good' && this.world.getSellPriceAdjusted) {
        const curP = this.world.getSellPriceAdjusted(it, portId || 'port_sunhaven', this.world.getCombinedEval());
        valStr = portId && portId !== 'harbor' ? `本港估价 ${G.goldHtml(curP)}` : `基准估值约 ${G.goldHtml(curP)}`;
      }
      const dragHint = it.id === 'good_chest' && this.world.mode === 'harbor'
        ? '（🎁 在仓库/船舱双击或点「开启藏宝箱」直接爆金币+惊喜珍宝！）'
        : (it.kind === 'rig'
          ? '（拖入右侧「⚔️ 装备舱」槽直接更换，或双击装备）'
          : (it.kind === 'pack'
            ? '（拖入右侧「🎒 货舱槽」直接更换，或双击装备）'
            : (it.kind === 'kit'
              ? '（按 F 修血，满血后再按 F 修甲）'
              : (it.kind === 'ammo'
                ? '（拖入装备区紧贴火炮触发射速/增伤联动！）'
                : (it.kind === 'good' ? '（可拖入秘密保险箱）' : '')))));
      let activeTags = [];
      try {
        const ev = this.world.getCombinedEval();
        activeTags = ((ev.itemBonuses && ev.itemBonuses[it.uid] && ev.itemBonuses[it.uid].tags) || []).map(synergyLabel);
      } catch (_) { activeTags = []; }
      return { valStr, dragHint, activeTags };
    }

    _buildHostTipExtra(host, itemId) {
      const extra = { uid: '' };
      if (!host || !host.dataset) return extra;
      if (host.dataset.crateUid) {
        const it = this._findTipItemInstance(host);
        if (it) {
          const det = this._instanceTipDetail(it, null);
          extra.uid = String(it.uid);
          extra.valStr = det.valStr;
          extra.activeTags = [];
          extra.wText = `${it.w}×${it.h} 格`;
          extra.subText = '🖱️ 按住拖入右侧对应舱位，或双击极速装走';
        }
        return this._finalizeTipExtra(host, extra);
      }
      if (host.dataset.uid && !host.dataset.selAmmo) {
        const it = this._findTipItemInstance(host);
        if (it) {
          const portId = host.dataset.tipPort || (this.world.mode === 'harbor' ? 'harbor' : null);
          const det = this._instanceTipDetail(it, portId);
          extra.uid = String(it.uid);
          extra.valStr = det.valStr;
          extra.activeTags = det.activeTags;
          extra.wText = `${it.w}×${it.h} 格`;
          extra.subText = det.activeTags.length
            ? `✋ 按住自由拖动 · R/右键原地旋转${det.dragHint}`
            : `✋ 按住自由拖动${det.dragHint} · R/右键旋转`;
          return this._finalizeTipExtra(host, extra);
        }
      }
      if (host.dataset.selAmmo) {
        const aid = host.dataset.selAmmo;
        const ad = G.AMMO_TYPES && G.AMMO_TYPES[aid];
        if (ad) {
          const cnt = (this.world.getAmmoCounts(false) || {})[aid] || 0;
          const idx = (G.AMMO_ORDER || []).indexOf(aid);
          extra.wText = idx >= 0 ? `快捷键 [${idx + 1}]` : '弹药';
          extra.valStr = `随船余量 ${cnt} 发 · ${ad.penTier || ad.tier}级穿甲 · 伤害 ${Math.round(ad.dmgMult * 100)}% · 破甲 ${Math.round((ad.armorPen || 0) * 100)}%`;
          extra.subText = cnt > 0 ? '🖱️ 点击切换为该弹药 · 或按数字键 1~7 快速切换' : '⚠️ 弹药已耗尽！回港补充或工坊制造后可使用';
        }
        return this._finalizeTipExtra(host, extra);
      }
      if (host.id === 'btn-dash' || host.id === 'btn-smoke' || host.id === 'btn-mine' || host.id === 'btn-repair') {
        const ev = this.world.getCombinedEval ? (this.world.getCombinedEval().stats || {}) : {};
        const p = this.world.player || {};
        if (host.id === 'btn-dash') {
          extra.wText = 'Space';
          extra.valStr = `疾驰突进 · 基础冷却 3.8s${p.dashCd > 0.05 ? ` · 当前冷却 ${p.dashCd.toFixed(1)}s` : ''}`;
          extra.subText = ev.hasDashMod ? '✅ 模块已就绪：按 Space 或右键触发疾驰' : '🔒 未装备：在武器库放入【疾风副帆】或【蒸汽涡轮】解锁';
        } else if (host.id === 'btn-smoke') {
          extra.wText = '快捷键 Q';
          extra.valStr = `海雾烟幕 · 基础冷却 13s${p.smokeCd > 0.05 ? ` · 当前冷却 ${p.smokeCd.toFixed(1)}s` : ''}`;
          extra.subText = ev.hasSmokeMod ? '✅ 模块已就绪：按 Q 释放烟幕掩护维修或撤离' : '🔒 未装备：在武器库放入【海雾烟幕发生器】解锁';
        } else if (host.id === 'btn-mine') {
          extra.wText = '快捷键 E';
          extra.valStr = `追踪鱼雷 · 基础冷却 9.5s${p.mineCd > 0.05 ? ` · 当前冷却 ${p.mineCd.toFixed(1)}s` : ''}`;
          extra.subText = ev.hasTorpedoMod ? '✅ 模块已就绪：按 E 投放高爆追踪鱼雷' : '🔒 未装备：在武器库放入【潜航鱼雷水雷架】解锁';
        } else {
          const kits = this.world.getCarriedRepairKits ? this.world.getCarriedRepairKits(false) : [];
          extra.wText = '快捷键 F';
          extra.valStr = `携带维修包 ×${kits.length} · 自动消耗最高品质修包`;
          extra.subText = (kits.length || (this.world.repairChannel && this.world.repairChannel.active))
            ? '✅ 按 F 修血，满血后再按 F 修甲；读条中再按 F 取消'
            : '🔒 未携带可用维修包：军需市集或工坊补给后可使用';
        }
        return this._finalizeTipExtra(host, extra);
      }
      return this._finalizeTipExtra(host, extra);
    }

    _finalizeTipExtra(host, extra) {
      if (host && host.dataset) {
        if (host.dataset.tipW) extra.wText = host.dataset.tipW;
        if (host.dataset.tipVal) extra.valStr = host.dataset.tipVal;
        if (host.dataset.tipSub) extra.subText = host.dataset.tipSub;
      }
      return extra;
    }

    _onTipPointerOver(e) {
      if (this.dragState && this.dragState.active) { this._hideItemTooltip(); return; }
      const host = this._findTipHost(e && e.target);
      if (!host) return;
      if (e.relatedTarget && this._findTipHost(e.relatedTarget) === host) return;
      const rawId = host.dataset.tipItem;
      const itemId = this._resolveHostTipItem(host, rawId);
      this._showItemTooltip(itemId, e, this._buildHostTipExtra(host, itemId));
    }

    _onTipPointerMove(e) {
      if (this.dragState && this.dragState.active) { this._hideItemTooltip(); return; }
      const host = this._findTipHost(e && e.target);
      if (!host) {
        const tipEl = $('cg-tooltip');
        if (tipEl && tipEl.style && tipEl.style.display === 'block') this._hideItemTooltip();
        return;
      }
      const itemId = this._resolveHostTipItem(host, host.dataset.tipItem);
      const tipEl = this._getTipEl();
      const uidHint = String(host.dataset.uid || host.dataset.crateUid || '');
      if (tipEl && tipEl.style && tipEl.style.display === 'block' && tipEl.dataset
        && tipEl.dataset.itemId === itemId && (tipEl.dataset.tipUid || '') === uidHint) {
        this._positionItemTooltip(e);
        return;
      }
      this._showItemTooltip(itemId, e, this._buildHostTipExtra(host, itemId));
    }

    _onTipPointerOut(e) {
      const host = this._findTipHost(e && e.target);
      if (!host) return;
      const nextHost = e && e.relatedTarget ? this._findTipHost(e.relatedTarget) : null;
      if (nextHost === host) return;
      if (!nextHost) this._hideItemTooltip();
    }

    _hideItemTooltip() {
      this._tipLastKey = '';
      const tipEl = $('cg-tooltip');
      if (tipEl && tipEl.style) tipEl.style.display = 'none';
    }

    _positionItemTooltip(evt) {
      const tipEl = this._getTipEl();
      if (!tipEl) return;
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280;
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 720;
      const tw = Math.min(tipEl.offsetWidth || 316, Math.max(120, vw - 16));
      const th = Math.min(tipEl.offsetHeight || 320, Math.max(120, vh - 16));
      const cx = (evt && typeof evt.clientX === 'number') ? evt.clientX : Math.round(vw / 2);
      const cy = (evt && typeof evt.clientY === 'number') ? evt.clientY : Math.round(vh / 2);
      const margin = 8, gap = 18;
      let left = cx + gap;
      if (left + tw > vw - margin) left = cx - tw - gap;
      let top = cy + 14;
      if (top + th > vh - margin) top = cy - th - 14;
      left = Math.max(margin, Math.min(left, Math.max(margin, vw - tw - margin)));
      top = Math.max(margin, Math.min(top, Math.max(margin, vh - th - margin)));
      tipEl.style.left = Math.round(left) + 'px';
      tipEl.style.top = Math.round(top) + 'px';
    }

    _showItemTooltip(itemId, evt, extra = {}) {
      if (!itemId || (this.dragState && this.dragState.active)) { this._hideItemTooltip(); return; }
      const tipEl = this._getTipEl();
      if (!tipEl) return;
      const meta = (this.assets && this.assets.getItemMeta) ? this.assets.getItemMeta(itemId) : null;
      const demo = this._getItemDemo(itemId);
      if (!meta && !demo) { this._hideItemTooltip(); return; }
      const name = meta ? meta.name : itemId;
      const tier = (G.getItemTier && G.getItemTier(itemId)) || { id: 1, name: '普通', color: '#cbd5e1' };
      const valStr = extra.valStr || '';
      const wText = extra.wText || (meta && meta.size ? `${meta.size[0]}×${meta.size[1]} 格` : '');
      const activeTags = (extra.activeTags || []).map((s) => synergyLabel(String(s)));
      const subText = extra.subText || '';
      const safeGif = demo && demo.gif ? String(demo.gif).replace(/[^a-zA-Z0-9_\-./]/g, '') : '';
      const demoKey = demo ? `${safeGif}~${demo.keyBadge || ''}~${demo.effectTag || ''}~${demo.howToUse || ''}~${Array.isArray(demo.stats) ? demo.stats.join(',') : ''}` : 'plain';
      const key = [itemId, extra.uid || '', valStr, wText, activeTags.join(','), subText, demoKey].join('|');

      if (key !== this._tipLastKey) {
        const esc = (s) => escapeText(s).replaceAll('"', '&quot;').replaceAll("'", '&#39;');
        const desc = (meta ? itemDescription(itemId, meta) : '') || '';
        const statList = demo && Array.isArray(demo.stats) ? demo.stats : [];
        let html = `<div class="tip-qbar" style="background:linear-gradient(90deg, ${tier.color}, ${tier.color}88 60%, ${tier.color});"></div><div class="tip-pad">`;
        html += `<div class="tip-hd"><b style="color:${tier.color}">[${esc(tier.name)}] ${esc(name)}</b><span>${esc(wText)}</span></div>`;
        if (demo && safeGif) {
          html += `<div class="tip-gif-stage"><img class="tip-gif-img" src="${esc(safeGif)}" alt="${esc(name)}" />`;
          if (demo.keyBadge) html += `<span class="tip-gif-key">${esc(demo.keyBadge)}</span>`;
          if (demo.effectTag) html += `<span class="tip-gif-tag">${esc(demo.effectTag)}</span>`;
          html += `</div>`;
          if (demo.howToUse) html += `<div class="tip-usage"><b>用法</b><span>${esc(demo.howToUse)}</span></div>`;
          if (statList.length) html += `<div class="tip-stats">${statList.map((s) => `<i>${esc(s)}</i>`).join('')}</div>`;
        } else if (demo) {
          if (demo.effectTag || demo.keyBadge) html += `<div class="tip-stats">${demo.keyBadge ? `<i>${esc(demo.keyBadge)}</i>` : ''}${demo.effectTag ? `<i>${esc(demo.effectTag)}</i>` : ''}</div>`;
          if (Array.isArray(demo.stats) && demo.stats.length) html += `<div class="tip-stats">${demo.stats.map((s) => `<i>${esc(s)}</i>`).join('')}</div>`;
          if (demo.howToUse) html += `<div class="tip-usage"><b>用法</b><span>${esc(demo.howToUse)}</span></div>`;
        }
        if (desc) html += `<div class="tip-desc">${esc(desc)}</div>`;
        if (valStr) html += `<div class="tip-val">${esc(valStr)}</div>`;
        if (activeTags.length) html += `<div class="tip-act">✨ 已生效：${esc(activeTags.join(' · '))}</div>`;
        if (subText) html += `<div class="tip-sub">${esc(subText)}</div>`;
        html += `</div>`;
        tipEl.innerHTML = html;
        if (tipEl.dataset) {
          tipEl.dataset.itemId = itemId;
          tipEl.dataset.tipUid = String(extra.uid || '');
        }
        this._tipLastKey = key;
        this._tipRenderCount = (this._tipRenderCount || 0) + 1;
      }
      if (tipEl.style) tipEl.style.display = 'block';
      this._positionItemTooltip(evt);
    }

    _bindGridEvents(opts) {
      const board = this._scopeEl(opts.boardId);
      if (!board) return;
      const grid = opts.grid;
      const cellPx = opts.cellPx || 54;
      const sourceKey = opts.sourceKey || 'hold'; // 'hold' | 'safe' | 'armory'
      const portId = opts.portId || null;
      const combEv = this.world.getCombinedEval();

      this._getTipEl();
      const hideTip = () => this._hideItemTooltip();

      board.querySelectorAll('.cg-item').forEach((el) => {
        const uid = Number(el.dataset.uid);
        el.onmouseenter = (e) => {
          const it = grid.items.find((i) => i.uid === uid) || grid.holding.find((i) => i.uid === uid);
          if (!it) { hideTip(); return; }
          this._showItemTooltip(it.id, e, this._buildHostTipExtra(el, it.id));
        };
        el.onmousemove = (e) => {
          const tipEl = this._getTipEl();
          if (tipEl && tipEl.style.display === 'block' && tipEl.dataset.itemId) this._positionItemTooltip(e);
        };
        el.onmouseleave = () => hideTip();
        el.onmousedown = (e) => {
          if (e.button !== 0) return;
          const it = grid.items.find((i) => i.uid === uid);
          if (!it) return;
          e.preventDefault();
          this._beginItemDrag({
            source: sourceKey,
            itemId: it.id,
            uid: it.uid,
            baseW: it.baseW,
            baseH: it.baseH,
            rotated: it.rotated,
            originEl: el,
            portId,
            cellPx,
          }, e);
        };
        el.onclick = (e) => {
          e.stopPropagation();
          hideTip();
          if (Date.now() < this._suppressClickUntil) return;
          this.selectedUid = (this.selectedUid === uid) ? null : uid;
          this.sound.playSnap(false);
          this._refreshActiveCargoView();
        };
        el.ondblclick = (e) => {
          e.stopPropagation();
          hideTip();
          const it = grid.items.find((i) => i.uid === uid);
          if (!it) return;
          if (it.id === 'good_chest' && this.world.mode === 'harbor') {
            const gKey = this._getGridKeyForGrid(grid);
            const res = this.world.openTreasureChest(gKey, uid);
            this.selectedUid = null;
            this.showToast(res.msg, res.ok ? 'gold' : 'warn');
            if (res.ok && res.bonusItem && res.bonusTier && res.bonusTier.id >= 5) {
              this._showDeltaRevealBanner(res.bonusItem, res.bonusTier);
            }
            this.renderHarborUI();
          } else if (sourceKey === 'stash' && it.kind === 'rig' && this.world.mode === 'harbor') {
            const res = this.world.equipRigFromStash(uid);
            this.showToast(res.msg, res.ok ? 'gold' : 'warn');
            this.renderHarborUI();
          } else if (sourceKey === 'stash' && it.kind === 'pack' && this.world.mode === 'harbor') {
            const res = this.world.equipPackFromStash(uid);
            this.showToast(res.msg, res.ok ? 'gold' : 'warn');
            this.renderHarborUI();
          }
        };
        el.oncontextmenu = (e) => {
          e.preventDefault();
          hideTip();
          if (this.dragState && this.dragState.active) return;
          this.selectedUid = uid;
          if (grid.rotateItem(uid)) {
            this.sound.playSnap(false);
            this.world._recalcPlayerStats(false);
            this._refreshActiveCargoView();
          } else {
            this.showToast('原地旋转空间不足，按住拖到空位并按 R/右键旋转！', 'warn');
          }
        };
      });

      if (opts.trayId && $(opts.trayId)) {
        $(opts.trayId).querySelectorAll('.hold-chip').forEach((el) => {
          const uid = Number(el.dataset.uid);
          const traySrc = el.dataset.traySrc || 'tray';
          el.onmouseenter = (e) => {
            const it = grid.holding.find((i) => i.uid === uid);
            if (!it) { hideTip(); return; }
            this._showItemTooltip(it.id, e, this._buildHostTipExtra(el, it.id));
          };
          el.onmousemove = (e) => {
            const tipEl = this._getTipEl();
            if (tipEl && tipEl.style.display === 'block' && tipEl.dataset.itemId) this._positionItemTooltip(e);
          };
          el.onmouseleave = () => hideTip();
          el.onmousedown = (e) => {
            if (e.button !== 0) return;
            const it = grid.holding.find((i) => i.uid === uid);
            if (!it) return;
            e.preventDefault();
            this._beginItemDrag({
              source: traySrc,
              itemId: it.id,
              uid: it.uid,
              baseW: it.baseW,
              baseH: it.baseH,
              rotated: it.rotated,
              originEl: el,
              portId,
              cellPx,
            }, e);
          };
          el.onclick = () => {
            hideTip();
            if (Date.now() < this._suppressClickUntil) return;
            this.selectedUid = (this.selectedUid === uid) ? null : uid;
            this._refreshActiveCargoView();
          };
        });
      }

      const clearCellPreview = () => {
        board.querySelectorAll('.cg-cell.preview-ok, .cg-cell.preview-bad').forEach((c) => c.classList.remove('preview-ok', 'preview-bad'));
      };
      const showClickPreview = (gx, gy, uid) => {
        if (this.dragState && this.dragState.active) return;
        clearCellPreview();
        const srcGrid = this._findGridForUid(uid);
        if (!srcGrid) return;
        const it = srcGrid.items.find((i) => i.uid === uid) || srcGrid.holding.find((i) => i.uid === uid);
        if (!it || !grid.acceptsKind(it.kind)) return;
        const ok = grid.canPlace(gx, gy, it.w, it.h, srcGrid === grid ? it.uid : -1);
        for (let dy = 0; dy < it.h; dy++) {
          for (let dx = 0; dx < it.w; dx++) {
            const c = board.querySelector(`.cg-cell[data-gx="${gx + dx}"][data-gy="${gy + dy}"]`);
            if (c) c.classList.add(ok ? 'preview-ok' : 'preview-bad');
          }
        }
      };

      board.querySelectorAll('.cg-cell').forEach((cell) => {
        const gx = Number(cell.dataset.gx), gy = Number(cell.dataset.gy);
        cell.onmouseenter = () => { if (this.selectedUid) showClickPreview(gx, gy, this.selectedUid); };
        cell.onmouseleave = () => { if (!(this.dragState && this.dragState.active)) clearCellPreview(); };
        cell.onclick = () => {
          if (Date.now() < this._suppressClickUntil || !this.selectedUid) return;
          clearCellPreview();
          const srcGrid = this._findGridForUid(this.selectedUid);
          if (!srcGrid) return;
          const it = srcGrid.items.find((i) => i.uid === this.selectedUid) || srcGrid.holding.find((i) => i.uid === this.selectedUid);
          if (!it || !grid.acceptsKind(it.kind)) { this.showToast('物品类型与目标舱不匹配！', 'warn'); return; }
          const prevSyn = this.world.getCombinedEval().stats.synergyCount;
          let moved = false;
          if (srcGrid === grid) moved = grid.moveItem(this.selectedUid, gx, gy);
          else if (grid.canPlace(gx, gy, it.w, it.h)) {
            const removed = srcGrid.removeItem(this.selectedUid);
            if (removed) moved = grid.insertItemAt(removed, gx, gy, removed.rotated);
          }
          if (moved) {
            const newSyn = this.world._recalcPlayerStats(false).stats.synergyCount;
            this.sound.playSnap(newSyn > prevSyn);
            if (newSyn > prevSyn) this.showToast(`✨ 触发新连携！当前共激活 ${newSyn} 组连携！`, 'gold');
            this._refreshActiveCargoView();
          } else {
            this.showToast('这里放不下（重叠或超出边界），按 R 旋转后再放！', 'warn');
          }
        };
      });
    }

    _bindSelectedCardButtons(portId = null) {
      if ($('btn-rot-sel')) $('btn-rot-sel').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        if (g && g.rotateItem(this.selectedUid)) {
          this.sound.playSnap(false); this.world._recalcPlayerStats(false); this._refreshActiveCargoView();
        } else this.showToast('原地旋转空间不足，按住拖到空位再转！', 'warn');
      };
      if ($('btn-open-chest-sel')) $('btn-open-chest-sel').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        const key = this._getGridKeyForGrid(g);
        if (!key) return;
        const res = this.world.openTreasureChest(key, this.selectedUid);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        if (res.ok && res.bonusItem && res.bonusTier && res.bonusTier.id >= 5) {
          this._showDeltaRevealBanner(res.bonusItem, res.bonusTier);
        }
        this.renderHarborUI();
      };
      if ($('btn-equip-rig')) $('btn-equip-rig').onclick = () => {
        const res = this.world.equipRigFromStash(this.selectedUid);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        this.renderHarborUI();
      };
      if ($('btn-equip-pack')) $('btn-equip-pack').onclick = () => {
        const res = this.world.equipPackFromStash(this.selectedUid);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        this.renderHarborUI();
      };
      if ($('btn-sell-harbor-sel')) $('btn-sell-harbor-sel').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        const key = this._getGridKeyForGrid(g) || 'cargo';
        const res = this.world.sellHarborItem(key, this.selectedUid);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        this._refreshActiveCargoView();
      };
      if ($('btn-discard-sel')) $('btn-discard-sel').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        const key = this._getGridKeyForGrid(g);
        if (!key) return;
        const res = this.world.discardRaidItem(key, this.selectedUid);
        if (res.ok) {
          this.selectedUid = null;
          this.showToast(res.msg, 'warn');
          this._refreshActiveCargoView();
        }
      };
      if ($('btn-to-safe')) $('btn-to-safe').onclick = () => {
        const it = this.world.cargo.items.find((i) => i.uid === this.selectedUid);
        if (!it) return;
        const spot = this.world.safeBox.findSpot(it.baseW, it.baseH);
        if (!spot) { this.showToast('秘密保险箱空间不足！去「🏛️ 特勤处」升级保险箱可装 2×2 甚至 3×3 海水过滤器！', 'warn'); return; }
        this.world.cargo.removeItem(it.uid);
        this.world.safeBox.insertItemAt(it, spot.x, spot.y, spot.rotated);
        this.world._recalcPlayerStats(false);
        this.sound.playSnap(true);
        this.showToast(`🔐 「${this.assets.getItemMeta(it.id).name}」已锁入秘密保险箱！沉船 100% 不掉！`, 'gold');
        this._refreshActiveCargoView();
      };
      if ($('btn-to-cargo')) $('btn-to-cargo').onclick = () => {
        const it = this.world.safeBox.items.find((i) => i.uid === this.selectedUid);
        if (!it) return;
        const spot = this.world.cargo.findSpot(it.baseW, it.baseH);
        if (!spot) { this.showToast('主货舱空间不足！', 'warn'); return; }
        this.world.safeBox.removeItem(it.uid);
        this.world.cargo.insertItemAt(it, spot.x, spot.y, spot.rotated);
        this.world._recalcPlayerStats(false);
        this.sound.playSnap(false);
        this._refreshActiveCargoView();
      };
      if ($('btn-park-sel')) $('btn-park-sel').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        if (g) { g.moveToHolding(this.selectedUid); this.world._recalcPlayerStats(false); this._refreshActiveCargoView(); }
      };
      if ($('btn-auto-sel')) $('btn-auto-sel').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        const it = g ? g.holding.find((i) => i.uid === this.selectedUid) : null;
        if (it && g.placeAuto(it)) { this.sound.playSnap(false); this.world._recalcPlayerStats(false); this._refreshActiveCargoView(); }
        else this.showToast('空间已满，请先挪出空位！', 'warn');
      };
      if ($('btn-sell-sel-good') && portId) $('btn-sell-sel-good').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        const it = g ? (g.items.find((x) => x.uid === this.selectedUid) || g.holding.find((x) => x.uid === this.selectedUid)) : null;
        if (!it || !g) return;
        const gain = this.world.getSellPriceAdjusted(it, portId, this.world.getCombinedEval());
        g.removeItem(it.uid);
        this.world.gold += gain;
        this.economy.onPlayerSell(portId, it.id, gain);
        this.selectedUid = null;
        this.sound.playCoin(2);
        this.world._recalcPlayerStats(false);
        this.showToast(`⚖️ 已卖出「${this.assets.getItemMeta(it.id).name}」+${gain.toLocaleString()} G！`, 'gold');
        this._refreshActiveCargoView();
      };
      if ($('btn-sell-mod')) $('btn-sell-mod').onclick = () => {
        const g = this._findGridForUid(this.selectedUid);
        const it = g ? g.removeItem(this.selectedUid) : null;
        if (it) {
          const refund = Math.round((G.MODULES_DATA[it.id]?.price || 200) * 0.6);
          this.world.gold += refund;
          this.selectedUid = null;
          this.sound.playCoin(2);
          this.world._recalcPlayerStats(false);
          this.showToast(`🔧 拆卖装备回收 +${refund.toLocaleString()} G！`, 'gold');
          this._refreshActiveCargoView();
        }
      };
    }

    // ==================== TAB 1: 《深空当铺》掌柜同屏拖拽交易桌台 ====================
    _renderMarketTab() {
      const port = this.world.dockedPort;
      const cargo = this.world.cargo;
      const safeBox = this.world.safeBox;
      const body = $('modal-body');

      const cellPx = Math.min(54, Math.max(36, Math.floor(470 / cargo.cols)));
      const safeCellPx = Math.min(56, Math.max(42, Math.floor(240 / Math.max(2, safeBox.cols))));
      const boardPack = this._buildGridMarkup({
        grid: cargo, boardId: 'cg-board', svgPreviewId: 'cg-preview-svg',
        cellPx, portId: port.id, includeTray: true, trayId: 'hold-tray-zone', traySrc: 'tray',
      });
      const safePack = this._buildGridMarkup({
        grid: safeBox, boardId: 'safe-board', svgPreviewId: 'safe-preview-svg',
        extraClass: 'safe-board', cellPx: safeCellPx, portId: port.id, includeTray: false,
      });
      const combEv = this.world.getCombinedEval();

      // 顶部精炼功能条 (.pawn-ribbon)
      const ribbonCards = [];
      const allGoodItems = [...cargo.items, ...safeBox.items];
      const chests = allGoodItems.filter((i) => i.id === 'good_chest');
      if (chests.length > 0) {
        ribbonCards.push(`
          <div class="ribbon-card gold">
            <div>
              <strong>🏆 ${chests.length} 只 2×3 绝密传奇藏宝箱待开！</strong>
              <span>一键开箱爆 3,600~5,000G，或直接拖到下方黄金天平开箱！</span>
            </div>
            <button id="btn-open-chests" class="px-btn sm gold">✨ 立刻开箱</button>
          </div>`);
      }

      const invLv = this.economy.getPortInvestLevel(port.id);
      const nextTier = this.economy.getNextInvestTier(port.id);
      const curDiv = invLv > 0 ? G.PORT_INVEST_TIERS[invLv - 1].dividend : 0;
      ribbonCards.push(`
        <div class="ribbon-card">
          <div>
            <strong>🏛️ 商行入股 · ${invLv > 0 ? '★'.repeat(invLv) + ' ' + G.PORT_INVEST_TIERS[invLv - 1].title : 'Lv.0 / 3'}</strong>
            <span>卖价 <b>+${invLv * 6}%</b> · 库容 <b>+${invLv * 2}</b> · 分红 <b>+${curDiv}G/30s</b></span>
          </div>
          ${nextTier
            ? `<button id="btn-invest-port" class="px-btn sm ${this.world.gold >= nextTier.cost ? 'gold' : 'disabled'}" ${this.world.gold >= nextTier.cost ? '' : 'disabled'}>升Lv.${nextTier.level} (${nextTier.cost}G)</button>`
            : `<span class="cur-badge">👑 满级</span>`}
        </div>`);

      const topRoutes = this.economy.getTopTradeRoutes(port.id, 1);
      if (topRoutes.length > 0) {
        const rt = topRoutes[0];
        ribbonCards.push(`
          <div class="ribbon-card cyan">
            <div>
              <strong>🧭 本港最暴利商路 (+${rt.pct}%)</strong>
              <span>买 <b>${rt.goodName}</b>(${rt.buyP}G) → <b>${rt.toName}</b> 卖 <b>${rt.sellP}G</b></span>
            </div>
            <button class="px-btn sm cyan" data-pinx="${rt.toX}" data-piny="${rt.toY}" data-pinname="${rt.toName}">📍设航标</button>
          </div>`);
      }

      const offer = this.world.getCourierOfferForPort(port.id);
      const curC = this.world.courier;
      if (curC) {
        ribbonCards.push(`
          <div class="ribbon-card cyan">
            <div>
              <strong>⚡ 急单 → 「${curC.toName}」</strong>
              <span>余 <b>${Math.ceil(curC.timeLeft)}s</b> · 准时送达奖 <b>+${curC.reward}G</b></span>
            </div>
            <span class="cur-badge">📦 在途</span>
          </div>`);
      } else if (offer) {
        ribbonCards.push(`
          <div class="ribbon-card cyan">
            <div>
              <strong>⚡ 特快急单 → 「${offer.toName}」${offer.isDanger ? ' [高危!]' : ''}</strong>
              <span>不占格子 · 限时 <b>${offer.totalTime}s</b> 奖 <b>+${offer.reward}G</b></span>
            </div>
            <button id="btn-accept-courier" class="px-btn sm cyan">⚡ 接单</button>
          </div>`);
      }

      if (port.id === 'port_blackmarket' || port.id === 'port_tortuga') {
        ribbonCards.push(`
          <div class="ribbon-card violet">
            <div>
              <strong>🎁 黑市走私奇物盲盒 (${G.goldHtml(6500)})</strong>
              <span>1% 概率爆 188K 大红 / 10% 概率爆小金珍宝！</span>
            </div>
            <button id="btn-bm-crate" class="px-btn sm ${this.world.gold >= 6500 ? 'gold' : 'disabled'}" ${this.world.gold >= 6500 ? '' : 'disabled'}>🎁 开盲盒</button>
          </div>`);
      }

      // 左侧展示柜台（全部按三角洲 6 色品质高亮！）
      const sortedGoods = this.assets.manifest.goods.filter(g => !G.GOODS_DATA[g.id].coreExclusive).sort((a, b) => {
        const ga = G.GOODS_DATA[a.id], gb = G.GOODS_DATA[b.id];
        const ea = this.economy.prices[port.id][a.id], eb = this.economy.prices[port.id][b.id];
        const scoreA = (ga.lootOnly ? 2 : (ea.stock > 0 ? 0 : 1));
        const scoreB = (gb.lootOnly ? 2 : (eb.stock > 0 ? 0 : 1));
        if (scoreA !== scoreB) return scoreA - scoreB;
        if (ga.lootOnly && gb.lootOnly) return (gb.tier || 1) - (ga.tier || 1);
        return this.economy.getEffectiveMult(port.id, a.id) - this.economy.getEffectiveMult(port.id, b.id);
      });

      const shelfCards = sortedGoods.map((g) => {
        const entry = this.economy.prices[port.id][g.id];
        const mult = this.economy.getEffectiveMult(port.id, g.id);
        const price = this.world.getBuyPriceAdjusted(port.id, g.id);
        const gd = G.GOODS_DATA[g.id];
        const tier = G.getItemTier(g.id);
        const isBoom = this.economy.activeNews && this.economy.activeNews.port === port.id && this.economy.activeNews.good === g.id;
        const badge = isBoom ? `<span class="tag hot">🔥 暴涨 ${Math.round(mult * 100)}%</span>`
          : (mult <= 0.84 ? `<span class="tag low">▼ 抄底 ${Math.round(mult * 100)}%</span>`
          : (mult >= 1.25 ? `<span class="tag high">▲ 紧缺 ${Math.round(mult * 100)}%</span>` : `<span class="tag">${Math.round(mult * 100)}%</span>`));
        const draggable = !gd.lootOnly && entry.stock > 0;
        const canBuy = draggable && this.world.gold >= price;
        const cardCls = `tier-${tier.id} ${isBoom ? 'boom' : (mult <= 0.84 ? 'low' : '')} ${!draggable ? 'oos' : ''}`;
        return `
          <div class="shelf-card ${cardCls}" ${draggable ? `data-drag-shop="${g.id}" data-price="${price}"` : ''}>
            <div class="shelf-top">
              <div class="shelf-ico-box">
                <img src="${g.file}" alt="${g.name}" />
                ${this._sizePipsHtml(g.size[0], g.size[1])}
              </div>
              <div class="shelf-meta">
                <div class="shelf-name">${g.name} ${this._tierPillHtml(g.id)} ${badge}</div>
                <div class="shelf-syn">${g.synergy}</div>
              </div>
            </div>
            <div class="shelf-foot">
              <div>
                <div class="shelf-price">${price.toLocaleString()} G</div>
                <div class="shelf-stock">${gd.lootOnly ? `残骸摸金限定 · ${g.size[0]}×${g.size[1]}格` : `库存 ${entry.stock} · ${g.size[0]}×${g.size[1]}格`}</div>
              </div>
              ${sparklineSVG(entry.history, mult >= 1.25 ? '#ff944d' : (mult <= 0.85 ? '#58d68d' : '#45e5d2'))}
              ${!gd.lootOnly
                ? `<button class="px-btn sm ${canBuy ? 'cyan' : 'disabled'}" data-buy="${g.id}" ${canBuy ? '' : 'disabled'} title="点击自动装舱，或直接按住卡片拖进右侧指定格子！">+ 买入</button>`
                : `<span class="tier-pill t${tier.id}">${tier.name}</span>`}
            </div>
          </div>`;
      }).join('');

      const sellAllEst = allGoodItems
        .filter((x) => x.kind === 'good' && x.id !== 'good_chest' && x.id !== 'good_seawater_filter')
        .reduce((s, x) => s + this.world.getSellPriceAdjusted(x, port.id, combEv), 0);

      const defaultScaleTitle = '掌柜黄金收购天平（拖入货品当面成交！）';
      const defaultScaleSub = '按住货舱或保险箱里的战利品，直接拖到这里松手即刻估价变现';

      body.innerHTML = `
        <div class="pawn-ribbon">${ribbonCards.join('')}</div>
        <div class="pawn-desk">
          <div class="desk-panel">
            <div class="col-head">
              <span>🏪 掌柜货架（直接拖进右侧船舱买入 · 金库 <b style="color:#45e5d2">${this.world.gold.toLocaleString()} G</b>）</span>
              <button id="btn-buy-cheap" class="px-btn sm cyan">🛒 一键抄底</button>
            </div>
            <div class="shelf-grid">${shelfCards}</div>
          </div>

          <div class="desk-panel wood">
            <div class="col-head">
              <span>🎒 船长货舱（${cargo.cols}×${cargo.rows}=${cargo.cols * cargo.rows}格 · 连携 <b>${combEv.stats.synergyCount}</b>）</span>
              <button id="btn-smart-pack" class="px-btn sm gold">✨ 智能整理</button>
            </div>
            <div style="display:flex;flex-direction:column;align-items:center;gap:9px;">
              ${boardPack.boardHtml}
              <div class="safe-panel" style="width:100%;">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                  <strong style="color:#ff808e;">🔐 船长秘密保险箱（${safeBox.cols}×${safeBox.rows}格 · 沉船 100% 不掉！）</strong>
                  <span style="color:#b7c4d8;font-size:11px;">直接跨舱互拖 · 特勤处最高升 3×3</span>
                </div>
                ${safePack.boardHtml}
              </div>
              <div class="sell-scale" id="sell-drop-zone" style="width:100%;">
                <div class="sell-scale-l">
                  <span class="sell-scale-ico">⚖️</span>
                  <div>
                    <strong id="sell-scale-title" data-default-text="${defaultScaleTitle}">${defaultScaleTitle}</strong>
                    <small id="sell-scale-sub" data-default-text="${defaultScaleSub}">${defaultScaleSub}</small>
                  </div>
                </div>
                ${sellAllEst > 0 ? `<button id="btn-sell-all" class="px-btn sm gold">💰 一键全卖 (+${sellAllEst.toLocaleString()}G)</button>` : ''}
              </div>
              ${this._buildSelectedCardHtml(port.id)}
              ${boardPack.trayHtml}
            </div>
          </div>
        </div>`;

      this._bindGridEvents({ boardId: 'cg-board', grid: cargo, cellPx, sourceKey: 'hold', portId: port.id, trayId: 'hold-tray-zone' });
      this._bindGridEvents({ boardId: 'safe-board', grid: safeBox, cellPx: safeCellPx, sourceKey: 'safe', portId: port.id });
      this._bindSelectedCardButtons(port.id);

      if ($('btn-smart-pack')) $('btn-smart-pack').onclick = () => {
        const res = cargo.smartAutoPack();
        this.world._recalcPlayerStats(false);
        this.sound.playSnap(res.stats.synergyCount > 0);
        this.showToast(`✨ 货舱智能整理完成！当前激活 ${this.world.getCombinedEval().stats.synergyCount} 组连携！`, 'gold');
        this.renderPortModal();
      };

      body.querySelectorAll('.shelf-card[data-drag-shop]').forEach((card) => {
        card.onmousedown = (e) => {
          if (e.button !== 0) return;
          if (e.target && e.target.closest && e.target.closest('button')) return;
          const gid = card.dataset.dragShop;
          const price = Number(card.dataset.price || 0);
          const meta = this.assets.getGoodMeta(gid);
          if (!meta) return;
          e.preventDefault();
          this._beginItemDrag({
            source: 'shop', itemId: gid, uid: null,
            baseW: meta.size[0], baseH: meta.size[1], rotated: false,
            originEl: card, buyPrice: price, portId: port.id, cellPx,
          }, e);
        };
      });

      if ($('btn-invest-port')) $('btn-invest-port').onclick = () => {
        const res = this.world.investCurrentPort(port.id);
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        this.renderPortModal();
      };
      if ($('btn-bm-crate')) $('btn-bm-crate').onclick = () => {
        const res = this.world.buyBlackMarketCrate();
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        this.renderPortModal();
      };
      if ($('btn-accept-courier')) $('btn-accept-courier').onclick = () => {
        const res = this.world.acceptCourier(port.id);
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
        this.renderPortModal();
      };
      body.querySelectorAll('[data-pinx]').forEach((btn) => {
        btn.onclick = () => {
          this.world.setWaypoint(Number(btn.dataset.pinx), Number(btn.dataset.piny));
          this.showToast(`📍 已标注暴利目标港「${btn.dataset.pinname}」！出港后按 [H] 自动领航！`, 'gold');
        };
      });
      if ($('btn-open-chests')) $('btn-open-chests').onclick = () => {
        let total = 0, cnt = 0;
        for (const grid of [cargo, safeBox]) {
          for (const ch of grid.items.filter((i) => i.id === 'good_chest')) {
            const reward = 85000 + Math.floor(Math.random() * 40000);
            grid.removeItem(ch.uid);
            this.world.gold += reward;
            total += reward; cnt++;
          }
        }
        this.economy.recordEvent('open_chest', cnt);
        this.economy.recordEvent('gold', this.world.gold);
        this.sound.playHorn(true);
        this.sound.playCoin(4);
        this.showToast(`🏆 开启 ${cnt} 只绝密藏宝箱，狂揽 +${total.toLocaleString()} 金币！`, 'gold');
        this.world._recalcPlayerStats(false);
        this.renderPortModal();
      };
      body.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const result = this.world.buyGood(port.id, btn.dataset.buy);
          if (!result.ok) { this.showToast(result.msg, 'warn'); return; }
          const evNow = result.ev;
          this.selectedUid = result.item.uid;
          this.sound.playSnap(evNow.stats.synergyCount > combEv.stats.synergyCount);
          this.renderPortModal();
        };
      });
      if ($('btn-buy-cheap')) $('btn-buy-cheap').onclick = () => {
        let bought = 0;
        const cheapGoods = this.assets.manifest.goods
          .filter((g) => !G.GOODS_DATA[g.id].lootOnly && this.economy.prices[port.id][g.id].stock > 0)
          .sort((a, b) => this.economy.getEffectiveMult(port.id, a.id) - this.economy.getEffectiveMult(port.id, b.id));
        for (const g of cheapGoods) {
          if (this.economy.getEffectiveMult(port.id, g.id) > 0.92 && bought > 0) break;
          while (this.economy.prices[port.id][g.id].stock > 0) {
            if (!this.world.buyGood(port.id, g.id).ok) break;
            bought++;
          }
        }
        if (bought > 0) {
          const evNow = this.world._recalcPlayerStats(false);
          this.sound.playSnap(true);
          this.showToast(`🛒 已抄底扫货 ${bought} 件本港低价特产！（当前连携 ×${evNow.stats.synergyCount}）`, 'gold');
          this.renderPortModal();
        } else {
          this.showToast('当前金库不足、货舱已满或本港暂无抄底库存！', 'warn');
        }
      };
      if ($('btn-sell-all')) $('btn-sell-all').onclick = () => {
        const evalNow = this.world.getCombinedEval();
        let sum = 0;
        for (const grid of [cargo, safeBox]) {
          const goodsNow = grid.items.filter((x) => x.kind === 'good' && x.id !== 'good_chest' && x.id !== 'good_seawater_filter');
          for (const it of goodsNow) {
            const gain = this.world.getSellPriceAdjusted(it, port.id, evalNow);
            grid.removeItem(it.uid);
            this.world.gold += gain;
            this.economy.onPlayerSell(port.id, it.id, gain);
            sum += gain;
          }
        }
        if (sum > 0) {
          this.sound.playCoin(4);
          this.showToast(`💰 全舱满载卸货狂赚 +${sum.toLocaleString()} 金币！`, 'gold');
        }
        this.world._recalcPlayerStats(false);
        this.renderPortModal();
      };
    }

    // ==================== 战区 [B] 统一整备舱（武器库 + 货舱背包 + 秘密保险箱 同屏合一！） ====================
    renderCargoPanel() {
      this._cancelItemDrag();
      const w = this.world;
      const cargo = w.cargo;
      const armory = w.armory;
      const safeBox = w.safeBox;
      const pack = w.getEquippedPack();
      const armCell = Math.min(58, Math.max(42, Math.floor(420 / Math.max(3, armory.cols))));
      const cargoCell = pack ? Math.min(54, Math.max(36, Math.floor(460 / pack.cols))) : 44;
      const safeCell = Math.min(54, Math.max(42, Math.floor(210 / Math.max(2, safeBox.cols))));

      const armPack = this._buildGridMarkup({
        grid: armory, boardId: 'armory-board', svgPreviewId: 'armory-preview-svg',
        extraClass: 'armory-board', cellPx: armCell, includeTray: false,
      });
      const cargoPack = pack ? this._buildGridMarkup({
        grid: cargo, boardId: 'cg-board', svgPreviewId: 'cg-preview-svg',
        cellPx: cargoCell, includeTray: false,
      }) : null;
      const safePack = this._buildGridMarkup({
        grid: safeBox, boardId: 'safe-board', svgPreviewId: 'safe-preview-svg',
        extraClass: 'safe-board', cellPx: safeCell, includeTray: false,
      });
      const ev = w.getCombinedEval();
      const hb = w.getHideoutBonuses();
      const totalVal = w.getTotalLootWorth();
      const ammoTotal = w.getAmmoCounts(false).total;
      const activeAmmo = w.getActiveAmmo();
      const dps = Math.round(ev.stats.weapons.reduce((s, wp) => s + (wp.dmg * (1 + hb.dmgPct) * (activeAmmo ? activeAmmo.dmgMult : 1) * (wp.count || 1)) / wp.cd, 0));
      const cheapCnt = cargo.items.filter((i) => i.kind === 'good' && G.getItemTier(i.id).id <= 2).length;

      $('modal-body').innerHTML = `
        <div class="pawn-desk">
          <div class="desk-panel">
            <div class="col-head">
              <span style="color:#93c5fd;">⚔️ 武器库 / 装备区 (${armory.cols}×${armory.rows} · 弹药+火炮联动 ×${armPack.ev.links.length})</span>
              <button id="btn-smart-armory" class="px-btn sm cyan">智能整理武器</button>
            </div>
            <div style="display:flex;justify-content:center;">${armPack.boardHtml}</div>
            <div class="stat-box" style="margin-top:4px;">
              <div class="st-grid">
                <div><span>船体耐久</span><b>${Math.ceil(w.player.hp)}/${w.player.maxHp}</b></div>
                <div><span>当前火力</span><b style="color:#ff944d">${dps} DPS</b></div>
                <div><span>当前火药</span><b style="color:${activeAmmo ? activeAmmo.color : '#f25f5c'}">${activeAmmo ? `${activeAmmo.short} (${ammoTotal}发)` : '耗尽!'}</b></div>
                <div><span>战利品估值</span><b style="color:#ffe494">${G.goldHtml(totalVal)}</b></div>
              </div>
            </div>
            <div class="sel-slot-fixed">${this._buildSelectedCardHtml(null)}</div>
          </div>

          <div class="desk-panel wood">
            <div class="col-head">
              <span>🎒 货舱背包 · ${pack ? `${pack.name} (${pack.cols}×${pack.rows})` : '无背包'}</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${cheapCnt > 0 ? `<button id="btn-discard-cheap" class="px-btn sm" style="border-color:#f25f5c;color:#ff9aa6;">🗑️ 清白绿货 (${cheapCnt})</button>` : ''}
                ${pack ? `<button id="btn-smart-pack" class="px-btn sm gold">智能整理货舱</button>` : ''}
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
              ${cargoPack ? cargoPack.boardHtml : `<div class="empty-tip">当前未装备货舱背包</div>`}
              <div class="safe-panel" style="width:100%;">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                  <strong style="color:#ff808e;">🔐 秘密保险箱 (${safeBox.cols}×${safeBox.rows} · 沉船 100% 保留)</strong>
                  <span style="color:#94a3b8;font-size:11px;">出海洋之泪/大红立刻拖入</span>
                </div>
                ${safePack.boardHtml}
              </div>
              <div class="discard-zone" id="discard-drop-zone">
                <div class="discard-zone-l">
                  <span style="font-size:20px;line-height:1;">🌊</span>
                  <div>
                    <strong id="discard-zone-title" data-default-text="拖入此处或窗外海面直接抛弃入海">拖入此处或窗外海面直接抛弃入海</strong>
                    <small id="discard-zone-sub" data-default-text="拖到窗口外海面、点选按 Delete、或点上方「清白绿货」随时丢掉不想要的物资">拖到窗口外海面、点选按 Delete、或点上方「清白绿货」随时丢掉不想要的物资</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>`;

      this._bindGridEvents({ boardId: 'armory-board', grid: armory, cellPx: armCell, sourceKey: 'armory', portId: null });
      if (pack) this._bindGridEvents({ boardId: 'cg-board', grid: cargo, cellPx: cargoCell, sourceKey: 'hold', portId: null });
      this._bindGridEvents({ boardId: 'safe-board', grid: safeBox, cellPx: safeCell, sourceKey: 'safe', portId: null });
      this._bindSelectedCardButtons(null);

      if ($('btn-discard-cheap')) $('btn-discard-cheap').onclick = () => {
        const res = w.discardCheapRaidLoot(2);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'warn' : 'info');
        this.renderCargoPanel();
      };

      if ($('btn-smart-pack')) $('btn-smart-pack').onclick = () => {
        cargo.smartAutoPack(); w._recalcPlayerStats(false); this.sound.playSnap(true); this.renderCargoPanel();
      };
      if ($('btn-smart-armory')) $('btn-smart-armory').onclick = () => {
        armory.smartAutoPack(); w._recalcPlayerStats(false); this.sound.playSnap(true); this.renderCargoPanel();
      };
    }

    // ==================== TAB 3 / [K]: ⚔️ 独立武器库（火炮与战斗配件专属舱！） ====================
    renderArmoryPanel() {
      this._cancelItemDrag();
      const armory = this.world.armory;
      const shipMeta = this.assets.getShipMeta(this.world.shipId);
      const portId = this.world.dockedPort ? this.world.dockedPort.id : null;
      const cellPx = Math.min(68, Math.max(46, Math.floor(480 / armory.cols)));
      const armPack = this._buildGridMarkup({
        grid: armory, boardId: 'armory-board', svgPreviewId: 'armory-preview-svg',
        extraClass: 'armory-board', cellPx, portId, includeTray: true,
        trayId: 'armory-tray-zone', traySrc: 'armory_tray',
        trayTitle: `🪵 武器库整备托盘（${armory.holding.length} · 拖入暂存）`,
      });
      const ev = this.world.getCombinedEval();
      const armEv = armPack.ev;
      const hb = this.world.getHideoutBonuses();
      const baseSpd = Math.round((shipMeta.speed + ev.stats.speedBonus) * 1.18 * ev.stats.speedMult * (1 + hb.speedPct) * (1 - ev.stats.weightSlow));
      const dps = Math.round(ev.stats.weapons.reduce((s, w) => s + (w.dmg * (1 + hb.dmgPct) * (w.count || 1)) / w.cd, 0));

      const linksList = armEv.links.length === 0
        ? `<div class="syn-empty">把<b>黑火药桶</b>或<b>提督望远镜</b>紧贴任意火炮摆放，立刻点亮武器库连携光束！</div>`
        : armEv.links.map((l) => `<div class="syn-row" style="border-left:3px solid ${l.color}">${synergyLabel(l.label)}</div>`).join('');

      const dockScaleHtml = portId ? `
        <div class="sell-scale" id="sell-drop-zone" style="width:100%;max-width:460px;">
          <div class="sell-scale-l">
            <span class="sell-scale-ico">🔧</span>
            <div>
              <strong id="sell-scale-title" data-default-text="船坞装备折旧回收（拖入按 60% 拆卖！）">船坞装备折旧回收（拖入按 60% 拆卖！）</strong>
              <small id="sell-scale-sub" data-default-text="将武器库中替换下来的旧火炮或配件直接拖到这里变现">将武器库中替换下来的旧火炮或配件直接拖到这里变现</small>
            </div>
          </div>
        </div>` : '';

      $('modal-body').innerHTML = `
        <div class="cargo-layout">
          <div class="cargo-left">
            <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;width:100%;max-width:${Math.max(armPack.gridW, 400)}px;">
              <span style="font-size:12px;color:#93c5fd;">⚔️ 独立武器库 (${armory.cols}×${armory.rows}=${armory.cols * armory.rows}格 · 沉船 100% 完好！)</span>
              <button id="btn-smart-armory" class="px-btn sm cyan">✨ 武器连携整理</button>
            </div>
            ${armPack.boardHtml}
            ${dockScaleHtml}
            ${this._buildSelectedCardHtml(portId)}
            ${armPack.trayHtml}
          </div>
          <div class="cargo-right">
            <div class="stat-box" style="border-color:#38bdf8;">
              <h3>⚔️ 旗舰实时武装与特勤性能</h3>
              <div class="st-grid">
                <div><span>船体上限</span><b>${this.world.player.maxHp} HP${this.world.player.maxShield > 0 ? ` <span style="color:#45e5d2">+${this.world.player.maxShield}🛡️</span>` : ''}</b></div>
                <div><span>护甲耐久</span><b>${Math.ceil(this.world.player.armorHp)} / ${this.world.player.maxArmorHp}</b></div>
                <div><span>每秒火力</span><b style="color:#ff944d">${dps} DPS (特勤+${Math.round(hb.dmgPct * 100)}%)</b></div>
                <div><span>满载航速</span><b style="color:#45e5d2">${baseSpd} 节 (轮机+${Math.round(hb.speedPct * 100)}%)</b></div>
                <div><span>残骸搜刮速度</span><b style="color:#c084fc">+${Math.round(hb.searchSpeed * 100)}%</b></div>
                <div><span>红金爆率加成</span><b style="color:#facc15">+${Math.round(hb.luckBonus * 100)}%</b></div>
              </div>
            </div>
            <div class="stat-box">
              <h3>✨ 武器库已激活连携（${armEv.links.length} 组）</h3>
              <div class="syn-list">${linksList}</div>
            </div>
            <div class="stat-box tips-box">
              <h3>💣 独立武器库专属连携配方</h3>
              <ul>
                <li>💣 <b>黑火药桶 + 任意火炮</b>：射速 +45% / 伤害 +25%（贴龙炎炮 <b>+50%</b>！）</li>
                <li>🔭 <b>提督望远镜 + 任意火炮</b>：射程 <b>+25%</b> + <b>15% 黄金暴击率</b>！</li>
                <li>🛡️ <b>海神晶盾仪 + 铁甲板 / 修船台</b>：+85 可再生晶盾 + <b>+35 HP</b>！</li>
                <li>🛡️ <b>铁甲板</b> 增加 45 护甲。<b>木工修船台</b> 脱战仅回船血。</li>
                <li>⚙️ <b>蒸汽涡轮 + 疾风副帆 / 破浪撞角</b>：疾驰与撞角巨伤再 <b>+25%</b>！</li>
                <li>⚡ <b>三叉戟雷炮 + 晶盾仪 / 金声纳</b>：伤害 <b>+40%</b> 且电弧连锁 <b>+1 目标</b>！</li>
                <li>👻 <b>幽灵噬魂炮 + 静默铃 / 晶盾仪</b>：伤害 <b>+45%</b> 且实时吸血飙至 <b>30%</b>！</li>
                <li>🧮 <b>黄金大算盘 + 行情金罗盘</b>：全海卖货收益光环飙至 <b>+18%</b>！</li>
              </ul>
            </div>
          </div>
        </div>`;

      this._bindGridEvents({ boardId: 'armory-board', grid: armory, cellPx, sourceKey: 'armory', portId, trayId: 'armory-tray-zone' });
      this._bindSelectedCardButtons(portId);

      if ($('btn-smart-armory')) $('btn-smart-armory').onclick = () => {
        const res = armory.smartAutoPack();
        this.world._recalcPlayerStats(false);
        this.sound.playSnap(res.stats.synergyCount > 0);
        this.showToast(`⚔️ 武器库智能排版完成！凑出 ${res.stats.synergyCount} 组武装连携！`, 'gold');
        this.renderArmoryPanel();
      };
    }

    // ==================== TAB 4 / [U]: 🏛️ 船长特勤处 (Delta Hideout 6 部门升级 + 工坊制造) ====================
    renderHideoutPanel() {
      this._renderFacilities($('modal-body'), () => this._refreshActiveCargoView());
    }

    // ==================== 三角洲双区实时搜刮：敌船武器库（扒炮+火药）+ 敌船货舱（摸大红） ====================
    _getCrateScanningUid(crate) {
      const all = [...(crate.armoryItems || []), ...crate.items];
      if (crate.priorityUid && all.some((i) => i.uid === crate.priorityUid && !i.revealed)) return crate.priorityUid;
      const first = all.find((i) => !i.revealed);
      return first ? first.uid : null;
    }

    _buildCrateSubBoardHtml(crate, items, cols, rows, boardId, cellPx, isArmory) {
      const gridW = cols * cellPx;
      const gridH = rows * cellPx;
      let cellsHtml = '';
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          cellsHtml += `<div class="cg-cell" data-gx="${x}" data-gy="${y}" style="left:${x * cellPx}px;top:${y * cellPx}px;width:${cellPx}px;height:${cellPx}px;"></div>`;
        }
      }
      const scanningUid = this._getCrateScanningUid(crate);

      const itemsHtml = items.map((it) => {
        const style = `left:${it.x * cellPx + 2}px;top:${it.y * cellPx + 2}px;width:${it.w * cellPx - 4}px;height:${it.h * cellPx - 4}px;`;
        if (!it.revealed) {
          const isScanning = it.uid === scanningUid;
          const pct = Math.max(0, Math.min(1, (it.searchProg || 0) / Math.max(0.1, it.searchDur || 1)));
          const circ = 100.53;
          const offset = (circ * (1 - pct)).toFixed(1);
          const rem = Math.max(0, (it.searchDur || 1) - (it.searchProg || 0)).toFixed(1);
          const isBig = it.w * it.h >= 6;
          return `
            <div class="cg-item crate-item unrevealed ${isScanning ? 'scanning' : ''} ${isBig ? 'big-mystery' : ''}"
                 data-crate-unrev="${it.uid}" style="${style}"
                 title="点击优先插队扫描 (${it.w}×${it.h}格)">
              ${isScanning ? `
                <div class="delta-spinner">
                  <svg width="38" height="38" viewBox="0 0 42 42">
                    <circle cx="21" cy="21" r="16" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="3.5"/>
                    <circle id="scan-arc-${it.uid}" cx="21" cy="21" r="16" fill="none" stroke="#45e5d2" stroke-width="3.5" stroke-dasharray="${circ}" stroke-dashoffset="${offset}" stroke-linecap="round"/>
                  </svg>
                  <div class="ds-ring"></div>
                  <span class="ds-ico">🔍</span>
                </div>
                <span class="crate-size-hint" id="scan-sec-${it.uid}">${rem}s</span>
              ` : `
                <span class="crate-q-mark">?</span>
                <span class="crate-size-hint">${it.w}×${it.h}</span>
              `}
            </div>`;
        }

        const meta = this.assets.getItemMeta(it.id);
        const tier = G.getItemTier(it.id);
        if (it.pending) return `<div class="cg-item crate-item crate-pending" style="${style}">确认中</div>`;
        const pop = this._lastRevealedUid === it.uid ? 'just-revealed' : '';
        const topBadge = it.kind === 'ammo'
          ? `<span class="cg-qty">×${it.qty || 1}</span>`
          : (it.kind === 'kit'
            ? `<span class="cg-qty" style="color:${tier.color};">${Math.round(it.hpLeft || (G.REPAIR_KITS && G.REPAIR_KITS[it.id]?.maxHp) || 120)}HP</span>`
            : (it.kind === 'good' ? `<span class="cg-price-tag">${G.goldHtml(G.GOODS_DATA[it.id]?.basePrice || 0)}</span>` : ''));
        return `
          <div class="cg-item crate-item ${it.kind} tier-${tier.id} ${pop}"
               data-crate-uid="${it.uid}" data-size="${it.w}x${it.h}" data-tip-item="${it.id}" data-tip-crate="${crate.id}" style="${style}"
               aria-label="[${tier.name}] ${meta.name}，拖入右侧对应舱位或双击极速装走">
            ${topBadge}
            <img src="${meta.file}" class="${it.rotated ? 'rot90' : ''}" />
            <span class="cg-lbl">${meta.name.slice(0, it.w >= 2 ? 6 : 4)}</span>
            <span class="cg-tier-dot" style="color:${tier.color}">${tier.short}</span>
          </div>`;
      }).join('');

      const bgStyle = isArmory
        ? 'background:radial-gradient(circle at 30% 20%, #1c2c42, #101926);border-color:#38bdf8;'
        : `background:radial-gradient(circle at 30% 20%, #242b3c, #141925);border-color:${crate.grade === 'boss' ? '#ff4757' : (crate.grade === 'elite' ? '#c084fc' : '#dfa442')};`;
      return `<div class="cg-board" id="${boardId}" data-cell-px="${cellPx}" style="width:${gridW}px;height:${gridH}px;${bgStyle}">${cellsHtml}${itemsHtml}</div>`;
    }

    _bindCrateSubBoardEvents(crate, boardId, cellPx) {
      const cBoard = $(boardId);
      if (!cBoard) return;
      const allItems = [...(crate.armoryItems || []), ...crate.items];
      cBoard.querySelectorAll('[data-crate-unrev]').forEach((el) => {
        el.onclick = () => {
          crate.priorityUid = Number(el.dataset.crateUnrev);
          this.sound.playSnap(false);
          this._refreshCrateLeftPane(crate);
        };
      });
      cBoard.querySelectorAll('[data-crate-uid]').forEach((el) => {
        const uid = Number(el.dataset.crateUid);
        el.onmousedown = (e) => {
          if (e.button !== 0) return;
          const it = allItems.find((i) => i.uid === uid && i.revealed);
          if (!it) return;
          e.preventDefault();
          this._beginItemDrag({
            source: 'crate', crateId: crate.id, itemId: it.id, uid: it.uid,
            baseW: it.baseW, baseH: it.baseH, rotated: it.rotated, originEl: el, cellPx,
          }, e);
        };
        el.ondblclick = () => {
          const it = allItems.find((i) => i.uid === uid && i.revealed);
          if (!it) return;
          const took = this._quickTakeCrateItem(crate, it);
          if (!took.ok) { this.showToast(took.msg, 'warn'); return; }
          if (took.pending) return;
          this.world._recalcPlayerStats(false);
          this.sound.playCoin(G.getItemTier(it.id).id >= 5 ? 4 : 2);
          this._lastAmmoSig = '';
          this._renderAmmoBar();
          if (this.activeModal === 'crate') this.renderCrateModal();
        };
      });
    }

    _quickTakeCrateItem(crate, it) {
      if (crate.isShared) return this.world.takeSharedItem(crate, it);
      const meta = this.assets.getItemMeta(it.id);
      if (it.kind === 'module') {
        if (!this.world.armory.findSpot(it.baseW, it.baseH)) return { ok: false, msg: '我方武器库空间不足！' };
        this.world.removeCrateItem(crate.id, it.uid);
        this.world.armory.addItem(it.id);
        return { ok: true, msg: `⚔️ 已扒走敌船武装「${meta.name}」装入武器库` };
      }
      if (it.kind === 'ammo') {
        const qty = it.qty || 1;
        const added = this.world.armory.addAmmo(it.id, qty) || this.world.cargo.addAmmo(it.id, qty) || this.world.safeBox.addAmmo(it.id, qty);
        if (added <= 0) return { ok: false, msg: '装备区、货舱与保险箱空间不足！' };
        if (added >= qty) this.world.removeCrateItem(crate.id, it.uid);
        else it.qty = qty - added;
        return { ok: true, msg: `补给敌船火药 ${meta.name} ×${added}（优先装入装备区享联动！）` };
      }
      if (it.kind === 'kit') {
        const dest = this.world.cargo.findSpot(it.baseW, it.baseH)
          ? this.world.cargo
          : (this.world.armory.findSpot(it.baseW, it.baseH)
            ? this.world.armory
            : (this.world.safeBox.findSpot(it.baseW, it.baseH) ? this.world.safeBox : null));
        if (!dest) return { ok: false, msg: '货舱/武器库/保险箱空间不足！' };
        this.world.removeCrateItem(crate.id, it.uid);
        dest.addItem(it.id, { hpLeft: it.hpLeft });
        return { ok: true, msg: `🔧 已拾取「${meta.name}」` };
      }
      const preferSafe = it.id === 'good_ocean_tear' || G.getItemTier(it.id).id >= 6;
      let dest = (preferSafe && this.world.safeBox.findSpot(it.baseW, it.baseH)) ? this.world.safeBox : this.world.cargo;
      if (!dest || !dest.findSpot(it.baseW, it.baseH)) dest = this.world.safeBox.findSpot(it.baseW, it.baseH) ? this.world.safeBox : null;
      if (!dest) return { ok: false, msg: '货舱背包与保险箱已满！' };
      this.world.removeCrateItem(crate.id, it.uid);
      dest.addItem(it.id, { originPort: 'wreck_crate', originX: crate.x, originY: crate.y, buyPrice: 0 });
      return { ok: true, msg: dest === this.world.safeBox ? `🔐 已锁入保险箱「${meta.name}」` : `🎒 已装入「${meta.name}」` };
    }

    _refreshCrateLeftPane(crate) {
      const armWrap = $('crate-armory-wrap');
      const cargoWrap = $('crate-board-wrap');
      const armItems = crate.armoryItems || [];
      const armCell = Math.min(44, Math.max(32, Math.floor(390 / Math.max(4, crate.armoryCols || 6))));
      const cargoCell = Math.min(46, Math.max(34, Math.floor(390 / crate.cols)));
      if (armWrap) {
        armWrap.innerHTML = this._buildCrateSubBoardHtml(crate, armItems, crate.armoryCols || 6, crate.armoryRows || 4, 'crate-armory-board', armCell, true);
        this._bindCrateSubBoardEvents(crate, 'crate-armory-board', armCell);
      }
      if (cargoWrap) {
        cargoWrap.innerHTML = this._buildCrateSubBoardHtml(crate, crate.items, crate.cols, crate.rows, 'crate-board', cargoCell, false);
        this._bindCrateSubBoardEvents(crate, 'crate-board', cargoCell);
      }
      const cntEl = $('crate-count-lbl');
      if (cntEl) {
        const all = [...armItems, ...crate.items];
        const rev = all.filter((i) => i.revealed).length;
        cntEl.textContent = `已鉴定 ${rev} / ${all.length} 件`;
      }
    }

    _tickCrateSearchUI() {
      const crate = this.world.getCrateById(this.world.activeCrateId);
      if (!crate) return;
      const p = this.world.player;
      const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
      const hpFill = $('live-hp-fill');
      if (hpFill) hpFill.style.width = hpPct + '%';
      const hpTxt = $('live-hp-txt');
      if (hpTxt) hpTxt.textContent = `${Math.ceil(p.hp)}/${p.maxHp}${p.shield > 0 ? ` (+${Math.ceil(p.shield)}🔷)` : ''}`;

      const threats = this.world.getNearbyThreats(680);
      const bar = $('live-alert-bar');
      const tTxt = $('live-threat-txt');
      if (bar && tTxt) {
        if (threats.count > 0) {
          bar.classList.add('danger');
          tTxt.innerHTML = `<b style="color:#ff6b7a;">警报！附近 ${threats.count} 艘敌舰逼近（${escapeText(threats.nearestName)} · ${threats.nearestDist}m）· Space疾驰 / Esc撤退</b>`;
        } else {
          bar.classList.remove('danger');
          tTxt.innerHTML = `<span style="color:#58d68d;">海面实时运转中 · 周边安全</span>`;
        }
      }

      const scanUid = this._getCrateScanningUid(crate);
      if (scanUid) {
        const all = [...(crate.armoryItems || []), ...crate.items];
        const target = all.find((i) => i.uid === scanUid);
        if (target) {
          const arc = $(`scan-arc-${target.uid}`);
          const sec = $(`scan-sec-${target.uid}`);
          const pct = Math.max(0, Math.min(1, (target.searchProg || 0) / Math.max(0.1, target.searchDur || 1)));
          if (arc && arc.setAttribute) arc.setAttribute('stroke-dashoffset', (100.53 * (1 - pct)).toFixed(1));
          if (sec) sec.textContent = `${Math.max(0, (target.searchDur || 1) - (target.searchProg || 0)).toFixed(1)}s`;
        }
      }
    }

    renderCrateModal() {
      this._hideItemTooltip();
      const crate = this.world.getCrateById(this.world.activeCrateId);
      if (!crate) { this.closeModal(); return; }
      const cargo = this.world.cargo;
      const armory = this.world.armory;
      const safeBox = this.world.safeBox;
      const armItems = crate.armoryItems || [];
      const allItems = [...armItems, ...crate.items];
      const rev = allItems.filter((i) => i.revealed).length;

      const cArmCell = Math.min(44, Math.max(32, Math.floor(390 / Math.max(4, crate.armoryCols || 6))));
      const cCargoCell = Math.min(46, Math.max(34, Math.floor(390 / crate.cols)));
      const myArmCell = Math.min(46, Math.max(36, Math.floor(380 / Math.max(3, armory.cols))));
      const myCargoCell = cargo.cols > 0 ? Math.min(46, Math.max(34, Math.floor(420 / cargo.cols))) : 40;
      const mySafeCell = Math.min(48, Math.max(38, Math.floor(190 / Math.max(2, safeBox.cols))));

      const myArmPack = this._buildGridMarkup({
        grid: armory, boardId: 'armory-board', svgPreviewId: 'armory-preview-svg',
        extraClass: 'armory-board', cellPx: myArmCell, includeTray: false,
      });
      const myCargoPack = cargo.cols > 0 ? this._buildGridMarkup({
        grid: cargo, boardId: 'cg-board', svgPreviewId: 'cg-preview-svg',
        cellPx: myCargoCell, includeTray: false,
      }) : null;
      const mySafePack = this._buildGridMarkup({
        grid: safeBox, boardId: 'safe-board', svgPreviewId: 'safe-preview-svg',
        extraClass: 'safe-board', cellPx: mySafeCell, includeTray: false,
      });

      $('modal-body').innerHTML = `
        <div class="live-alert-bar" id="live-alert-bar">
          <div>
            <span>实时耐久</span>
            <span class="live-hp-mini"><i id="live-hp-fill" style="width:${Math.round((this.world.player.hp / this.world.player.maxHp) * 100)}%"></i></span>
            <b id="live-hp-txt">${Math.ceil(this.world.player.hp)}/${this.world.player.maxHp}</b>
          </div>
          <div id="live-threat-txt">海面实时运转中 · 正在扫描残骸</div>
        </div>
        <div class="pawn-desk">
          <div class="desk-panel">
            <div class="col-head">
              <span>${escapeText(crate.name)}（<b id="crate-count-lbl">已鉴定 ${rev} / ${allItems.length} 件</b>）</span>
              <button id="btn-loot-all-rev" class="px-btn sm gold">一键带走已揭晓</button>
            </div>
            <div>
              <div class="crate-section-hd"><span style="color:#93c5fd;">⚔️ 敌船武器库（可扒炮/火药，也可把自己武器放回此箱！）</span></div>
              <div id="crate-armory-wrap" style="display:flex;justify-content:center;">
                ${this._buildCrateSubBoardHtml(crate, armItems, crate.armoryCols || 6, crate.armoryRows || 4, 'crate-armory-board', cArmCell, true)}
              </div>
            </div>
            <div>
              <div class="crate-section-hd"><span style="color:#ffe494;">📦 敌船货舱（点击插队 · 双击带走 · 支持反向放入船上物资！）</span></div>
              <div id="crate-board-wrap" style="display:flex;justify-content:center;">
                ${this._buildCrateSubBoardHtml(crate, crate.items, crate.cols, crate.rows, 'crate-board', cCargoCell, false)}
              </div>
            </div>
          </div>

          <div class="desk-panel wood">
            <div class="col-head">
              <span>我方整备舱（估值 <b style="color:#ffe494">${G.goldHtml(this.world.getTotalLootWorth())}</b>）</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${(() => {
                  const cheapCnt = cargo.items.filter((i) => i.kind === 'good' && G.getItemTier(i.id).id <= 2).length;
                  return cheapCnt > 0 ? `<button id="btn-discard-cheap" class="px-btn sm" style="border-color:#f25f5c;color:#ff9aa6;">🗑️ 清白绿货 (${cheapCnt})</button>` : '';
                })()}
                <button id="btn-smart-pack" class="px-btn sm gold">智能腾位</button>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
              <div style="width:100%;">
                <div class="crate-section-hd"><span style="color:#93c5fd;">⚔️ 我的武器库 / 装备区 (${armory.cols}×${armory.rows} · 装火炮与火药)</span></div>
                <div style="display:flex;justify-content:center;">${myArmPack.boardHtml}</div>
              </div>
              <div style="width:100%;">
                <div class="crate-section-hd"><span style="color:#ffe494;">🎒 我的货舱背包 (${cargo.cols}×${cargo.rows})</span></div>
                <div style="display:flex;justify-content:center;">${myCargoPack ? myCargoPack.boardHtml : '<div class="empty-tip">无货舱背包</div>'}</div>
              </div>
              <div class="safe-panel" style="width:100%;">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
                  <strong style="color:#ff808e;">🔐 秘密保险箱 (${safeBox.cols}×${safeBox.rows})</strong>
                  <span style="color:#ffe494;">沉船不掉</span>
                </div>
                ${mySafePack.boardHtml}
              </div>
              <div class="discard-zone" id="discard-drop-zone">
                <div class="discard-zone-l">
                  <span style="font-size:18px;line-height:1;">🌊</span>
                  <div>
                    <strong id="discard-zone-title" data-default-text="拖入此处或窗外海面直接抛弃入海">拖入此处或窗外海面直接抛弃入海</strong>
                    <small id="discard-zone-sub" data-default-text="也可拖进左侧物资箱换物，或点选物品按 Delete / 点下方丢弃按钮">也可拖进左侧物资箱换物，或点选物品按 Delete / 点下方丢弃按钮</small>
                  </div>
                </div>
              </div>
              <div class="sel-slot-fixed">${this._buildSelectedCardHtml(null)}</div>
            </div>
          </div>
        </div>`;

      this._bindCrateSubBoardEvents(crate, 'crate-armory-board', cArmCell);
      this._bindCrateSubBoardEvents(crate, 'crate-board', cCargoCell);
      this._bindGridEvents({ boardId: 'armory-board', grid: armory, cellPx: myArmCell, sourceKey: 'armory', portId: null });
      if (cargo.cols > 0) this._bindGridEvents({ boardId: 'cg-board', grid: cargo, cellPx: myCargoCell, sourceKey: 'hold', portId: null });
      this._bindGridEvents({ boardId: 'safe-board', grid: safeBox, cellPx: mySafeCell, sourceKey: 'safe', portId: null });
      this._bindSelectedCardButtons(null);
      this._tickCrateSearchUI();

      if ($('btn-discard-cheap')) $('btn-discard-cheap').onclick = () => {
        const res = this.world.discardCheapRaidLoot(2);
        this.selectedUid = null;
        this.showToast(res.msg, res.ok ? 'warn' : 'info');
        this.renderCrateModal();
      };

      if ($('btn-smart-pack')) $('btn-smart-pack').onclick = () => {
        cargo.smartAutoPack();
        armory.smartAutoPack();
        this.world._recalcPlayerStats(false);
        this.sound.playSnap(true);
        this.renderCrateModal();
      };
      if ($('btn-loot-all-rev')) $('btn-loot-all-rev').onclick = () => {
        const revealed = [...(crate.armoryItems || []), ...crate.items]
          .filter((i) => i.revealed)
          .sort((a, b) => G.getItemTier(b.id).id - G.getItemTier(a.id).id);
        if (revealed.length === 0) { this.showToast('还在转圈鉴定中，请稍候', 'info'); return; }
        if (crate.isShared) {
          if (this.world.net.pendingTake) return;
          // 逐次确认后再寻找空位，避免一键搜刮时多件物资争用同一格。
          const takeNext = () => {
            while (revealed.length) {
              const it = revealed.shift();
              if (!crate.items.includes(it) && !crate.armoryItems.includes(it)) continue;
              if (this.world.takeSharedItem(crate, it, null, {}, takeNext).ok) return;
              this.showToast('部分物资缺少空位，请整理背包', 'warn');
            }
          };
          takeNext();
          return;
        }
        let taken = 0;
        for (const it of [...revealed]) {
          if (this._quickTakeCrateItem(crate, it).ok) taken++;
        }
        if (taken > 0) {
          this.world._recalcPlayerStats(false);
          this.sound.playCoin(3);
          this._lastAmmoSig = '';
          this._renderAmmoBar();
          if (this.activeModal === 'crate') this.renderCrateModal();
        } else {
          this.showToast('对应舱位已满，请先整理空位！', 'warn');
        }
      };
    }

    // ==================== TAB 3: 造船厂与武装模块 ====================
    _renderShipyardTab() {
      const p = this.world.player;
      const missingHp = Math.ceil(p.maxHp - p.hp);
      const repairCost = Math.max(0, Math.ceil(missingHp * 0.75));
      const cargoVal = this.world.cargo.estimateCargoValue(this.economy);
      const insCost = Math.max(60, Math.round(cargoVal * 0.14));

      const curShipMeta = this.assets.getShipMeta(this.world.shipId);
      const curCells = curShipMeta.grid[0] * curShipMeta.grid[1];
      const playerShips = this.assets.manifest.ships.filter((s) => s.role === 'player');
      const shipCards = playerShips.map((s) => {
        const owned = this.world.ownedShips.has(s.id);
        const cur = this.world.shipId === s.id;
        const lockedByBoss = !owned && s.requireBoss && (this.economy.stats.bossesSlain || 0) < 1;
        const btnLabel = owned ? '切换驾驶' : (lockedByBoss ? '🔒 击败海怪解锁' : `购买 ${s.price.toLocaleString()} G`);
        const disabled = !owned && (lockedByBoss || this.world.gold < s.price);
        const diffCells = s.grid[0] * s.grid[1] - curCells;
        const diffBadge = (!cur && diffCells > 0) ? ` <span class="tag low">+${diffCells}格</span>` : '';
        return `
          <div class="ship-card ${cur ? 'current' : ''}">
            <img src="${s.dirs.e.file}" />
            <strong>${s.name} <span class="tag">${s.grid[0]}×${s.grid[1]} 货舱</span> <span class="tag" style="color:#93c5fd;">${s.armoryGrid ? `${s.armoryGrid[0]}×${s.armoryGrid[1]}` : '4×3'} 武器库</span>${diffBadge}</strong>
            <div class="s-stats">船体 ${s.hp} · 航速 ${s.speed}</div>
            <small>${s.desc}</small>
            ${cur ? `<span class="cur-badge">⚓ 当前座驾</span>`
              : `<button class="px-btn sm ${owned ? 'cyan' : (!disabled ? 'gold' : 'disabled')}" data-ship="${s.id}" ${disabled ? 'disabled' : ''}>${btnLabel}</button>`}
          </div>`;
      }).join('');

      const renderModCard = (m) => {
        const md = G.MODULES_DATA[m.id];
        if (md.craftOnly) return this._craftOnlyCard(m, md);
        const canBuy = this.world.gold >= md.price;
        const ownedCnt = this.world.armory.items.filter((x) => x.id === m.id).length + this.world.armory.holding.filter((x) => x.id === m.id).length;
        return `
          <div class="trade-row ${ownedCnt > 0 ? 'boom' : ''}">
            <img src="${m.file}" class="item-ico" />
            <div class="t-info">
              <div class="t-name">${m.name} ${this._tierPillHtml(m.id)} <small>[${m.size[0]}×${m.size[1]}]</small>${ownedCnt > 0 ? `<span class="tag gold">武器库 ×${ownedCnt}</span>` : ''}</div>
              <div class="t-syn">${md.desc}</div>
            </div>
            <div class="t-act">
              <div class="t-price gold">${md.price} G</div>
              <button class="px-btn sm ${canBuy ? 'cyan' : 'disabled'}" data-buymod="${m.id}" ${canBuy ? '' : 'disabled'}>装入武器库</button>
            </div>
          </div>`;
      };
      const weaponList = this.assets.manifest.modules.filter((m) => G.MODULES_DATA[m.id]?.kind === 'weapon');
      const utilList = this.assets.manifest.modules.filter((m) => G.MODULES_DATA[m.id]?.kind !== 'weapon');
      const weaponMods = weaponList.map(renderModCard).join('');
      const utilMods = utilList.map(renderModCard).join('');

      $('modal-body').innerHTML = `
        <div class="service-bar">
          <div class="srv-item">
            <span>🔧 船体满血维修（受损 ${missingHp} HP）</span>
            <button id="btn-full-repair" class="px-btn sm ${missingHp > 0 && this.world.gold >= repairCost ? 'cyan' : 'disabled'}" ${missingHp > 0 && this.world.gold >= repairCost ? '' : 'disabled'}>${missingHp > 0 ? `维修 ${repairCost} G` : '船体完好'}</button>
          </div>
          <div class="srv-item">
            <span>🛡️ 出航货物险（本航次沉船赔付 60% 货值）</span>
            <button id="btn-buy-ins" class="px-btn sm ${!this.world.insuranceActive && this.world.gold >= insCost ? 'gold' : 'disabled'}" ${!this.world.insuranceActive && this.world.gold >= insCost ? '' : 'disabled'}>${this.world.insuranceActive ? '✅ 已投保生效' : `投保 ${insCost} G`}</button>
          </div>
        </div>
        <h3 class="sec-h">🚢 六大玩家战船进阶路线（换船自动保留全部货舱物品！）</h3>
        <div class="ship-grid three">${shipCards}</div>
        <h3 class="sec-h" style="margin-top:14px;">⚓ 招募 AI 护航僚舰编队（左右伴航 · 自动炮击抗伤 · 35 秒自动归队！）</h3>
        <div class="ship-grid" style="grid-template-columns:1fr 1fr;">
          ${(G.ESCORT_SHIPS || []).map((es) => {
            const owned = this.world.ownedEscorts.has(es.id);
            const shipM = this.assets.getShipMeta(es.shipId);
            const badgeM = this.assets.manifest.props.find((pr) => pr.id === es.badge);
            return `
              <div class="ship-card ${owned ? 'current' : ''}">
                <div style="display:flex;align-items:center;gap:10px;">
                  ${shipM ? `<img src="${shipM.dirs.e.file}" style="height:48px;" />` : ''}
                  ${badgeM ? `<img src="${badgeM.file}" style="height:36px;" />` : ''}
                </div>
                <strong>${es.name} <span class="tag">${es.hp}HP · ${es.weapon === 'frost' ? '寒晶冰炮' : '重加农炮'}</span></strong>
                <small>${es.desc}</small>
                ${owned ? `<span class="cur-badge">⚓ 已在编队左右护航</span>`
                  : `<button class="px-btn sm ${this.world.gold >= es.price ? 'gold' : 'disabled'}" data-escort="${es.id}" ${this.world.gold >= es.price ? '' : 'disabled'}>招募入列 ${es.price.toLocaleString()} G</button>`}
              </div>`;
          }).join('')}
        </div>
        <h3 class="sec-h" style="margin-top:14px;">👥 招募传奇船员（永久全局天赋加成！）</h3>
        <div class="ship-grid">
          ${G.CREW_MEMBERS.map((c) => {
            const hired = this.world.crew.has(c.id);
            const badgeMeta = this.assets.manifest.props.find((p) => p.id === c.badge);
            return `
              <div class="ship-card ${hired ? 'current' : ''}">
                <div style="display:flex;align-items:center;gap:8px;">
                  <img src="${this.assets.getPortraitSrc(c.portrait)}" style="height:48px;border-radius:6px;border:2px solid #e8a838;" />
                  ${badgeMeta ? `<img src="${badgeMeta.file}" style="height:36px;" />` : ''}
                </div>
                <strong>${c.name}</strong>
                <small>${c.desc}</small>
                ${hired ? `<span class="cur-badge">✅ 已在舰效力</span>`
                  : `<button class="px-btn sm ${this.world.gold >= c.price ? 'gold' : 'disabled'}" data-crew="${c.id}" ${this.world.gold >= c.price ? '' : 'disabled'}>招募 ${c.price} G</button>`}
              </div>`;
          }).join('')}
        </div>
        <h3 class="sec-h" style="margin-top:14px;">🚩 旗舰战术旗帜涂装（实时悬挂船桅飘扬 + 专属流派被动！）</h3>
        <div class="ship-grid three">
          ${G.SHIP_FLAGS.map((fl) => {
            const owned = this.world.ownedFlags.has(fl.id);
            const active = this.world.flagId === fl.id;
            const lockedBoss = !owned && fl.requireBoss && (this.economy.stats.bossesSlain || 0) < 1;
            const flMeta = this.assets.manifest.props.find((pr) => pr.id === fl.id);
            const disabled = !owned && (lockedBoss || this.world.gold < fl.price);
            const lbl = owned ? '升起此旗' : (lockedBoss ? '🔒 击败海怪免费解锁' : (fl.price > 0 ? `定制 ${fl.price} G` : '免费解锁'));
            return `
              <div class="ship-card ${active ? 'current' : ''}">
                ${flMeta ? `<img src="${flMeta.file}" style="height:44px;" />` : ''}
                <strong>${fl.name}</strong>
                <small>${fl.desc}</small>
                ${active ? `<span class="cur-badge">🚩 正在船桅飘扬</span>`
                  : `<button class="px-btn sm ${owned ? 'cyan' : (!disabled ? 'gold' : 'disabled')}" data-flag="${fl.id}" ${disabled ? 'disabled' : ''}>${lbl}</button>`}
              </div>`;
          }).join('')}
        </div>
        <h3 class="sec-h" style="margin-top:14px;">🐾 伴航宠物伙伴（实机飞翔/踏浪随行 + 专属趣味加成！）</h3>
        <div class="ship-grid three">
          ${(G.SHIP_PETS || []).map((pt) => {
            const owned = this.world.ownedPets.has(pt.id);
            const active = this.world.petId === pt.id;
            const pm = this.assets.manifest.props.find((pr) => pr.id === pt.id);
            const disabled = !owned && this.world.gold < pt.price;
            return `
              <div class="ship-card ${active ? 'current' : ''}">
                ${pm ? `<img src="${pm.file}" style="height:44px;" />` : ''}
                <strong>${pt.name}</strong>
                <small>${pt.desc}</small>
                ${active ? `<span class="cur-badge">🐾 正在身侧伴航</span>`
                  : `<button class="px-btn sm ${owned ? 'cyan' : (!disabled ? 'gold' : 'disabled')}" data-pet="${pt.id}" ${disabled ? 'disabled' : ''}>${owned ? '携宠出航' : `领养 ${pt.price} G`}</button>`}
              </div>`;
          }).join('')}
        </div>
        <h3 class="sec-h" style="margin-top:14px;">🦁 旗舰传说船首像（流派灵魂雕像加持！）</h3>
        <div class="ship-grid three">
          ${(G.SHIP_FIGUREHEADS || []).map((fg) => {
            const owned = this.world.ownedFigureheads.has(fg.id);
            const active = this.world.figureheadId === fg.id;
            const fm = this.assets.manifest.props.find((pr) => pr.id === fg.id);
            const disabled = !owned && this.world.gold < fg.price;
            return `
              <div class="ship-card ${active ? 'current' : ''}">
                ${fm ? `<img src="${fm.file}" style="height:46px;" />` : ''}
                <strong>${fg.name}</strong>
                <small>${fg.desc}</small>
                ${active ? `<span class="cur-badge">🦁 已装船首</span>`
                  : `<button class="px-btn sm ${owned ? 'cyan' : (!disabled ? 'gold' : 'disabled')}" data-fig="${fg.id}" ${disabled ? 'disabled' : ''}>${owned ? '装配此像' : `锻造 ${fg.price} G`}</button>`}
              </div>`;
          }).join('')}
        </div>
        <h3 class="sec-h" style="margin-top:14px;">⚔️ ${weaponList.length} 大主炮武器工坊（自由组合流派 · 金库：${this.world.gold.toLocaleString()} G）</h3>
        <div class="mod-grid">${weaponMods}</div>
        <h3 class="sec-h" style="margin-top:14px;">⚙️ ${utilList.length} 件连携与航行辅助工坊（贴紧火炮/货品激活满格连携！）</h3>
        <div class="mod-grid">${utilMods}</div>`;

      if ($('btn-full-repair')) $('btn-full-repair').onclick = () => {
        this.world.gold -= repairCost; p.hp = p.maxHp;
        this.sound.playSnap(true); this.showToast('🔧 船体已修复至 100% 满血！', 'gold');
        this.renderPortModal();
      };
      if ($('btn-buy-ins')) $('btn-buy-ins').onclick = () => {
        this.world.gold -= insCost; this.world.insuranceActive = true;
        this.sound.playSnap(true); this.showToast('🛡️ 货物保险已生效！大胆去风暴禁区摸金吧！', 'gold');
        this.renderPortModal();
      };

      $('modal-body').querySelectorAll('[data-ship]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.upgradeShip(b.dataset.ship);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      });

      $('modal-body').querySelectorAll('[data-escort]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.hireEscort(b.dataset.escort);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      });

      $('modal-body').querySelectorAll('[data-crew]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.recruitCrew(b.dataset.crew);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      });

      $('modal-body').querySelectorAll('[data-flag]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.selectOrBuyFlag(b.dataset.flag);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      });

      $('modal-body').querySelectorAll('[data-pet]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.selectOrBuyPet(b.dataset.pet);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      });

      $('modal-body').querySelectorAll('[data-fig]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.selectOrBuyFigurehead(b.dataset.fig);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      });

      this._bindWorkshopLinks($('modal-body'));
      $('modal-body').querySelectorAll('[data-buymod]').forEach((b) => {
        b.onclick = () => {
          const mid = b.dataset.buymod;
          const md = G.MODULES_DATA[mid];
          if (!md || md.craftOnly || this.world.gold < md.price) return;
          const added = this.world.armory.addItem(mid);
          if (!added) { this.showToast('独立「⚔️ 武器库」空间不够！去「🏛️ 特勤处」升级军械整备台扩容吧！', 'warn'); return; }
          this.world.gold -= md.price;
          this.world._recalcPlayerStats(false);
          this.sound.playSnap(true);
          this.showToast(`⚔️ 已装入独立武器库「${this.assets.getModuleMeta(mid).name}」！切到「⚔️ 武器库」排连携（绝不占货舱格！）`, 'gold');
          this.renderPortModal();
        };
      });
    }

    // ==================== TAB 4: 全海五港行情总表 + 酒馆悬赏 ====================
    _renderTavernTab() {
      const ports = this.economy.tradePorts;
      const headCols = ports.map((p) => `<th>${p.name.slice(0, 4)}</th>`).join('');
      const matrixRows = this.assets.manifest.goods.map((g) => {
        const cols = ports.map((p) => {
          const m = this.economy.getEffectiveMult(p.id, g.id);
          const pr = this.economy.getBuyPrice(p.id, g.id);
          const cls = m >= 1.55 ? 'cell-hot' : (m >= 1.25 ? 'cell-high' : (m <= 0.84 ? 'cell-low' : ''));
          return `<td class="${cls}">${pr}G<br><small>${Math.round(m * 100)}%</small></td>`;
        }).join('');
        return `<tr><td class="g-cell"><img src="${g.file}"/> ${g.name}</td>${cols}</tr>`;
      }).join('');

      const bountyCards = this.economy.bounties.map((b) => {
        const pct = Math.min(100, Math.round((b.progress / b.target) * 100));
        const ready = b.progress >= b.target && !b.claimed;
        return `
          <div class="bounty-card ${b.claimed ? 'done' : (ready ? 'ready' : '')}">
            <img src="${this.assets.getPortraitSrc(b.npc)}" />
            <div class="b-info">
              <strong>${b.title} <span class="tag gold">赏金 ${b.reward} G</span></strong>
              <small>${b.desc}</small>
              <div class="b-bar"><div style="width:${pct}%"></div></div>
              <span class="b-prog">${Math.min(b.progress, b.target)} / ${b.target}</span>
            </div>
            <div>
              ${b.claimed ? '<span class="cur-badge">✅ 已领取</span>'
                : (ready ? `<button class="px-btn sm gold" data-claim="${b.id}">领赏！</button>` : '<span class="tag">进行中</span>')}
            </div>
          </div>`;
      }).join('');

      $('modal-body').innerHTML = `
        <div class="tavern-grid">
          <div>
            <h3 class="sec-h">📊 全海 ${this.economy.tradePorts.length} 港实时物价矩阵（绿色抄底买入 · 橙红暴利卖出 · 左右滑动！）</h3>
            <div class="matrix-wrap"><table class="price-tbl"><thead><tr><th>贸易货品</th>${headCols}</tr></thead><tbody>${matrixRows}</tbody></table></div>
            <div class="dice-box">
              <div class="dice-head">
                <strong>🎲 酒馆海盗快骰（比大赢双倍 · 豹子获胜 3 倍狂赚！）</strong>
                <span class="tag gold">当前连胜 ${this.world.diceStreak} · 最佳 ${this.world.bestDiceStreak}</span>
              </div>
              <div class="dice-stage">
                ${(() => {
                  const faces = ['?', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
                  const r = this.world.lastDiceResult;
                  if (!r) return `<div class="dice-tip">选个筹码跟酒馆大胡子海盗掷双骰！平局原额退筹，掷出对子豹子获胜直接 <b>3 倍派彩</b>！</div>`;
                  const status = r.outcome === 'win'
                    ? (r.jackpot ? `<b style="color:#ffe57f">🎉 豹子暴击！狂赢 +${r.net} G！</b>` : `<b style="color:#6fd17e">✨ 赢下赌局 +${r.net} G！</b>`)
                    : (r.outcome === 'tie' ? `<b style="color:#7de0dc">🤝 平局！筹码已全额退回</b>` : `<b style="color:#ff7a6b">☠️ 惜败 -${r.wager} G，再来翻盘！</b>`);
                  return `
                    <div class="dice-row">
                      <span>你的双骰：<b class="die">${faces[r.playerDice[0]]}</b><b class="die">${faces[r.playerDice[1]]}</b> (${r.pSum}点)</span>
                      <span>海盗双骰：<b class="die enemy">${faces[r.pirateDice[0]]}</b><b class="die enemy">${faces[r.pirateDice[1]]}</b> (${r.eSum}点)</span>
                    </div>
                    <div class="dice-res">${status}</div>`;
                })()}
              </div>
              <div class="dice-bets">
                <span style="font-size:11.5px;color:#9ab0d4;">金库：<b>${this.world.gold.toLocaleString()} G</b></span>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${[50, 150, 400].map((amt) =>
                    `<button class="px-btn sm ${this.world.gold >= amt ? 'gold' : 'disabled'}" data-dice="${amt}" ${this.world.gold >= amt ? '' : 'disabled'}>🎲 押 ${amt}G</button>`
                  ).join('')}
                  <button id="btn-buy-rumor" class="px-btn sm ${this.world.gold >= 80 ? 'cyan' : 'disabled'}" ${this.world.gold >= 80 ? '' : 'disabled'}>🍺 请酒打听秘宝 (80G)</button>
                  <button id="btn-buy-tmap" class="px-btn sm ${this.world.treasureSpot || this.world.gold >= 260 ? 'gold' : 'disabled'}" ${this.world.treasureSpot || this.world.gold >= 260 ? '' : 'disabled'}>${this.world.treasureSpot ? '🗺️ 标好藏宝点' : '🗺️ 古藏宝图 (260G)'}</button>
                </div>
              </div>
            </div>
          </div>
          <div>
            <h3 class="sec-h">📜 酒馆悬赏合约（完成后一键领巨赏！）</h3>
            <div class="bounty-list">${bountyCards}</div>
            <div class="stat-box" style="margin-top:10px;">
              <h3>📖 船长航海生涯日志</h3>
              <div class="st-grid">
                <div><span>当前头衔</span><b style="color:${this.world.getCaptainRank().color}">${this.world.getCaptainRank().title}</b></div>
                <div><span>累计航程</span><b>${Math.round(this.world.distanceSailed)} 海里</b></div>
                <div><span>击沉海盗</span><b>${this.economy.stats.piratesSunk} 艘</b></div>
                <div><span>击败海怪</span><b>${this.economy.stats.bossesSlain} 只</b></div>
                <div><span>成功撤离</span><b>${this.world.extractCount} 次</b></div>
                <div><span>奇遇漂流瓶</span><b>${this.world.bottlesFound} 只</b></div>
                <div><span>商行投资港</span><b>${this.economy.getInvestedPortCount()} / ${this.economy.tradePorts.length} 港</b></div>
                <div><span>定期商行分红</span><b style="color:#ffe57f">+${this.economy.getTotalDividendPerCycle()} G / 30s</b></div>
                <div><span>攻毁海盗要塞</span><b>${this.world.fortsDestroyed} 座</b></div>
                <div><span>完成特快急单</span><b>${this.world.couriersCompleted} 单</b></div>
                <div><span>世界发现物</span><b style="color:#ffe57f">${this.world.foundDiscoveries ? this.world.foundDiscoveries.size : 0} / ${(this.world.discoveries || []).length} 处</b></div>
                <div><span>航图测绘进度</span><b style="color:#7de0dc">${this.world.getChartPercent()}% (${this.world.exploredCells.size}/${(G.CHART_COLS || 28) * (G.CHART_ROWS || 18)})</b></div>
                <div><span>护航僚舰编队</span><b style="color:#ffe57f">${this.world.ownedEscorts.size} / ${(G.ESCORT_SHIPS || []).length} 舰</b></div>
              </div>
            </div>
            ${(() => {
              const myWorth = this.world.gold + this.world.cargo.estimateCargoValue(this.economy);
              const myShip = this.assets.getShipMeta(this.world.shipId).name;
              const lb = this.economy.getLeaderboard(myWorth, myShip);
              return `
                <div class="stat-box" style="margin-top:10px;">
                  <h3>🏆 全海动态富豪排行榜（当前第 <b style="color:#ffe57f">#${lb.playerRank}</b> / ${lb.rows.length} 名）</h3>
                  <div style="display:flex;flex-direction:column;gap:4px;">
                    ${lb.rows.map((r, idx) => `
                      <div style="display:flex;align-items:center;gap:8px;padding:4px 7px;border-radius:6px;background:${r.isPlayer ? 'rgba(232,168,56,0.22)' : '#151f38'};border:1px solid ${r.isPlayer ? '#ffe57f' : '#243354'};font-size:11.5px;">
                        <b style="width:20px;color:${idx === 0 ? '#ffe57f' : '#9eb3d6'};">#${idx + 1}</b>
                        <img src="${this.assets.getPortraitSrc(r.npc)}" style="width:22px;height:22px;image-rendering:pixelated;border-radius:4px;" />
                        <span style="flex:1;color:${r.isPlayer ? '#ffe57f' : '#e5eefc'};font-weight:${r.isPlayer ? 800 : 600};">${r.name} <small style="color:#8da2c7;">(${r.ship})</small></span>
                        <b style="color:#7de0dc;">${r.worth.toLocaleString()} G</b>
                      </div>`).join('')}
                  </div>
                </div>`;
            })()}
          </div>
        </div>`;

      if ($('btn-buy-rumor')) {
        $('btn-buy-rumor').onclick = () => {
          const res = this.world.buyTavernRumor();
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      }
      if ($('btn-buy-tmap')) {
        $('btn-buy-tmap').onclick = () => {
          const res = this.world.buyTreasureMap();
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.renderPortModal();
        };
      }

      $('modal-body').querySelectorAll('[data-dice]').forEach((b) => {
        b.onclick = () => {
          const res = this.world.playTavernDice(Number(b.dataset.dice));
          if (!res.ok) { this.showToast(res.msg, 'warn'); return; }
          if (res.outcome === 'win') this.showToast(res.jackpot ? `🎲 豹子三倍大奖！狂赢 +${res.net} G！` : `🎲 酒馆快骰胜出 +${res.net} G！`, 'gold');
          this.renderPortModal();
        };
      });

      $('modal-body').querySelectorAll('[data-claim]').forEach((b) => {
        b.onclick = () => {
          const rw = this.economy.claimBounty(b.dataset.claim);
          if (rw > 0) {
            this.world.gold += rw;
            this.economy.recordEvent('gold', this.world.gold);
            this.sound.playHorn(true);
            this.sound.playCoin(4);
            this.showToast(`🎉 悬赏完成！领取赏金 +${rw.toLocaleString()} 金币！`, 'gold');
            if (!this.world.seaKingCelebrated && this.economy.bounties.every((x) => x.claimed)) {
              this.world.seaKingCelebrated = true;
              this.openSummaryModal('seaking', { reason: '完成全部 6 项传奇酒馆悬赏', totalGold: this.world.gold });
              return;
            }
            this.renderPortModal();
          }
        };
      });
    }

    // ==================== 九宫格数字盘 (789 / 456 / 123) 交互式全景大地图弹窗 ====================
    _updateSharedMap() {
      const layer = $('shared-map-markers');
      if (!layer) return;
      this._mapTimer = 0.15;
      const marker = (p, label, cls) => `<span class="sea-marker ${cls}" data-mx="${p.x}" data-my="${p.y}"
        style="left:${p.x / G.WORLD_W * 100}%;top:${p.y / G.WORLD_H * 100}%">${escapeText(label)}</span>`;
      const ships = this.world.remotePlayers.filter(p => !p.inSmoke && p.hp > 0);
      const wrecks = this.world.wreckCrates.filter(c => c.isShared && c.items.length + c.armoryItems.length);
      layer.innerHTML = [
        ...wrecks.map(c => marker(c, '☠ 残骸', 'wreck')),
        ...ships.map(p => marker(p, '⛵ ' + p.username.slice(0, 8), 'ship')),
        ...this.world.remoteBeacons.map(b => marker(b, '🚨 撤离信标', 'alert')),
      ].join('');
    }

    openMapModal() {
      this.activeModal = 'map';
      this.world.paused = true;
      $('modal-backdrop').style.display = 'flex';
      const w = this.world;
      const chartPct = w.getChartPercent();
      const discCnt = w.foundDiscoveries ? w.foundDiscoveries.size : 0;
      const discTotal = (w.discoveries || []).length;
      const nextMs = (G.CHART_MILESTONES || []).find((m) => !w.chartMilestones.has(m.pct));
      const msHint = nextMs ? `下档 ${nextMs.pct}% 奖 +${nextMs.reward}G` : '👑 100% 全图宗师！';
      $('modal-title').textContent = `🗺️ 九宫格数字盘全景航海图 (10,800×7,200) · 总测绘 ${chartPct}% · 发现物 ${discCnt}/${discTotal}（${msHint}）`;
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'none';

      const curReg = G.getZoneAt(w.player.x, w.player.y);
      const regionStripHtml = (G.SEA_REGIONS || []).map((rg) => {
        const pct = w.getRegionChartPercent(rg.id);
        const cx = Math.round((rg.x0 + rg.x1) / 2);
        const cy = Math.round((rg.y0 + rg.y1) / 2);
        const done = w.regionBonuses && w.regionBonuses.has(rg.id);
        const roleTag = rg.isCore ? '5~6级·核心' : (rg.isSpawnSector ? '1~2级·出生' : '3~4级');
        const cls = `${curReg === rg.id ? 'here' : ''} ${rg.isCore ? 'core' : (rg.isSpawnSector ? 'spawn' : '')}`;
        return `
          <div class="reg-chip ${cls}" data-mx="${cx}" data-my="${cy}" title="${rg.desc}（点击直设该区块航标！）">
            <span style="color:${rg.color};font-weight:800;white-space:nowrap;">${rg.name}</span>
            <span style="display:inline-flex;align-items:center;gap:5px;">
              <span class="reg-tier-tag" style="color:${rg.color};">${roleTag}</span>
              <b>${pct}%${done ? ' ✅' : ''}</b>
            </span>
          </div>`;
      }).join('');

      const news = this.economy.activeNews;
      const specHints = {
        port_sunhaven: '特产:朗姆/丝绸',
        port_coralbay: '特产:蜜酒/蓝鳍鱼',
        port_spice: '特产:番红花/咖啡',
        port_sakura: '特产:丝绸/青花瓷',
        port_frost: '特产:极寒冰/龙涎香',
        port_ironforge: '特产:金锭 · 船坞',
        port_oasis: '特产:番红花/星图',
        port_mistisle: '特产:星图/咖啡',
        port_blackmarket: '黑市:魔药/销赃',
        port_tortuga: '海盗城:朗姆/魔药',
        port_volcano_outpost: '熔岩哨站:金锭/销赃',
        landmark_shipwreck: '刷新:传奇藏宝箱',
      };
      const islHtml = w.islands.map((isl) => {
        const px = (isl.x / G.WORLD_W) * 100;
        const py = (isl.y / G.WORLD_H) * 100;
        const isHot = news && news.port === isl.id;
        const lv = isl.dockRadius > 0 ? this.economy.getPortInvestLevel(isl.id) : 0;
        const stars = lv > 0 ? ` ${'★'.repeat(lv)}` : '';
        const unlocked = w.visitedPorts && w.visitedPorts.has(isl.id);
        return `
          <div class="map-pin ${isl.zone} ${isHot ? 'hot' : ''}" data-mx="${isl.x}" data-my="${isl.y}"
               style="left:${px.toFixed(1)}%;top:${py.toFixed(1)}%;" title="${isl.desc}${unlocked ? '（已解锁航路快航！）' : ''}">
            <img src="${isl.file}" />
            <span>${isHot ? '🔥 ' : ''}${isl.name}${stars}${unlocked ? ' ⚡' : ''}</span>
            <em style="font-style:normal;font-size:8.5px;color:#9ed7e6;background:rgba(10,16,32,0.84);padding:1px 4px;border-radius:3px;margin-top:1px;">${specHints[isl.id] || ''}</em>
          </div>`;
      }).join('');

      // 九宫格 3×3 色块背景 + 经纬分界线 + 中央 [5] 核心禁区红框警示
      const regionBgSvg = (G.SEA_REGIONS || []).map((rg) => {
        const x = (rg.x0 / G.WORLD_W) * 720, y = (rg.y0 / G.WORLD_H) * 480;
        const rw = ((rg.x1 - rg.x0) / G.WORLD_W) * 720, rh = ((rg.y1 - rg.y0) / G.WORLD_H) * 480;
        const stroke = rg.isCore ? 'rgba(255,71,87,0.88)' : 'rgba(255,229,127,0.28)';
        const sw = rg.isCore ? '2.6' : '1.2';
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(rw + 0.5).toFixed(1)}" height="${(rh + 0.5).toFixed(1)}" fill="${rg.water}" stroke="${stroke}" stroke-width="${sw}"/>`;
      }).join('');

      const curSvg = w.currents.map((c) => {
        const x1 = (c.x1 / G.WORLD_W) * 720, y1 = (c.y1 / G.WORLD_H) * 480;
        const x2 = (c.x2 / G.WORLD_W) * 720, y2 = (c.y2 / G.WORLD_H) * 480;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#4bf2d8" stroke-width="3.2" stroke-opacity="0.45" stroke-dasharray="8 5" marker-end="url(#arr)"/>`;
      }).join('');

      // 27×18 航图测绘迷雾网格（九宫格每格 9×6 整除，未探索海域呈柔和暗蓝雾！）
      const cCols = G.CHART_COLS || 27;
      const cRows = G.CHART_ROWS || 18;
      const cwSvg = 720 / cCols;
      const chSvg = 480 / cRows;
      let fogSvg = '';
      for (let r = 0; r < cRows; r++) {
        for (let c = 0; c < cCols; c++) {
          if (!w.exploredCells.has(r * cCols + c)) {
            fogSvg += `<rect x="${(c * cwSvg).toFixed(1)}" y="${(r * chSvg).toFixed(1)}" width="${(cwSvg + 0.5).toFixed(1)}" height="${(chSvg + 0.5).toFixed(1)}" fill="rgba(8,14,30,0.44)" stroke="rgba(125,224,220,0.06)" stroke-width="0.5"/>`;
          }
        }
      }

      const discHtml = (w.discoveries || []).map((dc) => {
        const found = w.foundDiscoveries && w.foundDiscoveries.has(dc.id);
        return `
          <div class="map-disc ${found ? 'found' : ''}" data-mx="${dc.x}" data-my="${dc.y}"
               style="left:${(dc.x / G.WORLD_W * 100).toFixed(1)}%;top:${(dc.y / G.WORLD_H * 100).toFixed(1)}%;"
               title="${found ? dc.desc : '未探索的世界失落遗迹！航近即可发现并赢取巨额发现赏金！'}">
            ${found ? `🗿 ${dc.name}` : '❓ 未知遗迹'}
          </div>`;
      }).join('');

      const raftHtml = (w.supplyRafts || []).map((rf) => `
        <div class="map-buoy" data-mx="${rf.x}" data-my="${rf.y}"
             style="left:${(rf.x / G.WORLD_W * 100).toFixed(1)}%;top:${(rf.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#ffe57f;color:#ffe57f;background:rgba(46,32,16,0.92);">
          🪵 木筏补给
        </div>`).join('');

      const bellHtml = w.gauntletBell ? `
        <div class="map-buoy" data-mx="${w.gauntletBell.x}" data-my="${w.gauntletBell.y}"
             style="left:${(w.gauntletBell.x / G.WORLD_W * 100).toFixed(1)}%;top:${(w.gauntletBell.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#ff7a3b;color:#ffe57f;background:rgba(56,22,16,0.92);">
          🔔 试炼战钟
        </div>` : '';

      const bazaarHtml = w.bazaarShip ? `
        <div class="map-buoy" data-mx="${Math.round(w.bazaarShip.x)}" data-my="${Math.round(w.bazaarShip.y)}"
             style="left:${(w.bazaarShip.x / G.WORLD_W * 100).toFixed(1)}%;top:${(w.bazaarShip.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#f0a6d4;color:#ffe57f;background:rgba(42,20,62,0.94);">
          🏮 猫商集市
        </div>` : '';

      const balloonHtml = w.skyBalloon ? `
        <div class="map-buoy" data-mx="${Math.round(w.skyBalloon.x)}" data-my="${Math.round(w.skyBalloon.y)}"
             style="left:${(w.skyBalloon.x / G.WORLD_W * 100).toFixed(1)}%;top:${(w.skyBalloon.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#ff944d;color:#fff6d6;background:rgba(68,26,22,0.92);"
             title="碧海邮递热气球高空巡航中，定期向下方海面空投补给礼盒！">
          🎈 热气球
        </div>` : '';

      const tmapHtml = w.treasureSpot ? `
        <div class="map-boss" data-mx="${Math.round(w.treasureSpot.x)}" data-my="${Math.round(w.treasureSpot.y)}"
             style="left:${(w.treasureSpot.x / G.WORLD_W * 100).toFixed(1)}%;top:${(w.treasureSpot.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#ffe57f;color:#ffe57f;background:rgba(92,20,24,0.95);"
             title="藏宝图标记的黄金「X」沉船环礁！航近自动掘出重金与传说珍宝！">
          ❌ ${w.treasureSpot.name}
        </div>` : '';

      const wonderHtml = (w.wonders || []).map((wd) => `
        <div class="map-buoy" data-mx="${Math.round(wd.x)}" data-my="${Math.round(wd.y)}"
             style="left:${(wd.x / G.WORLD_W * 100).toFixed(1)}%;top:${(wd.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#f0a6d4;color:#ffe57f;background:rgba(36,24,52,0.9);"
             title="${wd.desc}">
          ${wd.name.split(' ')[0]} ${wd.name.split(' ')[1] ? wd.name.split(' ')[1].slice(0, 4) : ''}
        </div>`).join('');

      const buoyHtml = w.buoys.map((b) => `
        <div class="map-buoy" data-mx="${b.x}" data-my="${b.y}"
             style="left:${(b.x / G.WORLD_W * 100).toFixed(1)}%;top:${(b.y / G.WORLD_H * 100).toFixed(1)}%;">
          🟢 ${b.name.slice(0, 6)}
        </div>`).join('');

      const bossHtml = w.bosses.filter((b) => !b.dead).map((b) => `
        <div class="map-boss" data-mx="${b.x}" data-my="${b.y}"
             style="left:${(b.x / G.WORLD_W * 100).toFixed(1)}%;top:${(b.y / G.WORLD_H * 100).toFixed(1)}%;">
          👑 ${b.name.slice(0, 5)}
        </div>`).join('');

      const fortHtml = (w.forts || []).filter((f) => !f.dead).map((f) => `
        <div class="map-boss" data-mx="${f.x}" data-my="${f.y}"
             style="left:${(f.x / G.WORLD_W * 100).toFixed(1)}%;top:${(f.y / G.WORLD_H * 100).toFixed(1)}%;border-color:#ffad54;background:rgba(62,30,14,0.92);">
          🏰 要塞
        </div>`).join('');

      const zoneLbls = (G.SEA_REGIONS || []).map((rg) => {
        const roleTag = rg.isCore ? '5~6级·核心' : (rg.isSpawnSector ? '1~2级·出生' : '3~4级');
        return `
        <div class="sector-wm ${rg.isCore ? 'core' : ''}" style="left:${(((rg.x0 + rg.x1) * 0.5) / G.WORLD_W * 100).toFixed(1)}%;top:${(((rg.y0 + rg.y1) * 0.5) / G.WORLD_H * 100).toFixed(1)}%;color:${rg.color};">
          ${rg.num}
        </div>
        <div class="zone-lbl" style="left:${((rg.x0 + 160) / G.WORLD_W * 100).toFixed(1)}%;top:${((rg.y0 + 120) / G.WORLD_H * 100).toFixed(1)}%;color:${rg.color};">
          <span>${rg.name}</span>
          <span class="reg-tier-tag" style="color:${rg.color};">${roleTag}</span>
        </div>`;
      }).join('');

      const unlockedPorts = w.islands.filter((i) => i.dockRadius > 0 && w.visitedPorts && w.visitedPorts.has(i.id));
      const warpBtns = unlockedPorts.map((p) => {
        const fee = p.id === 'port_sunhaven' ? '免费' : '40G';
        return `<button class="px-btn sm cyan" data-warp="${p.id}" title="顺风快航直达「${p.name}」外港（脱战可用）">⚡ ${p.name} (${fee})</button>`;
      }).join('');

      const pxPct = (w.player.x / G.WORLD_W * 100).toFixed(1);
      const pyPct = (w.player.y / G.WORLD_H * 100).toFixed(1);

      $('modal-body').innerHTML = `
        <div class="region-strip" id="region-strip">${regionStripHtml}</div>
        <div class="big-map" id="big-map">
          <svg viewBox="0 0 720 480" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">
            <defs><marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#4bf2d8" fill-opacity="0.75"/></marker></defs>
            ${regionBgSvg}
            ${fogSvg}
            ${curSvg}
          </svg>
          ${zoneLbls}
          ${islHtml}
          ${discHtml}
          ${raftHtml}
          ${bellHtml}
          ${bazaarHtml}
          ${balloonHtml}
          ${tmapHtml}
          ${wonderHtml}
          ${buoyHtml}
          ${bossHtml}
          ${fortHtml}
          <div id="shared-map-markers"></div>
          <div class="map-player" style="left:${pxPct}%;top:${pyPct}%;">⛵ 你</div>
          ${w.waypoint ? `<div class="map-wp" style="left:${(w.waypoint.x / G.WORLD_W * 100).toFixed(1)}%;top:${(w.waypoint.y / G.WORLD_H * 100).toFixed(1)}%;">📍 航标</div>` : ''}
        </div>
        <div class="fast-travel-bar">
          <span style="color:#4ade80;font-weight:800;">🟢 绿色撤离点 (${w.buoys.length}座 · 每区块各1座)</span>
          <span style="color:#94a3b8;">1/3/7/9四角出生(1~2级) · 2/4/6/8四正(3~4级) · 5号核心(5~6级) · 撤离拦截舰严格匹配本区等级</span>
          ${w.waypoint ? `<button id="btn-clear-wp" class="px-btn sm" style="margin-left:auto;">清除航标</button>` : ''}
        </div>`;

      const mapEl = $('big-map');
      if (w.mpEnabled) this._updateSharedMap();
      mapEl.onclick = (e) => {
        const pin = e.target.closest('[data-mx]');
        if (pin) {
          this.world.setWaypoint(Number(pin.dataset.mx), Number(pin.dataset.my));
        } else {
          const rect = mapEl.getBoundingClientRect();
          this.world.setWaypoint(((e.clientX - rect.left) / rect.width) * G.WORLD_W, ((e.clientY - rect.top) / rect.height) * G.WORLD_H);
        }
        this.showToast('📍 航标已设好！跟着船周金色指针全速前进（按 H 自动领航）！', 'gold');
        this.closeModal();
      };
      $('region-strip').querySelectorAll('[data-mx]').forEach((el) => {
        el.onclick = () => {
          this.world.setWaypoint(Number(el.dataset.mx), Number(el.dataset.my));
          this.showToast('📍 已将航标指向该海域中央！扬帆去探索迷雾与未知遗迹吧！', 'gold');
          this.closeModal();
        };
      });
      $('modal-body').querySelectorAll('[data-warp]').forEach((btn) => {
        btn.onclick = () => {
          const res = this.world.fastTravelToPort(btn.dataset.warp);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          if (res.ok) this.closeModal();
        };
      });
      if ($('btn-clear-wp')) $('btn-clear-wp').onclick = () => { this.world.setWaypoint(null); this.openMapModal(); };
    }

    // ==================== 主线剧情对话框弹窗 ====================
    openStoryModal() {
      const cur = this.world.getCurrentStory();
      if (!cur) { this.openCodexModal(); return; }
      this.activeModal = 'story';
      this.world.paused = true;
      $('modal-backdrop').style.display = 'flex';
      $('modal-title').textContent = `📖 碧海秘宝录 · 第 ${cur.ch} 章：${cur.title}`;
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'none';
      $('modal-body').innerHTML = `
        <div class="summary-box">
          <img src="${this.assets.getPortraitSrc(cur.npc)}" class="sum-ava" />
          <h2>第 ${cur.ch} 章 · ${cur.title}</h2>
          <p style="background:#0f1629;padding:12px 16px;border-radius:10px;border:1px solid #354a78;">“${cur.dialogue}”</p>
          <div class="sum-stats">
            <div><span>🎯 本章目标</span><b>${cur.goalText}</b></div>
            <div><span>💰 达成赏金</span><b style="color:#ffe57f">+${cur.rewardGold} G</b></div>
          </div>
          <div style="display:flex;gap:10px;">
            <button id="btn-story-pin" class="px-btn gold">📍 立即在海图标注导航航标！</button>
            <button id="btn-story-ok" class="px-btn cyan">⛵ 明白了，继续航行</button>
          </div>
        </div>`;
      $('btn-story-pin').onclick = () => {
        if (cur.targetPos) this.world.setWaypoint(cur.targetPos[0], cur.targetPos[1]);
        this.showToast(`📍 已为你标注「${cur.title}」任务航标，跟着金色箭头出发！`, 'gold');
        this.closeModal();
      };
      $('btn-story-ok').onclick = () => this.closeModal();
    }

    // ==================== 荣誉勋章墙 & 船长藏馆图鉴 & 快捷键存档 (L · 3标签殿堂) ====================
    openCodexModal() {
      this.activeModal = 'codex';
      this.world.paused = true;
      $('modal-backdrop').style.display = 'flex';
      const w = this.world;
      $('modal-title').textContent = `🏅 船长荣耀殿堂 · 勋章 ${w.achievements.size}/${G.ACHIEVEMENTS.length} · 249 件纯像素八海大世界图鉴`;
      $('modal-npc-bar').style.display = 'none';

      const tabs = [
        ['medals', `🏅 勋章与主线 (1)`],
        ['museum', `🏆 藏馆与人物图鉴 (2)`],
        ['settings', `⚙️ 快捷键与存档 (3)`],
      ];
      $('modal-tabs').innerHTML = tabs.map(([id, label]) =>
        `<button class="tab-btn ${this.codexTab === id ? 'active' : ''}" data-ctab="${id}">${label}</button>`
      ).join('');
      $('modal-tabs').querySelectorAll('.tab-btn').forEach((btn) => {
        btn.onclick = () => {
          this.codexTab = btn.dataset.ctab;
          this.openCodexModal();
        };
      });

      if (this.codexTab === 'medals') {
        const achHtml = G.ACHIEVEMENTS.map((a) => {
          const unlocked = w.achievements.has(a.id);
          return `
            <div class="bounty-card ${unlocked ? 'ready' : 'done'}" style="opacity:${unlocked ? 1 : 0.55};">
              <div style="font-size:28px;width:42px;text-align:center;">${a.icon}</div>
              <div class="b-info">
                <strong>${a.title} ${unlocked ? '<span class="tag gold">✅ 已解锁</span>' : '<span class="tag">未解锁</span>'}</strong>
                <small>${a.desc}</small>
              </div>
            </div>`;
        }).join('');

        const storyHtml = G.STORY_CHAPTERS.map((st, idx) => {
          const done = idx < w.storyIndex;
          const cur = idx === w.storyIndex;
          return `<div class="syn-row" style="border-left:3px solid ${done ? '#6fd17e' : (cur ? '#ffe57f' : '#4a5f8a')}">
            <b>Ch.${st.ch} ${st.title}</b> ${done ? '✅' : (cur ? '🔥 进行中' : '🔒')} — <small style="color:#9ab0d4">${st.goalText}</small>
          </div>`;
        }).join('');

        $('modal-body').innerHTML = `
          <h3 class="sec-h">🏅 ${G.ACHIEVEMENTS.length} 大航海荣誉勋章（达成自动弹窗解锁！）</h3>
          <div class="mod-grid">${achHtml}</div>
          <h3 class="sec-h" style="margin-top:14px;">📖 碧海秘宝录 · 7 章主线进程（${Math.min(w.storyIndex, 7)} / 7）</h3>
          <div class="syn-list" style="max-height:150px;">${storyHtml}</div>
          ${w.voyageLog.length > 0 ? `
            <h3 class="sec-h" style="margin-top:14px;">📜 船长航海日记（近期高光记录）</h3>
            <div class="syn-list" style="max-height:120px;">
              ${w.voyageLog.map((ln) => `<div class="syn-row" style="border-left:3px solid #7de0dc">${ln}</div>`).join('')}
            </div>` : ''}`;
      } else if (this.codexTab === 'museum') {
        const shipMeta = this.assets.getShipMeta(w.shipId);
        const flagAsset = this.assets.manifest.props.find((pr) => pr.id === w.flagId);
        const flagMeta = (G.SHIP_FLAGS || []).find((f) => f.id === w.flagId);
        const petAsset = w.petId ? this.assets.manifest.props.find((pr) => pr.id === w.petId) : null;
        const petMeta = w.petId ? (G.SHIP_PETS || []).find((p) => p.id === w.petId) : null;
        const figAsset = w.figureheadId ? this.assets.manifest.props.find((pr) => pr.id === w.figureheadId) : null;
        const figMeta = w.figureheadId ? (G.SHIP_FIGUREHEADS || []).find((f) => f.id === w.figureheadId) : null;
        const rank = w.getCaptainRank();
        const rankAsset = this.assets.manifest.props.find((pr) => pr.id === rank.icon);

        const bossCards = w.bosses.map((b) => {
          const mMeta = this.assets.manifest.monsters.find((m) => m.id === b.id);
          return `
            <div class="trophy-card ${b.dead ? 'slain' : ''}">
              ${mMeta ? `<img src="${mMeta.file}" alt="${b.name}" />` : ''}
              <strong>${b.name}</strong>
              <small>${b.dead ? '🏆 已击沉！海域暂歇恢复中' : `⚔️ 活跃巡弋 · HP ${Math.ceil(b.hp)}/${b.maxHp}`}</small>
              <button class="px-btn sm ${b.dead ? '' : 'gold'}" data-pin-boss="${b.x},${b.y}" data-boss-label="${b.name}">
                ${b.dead ? '📍 标注巢穴' : '🎯 标注狩猎航标'}
              </button>
            </div>`;
        }).join('');

        const discCards = (w.discoveries || []).map((dc) => {
          const dAsset = this.assets.manifest.props.find((pr) => pr.id === dc.id);
          const got = w.foundDiscoveries && w.foundDiscoveries.has(dc.id);
          const rg = (G.SEA_REGIONS || []).find((r) => r.id === dc.region);
          return `
            <div class="trophy-card ${got ? 'slain' : ''}" style="opacity:${got ? 1 : 0.72};">
              ${dAsset ? `<img src="${dAsset.file}" style="height:56px;${got ? '' : 'filter:brightness(0.28) contrast(1.4);'}" alt="${dc.name}" />` : ''}
              <strong>${got ? dc.name : '❓ 未知世界遗迹'} ${got ? '<span class="tag gold">✅ 已发现</span>' : '<span class="tag">待探索</span>'}</strong>
              <small>${rg ? rg.name : dc.region} · 发现赏金 +${dc.reward}G${got ? `<br>${dc.desc}` : '<br>驶入对应海域迷雾寻找这座传说奇观！'}</small>
              <button class="px-btn sm ${got ? '' : 'cyan'}" data-pin-boss="${dc.x},${dc.y}" data-boss-label="${got ? dc.name : '未知失落遗迹'}">
                ${got ? '📍 重游故地' : '🧭 标注大致坐标'}
              </button>
            </div>`;
        }).join('');

        const fishCards = (G.SEA_FISH || []).map((f) => {
          const fAsset = this.assets.manifest.props.find((pr) => pr.id === f.id);
          const got = w.caughtFish && w.caughtFish.has(f.id);
          return `
            <div class="trophy-card ${got ? 'slain' : ''}" style="opacity:${got ? 1 : 0.65};">
              ${fAsset ? `<img src="${fAsset.file}" style="height:48px;" alt="${f.name}" />` : ''}
              <strong>${f.name} ${got ? '<span class="tag gold">✅ 已钓起</span>' : '<span class="tag">待垂钓</span>'}</strong>
              <small>${f.zoneName} · +${f.gold}G · ${f.bonus}</small>
            </div>`;
        }).join('');
        const anglerBadge = this.assets.manifest.props.find((pr) => pr.id === 'badge_master_angler');

        const portraitCards = this.assets.manifest.portraits.map((pt) => `
          <div class="trophy-card">
            <img src="${pt.file}" style="height:56px;border-radius:6px;border:2px solid #e8a838;" alt="${pt.name}" />
            <strong>${pt.name}</strong>
            <small>${pt.role}</small>
          </div>`).join('');

        $('modal-body').innerHTML = `
          <h3 class="sec-h">⛵ 船长当前旗舰与全配置展台（测绘进度 ${w.getChartPercent()}% · 航程 ${Math.round(w.distanceSailed)} nm）</h3>
          <div class="loadout-strip">
            <div class="loadout-slot">
              <img src="${shipMeta.file}" alt="${shipMeta.name}" />
              <span>当前旗舰</span>
              <b>${shipMeta.name}</b>
            </div>
            <div class="loadout-slot">
              ${rankAsset ? `<img src="${rankAsset.file}" alt="${rank.title}" />` : ''}
              <span>船长爵位</span>
              <b style="color:${rank.color}">${rank.title}</b>
            </div>
            <div class="loadout-slot">
              ${flagAsset ? `<img src="${flagAsset.file}" alt="${flagMeta?.name || ''}" />` : ''}
              <span>船桅战术旗</span>
              <b>${flagMeta ? flagMeta.name : '默认旗帜'}</b>
            </div>
            <div class="loadout-slot">
              ${petAsset ? `<img src="${petAsset.file}" alt="${petMeta?.name || ''}" />` : '<div style="height:42px;display:flex;align-items:center;font-size:22px;">🦜</div>'}
              <span>随船活体宠</span>
              <b>${petMeta ? petMeta.name : '未领养（船坞选配）'}</b>
            </div>
            <div class="loadout-slot">
              ${figAsset ? `<img src="${figAsset.file}" alt="${figMeta?.name || ''}" />` : '<div style="height:42px;display:flex;align-items:center;font-size:22px;">🦁</div>'}
              <span>传奇船首像</span>
              <b>${figMeta ? figMeta.name : '未装配（船坞选配）'}</b>
            </div>
          </div>

          <h3 class="sec-h" style="margin-top:14px;">🗿 八大海域 · 世界发现物图鉴（已发现 ${w.foundDiscoveries ? w.foundDiscoveries.size : 0}/${(w.discoveries || []).length} 处失落遗迹！）</h3>
          <div class="museum-grid">${discCards}</div>

          <h3 class="sec-h" style="margin-top:14px;">👑 5 大深海史诗海怪 Boss 狩猎陈列架（累计讨伐 ${this.economy.stats.bossesSlain} 次）</h3>
          <div class="museum-grid">${bossCards}</div>

          <h3 class="sec-h" style="margin-top:14px;">🎣 四海黄金垂钓台 · 传说奇鱼图鉴（已收集 ${w.caughtFish ? w.caughtFish.size : 0}/4 · 累计钓获 ${w.fishCaughtTotal || 0} 条 · 海面按 [R] 抛竿！）${anglerBadge && w.caughtFish && w.caughtFish.size >= 4 ? ` <img src="${anglerBadge.file}" style="height:22px;vertical-align:middle;image-rendering:pixelated;" />` : ''}</h3>
          <div class="museum-grid">${fishCards}</div>

          <h3 class="sec-h" style="margin-top:14px;">🧭 10 位纯代码手绘像素角色立绘全图鉴（0% AI 味）</h3>
          <div class="portrait-grid">${portraitCards}</div>`;

        $('modal-body').querySelectorAll('[data-pin-boss]').forEach((btn) => {
          btn.onclick = () => {
            const [bx, by] = btn.dataset.pinBoss.split(',').map(Number);
            w.setWaypoint(bx, by);
            this.showToast(`🎯 已标注「${btn.dataset.bossLabel}」狩猎航标！按 H 自动巡航或全速出击！`, 'gold');
            this.closeModal();
          };
        });
      } else {
        $('modal-body').innerHTML = `
          <h3 class="sec-h">⌨️ 航海操作快捷键速查（键鼠 / 笔记本纯键盘双友好）</h3>
          <div class="keys-grid">
            <div><span>8 向丝滑航行</span><kbd>WASD / ↑↓←→</kbd></div>
            <div><span>瞄准齐射火炮</span><kbd>左键 / J 锁敌</kbd></div>
            <div><span>顺风疾驰/撞角</span><kbd>Space / 右键</kbd></div>
            <div><span>烟幕/水雷/抢修</span><kbd>Q / E / F</kbd></div>
            <div><span>海底寻宝声纳脉冲</span><kbd>X</kbd></div>
            <div><span>四海黄金垂钓拉竿</span><kbd>R / 左键</kbd></div>
            <div><span>进港/木筏/猫商/战钟</span><kbd>G / Enter</kbd></div>
            <div><span>启动海上撤离</span><kbd>T</kbd></div>
            <div><span>网格货舱 / 拖中旋转</span><kbd>B / 拖中 R 或右键</kbd></div>
            <div><span>独立武器库 / 船长特勤处</span><kbd>K / U</kbd></div>
            <div><span>实时搜刮残骸 / 靠港</span><kbd>G / Enter</kbd></div>
            <div><span>自由拖移面板与窗口</span><kbd>按住 ⋮⋮ 把手 / 双击复原</kbd></div>
            <div><span>全景海图/勋章</span><kbd>V / L</kbd></div>
            <div><span>自动领航至航标</span><kbd>H</kbd></div>
            <div><span>广角/标准视野</span><kbd>C</kbd></div>
            <div><span>昼夜/配乐/静音</span><kbd>N / P / M</kbd></div>
          </div>
          <div class="save-box">
            <div class="save-head">
              <strong>🧭 界面桌台布局（所有 HUD 面板与窗口均可按住 ⋮⋮ 自由拖动！）</strong>
              <button id="btn-reset-hud" class="px-btn sm cyan">↺ 恢复默认界面布局</button>
            </div>
            <div class="save-head" style="margin-top:10px;">
              <strong>🔊 主音量调节（当前 <span id="vol-pct">${Math.round(this.sound.volume * 100)}</span>%）</strong>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <input id="vol-slider" type="range" min="0" max="100" value="${Math.round(this.sound.volume * 100)}" style="width:180px;accent-color:#ffe57f;cursor:pointer;" />
                <button id="btn-set-bgm" class="px-btn sm">${this.sound.musicEnabled ? '🎵 配乐：开' : '🔕 配乐：关'}</button>
                <button id="btn-set-mute" class="px-btn sm">${this.sound.muted ? '🔇 全局：静音' : '🔊 全局：有声'}</button>
              </div>
            </div>
            <div class="save-head" style="margin-top:10px;">
              <strong>💾 跨机离线存档码导入 / 导出</strong>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button id="btn-save-export" class="px-btn sm cyan">📤 生成存档码</button>
                <button id="btn-save-import" class="px-btn sm gold">📥 导入存档码</button>
                ${G.canResetSave() ? `<button id="btn-reset-save" class="px-btn sm" style="border-color:#ff7066;color:#ffd4cf;">🗑️ 清档重开</button>` : ''}
              </div>
            </div>
            <textarea id="save-code-box" rows="3" placeholder="点「生成存档码」导出当前航程 JSON，或粘贴存档码后点「导入存档码」恢复进度..."></textarea>
          </div>`;

        if ($('btn-reset-hud')) $('btn-reset-hud').onclick = () => {
          this.resetHudLayout();
        };
        if ($('vol-slider')) $('vol-slider').oninput = (e) => {
          const pct = Number(e.target.value);
          this.sound.setVolume(pct / 100);
          if ($('vol-pct')) $('vol-pct').textContent = String(pct);
        };
        if ($('btn-set-bgm')) $('btn-set-bgm').onclick = () => {
          const on = this.sound.toggleMusic();
          this.showToast(on ? '🎵 16-bit 航海配乐已开启' : '🎵 配乐已关闭');
          this.openCodexModal();
        };
        if ($('btn-set-mute')) $('btn-set-mute').onclick = () => {
          const m = this.sound.toggleMute();
          this.showToast(m ? '🔇 全部声音已静音' : '🔊 声音已开启');
          this.openCodexModal();
        };
        if ($('btn-save-export')) $('btn-save-export').onclick = () => {
          const code = w.exportSaveCode();
          $('save-code-box').value = code;
          $('save-code-box').select();
          this.showToast('📤 已导出当前航程存档码！按 Ctrl+C 即可复制到其他电脑！', 'gold');
        };
        if ($('btn-save-import')) $('btn-save-import').onclick = () => {
          const res = w.importSaveCode($('save-code-box').value);
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          if (res.ok) this.openCodexModal();
        };
        if ($('btn-reset-save')) {
          let armed = false;
          $('btn-reset-save').onclick = () => {
            if (!G.canResetSave()) return;
            if (!armed) {
              armed = true;
              $('btn-reset-save').textContent = '⚠️ 再点一次确认重开！';
              return;
            }
            w.resetNewGame();
            this.showToast('⛵ 已重置航程，从晨光自由港重新开启大航海！', 'gold');
            this.closeModal();
          };
        }
      }
    }

    // ==================== 绘本漂流瓶二选一奇遇事件弹窗 ====================
    openEncounterModal(enc) {
      if (!enc) return;
      this.activeModal = 'encounter';
      this.world.paused = true;
      $('modal-backdrop').style.display = 'flex';
      $('modal-title').textContent = `🍾 碧海奇遇 · ${enc.title}`;
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'none';
      const canA = !enc.optA.cost || this.world.gold >= enc.optA.cost;
      $('modal-body').innerHTML = `
        <div class="summary-box">
          <img src="${this.assets.getPortraitSrc(enc.npc)}" class="sum-ava" />
          <h2>${enc.title}</h2>
          <p style="background:#0f1629;padding:12px 16px;border-radius:10px;border:1px solid #354a78;">“${enc.story}”</p>
          <div class="ship-grid" style="grid-template-columns:1fr 1fr;width:100%;max-width:560px;margin-top:6px;">
            <div class="ship-card">
              <strong>${enc.optA.label}</strong>
              <small>${enc.optA.desc}</small>
              <button id="btn-enc-a" class="px-btn sm ${canA ? 'gold' : 'disabled'}" ${canA ? '' : 'disabled'}>选择方案 A</button>
            </div>
            <div class="ship-card">
              <strong>${enc.optB.label}</strong>
              <small>${enc.optB.desc}</small>
              <button id="btn-enc-b" class="px-btn sm cyan">选择方案 B</button>
            </div>
          </div>
        </div>`;
      if ($('btn-enc-a')) $('btn-enc-a').onclick = () => {
        const res = this.world.resolveEncounter(enc.id, 'A');
        this.showToast(res.msg, 'gold');
        this.closeModal();
      };
      if ($('btn-enc-b')) $('btn-enc-b').onclick = () => {
        const res = this.world.resolveEncounter(enc.id, 'B');
        this.showToast(res.msg, 'gold');
        this.closeModal();
      };
    }

    // ==================== 月光黑帆流动猫商集市窗口 (黑猫大掌柜·墨墨) ====================
    openBazaarModal() {
      this.activeModal = 'bazaar';
      this.world.paused = true;
      this.sound.playHarborBell();
      $('modal-backdrop').style.display = 'flex';
      $('modal-title').textContent = '🏮 月光黑帆流动集市 · 黑猫大掌柜「墨墨」特惠铺';
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'flex';
      $('npc-portrait').src = this.assets.getPortraitSrc('npc_bazaar_cat');
      $('npc-speech').textContent = '喵哈哈！有缘在浪尖偶遇本大掌柜的船长，今日限定「招财黑猫金偶」「海神定风锚符」与 78 折神炮任你挑！你手里要是有沉没皇冠、海王圣杯、龙涎香之类的稀世珍品，墨墨一律 140% 天价收走喵！';

      const w = this.world;
      const deals = w.getBazaarDeals();
      const dealCards = deals.map((d) => {
        const meta = this.assets.getItemMeta(d.id);
        const canBuy = w.gold >= d.price;
        return `
          <div class="ship-card">
            <img src="${meta.file}" style="height:52px;" />
            <strong>${meta.name} <span class="tag hot">${d.tag}</span></strong>
            <small>${itemDescription(d.id, meta)}</small>
            <button class="px-btn sm ${canBuy ? 'gold' : 'disabled'}" data-bazaar-buy="${d.id}" data-bazaar-price="${d.price}" ${canBuy ? '' : 'disabled'}>🐈‍⬛ 购入 ${d.price} G</button>
          </div>`;
      }).join('');

      const ev = w.getCombinedEval();
      const myExotics = [...w.cargo.items, ...(w.safeBox ? w.safeBox.items : [])].filter((i) => i.kind === 'good' && i.id !== 'good_chest' && i.id !== 'good_seawater_filter');
      const buybackHtml = myExotics.length === 0
        ? `<div class="empty-tip">船舱暂无可寄售珍品；带回紫/小金/绝密大红或海洋之泪来找墨墨可享 140% 珍品收购价喵！</div>`
        : myExotics.map((it) => {
          const meta = this.assets.getGoodMeta(it.id);
          const isExo = G.getItemTier(it.id).id >= 4;
          const est = Math.round(w.getSellPriceAdjusted(it, 'port_sunhaven', ev) * (isExo ? 1.40 : 1.05));
          return `
            <div class="trade-row sell">
              <img src="${meta.file}" class="item-ico" />
              <div class="t-info">
                <div class="t-name">${meta.name} ${this._tierPillHtml(it.id)} ${isExo ? '<span class="tag hot">✨ 140%珍品天价!</span>' : '<span class="tag">105%回收</span>'}</div>
                <div class="t-syn">${meta.synergy || ''}</div>
              </div>
              <div class="t-act">
                <div class="t-price gold">${est.toLocaleString()} G</div>
                <button class="px-btn sm gold" data-bazaar-sell="${it.uid}">卖给墨墨</button>
              </div>
            </div>`;
        }).join('');

      $('modal-body').innerHTML = `
        <h3 class="sec-h">🏮 今日限定奇珍与限时 78 折神炮（随身金库：${w.gold.toLocaleString()} G）</h3>
        <div class="ship-grid three">${dealCards}</div>
        <h3 class="sec-h" style="margin-top:14px;">💎 黑猫掌柜珍品高价回收（皇冠 / 圣杯 / 龙鳞 / 星图 / 龙涎香统统 140% 天价！）</h3>
        <div class="scroll-list" style="max-height:190px;">${buybackHtml}</div>`;

      $('modal-body').querySelectorAll('[data-bazaar-buy]').forEach((b) => {
        b.onclick = () => {
          const res = w.buyFromBazaar(b.dataset.bazaarBuy, Number(b.dataset.bazaarPrice));
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.openBazaarModal();
        };
      });
      $('modal-body').querySelectorAll('[data-bazaar-sell]').forEach((b) => {
        b.onclick = () => {
          const res = w.sellExoticToBazaar(Number(b.dataset.bazaarSell));
          this.showToast(res.msg, res.ok ? 'gold' : 'warn');
          this.openBazaarModal();
        };
      });
    }

    // ==================== 海王试炼战钟碑挑战窗口 (皇家总提督·雷恩) ====================
    openGauntletModal() {
      this.activeModal = 'gauntlet';
      this.world.paused = true;
      this.sound.playHarborBell();
      $('modal-backdrop').style.display = 'flex';
      $('modal-title').textContent = '🔔 海王试炼战钟碑 · 皇家海军总提督悬赏擂台';
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'flex';
      $('npc-portrait').src = this.assets.getPortraitSrc('npc_admiral');
      $('npc-speech').textContent = '哈哈，勇敢的船长！老夫雷恩在此设下 3 波碧海舰队大试炼——敲响战钟，在海面连克海盗、蒸汽铁甲与幽灵舰队，3,700 金币重赏与「满载藏宝箱 + 海王黄金圣杯」全是你的！';
      const w = this.world;
      $('modal-body').innerHTML = `
        <div class="summary-box">
          <img src="assets/pxl/out/gauntlet_and_trident/sprites/prop_gauntlet_bell.png" style="height:88px;image-rendering:pixelated;" />
          <h2>⚔️ 碧海三波舰队连战试炼</h2>
          <p>已通关次数：<b>${w.gauntletWins} 次</b> · 建议配好「海神三叉戟雷炮 / 希腊火龙炎炮」或带上 2 艘 AI 护航僚舰并肩迎战！</p>
          <div class="sum-stats">
            <div><span>第 1 波 · 劫掠先遣队</span><b>海盗船 + 暗影快艇 (+600 G)</b></div>
            <div><span>第 2 波 · 铁甲重装队</span><b>双蒸汽铁甲猎舰 (+1,100 G)</b></div>
            <div><span>第 3 波 · 幽灵决战波</span><b style="color:#ffe57f">双幽灵风暴舰 (+2,000 G + 藏宝箱 + 海王圣杯!)</b></div>
          </div>
          <div style="display:flex;gap:10px;">
            <button id="btn-start-gauntlet" class="px-btn gold">🔔 敲响战钟！立刻开战！</button>
            <button id="btn-cancel-gauntlet" class="px-btn">暂缓挑战，先去整备</button>
          </div>
        </div>`;
      $('btn-start-gauntlet').onclick = () => {
        const res = this.world.startGauntlet();
        this.closeModal();
        this.showToast(res.msg, res.ok ? 'gold' : 'warn');
      };
      $('btn-cancel-gauntlet').onclick = () => this.closeModal();
    }

    // ==================== 荒海木筏补给驿站快捷补给窗口 ====================
    openRaftModal() {
      this.activeModal = 'raft';
      this.world.paused = true;
      this.sound.playHarborBell();
      $('modal-backdrop').style.display = 'flex';
      $('modal-title').textContent = '🪵 荒海木筏补给驿站（风暴禁区前最后补给点！）';
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'flex';
      $('npc-portrait').src = this.assets.getPortraitSrc('npc_raft_hermit');
      $('npc-speech').textContent = '嘿小伙子！前边就是风暴搜打撤禁区啦！在老波波这儿把船修满、顺手带颗黑火药桶和货物保险再闯，保你满载而归！';

      const w = this.world;
      const p = w.player;
      const needHp = Math.ceil(p.maxHp - p.hp);
      $('modal-body').innerHTML = `
        <div class="ship-grid">
          <div class="ship-card">
            <img src="assets/pxl/out/items_modules/sprites/mod_repair.png" style="height:56px;" />
            <strong>🔧 紧急修补船体</strong>
            <small>立刻恢复 +80 HP 并扑灭甲板火焰（当前 ${Math.ceil(p.hp)}/${p.maxHp}）</small>
            <button id="raft-heal" class="px-btn sm ${needHp > 0 && w.gold >= 50 ? 'cyan' : 'disabled'}" ${needHp > 0 && w.gold >= 50 ? '' : 'disabled'}>${needHp > 0 ? '修补 50 G' : '已满血'}</button>
          </div>
          <div class="ship-card">
            <img src="assets/pxl/out/items_modules/sprites/mod_powder.png" style="height:56px;" />
            <strong>💣 战备黑火药桶</strong>
            <small>装舱贴着火炮立刻 +45% 射速/+25% 伤害，风暴区破敌利器！</small>
            <button id="raft-powder" class="px-btn sm ${w.gold >= 220 ? 'gold' : 'disabled'}" ${w.gold >= 220 ? '' : 'disabled'}>补购 220 G</button>
          </div>
          <div class="ship-card">
            <img src="assets/pxl/out/items_goods/sprites/good_rum.png" style="height:56px;" />
            <strong>🍺 提神朗姆酒</strong>
            <small>装舱贴着火炮 +20% 船员装填士气，还能回港卖钱！</small>
            <button id="raft-rum" class="px-btn sm ${w.gold >= 80 ? 'cyan' : 'disabled'}" ${w.gold >= 80 ? '' : 'disabled'}>补购 80 G</button>
          </div>
          <div class="ship-card">
            <img src="assets/pxl/out/items_modules/sprites/mod_armor.png" style="height:56px;" />
            <strong>🛡️ 临时出航保险</strong>
            <small>万一在风暴区不幸沉船，立刻赔付 60% 货舱估值！</small>
            <button id="raft-ins" class="px-btn sm ${!w.insuranceActive && w.gold >= 120 ? 'gold' : 'disabled'}" ${!w.insuranceActive && w.gold >= 120 ? '' : 'disabled'}>${w.insuranceActive ? '✅ 已生效' : '投保 120 G'}</button>
          </div>
        </div>
        <div style="text-align:center;margin-top:14px;font-size:13px;color:#ffe57f;">当前随身金库：<b>${w.gold.toLocaleString()} G</b></div>`;

      if ($('raft-heal')) $('raft-heal').onclick = () => {
        w.gold -= 50; p.hp = Math.min(p.maxHp, p.hp + 80); p.burnTimer = 0;
        this.sound.playSnap(true); this.showToast('🔧 船体抢修完成 +80 HP！', 'gold'); this.openRaftModal();
      };
      if ($('raft-powder')) $('raft-powder').onclick = () => {
        if (!w.armory.addItem('mod_powder')) { this.showToast('独立武器库已满！按 K 整理空位！', 'warn'); return; }
        w.gold -= 220; w._recalcPlayerStats(false); this.sound.playSnap(true);
        this.showToast('💣 已补购「黑火药桶」装入独立武器库！记得贴着火炮摆哦！', 'gold'); this.openRaftModal();
      };
      if ($('raft-rum')) $('raft-rum').onclick = () => {
        if (!w.cargo.addItem('good_rum', { originPort: 'supply_raft', originX: w.supplyRaft.x, originY: w.supplyRaft.y, buyPrice: 80 })) { this.showToast('货舱已满！', 'warn'); return; }
        w.gold -= 80; w._recalcPlayerStats(false); this.sound.playSnap(true);
        this.showToast('🍺 已补购「陈酿朗姆酒」！', 'gold'); this.openRaftModal();
      };
      if ($('raft-ins')) $('raft-ins').onclick = () => {
        w.gold -= 120; w.insuranceActive = true; this.sound.playSnap(true);
        this.showToast('🛡️ 临时出航保险已生效！冲进风暴区抢宝箱吧！', 'gold'); this.openRaftModal();
      };
    }

    // ==================== 撤离成功 / 沉船结算弹窗 ====================
    _summaryGroup(title, items = [], showNew = true) {
      const cards = items.map(it => {
        const t = it.tierObj;
        const accent = `--quality:${t.color};--tint:${t.bg};--light:${t.glow}`;
        return `<article class="extract-summary-card ${t.id >= 5 ? 'rare' : ''}" style="${accent}">
          <div class="extract-summary-icon"><img src="${it.iconSrc}" alt=""><span>${t.short}</span></div>
          <div><strong>${it.name}</strong>
            <small>${it.w}×${it.h} 格 · ×${it.qty} ${showNew && it.isNew ? '<em>NEW</em>' : ''}</small>
            <b>${coins(it.totalValue)}</b>
          </div>
        </article>`;
      }).join('');
      return `<section class="extract-summary-group">
        <h3>${title}<small>${items.length} 件</small><b>${coins(items.reduce((n, i) => n + i.totalValue, 0))}</b></h3>
        ${cards ? `<div class="extract-summary-wall">${cards}</div>` : '<p>此舱没有物资</p>'}
      </section>`;
    }

    _renderExtraction(data) {
      const { cargoItems = [], safeItems = [], armoryItems = [], topLoot, durationSec = 0 } = data;
      const sellable = cargoItems.filter(it => it.kind === 'good');
      const payout = sellable.reduce((n, it) => n + it.totalValue, 0);
      const mins = Math.floor(durationSec / 60);
      const seconds = String(durationSec % 60).padStart(2, '0');
      const sector = data.extractSector;
      const total = coins(data.totalCarryValue);
      $('modal-title').textContent = '航行结算 · 平安返抵母港';
      $('modal-body').innerHTML = `
        <div class="extract-summary-scroll" tabindex="0" aria-label="本航次战利品清单">
          <header class="extract-summary-hero">
            <img src="assets/art/bg_ocean_vault.png" alt="">
            <div>
              <small>坚守灯塔 8 秒　/　${sector ? sector.name : '撤离成功'}</small>
              <h2>满载凯旋 · 撤离成功</h2>
              <div class="extract-summary-stats"><span>航行 ${mins}:${seconds}</span>
                <span>击沉敌舰 ${data.shipsSunk || 0}</span><span>击沉玩家 ${data.playersSunk || 0}</span>
                <span>搜箱 ${data.cratesSearched || 0}</span></div>
            </div>
            <div class="extract-summary-value">
              <small>本次背包收获总价值</small><strong>${total}</strong>
              <div>纯战利品货值 <b>${coins(data.lootGrossValue)}</b></div>
              <div>含装备弹药总估值 <b>${total}</b></div>
              <div>本局新获物资 <b>${coins(data.newLootValue)}</b></div>
            </div>
          </header>
          ${topLoot ? `<div class="extract-summary-mvp">
            <strong>🏆 本局最高价值珍宝 <em>MVP</em></strong>
            <img src="${topLoot.iconSrc}" alt="">
            <b>${topLoot.tierObj.short} · ${topLoot.name}</b><strong>${coins(topLoot.totalValue)}</strong>
          </div>` : '<p class="extract-summary-empty">本次没有带回战利品。船已安全靠岸，整备后可再次出航。</p>'}
          ${this._summaryGroup('🎒 货舱收获', cargoItems)}
          ${this._summaryGroup('🔒 保险箱保底珍宝', safeItems)}
          ${this._summaryGroup('⚔️ 武器库带回与缴获', armoryItems)}
        </div>
        <footer class="extract-summary-actions">
          <span id="sum-balance" aria-live="polite">金库 ${coins(this.world.gold)}</span>
          <button class="px-btn" id="btn-sum-sell" ${sellable.length ? '' : 'disabled'}>
            ${sellable.length ? `💰 一键卖出货舱战利品 (+${coins(payout)})` : '暂无可卖货物'}
          </button>
          <button class="px-btn gold" id="btn-sum-ok">📦 进入整备舱整理 / 开箱</button>
          <button class="px-btn" id="btn-sum-harbor">⛵ 返回母港大厅</button>
        </footer>`;
      const sell = $('btn-sum-sell');
      if (sellable.some(it => it.id === 'good_chest')) sell.title = '含未开启的藏宝箱，想开箱请进入整备舱';
      sell.onclick = () => {
        if (sell.disabled) return;
        const { count, earned } = this.world.sellAllExtractedGoods();
        sell.disabled = true;
        sell.textContent = '已全部变现 ✓';
        $('sum-balance').textContent = '金库 ' + coins(this.world.gold);
        this.renderHarborUI();
        this.showToast(`货舱售出 ${count} 件，入账 +${coins(earned)}，保险箱物品已保留`, 'gold');
        $('btn-sum-ok').focus?.();
      };
      $('btn-sum-harbor').onclick = () => {
        this.closeModal();
        this.harborTab = 'overview';
        this.syncModeUI();
      };
    }

    openSummaryModal(kind, data) {
      this._cancelItemDrag();
      this._clearInputs();
      $('modal-backdrop').classList.remove('live-search');
      if (kind !== 'seaking') {
        $('modal-backdrop').classList.add('raid-summary');
        $('modal-win').style.transform = '';
        this._modalOffset = { x: 0, y: 0 };
        $('harbor-hub').inert = true;
        $('hud').inert = true;
      }
      this.activeModal = 'summary';
      this.world.paused = true;
      $('modal-backdrop').style.display = 'flex';
      $('modal-tabs').innerHTML = '';
      $('modal-npc-bar').style.display = 'none';

      if (kind === 'seaking') {
        const cupMeta = this.assets.manifest.props.find((p) => p.id === 'medal_victory');
        $('modal-title').textContent = '👑 传奇海王诞生！称霸碧海淘金时代！';
        $('modal-body').innerHTML = `
          <div class="summary-box win">
            <div style="display:flex;align-items:center;gap:14px;">
              <img src="${this.assets.getPortraitSrc('npc_captain')}" class="sum-ava" />
              ${cupMeta ? `<img src="${cupMeta.file}" style="width:72px;height:72px;image-rendering:pixelated;" />` : ''}
            </div>
            <h2>👑 恭喜晋升「传奇海王」！</h2>
            <p>达成壮举：<b>${data.reason}</b>！你的商船名号已响彻晨光港到风暴沉船坟场的每一片海浪！你依然可以继续在无尽大航海中挑战海怪与刷破财富纪录！</p>
            <div class="sum-stats">
              <div><span>当前总金币资产</span><b style="color:#ffe57f">${G.goldHtml(data.totalGold)}</b></div>
              <div><span>累计击沉海盗</span><b>${this.economy.stats.piratesSunk} 艘</b></div>
              <div><span>累计击败海怪</span><b>${this.economy.stats.bossesSlain} 只</b></div>
              <div><span>成功海上撤离</span><b>${this.world.extractCount} 次</b></div>
            </div>
            <button id="btn-sum-ok" class="px-btn gold">⛵ 继续称霸无尽大海！</button>
          </div>`;
      } else if (kind === 'extract') {
        this._renderExtraction(data);
      } else {
        $('modal-title').textContent = '战船沉没 · 撤离失败';
        $('modal-body').innerHTML = `
          <div class="extract-summary-scroll" tabindex="0" aria-label="损失和保留物资">
            <header class="extract-summary-hero storm">
              <img src="assets/art/bg_core5_storm.png" alt="">
              <div><small>战船沉没 · 已紧急返港</small><h2>撤离失败</h2>
                <b>击沉来源　${escapeText(data.source)}</b></div>
              <div class="extract-summary-value">装备舱、背包及物资损失<strong>${coins(data.lostVal)}</strong></div>
            </header>
            <div class="extract-summary-loss">
              <p>遗失 <b>${data.lostShipName} · ${data.lostRigName} / ${data.lostPackName}</b>　货舱 ${data.lostCount} 件 · 武器库 ${data.lostArmoryCount} 件</p>
              <p>保留　造船厂余 ${data.spareShipsLeft ?? this.world.shipyardFleet.length} 艘备用船 · 母港仓库 ${data.stashCount} 件 · 保险箱 ${data.safeCount} 件（${coins(data.safeVal)}）</p>
            </div>
            ${this._summaryGroup('🔒 秘密保险箱安全保住', data.safeItems, false)}
            ${this._summaryGroup('遗失货舱物资', data.cargoItems, false)}
            ${this._summaryGroup('遗失武器库装备', data.armoryItems, false)}
          </div>
          <footer class="extract-summary-actions"><button id="btn-sum-ok" class="px-btn cyan">返回母港重新整备</button></footer>`;
      }
      $('btn-sum-ok').focus?.({ preventScroll: true });
      $('btn-sum-ok').onclick = () => {
        this.closeModal();
        this.harborTab = kind === 'extract' ? 'loadout' : 'overview';
        this.syncModeUI();
      };
    }
  }

  G.GameUI = GameUI;
})(window.SailGame);
