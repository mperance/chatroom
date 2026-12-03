/**
 * ============================================================================
 * 🎒 方块世界 · 原版 MC 鼠标浮动物品背包 / 真实 2×2 & 3×3 工作台 / 绿色配方书 /
 *              真实熔炉 / 附魔台 / 冒险指南 & Boss 图鉴 UI (voxel-ui.js)
 * ============================================================================
 */
(function () {
  "use strict";

  const S = window.VOXEL_SHARED;
  if (!S) return;

  const {
    ITEMS,
    ENCHANTS,
    MOB_TYPES,
    CRAFTING_RECIPES,
    matchCraftingGrid,
    getRecipeDimensions,
    getRecipeFlatRequirements
  } = S;

  let local = null;
  let sendVoxel = () => {};
  let onPanelToggle = () => {};

  let activePanel = null; // null | 'inventory' | 'craft3' | 'furnace' | 'enchant' | 'chest' | 'guide'
  let recipeBookTab = "all";
  let activeChest = null;
  let activeFurnace = null;
  let selectedEnchantSlot = -1;
  let mouseX = 0;
  let mouseY = 0;
  let globalListenersBound = false;

  function ensureOverlays() {
    let curEl = document.getElementById("voxel-floating-cursor");
    if (!curEl) {
      curEl = document.createElement("div");
      curEl.id = "voxel-floating-cursor";
      curEl.className = "mc-floating-cursor";
      curEl.style.display = "none";
      document.body.appendChild(curEl);
    }
    let tipEl = document.getElementById("voxel-mc-tooltip");
    if (!tipEl) {
      tipEl = document.createElement("div");
      tipEl.id = "voxel-mc-tooltip";
      tipEl.className = "mc-tooltip";
      tipEl.style.display = "none";
      document.body.appendChild(tipEl);
    }
    if (!globalListenersBound) {
      globalListenersBound = true;
      window.addEventListener("mousemove", (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
        const c = document.getElementById("voxel-floating-cursor");
        if (c && c.style.display !== "none") {
          c.style.left = `${mouseX + 6}px`;
          c.style.top = `${mouseY + 6}px`;
        }
        const t = document.getElementById("voxel-mc-tooltip");
        if (t && t.style.display !== "none") {
          const left = Math.min(window.innerWidth - 260, mouseX + 18);
          const top = Math.min(window.innerHeight - 160, mouseY + 18);
          t.style.left = `${Math.max(8, left)}px`;
          t.style.top = `${Math.max(8, top)}px`;
        }
      });
    }
  }

  function updateFloatingCursor() {
    ensureOverlays();
    const curEl = document.getElementById("voxel-floating-cursor");
    if (!curEl) return;
    if (!activePanel || !local?.cursor) {
      curEl.style.display = "none";
      return;
    }
    const def = ITEMS[local.cursor.item];
    curEl.style.display = "flex";
    curEl.style.left = `${mouseX + 6}px`;
    curEl.style.top = `${mouseY + 6}px`;
    curEl.innerHTML = `<span class="mc-slot-ico">${def?.icon || "📦"}</span>` +
      (local.cursor.count > 1 ? `<span class="mc-slot-cnt">${local.cursor.count}</span>` : "");
  }

  function hideTooltip() {
    const t = document.getElementById("voxel-mc-tooltip");
    if (t) t.style.display = "none";
  }

  function showSlotTooltip(slot) {
    ensureOverlays();
    const t = document.getElementById("voxel-mc-tooltip");
    if (!t || !slot || !ITEMS[slot.item]) { hideTooltip(); return; }
    const def = ITEMS[slot.item];
    const rarityCls = def.tier3 ? "r-leg" : (def.tier2 ? "r-epic" : (def.rarity === "rare" ? "r-rare" : "r-com"));
    const lines = [];
    if (slot.enchants) {
      for (const [eid, lv] of Object.entries(slot.enchants)) {
        lines.push(`<div class="mc-tip-enc">✦ ${ENCHANTS[eid]?.name || eid} ${["", "I", "II", "III"][lv] || lv}</div>`);
      }
    }
    if (def.damage) lines.push(`<div class="mc-tip-stat">⚔️ 近战攻击力：+${def.damage}</div>`);
    if (def.bowDamage) lines.push(`<div class="mc-tip-stat">🏹 弓箭伤害：+${def.bowDamage}</div>`);
    if (def.lifesteal) lines.push(`<div class="mc-tip-stat">🩸 命中吸血：+${def.lifesteal} HP</div>`);
    if (def.mineSpeed) lines.push(`<div class="mc-tip-stat">⛏️ 挖掘效率：${def.mineSpeed}x（等级 ${def.tier}）</div>`);
    if (def.armorPoints) lines.push(`<div class="mc-tip-stat">🛡️ 护甲值：+${def.armorPoints}</div>`);
    if (def.bonusHp) lines.push(`<div class="mc-tip-stat">❤️ 额外生命：+${def.bonusHp} 最大HP</div>`);
    if (def.speedBonus) lines.push(`<div class="mc-tip-stat">💨 移速加成：+${Math.round(def.speedBonus * 100)}%</div>`);
    if (def.blockRatio) lines.push(`<div class="mc-tip-stat">🔰 举盾减伤：${Math.round(def.blockRatio * 100)}%</div>`);
    if (def.foodHunger) lines.push(`<div class="mc-tip-stat">🍖 恢复：+${def.foodHunger} 饱食 / +${def.foodHp} 生命</div>`);
    if (def.maxDurability) lines.push(`<div class="mc-tip-dur">耐久度：${slot.durability || def.maxDurability} / ${def.maxDurability}</div>`);
    if (def.desc) lines.push(`<div class="mc-tip-desc">${def.desc}</div>`);

    t.innerHTML = `<div class="mc-tip-name ${rarityCls}">${def.icon || ""} ${def.name}</div>${lines.join("")}`;
    t.style.display = "block";
    t.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, mouseX + 18))}px`;
    t.style.top = `${Math.max(8, Math.min(window.innerHeight - 160, mouseY + 18))}px`;
  }

  function init(ctx) {
    local = ctx.local;
    sendVoxel = ctx.sendVoxel;
    onPanelToggle = ctx.onPanelToggle || (() => {});
    ensureOverlays();
  }

  function isOpen() { return Boolean(activePanel); }

  function open(panel) {
    activePanel = panel || "inventory";
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (_) {} }
    if (activePanel === "inventory") sendVoxel("voxel_open_inventory", {});
    render();
    onPanelToggle();
  }

  function close(silent = false) {
    if (!activePanel) return;
    if (!silent) sendVoxel("voxel_close_ui", {});
    activePanel = null;
    activeChest = null;
    activeFurnace = null;
    hideTooltip();
    updateFloatingCursor();
    const modal = document.getElementById("voxel-panel-modal");
    if (modal) modal.style.display = "none";
    onPanelToggle();
  }

  function openChest(key, slots) { activeChest = { key, slots }; open("chest"); }
  function openFurnace(key, furnace) { activeFurnace = { key, furnace }; open("furnace"); }
  function syncFurnace(key, furnace) {
    if (activePanel === "furnace" && activeFurnace && activeFurnace.key === key) {
      activeFurnace.furnace = furnace;
      render();
    }
  }

  function countTotalAvailable(itemId) {
    let n = 0;
    for (const s of local.inventory || []) if (s && s.item === itemId) n += s.count;
    for (const s of local.craftGrid || []) if (s && s.item === itemId) n += s.count;
    if (local.cursor && local.cursor.item === itemId) n += local.cursor.count;
    return n;
  }

  function renderSlotHtml(slot, zone, index, extraClass = "", label = "", containerKey = "") {
    const def = slot ? ITEMS[slot.item] : null;
    const hasEnc = Boolean(slot?.enchants && Object.keys(slot.enchants).length > 0);
    const tierCls = def?.tier3 ? "is-tier3" : (def?.tier2 ? "is-tier2" : "");
    const encCls = hasEnc ? "is-enchanted" : "";
    const durPct = (slot?.durability && def?.maxDurability)
      ? Math.max(0, Math.min(100, Math.round((slot.durability / def.maxDurability) * 100)))
      : -1;
    return `<div class="mc-slot ${tierCls} ${encCls} ${extraClass}" data-zone="${zone}" data-idx="${index}" data-ckey="${containerKey}">
      ${label ? `<span class="mc-slot-tag">${label}</span>` : ""}
      ${def ? `<span class="mc-slot-ico">${def.icon || "📦"}</span><span class="mc-slot-nm">${def.name.replace(/【[二三]阶】/g, "")}</span>` : ""}
      ${slot && slot.count > 1 ? `<span class="mc-slot-cnt">${slot.count}</span>` : ""}
      ${hasEnc ? `<span class="mc-slot-enc">✦</span>` : ""}
      ${durPct >= 0 && durPct < 100 ? `<div class="mc-dur-bar"><div style="width:${durPct}%"></div></div>` : ""}
    </div>`;
  }

  function lookupSlotByZone(zone, index, key) {
    if (zone === "inv") return local.inventory[Number(index)];
    if (zone === "armor") return local.armor[String(index)];
    if (zone === "craft") return local.craftGrid[Number(index)];
    if (zone === "chest" && activeChest) return activeChest.slots[Number(index)];
    if (zone === "furnace" && activeFurnace) return activeFurnace.furnace?.[String(index)];
    return null;
  }

  function bindAllSlotEvents(container, customClick = null) {
    container.querySelectorAll(".mc-slot[data-zone]").forEach((el) => {
      const zone = el.dataset.zone;
      const idx = zone === "armor" || zone === "furnace" ? el.dataset.idx : Number(el.dataset.idx);
      const ckey = el.dataset.ckey || "";

      el.addEventListener("mouseenter", () => showSlotTooltip(lookupSlotByZone(zone, idx, ckey)));
      el.addEventListener("mouseleave", hideTooltip);

      el.addEventListener("mousedown", (e) => {
        if (e.button !== 0 && e.button !== 2) return;
        e.preventDefault();
        if (customClick && customClick(zone, idx, e)) return;
        sendVoxel("voxel_slot_click", {
          zone,
          index: idx,
          button: e.button === 2 ? "right" : "left",
          shift: Boolean(e.shiftKey),
          key: ckey || (activeChest?.key || activeFurnace?.key || "")
        });
      });
      el.addEventListener("contextmenu", (e) => e.preventDefault());
    });
  }

  function renderInventoryGridHtml(containerKey = "") {
    let html = `<div class="mc-inv-section">
      <div class="mc-inv-hint">MC 原版操作：左键拿起/放下/交换 · 右键拆半或单放 1 个 · Shift+左键快速转移/穿戴</div>
      <div class="mc-grid-9">`;
    for (let i = 9; i < 36; i++) html += renderSlotHtml(local.inventory[i], "inv", i, "", "", containerKey);
    html += `</div><div class="mc-grid-9 mc-hotbar-row">`;
    for (let i = 0; i < 9; i++) html += renderSlotHtml(local.inventory[i], "inv", i, "is-hb", `${i + 1}`, containerKey);
    html += `</div></div>`;
    return html;
  }

  function renderRecipeBookHtml(gridSize) {
    const tabs = [
      { id: "all", label: "全部" },
      { id: "basic", label: "建筑" },
      { id: "tools", label: "工具弓盾" },
      { id: "armor", label: "一阶甲" },
      { id: "boss", label: "Boss卷轴" },
      { id: "tier2", label: "二阶神装" },
      { id: "tier3", label: "三阶创世" }
    ];
    const list = CRAFTING_RECIPES.filter((r) => {
      if (gridSize === 2 && !getRecipeDimensions(r).fits2x2) return false;
      if (recipeBookTab !== "all" && r.tab !== recipeBookTab) return false;
      return true;
    });

    let html = `<div class="mc-recipe-book">
      <div class="mc-rb-head">📗 配方书（点击自动搬材料入格，Shift 多份）</div>
      <div class="mc-rb-tabs">` +
      tabs.map((t) => `<button type="button" class="mc-rb-tab ${recipeBookTab === t.id ? "is-active" : ""}" data-rbtab="${t.id}">${t.label}</button>`).join("") +
      `</div><div class="mc-rb-list">`;

    for (const r of list) {
      const def = ITEMS[r.out.item];
      const reqs = getRecipeFlatRequirements(r);
      const can = reqs.every((q) => countTotalAvailable(q.item) >= q.count);
      const reqTip = reqs.map((q) => `${ITEMS[q.item]?.name || q.item}×${q.count}`).join(" + ");
      html += `<button type="button" class="mc-rb-item ${can ? "can-craft" : "miss-mat"} ${def?.tier3 ? "is-tier3" : (def?.tier2 ? "is-tier2" : "")}" data-fill-recipe="${r.id}" title="${def?.name} = ${reqTip}">
        <span class="mc-rb-ico">${def?.icon || "📦"}</span>
        <span class="mc-rb-name">${def?.name || r.out.item}</span>
      </button>`;
    }
    html += `</div></div>`;
    return html;
  }

  function renderRealCraftingAreaHtml(gridSize) {
    const grid = local.craftGrid || [];
    const itemIds = [];
    for (let i = 0; i < gridSize * gridSize; i++) itemIds.push(grid[i]?.item || null);
    const matched = matchCraftingGrid(itemIds, gridSize);
    const outDef = matched ? ITEMS[matched.out.item] : null;

    let html = `<div class="mc-craft-area">
      <div class="mc-craft-title">${gridSize === 2 ? "2×2 随身合成（放原木→木板→工作台，关闭自动退回材料）" : "3×3 工作台合成（支持左键整堆 / 右键放 1 个 / 镜像摆放）"}</div>
      <div class="mc-craft-row">
        <div class="mc-craft-grid size-${gridSize}">`;
    for (let i = 0; i < gridSize * gridSize; i++) {
      html += renderSlotHtml(grid[i], "craft", i, "mc-cslot");
    }
    html += `</div><div class="mc-arrow">➜</div>
      <button type="button" class="mc-slot mc-out-slot ${outDef ? "has-out" : ""}" id="mc-craft-out-btn" ${outDef ? "" : "disabled"} title="${outDef ? `左键拿 1 份，Shift+左键全部合成入包` : "摆放材料以合成"}">
        ${outDef ? `<span class="mc-slot-ico">${outDef.icon}</span><span class="mc-slot-nm">${outDef.name.replace(/【[二三]阶】/g, "")}</span><span class="mc-slot-cnt">×${matched.out.count}</span>` : `<span class="mc-slot-tag">成品</span>`}
      </button>
      </div></div>`;
    return html;
  }

  function bindCraftControls(container) {
    container.querySelectorAll("[data-rbtab]").forEach((b) => {
      b.onclick = () => { recipeBookTab = b.dataset.rbtab; render(); };
    });
    container.querySelectorAll("[data-fill-recipe]").forEach((b) => {
      b.onclick = (e) => {
        sendVoxel("voxel_recipe_fill", { recipeId: b.dataset.fillRecipe, shift: Boolean(e.shiftKey) });
      };
    });
    const outBtn = container.querySelector("#mc-craft-out-btn");
    if (outBtn) {
      outBtn.onclick = (e) => {
        sendVoxel("voxel_craft_take", { shift: Boolean(e.shiftKey) });
      };
    }
  }

  function renderGuideHtml() {
    const bosses = ["boss_skeleton_king", "boss_twilight_golem", "boss_desert_pharaoh", "boss_frost_behemoth"];
    const bossCards = bosses.map((id) => {
      const b = MOB_TYPES[id];
      const drops = (b.bossDrops || []).map((d) => `${ITEMS[d.item]?.icon || ""}${ITEMS[d.item]?.name}×${d.count}`).join(" · ");
      const biomeLabel = { 0: "青翠平原 / 轮换", 1: "橡木森林 / 轮换", 2: "炽热沙漠", 3: "凛冬雪山" }[b.biome] || "主世界";
      return `<div class="mc-guide-boss">
        <div class="mc-gb-head"><strong style="color:${b.accent}">👑 ${b.name}</strong><span>HP ${b.maxHp} · ${biomeLabel}</span></div>
        <div class="mc-gb-sub">招牌技能：${b.skillName}（地面红圈预警 1.3s，可走位或按 F 举盾格挡；50% 血量二阶段狂暴）</div>
        <div class="mc-gb-drop">全员参与(伤害≥10)保底掉落：${drops}（MVP 额外 +1 核心）</div>
      </div>`;
    }).join("");

    return `<div class="mc-guide-wrap">
      <div class="mc-guide-steps">
        <h4>🏰 星辉主城安全区导览（无怪物 · 禁破坏放置）</h4>
        <ol>
          <li><strong>中央星辉广场 & 喷泉</strong>：正中心地标，按 <code>H</code> 可随时回城（60 秒冷却）。</li>
          <li><strong>西北 · 工匠锻造坊</strong>（2 工作台 + 3 熔炉） · <strong>东北 · 秘法附魔殿</strong>（附魔台） · <strong>西南 · 冒险者驿站</strong>（公共补给箱 + 重生床） · <strong>东南 · 暗夜召唤圣坛</strong>（暗夜祭坛，召唤的 Boss 将降临在东门外野外战场！）。</li>
          <li><strong>出城探险与矿洞掘金</strong>：从四座宏伟拱门城门走入 2048×2048 主世界，寻找天然矿洞与<strong>沙漠金字塔、雪山冰塔、森林猎人木屋</strong>三大秘宝遗迹！</li>
          <li><strong>讨伐四大世界 Boss → 二阶流派套 & 三阶创世神装</strong>：夜晚降临或手持<strong>Boss 召唤卷轴</strong>右键暗夜祭坛，全班合力击败 4 大 Boss，锻造战士暮色套 / 游侠逐风套 / 矿工泰坦套，最终打造<strong>【三阶】星陨圣剑 & 星陨创世神甲</strong>！</li>
        </ol>
      </div>
      <h4>👑 奶块风四大世界 Boss 图鉴</h4>
      <div class="mc-guide-boss-grid">${bossCards}</div>
    </div>`;
  }

  function render() {
    const modal = document.getElementById("voxel-panel-modal");
    const body = document.getElementById("voxel-panel-body");
    const title = document.getElementById("voxel-panel-title");
    if (!modal || !body || !title || !local) return;

    if (!activePanel) { modal.style.display = "none"; hideTooltip(); updateFloatingCursor(); return; }
    modal.style.display = "flex";
    updateFloatingCursor();

    // 点击弹窗黑色外框把手中物品扔在地上
    modal.onmousedown = (e) => {
      if (e.target === modal && local.cursor) {
        sendVoxel("voxel_drop_item", { fromCursor: true });
      }
    };

    if (activePanel === "guide") {
      title.textContent = "📖 冒险指南 & 四大世界 Boss 图鉴 (B)";
      body.innerHTML = renderGuideHtml();
      return;
    }

    if (activePanel === "inventory") {
      title.textContent = "🎒 背包、装备与 2×2 随身合成（死亡保留物品栏）";
      const armorSlots = [
        { key: "helmet", label: "头盔" },
        { key: "chestplate", label: "胸甲" },
        { key: "leggings", label: "护腿" },
        { key: "boots", label: "靴子" },
        { key: "offhand", label: "副手盾" }
      ];
      let armorHtml = `<div class="mc-armor-grid">`;
      for (const a of armorSlots) {
        armorHtml += renderSlotHtml(local.armor[a.key], "armor", a.key, "mc-armor-slot", a.label);
      }
      armorHtml += `</div>`;

      body.innerHTML = `<div class="mc-layout-two">
        ${renderRecipeBookHtml(2)}
        <div class="mc-main-col">
          <div class="mc-top-split">
            ${armorHtml}
            ${renderRealCraftingAreaHtml(2)}
          </div>
          ${renderInventoryGridHtml()}
        </div>
      </div>`;
      bindCraftControls(body);
      bindAllSlotEvents(body);
      return;
    }

    if (activePanel === "craft3") {
      title.textContent = "🛠️ 3×3 工作台（原版摆格合成 & 配方书一键填入）";
      body.innerHTML = `<div class="mc-layout-two">
        ${renderRecipeBookHtml(3)}
        <div class="mc-main-col">
          ${renderRealCraftingAreaHtml(3)}
          ${renderInventoryGridHtml()}
        </div>
      </div>`;
      bindCraftControls(body);
      bindAllSlotEvents(body);
      return;
    }

    if (activePanel === "furnace" && activeFurnace) {
      title.textContent = "🔥 熔炉（后台持续烧制 · 拖放或 Shift+左键放入原料与煤炭）";
      const f = activeFurnace.furnace || {};
      const burnPct = f.burnMaxMs > 0 ? Math.round((f.burnMs / f.burnMaxMs) * 100) : 0;
      const cookPct = f.cookMaxMs > 0 ? Math.round((f.cookMs / f.cookMaxMs) * 100) : 0;

      body.innerHTML = `<div class="mc-furnace-box">
        <div class="mc-furnace-left">
          ${renderSlotHtml(f.input, "furnace", "input", "mc-fslot", "原料", activeFurnace.key)}
          <div class="mc-fire-wrap">🔥 <div class="mc-prog-track"><div class="mc-prog-fill fire" style="width:${burnPct}%"></div></div></div>
          ${renderSlotHtml(f.fuel, "furnace", "fuel", "mc-fslot", "燃料", activeFurnace.key)}
        </div>
        <div class="mc-furnace-mid">
          <div class="mc-prog-track wide"><div class="mc-prog-fill cook" style="width:${cookPct}%"></div></div>
          <span>${cookPct}%</span>
        </div>
        ${renderSlotHtml(f.output, "furnace", "output", "mc-fslot", "成品", activeFurnace.key)}
      </div>${renderInventoryGridHtml(activeFurnace.key)}`;
      bindAllSlotEvents(body);
      return;
    }

    if (activePanel === "enchant") {
      title.textContent = `📖 附魔台（当前经验 Lv.${local.level || 0} · 青金石 ×${countTotalAvailable("lapis")}）`;
      const targetSlot = selectedEnchantSlot >= 0 ? local.inventory[selectedEnchantSlot] : null;
      const targetDef = targetSlot ? ITEMS[targetSlot.item] : null;

      let encOptions = `<div class="mc-enc-tip">点击下方背包中一件武器、工具、弓或防具即可查看附魔选项</div>`;
      if (targetSlot && targetDef) {
        const eligible = Object.values(ENCHANTS).filter((e) => e.targets.includes(targetDef.toolType) || e.targets.includes(targetDef.category));
        if (eligible.length === 0) {
          encOptions = `<div class="mc-enc-tip">${targetDef.name} 无法附魔，请选择剑 / 镐 / 斧 / 铲 / 弓 / 防具</div>`;
        } else {
          encOptions = `<div class="mc-enc-selected">待附魔装备：<strong>${targetDef.icon} ${targetDef.name}</strong></div><div class="mc-enc-list">` +
            eligible.map((e) => {
              const cur = Number(targetSlot.enchants?.[e.id]) || 0;
              const maxed = cur >= e.maxLevel;
              const costLv = cur === 0 ? 1 : (cur === 1 ? 3 : 5);
              const costLapis = cur + 1;
              return `<button type="button" class="mc-enc-btn" data-enc-id="${e.id}" ${maxed ? "disabled" : ""}>
                <strong>${e.name} ${maxed ? "MAX" : `→ Lv.${cur + 1}`}</strong>
                <span>${e.desc}</span>
                <em>消耗 Lv.${costLv} + 青金石×${costLapis}</em>
              </button>`;
            }).join("") + `</div>`;
        }
      }
      body.innerHTML = `<div class="mc-enchant-box">${encOptions}</div>${renderInventoryGridHtml()}`;
      body.querySelectorAll("[data-enc-id]").forEach((b) => {
        b.onclick = () => sendVoxel("voxel_enchant", { slotIndex: selectedEnchantSlot, enchantId: b.dataset.encId });
      });
      bindAllSlotEvents(body, (zone, idx) => {
        if (zone === "inv" && local.inventory[idx]) {
          selectedEnchantSlot = idx;
          render();
          return true;
        }
        return false;
      });
      return;
    }

    if (activePanel === "chest" && activeChest) {
      title.textContent = "🧰 共享储物箱（支持左键拿放 / 右键拆半 / Shift 快速存取）";
      let chestGrid = `<div class="mc-grid-9">`;
      for (let i = 0; i < activeChest.slots.length; i++) {
        chestGrid += renderSlotHtml(activeChest.slots[i], "chest", i, "", "", activeChest.key);
      }
      chestGrid += `</div>`;
      body.innerHTML = `<div class="mc-chest-wrap"><h4>储物箱</h4>${chestGrid}<h4>我的背包</h4>${renderInventoryGridHtml(activeChest.key)}</div>`;
      bindAllSlotEvents(body);
    }
  }

  window.VoxelUI = {
    init,
    isOpen,
    open,
    close,
    openChest,
    openFurnace,
    syncFurnace,
    refresh: () => { if (activePanel) render(); else updateFloatingCursor(); }
  };
})();
