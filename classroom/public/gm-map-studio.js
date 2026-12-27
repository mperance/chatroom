/* ==========================================================================
 * 混乱大枪战 · 学生自制地图工坊 & 班级地图库 (gm-map-studio.js)
 * - 15 套场景背景（10 张 AI 像素风 16:9 全景图 + 5 套经典主题）
 * - 12 种平台积木材质（支持自由开关可破坏/滑冰/血量）
 * - 弹跳板 / 移动渡船 / 大摆锤 / 轨道巨锯 / 液压冲压锤 / 熔岩喷泉 / 旋转死光炮
 * - 星门传送门 + 反重力上升风道 + 4 套 pixelfx 动态像素装饰
 * - 零服务器负担单人试玩 + AI 规范提示词/JSON 一键导入导出 + 班级共享图库 & 老师精选管理
 * ========================================================================== */

(() => {
  "use strict";

  const Shared = window.GunMayhemShared;
  if (!Shared) return;

  const {
    WORLD,
    MAPS,
    MAP_ORDER,
    MAP_BACKGROUNDS,
    PLATFORM_STYLES,
    PLATFORM_STYLE_BY_ID,
    MAP_PROP_DEFS,
    MAP_TEMPLATES,
    CUSTOM_MAP_LIMITS,
    clamp,
    sanitizeCustomMap,
    buildAiMapPrompt,
    computeMapContraptions
  } = Shared;

  const DRAFT_STORAGE_KEY = "chat_gm_map_draft_v1";

  const TOOL_GROUPS = [
    {
      title: "基础操作",
      items: [
        { id: "select",   label: "选择/移动", badge: "🖱️", tip: "点击选中物体拖动移动，拖右侧手柄改宽，按 Delete 删除" },
        { id: "platform", label: "拖拽画平台", badge: "🧱", tip: "在画布上按住横向拖拽画出平台，或单击放标准台" },
        { id: "spawn",    label: "出生点",    badge: "📍", tip: "点击放置角色出生点（建议在平台上方约 80px）" },
        { id: "crate",    label: "空投落点",  badge: "📦", tip: "点击放置武器空投箱降落位置（建议点在平台顶面）" }
      ]
    },
    {
      title: "互动机关",
      items: [
        { id: "bouncePad",     label: "弹跳板",    badge: "🟠", tip: "踩上高高弹起并恢复二段跳" },
        { id: "portal",        label: "星门传送门", badge: "🌀", tip: "放 2 个及以上传送门即可互相瞬间穿越！" },
        { id: "updraft",       label: "反重力风道", badge: "💨", tip: "持续托举角色垂直上升并刷新二段跳" },
        { id: "moving_plat",   label: "移动渡船",  badge: "🚤", tip: "往返穿梭平台（选中后可拖青色终点调路线）" },
        { id: "pendulum",      label: "巨型摆锤",  badge: "⛓️", tip: "开局 10s 后解锁的高空大摆锤" },
        { id: "sawblade",      label: "轨道巨锯",  badge: "🪚", tip: "开局 10s 后沿轨道巡航（可拖终点调轨长）" },
        { id: "crusher",       label: "液压冲压锤", badge: "🔨", tip: "周期性预警重砸下方区域" },
        { id: "geyser",        label: "熔岩喷泉",  badge: "🌋", tip: "从深渊向上周期性喷发火柱" },
        { id: "laser_spinner", label: "旋转死光炮", badge: "⚡", tip: "360° 旋转双面激光炮台" }
      ]
    },
    {
      title: "像素装饰",
      items: [
        { id: "prop_torch",    label: "火焰火把",  badge: "🔥", tip: "动态像素火焰火把装饰" },
        { id: "prop_crystal",  label: "悬浮冰晶",  badge: "💎", tip: "旋转发光魔导水晶装饰" },
        { id: "prop_hologram", label: "全息投影",  badge: "📡", tip: "赛博霓虹全息棱镜装饰" },
        { id: "prop_rune",     label: "琥珀符文",  badge: "✨", tip: "悬浮古代符文石装饰" }
      ]
    }
  ];

  const ui = {
    // Class Map Gallery Modal
    galleryModal: document.getElementById("gm-gallery-modal"),
    galleryClose: document.getElementById("gm-gallery-close"),
    galleryNewBtn: document.getElementById("gm-gallery-new-btn"),
    galleryRefreshBtn: document.getElementById("gm-gallery-refresh-btn"),
    galleryOfficialGrid: document.getElementById("gm-gallery-official-grid"),
    galleryClassGrid: document.getElementById("gm-gallery-class-grid"),
    galleryClassCount: document.getElementById("gm-gallery-class-count"),

    // Visual Map Studio Modal
    studioModal: document.getElementById("gm-studio-modal"),
    studioClose: document.getElementById("gm-studio-close"),
    studioName: document.getElementById("gm-studio-name"),
    studioIcon: document.getElementById("gm-studio-icon"),
    studioDesc: document.getElementById("gm-studio-desc"),
    studioTemplateSelect: document.getElementById("gm-studio-template"),
    studioGridBtn: document.getElementById("gm-studio-grid-btn"),
    studioUndoBtn: document.getElementById("gm-studio-undo-btn"),
    studioAutoSpawnBtn: document.getElementById("gm-studio-autospawn-btn"),
    studioAiBtn: document.getElementById("gm-studio-ai-btn"),
    studioTestBtn: document.getElementById("gm-studio-test-btn"),
    studioPublishBtn: document.getElementById("gm-studio-publish-btn"),
    studioToolsWrap: document.getElementById("gm-studio-tools"),
    studioMaterialsWrap: document.getElementById("gm-studio-materials"),
    studioBgsWrap: document.getElementById("gm-studio-bgs"),
    studioCanvas: document.getElementById("gm-studio-canvas"),
    studioTip: document.getElementById("gm-studio-tip"),
    studioCounts: document.getElementById("gm-studio-counts"),
    studioInspector: document.getElementById("gm-studio-inspector"),

    // AI JSON Modal
    aiModal: document.getElementById("gm-ai-modal"),
    aiClose: document.getElementById("gm-ai-close"),
    aiCopyPromptBtn: document.getElementById("gm-ai-copy-prompt-btn"),
    aiExportBtn: document.getElementById("gm-ai-export-btn"),
    aiImportBtn: document.getElementById("gm-ai-import-btn"),
    aiTextarea: document.getElementById("gm-ai-textarea"),
    aiStatus: document.getElementById("gm-ai-status")
  };

  if (!ui.studioModal || !ui.studioCanvas) return;
  const sCtx = ui.studioCanvas.getContext("2d");
  if (!sCtx) return;

  const st = {
    open: false,
    galleryOpen: false,
    rafId: null,
    tool: "platform",
    material: "space",
    gridSnap: true,
    editingServerId: "", // 非空表示正在更新已发布的本人地图
    draft: null,
    undoStack: [],
    selected: null, // { kind, index }
    drag: null,     // { mode: 'draw_plat'|'move'|'resize_w'|'move_end', startX, startY, curX, curY, orig }
    cachedGallery: [],
    isAdmin: false
  };

  function fetcher(url, opts) {
    return typeof authFetch === "function" ? authFetch(url, opts) : fetch(url, opts);
  }

  function toast(msg, kind = "info", ms = 2400) {
    if (typeof showToast === "function") showToast(msg, kind, ms);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function snap(v) {
    return st.gridSnap ? Math.round(v / 20) * 20 : Math.round(v);
  }

  function makeDefaultDraft() {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || "null");
      if (saved && saved.platforms && saved.platforms.length > 0) {
        const res = sanitizeCustomMap(saved);
        if (res.ok && res.map) return res.map;
      }
    } catch (_) {}
    const tpl = MAP_TEMPLATES[0].map;
    return sanitizeCustomMap(clone(tpl)).map;
  }

  function persistDraftLocal() {
    if (!st.draft) return;
    try { localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(st.draft)); } catch (_) {}
  }

  function pushUndo() {
    if (!st.draft) return;
    st.undoStack.push(clone(st.draft));
    if (st.undoStack.length > 30) st.undoStack.shift();
    if (ui.studioUndoBtn) ui.studioUndoBtn.disabled = st.undoStack.length === 0;
  }

  function undoDraft() {
    if (st.undoStack.length === 0) return;
    st.draft = st.undoStack.pop();
    st.selected = null;
    syncHeaderInputsFromDraft();
    renderInspector();
    updateCountsBar();
    persistDraftLocal();
    if (ui.studioUndoBtn) ui.studioUndoBtn.disabled = st.undoStack.length === 0;
  }

  function syncHeaderInputsFromDraft() {
    if (!st.draft) return;
    if (ui.studioName) ui.studioName.value = st.draft.name || "";
    if (ui.studioIcon) ui.studioIcon.value = st.draft.icon || "🌌";
    if (ui.studioDesc) ui.studioDesc.value = st.draft.desc || "";
    if (ui.studioPublishBtn) {
      ui.studioPublishBtn.textContent = st.editingServerId ? "💾 保存并更新线上地图" : "🚀 发布到班级图库";
    }
    highlightActiveBg();
  }

  function syncDraftMetaFromInputs() {
    if (!st.draft) return;
    const nm = String(ui.studioName?.value || "").trim().slice(0, 18) || "我的自制地图";
    const ic = String(ui.studioIcon?.value || "").trim().slice(0, 4) || "🗺️";
    const ds = String(ui.studioDesc?.value || "").trim().slice(0, 60) || "同学自制创意对战地图";
    st.draft.name = nm;
    st.draft.icon = ic;
    st.draft.badge = `${ic} ${nm}`;
    st.draft.desc = ds;
    persistDraftLocal();
  }

  function setTool(toolId) {
    st.tool = toolId;
    if (toolId !== "select") st.selected = null;
    ui.studioToolsWrap?.querySelectorAll(".gm-tool-btn").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.tool === toolId);
    });
    let tip = "左键点击画布进行操作";
    for (const grp of TOOL_GROUPS) {
      const f = grp.items.find((it) => it.id === toolId);
      if (f) { tip = `${f.badge} ${f.label}：${f.tip}`; break; }
    }
    if (ui.studioTip) ui.studioTip.textContent = tip;
    renderInspector();
  }

  function setMaterial(styleId) {
    st.material = styleId;
    ui.studioMaterialsWrap?.querySelectorAll(".gm-mat-btn").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.style === styleId);
    });
    if (st.selected && st.selected.kind === "platform") {
      const pl = st.draft?.platforms?.[st.selected.index];
      const def = PLATFORM_STYLE_BY_ID[styleId];
      if (pl && def) {
        pushUndo();
        pl.style = def.id;
        pl.ice = def.defaultIce;
        pl.destructible = def.defaultDestructible;
        if (pl.destructible) { pl.maxHp = pl.maxHp || 60; pl.material = def.material; }
        persistDraftLocal();
        renderInspector();
      }
    }
  }

  function highlightActiveBg() {
    const cur = st.draft?.bgId || "";
    ui.studioBgsWrap?.querySelectorAll(".gm-bg-chip").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.bgId === cur);
    });
  }

  function buildStudioSidebar() {
    if (ui.studioToolsWrap && ui.studioToolsWrap.childElementCount === 0) {
      for (const grp of TOOL_GROUPS) {
        const sec = document.createElement("div");
        sec.className = "gm-dock-section";
        const h = document.createElement("div");
        h.className = "gm-dock-title";
        h.textContent = grp.title;
        sec.appendChild(h);
        const grid = document.createElement("div");
        grid.className = "gm-tool-grid";
        for (const item of grp.items) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "gm-tool-btn";
          btn.dataset.tool = item.id;
          btn.title = item.tip;
          const ic = document.createElement("span");
          ic.textContent = item.badge;
          const lb = document.createElement("span");
          lb.textContent = item.label;
          btn.appendChild(ic);
          btn.appendChild(lb);
          btn.addEventListener("click", () => setTool(item.id));
          grid.appendChild(btn);
        }
        sec.appendChild(grid);
        ui.studioToolsWrap.appendChild(sec);
      }
    }

    if (ui.studioMaterialsWrap && ui.studioMaterialsWrap.childElementCount === 0) {
      for (const mat of PLATFORM_STYLES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gm-mat-btn";
        btn.dataset.style = mat.id;
        btn.title = `${mat.name}${mat.defaultDestructible ? "（默认可破坏）" : ""}${mat.defaultIce ? "（滑冰）" : ""}`;
        const dot = document.createElement("i");
        dot.className = "gm-mat-dot";
        dot.style.background = mat.color;
        const txt = document.createElement("span");
        txt.textContent = `${mat.badge}${mat.name}`;
        btn.appendChild(dot);
        btn.appendChild(txt);
        btn.addEventListener("click", () => setMaterial(mat.id));
        ui.studioMaterialsWrap.appendChild(btn);
      }
    }

    if (ui.studioBgsWrap && ui.studioBgsWrap.childElementCount === 0) {
      for (const bg of MAP_BACKGROUNDS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gm-bg-chip";
        btn.dataset.bgId = bg.id;
        btn.title = bg.name;
        if (bg.thumb) {
          const img = document.createElement("img");
          img.src = `${bg.thumb}?v=gm11`;
          img.alt = bg.name;
          img.loading = "lazy";
          btn.appendChild(img);
        } else {
          const sw = document.createElement("div");
          sw.className = `gm-bg-swatch tone-${bg.theme}`;
          sw.textContent = bg.badge;
          btn.appendChild(sw);
        }
        const cap = document.createElement("span");
        cap.textContent = bg.name;
        btn.appendChild(cap);
        btn.addEventListener("click", () => {
          if (!st.draft) return;
          pushUndo();
          st.draft.bgId = bg.id;
          st.draft.bgFile = bg.file;
          st.draft.bgThumb = bg.thumb;
          st.draft.theme = bg.theme;
          if (bg.file && window.GunMayhemRenderer) window.GunMayhemRenderer.loadBgImage(bg.file);
          highlightActiveBg();
          persistDraftLocal();
        });
        ui.studioBgsWrap.appendChild(btn);
      }
    }

    if (ui.studioTemplateSelect && ui.studioTemplateSelect.options.length <= 1) {
      for (const tpl of MAP_TEMPLATES) {
        const opt = document.createElement("option");
        opt.value = tpl.id;
        opt.textContent = tpl.label;
        ui.studioTemplateSelect.appendChild(opt);
      }
    }
  }

  function updateCountsBar() {
    if (!ui.studioCounts || !st.draft) return;
    const d = st.draft;
    ui.studioCounts.textContent =
      `平台 ${d.platforms.length}/${CUSTOM_MAP_LIMITS.maxPlatforms} · ` +
      `机关 ${d.contraptions.length}/${CUSTOM_MAP_LIMITS.maxContraptions} · ` +
      `弹跳 ${d.bouncePads.length}/${CUSTOM_MAP_LIMITS.maxBouncePads} · ` +
      `传送门 ${d.portals.length} · 风道 ${d.updrafts.length} · 装饰 ${d.props.length} · 出生点 ${d.spawns.length}`;
  }

  /* ---- 坐标换算与点击命中检测 ---- */
  function canvasCoords(ev) {
    const rect = ui.studioCanvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * WORLD.width;
    const y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * WORLD.height;
    return { x: clamp(x, 0, WORLD.width), y: clamp(y, 0, WORLD.height) };
  }

  function hitTestSelection(x, y) {
    const d = st.draft;
    if (!d) return null;

    // 优先检测已选中物体的特殊拖拽手柄（平台右边缘改宽 / 移动渡船或锯片终点）
    if (st.selected) {
      if (st.selected.kind === "platform") {
        const pl = d.platforms[st.selected.index];
        if (pl && Math.abs(x - (pl.x + pl.w)) <= 16 && y >= pl.y - 12 && y <= pl.y + pl.h + 12) {
          return { ...st.selected, handle: "resize_w" };
        }
      } else if (st.selected.kind === "contraption") {
        const c = d.contraptions[st.selected.index];
        if (c && (c.type === "moving_plat" || c.type === "sawblade")) {
          const ex = c.type === "moving_plat" ? (c.x1 + c.w / 2) : c.x1;
          const ey = c.type === "moving_plat" ? (c.y1 + c.h / 2) : c.y1;
          if (Math.hypot(x - ex, y - ey) <= 24) return { ...st.selected, handle: "move_end" };
        }
      }
    }

    for (let i = d.spawns.length - 1; i >= 0; i--) {
      if (Math.hypot(x - (d.spawns[i].x + 16), y - (d.spawns[i].y + 24)) <= 26) return { kind: "spawn", index: i };
    }
    for (let i = d.crateAnchors.length - 1; i >= 0; i--) {
      if (Math.hypot(x - d.crateAnchors[i].x, y - (d.crateAnchors[i].y - 14)) <= 24) return { kind: "crate", index: i };
    }
    for (let i = d.portals.length - 1; i >= 0; i--) {
      if (Math.hypot(x - d.portals[i].x, y - (d.portals[i].y - 34)) <= 36) return { kind: "portal", index: i };
    }
    for (let i = d.updrafts.length - 1; i >= 0; i--) {
      const u = d.updrafts[i];
      if (Math.abs(x - u.x) <= (u.w || 88) * 0.5 && y >= u.y - (u.h || 260) && y <= u.y + 12) return { kind: "updraft", index: i };
    }
    for (let i = d.props.length - 1; i >= 0; i--) {
      if (Math.hypot(x - d.props[i].x, y - (d.props[i].y - 28)) <= 34) return { kind: "prop", index: i };
    }
    for (let i = d.bouncePads.length - 1; i >= 0; i--) {
      const b = d.bouncePads[i];
      if (x >= b.x - 8 && x <= b.x + b.w + 8 && y >= b.y - 12 && y <= b.y + 24) return { kind: "bouncePad", index: i };
    }
    for (let i = d.contraptions.length - 1; i >= 0; i--) {
      const c = d.contraptions[i];
      if (c.type === "moving_plat" && x >= c.x0 - 8 && x <= c.x0 + c.w + 8 && y >= c.y0 - 12 && y <= c.y0 + c.h + 12) return { kind: "contraption", index: i };
      if (c.type === "pendulum" && Math.hypot(x - c.pivotX, y - c.pivotY) <= 44) return { kind: "contraption", index: i };
      if (c.type === "sawblade" && Math.hypot(x - c.x0, y - c.y0) <= 38) return { kind: "contraption", index: i };
      if (c.type === "crusher" && x >= c.x && x <= c.x + c.w && y >= c.topY && y <= c.topY + c.h) return { kind: "contraption", index: i };
      if (c.type === "geyser" && Math.abs(x - c.x) <= 50 && y >= WORLD.height - 160) return { kind: "contraption", index: i };
      if (c.type === "laser_spinner" && Math.hypot(x - c.cx, y - c.cy) <= 42) return { kind: "contraption", index: i };
    }
    for (let i = d.platforms.length - 1; i >= 0; i--) {
      const pl = d.platforms[i];
      if (x >= pl.x - 4 && x <= pl.x + pl.w + 4 && y >= pl.y - 8 && y <= pl.y + pl.h + 8) return { kind: "platform", index: i };
    }
    return null;
  }

  function deleteSelected() {
    if (!st.selected || !st.draft) return;
    const { kind, index } = st.selected;
    pushUndo();
    const arrMap = {
      platform: st.draft.platforms,
      bouncePad: st.draft.bouncePads,
      contraption: st.draft.contraptions,
      portal: st.draft.portals,
      updraft: st.draft.updrafts,
      prop: st.draft.props,
      spawn: st.draft.spawns,
      crate: st.draft.crateAnchors
    };
    const arr = arrMap[kind];
    if (arr && index >= 0 && index < arr.length) arr.splice(index, 1);
    st.selected = null;
    renderInspector();
    updateCountsBar();
    persistDraftLocal();
  }

  function renderInspector() {
    const host = ui.studioInspector;
    if (!host) return;
    host.textContent = "";
    if (!st.selected || !st.draft) {
      const hint = document.createElement("span");
      hint.className = "gm-insp-empty";
      hint.textContent = "💡 切换到「🖱️ 选择/移动」点击任意平台或机关，可调节属性、拖动终点或删除（按 Delete 键也可删除）";
      host.appendChild(hint);
      return;
    }

    const { kind, index } = st.selected;
    const title = document.createElement("strong");
    title.className = "gm-insp-title";

    const addRange = (label, min, max, step, val, onInput) => {
      const wrap = document.createElement("label");
      wrap.className = "gm-insp-field";
      const sp = document.createElement("span");
      sp.textContent = `${label}: ${val}`;
      const inp = document.createElement("input");
      inp.type = "range"; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
      inp.addEventListener("input", () => {
        const nv = Number(inp.value);
        sp.textContent = `${label}: ${nv}`;
        onInput(nv);
        persistDraftLocal();
      });
      wrap.appendChild(sp);
      wrap.appendChild(inp);
      host.appendChild(wrap);
    };

    const addCheck = (label, checked, onChange) => {
      const wrap = document.createElement("label");
      wrap.className = "gm-insp-check";
      const inp = document.createElement("input");
      inp.type = "checkbox"; inp.checked = !!checked;
      inp.addEventListener("change", () => { pushUndo(); onChange(inp.checked); persistDraftLocal(); renderInspector(); });
      const sp = document.createElement("span");
      sp.textContent = label;
      wrap.appendChild(inp);
      wrap.appendChild(sp);
      host.appendChild(wrap);
    };

    if (kind === "platform") {
      const pl = st.draft.platforms[index];
      if (!pl) return;
      title.textContent = `🧱 平台 #${index + 1}（点左侧材质可换肤）`;
      host.appendChild(title);
      addRange("宽度", 80, 960, 20, pl.w, (v) => { pl.w = clamp(v, 80, WORLD.width - pl.x - 20); });
      addCheck("可破坏", pl.destructible, (c) => { pl.destructible = c; if (c) pl.maxHp = pl.maxHp || 60; });
      if (pl.destructible) addRange("血量HP", 30, 160, 5, pl.maxHp || 60, (v) => { pl.maxHp = v; });
      addCheck("滑冰表面", pl.ice, (c) => { pl.ice = c; });
    } else if (kind === "bouncePad") {
      const b = st.draft.bouncePads[index];
      if (!b) return;
      title.textContent = `🟠 弹跳板 #${index + 1}`;
      host.appendChild(title);
      addRange("向上弹力", 650, 1180, 20, Math.abs(b.boostVy || -960), (v) => { b.boostVy = -v; });
      addRange("横向推力", -480, 480, 40, b.boostVx || 0, (v) => { b.boostVx = v; });
    } else if (kind === "updraft") {
      const u = st.draft.updrafts[index];
      if (!u) return;
      title.textContent = `💨 反重力风道 #${index + 1}`;
      host.appendChild(title);
      addRange("高度", 140, 500, 20, u.h || 260, (v) => { u.h = v; });
      addRange("风力", 2000, 4000, 100, u.boostAccel || 2850, (v) => { u.boostAccel = v; });
    } else if (kind === "contraption") {
      const c = st.draft.contraptions[index];
      if (!c) return;
      title.textContent = `⚙️ 机关 (${c.type})`;
      host.appendChild(title);
      addRange("周期ms", 2200, 9000, 200, c.periodMs || 4600, (v) => { c.periodMs = v; });
      if (c.type === "pendulum") addRange("链长", 200, 580, 20, c.length || 440, (v) => { c.length = v; });
      if (c.type === "laser_spinner") addRange("光束长", 260, 800, 20, c.length || 640, (v) => { c.length = v; });
      if (c.type === "geyser") addRange("喷射高", 260, 720, 20, c.maxH || 520, (v) => { c.maxH = v; });
    } else if (kind === "prop") {
      const pr = st.draft.props[index];
      if (!pr) return;
      title.textContent = `✨ 像素装饰 #${index + 1}`;
      host.appendChild(title);
      addRange("缩放", 0.7, 1.5, 0.1, pr.scale || 1, (v) => { pr.scale = v; });
    } else {
      const labelMap = { portal: "🌀 星门传送门", spawn: "📍 出生点", crate: "📦 空投落点" };
      title.textContent = `${labelMap[kind] || "对象"} #${index + 1}`;
      host.appendChild(title);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "gm-insp-del-btn";
    delBtn.textContent = "🗑️ 删除";
    delBtn.addEventListener("click", deleteSelected);
    host.appendChild(delBtn);
  }

  /* ---- 放置与拖拽交互 ---- */
  function placeToolAt(x, y) {
    const d = st.draft;
    if (!d) return;
    const sx = snap(x), sy = snap(y);
    const tool = st.tool;

    if (tool === "spawn") {
      if (d.spawns.length >= CUSTOM_MAP_LIMITS.maxSpawns) return toast("最多放置 8 个出生点", "info");
      pushUndo();
      d.spawns.push({ x: clamp(sx - 16, 60, WORLD.width - 60), y: clamp(sy - 24, 80, WORLD.height - 140) });
      st.selected = { kind: "spawn", index: d.spawns.length - 1 };
    } else if (tool === "crate") {
      if (d.crateAnchors.length >= CUSTOM_MAP_LIMITS.maxCrateAnchors) return toast("最多放置 12 个空投落点", "info");
      pushUndo();
      d.crateAnchors.push({ x: clamp(sx, 70, WORLD.width - 70), y: clamp(sy, 120, WORLD.height - 50) });
      st.selected = { kind: "crate", index: d.crateAnchors.length - 1 };
    } else if (tool === "bouncePad") {
      if (d.bouncePads.length >= CUSTOM_MAP_LIMITS.maxBouncePads) return toast("最多放置 8 个弹跳板", "info");
      pushUndo();
      d.bouncePads.push({ id: `cb_${Date.now().toString(36)}`, x: clamp(sx - 38, 30, WORLD.width - 110), y: clamp(sy - 14, 140, WORLD.height - 50), w: 76, h: 14, boostVy: -980, boostVx: 0 });
      st.selected = { kind: "bouncePad", index: d.bouncePads.length - 1 };
    } else if (tool === "portal") {
      if (d.portals.length >= CUSTOM_MAP_LIMITS.maxPortals) return toast("最多放置 6 个传送门", "info");
      pushUndo();
      d.portals.push({ id: `cpt_${Date.now().toString(36)}`, x: clamp(sx, 70, WORLD.width - 70), y: clamp(sy, 140, WORLD.height - 70) });
      st.selected = { kind: "portal", index: d.portals.length - 1 };
    } else if (tool === "updraft") {
      if (d.updrafts.length >= CUSTOM_MAP_LIMITS.maxUpdrafts) return toast("最多放置 6 条反重力风道", "info");
      pushUndo();
      d.updrafts.push({ id: `cup_${Date.now().toString(36)}`, x: clamp(sx, 70, WORLD.width - 70), y: clamp(sy, 220, WORLD.height - 40), w: 92, h: 300, boostAccel: 2900 });
      st.selected = { kind: "updraft", index: d.updrafts.length - 1 };
    } else if (tool.startsWith("prop_")) {
      if (d.props.length >= CUSTOM_MAP_LIMITS.maxProps) return toast("最多放置 24 个像素装饰", "info");
      pushUndo();
      d.props.push({ id: `cpr_${Date.now().toString(36)}`, propId: tool, x: clamp(sx, 40, WORLD.width - 40), y: clamp(sy, 90, WORLD.height - 40), scale: 1 });
      st.selected = { kind: "prop", index: d.props.length - 1 };
    } else if (["moving_plat", "pendulum", "sawblade", "crusher", "geyser", "laser_spinner"].includes(tool)) {
      if (d.contraptions.length >= CUSTOM_MAP_LIMITS.maxContraptions) return toast("最多放置 8 个大型机关", "info");
      pushUndo();
      const cid = `cc_${Date.now().toString(36)}`;
      if (tool === "moving_plat") {
        d.contraptions.push({ id: cid, type: "moving_plat", x0: clamp(sx - 80, 40, WORLD.width - 260), y0: clamp(sy, 140, WORLD.height - 80), x1: clamp(sx + 240, 40, WORLD.width - 200), y1: clamp(sy, 140, WORLD.height - 80), w: 160, h: 20, periodMs: 4600, phase: 0, style: st.material });
      } else if (tool === "pendulum") {
        d.contraptions.push({ id: cid, type: "pendulum", pivotX: clamp(sx, 160, WORLD.width - 160), pivotY: clamp(sy, 36, 220), length: 440, radius: 42, maxAngle: 1.0, periodMs: 3600, phase: 0 });
      } else if (tool === "sawblade") {
        d.contraptions.push({ id: cid, type: "sawblade", x0: clamp(sx - 180, 90, WORLD.width - 280), y0: clamp(sy, 150, WORLD.height - 80), x1: clamp(sx + 180, 200, WORLD.width - 90), y1: clamp(sy, 150, WORLD.height - 80), radius: 32, periodMs: 5000, phase: 0 });
      } else if (tool === "crusher") {
        const ty = clamp(sy, 120, 560);
        d.contraptions.push({ id: cid, type: "crusher", x: clamp(sx - 80, 60, WORLD.width - 220), w: 160, h: 110, topY: ty, bottomY: clamp(ty + 200, ty + 80, WORLD.height - 150), periodMs: 4200, phase: 0 });
      } else if (tool === "geyser") {
        d.contraptions.push({ id: cid, type: "geyser", x: clamp(sx, 90, WORLD.width - 90), baseY: WORLD.height, maxH: 520, w: 88, periodMs: 4800, phase: 0.15 });
      } else if (tool === "laser_spinner") {
        d.contraptions.push({ id: cid, type: "laser_spinner", cx: clamp(sx, 180, WORLD.width - 180), cy: clamp(sy, 180, WORLD.height - 180), length: 640, periodMs: 6800, cycleMs: 3600, activeRatio: 0.65, phase: 0.3 });
      }
      st.selected = { kind: "contraption", index: d.contraptions.length - 1 };
    }
    updateCountsBar();
    renderInspector();
    persistDraftLocal();
  }

  ui.studioCanvas.addEventListener("pointerdown", (ev) => {
    if (!st.open || !st.draft) return;
    ev.preventDefault();
    const { x, y } = canvasCoords(ev);

    if (st.tool === "platform") {
      if (st.draft.platforms.length >= CUSTOM_MAP_LIMITS.maxPlatforms) {
        toast("最多放置 28 块平台", "info");
        return;
      }
      st.drag = { mode: "draw_plat", startX: snap(x), startY: snap(y), curX: snap(x), curY: snap(y) };
      try { ui.studioCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
      return;
    }

    if (st.tool === "select") {
      const hit = hitTestSelection(x, y);
      st.selected = hit ? { kind: hit.kind, index: hit.index } : null;
      renderInspector();
      if (hit) {
        pushUndo();
        st.drag = { mode: hit.handle || "move", startX: x, startY: y, orig: clone(st.draft) };
        try { ui.studioCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
      }
      return;
    }

    placeToolAt(x, y);
  });

  ui.studioCanvas.addEventListener("pointermove", (ev) => {
    if (!st.drag || !st.draft) return;
    const { x, y } = canvasCoords(ev);
    if (st.drag.mode === "draw_plat") {
      st.drag.curX = snap(x);
      st.drag.curY = snap(y);
      return;
    }
    if (!st.selected) return;
    const dx = x - st.drag.startX;
    const dy = y - st.drag.startY;
    const { kind, index } = st.selected;
    const d = st.draft;
    const o = st.drag.orig;

    if (st.drag.mode === "resize_w" && kind === "platform") {
      const pl = d.platforms[index], opl = o.platforms[index];
      pl.w = clamp(snap(opl.w + dx), 60, WORLD.width - pl.x - 20);
      renderInspector();
      return;
    }
    if (st.drag.mode === "move_end" && kind === "contraption") {
      const c = d.contraptions[index], oc = o.contraptions[index];
      c.x1 = clamp(snap(oc.x1 + dx), 40, WORLD.width - (c.w || 80) - 40);
      c.y1 = clamp(snap(oc.y1 + dy), 130, WORLD.height - 70);
      return;
    }

    if (kind === "platform") {
      const pl = d.platforms[index], opl = o.platforms[index];
      pl.x = clamp(snap(opl.x + dx), 20, WORLD.width - pl.w - 20);
      pl.y = clamp(snap(opl.y + dy), 110, WORLD.height - 60);
    } else if (kind === "bouncePad") {
      const b = d.bouncePads[index], ob = o.bouncePads[index];
      b.x = clamp(snap(ob.x + dx), 30, WORLD.width - b.w - 30);
      b.y = clamp(snap(ob.y + dy), 140, WORLD.height - 50);
    } else if (kind === "portal") {
      const pt = d.portals[index], opt = o.portals[index];
      pt.x = clamp(snap(opt.x + dx), 70, WORLD.width - 70);
      pt.y = clamp(snap(opt.y + dy), 130, WORLD.height - 70);
    } else if (kind === "updraft") {
      const u = d.updrafts[index], ou = o.updrafts[index];
      u.x = clamp(snap(ou.x + dx), 70, WORLD.width - 70);
      u.y = clamp(snap(ou.y + dy), 220, WORLD.height - 40);
    } else if (kind === "prop") {
      const pr = d.props[index], opr = o.props[index];
      pr.x = clamp(snap(opr.x + dx), 40, WORLD.width - 40);
      pr.y = clamp(snap(opr.y + dy), 90, WORLD.height - 40);
    } else if (kind === "spawn") {
      const sp = d.spawns[index], osp = o.spawns[index];
      sp.x = clamp(snap(osp.x + dx), 60, WORLD.width - 60);
      sp.y = clamp(snap(osp.y + dy), 80, WORLD.height - 140);
    } else if (kind === "crate") {
      const cr = d.crateAnchors[index], ocr = o.crateAnchors[index];
      cr.x = clamp(snap(ocr.x + dx), 70, WORLD.width - 70);
      cr.y = clamp(snap(ocr.y + dy), 120, WORLD.height - 50);
    } else if (kind === "contraption") {
      const c = d.contraptions[index], oc = o.contraptions[index];
      if (c.type === "moving_plat" || c.type === "sawblade") {
        const sdx = snap(dx), sdy = snap(dy);
        c.x0 = clamp(oc.x0 + sdx, 40, WORLD.width - (c.w || 80) - 40);
        c.y0 = clamp(oc.y0 + sdy, 130, WORLD.height - 70);
        c.x1 = clamp(oc.x1 + sdx, 40, WORLD.width - (c.w || 80) - 40);
        c.y1 = clamp(oc.y1 + sdy, 130, WORLD.height - 70);
      } else if (c.type === "pendulum") {
        c.pivotX = clamp(snap(oc.pivotX + dx), 160, WORLD.width - 160);
        c.pivotY = clamp(snap(oc.pivotY + dy), 20, 260);
      } else if (c.type === "crusher") {
        const sdy = snap(dy);
        c.x = clamp(snap(oc.x + dx), 60, WORLD.width - c.w - 60);
        c.topY = clamp(oc.topY + sdy, 90, 620);
        c.bottomY = clamp(oc.bottomY + sdy, c.topY + 70, WORLD.height - c.h - 40);
      } else if (c.type === "geyser") {
        c.x = clamp(snap(oc.x + dx), 90, WORLD.width - 90);
      } else if (c.type === "laser_spinner") {
        c.cx = clamp(snap(oc.cx + dx), 180, WORLD.width - 180);
        c.cy = clamp(snap(oc.cy + dy), 180, WORLD.height - 160);
      }
    }
  });

  ui.studioCanvas.addEventListener("pointerup", () => {
    if (!st.drag || !st.draft) return;
    if (st.drag.mode === "draw_plat") {
      const minX = Math.min(st.drag.startX, st.drag.curX);
      const rawW = Math.abs(st.drag.curX - st.drag.startX);
      const w = rawW < 30 ? 260 : clamp(rawW, 80, 960);
      const x = clamp(rawW < 30 ? snap(st.drag.startX - w / 2) : minX, 20, WORLD.width - w - 20);
      const y = clamp(st.drag.startY, 120, WORLD.height - 60);
      const mat = PLATFORM_STYLE_BY_ID[st.material] || PLATFORM_STYLE_BY_ID.stone;
      pushUndo();
      st.draft.platforms.push({
        id: `cp_${Date.now().toString(36)}`,
        x, y, w, h: 22,
        style: mat.id,
        ice: mat.defaultIce,
        destructible: mat.defaultDestructible,
        ...(mat.defaultDestructible ? { maxHp: 60, material: mat.material } : {})
      });
      st.selected = { kind: "platform", index: st.draft.platforms.length - 1 };
      updateCountsBar();
      renderInspector();
    }
    st.drag = null;
    persistDraftLocal();
  });

  /* ---- 实时动画预览画布渲染 ---- */
  function renderStudioCanvas(now) {
    st.rafId = null;
    if (!st.open || !st.draft) return;
    st.rafId = window.requestAnimationFrame(renderStudioCanvas);

    const d = st.draft;
    const R = window.GunMayhemRenderer;
    sCtx.clearRect(0, 0, WORLD.width, WORLD.height);

    // 1. 背景（支持 10 张 AI 像素风背景图 + 5 套经典主题）
    if (R) {
      R.renderMapBackdropTo(sCtx, d, false);
    } else {
      sCtx.fillStyle = "#0f172a";
      sCtx.fillRect(0, 0, WORLD.width, WORLD.height);
    }

    // 2. 轻量对齐网格
    if (st.gridSnap) {
      sCtx.save();
      sCtx.strokeStyle = "rgba(255, 255, 255, 0.06)";
      sCtx.lineWidth = 1;
      for (let gx = 40; gx < WORLD.width; gx += 40) {
        sCtx.beginPath(); sCtx.moveTo(gx, 0); sCtx.lineTo(gx, WORLD.height); sCtx.stroke();
      }
      for (let gy = 40; gy < WORLD.height; gy += 40) {
        sCtx.beginPath(); sCtx.moveTo(0, gy); sCtx.lineTo(WORLD.width, gy); sCtx.stroke();
      }
      sCtx.restore();
    }

    // 3. 平台（与实机 100% 一致的 12 种像素积木渲染）
    for (const pl of d.platforms) {
      if (R) R.drawSinglePlatform(sCtx, pl, 1, 0, 0, d.theme);
    }

    // 4. 弹跳板
    for (const pad of d.bouncePads) {
      sCtx.fillStyle = "#1e293b";
      sCtx.fillRect(pad.x + 8, pad.y + 4, pad.w - 16, 12);
      sCtx.fillStyle = "#f97316";
      sCtx.fillRect(pad.x, pad.y, pad.w, 7);
      sCtx.fillStyle = "#fef08a";
      sCtx.fillRect(pad.x + 6, pad.y + 1, pad.w - 12, 2);
      sCtx.strokeStyle = "#0f172a";
      sCtx.lineWidth = 2;
      sCtx.strokeRect(pad.x, pad.y, pad.w, 7);
    }

    // 5. 动态像素装饰 + 反重力风道 + 星门传送门
    if (R) R.drawCustomMapExtras(sCtx, d, now);

    // 6. 动态机关实机轨迹预览（提前加上 10500ms 让学生直观看到机关运作效果！）
    const ct = computeMapContraptions(d, (now % 20000) + 10500, false);
    for (const c of d.contraptions) {
      sCtx.save();
      if (c.type === "moving_plat") {
        sCtx.strokeStyle = "rgba(56, 189, 248, 0.55)";
        sCtx.lineWidth = 3;
        sCtx.setLineDash([10, 8]);
        sCtx.beginPath();
        sCtx.moveTo(c.x0 + c.w / 2, c.y0 + c.h / 2);
        sCtx.lineTo(c.x1 + c.w / 2, c.y1 + c.h / 2);
        sCtx.stroke();
        sCtx.setLineDash([]);
        // 终点青色拖拽手柄
        sCtx.fillStyle = "#38bdf8";
        sCtx.beginPath();
        sCtx.arc(c.x1 + c.w / 2, c.y1 + c.h / 2, 10, 0, Math.PI * 2);
        sCtx.fill();
        if (R) R.drawSinglePlatform(sCtx, { x: c.x0, y: c.y0, w: c.w, h: c.h, style: c.style || "gold" }, 1, 0, 0, d.theme);
      } else if (c.type === "sawblade") {
        sCtx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        sCtx.lineWidth = 5;
        sCtx.beginPath(); sCtx.moveTo(c.x0, c.y0); sCtx.lineTo(c.x1, c.y1); sCtx.stroke();
        sCtx.fillStyle = "#e0f2fe";
        sCtx.strokeStyle = "#0f172a";
        sCtx.lineWidth = 2;
        sCtx.beginPath(); sCtx.arc(c.x0, c.y0, c.radius || 32, 0, Math.PI * 2); sCtx.fill(); sCtx.stroke();
        sCtx.fillStyle = "#38bdf8";
        sCtx.beginPath(); sCtx.arc(c.x1, c.y1, 10, 0, Math.PI * 2); sCtx.fill();
      } else if (c.type === "pendulum") {
        sCtx.strokeStyle = "rgba(250, 204, 21, 0.45)";
        sCtx.lineWidth = 3;
        sCtx.setLineDash([8, 8]);
        sCtx.beginPath();
        sCtx.arc(c.pivotX, c.pivotY, c.length, Math.PI * 0.5 - (c.maxAngle || 1), Math.PI * 0.5 + (c.maxAngle || 1));
        sCtx.stroke();
        sCtx.setLineDash([]);
        const pd = ct.pendulums.find((p) => p.id === c.id);
        const bx = pd ? pd.bx : c.pivotX;
        const by = pd ? pd.by : (c.pivotY + c.length);
        sCtx.strokeStyle = "#94a3b8";
        sCtx.lineWidth = 6;
        sCtx.beginPath(); sCtx.moveTo(c.pivotX, c.pivotY); sCtx.lineTo(bx, by); sCtx.stroke();
        sCtx.fillStyle = "#334155";
        sCtx.strokeStyle = "#facc15";
        sCtx.lineWidth = 3;
        sCtx.beginPath(); sCtx.arc(bx, by, c.radius || 42, 0, Math.PI * 2); sCtx.fill(); sCtx.stroke();
        sCtx.fillStyle = "#facc15";
        sCtx.fillRect(c.pivotX - 18, c.pivotY - 10, 36, 20);
      } else if (c.type === "crusher") {
        sCtx.fillStyle = "rgba(239, 68, 68, 0.16)";
        sCtx.fillRect(c.x, c.topY + c.h, c.w, Math.max(0, c.bottomY - c.topY));
        sCtx.fillStyle = "#334155";
        sCtx.strokeStyle = "#facc15";
        sCtx.lineWidth = 3;
        sCtx.fillRect(c.x, c.topY, c.w, c.h);
        sCtx.strokeRect(c.x, c.topY, c.w, c.h);
      } else if (c.type === "geyser") {
        sCtx.fillStyle = "rgba(249, 115, 22, 0.34)";
        sCtx.fillRect(c.x - (c.w || 88) / 2, WORLD.height - (c.maxH || 520), c.w || 88, c.maxH || 520);
        sCtx.fillStyle = "#fde047";
        sCtx.font = '900 18px "Microsoft YaHei", sans-serif';
        sCtx.textAlign = "center";
        sCtx.fillText("🌋 熔岩喷泉", c.x, WORLD.height - 28);
      } else if (c.type === "laser_spinner") {
        const ls = ct.lasers.find((l) => l.id === c.id);
        const ang = ls ? ls.angle : 0;
        const len = c.length || 640;
        sCtx.strokeStyle = "rgba(244, 63, 94, 0.65)";
        sCtx.lineWidth = 6;
        sCtx.beginPath();
        sCtx.moveTo(c.cx - Math.cos(ang) * len, c.cy - Math.sin(ang) * len);
        sCtx.lineTo(c.cx + Math.cos(ang) * len, c.cy + Math.sin(ang) * len);
        sCtx.stroke();
        sCtx.fillStyle = "#0f172a";
        sCtx.strokeStyle = "#f43f5e";
        sCtx.lineWidth = 3;
        sCtx.fillRect(c.cx - 22, c.cy - 16, 44, 32);
        sCtx.strokeRect(c.cx - 22, c.cy - 16, 44, 32);
      }
      sCtx.restore();
    }

    // 7. 出生点 & 空投落点徽章
    d.spawns.forEach((sp, i) => {
      sCtx.save();
      sCtx.fillStyle = "rgba(34, 197, 94, 0.25)";
      sCtx.strokeStyle = "#4ade80";
      sCtx.lineWidth = 2;
      sCtx.fillRect(sp.x, sp.y, 32, 48);
      sCtx.strokeRect(sp.x, sp.y, 32, 48);
      sCtx.fillStyle = "#ffffff";
      sCtx.font = '900 13px "Bahnschrift", sans-serif';
      sCtx.textAlign = "center";
      sCtx.fillText(`P${i + 1}`, sp.x + 16, sp.y + 29);
      sCtx.restore();
    });
    d.crateAnchors.forEach((cr) => {
      sCtx.save();
      sCtx.fillStyle = "rgba(250, 204, 21, 0.88)";
      sCtx.strokeStyle = "#0f172a";
      sCtx.lineWidth = 2;
      sCtx.fillRect(cr.x - 13, cr.y - 26, 26, 24);
      sCtx.strokeRect(cr.x - 13, cr.y - 26, 26, 24);
      sCtx.fillStyle = "#0f172a";
      sCtx.font = '900 11px "Bahnschrift", sans-serif';
      sCtx.textAlign = "center";
      sCtx.fillText("箱", cr.x, cr.y - 10);
      sCtx.restore();
    });

    // 8. 正在拖拽绘制平台时的虚影预览
    if (st.drag && st.drag.mode === "draw_plat") {
      const minX = Math.min(st.drag.startX, st.drag.curX);
      const w = Math.max(80, Math.abs(st.drag.curX - st.drag.startX));
      sCtx.save();
      sCtx.fillStyle = "rgba(250, 204, 21, 0.35)";
      sCtx.strokeStyle = "#facc15";
      sCtx.lineWidth = 3;
      sCtx.setLineDash([8, 6]);
      sCtx.fillRect(minX, st.drag.startY, w, 22);
      sCtx.strokeRect(minX, st.drag.startY, w, 22);
      sCtx.restore();
    }

    // 9. 选中高亮框 + 右侧宽度调节手柄
    if (st.selected) {
      const { kind, index } = st.selected;
      sCtx.save();
      sCtx.strokeStyle = "#fde047";
      sCtx.lineWidth = 3;
      sCtx.setLineDash([6, 4]);
      if (kind === "platform" && d.platforms[index]) {
        const pl = d.platforms[index];
        sCtx.strokeRect(pl.x - 4, pl.y - 4, pl.w + 8, pl.h + 8);
        sCtx.setLineDash([]);
        sCtx.fillStyle = "#f97316";
        sCtx.fillRect(pl.x + pl.w - 6, pl.y - 4, 12, pl.h + 8);
      } else if (kind === "bouncePad" && d.bouncePads[index]) {
        const b = d.bouncePads[index];
        sCtx.strokeRect(b.x - 5, b.y - 5, b.w + 10, 24);
      } else if (kind === "portal" && d.portals[index]) {
        const pt = d.portals[index];
        sCtx.beginPath(); sCtx.arc(pt.x, pt.y - 34, 42, 0, Math.PI * 2); sCtx.stroke();
      } else if (kind === "updraft" && d.updrafts[index]) {
        const u = d.updrafts[index];
        sCtx.strokeRect(u.x - u.w / 2 - 3, u.y - u.h - 3, u.w + 6, u.h + 6);
      } else if (kind === "prop" && d.props[index]) {
        const pr = d.props[index];
        sCtx.beginPath(); sCtx.arc(pr.x, pr.y - 28, 36, 0, Math.PI * 2); sCtx.stroke();
      } else if (kind === "spawn" && d.spawns[index]) {
        const sp = d.spawns[index];
        sCtx.strokeRect(sp.x - 4, sp.y - 4, 40, 56);
      } else if (kind === "crate" && d.crateAnchors[index]) {
        const cr = d.crateAnchors[index];
        sCtx.strokeRect(cr.x - 18, cr.y - 31, 36, 34);
      } else if (kind === "contraption" && d.contraptions[index]) {
        const c = d.contraptions[index];
        if (c.type === "moving_plat") sCtx.strokeRect(c.x0 - 4, c.y0 - 4, c.w + 8, c.h + 8);
        else if (c.type === "pendulum") { sCtx.beginPath(); sCtx.arc(c.pivotX, c.pivotY, 34, 0, Math.PI * 2); sCtx.stroke(); }
        else if (c.type === "sawblade") { sCtx.beginPath(); sCtx.arc(c.x0, c.y0, (c.radius || 32) + 6, 0, Math.PI * 2); sCtx.stroke(); }
        else if (c.type === "crusher") sCtx.strokeRect(c.x - 4, c.topY - 4, c.w + 8, c.h + 8);
        else if (c.type === "geyser") sCtx.strokeRect(c.x - c.w / 2 - 4, WORLD.height - c.maxH, c.w + 8, c.maxH);
        else if (c.type === "laser_spinner") { sCtx.beginPath(); sCtx.arc(c.cx, c.cy, 38, 0, Math.PI * 2); sCtx.stroke(); }
      }
      sCtx.restore();
    }
  }

  /* ---- 打开/关闭地图工坊 ---- */
  function openGmMapStudio(existingRecord = null, remix = false) {
    closeGmMapGallery();
    buildStudioSidebar();
    if (window.GunMayhemRenderer) window.GunMayhemRenderer.preloadAllMapProps();

    if (existingRecord && existingRecord.mapData) {
      st.draft = sanitizeCustomMap(clone(existingRecord.mapData)).map;
      st.editingServerId = remix ? "" : String(existingRecord.id || "");
      if (remix) {
        st.draft.name = `${st.draft.name.slice(0, 14)}·改`;
        st.draft.badge = `${st.draft.icon} ${st.draft.name}`;
      }
    } else if (!st.draft) {
      st.draft = makeDefaultDraft();
      st.editingServerId = "";
    }
    if (st.draft.bgFile && window.GunMayhemRenderer) {
      window.GunMayhemRenderer.loadBgImage(st.draft.bgFile);
    }

    st.open = true;
    st.selected = null;
    st.undoStack = [];
    if (ui.studioUndoBtn) ui.studioUndoBtn.disabled = true;
    ui.studioModal.style.display = "flex";
    ui.studioModal.classList.add("active");
    syncHeaderInputsFromDraft();
    setTool("platform");
    setMaterial(st.material);
    updateCountsBar();
    renderInspector();
    if (!st.rafId) st.rafId = window.requestAnimationFrame(renderStudioCanvas);
  }

  function closeGmMapStudio() {
    st.open = false;
    if (st.rafId) { cancelAnimationFrame(st.rafId); st.rafId = null; }
    if (ui.studioModal) { ui.studioModal.style.display = "none"; ui.studioModal.classList.remove("active"); }
    if (ui.aiModal) { ui.aiModal.style.display = "none"; ui.aiModal.classList.remove("active"); }
  }

  /* ---- 发布到班级地图库 ---- */
  async function publishDraftToClass() {
    syncDraftMetaFromInputs();
    const check = sanitizeCustomMap(st.draft);
    if (!check.ok || !check.map) {
      toast(check.errors[0] || "地图校验未通过", "error", 3200);
      return;
    }
    if (ui.studioPublishBtn) ui.studioPublishBtn.disabled = true;
    try {
      const res = await fetcher("/api/gm-maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: st.editingServerId || undefined,
          mapData: check.map
        })
      });
      const data = await res.json();
      if (!res.ok || data.status !== "ok") {
        toast(data.message || "发布失败，请稍后重试", "error", 3200);
        return;
      }
      st.editingServerId = data.map.id;
      st.draft = clone(data.map.mapData);
      syncHeaderInputsFromDraft();
      persistDraftLocal();
      toast(`🎉 《${data.map.name}》已发布到班级地图库！全班都能选这张图开打啦！`, "success", 3200);
      closeGmMapStudio();
      openGmMapGallery();
    } catch (_) {
      toast("网络异常，发布失败", "error", 2600);
    } finally {
      if (ui.studioPublishBtn) ui.studioPublishBtn.disabled = false;
    }
  }

  /* ---- AI 规范提示词 & JSON 导入导出 ---- */
  function openAiModal() {
    if (!ui.aiModal) return;
    syncDraftMetaFromInputs();
    if (ui.aiStatus) ui.aiStatus.textContent = "粘贴 AI 生成的地图 JSON 点击「导入到画布」，或先复制制图规范提示词给 AI。";
    ui.aiModal.style.display = "flex";
    ui.aiModal.classList.add("active");
  }

  function extractJsonBlock(rawText) {
    let txt = String(rawText || "").trim();
    const fence = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) txt = fence[1].trim();
    const first = txt.indexOf("{");
    const last = txt.lastIndexOf("}");
    if (first >= 0 && last > first) txt = txt.slice(first, last + 1);
    return txt;
  }

  /* ---- 班级地图库弹窗 ---- */
  async function loadClassGallery() {
    if (!ui.galleryClassGrid) return;
    ui.galleryClassGrid.textContent = "";
    const loading = document.createElement("div");
    loading.className = "gm-gallery-empty";
    loading.textContent = "正在加载班级自制地图库…";
    ui.galleryClassGrid.appendChild(loading);

    try {
      const res = await fetcher("/api/gm-maps");
      const data = await res.json();
      if (!res.ok || data.status !== "ok") throw new Error(data.message || "加载失败");
      st.cachedGallery = Array.isArray(data.maps) ? data.maps : [];
      st.isAdmin = Boolean(data.isAdmin);
      renderClassGalleryCards();
    } catch (err) {
      ui.galleryClassGrid.textContent = "";
      const empty = document.createElement("div");
      empty.className = "gm-gallery-empty";
      empty.textContent = "请先登录聊天室后查看班级自制地图库（点击上方「新建自制地图」可先体验创作）";
      ui.galleryClassGrid.appendChild(empty);
    }
  }

  function renderOfficialCards() {
    if (!ui.galleryOfficialGrid) return;
    ui.galleryOfficialGrid.textContent = "";
    for (const mid of MAP_ORDER) {
      const m = MAPS[mid];
      if (!m) continue;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `gm-map-card gm-official-card tone-${m.theme}`;
      const badge = document.createElement("div");
      badge.className = "gm-map-card-title";
      badge.textContent = m.badge;
      const desc = document.createElement("p");
      desc.className = "gm-map-card-desc";
      desc.textContent = m.desc;
      card.appendChild(badge);
      card.appendChild(desc);
      card.addEventListener("click", () => {
        closeGmMapGallery();
        if (typeof window.playClassCustomMapOnline === "function") window.playClassCustomMapOnline(m.id);
      });
      ui.galleryOfficialGrid.appendChild(card);
    }
  }

  function renderClassGalleryCards() {
    if (!ui.galleryClassGrid) return;
    ui.galleryClassGrid.textContent = "";
    const list = st.cachedGallery || [];
    if (ui.galleryClassCount) ui.galleryClassCount.textContent = `共 ${list.length} 张同学原创地图`;

    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "gm-gallery-empty";
      empty.textContent = "班级地图库还是空的！点击右上角「🎨 新建自制地图」，成为全班第一位地图设计师吧！";
      ui.galleryClassGrid.appendChild(empty);
      return;
    }

    const myUid = typeof myIdentity !== "undefined" ? String(myIdentity?.userId || "") : "";
    for (const item of list) {
      const card = document.createElement("div");
      card.className = "gm-map-card gm-class-card";
      if (item.featured) card.classList.add("is-featured");

      const cover = document.createElement("div");
      cover.className = `gm-class-cover tone-${item.theme || "sky"}`;
      if (item.bgThumb) {
        const img = document.createElement("img");
        img.src = `${item.bgThumb}?v=gm11`;
        img.alt = item.name;
        img.loading = "lazy";
        cover.appendChild(img);
      }
      if (item.featured) {
        const featTag = document.createElement("span");
        featTag.className = "gm-feat-ribbon";
        featTag.textContent = "⭐ 老师精选";
        cover.appendChild(featTag);
      }
      const statPill = document.createElement("span");
      statPill.className = "gm-cover-stats";
      statPill.textContent = `🧱${item.stats?.platforms || 0} ⚙️${item.stats?.contraptions || 0} 🌀${item.stats?.portals || 0}`;
      cover.appendChild(statPill);
      card.appendChild(cover);

      const body = document.createElement("div");
      body.className = "gm-class-body";
      const title = document.createElement("div");
      title.className = "gm-map-card-title";
      title.textContent = item.badge || item.name;
      const meta = document.createElement("div");
      meta.className = "gm-class-meta";
      meta.textContent = `作者：${item.authorName} · ❤️ ${item.likes} · ⚔️ ${item.playCount} 局`;
      const desc = document.createElement("p");
      desc.className = "gm-map-card-desc";
      desc.textContent = item.desc;
      body.appendChild(title);
      body.appendChild(meta);
      body.appendChild(desc);

      const acts = document.createElement("div");
      acts.className = "gm-class-actions";

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "gm-card-btn is-primary";
      playBtn.textContent = "⚔️ 全班开打";
      playBtn.addEventListener("click", () => {
        closeGmMapGallery();
        if (typeof window.playClassCustomMapOnline === "function") {
          window.playClassCustomMapOnline(item.id, item.mapData);
        }
      });
      acts.appendChild(playBtn);

      const testBtn = document.createElement("button");
      testBtn.type = "button";
      testBtn.className = "gm-card-btn";
      testBtn.textContent = "🎮 试玩";
      testBtn.addEventListener("click", () => {
        closeGmMapGallery();
        if (typeof window.startArenaLocalPlaytest === "function") {
          window.startArenaLocalPlaytest(item.mapData, () => openGmMapGallery());
        }
      });
      acts.appendChild(testBtn);

      const likeBtn = document.createElement("button");
      likeBtn.type = "button";
      likeBtn.className = `gm-card-btn${item.likedByMe ? " is-liked" : ""}`;
      likeBtn.textContent = item.likedByMe ? `❤️ ${item.likes}` : `🤍 ${item.likes}`;
      likeBtn.addEventListener("click", async () => {
        try {
          const r = await fetcher(`/api/gm-maps/${encodeURIComponent(item.id)}/like`, { method: "POST" });
          const d = await r.json();
          if (d.status === "ok" && d.map) {
            const idx = st.cachedGallery.findIndex((x) => x.id === item.id);
            if (idx >= 0) st.cachedGallery[idx] = d.map;
            renderClassGalleryCards();
          }
        } catch (_) {}
      });
      acts.appendChild(likeBtn);

      const isOwner = myUid && item.authorId === myUid;
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "gm-card-btn";
      editBtn.textContent = isOwner ? "✏️ 编辑" : "📋 仿制";
      editBtn.addEventListener("click", () => openGmMapStudio(item, !isOwner));
      acts.appendChild(editBtn);

      if (st.isAdmin) {
        const featBtn = document.createElement("button");
        featBtn.type = "button";
        featBtn.className = "gm-card-btn is-gold";
        featBtn.textContent = item.featured ? "取消精选" : "⭐ 精选";
        featBtn.addEventListener("click", async () => {
          try {
            const r = await fetcher(`/api/gm-maps/${encodeURIComponent(item.id)}/feature`, { method: "POST" });
            const d = await r.json();
            if (d.status === "ok") {
              toast(d.featured ? "⭐ 已置顶为老师精选地图" : "已取消精选", "success", 1800);
              loadClassGallery();
            }
          } catch (_) {}
        });
        acts.appendChild(featBtn);
      }

      if (isOwner || st.isAdmin) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "gm-card-btn is-danger";
        delBtn.textContent = "🗑️";
        delBtn.title = "删除地图";
        delBtn.addEventListener("click", async () => {
          if (!window.confirm(`确定要删除地图《${item.name}》吗？`)) return;
          try {
            const r = await fetcher(`/api/gm-maps/${encodeURIComponent(item.id)}`, { method: "DELETE" });
            const d = await r.json();
            if (d.status === "ok") {
              toast("已删除地图", "info", 1800);
              loadClassGallery();
            }
          } catch (_) {}
        });
        acts.appendChild(delBtn);
      }

      body.appendChild(acts);
      card.appendChild(body);
      ui.galleryClassGrid.appendChild(card);
    }
  }

  function openGmMapGallery() {
    closeGmMapStudio();
    st.galleryOpen = true;
    if (ui.galleryModal) { ui.galleryModal.style.display = "flex"; ui.galleryModal.classList.add("active"); }
    renderOfficialCards();
    loadClassGallery();
  }

  function closeGmMapGallery() {
    st.galleryOpen = false;
    if (ui.galleryModal) { ui.galleryModal.style.display = "none"; ui.galleryModal.classList.remove("active"); }
  }

  /* ---- 按钮与快捷键绑定 ---- */
  ui.galleryClose?.addEventListener("click", closeGmMapGallery);
  ui.galleryNewBtn?.addEventListener("click", () => {
    st.editingServerId = "";
    openGmMapStudio(null, false);
  });
  ui.galleryRefreshBtn?.addEventListener("click", loadClassGallery);

  ui.studioClose?.addEventListener("click", closeGmMapStudio);
  ui.studioName?.addEventListener("input", syncDraftMetaFromInputs);
  ui.studioIcon?.addEventListener("input", syncDraftMetaFromInputs);
  ui.studioDesc?.addEventListener("input", syncDraftMetaFromInputs);

  ui.studioTemplateSelect?.addEventListener("change", () => {
    const tid = ui.studioTemplateSelect.value;
    const tpl = MAP_TEMPLATES.find((t) => t.id === tid);
    if (!tpl) return;
    pushUndo();
    st.draft = sanitizeCustomMap(clone(tpl.map)).map;
    st.editingServerId = "";
    st.selected = null;
    if (st.draft.bgFile && window.GunMayhemRenderer) window.GunMayhemRenderer.loadBgImage(st.draft.bgFile);
    syncHeaderInputsFromDraft();
    updateCountsBar();
    renderInspector();
    persistDraftLocal();
    ui.studioTemplateSelect.value = "";
    toast(`已载入模板：${tpl.label}`, "info", 1800);
  });

  ui.studioGridBtn?.addEventListener("click", () => {
    st.gridSnap = !st.gridSnap;
    ui.studioGridBtn.classList.toggle("is-active", st.gridSnap);
    ui.studioGridBtn.textContent = st.gridSnap ? "📐 网格:开" : "📐 网格:关";
  });
  ui.studioUndoBtn?.addEventListener("click", undoDraft);

  ui.studioAutoSpawnBtn?.addEventListener("click", () => {
    if (!st.draft) return;
    pushUndo();
    const copy = clone(st.draft);
    copy.spawns = [];
    copy.crateAnchors = [];
    const res = sanitizeCustomMap(copy);
    if (res.ok && res.map) {
      st.draft.spawns = res.map.spawns;
      st.draft.crateAnchors = res.map.crateAnchors;
      updateCountsBar();
      persistDraftLocal();
      toast("✨ 已按平台分布自动生成 4 个安全出生点与空投落点！", "success", 2200);
    } else {
      toast(res.errors[0] || "请先至少放置 1 块平台", "error");
    }
  });

  ui.studioTestBtn?.addEventListener("click", () => {
    syncDraftMetaFromInputs();
    const snapDraft = clone(st.draft);
    const editId = st.editingServerId;
    closeGmMapStudio();
    if (typeof window.startArenaLocalPlaytest === "function") {
      window.startArenaLocalPlaytest(snapDraft, () => {
        st.draft = snapDraft;
        st.editingServerId = editId;
        openGmMapStudio({ id: editId, mapData: snapDraft }, false);
      });
    }
  });

  ui.studioPublishBtn?.addEventListener("click", publishDraftToClass);
  ui.studioAiBtn?.addEventListener("click", openAiModal);
  ui.aiClose?.addEventListener("click", () => { if (ui.aiModal) ui.aiModal.style.display = "none"; });

  ui.aiCopyPromptBtn?.addEventListener("click", async () => {
    const promptText = buildAiMapPrompt();
    try {
      await navigator.clipboard.writeText(promptText);
      toast("📋 已复制 AI 制图规范提示词！发给 AI 后把输出的 JSON 粘贴回来即可", "success", 3200);
      if (ui.aiStatus) ui.aiStatus.textContent = "✅ 已复制规范提示词到剪贴板！请粘贴给你的 AI 助手生成地图 JSON。";
    } catch (_) {
      if (ui.aiTextarea) ui.aiTextarea.value = promptText;
      if (ui.aiStatus) ui.aiStatus.textContent = "已将规范提示词填入下方文本框，可手动 Ctrl+C 复制。";
    }
  });

  ui.aiExportBtn?.addEventListener("click", () => {
    syncDraftMetaFromInputs();
    if (ui.aiTextarea) ui.aiTextarea.value = JSON.stringify(st.draft, null, 2);
    if (ui.aiStatus) ui.aiStatus.textContent = "✅ 已导出当前地图 JSON，可复制保存或发给 AI 继续魔改！";
  });

  ui.aiImportBtn?.addEventListener("click", () => {
    const raw = extractJsonBlock(ui.aiTextarea?.value || "");
    if (!raw) {
      if (ui.aiStatus) ui.aiStatus.textContent = "⚠️ 请先粘贴 AI 生成的 JSON 内容";
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      const res = sanitizeCustomMap(parsed);
      if (!res.ok || !res.map) {
        if (ui.aiStatus) ui.aiStatus.textContent = `❌ 校验失败：${res.errors.join("；")}`;
        return;
      }
      pushUndo();
      st.draft = res.map;
      st.selected = null;
      if (st.draft.bgFile && window.GunMayhemRenderer) window.GunMayhemRenderer.loadBgImage(st.draft.bgFile);
      syncHeaderInputsFromDraft();
      updateCountsBar();
      renderInspector();
      persistDraftLocal();
      if (ui.aiModal) ui.aiModal.style.display = "none";
      const warnTxt = res.warnings.length ? `（提示：${res.warnings[0]}）` : "";
      toast(`🎉 AI 地图《${st.draft.name}》导入成功！${warnTxt}`, "success", 3200);
    } catch (err) {
      if (ui.aiStatus) ui.aiStatus.textContent = `❌ JSON 格式有误：${err.message}`;
    }
  });

  window.addEventListener("keydown", (ev) => {
    if (!st.open) return;
    const tag = String(ev.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (ev.key === "Delete" || ev.key === "Backspace") {
      if (st.selected) { ev.preventDefault(); deleteSelected(); }
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
      ev.preventDefault();
      undoDraft();
    } else if (ev.key === "Escape") {
      if (ui.aiModal && ui.aiModal.style.display !== "none") ui.aiModal.style.display = "none";
      else closeGmMapStudio();
    }
  });

  window.openGmMapStudio = openGmMapStudio;
  window.closeGmMapStudio = closeGmMapStudio;
  window.openGmMapGallery = openGmMapGallery;
  window.closeGmMapGallery = closeGmMapGallery;
  window.__gmStudioDebug = {
    get open() { return st.open; },
    get galleryOpen() { return st.galleryOpen; },
    get draft() { return st.draft; },
    get tool() { return st.tool; },
    setTool,
    setMaterial,
    openStudio: openGmMapStudio,
    openGallery: openGmMapGallery
  };
})();
