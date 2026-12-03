/**
 * ============================================================================
 * 🎒 方块世界 · MC 原版背包 / 2×2 & 3×3 工作台 / 绿色配方书 / 真实熔炉 / 附魔台 UI (voxel-ui.js)
 * ============================================================================
 */
(function () {
  "use strict";

  const S = window.VOXEL_SHARED;
  if (!S) return;

  const {
    ITEMS,
    ENCHANTS,
    SMELT_RECIPES,
    FUEL_BURN_MS,
    CRAFTING_RECIPES,
    matchCraftingGrid,
    recipeToGridLayout,
    getRecipeDimensions,
    getRecipeFlatRequirements
  } = S;

  let local = null;
  let sendVoxel = () => {};
  let onPanelToggle = () => {};

  let activePanel = null; // null | 'inventory' | 'craft3' | 'furnace' | 'enchant' | 'chest'
  let selectedInvSlot = -1; // 用于左键拿放/交换/右键单放
  let craftGrid2 = new Array(4).fill(null);
  let craftGrid3 = new Array(9).fill(null);
  let recipeBookTab = "all";
  let activeChest = null;
  let activeFurnace = null; // { key, furnace }
  let selectedEnchantSlot = -1;

  function init(ctx) {
    local = ctx.local;
    sendVoxel = ctx.sendVoxel;
    onPanelToggle = ctx.onPanelToggle || (() => {});
  }

  function isOpen() {
    return Boolean(activePanel);
  }

  function open(panel) {
    activePanel = panel || "inventory";
    selectedInvSlot = -1;
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    render();
    onPanelToggle();
  }

  function close(silent = false) {
    if (!activePanel) return;
    if (activePanel === "furnace" && !silent) sendVoxel("voxel_close_ui", {});
    activePanel = null;
    selectedInvSlot = -1;
    activeChest = null;
    activeFurnace = null;
    const modal = document.getElementById("voxel-panel-modal");
    if (modal) modal.style.display = "none";
    onPanelToggle();
  }

  function openChest(key, slots) {
    activeChest = { key, slots };
    open("chest");
  }

  function openFurnace(key, furnace) {
    activeFurnace = { key, furnace };
    open("furnace");
  }

  function syncFurnace(key, furnace) {
    if (activePanel === "furnace" && activeFurnace && activeFurnace.key === key) {
      activeFurnace.furnace = furnace;
      render();
    }
  }

  function countItem(itemId) {
    let n = 0;
    for (const s of local.inventory) if (s && s.item === itemId) n += s.count;
    return n;
  }

  function formatEnchants(slot) {
    if (!slot?.enchants) return "";
    return Object.entries(slot.enchants)
      .map(([eid, lv]) => `${ENCHANTS[eid]?.name || eid}${lv}`)
      .join(" ");
  }

  function renderSlotHtml(slot, idx, extraClass = "", label = "") {
    const def = slot ? ITEMS[slot.item] : null;
    const enc = formatEnchants(slot);
    const tierCls = def?.tier3 ? "is-tier3" : (def?.tier2 ? "is-tier2" : "");
    const selCls = idx === selectedInvSlot ? "is-picked" : "";
    const encCls = enc ? "is-enchanted" : "";
    const durPct = (slot?.durability && def?.maxDurability)
      ? Math.max(0, Math.min(100, Math.round((slot.durability / def.maxDurability) * 100)))
      : -1;
    return `<div class="mc-slot ${tierCls} ${selCls} ${encCls} ${extraClass}" data-inv-idx="${idx}" title="${def ? `${def.name}${enc ? ` [${enc}]` : ""}${def.desc ? `\n${def.desc}` : ""}` : "空槽位"}">
      ${label ? `<span class="mc-slot-tag">${label}</span>` : ""}
      ${def ? `<span class="mc-slot-ico">${def.icon || "📦"}</span><span class="mc-slot-nm">${def.name.replace(/【[二三]阶】/g, "")}</span>` : ""}
      ${slot && slot.count > 1 ? `<span class="mc-slot-cnt">${slot.count}</span>` : ""}
      ${enc ? `<span class="mc-slot-enc">✦</span>` : ""}
      ${durPct >= 0 && durPct < 100 ? `<div class="mc-dur-bar"><div style="width:${durPct}%"></div></div>` : ""}
    </div>`;
  }

  function renderInventoryGridHtml() {
    let html = `<div class="mc-inv-section">
      <div class="mc-inv-hint">操作：左键点选拿起/交换 · 右键拆半/单放 · Shift+左键快速转移/穿戴 · 选中后可点合成格摆放</div>
      <div class="mc-grid-9">`;
    for (let i = 9; i < 36; i++) html += renderSlotHtml(local.inventory[i], i);
    html += `</div><div class="mc-grid-9 mc-hotbar-row">`;
    for (let i = 0; i < 9; i++) html += renderSlotHtml(local.inventory[i], i, "is-hb", `${i + 1}`);
    html += `</div></div>`;
    return html;
  }

  function bindInventoryGridEvents(container, customClickHandler = null) {
    container.querySelectorAll("[data-inv-idx]").forEach((el) => {
      const idx = Number(el.dataset.invIdx);
      el.addEventListener("click", (e) => {
        if (customClickHandler && customClickHandler(idx, e)) return;
        if (e.shiftKey) {
          selectedInvSlot = -1;
          sendVoxel("voxel_inv_move", { action: "shift", from: idx });
          return;
        }
        if (selectedInvSlot === -1) {
          if (local.inventory[idx]) {
            selectedInvSlot = idx;
            render();
          }
        } else if (selectedInvSlot === idx) {
          selectedInvSlot = -1;
          render();
        } else {
          sendVoxel("voxel_inv_move", { action: "swap", from: selectedInvSlot, to: idx });
          selectedInvSlot = -1;
        }
      });
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        if (selectedInvSlot === -1) {
          if (local.inventory[idx] && local.inventory[idx].count > 1) {
            // 找一个空格拆半，若无则提示
            const empty = local.inventory.findIndex((s) => !s);
            if (empty !== -1) sendVoxel("voxel_inv_move", { action: "split", from: idx, to: empty });
          }
        } else if (selectedInvSlot !== idx) {
          sendVoxel("voxel_inv_move", { action: "one", from: selectedInvSlot, to: idx });
        }
      });
    });
  }

  // 绿色配方书渲染（支持一键填入 2x2 或 3x3 合成格）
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
      <div class="mc-rb-head">📗 配方书（点击自动摆入网格）</div>
      <div class="mc-rb-tabs">` +
      tabs.map((t) => `<button type="button" class="mc-rb-tab ${recipeBookTab === t.id ? "is-active" : ""}" data-rbtab="${t.id}">${t.label}</button>`).join("") +
      `</div><div class="mc-rb-list">`;

    for (const r of list) {
      const def = ITEMS[r.out.item];
      const reqs = getRecipeFlatRequirements(r);
      const can = reqs.every((q) => countItem(q.item) >= q.count);
      const reqTip = reqs.map((q) => `${ITEMS[q.item]?.name || q.item}×${q.count}`).join(" + ");
      html += `<button type="button" class="mc-rb-item ${can ? "can-craft" : "miss-mat"} ${def?.tier3 ? "is-tier3" : (def?.tier2 ? "is-tier2" : "")}" data-fill-recipe="${r.id}" title="${def?.name} (${reqTip})">
        <span class="mc-rb-ico">${def?.icon || "📦"}</span>
        <span class="mc-rb-name">${def?.name || r.out.item}</span>
      </button>`;
    }
    html += `</div></div>`;
    return html;
  }

  function renderCraftingAreaHtml(grid, gridSize) {
    const matched = matchCraftingGrid(grid, gridSize);
    const outDef = matched ? ITEMS[matched.out.item] : null;
    let html = `<div class="mc-craft-area">
      <div class="mc-craft-title">${gridSize === 2 ? "2×2 随身合成" : "3×3 工作台合成"}（点击背包物品再点网格摆放，右键清空）</div>
      <div class="mc-craft-row">
        <div class="mc-craft-grid size-${gridSize}">`;
    for (let i = 0; i < gridSize * gridSize; i++) {
      const it = grid[i];
      const def = it ? ITEMS[it] : null;
      html += `<div class="mc-slot mc-cslot" data-cidx="${i}" title="${def ? def.name : "空"}">
        ${def ? `<span class="mc-slot-ico">${def.icon}</span><span class="mc-slot-nm">${def.name.replace(/【[二三]阶】/g, "")}</span>` : ""}
      </div>`;
    }
    html += `</div><div class="mc-arrow">➜</div>
      <button type="button" class="mc-slot mc-out-slot ${outDef ? "has-out" : ""}" id="mc-craft-out-btn" ${outDef ? "" : "disabled"} title="${outDef ? `左键合成 1 次，Shift+左键批量合成` : "未匹配配方"}">
        ${outDef ? `<span class="mc-slot-ico">${outDef.icon}</span><span class="mc-slot-nm">${outDef.name.replace(/【[二三]阶】/g, "")}</span><span class="mc-slot-cnt">×${matched.out.count}</span>` : `<span class="mc-slot-tag">成品</span>`}
      </button>
      <button type="button" class="voxel-mini-btn" id="mc-craft-clear-btn">清空</button>
      </div></div>`;
    return html;
  }

  function bindCraftingEvents(container, grid, gridSize) {
    container.querySelectorAll("[data-rbtab]").forEach((b) => {
      b.onclick = () => { recipeBookTab = b.dataset.rbtab; render(); };
    });
    container.querySelectorAll("[data-fill-recipe]").forEach((b) => {
      b.onclick = () => {
        const rec = CRAFTING_RECIPES.find((r) => r.id === b.dataset.fillRecipe);
        const layout = recipeToGridLayout(rec, gridSize);
        if (!layout) return;
        for (let i = 0; i < gridSize * gridSize; i++) grid[i] = layout[i];
        render();
      };
    });
    container.querySelectorAll("[data-cidx]").forEach((el) => {
      const ci = Number(el.dataset.cidx);
      el.onclick = () => {
        if (selectedInvSlot >= 0 && local.inventory[selectedInvSlot]) {
          grid[ci] = local.inventory[selectedInvSlot].item;
          render();
        } else if (grid[ci]) {
          grid[ci] = null;
          render();
        }
      };
      el.oncontextmenu = (e) => {
        e.preventDefault();
        grid[ci] = null;
        render();
      };
    });
    const outBtn = container.querySelector("#mc-craft-out-btn");
    if (outBtn) {
      outBtn.onclick = (e) => {
        sendVoxel("voxel_craft_grid", { gridSize, grid: grid.slice(), times: e.shiftKey ? 8 : 1 });
      };
    }
    const clrBtn = container.querySelector("#mc-craft-clear-btn");
    if (clrBtn) clrBtn.onclick = () => { grid.fill(null); render(); };
  }

  function render() {
    const modal = document.getElementById("voxel-panel-modal");
    const body = document.getElementById("voxel-panel-body");
    const title = document.getElementById("voxel-panel-title");
    if (!modal || !body || !title || !local) return;

    if (!activePanel) { modal.style.display = "none"; return; }
    modal.style.display = "flex";

    // 1. 背包 + 防具 + 副手盾牌 + 2×2 随身合成 + 绿色配方书
    if (activePanel === "inventory") {
      title.textContent = "🎒 背包、装备与 2×2 随身合成（死亡保留物品栏）";
      const armorSlots = [
        { key: "helmet", label: "头盔" },
        { key: "chestplate", label: "胸甲" },
        { key: "leggings", label: "护腿" },
        { key: "boots", label: "靴子" },
        { key: "offhand", label: "副手盾牌" }
      ];
      let armorHtml = `<div class="mc-armor-col">`;
      for (const a of armorSlots) {
        const piece = local.armor[a.key];
        const def = piece ? ITEMS[piece.item] : null;
        armorHtml += `<div class="mc-armor-row ${def?.tier3 ? "is-tier3" : (def?.tier2 ? "is-tier2" : "")}" data-unequip="${a.key}" title="${def ? `${def.name}（点击卸下）` : a.label}">
          <span class="mc-slot-tag">${a.label}</span>
          <span>${def ? `${def.icon} ${def.name}` : "空"}</span>
        </div>`;
      }
      armorHtml += `</div>`;

      body.innerHTML = `<div class="mc-layout-two">
        ${renderRecipeBookHtml(2)}
        <div class="mc-main-col">
          <div class="mc-top-split">
            ${armorHtml}
            ${renderCraftingAreaHtml(craftGrid2, 2)}
          </div>
          ${renderInventoryGridHtml()}
        </div>
      </div>`;

      body.querySelectorAll("[data-unequip]").forEach((el) => {
        el.onclick = () => {
          const slotKey = el.dataset.unequip;
          if (selectedInvSlot >= 0 && local.inventory[selectedInvSlot]) {
            sendVoxel("voxel_equip", { slotIndex: selectedInvSlot });
            selectedInvSlot = -1;
          } else if (local.armor[slotKey]) {
            sendVoxel("voxel_unequip", { armorSlot: slotKey });
          }
        };
      });
      bindCraftingEvents(body, craftGrid2, 2);
      bindInventoryGridEvents(body);
      return;
    }

    // 2. 3×3 标准工作台 + 绿色配方书
    if (activePanel === "craft3") {
      title.textContent = "🛠️ 3×3 工作台（支持原版手摆 & 配方书一键填入）";
      body.innerHTML = `<div class="mc-layout-two">
        ${renderRecipeBookHtml(3)}
        <div class="mc-main-col">
          ${renderCraftingAreaHtml(craftGrid3, 3)}
          ${renderInventoryGridHtml()}
        </div>
      </div>`;
      bindCraftingEvents(body, craftGrid3, 3);
      bindInventoryGridEvents(body);
      return;
    }

    // 3. 真实燃烧进度熔炉
    if (activePanel === "furnace" && activeFurnace) {
      title.textContent = "🔥 熔炉（后台持续烧制 · 点击背包矿石/肉/煤炭一键填入）";
      const f = activeFurnace.furnace || {};
      const burnPct = f.burnMaxMs > 0 ? Math.round((f.burnMs / f.burnMaxMs) * 100) : 0;
      const cookPct = f.cookMaxMs > 0 ? Math.round((f.cookMs / f.cookMaxMs) * 100) : 0;

      const slotBox = (slot, id, label) => {
        const def = slot ? ITEMS[slot.item] : null;
        return `<button type="button" class="mc-slot mc-fslot" id="${id}">
          <span class="mc-slot-tag">${label}</span>
          ${def ? `<span class="mc-slot-ico">${def.icon}</span><span class="mc-slot-nm">${def.name}</span><span class="mc-slot-cnt">${slot.count}</span>` : ""}
        </button>`;
      };

      body.innerHTML = `<div class="mc-furnace-box">
        <div class="mc-furnace-left">
          ${slotBox(f.input, "mc-f-input", "原料")}
          <div class="mc-fire-wrap">🔥 <div class="mc-prog-track"><div class="mc-prog-fill fire" style="width:${burnPct}%"></div></div></div>
          ${slotBox(f.fuel, "mc-f-fuel", "燃料")}
        </div>
        <div class="mc-furnace-mid">
          <div class="mc-prog-track wide"><div class="mc-prog-fill cook" style="width:${cookPct}%"></div></div>
          <span>${cookPct}%</span>
        </div>
        ${slotBox(f.output, "mc-f-output", "成品(点击领取)")}
      </div>${renderInventoryGridHtml()}`;

      body.querySelector("#mc-f-input").onclick = () => sendVoxel("voxel_furnace_op", { key: activeFurnace.key, action: "take_input" });
      body.querySelector("#mc-f-fuel").onclick = () => sendVoxel("voxel_furnace_op", { key: activeFurnace.key, action: "take_fuel" });
      body.querySelector("#mc-f-output").onclick = () => sendVoxel("voxel_furnace_op", { key: activeFurnace.key, action: "take_output" });

      bindInventoryGridEvents(body, (idx) => {
        const s = local.inventory[idx];
        if (!s) return false;
        if (SMELT_RECIPES[s.item]) {
          sendVoxel("voxel_furnace_op", { key: activeFurnace.key, action: "put_input", slotIndex: idx });
          return true;
        }
        if (FUEL_BURN_MS[s.item]) {
          sendVoxel("voxel_furnace_op", { key: activeFurnace.key, action: "put_fuel", slotIndex: idx });
          return true;
        }
        return false;
      });
      return;
    }

    // 4. 附魔台
    if (activePanel === "enchant") {
      title.textContent = `📖 附魔台（当前经验 Lv.${local.level || 0} · 青金石 ×${countItem("lapis")}）`;
      const targetSlot = selectedEnchantSlot >= 0 ? local.inventory[selectedEnchantSlot] : null;
      const targetDef = targetSlot ? ITEMS[targetSlot.item] : null;

      let encOptions = `<div class="mc-enc-tip">请先在下方背包中点击一件武器、工具或防具</div>`;
      if (targetSlot && targetDef) {
        const eligible = Object.values(ENCHANTS).filter((e) => e.targets.includes(targetDef.toolType) || e.targets.includes(targetDef.category));
        if (eligible.length === 0) {
          encOptions = `<div class="mc-enc-tip">${targetDef.name} 无法附魔，请选择剑/镐/斧/弓/防具</div>`;
        } else {
          encOptions = `<div class="mc-enc-selected">待附魔装备：<strong>${targetDef.icon} ${targetDef.name}</strong> ${formatEnchants(targetSlot) ? `[${formatEnchants(targetSlot)}]` : ""}</div><div class="mc-enc-list">` +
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
      bindInventoryGridEvents(body, (idx) => {
        if (local.inventory[idx]) {
          selectedEnchantSlot = idx;
          selectedInvSlot = idx;
          render();
          return true;
        }
        return false;
      });
      return;
    }

    // 5. 共享储物箱
    if (activePanel === "chest" && activeChest) {
      title.textContent = "🧰 共享储物箱（点击箱格取出 · 点击背包格存入）";
      let chestGrid = `<div class="mc-grid-9">`;
      for (let i = 0; i < activeChest.slots.length; i++) {
        const s = activeChest.slots[i];
        const def = s ? ITEMS[s.item] : null;
        chestGrid += `<div class="mc-slot" data-cwithdraw="${i}">
          ${def ? `<span class="mc-slot-ico">${def.icon}</span><span class="mc-slot-nm">${def.name.replace(/【[二三]阶】/g, "")}</span>` : ""}
          ${s && s.count > 1 ? `<span class="mc-slot-cnt">${s.count}</span>` : ""}
        </div>`;
      }
      chestGrid += `</div>`;
      body.innerHTML = `<div class="mc-chest-wrap"><h4>储物箱</h4>${chestGrid}<h4>我的背包</h4>${renderInventoryGridHtml()}</div>`;
      body.querySelectorAll("[data-cwithdraw]").forEach((el) => {
        el.onclick = () => sendVoxel("voxel_chest_op", { key: activeChest.key, action: "withdraw", index: Number(el.dataset.cwithdraw) });
      });
      bindInventoryGridEvents(body, (idx) => {
        if (local.inventory[idx]) {
          sendVoxel("voxel_chest_op", { key: activeChest.key, action: "deposit", index: idx });
          return true;
        }
        return false;
      });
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
    refresh: () => { if (activePanel) render(); }
  };
})();
