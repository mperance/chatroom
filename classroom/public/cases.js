/**
 * CS:GO 1:1 Case Opening Center, Care Package Claimer, Key Shop,
 * Inventory Management, 3D Inspect Stage, and Classmate Showcase.
 */
(function () {
  "use strict";

  const SHARED = window.FPS3D_SHARED;
  const CARD_WIDTH = 136;
  const CARD_GAP = 8;
  const CARD_STRIDE = CARD_WIDTH + CARD_GAP;

  let ecoState = null;
  let activeTab = "cases";
  let selectedCaseId = "case_dust2_classic";
  let isOpeningAnimation = false;
  let caseStageViewer = null;
  let lastStageCaseId = "";
  let inspectViewer = null;
  let currentInspectItem = null;
  let selectedRecycleIds = new Set();
  let selectedFusionIds = [];

  const CaseAudio = {
    ctx: null,
    getCtx() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    },
    playCaseThud() {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
        gain.gain.setValueAtTime(0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      } catch (_) {}
    },
    playKeyUnlock() {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        [0, 0.12].forEach((offset, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "square";
          osc.frequency.setValueAtTime(idx === 0 ? 1150 : 1680, t + offset);
          osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 640 : 980, t + offset + 0.06);
          gain.gain.setValueAtTime(0.11, t + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.07);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t + offset);
          osc.stop(t + offset + 0.08);
        });
      } catch (_) {}
    },
    playLidOpen() {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(460, t + 0.45);
        gain.gain.setValueAtTime(0.09, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.58);
      } catch (_) {}
    },
    playTick(speedRatio = 1) {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        const freq = 920 + Math.min(1, speedRatio) * 340;
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(320, t + 0.025);
        gain.gain.setValueAtTime(0.08 + Math.min(1, speedRatio) * 0.04, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.032);
      } catch (_) {}
    },
    playReveal(rarityId) {
      const ctx = this.getCtx();
      if (!ctx) return;
      try {
        const t = ctx.currentTime;
        const chords = {
          milspec: [440, 554.37],
          restricted: [493.88, 622.25, 739.99],
          classified: [523.25, 659.25, 783.99, 987.77],
          covert: [587.33, 739.99, 880, 1174.66],
          exceedingly_rare: [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
        };
        const notes = chords[rarityId] || chords.milspec;
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = rarityId === "exceedingly_rare" ? "triangle" : "sine";
          const start = t + idx * 0.055;
          const dur = rarityId === "exceedingly_rare" ? 0.85 : 0.45;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(rarityId === "exceedingly_rare" ? 0.14 : 0.1, start);
          gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + dur + 0.02);
        });
      } catch (_) {}
    }
  };

  function apiFetch(url, options = {}) {
    if (typeof window.authFetch === "function") {
      return window.authFetch(url, options);
    }
    return fetch(url, options);
  }

  async function readJsonSafe(res) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch (_) {
      return {
        status: "error",
        message: res.status === 404
          ? "当前访问的服务端进程为旧版本（404），请先关闭旧服务（彻底退出聊天室.bat）并重启 run.bat"
          : `服务端返回非 JSON 响应 (${res.status})`
      };
    }
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  function getRarityInfo(rarityId) {
    return SHARED?.RARITIES?.[rarityId] || { id: "milspec", name: "军规级", shortName: "军规", color: "#4b69ff", glow: "rgba(75,105,255,0.35)" };
  }

  function getWeaponName(weaponId) {
    return SHARED?.WEAPONS?.[weaponId]?.name || weaponId;
  }

  function getWeaponShort(weaponId) {
    return SHARED?.WEAPONS?.[weaponId]?.shortName || weaponId;
  }

  function getSkinInfo(skinId) {
    return SHARED?.SKINS?.[skinId] || { id: skinId, name: skinId, swatch: "#64748b" };
  }

  function getWearInfo(wearId) {
    return SHARED?.WEARS?.find((w) => w.id === wearId) || { id: wearId || "FT", name: "久经沙场", shortName: "久经" };
  }

  function getDisplayItemName(item) {
    const isKnife = SHARED?.isKnifeWeapon?.(item.weaponId);
    const prefix = isKnife ? "★ " : "";
    const st = item.statTrak ? "StatTrak™ " : "";
    return `${prefix}${st}${getWeaponShort(item.weaponId)} | ${getSkinInfo(item.skinId).name}`;
  }

  function updateGlobalEconomyState(snap) {
    ecoState = snap || null;
    if (typeof window.syncFps3dEconomy === "function") {
      window.syncFps3dEconomy(ecoState);
    }
    updateTopBadges();
    try {
      window.dispatchEvent(new CustomEvent("chatroom:economy-updated", { detail: ecoState }));
    } catch (_) {}
    const modal = getEl("cases-center-modal");
    if (modal && modal.classList.contains("active")) {
      renderHeaderStats();
      if (!isOpeningAnimation) {
        renderActiveTab();
      }
    }
  }

  function updateTopBadges() {
    const pendingCount = ecoState?.pendingDrops?.length || 0;
    const totalCases = ecoState?.totalCases || 0;
    const badgeCount = pendingCount > 0 ? pendingCount : 0;

    ["rail-cases-badge", "toolbar-cases-badge"].forEach((id) => {
      const el = getEl(id);
      if (!el) return;
      if (badgeCount > 0) {
        el.textContent = String(badgeCount);
        el.style.display = "inline-flex";
      } else {
        el.style.display = "none";
      }
    });

    const dropsTabBadge = getEl("cases-drops-tab-badge");
    if (dropsTabBadge) {
      dropsTabBadge.textContent = String(pendingCount);
      dropsTabBadge.style.display = pendingCount > 0 ? "inline-flex" : "none";
    }
    const caseCountPill = getEl("cases-header-cases");
    if (caseCountPill) caseCountPill.textContent = String(totalCases);
  }

  function renderHeaderStats() {
    const ptsEl = getEl("cases-header-points");
    const keysEl = getEl("cases-header-keys");
    const casesEl = getEl("cases-header-cases");
    if (ptsEl) ptsEl.textContent = ecoState?.unlimitedPoints ? "∞" : String(ecoState?.points ?? 0);
    if (keysEl) keysEl.textContent = String(ecoState?.keys ?? 0);
    if (casesEl) casesEl.textContent = String(ecoState?.totalCases ?? 0);
    updateTopBadges();
  }

  async function refreshEconomyMe() {
    try {
      const res = await apiFetch("/api/economy/me");
      const data = await readJsonSafe(res);
      if (res.ok && data.status === "ok" && data.snapshot) {
        updateGlobalEconomyState(data.snapshot);
      }
    } catch (_) {}
  }

  function handleCaseStageAudioStep(step) {
    if (step === "thud") CaseAudio.playCaseThud();
    else if (step === "unlock") CaseAudio.playKeyUnlock();
    else if (step === "lid") CaseAudio.playLidOpen();
  }

  function syncCaseStageViewer(forceDrop = false) {
    const canvas = getEl("cases-3d-stage-canvas");
    if (!canvas || typeof window.createFps3dCaseStageViewer !== "function") return;
    if (!caseStageViewer) {
      caseStageViewer = window.createFps3dCaseStageViewer(canvas);
    }
    if (!caseStageViewer) return;
    caseStageViewer.setActive(activeTab === "cases");
    if (activeTab === "cases" && !isOpeningAnimation) {
      if (forceDrop || lastStageCaseId !== selectedCaseId) {
        lastStageCaseId = selectedCaseId;
        caseStageViewer.setCase(selectedCaseId, {
          drop: true,
          onStep: handleCaseStageAudioStep
        });
      }
    }
  }

  function switchCasesTab(tabName) {
    if (isOpeningAnimation && tabName !== "cases") return;
    activeTab = tabName;
    document.querySelectorAll("[data-cases-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.casesTab === tabName);
    });
    document.querySelectorAll(".cases-tab-panel").forEach((panel) => {
      panel.style.display = panel.id === `cases-panel-${tabName}` ? "flex" : "none";
    });
    if (caseStageViewer) {
      caseStageViewer.setActive(tabName === "cases");
    }
    renderActiveTab();
  }

  function renderActiveTab() {
    renderHeaderStats();
    if (activeTab === "cases") renderCasesTab();
    else if (activeTab === "inventory") renderInventoryTab();
    else if (activeTab === "fusion") renderFusionTab();
    else if (activeTab === "shop") renderShopTab();
    else if (activeTab === "drops") renderDropsTab();
  }

  function renderCasesTab() {
    const strip = getEl("cases-selector-strip");
    const contentsGrid = getEl("cases-contents-grid");
    const openBtn = getEl("cases-open-btn");
    const caseTitle = getEl("cases-active-title");
    const caseSub = getEl("cases-active-sub");
    const caseOwnedCount = getEl("cases-active-owned");
    const pityTip = getEl("cases-pity-tip");
    const autoBuy = getEl("cases-autobuy-checkbox");
    const caseBoxVisual = getEl("cases-box-visual");

    if (!SHARED?.CASES) return;
    const casesList = Object.values(SHARED.CASES);
    if (!SHARED.CASES[selectedCaseId] && casesList[0]) {
      selectedCaseId = casesList[0].id;
    }

    if (strip) {
      strip.textContent = "";
      casesList.forEach((c) => {
        const count = ecoState?.cases?.[c.id] || 0;
        const card = document.createElement("button");
        card.type = "button";
        card.className = `cases-selector-card${c.id === selectedCaseId ? " active" : ""}`;
        card.innerHTML = "";
        const top = document.createElement("div");
        top.className = "cases-sel-top";
        const tag = document.createElement("span");
        tag.className = "cases-sel-badge";
        tag.style.borderColor = c.accentColor;
        tag.style.color = c.accentColor;
        tag.textContent = c.badgeText;
        const cnt = document.createElement("span");
        cnt.className = "cases-sel-count";
        cnt.textContent = `×${count}`;
        top.append(tag, cnt);

        const nm = document.createElement("div");
        nm.className = "cases-sel-name";
        nm.textContent = c.name;
        card.append(top, nm);
        card.addEventListener("click", () => {
          if (isOpeningAnimation) return;
          selectedCaseId = c.id;
          renderCasesTab();
        });
        strip.appendChild(card);
      });
    }

    const activeCase = SHARED.CASES[selectedCaseId];
    if (!activeCase) return;
    syncCaseStageViewer(false);
    const ownedCaseCount = ecoState?.cases?.[selectedCaseId] || 0;
    const keyCount = ecoState?.keys || 0;
    const keyPrice = ecoState?.config?.keyPricePoints || 100;
    const points = ecoState?.points || 0;
    const isUnlimited = !!ecoState?.unlimitedPoints;
    const mode = ecoState?.config?.dropRateMode || "classroom";

    renderTeacherCaseBar(casesList);

    if (caseTitle) caseTitle.textContent = activeCase.name;
    if (caseSub) caseSub.textContent = activeCase.subtitle;
    if (caseOwnedCount) caseOwnedCount.textContent = `持有 ${ownedCaseCount} 个`;
    if (pityTip) {
      pityTip.textContent = mode === "classroom"
        ? `当前爆率：课堂爽快版 (金2%/红5%) · 距红/金小保底还差 ${ecoState?.pityRemaining ?? 25} 箱`
        : "当前爆率：CS 官方原版概率 (金0.26%/红0.64%)";
    }

    if (openBtn) {
      const canAutoBuy = (autoBuy?.checked && points >= keyPrice) || isUnlimited;
      if (ownedCaseCount <= 0) {
        openBtn.disabled = true;
        openBtn.textContent = isUnlimited
          ? "暂无此武器箱（可在上方直接设置箱子数量）"
          : "暂无此武器箱（前往「积分商店」购买）";
      } else if (keyCount > 0) {
        openBtn.disabled = isOpeningAnimation;
        openBtn.textContent = `使用钥匙开启箱子（剩余 ${keyCount} 把钥匙）`;
      } else if (canAutoBuy) {
        openBtn.disabled = isOpeningAnimation;
        openBtn.textContent = isUnlimited
          ? "教师无限积分 · 立即开启箱子"
          : `花费 ${keyPrice} 积分买钥匙并开启`;
      } else {
        openBtn.disabled = true;
        openBtn.textContent = `钥匙不足（需 1 把钥匙或勾选 ${keyPrice} 积分直购）`;
      }
    }

    if (contentsGrid) {
      contentsGrid.textContent = "";
      const tiers = ["milspec", "restricted", "classified", "covert"];
      tiers.forEach((rId) => {
        const rarity = getRarityInfo(rId);
        const pool = activeCase.pools?.[rId] || [];
        pool.forEach((entry) => {
          contentsGrid.appendChild(buildPreviewItemTile(entry.weaponId, entry.skinId, rId, rarity.color, false));
        });
      });
      // Special Exceedingly Rare Gold tile
      const goldTile = document.createElement("div");
      goldTile.className = "cases-item-tile is-gold-special";
      const gBar = document.createElement("div");
      gBar.className = "cases-tile-bar";
      gBar.style.background = "#ffd700";
      const gStar = document.createElement("div");
      gStar.className = "cases-gold-star";
      gStar.textContent = "★";
      const gTitle = document.createElement("div");
      gTitle.className = "cases-tile-weapon";
      gTitle.textContent = "罕见特殊物品";
      const gSkin = document.createElement("div");
      gSkin.className = "cases-tile-skin";
      const knifeNames = Array.from(new Set((activeCase.pools?.exceedingly_rare || []).map((e) => getWeaponShort(e.weaponId))));
      gSkin.textContent = knifeNames.join(" / ") || "稀有刀具";
      goldTile.append(gBar, gStar, gTitle, gSkin);
      contentsGrid.appendChild(goldTile);
    }
  }

  function buildPreviewItemTile(weaponId, skinId, rarityId, color, isSpecial) {
    const tile = document.createElement("div");
    tile.className = "cases-item-tile";
    const bar = document.createElement("div");
    bar.className = "cases-tile-bar";
    bar.style.background = color;

    const swatch = document.createElement("div");
    swatch.className = "cases-tile-swatch";
    swatch.style.background = getSkinInfo(skinId).swatch;

    const wName = document.createElement("div");
    wName.className = "cases-tile-weapon";
    wName.textContent = `${isSpecial ? "★ " : ""}${getWeaponShort(weaponId)}`;

    const sName = document.createElement("div");
    sName.className = "cases-tile-skin";
    sName.textContent = getSkinInfo(skinId).name;

    tile.append(bar, swatch, wName, sName);
    return tile;
  }

  async function handleStartOpenCase() {
    if (isOpeningAnimation) return;
    const autoBuy = !!getEl("cases-autobuy-checkbox")?.checked;
    const openBtn = getEl("cases-open-btn");
    const idleHud = getEl("cases-idle-stage");
    if (openBtn) openBtn.disabled = true;

    try {
      const res = await apiFetch("/api/economy/cases/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: selectedCaseId, autoBuyKey: autoBuy })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        setFeedback(data.message || "开箱失败", true);
        renderCasesTab();
        return;
      }

      isOpeningAnimation = true;
      updateGlobalEconomyState(data.snapshot);
      if (idleHud) idleHud.style.display = "none";

      if (caseStageViewer) {
        await caseStageViewer.playOpenSequence(handleCaseStageAudioStep);
      }

      await playRouletteAnimation(data.reelItems, data.winIndex, data.stopOffsetRatio, data.wonItem);
      if (caseStageViewer) {
        caseStageViewer.resetToIdle();
      }
      if (idleHud) idleHud.style.display = "flex";
      isOpeningAnimation = false;
      renderCasesTab();
      openInspectModal(data.wonItem, { fromUnbox: true, triggeredPity: data.triggeredPity });
    } catch (err) {
      if (caseStageViewer) caseStageViewer.resetToIdle();
      if (idleHud) idleHud.style.display = "flex";
      isOpeningAnimation = false;
      setFeedback(`开箱请求失败：${err.message}`, true);
      renderCasesTab();
    }
  }

  function playRouletteAnimation(reelItems, winIndex, stopOffsetRatio, wonItem) {
    return new Promise((resolve) => {
      const stage = getEl("cases-roulette-stage");
      const track = getEl("cases-reel-track");
      if (!stage || !track) {
        resolve();
        return;
      }

      stage.style.display = "flex";
      track.textContent = "";

      reelItems.forEach((item) => {
        const rarity = getRarityInfo(item.rarity);
        const card = document.createElement("div");
        card.className = `cases-reel-card${item.isSpecialGold ? " is-gold" : ""}`;
        card.style.setProperty("--rarity-color", rarity.color);

        const topBar = document.createElement("div");
        topBar.className = "cases-reel-colorbar";
        topBar.style.background = rarity.color;

        const sw = document.createElement("div");
        sw.className = "cases-reel-swatch";
        if (item.isSpecialGold) {
          sw.textContent = "★";
          sw.classList.add("is-gold-emblem");
        } else {
          sw.style.background = getSkinInfo(item.skinId).swatch;
        }

        const wTxt = document.createElement("div");
        wTxt.className = "cases-reel-weapon";
        wTxt.textContent = item.isSpecialGold ? "★ 罕见特殊物品" : `${item.statTrak ? "ST™ " : ""}${getWeaponShort(item.weaponId)}`;

        const sTxt = document.createElement("div");
        sTxt.className = "cases-reel-skin";
        sTxt.textContent = item.isSpecialGold ? "刀具 / 神秘金" : getSkinInfo(item.skinId).name;

        card.append(topBar, sw, wTxt, sTxt);
        track.appendChild(card);
      });

      const viewport = stage.querySelector(".cases-reel-viewport");
      const viewportWidth = viewport?.clientWidth || stage.clientWidth || 720;
      const centerX = viewportWidth / 2;
      const winCardCenter = winIndex * CARD_STRIDE + CARD_WIDTH / 2 + stopOffsetRatio * (CARD_WIDTH * 0.65);
      const startX = centerX - (2 * CARD_STRIDE + CARD_WIDTH / 2);
      const targetX = centerX - winCardCenter;
      const durationMs = 5200;
      const startTime = performance.now();
      let lastTickIndex = -1;

      function frame(now) {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - t, 4.15);
        const curX = startX + (targetX - startX) * eased;
        track.style.transform = `translate3d(${curX}px, 0, 0)`;

        const passedIndex = Math.floor((centerX - curX) / CARD_STRIDE);
        if (passedIndex !== lastTickIndex && t < 0.995) {
          lastTickIndex = passedIndex;
          CaseAudio.playTick(1 - t);
        }

        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          CaseAudio.playReveal(wonItem?.rarity || "milspec");
          setTimeout(() => {
            stage.style.display = "none";
            resolve();
          }, 520);
        }
      }
      requestAnimationFrame(frame);
    });
  }

  function renderInventoryTab() {
    const grid = getEl("cases-inventory-grid");
    const raritySel = getEl("cases-inv-rarity-filter")?.value || "all";
    const typeSel = getEl("cases-inv-type-filter")?.value || "all";
    const stOnly = !!getEl("cases-inv-st-filter")?.checked;
    const recycleBtn = getEl("cases-recycle-selected-btn");
    if (!grid) return;

    const items = ecoState?.inventory || [];
    const equippedMap = ecoState?.equipped || {};
    const equippedIds = new Set(Object.values(equippedMap));

    // Prune stale selections
    const validIds = new Set(items.map((x) => x.itemId));
    selectedRecycleIds.forEach((id) => {
      if (!validIds.has(id)) selectedRecycleIds.delete(id);
    });

    const filtered = items.filter((it) => {
      if (raritySel !== "all" && it.rarity !== raritySel) return false;
      if (stOnly && !it.statTrak) return false;
      if (typeSel === "knife" && !SHARED?.isKnifeWeapon?.(it.weaponId)) return false;
      if (typeSel === "rifle" && SHARED?.WEAPONS?.[it.weaponId]?.type !== "rifle" && SHARED?.WEAPONS?.[it.weaponId]?.type !== "sniper") return false;
      if (typeSel === "pistol" && SHARED?.WEAPONS?.[it.weaponId]?.type !== "pistol") return false;
      if (typeSel === "smg" && !["smg", "shotgun"].includes(SHARED?.WEAPONS?.[it.weaponId]?.type)) return false;
      return true;
    });

    if (recycleBtn) {
      let sum = 0;
      items.forEach((it) => {
        if (selectedRecycleIds.has(it.itemId)) {
          sum += SHARED?.getRecycleValue?.(it.rarity, it.wear, it.statTrak) || 0;
        }
      });
      recycleBtn.disabled = selectedRecycleIds.size === 0;
      recycleBtn.textContent = selectedRecycleIds.size > 0
        ? `回收选中 (${selectedRecycleIds.size} 件 · +${sum} 积分)`
        : "批量回收选中皮肤";
    }

    grid.textContent = "";
    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cases-empty-box";
      empty.textContent = items.length === 0
        ? "仓库暂无皮肤，前往「积分商店」购买武器箱和钥匙开启吧！"
        : "没有符合当前筛选条件的皮肤";
      grid.appendChild(empty);
      return;
    }

    filtered.forEach((item) => {
      const rarity = getRarityInfo(item.rarity);
      const isEq = equippedIds.has(item.itemId);
      const isSel = selectedRecycleIds.has(item.itemId);

      const card = document.createElement("div");
      card.className = `cases-inv-card${isEq ? " is-equipped" : ""}${isSel ? " is-selected" : ""}`;
      card.style.setProperty("--rarity-color", rarity.color);

      const bar = document.createElement("div");
      bar.className = "cases-tile-bar";
      bar.style.background = rarity.color;

      const top = document.createElement("div");
      top.className = "cases-inv-top";

      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = isSel;
      check.title = "勾选批量回收";
      check.addEventListener("click", (e) => {
        e.stopPropagation();
        if (check.checked) selectedRecycleIds.add(item.itemId);
        else selectedRecycleIds.delete(item.itemId);
        renderInventoryTab();
      });

      const badges = document.createElement("div");
      badges.className = "cases-inv-badges";
      if (item.statTrak) {
        const st = document.createElement("span");
        st.className = "cases-st-pill";
        st.textContent = `ST™ ${item.statTrakKills || 0}`;
        badges.appendChild(st);
      }
      const wearPill = document.createElement("span");
      wearPill.className = "cases-wear-pill";
      wearPill.textContent = item.wear;
      badges.appendChild(wearPill);
      if (isEq) {
        const eqPill = document.createElement("span");
        eqPill.className = "cases-eq-pill";
        eqPill.textContent = "已装备";
        badges.appendChild(eqPill);
      }
      top.append(check, badges);

      const sw = document.createElement("div");
      sw.className = "cases-inv-swatch";
      sw.style.background = getSkinInfo(item.skinId).swatch;

      const name = document.createElement("div");
      name.className = "cases-inv-name";
      name.textContent = getDisplayItemName(item);

      const floatLine = document.createElement("div");
      floatLine.className = "cases-inv-float";
      floatLine.textContent = `${getWearInfo(item.wear).name} · ${Number(item.floatValue || 0).toFixed(4)}`;

      card.append(bar, top, sw, name, floatLine);
      card.addEventListener("click", () => openInspectModal(item, { fromUnbox: false }));
      grid.appendChild(card);
    });
  }

  function renderTeacherCaseBar(casesList) {
    const bar = getEl("cases-teacher-bar");
    const container = getEl("cases-teacher-inputs");
    if (!bar || !container) return;
    if (!ecoState?.unlimitedPoints) {
      bar.style.display = "none";
      return;
    }
    bar.style.display = "flex";
    container.textContent = "";
    const inputMap = {};

    casesList.forEach((c) => {
      const wrap = document.createElement("div");
      wrap.className = "cases-teacher-case-item";
      const lbl = document.createElement("span");
      lbl.textContent = c.name;

      const inp = document.createElement("input");
      inp.type = "number";
      inp.min = "0";
      inp.max = "999";
      inp.className = "cases-teacher-num";
      inp.dataset.teacherCaseId = c.id;
      inp.value = String(ecoState?.cases?.[c.id] ?? 0);
      inputMap[c.id] = inp;

      const minusBtn = document.createElement("button");
      minusBtn.type = "button";
      minusBtn.className = "cases-teacher-mini-btn";
      minusBtn.textContent = "-1";
      minusBtn.addEventListener("click", () => {
        inp.value = String(Math.max(0, (Number(inp.value) || 0) - 1));
      });

      const plusBtn = document.createElement("button");
      plusBtn.type = "button";
      plusBtn.className = "cases-teacher-mini-btn";
      plusBtn.textContent = "+10";
      plusBtn.addEventListener("click", () => {
        inp.value = String(Math.min(999, (Number(inp.value) || 0) + 10));
      });

      wrap.append(lbl, minusBtn, inp, plusBtn);
      container.appendChild(wrap);
    });

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.id = "cases-teacher-save-btn";
    saveBtn.className = "cases-teacher-save-btn";
    saveBtn.textContent = "保存我的箱子数量";
    saveBtn.addEventListener("click", async () => {
      const cases = {};
      Object.entries(inputMap).forEach(([cId, el]) => {
        cases[cId] = Math.max(0, Math.min(999, Math.floor(Number(el.value) || 0)));
      });
      const res = await apiFetch("/api/economy/teacher/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cases })
      });
      const data = await readJsonSafe(res);
      if (res.ok && data.status === "ok") {
        updateGlobalEconomyState(data.snapshot);
        setFeedback("已更新教师个人武器箱数量！", false);
      } else {
        setFeedback(data.message || "更新箱子数量失败", true);
      }
    });
    container.appendChild(saveBtn);
  }

  function renderFusionTab() {
    const slotsEl = getEl("cases-fusion-slots");
    const gridEl = getEl("cases-fusion-grid");
    const previewEl = getEl("cases-fusion-preview");
    const clearBtn = getEl("cases-fusion-clear-btn");
    const submitBtn = getEl("cases-fusion-submit-btn");
    const tierFilter = getEl("cases-fusion-tier-filter")?.value || "all";
    if (!slotsEl || !gridEl) return;

    const items = ecoState?.inventory || [];
    const invMap = new Map(items.map((it) => [it.itemId, it]));
    selectedFusionIds = selectedFusionIds.filter((id) => {
      const it = invMap.get(id);
      return it && SHARED?.canUseInFusion?.(it);
    });
    const firstItem = selectedFusionIds.length > 0 ? invMap.get(selectedFusionIds[0]) : null;
    const lockedRarity = firstItem ? firstItem.rarity : "";
    if (lockedRarity) {
      selectedFusionIds = selectedFusionIds.filter((id) => invMap.get(id)?.rarity === lockedRarity);
    }
    if (selectedFusionIds.length > 5) {
      selectedFusionIds.length = 5;
    }

    slotsEl.textContent = "";
    for (let i = 0; i < 5; i++) {
      const slot = document.createElement("div");
      const item = selectedFusionIds[i] ? invMap.get(selectedFusionIds[i]) : null;
      if (item) {
        const rarity = getRarityInfo(item.rarity);
        slot.className = "cases-fusion-slot is-filled";
        slot.style.setProperty("--rarity-color", rarity.color);
        slot.title = "点击移出融合槽";

        const sw = document.createElement("div");
        sw.className = "cases-fusion-slot-swatch";
        sw.style.background = getSkinInfo(item.skinId).swatch;

        const nm = document.createElement("div");
        nm.className = "cases-fusion-slot-name";
        nm.textContent = getDisplayItemName(item);

        const meta = document.createElement("div");
        meta.textContent = `${item.wear} · ${Number(item.floatValue || 0).toFixed(3)}`;

        slot.append(sw, nm, meta);
        slot.addEventListener("click", () => {
          selectedFusionIds = selectedFusionIds.filter((id) => id !== item.itemId);
          renderFusionTab();
        });
      } else {
        slot.className = "cases-fusion-slot";
        slot.textContent = `材料槽 ${i + 1}/5`;
      }
      slotsEl.appendChild(slot);
    }

    const nextRarityId = lockedRarity ? SHARED?.getNextFusionRarity?.(lockedRarity) : null;
    const nextRarityInfo = nextRarityId ? getRarityInfo(nextRarityId) : null;
    const lockedRarityInfo = lockedRarity ? getRarityInfo(lockedRarity) : null;
    if (previewEl) {
      if (!lockedRarity) {
        previewEl.textContent = "请从下方选择 5 件同品质非刀皮肤（刀皮无法由合成得到）";
      } else if (selectedFusionIds.length < 5) {
        previewEl.textContent = `已选 ${selectedFusionIds.length}/5 件「${lockedRarityInfo.name}」，还差 ${5 - selectedFusionIds.length} 件即可合成「${nextRarityInfo?.name || ""}」`;
      } else {
        previewEl.textContent = `就绪：5 件「${lockedRarityInfo.name}」→ 将合成 1 件「${nextRarityInfo?.name || ""}」非刀皮肤！`;
      }
    }
    if (clearBtn) clearBtn.disabled = selectedFusionIds.length === 0;
    if (submitBtn) submitBtn.disabled = selectedFusionIds.length !== 5 || !nextRarityId;

    const eligible = items.filter((it) => {
      if (!SHARED?.canUseInFusion?.(it)) return false;
      if (tierFilter !== "all" && it.rarity !== tierFilter) return false;
      return true;
    });

    gridEl.textContent = "";
    if (eligible.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cases-empty-box";
      empty.textContent = "当前没有可用于融合的皮肤（仅军规 / 受限 / 保密非刀皮肤可参与 5 合 1 融合）";
      gridEl.appendChild(empty);
      return;
    }

    const selectedSet = new Set(selectedFusionIds);
    eligible.forEach((item) => {
      const rarity = getRarityInfo(item.rarity);
      const isSelected = selectedSet.has(item.itemId);
      const isIncompatible = Boolean(lockedRarity && item.rarity !== lockedRarity);
      const isLimitReached = !isSelected && selectedFusionIds.length >= 5;
      const isLocked = isIncompatible || isLimitReached;

      const card = document.createElement("div");
      card.className = `cases-inv-card${isSelected ? " is-selected" : ""}${isLocked ? " is-fusion-locked" : ""}`;
      card.style.setProperty("--rarity-color", rarity.color);

      const bar = document.createElement("div");
      bar.className = "cases-tile-bar";
      bar.style.background = rarity.color;

      const top = document.createElement("div");
      top.className = "cases-inv-top";
      const badges = document.createElement("div");
      badges.className = "cases-inv-badges";
      if (item.statTrak) {
        const st = document.createElement("span");
        st.className = "cases-st-pill";
        st.textContent = "ST™";
        badges.appendChild(st);
      }
      const wearPill = document.createElement("span");
      wearPill.className = "cases-wear-pill";
      wearPill.textContent = item.wear;
      badges.appendChild(wearPill);
      if (isSelected) {
        const selPill = document.createElement("span");
        selPill.className = "cases-eq-pill";
        selPill.textContent = "已选";
        badges.appendChild(selPill);
      }
      top.appendChild(badges);

      const sw = document.createElement("div");
      sw.className = "cases-inv-swatch";
      sw.style.background = getSkinInfo(item.skinId).swatch;

      const nm = document.createElement("div");
      nm.className = "cases-inv-name";
      nm.textContent = getDisplayItemName(item);

      const floatLine = document.createElement("div");
      floatLine.className = "cases-inv-float";
      floatLine.textContent = `${rarity.shortName} · ${getWearInfo(item.wear).name} · ${Number(item.floatValue || 0).toFixed(4)}`;

      card.append(bar, top, sw, nm, floatLine);
      card.addEventListener("click", () => {
        if (isSelected) {
          selectedFusionIds = selectedFusionIds.filter((id) => id !== item.itemId);
          renderFusionTab();
          return;
        }
        if (isIncompatible) {
          setFeedback(`只能选择同品质（${lockedRarityInfo?.name}）的皮肤进行 5 合 1 融合`, true);
          return;
        }
        if (selectedFusionIds.length >= 5) {
          setFeedback("已选满 5 件皮肤，请点击“执行 5合1 融合”或点击上方槽位取消", true);
          return;
        }
        selectedFusionIds.push(item.itemId);
        renderFusionTab();
      });
      gridEl.appendChild(card);
    });
  }

  async function handleExecuteFusion() {
    if (selectedFusionIds.length !== 5) return;
    const submitBtn = getEl("cases-fusion-submit-btn");
    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await apiFetch("/api/economy/inventory/fuse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds: selectedFusionIds })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        setFeedback(data.message || "皮肤融合失败", true);
        renderFusionTab();
        return;
      }
      selectedFusionIds = [];
      CaseAudio.playReveal(data.targetRarity || "restricted");
      updateGlobalEconomyState(data.snapshot);
      setFeedback(`融合成功！获得：${getDisplayItemName(data.resultItem)}！`, false);
      openInspectModal(data.resultItem, { fromFusion: true });
    } catch (err) {
      setFeedback(`皮肤融合失败：${err.message}`, true);
      renderFusionTab();
    }
  }

  function renderShopTab() {
    const keyPrice = ecoState?.config?.keyPricePoints || 100;
    const isUnlimited = !!ecoState?.unlimitedPoints;
    const points = ecoState?.points ?? 0;
    const priceEl = getEl("cases-shop-key-price");
    const pointsEl = getEl("cases-shop-points-avail");
    if (priceEl) priceEl.textContent = isUnlimited ? "免费（教师无限积分）" : `${keyPrice} 积分 / 把`;
    if (pointsEl) pointsEl.textContent = isUnlimited ? "∞ 无限积分" : `${points} 积分`;

    document.querySelectorAll("[data-buy-key-qty]").forEach((btn) => {
      const qty = Number(btn.dataset.buyKeyQty || 1);
      btn.disabled = !isUnlimited && points < qty * keyPrice;
    });

    const casesGrid = getEl("cases-shop-cases-grid");
    if (casesGrid && SHARED?.CASES) {
      casesGrid.textContent = "";
      Object.values(SHARED.CASES).forEach((c) => {
        const unitPrice = Number(c.pricePoints || 60);
        const ownedCount = ecoState?.cases?.[c.id] || 0;
        const card = document.createElement("div");
        card.className = "cases-shop-case-card";

        const head = document.createElement("div");
        head.className = "cases-shop-case-head";
        const title = document.createElement("strong");
        title.textContent = c.name;
        const badge = document.createElement("span");
        badge.className = "cases-owned-chip";
        badge.textContent = `持有 ${ownedCount} 个`;
        head.append(title, badge);

        const sub = document.createElement("p");
        sub.className = "cases-shop-case-sub";
        sub.textContent = c.subtitle;

        const priceRow = document.createElement("div");
        priceRow.className = "cases-shop-price-row";
        priceRow.innerHTML = "";
        const priceSpan = document.createElement("span");
        priceSpan.textContent = isUnlimited ? "单价：免费（教师无限积分）" : `单价：${unitPrice} 积分 / 个`;
        priceRow.appendChild(priceSpan);

        const actions = document.createElement("div");
        actions.className = "cases-shop-actions";
        [1, 3, 5].forEach((qty) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cases-buy-btn";
          btn.dataset.buyCaseId = c.id;
          btn.dataset.buyCaseQty = String(qty);
          btn.textContent = `买 ×${qty}`;
          btn.disabled = !isUnlimited && points < qty * unitPrice;
          btn.addEventListener("click", () => handleBuyCases(c.id, qty));
          actions.appendChild(btn);
        });

        card.append(head, sub, priceRow, actions);
        casesGrid.appendChild(card);
      });
    }
  }

  function renderDropsTab() {
    const listEl = getEl("cases-drops-list");
    const claimAllBtn = getEl("cases-claim-all-btn");
    if (!listEl) return;

    const drops = ecoState?.pendingDrops || [];
    if (claimAllBtn) {
      claimAllBtn.disabled = drops.length === 0;
      claimAllBtn.textContent = drops.length > 0 ? `一键全部领取 (${drops.length})` : "暂无待领课后积分";
    }

    listEl.textContent = "";
    if (drops.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cases-empty-box";
      empty.textContent = "当前没有待领取的积分奖励：老师发放课后奖励，或在「知识大冒险」每通关一关（+200 积分）后都会自动发放到这里！";
      listEl.appendChild(empty);
      return;
    }

    drops.forEach((drop) => {
      const card = document.createElement("div");
      card.className = "cases-drop-card";

      const left = document.createElement("div");
      left.className = "cases-drop-info";
      const title = document.createElement("strong");
      const icon = drop.source === "knowledge-duel" ? "⚔️" : "🎓";
      title.textContent = `${icon} ${drop.reason || "课堂完课奖励"}`;
      const meta = document.createElement("div");
      meta.className = "cases-drop-meta";
      const bonusLabel = drop.bonusMultiplier === 2 ? "（双倍积分暴击！）" : "";
      meta.textContent = `来源：${drop.grantedBy} · 奖励：+${drop.points} 积分${bonusLabel}`;
      left.append(title, meta);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cases-claim-btn";
      btn.textContent = "立即领取积分";
      btn.addEventListener("click", () => handleClaimDrops(drop.dropId));

      card.append(left, btn);
      listEl.appendChild(card);
    });
  }

  async function handleBuyKeys(qty) {
    try {
      const res = await apiFetch("/api/economy/shop/buy-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity: qty })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        setFeedback(data.message || "购买钥匙失败", true);
        return;
      }
      CaseAudio.playReveal("restricted");
      updateGlobalEconomyState(data.snapshot);
      setFeedback(`成功购买 ${data.quantity} 把武器箱钥匙，消耗 ${data.totalCost} 积分！`, false);
    } catch (err) {
      setFeedback(`购买失败：${err.message}`, true);
    }
  }

  async function handleBuyCases(caseId, qty) {
    try {
      const res = await apiFetch("/api/economy/shop/buy-case", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, quantity: qty })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        setFeedback(data.message || "购买武器箱失败", true);
        return;
      }
      CaseAudio.playReveal("milspec");
      updateGlobalEconomyState(data.snapshot);
      const cName = SHARED?.CASES?.[caseId]?.name || caseId;
      setFeedback(`成功购买 ${data.quantity} 个「${cName}」，消耗 ${data.totalCost} 积分！`, false);
    } catch (err) {
      setFeedback(`购买武器箱失败：${err.message}`, true);
    }
  }

  async function handleClaimDrops(dropId = "") {
    try {
      const res = await apiFetch("/api/economy/drops/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dropId })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        setFeedback(data.message || "领取失败", true);
        return;
      }
      CaseAudio.playReveal("classified");
      updateGlobalEconomyState(data.snapshot);
      setFeedback(`已领取积分奖励：获得 +${data.totalPoints} 积分！可前往积分商店购买钥匙和武器箱。`, false);
    } catch (err) {
      setFeedback(`领取失败：${err.message}`, true);
    }
  }

  async function handleRecycleIds(itemIds) {
    try {
      const res = await apiFetch("/api/economy/inventory/recycle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        setFeedback(data.message || "回收失败", true);
        return false;
      }
      selectedRecycleIds.clear();
      updateGlobalEconomyState(data.snapshot);
      setFeedback(`成功回收 ${data.recycledCount} 件皮肤，获得 +${data.pointsEarned} 积分！`, false);
      return true;
    } catch (err) {
      setFeedback(`回收失败：${err.message}`, true);
      return false;
    }
  }

  function setFeedback(text, isError = false) {
    const el = getEl("cases-center-feedback");
    if (!el) return;
    if (!text) {
      el.style.display = "none";
      return;
    }
    el.textContent = text;
    el.className = `cases-feedback-bar${isError ? " is-error" : ""}`;
    el.style.display = "block";
  }

  function openInspectModal(item, opts = {}) {
    const modal = getEl("cases-inspect-modal");
    if (!modal || !item) return;
    currentInspectItem = item;
    const rarity = getRarityInfo(item.rarity);
    const wearInfo = getWearInfo(item.wear);
    const recyclePts = SHARED?.getRecycleValue?.(item.rarity, item.wear, item.statTrak) || 25;

    const cardEl = getEl("cases-inspect-card");
    if (cardEl) {
      cardEl.style.setProperty("--rarity-color", rarity.color);
      cardEl.style.setProperty("--rarity-glow", rarity.glow);
    }
    const kicker = getEl("inspect-rarity-kicker");
    if (kicker) {
      const pityTxt = opts.triggeredPity ? " · 小保底出货！" : "";
      const prefixTxt = opts.fromFusion ? "融合成功 · " : (opts.fromUnbox ? "恭喜获得 · " : "");
      kicker.textContent = `${prefixTxt}${rarity.name}${pityTxt}`;
      kicker.style.color = rarity.color;
    }
    const title = getEl("inspect-item-title");
    if (title) title.textContent = getDisplayItemName(item);

    const stBadge = getEl("inspect-stattrak-badge");
    if (stBadge) {
      stBadge.style.display = item.statTrak ? "inline-flex" : "none";
      stBadge.textContent = `StatTrak™ 已记录击杀：${item.statTrakKills || 0}`;
    }

    const wearLabel = getEl("inspect-wear-label");
    if (wearLabel) {
      wearLabel.textContent = `${wearInfo.name} (${item.wear}) · Float: ${Number(item.floatValue || 0).toFixed(9)}`;
    }
    const floatMarker = getEl("inspect-float-marker");
    if (floatMarker) {
      const pct = Math.min(99, Math.max(1, Number(item.floatValue || 0) * 100));
      floatMarker.style.left = `${pct}%`;
    }

    const ownedByMe = Boolean(ecoState?.inventory?.some((x) => x.itemId === item.itemId));
    const recycleBtn = getEl("inspect-recycle-btn");
    if (recycleBtn) {
      recycleBtn.style.display = ownedByMe ? "" : "none";
      recycleBtn.textContent = `回收换 +${recyclePts} 积分`;
    }

    const equipBtn = getEl("inspect-equip-btn");
    const isEquipped = ecoState?.equipped?.[item.weaponId] === item.itemId;
    if (equipBtn) {
      equipBtn.style.display = ownedByMe ? "" : "none";
      equipBtn.textContent = isEquipped ? "已装备到 Dust2" : "立即装备到 Dust2";
      equipBtn.disabled = isEquipped;
    }

    const shareBtn = getEl("inspect-share-btn");
    if (shareBtn) {
      shareBtn.style.display = ownedByMe ? "" : "none";
    }

    modal.classList.add("active");

    const canvas = getEl("cases-inspect-canvas");
    if (canvas && typeof window.createFps3dInspectViewer === "function") {
      if (inspectViewer) {
        inspectViewer.dispose();
        inspectViewer = null;
      }
      inspectViewer = window.createFps3dInspectViewer(canvas);
      if (inspectViewer) {
        inspectViewer.setItem(item.weaponId, item.skinId, item.wear);
      }
    }
  }

  function closeInspectModal() {
    const modal = getEl("cases-inspect-modal");
    if (modal) modal.classList.remove("active");
    if (inspectViewer) {
      inspectViewer.dispose();
      inspectViewer = null;
    }
    currentInspectItem = null;
  }

  async function openCasesModal(initialTab = "") {
    const modal = getEl("cases-center-modal");
    if (!modal) return;
    if (typeof window.AppRouter?.onCasesOpened === "function") {
      window.AppRouter.onCasesOpened();
    }
    setFeedback("");
    if (initialTab) activeTab = initialTab;
    else if ((ecoState?.pendingDrops?.length || 0) > 0) activeTab = "drops";
    lastStageCaseId = "";
    modal.classList.add("active");
    switchCasesTab(activeTab);
    await refreshEconomyMe();
  }

  function closeCasesModal() {
    if (isOpeningAnimation) return;
    const modal = getEl("cases-center-modal");
    if (modal) modal.classList.remove("active");
    if (caseStageViewer) caseStageViewer.setActive(false);
    if (typeof window.AppRouter?.onCasesClosed === "function") {
      window.AppRouter.onCasesClosed();
    }
  }

  async function openClassmateShowcase(userId) {
    const modal = getEl("cases-showcase-modal");
    const titleEl = getEl("showcase-modal-title");
    const subEl = getEl("showcase-modal-sub");
    const gridEl = getEl("showcase-items-grid");
    if (!modal || !gridEl) return;

    gridEl.textContent = "加载中...";
    modal.classList.add("active");

    try {
      const res = await apiFetch(`/api/economy/showcase/${encodeURIComponent(userId)}`);
      const data = await readJsonSafe(res);
      if (!res.ok || data.status !== "ok") {
        gridEl.textContent = data.message || "无法查看展柜";
        return;
      }
      if (titleEl) titleEl.textContent = `${data.user.username} 的 CS 武器库展柜`;
      if (subEl) subEl.textContent = `累计开箱 ${data.showcase.totalOpened || 0} 次 · 藏品 ${data.showcase.items?.length || 0} 件`;

      gridEl.textContent = "";
      const items = data.showcase.items || [];
      if (items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "cases-empty-box";
        empty.textContent = "这位同学还没有开出武器皮肤";
        gridEl.appendChild(empty);
        return;
      }
      items.slice(0, 30).forEach((item) => {
        const rarity = getRarityInfo(item.rarity);
        const card = document.createElement("div");
        card.className = `cases-inv-card${item.isEquipped ? " is-equipped" : ""}`;
        card.style.setProperty("--rarity-color", rarity.color);
        const bar = document.createElement("div");
        bar.className = "cases-tile-bar";
        bar.style.background = rarity.color;
        const sw = document.createElement("div");
        sw.className = "cases-inv-swatch";
        sw.style.background = getSkinInfo(item.skinId).swatch;
        const nm = document.createElement("div");
        nm.className = "cases-inv-name";
        nm.textContent = getDisplayItemName(item);
        const meta = document.createElement("div");
        meta.className = "cases-inv-float";
        meta.textContent = `${getWearInfo(item.wear).name}${item.statTrak ? ` · ST™ ${item.statTrakKills || 0}` : ""}${item.isEquipped ? " · 正在装备" : ""}`;
        card.append(bar, sw, nm, meta);
        card.addEventListener("click", () => openInspectModal(item, { fromUnbox: false }));
        gridEl.appendChild(card);
      });
    } catch (err) {
      gridEl.textContent = `加载失败：${err.message}`;
    }
  }

  function closeShowcaseModal() {
    const modal = getEl("cases-showcase-modal");
    if (modal) modal.classList.remove("active");
  }

  function bindEvents() {
    const closeBtn = getEl("cases-center-close");
    if (closeBtn) closeBtn.addEventListener("click", closeCasesModal);
    const modal = getEl("cases-center-modal");
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeCasesModal();
      });
    }

    document.querySelectorAll("[data-cases-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchCasesTab(btn.dataset.casesTab));
    });

    const openBtn = getEl("cases-open-btn");
    if (openBtn) openBtn.addEventListener("click", handleStartOpenCase);

    const autoBuy = getEl("cases-autobuy-checkbox");
    if (autoBuy) autoBuy.addEventListener("change", () => renderCasesTab());

    ["cases-inv-rarity-filter", "cases-inv-type-filter", "cases-inv-st-filter"].forEach((id) => {
      const el = getEl(id);
      if (el) el.addEventListener("change", renderInventoryTab);
    });

    const recycleSelBtn = getEl("cases-recycle-selected-btn");
    if (recycleSelBtn) {
      recycleSelBtn.addEventListener("click", () => {
        if (selectedRecycleIds.size > 0) {
          handleRecycleIds(Array.from(selectedRecycleIds));
        }
      });
    }

    document.querySelectorAll("[data-buy-key-qty]").forEach((btn) => {
      btn.addEventListener("click", () => handleBuyKeys(Number(btn.dataset.buyKeyQty || 1)));
    });

    const fusionTierFilter = getEl("cases-fusion-tier-filter");
    if (fusionTierFilter) fusionTierFilter.addEventListener("change", renderFusionTab);
    const fusionClearBtn = getEl("cases-fusion-clear-btn");
    if (fusionClearBtn) {
      fusionClearBtn.addEventListener("click", () => {
        selectedFusionIds = [];
        renderFusionTab();
      });
    }
    const fusionSubmitBtn = getEl("cases-fusion-submit-btn");
    if (fusionSubmitBtn) fusionSubmitBtn.addEventListener("click", handleExecuteFusion);

    const claimAllBtn = getEl("cases-claim-all-btn");
    if (claimAllBtn) claimAllBtn.addEventListener("click", () => handleClaimDrops(""));

    const inspectClose = getEl("inspect-close-btn");
    const inspectX = getEl("inspect-modal-x");
    if (inspectClose) inspectClose.addEventListener("click", closeInspectModal);
    if (inspectX) inspectX.addEventListener("click", closeInspectModal);

    const equipBtn = getEl("inspect-equip-btn");
    if (equipBtn) {
      equipBtn.addEventListener("click", async () => {
        if (!currentInspectItem) return;
        const res = await apiFetch("/api/economy/inventory/equip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: currentInspectItem.itemId })
        });
        const data = await readJsonSafe(res);
        if (res.ok && data.status === "ok") {
          updateGlobalEconomyState(data.snapshot);
          if (typeof window.applyWeaponEquipToFps3d === "function") {
            window.applyWeaponEquipToFps3d(currentInspectItem);
          }
          equipBtn.textContent = "已装备到 Dust2";
          equipBtn.disabled = true;
          setFeedback(`已将「${getDisplayItemName(currentInspectItem)}」设为 Dust2 出战涂装！`, false);
        }
      });
    }

    const shareBtn = getEl("inspect-share-btn");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        if (!currentInspectItem) return;
        if (typeof window.sendSkinShowcaseMessage === "function") {
          window.sendSkinShowcaseMessage(currentInspectItem.itemId);
          closeInspectModal();
          closeCasesModal();
        }
      });
    }

    const inspectRecycleBtn = getEl("inspect-recycle-btn");
    if (inspectRecycleBtn) {
      inspectRecycleBtn.addEventListener("click", async () => {
        if (!currentInspectItem) return;
        const ok = await handleRecycleIds([currentInspectItem.itemId]);
        if (ok) closeInspectModal();
      });
    }

    const showcaseClose = getEl("showcase-modal-close");
    if (showcaseClose) showcaseClose.addEventListener("click", closeShowcaseModal);
    const showcaseModal = getEl("cases-showcase-modal");
    if (showcaseModal) {
      showcaseModal.addEventListener("click", (e) => {
        if (e.target === showcaseModal) closeShowcaseModal();
      });
    }

    const railBtn = getEl("rail-cases-btn");
    const toolBtn = getEl("btn-open-cases");
    if (railBtn) railBtn.addEventListener("click", () => openCasesModal());
    if (toolBtn) toolBtn.addEventListener("click", () => openCasesModal());
  }

  function handleEconomyWsMessage(data) {
    if (!data || typeof data.type !== "string") return false;
    if (data.type === "economy_drop_available") {
      if (data.payload?.snapshot) {
        updateGlobalEconomyState(data.payload.snapshot);
      } else {
        refreshEconomyMe();
      }
      return true;
    }
    if (data.type === "economy_sync") {
      if (data.payload?.snapshot) {
        updateGlobalEconomyState(data.payload.snapshot);
      }
      return true;
    }
    if (data.type === "economy_stattrak_tick") {
      const { itemId, statTrakKills } = data.payload || {};
      if (ecoState && Array.isArray(ecoState.inventory) && itemId) {
        const it = ecoState.inventory.find((x) => x.itemId === itemId);
        if (it) {
          it.statTrakKills = statTrakKills;
          if (currentInspectItem && currentInspectItem.itemId === itemId) {
            currentInspectItem.statTrakKills = statTrakKills;
          }
        }
      }
      return true;
    }
    return false;
  }

  bindEvents();

  window.openCasesModal = openCasesModal;
  window.closeCasesModal = closeCasesModal;
  window.openClassmateShowcase = openClassmateShowcase;
  window.openInspectModalFromChat = (item) => openInspectModal(item, { fromUnbox: false });
  window.syncEconomyFromAuthAck = updateGlobalEconomyState;
  window.handleEconomyWsMessage = handleEconomyWsMessage;
  window.refreshEconomyState = refreshEconomyMe;
})();
