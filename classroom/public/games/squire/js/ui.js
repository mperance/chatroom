/* 《再派见习骑士来！》2.5D UI 控制器（拖拽漫游、单击/划过捡金币、3D 建筑弹窗、网状连线研究树） */
(() => {
  "use strict";

  const { BUILDING_SLOTS, TECH_NODES, REGIONS, CAMPS, KING_LETTERS } = window.SquireData;
  const audio = window.SquireAudio;

  const viewportEl = document.getElementById("viewport-root");
  const canvas3d = document.getElementById("scene-3d");
  const overlay2d = document.getElementById("overlay-2d");

  const scene3d = new window.SquireScene3D(canvas3d, overlay2d);
  let selectedBuildingId = null;
  let selectedTechId = "auto_train";

  // 科技树拖拽平移状态
  const techPan = { x: 20, y: 50, dragging: false, startX: 0, startY: 0, origX: 20, origY: 50 };

  function showToast(text) {
    const stack = document.getElementById("toast-stack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast-item";
    el.textContent = text;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function formatCostHtml(cost, isUnlimited, prof) {
    if (isUnlimited) return `<span style="color:#8f5608;">👑 教师免消耗</span>`;
    const parts = [];
    if (cost.gold > 0) parts.push(`<span class="${prof.gold < cost.gold ? "lack" : ""}">🪙 ${cost.gold.toLocaleString()}</span>`);
    if (cost.ruby > 0) parts.push(`<span class="${prof.ruby < cost.ruby ? "lack" : ""}">💎 ${cost.ruby.toLocaleString()}</span>`);
    if (cost.magicStone > 0) parts.push(`<span class="${prof.magicStone < cost.magicStone ? "lack" : ""}">🔷 ${cost.magicStone.toLocaleString()}</span>`);
    return parts.join("") || "<span>免费</span>";
  }

  const uiHooks = {
    showToast,
    setSaveStatus(txt) {
      const el = document.getElementById("save-status");
      if (el) el.textContent = txt;
    },
    setTeacherLocked(locked) {
      document.getElementById("teacher-lock-overlay").classList.toggle("is-open", !!locked);
    },
    onResourcesChanged(type) {
      updateResourceHUD(type);
      if (selectedBuildingId) renderBuildingPopover();
      if (document.getElementById("tech-modal").classList.contains("is-open")) renderTechTree();
    },
    onStateChanged() {
      updateResourceHUD();
      updateIdentityHUD();
      updateCampaignHUD();
      updateBottomStats();
      if (selectedBuildingId) renderBuildingPopover();
      if (document.getElementById("tech-modal").classList.contains("is-open")) renderTechTree();
    },
    openLetter(key) {
      const letter = KING_LETTERS[key] || KING_LETTERS.intro;
      document.getElementById("letter-title").textContent = letter.title;
      document.getElementById("letter-subtitle").textContent = letter.subtitle;
      document.getElementById("letter-body").textContent = letter.body;
      document.getElementById("letter-sign").textContent = letter.sign;
      document.getElementById("letter-modal").classList.add("is-open");
      engine.profile.letterSeen[key] = true;
      engine.saveLocal();
    },
    openVictory() {
      const s = engine.profile.stats;
      document.getElementById("victory-summary").textContent =
        `第 ${engine.profile.prestige + 1} 周目凯旋！你的见习骑士团共训练 ${s.totalTrained} 名骑士、击溃 ${s.totalKills} 名敌军、亲手爆点 ${s.coinsClicked} 次金币，成功打通红城堡救出国王！`;
      document.getElementById("victory-modal").classList.add("is-open");
      engine.profile.letterSeen.king_rescued = true;
      engine.saveLocal();
    }
  };

  const engine = new window.SquireEngine(scene3d, uiHooks);
  window.__squireEngine = engine; // 仅供本地测试检查状态

  // =========================================================================
  // HUD 刷新
  // =========================================================================
  function updateResourceHUD(popType = "") {
    const unl = engine.isUnlimited();
    document.getElementById("res-gold").textContent = unl ? "∞" : engine.profile.gold.toLocaleString();
    document.getElementById("res-ruby").textContent = unl ? "∞" : engine.profile.ruby.toLocaleString();
    document.getElementById("res-stone").textContent = unl ? "∞" : engine.profile.magicStone.toLocaleString();

    const popMap = { gold: "chip-gold", ruby: "chip-ruby", magicStone: "chip-stone" };
    if (popType && popMap[popType]) {
      const el = document.getElementById(popMap[popType]);
      if (el) {
        el.classList.remove("pop");
        void el.offsetWidth;
        el.classList.add("pop");
        setTimeout(() => el.classList.remove("pop"), 170);
      }
    }

    const techBadge = document.getElementById("tech-badge");
    const avail = engine.getAffordableTechCount();
    techBadge.style.display = avail > 0 ? "inline-flex" : "none";
    techBadge.textContent = String(avail);
  }

  function updateIdentityHUD() {
    const el = document.getElementById("identity-text");
    if (engine.cloud.authenticated && engine.cloud.user) {
      if (engine.cloud.isSuperAdmin) el.textContent = `👑 ${engine.cloud.user.username} · 超管 (∞ 无限资源)`;
      else if (engine.cloud.isTeacher) el.textContent = `👩‍🏫 ${engine.cloud.user.username} · 老师 (∞ 无限资源)`;
      else el.textContent = `🎓 ${engine.cloud.user.username} · 云课堂存档已同步`;
    } else {
      el.textContent = "2.5D 网页复刻版 · 本地自动存档";
    }
  }

  function updateCampaignHUD() {
    const cap = engine.profile.capturedCamps;
    const curCamp = CAMPS[Math.min(cap, CAMPS.length - 1)];
    const region = REGIONS.find((r) => r.id === curCamp.region) || REGIONS[0];
    const prestTag = engine.profile.prestige > 0 ? ` · ${engine.profile.prestige + 1}周目` : "";
    document.getElementById("campaign-label").textContent = cap >= CAMPS.length
      ? `👑 全线凯旋${prestTag}`
      : `${region.icon} ${region.name} · 据点 ${cap}/${CAMPS.length}${prestTag}`;

    const dots = document.getElementById("camp-dots");
    dots.innerHTML = "";
    CAMPS.forEach((c) => {
      const d = document.createElement("span");
      d.className = `camp-dot ${c.isBoss ? "is-boss" : ""} ${c.idx < cap ? "captured" : (c.idx === cap ? "current" : "")}`;
      d.title = `${c.name}（点击定位镜头）`;
      d.addEventListener("click", () => {
        scene3d.followFrontline = false;
        document.getElementById("btn-follow-front").classList.remove("active");
        scene3d.camTargetX = c.x;
      });
      dots.appendChild(d);
    });
  }

  function updateBottomStats() {
    const snap = engine.getRenderSnapshot();
    document.getElementById("stat-dummies").textContent = `${snap.batchTarget}人`;
    document.getElementById("stat-rallied").textContent = `${snap.ralliedCount}/${snap.batchTarget}`;
    document.getElementById("stat-front").textContent = `${snap.activeBattleCount}/${snap.batchTarget}`;
    document.getElementById("stat-enemies").textContent = String(engine.enemies.length);

    // 刷新「点击训兵」大按钮状态
    const trainBtn = document.getElementById("btn-manual-train");
    if (trainBtn) {
      if (snap.autoTrainUnlocked) {
        trainBtn.textContent = snap.trainingCount > 0
          ? `⚡ 自动训兵 (点此加速)`
          : `⚙️ 自动训兵中 (${snap.preparingCount}/${snap.batchTarget})`;
        trainBtn.classList.remove("cta-pulse");
      } else if (snap.preparingCount < snap.batchTarget) {
        trainBtn.textContent = `🗡️ 点击训兵 (${snap.preparingCount}/${snap.batchTarget})`;
        trainBtn.classList.add("cta-pulse");
      } else if (snap.trainingCount > 0) {
        trainBtn.textContent = `⚡ 点击加速训兵 (${snap.trainingCount}练中)`;
        trainBtn.classList.add("cta-pulse");
      } else {
        trainBtn.textContent = `✅ 整备完成 (${snap.ralliedCount}/${snap.batchTarget})`;
        trainBtn.classList.remove("cta-pulse");
      }
    }

    // 刷新「立即发兵」与「撤回重整」按钮状态
    const launchBtn = document.getElementById("btn-launch-now");
    const retreatBtn = document.getElementById("btn-retreat-now");
    if (launchBtn) {
      if (snap.activeBattleCount > 0) {
        launchBtn.disabled = true;
        launchBtn.classList.remove("cta-pulse");
        launchBtn.textContent = `⚔️ 作战中 (${snap.activeBattleCount}/${snap.batchTarget})`;
      } else if (snap.ralliedCount > 0) {
        launchBtn.disabled = false;
        launchBtn.classList.add("cta-pulse");
        launchBtn.textContent = `🎺 立即发兵 (${snap.ralliedCount}/${snap.batchTarget})`;
      } else {
        launchBtn.disabled = true;
        launchBtn.classList.remove("cta-pulse");
        launchBtn.textContent = `🎺 立即发兵 (0/${snap.batchTarget})`;
      }
    }
    if (retreatBtn) {
      retreatBtn.style.display = snap.activeBattleCount > 0 ? "inline-flex" : "none";
    }
  }

  // =========================================================================
  // 建筑建造 / 升级弹窗
  // =========================================================================
  function openBuildingPopover(buildingId) {
    selectedBuildingId = buildingId;
    renderBuildingPopover();
    document.getElementById("building-popover").classList.add("is-open");
  }

  function closeBuildingPopover() {
    selectedBuildingId = null;
    document.getElementById("building-popover").classList.remove("is-open");
  }

  function renderBuildingPopover() {
    const slot = BUILDING_SLOTS.find((s) => s.id === selectedBuildingId);
    if (!slot) return;
    const lv = engine.profile.buildings[slot.id] || 0;
    const maxed = lv >= slot.max;
    const cost = slot.cost(lv);
    const affordable = !maxed && engine.canAfford(cost);

    document.getElementById("bp-title").textContent = lv === 0
      ? `🏗️ 建造 · ${slot.name}`
      : `🏰 ${slot.name}（Lv.${lv} / ${slot.max}）`;
    document.getElementById("bp-tag").textContent = slot.category === "job" ? "北排 · 职业转职建筑" : "南排 · 后勤强化建筑";
    document.getElementById("bp-desc").textContent = slot.desc(lv);
    document.getElementById("bp-cost").innerHTML = maxed
      ? `<span style="color:#1b7a3d;">★ 已达满级</span>`
      : formatCostHtml(cost, engine.isUnlimited(), engine.profile);

    const btn = document.getElementById("bp-action-btn");
    btn.disabled = !affordable;
    btn.textContent = maxed ? "已满级" : (lv === 0 ? "🔨 立即建造" : "⬆️ 立即升级");
  }

  document.getElementById("bp-close-btn").addEventListener("click", closeBuildingPopover);
  document.getElementById("bp-action-btn").addEventListener("click", () => {
    if (!selectedBuildingId) return;
    const res = engine.upgradeBuilding(selectedBuildingId);
    if (!res.ok) showToast(res.message);
    else renderBuildingPopover();
  });

  // =========================================================================
  // 可视化网状连线研究树（SVG 发光连线 + 拖拽平移 + 节点详情）
  // =========================================================================
  function openTechModal() {
    closeBuildingPopover();
    document.getElementById("tech-modal").classList.add("is-open");
    centerTechTree();
    renderTechTree();
  }

  function closeTechModal() {
    document.getElementById("tech-modal").classList.remove("is-open");
  }

  function centerTechTree() {
    const stage = document.getElementById("tech-canvas-stage");
    const rect = stage.getBoundingClientRect();
    techPan.x = Math.round(rect.width / 2 - 540);
    techPan.y = Math.round(rect.height / 2 - 400);
    applyTechTransform();
  }

  function applyTechTransform() {
    const layer = document.getElementById("tech-pan-layer");
    layer.style.transform = `translate(${techPan.x}px, ${techPan.y}px)`;
  }

  function renderTechTree() {
    const svg = document.getElementById("tech-svg");
    const nodesLayer = document.getElementById("tech-nodes-layer");
    svg.innerHTML = "";
    nodesLayer.innerHTML = "";

    const byId = new Map(TECH_NODES.map((n) => [n.id, n]));

    // 1. 绘制发光连接线
    for (const node of TECH_NODES) {
      const lv = engine.profile.tech[node.id] || 0;
      const unlocked = engine.isTechNodeUnlocked(node);
      for (const pid of node.parents) {
        const parent = byId.get(pid);
        if (!parent) continue;
        const pLv = engine.profile.tech[pid] || 0;
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(parent.x));
        line.setAttribute("y1", String(parent.y));
        line.setAttribute("x2", String(node.x));
        line.setAttribute("y2", String(node.y));
        line.setAttribute("stroke-width", lv > 0 ? "4" : (unlocked && pLv > 0 ? "3" : "2"));
        line.setAttribute("stroke", lv > 0 ? "#ffd95e" : (unlocked && pLv > 0 ? "#8db8e8" : "#443a38"));
        line.setAttribute("stroke-linecap", "round");
        if (lv === 0 && (!unlocked || pLv === 0)) line.setAttribute("stroke-dasharray", "6 6");
        svg.appendChild(line);
      }
    }

    // 2. 绘制 27 个可点击科技节点
    for (const node of TECH_NODES) {
      const lv = engine.profile.tech[node.id] || 0;
      const maxed = lv >= node.max;
      const unlocked = engine.isTechNodeUnlocked(node);
      const affordable = !maxed && unlocked && engine.canAfford(node.cost(lv));

      const div = document.createElement("div");
      div.className = [
        "tech-node",
        !unlocked ? "is-locked" : "",
        maxed ? "is-maxed" : "",
        affordable ? "is-affordable" : "",
        selectedTechId === node.id ? "is-selected" : ""
      ].filter(Boolean).join(" ");
      div.dataset.branch = node.branch;
      div.dataset.nodeId = node.id;
      div.style.left = `${node.x}px`;
      div.style.top = `${node.y}px`;
      div.innerHTML = `
        <div class="tn-icon">${node.icon}</div>
        <div class="tn-name">${node.name}</div>
        <div class="tn-lv">${maxed ? "★ MAX" : `Lv.${lv}/${node.max}`}</div>
      `;
      div.addEventListener("click", (e) => {
        e.stopPropagation();
        if (selectedTechId === node.id && affordable) {
          // 再次点击已选中可买节点直接研究，效率翻倍！
          const res = engine.upgradeTechNode(node.id);
          if (!res.ok) showToast(res.message);
        } else {
          selectedTechId = node.id;
          renderTechTree();
        }
      });
      nodesLayer.appendChild(div);
    }

    renderTechDetailBar();
  }

  function renderTechDetailBar() {
    const node = TECH_NODES.find((n) => n.id === selectedTechId) || TECH_NODES[1];
    const lv = engine.profile.tech[node.id] || 0;
    const maxed = lv >= node.max;
    const unlocked = engine.isTechNodeUnlocked(node);
    const cost = node.cost(lv);
    const affordable = !maxed && unlocked && engine.canAfford(cost);

    document.getElementById("td-title").textContent = `${node.icon} ${node.name}（Lv.${lv} / ${node.max}）`;
    document.getElementById("td-desc").textContent = unlocked
      ? node.desc(lv)
      : `🔒 尚未解锁：请先点亮相邻前置节点。效果：${node.desc(lv)}`;
    document.getElementById("td-cost").innerHTML = maxed
      ? `<span style="color:#77f09a;">★ 已研究完毕</span>`
      : formatCostHtml(cost, engine.isUnlimited(), engine.profile);

    const btn = document.getElementById("td-upgrade-btn");
    btn.disabled = !affordable;
    btn.textContent = maxed ? "已满级" : (!unlocked ? "未解锁" : "🔬 立即研究");
  }

  // 科技树舞台拖拽
  const techStage = document.getElementById("tech-canvas-stage");
  techStage.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".tech-node")) return;
    techPan.dragging = true;
    techPan.startX = e.clientX;
    techPan.startY = e.clientY;
    techPan.origX = techPan.x;
    techPan.origY = techPan.y;
    techStage.classList.add("dragging");
  });
  window.addEventListener("pointermove", (e) => {
    if (!techPan.dragging) return;
    techPan.x = Math.max(-420, Math.min(420, techPan.origX + (e.clientX - techPan.startX)));
    techPan.y = Math.max(-340, Math.min(280, techPan.origY + (e.clientY - techPan.startY)));
    applyTechTransform();
  });
  window.addEventListener("pointerup", () => {
    techPan.dragging = false;
    techStage.classList.remove("dragging");
  });

  document.getElementById("td-upgrade-btn").addEventListener("click", () => {
    const res = engine.upgradeTechNode(selectedTechId);
    if (!res.ok) showToast(res.message);
  });
  document.getElementById("btn-open-tech").addEventListener("click", openTechModal);
  document.getElementById("btn-close-tech").addEventListener("click", closeTechModal);

  // =========================================================================
  // 2.5D 大地图鼠标交互（拖动镜头 + 滚轮缩放 + 悬停划过捡币 + 单击暴击捡币 + 点击建筑）
  // =========================================================================
  const drag = { down: false, moved: false, startX: 0, startCamX: 0, button: 0 };
  const keysHeld = new Set();

  viewportEl.addEventListener("contextmenu", (e) => e.preventDefault());

  viewportEl.addEventListener("pointerdown", (e) => {
    if (e.target !== canvas3d) return;
    drag.down = true;
    drag.moved = false;
    drag.startX = e.clientX;
    drag.startCamX = scene3d.camTargetX;
    drag.button = e.button;
  });

  window.addEventListener("pointermove", (e) => {
    if (document.getElementById("tech-modal").classList.contains("is-open")) return;

    if (drag.down) {
      const dx = e.clientX - drag.startX;
      if (Math.abs(dx) > 6) {
        drag.moved = true;
        viewportEl.classList.add("is-dragging");
        scene3d.followFrontline = false;
        document.getElementById("btn-follow-front").classList.remove("active");
        scene3d.camTargetX = drag.startCamX - dx * (0.042 / scene3d.camZoom);
      }
    }

    if (e.target === canvas3d) {
      const groundPos = scene3d.screenToGround(e.clientX, e.clientY);
      if (groundPos) engine.handleGroundHover(groundPos);
      const hoveredB = scene3d.pickBuildingAt(e.clientX, e.clientY);
      scene3d.setHoveredBuilding(hoveredB);
      const hoveredTrain = hoveredB ? null : scene3d.pickTrainTargetAt(e.clientX, e.clientY);
      scene3d.setHoveredTrainTarget(hoveredTrain);
      viewportEl.classList.toggle("is-pointer", !!hoveredB || !!hoveredTrain || engine.cursorNearDrop);
    }
  });

  window.addEventListener("pointerup", (e) => {
    if (!drag.down) return;
    const wasClick = !drag.moved && drag.button === 0 && e.target === canvas3d;
    drag.down = false;
    viewportEl.classList.remove("is-dragging");

    if (wasClick) {
      // 1. 优先检查是否点中金币暴击！
      const groundPos = scene3d.screenToGround(e.clientX, e.clientY);
      const hitCoins = groundPos ? engine.handleGroundClick(groundPos) : false;
      if (!hitCoins) {
        // 2. 检查是否点中两排建筑地块
        const bId = scene3d.pickBuildingAt(e.clientX, e.clientY);
        if (bId) {
          openBuildingPopover(bId);
        } else {
          // 3. 检查是否点中蓝城堡或训练木桩（手动招兵/加速训兵！）
          const trainHit = scene3d.pickTrainTargetAt(e.clientX, e.clientY);
          if (trainHit) {
            closeBuildingPopover();
            const res = engine.manualTrainClick(trainHit.type === "dummy" ? trainHit.dummyId : null);
            if (!res.ok && res.message) showToast(res.message);
            updateBottomStats();
          } else {
            closeBuildingPopover();
          }
        }
      }
    }
  });

  viewportEl.addEventListener("wheel", (e) => {
    if (document.getElementById("tech-modal").classList.contains("is-open")) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.10 : 0.10;
    scene3d.camTargetZoom = Math.max(0.70, Math.min(1.48, scene3d.camTargetZoom + delta));
  }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD"].includes(e.code)) {
      keysHeld.add(e.code);
      scene3d.followFrontline = false;
      document.getElementById("btn-follow-front").classList.remove("active");
    } else if (e.code === "KeyT") {
      const m = document.getElementById("tech-modal");
      if (m.classList.contains("is-open")) closeTechModal();
      else openTechModal();
    } else if (e.code === "KeyQ") {
      if (!document.getElementById("tech-modal").classList.contains("is-open")) {
        const res = engine.manualTrainClick(null);
        if (!res.ok && res.message) showToast(res.message);
        updateBottomStats();
      }
    } else if (e.code === "Space") {
      if (!document.getElementById("tech-modal").classList.contains("is-open")
        && !document.getElementById("letter-modal").classList.contains("is-open")) {
        e.preventDefault();
        const res = engine.launchRalliedWave();
        if (!res.ok && res.message) showToast(res.message);
        updateBottomStats();
      }
    } else if (e.code === "Escape") {
      closeTechModal();
      closeBuildingPopover();
    }
  });
  window.addEventListener("keyup", (e) => keysHeld.delete(e.code));

  // =========================================================================
  // 顶部/底部控制按钮事件
  // =========================================================================
  document.getElementById("btn-cam-village").addEventListener("click", () => {
    scene3d.followFrontline = false;
    document.getElementById("btn-follow-front").classList.remove("active");
    scene3d.camTargetX = 8.5;
  });

  document.getElementById("btn-cam-front").addEventListener("click", () => {
    const camp = CAMPS[Math.min(engine.profile.capturedCamps, CAMPS.length - 1)];
    const frontX = engine.allies.reduce((m, u) => ((u.state === "march" || u.state === "fight") ? Math.max(m, u.x) : m), camp.x - 4);
    scene3d.camTargetX = Math.max(18, frontX - 2);
  });

  document.getElementById("btn-follow-front").addEventListener("click", (e) => {
    scene3d.followFrontline = !scene3d.followFrontline;
    e.currentTarget.classList.toggle("active", scene3d.followFrontline);
    if (scene3d.followFrontline) showToast("🎥 已开启自动追踪前线镜头");
  });

  document.getElementById("btn-manual-train").addEventListener("click", () => {
    const res = engine.manualTrainClick(null);
    if (!res.ok && res.message) showToast(res.message);
    updateBottomStats();
  });

  document.getElementById("btn-launch-now").addEventListener("click", () => {
    const res = engine.launchRalliedWave();
    if (!res.ok && res.message) showToast(res.message);
    updateBottomStats();
  });

  document.getElementById("btn-retreat-now").addEventListener("click", () => {
    const res = engine.retreatActiveWave();
    if (res.ok) showToast(`🏳️ 已吹响撤退号角，${res.count} 名骑士正在返回野战医院！`);
    updateBottomStats();
  });

  document.getElementById("btn-open-letter").addEventListener("click", () => {
    const c = engine.profile.capturedCamps;
    const key = c >= 12 ? "king_rescued" : (c >= 9 ? "region3" : (c >= 6 ? "region2" : (c >= 3 ? "region1" : "intro")));
    uiHooks.openLetter(key);
  });
  document.getElementById("btn-close-letter").addEventListener("click", () => {
    document.getElementById("letter-modal").classList.remove("is-open");
    engine._introPrompted = true;
    engine.profile.letterSeen.intro = true;
    engine.syncProfileToCloud();
  });

  document.getElementById("btn-victory-continue").addEventListener("click", () => {
    document.getElementById("victory-modal").classList.remove("is-open");
  });
  document.getElementById("btn-victory-prestige").addEventListener("click", () => {
    document.getElementById("victory-modal").classList.remove("is-open");
    engine.startNextPrestige();
  });

  const sfxBtn = document.getElementById("btn-toggle-sfx");
  function syncSfxBtn() {
    sfxBtn.textContent = audio.isEnabled() ? "🔊 音效开" : "🔇 静音";
    sfxBtn.classList.toggle("active", audio.isEnabled());
  }
  syncSfxBtn();
  sfxBtn.addEventListener("click", () => {
    audio.setEnabled(!audio.isEnabled());
    syncSfxBtn();
  });

  document.getElementById("btn-reset-save").addEventListener("click", () => {
    if (window.confirm("确定要重置《再派见习骑士来！》的村庄、科技树和推进进度重新开始吗？")) {
      closeBuildingPopover();
      closeTechModal();
      engine.resetSave();
      showToast("🔄 存档已重置，见习骑士团重新出发！");
    }
  });

  // =========================================================================
  // 云课堂账号与教师热关闭桥接
  // =========================================================================
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data || {};
    if (msg.type === "SQUIRE_INIT") {
      if (msg.sessionToken) engine.cloud.sessionToken = String(msg.sessionToken);
      if (msg.user && msg.user.userId) {
        engine.cloud.user = msg.user;
        engine.cloud.authenticated = true;
        engine.cloud.isSuperAdmin = !!msg.user.isSuperAdmin || String(msg.user.role || "").toLowerCase() === "super_admin";
        engine.cloud.isTeacher = engine.cloud.isSuperAdmin || !!msg.user.isAdmin || String(msg.user.role || "").toLowerCase() === "teacher";
      }
      engine.loadCloudProfile();
    } else if (msg.type === "SQUIRE_GAME_LOCKED") {
      engine.setTeacherLocked(!!msg.locked);
    } else if (msg.type === "SQUIRE_SET_ACTIVE") {
      engine.cloud.stageActive = msg.active !== false;
      engine.paused = !engine.cloud.stageActive;
      audio.setForceMuted(!engine.cloud.stageActive || engine.cloud.gameLocked);
    } else if (msg.type === "SQUIRE_SET_MUTE") {
      audio.setForceMuted(!!msg.sfxMuted || !!msg.bgmMuted || engine.cloud.gameLocked);
    } else if (msg.type === "SQUIRE_LOGOUT") {
      engine.cloud.authenticated = false;
      engine.cloud.user = null;
      engine.cloud.sessionToken = "";
      engine.cloud.isTeacher = false;
      engine.cloud.isSuperAdmin = false;
      uiHooks.onStateChanged();
    }
  });

  if (typeof BroadcastChannel === "function") {
    try {
      const bc = new BroadcastChannel("qionglang_game_config");
      bc.onmessage = (ev) => {
        const d = ev.data || {};
        if (d.type === "GAME_CONFIG_SYNC" && d.gameConfig && typeof d.gameConfig.squireEnabled === "boolean") {
          engine.setTeacherLocked(d.gameConfig.squireEnabled === false);
        }
      };
    } catch (_) {}
  }

  setInterval(async () => {
    try {
      const res = await fetch("/api/squire/profile?optional=1", { method: "GET", credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.gameEnabled === "boolean") engine.setTeacherLocked(data.gameEnabled === false);
      }
    } catch (_) {}
  }, 8000);

  setInterval(() => {
    if (!engine.cloud.gameLocked) engine.syncProfileToCloud();
  }, 10000);

  // =========================================================================
  // 启动主渲染循环
  // =========================================================================
  let lastTs = performance.now();
  let hudTick = 0;

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    // 键盘漫游镜头
    if (keysHeld.has("ArrowLeft") || keysHeld.has("KeyA")) scene3d.camTargetX -= 22 * dt;
    if (keysHeld.has("ArrowRight") || keysHeld.has("KeyD")) scene3d.camTargetX += 22 * dt;

    engine.update(dt);
    scene3d.renderFrame(engine.getRenderSnapshot(), dt);

    hudTick += dt;
    if (hudTick >= 0.16) {
      hudTick = 0;
      updateBottomStats();
    }
    requestAnimationFrame(loop);
  }

  if (window.SQUIRE_IS_EMBED) {
    window.parent.postMessage({ type: "SQUIRE_READY" }, window.location.origin);
  }
  engine.loadCloudProfile();
  requestAnimationFrame(loop);
})();
