/* ==========================================================================
 * 混乱大枪战 · 学生可视化素材拖拽地图工坊 & 班级地图库 (gm-map-studio.js v12)
 * - 4 分类可视化素材抽屉：⚙️10大陷阱机关 / 🧱12种像素积木 / ✨9大动态道具 / 🖼️15套全景背景
 * - 每张素材卡片实时渲染与游戏 100% 一致的像素模型缩略图，支持「按住直接拖到画布松手放置」
 * - 零切换手感：画布上任意物体直接抓起拖动、拖橙色手柄改宽、拖青色圆点改轨道、右键秒删、Ctrl+D 复制
 * - 上限大解放：最多 24 个陷阱机关 / 40 块平台 / 16 弹跳板 / 10 传送门 / 10 风道 / 32 动态装饰
 * - 零服务器负担单人试玩 + AI 规范提示词/JSON 导入导出 + 班级共享图库 & 老师精选管理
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
    MAP_TEMPLATES,
    CUSTOM_MAP_LIMITS,
    clamp,
    sanitizeCustomMap,
    buildAiMapPrompt,
    computeMapContraptions
  } = Shared;

  const DRAFT_STORAGE_KEY = "chat_gm_map_draft_v2";
  const GM_VER = "gm14";

  const TRAP_CARDS = [
    { id: "spikes",        previewKind: "trap", name: "伸缩钢刺排", tag: "10s觉醒", tagTone: "is-hot",    tip: "踩上直接穿心弹飞！选中后可拖右柄调宽或按 Ctrl+D 快速铺一排" },
    { id: "bumper",        previewKind: "trap", name: "弹力碰碰球", tag: "弹珠暴弹", tagTone: "is-purple", tip: "360° 弹珠式暴反弹，多放几个连环弹飞超搞笑！" },
    { id: "tesla_coil",    previewKind: "trap", name: "高压电弧塔", tag: "雷暴EMP",  tagTone: "is-hot",    tip: "周期蓄能释放 360° 高压电环，电晕并震飞周围对手" },
    { id: "flame_vent",    previewKind: "trap", name: "烈焰喷火口", tag: "定向喷火", tagTone: "is-hot",    tip: "周期喷射炽热火柱点燃击退（选中可切左/上/右喷火方向）" },
    { id: "pendulum",      previewKind: "trap", name: "巨型大摆锤", tag: "全场横扫", tagTone: "is-gold",   tip: "高空巨型尖刺铁球大摆锤，10s 觉醒后横扫中路" },
    { id: "sawblade",      previewKind: "trap", name: "轨道寒冰锯", tag: "轨道巡航", tagTone: "is-hot",    tip: "沿轨道来回巡航的巨型冰锯（选中可拖青色圆点拉长轨道）" },
    { id: "crusher",       previewKind: "trap", name: "液压冲压锤", tag: "重砸压扁", tagTone: "is-gold",   tip: "预警后垂直重砸下方区域，专治蹲坑！" },
    { id: "geyser",        previewKind: "trap", name: "熔岩喷泉柱", tag: "深渊喷发", tagTone: "is-hot",    tip: "从深渊向上周期喷发炽热熔岩柱，封锁下路" },
    { id: "laser_spinner", previewKind: "trap", name: "旋转死光炮", tag: "360°扫射", tagTone: "is-purple", tip: "双面激光 360° 旋转扫射，还能持续熔裂脆玻璃平台" },
    { id: "moving_plat",   previewKind: "trap", name: "移动渡船",   tag: "开局运转", tagTone: "",          tip: "往返穿梭平台（选中可拖青色圆点自由拉出往返路线）" }
  ];

  const PROP_CARDS = [
    { id: "bouncePad",     previewKind: "bouncePad", subId: "bouncePad",     name: "弹跳板",     tag: "高跳",   tagTone: "is-gold",   tip: "踩上高高弹起并刷新二段跳，适合放地图边缘防掉崖" },
    { id: "portal",        previewKind: "prop",      subId: "prop_portal",   name: "星门传送门", tag: "互传",   tagTone: "is-purple", tip: "放置 2 个及以上即可互相瞬间穿越，玩法瞬间起飞！" },
    { id: "updraft",       previewKind: "prop",      subId: "prop_updraft",  name: "反重力风道", tag: "升空",   tagTone: "",          tip: "进入风柱自动托举起飞并刷新二段跳，适合深谷救援" },
    { id: "spawn",         previewKind: "spawn",     subId: "spawn",         name: "角色出生点", tag: "P1-P8",  tagTone: "",          tip: "角色开局降落位置（建议放在平台上方约 80px）" },
    { id: "crate",         previewKind: "crate",     subId: "crate",         name: "武器空投点", tag: "武器箱", tagTone: "is-gold",   tip: "17 种强力空投武器降落点（建议放在平台顶面）" },
    { id: "prop_torch",    previewKind: "prop",      subId: "prop_torch",    name: "火焰火把",   tag: "装饰",   tagTone: "",          tip: "pixelfx 动态像素火焰火把，营造城堡/古塔氛围" },
    { id: "prop_crystal",  previewKind: "prop",      subId: "prop_crystal",  name: "悬浮冰晶",   tag: "装饰",   tagTone: "",          tip: "pixelfx 旋转魔导水晶装饰" },
    { id: "prop_hologram", previewKind: "prop",      subId: "prop_hologram", name: "全息投影",   tag: "装饰",   tagTone: "is-purple", tip: "pixelfx 赛博霓虹全息棱镜装饰" },
    { id: "prop_rune",     previewKind: "prop",      subId: "prop_rune",     name: "琥珀符文",   tag: "装饰",   tagTone: "is-gold",   tip: "pixelfx 悬浮古代符文石装饰" }
  ];

  const ui = {
    galleryModal: document.getElementById("gm-gallery-modal"),
    galleryClose: document.getElementById("gm-gallery-close"),
    galleryNewBtn: document.getElementById("gm-gallery-new-btn"),
    galleryRefreshBtn: document.getElementById("gm-gallery-refresh-btn"),
    galleryOfficialGrid: document.getElementById("gm-gallery-official-grid"),
    galleryClassGrid: document.getElementById("gm-gallery-class-grid"),
    galleryClassCount: document.getElementById("gm-gallery-class-count"),

    studioModal: document.getElementById("gm-studio-modal"),
    studioClose: document.getElementById("gm-studio-close"),
    studioName: document.getElementById("gm-studio-name"),
    studioIcon: document.getElementById("gm-studio-icon"),
    studioDesc: document.getElementById("gm-studio-desc"),
    studioTemplateSelect: document.getElementById("gm-studio-template"),
    studioGridBtn: document.getElementById("gm-studio-grid-btn"),
    studioAnimBtn: document.getElementById("gm-studio-anim-btn"),
    studioUndoBtn: document.getElementById("gm-studio-undo-btn"),
    studioAutoSpawnBtn: document.getElementById("gm-studio-autospawn-btn"),
    studioClearTrapsBtn: document.getElementById("gm-studio-cleartraps-btn"),
    studioAiBtn: document.getElementById("gm-studio-ai-btn"),
    studioTestBtn: document.getElementById("gm-studio-test-btn"),
    studioPublishBtn: document.getElementById("gm-studio-publish-btn"),

    paletteTabs: document.getElementById("gm-palette-tabs"),
    paletteHint: document.getElementById("gm-palette-hint"),
    trapsWrap: document.getElementById("gm-studio-traps"),
    materialsWrap: document.getElementById("gm-studio-materials"),
    propsWrap: document.getElementById("gm-studio-props"),
    bgsWrap: document.getElementById("gm-studio-bgs"),

    canvasWrap: document.getElementById("gm-studio-canvas-wrap"),
    studioCanvas: document.getElementById("gm-studio-canvas"),
    studioCounts: document.getElementById("gm-studio-counts"),
    studioInspector: document.getElementById("gm-studio-inspector"),

    dragGhost: document.getElementById("gm-drag-ghost"),
    dragGhostCanvas: document.getElementById("gm-drag-ghost-canvas"),
    dragGhostLabel: document.getElementById("gm-drag-ghost-label"),

    aiModal: document.getElementById("gm-ai-modal"),
    aiClose: document.getElementById("gm-ai-close"),
    aiCopyPromptBtn: document.getElementById("gm-ai-copy-prompt-btn"),
    aiExportBtn: document.getElementById("gm-ai-export-btn"),
    aiImportBtn: document.getElementById("gm-ai-import-btn"),
    aiTextarea: document.getElementById("gm-ai-textarea"),
    aiStatus: document.getElementById("gm-ai-status")
  };

  if (!ui.studioModal || !ui.studioCanvas) return;
  ui.studioCanvas.width = WORLD.width;
  ui.studioCanvas.height = WORLD.height;
  const sCtx = ui.studioCanvas.getContext("2d");
  if (!sCtx) return;

  const st = {
    open: false,
    galleryOpen: false,
    rafId: null,
    activeTab: "traps",
    // 当前选中的放置画笔（点击空白画布即可直接放置，无需切换模式；点击已有物体永远直接选中/拖动！）
    brush: { kind: "trap", id: "spikes", label: "伸缩钢刺排" },
    material: "space",
    gridSnap: true,
    animatePreview: true,
    editingServerId: "",
    draft: null,
    undoStack: [],
    selected: null,    // { kind, index }
    hovered: null,     // { kind, index, part }
    hoverPt: null,     // { x, y } 鼠标在画布上的实时坐标（用于显示放置虚影）
    canvasDrag: null,  // { mode: 'draw_plat'|'move'|'resize_w'|'move_end', ... }
    paletteDrag: null, // { kind, id, previewKind, subId, label, startX, startY, active, overCanvas, worldX, worldY }
    dropPulse: null,   // { x, y, at }
    previewCanvases: [], // [{ canvas, kind, subId }]
    lastPreviewTick: 0,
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
    if (st.undoStack.length > 36) st.undoStack.shift();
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
    if (ui.studioIcon) ui.studioIcon.value = st.draft.icon || "⚡";
    if (ui.studioDesc) ui.studioDesc.value = st.draft.desc || "";
    if (ui.studioPublishBtn) {
      ui.studioPublishBtn.textContent = st.editingServerId ? "💾 保存更新线上图" : "🚀 发布到班级图库";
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

  function switchPaletteTab(tabId) {
    st.activeTab = tabId;
    ui.paletteTabs?.querySelectorAll(".gm-tab-btn").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.gmTab === tabId);
    });
    ui.studioModal?.querySelectorAll(".gm-palette-panel").forEach((p) => {
      p.classList.toggle("is-active", p.dataset.gmPanel === tabId);
    });
    if (ui.paletteHint) {
      if (tabId === "traps") {
        ui.paletteHint.innerHTML = "✋ <b>拖到画布松手</b>即可放置陷阱（最多 24 个）！点画布物体随时拖动，<b>右键秒删</b>。";
      } else if (tabId === "platforms") {
        ui.paletteHint.innerHTML = "🧱 <b>拖积木到画布</b>放标准台，或在画布空白处<b>横向拉动</b>自由画任意宽度平台！";
      } else if (tabId === "props") {
        ui.paletteHint.innerHTML = "✨ <b>直接拖素材模型</b>放到画布！放 2 个以上星门自动串联互传，风道助你起飞！";
      } else {
        ui.paletteHint.innerHTML = "🖼️ 点击任意全景图立即切换场景背景，不破坏你已搭好的平台与陷阱！";
      }
    }
    renderAllPaletteThumbnails(performance.now());
  }

  function setBrush(kind, id, label) {
    st.brush = { kind, id, label };
    if (kind === "platform") st.material = id;
    ui.studioModal?.querySelectorAll(".gm-asset-card").forEach((el) => {
      const match = el.dataset.brushKind === kind && el.dataset.brushId === id;
      el.classList.toggle("is-active", match);
    });
  }

  function highlightActiveBg() {
    const cur = st.draft?.bgId || "";
    ui.bgsWrap?.querySelectorAll(".gm-bg-chip").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.bgId === cur);
    });
  }

  function renderAllPaletteThumbnails(now = 0) {
    const R = window.GunMayhemRenderer;
    if (!R || typeof R.drawAssetPreview !== "function") return;
    for (const item of st.previewCanvases) {
      const g = item.canvas.getContext("2d");
      if (!g) continue;
      R.drawAssetPreview(g, item.canvas.width, item.canvas.height, item.kind, item.subId, now);
    }
  }

  /* ---- 构造可直观看到素材模型、直接拖到画布的卡片 ---- */
  function createDraggableAssetCard({ brushKind, brushId, previewKind, subId, name, tag, tagTone, tip }) {
    const card = document.createElement("div");
    card.className = "gm-asset-card";
    card.dataset.brushKind = brushKind;
    card.dataset.brushId = brushId;
    card.title = tip || name;
    card.setAttribute("role", "button");
    card.tabIndex = 0;

    const previewBox = document.createElement("div");
    previewBox.className = "gm-asset-preview-box";
    const cv = document.createElement("canvas");
    cv.width = 124;
    cv.height = 54;
    previewBox.appendChild(cv);
    card.appendChild(previewBox);
    st.previewCanvases.push({ canvas: cv, kind: previewKind, subId });

    const meta = document.createElement("div");
    meta.className = "gm-asset-meta";
    const nm = document.createElement("span");
    nm.className = "gm-asset-name";
    nm.textContent = name;
    meta.appendChild(nm);
    if (tag) {
      const tg = document.createElement("span");
      tg.className = `gm-asset-tag${tagTone ? " " + tagTone : ""}`;
      tg.textContent = tag;
      meta.appendChild(tg);
    }
    card.appendChild(meta);

    // 按住直接拖拽素材模型到画布松手放置，或轻点选中为当前画笔！
    card.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      st.paletteDrag = {
        brushKind, brushId, previewKind, subId, label: name,
        startX: ev.clientX, startY: ev.clientY,
        active: false, overCanvas: false, worldX: WORLD.width / 2, worldY: WORLD.height / 2
      };
    });

    card.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        setBrush(brushKind, brushId, name);
      }
    });

    return card;
  }

  function buildStudioPalettes() {
    // 1. 陷阱机关 10 格可视化素材模型
    if (ui.trapsWrap && ui.trapsWrap.childElementCount === 0) {
      for (const tr of TRAP_CARDS) {
        ui.trapsWrap.appendChild(createDraggableAssetCard({
          brushKind: "trap",
          brushId: tr.id,
          previewKind: "trap",
          subId: tr.id,
          name: tr.name,
          tag: tr.tag,
          tagTone: tr.tagTone,
          tip: tr.tip
        }));
      }
    }

    // 2. 12 种平台积木材质可视化素材模型
    if (ui.materialsWrap && ui.materialsWrap.childElementCount === 0) {
      for (const m of PLATFORM_STYLES) {
        const tag = m.defaultDestructible ? "可碎" : (m.defaultIce ? "滑冰" : "稳固");
        const tagTone = m.defaultDestructible ? "is-hot" : (m.defaultIce ? "" : "is-gold");
        ui.materialsWrap.appendChild(createDraggableAssetCard({
          brushKind: "platform",
          brushId: m.id,
          previewKind: "platform",
          subId: m.id,
          name: m.name,
          tag,
          tagTone,
          tip: `拖到画布放置「${m.name}」平台，或在画布空白处横向拉动画出自定义宽度`
        }));
      }
    }

    // 3. 9 种互动道具与 pixelfx 动态装饰可视化素材模型
    if (ui.propsWrap && ui.propsWrap.childElementCount === 0) {
      for (const pr of PROP_CARDS) {
        ui.propsWrap.appendChild(createDraggableAssetCard({
          brushKind: "prop_tool",
          brushId: pr.id,
          previewKind: pr.previewKind,
          subId: pr.subId,
          name: pr.name,
          tag: pr.tag,
          tagTone: pr.tagTone,
          tip: pr.tip
        }));
      }
    }

    // 4. 15 套场景背景缩略图网格
    if (ui.bgsWrap && ui.bgsWrap.childElementCount === 0) {
      for (const bg of MAP_BACKGROUNDS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gm-bg-chip";
        btn.dataset.bgId = bg.id;
        btn.title = bg.name;
        if (bg.thumb) {
          const img = document.createElement("img");
          img.src = `${bg.thumb}?v=${GM_VER}`;
          img.alt = bg.name;
          img.loading = "lazy";
          btn.appendChild(img);
        } else {
          const sw = document.createElement("span");
          sw.className = `gm-bg-swatch tone-${bg.theme}`;
          sw.textContent = bg.badge;
          btn.appendChild(sw);
        }
        const lb = document.createElement("span");
        lb.textContent = bg.name;
        btn.appendChild(lb);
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
        ui.bgsWrap.appendChild(btn);
      }
    }

    // 5. 4 套快捷模板下拉菜单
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
      `⚙️ 陷阱 ${d.contraptions.length}/${CUSTOM_MAP_LIMITS.maxContraptions} · ` +
      `🧱 平台 ${d.platforms.length}/${CUSTOM_MAP_LIMITS.maxPlatforms} · ` +
      `🟠 弹跳 ${d.bouncePads.length}/${CUSTOM_MAP_LIMITS.maxBouncePads} · ` +
      `🌀 传送门 ${d.portals.length}/${CUSTOM_MAP_LIMITS.maxPortals} · ` +
      `💨 风道 ${d.updrafts.length}/${CUSTOM_MAP_LIMITS.maxUpdrafts} · ` +
      `📍 出生 ${d.spawns.length}`;
  }

  /* ---- 统一放置逻辑（同时服务于「素材卡片拖拽松手」与「画布单击放置」） ---- */
  function placeAssetAt(brushKind, brushId, rawX, rawY) {
    const d = st.draft;
    if (!d) return false;
    const x = snap(clamp(rawX, 50, WORLD.width - 50));
    const y = snap(clamp(rawY, 100, WORLD.height - 50));

    if (brushKind === "platform") {
      if (d.platforms.length >= CUSTOM_MAP_LIMITS.maxPlatforms) {
        toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxPlatforms} 块平台`, "info");
        return false;
      }
      const mat = PLATFORM_STYLE_BY_ID[brushId] || PLATFORM_STYLE_BY_ID.stone;
      const w = 220;
      const px = clamp(snap(x - w / 2), 20, WORLD.width - w - 20);
      const py = clamp(y, 110, WORLD.height - 60);
      pushUndo();
      d.platforms.push({
        id: `cp_${Date.now().toString(36)}`,
        x: px, y: py, w, h: 22,
        style: mat.id,
        ice: mat.defaultIce,
        destructible: mat.defaultDestructible,
        ...(mat.defaultDestructible ? { maxHp: 60, material: mat.material } : {})
      });
      st.selected = { kind: "platform", index: d.platforms.length - 1 };
    } else if (brushKind === "trap") {
      if (d.contraptions.length >= CUSTOM_MAP_LIMITS.maxContraptions) {
        toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxContraptions} 个陷阱机关`, "info");
        return false;
      }
      const cid = `cc_${Date.now().toString(36)}_${Math.floor(Math.random() * 99)}`;
      pushUndo();
      if (brushId === "spikes") {
        const w = 120;
        d.contraptions.push({ id: cid, type: "spikes", x: clamp(snap(x - w / 2), 30, WORLD.width - w - 30), y: clamp(y - 18, 120, WORLD.height - 40), w, h: 18 });
      } else if (brushId === "bumper") {
        d.contraptions.push({ id: cid, type: "bumper", x: clamp(x, 70, WORLD.width - 70), y: clamp(y, 110, WORLD.height - 80), radius: 34, power: 1320 });
      } else if (brushId === "tesla_coil") {
        d.contraptions.push({ id: cid, type: "tesla_coil", x: clamp(x, 70, WORLD.width - 70), y: clamp(y, 140, WORLD.height - 50), radius: 140, periodMs: 3600, phase: (d.contraptions.length * 0.25) % 1 });
      } else if (brushId === "flame_vent") {
        const dir = x > WORLD.width * 0.6 ? "left" : "right";
        d.contraptions.push({ id: cid, type: "flame_vent", x: clamp(x, 60, WORLD.width - 60), y: clamp(y, 120, WORLD.height - 50), dir, length: 230, periodMs: 3600, phase: (d.contraptions.length * 0.2) % 1 });
      } else if (brushId === "moving_plat") {
        const x0 = clamp(snap(x - 80), 40, WORLD.width - 200);
        const x1 = clamp(x0 + 300, 40, WORLD.width - 200);
        d.contraptions.push({ id: cid, type: "moving_plat", x0, y0: clamp(y, 140, WORLD.height - 70), x1, y1: clamp(y, 140, WORLD.height - 70), w: 160, h: 20, periodMs: 4600, phase: 0, style: st.material || "gold" });
      } else if (brushId === "pendulum") {
        d.contraptions.push({ id: cid, type: "pendulum", pivotX: clamp(x, 160, WORLD.width - 160), pivotY: clamp(y, 40, 220), length: 440, radius: 42, maxAngle: 1.0, periodMs: 3600, phase: 0 });
      } else if (brushId === "sawblade") {
        const x0 = clamp(snap(x - 160), 80, WORLD.width - 200);
        const x1 = clamp(x0 + 340, 120, WORLD.width - 80);
        d.contraptions.push({ id: cid, type: "sawblade", x0, y0: clamp(y, 140, WORLD.height - 70), x1, y1: clamp(y, 140, WORLD.height - 70), radius: 32, periodMs: 5000, phase: 0 });
      } else if (brushId === "crusher") {
        const w = 150, h = 100;
        const topY = clamp(y - 40, 100, 560);
        d.contraptions.push({ id: cid, type: "crusher", x: clamp(snap(x - w / 2), 60, WORLD.width - w - 60), w, h, topY, bottomY: clamp(topY + 210, topY + 80, WORLD.height - h - 40), periodMs: 4200, phase: 0 });
      } else if (brushId === "geyser") {
        d.contraptions.push({ id: cid, type: "geyser", x: clamp(x, 90, WORLD.width - 90), baseY: WORLD.height, maxH: clamp(WORLD.height - y + 60, 260, 720), w: 88, periodMs: 4600, phase: 0.15 });
      } else if (brushId === "laser_spinner") {
        d.contraptions.push({ id: cid, type: "laser_spinner", cx: clamp(x, 180, WORLD.width - 180), cy: clamp(y, 180, WORLD.height - 160), length: 580, periodMs: 6600, cycleMs: 3600, activeRatio: 0.65, phase: 0.3 });
      }
      st.selected = { kind: "contraption", index: d.contraptions.length - 1 };
    } else if (brushKind === "prop_tool") {
      if (brushId === "bouncePad") {
        if (d.bouncePads.length >= CUSTOM_MAP_LIMITS.maxBouncePads) { toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxBouncePads} 个弹跳板`, "info"); return false; }
        pushUndo();
        d.bouncePads.push({ id: `cb_${Date.now().toString(36)}`, x: clamp(snap(x - 38), 30, WORLD.width - 106), y: clamp(y - 14, 140, WORLD.height - 50), w: 76, h: 14, boostVy: -980, boostVx: 0 });
        st.selected = { kind: "bouncePad", index: d.bouncePads.length - 1 };
      } else if (brushId === "portal") {
        if (d.portals.length >= CUSTOM_MAP_LIMITS.maxPortals) { toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxPortals} 个星门传送门`, "info"); return false; }
        pushUndo();
        d.portals.push({ id: `cpt_${Date.now().toString(36)}`, x: clamp(x, 70, WORLD.width - 70), y: clamp(y, 130, WORLD.height - 70) });
        st.selected = { kind: "portal", index: d.portals.length - 1 };
        if (d.portals.length === 1) toast("🌀 再放第 2 个星门即可实现双向瞬移！", "info", 2200);
      } else if (brushId === "updraft") {
        if (d.updrafts.length >= CUSTOM_MAP_LIMITS.maxUpdrafts) { toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxUpdrafts} 个反重力风道`, "info"); return false; }
        pushUndo();
        d.updrafts.push({ id: `cup_${Date.now().toString(36)}`, x: clamp(x, 70, WORLD.width - 70), y: clamp(y, 220, WORLD.height - 40), w: 92, h: 280, boostAccel: 2900 });
        st.selected = { kind: "updraft", index: d.updrafts.length - 1 };
      } else if (brushId === "spawn") {
        if (d.spawns.length >= CUSTOM_MAP_LIMITS.maxSpawns) { toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxSpawns} 个出生点`, "info"); return false; }
        pushUndo();
        d.spawns.push({ x: clamp(snap(x - 16), 60, WORLD.width - 60), y: clamp(snap(y - 24), 80, WORLD.height - 140) });
        st.selected = { kind: "spawn", index: d.spawns.length - 1 };
      } else if (brushId === "crate") {
        if (d.crateAnchors.length >= CUSTOM_MAP_LIMITS.maxCrateAnchors) { toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxCrateAnchors} 个空投落点`, "info"); return false; }
        pushUndo();
        d.crateAnchors.push({ x: clamp(x, 70, WORLD.width - 70), y: clamp(y, 120, WORLD.height - 50) });
        st.selected = { kind: "crate", index: d.crateAnchors.length - 1 };
      } else if (brushId.startsWith("prop_")) {
        if (d.props.length >= CUSTOM_MAP_LIMITS.maxProps) { toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxProps} 个像素装饰`, "info"); return false; }
        pushUndo();
        d.props.push({ id: `cpr_${Date.now().toString(36)}`, propId: brushId, x: clamp(x, 40, WORLD.width - 40), y: clamp(y, 90, WORLD.height - 40), scale: 1.0 });
        st.selected = { kind: "prop", index: d.props.length - 1 };
      }
    }

    st.dropPulse = { x, y, at: performance.now() };
    updateCountsBar();
    renderInspector();
    persistDraftLocal();
    return true;
  }

  /* ---- 选中物体的删除与一键复制 ---- */
  function deleteTarget(target) {
    if (!target || !st.draft) return;
    const { kind, index } = target;
    const d = st.draft;
    pushUndo();
    if (kind === "platform") d.platforms.splice(index, 1);
    else if (kind === "bouncePad") d.bouncePads.splice(index, 1);
    else if (kind === "portal") d.portals.splice(index, 1);
    else if (kind === "updraft") d.updrafts.splice(index, 1);
    else if (kind === "prop") d.props.splice(index, 1);
    else if (kind === "spawn") d.spawns.splice(index, 1);
    else if (kind === "crate") d.crateAnchors.splice(index, 1);
    else if (kind === "contraption") d.contraptions.splice(index, 1);
    if (st.selected && st.selected.kind === kind && st.selected.index === index) st.selected = null;
    else if (st.selected && st.selected.kind === kind && st.selected.index > index) st.selected.index -= 1;
    renderInspector();
    updateCountsBar();
    persistDraftLocal();
  }

  function duplicateSelected() {
    if (!st.selected || !st.draft) return;
    const { kind, index } = st.selected;
    const d = st.draft;
    const nid = `dup_${Date.now().toString(36)}_${Math.floor(Math.random() * 99)}`;
    if (kind === "platform" && d.platforms[index]) {
      if (d.platforms.length >= CUSTOM_MAP_LIMITS.maxPlatforms) { toast("平台已达上限", "info"); return; }
      pushUndo();
      const copy = clone(d.platforms[index]);
      copy.id = nid; copy.x = clamp(copy.x + 40, 20, WORLD.width - copy.w - 20); copy.y = clamp(copy.y - 30, 110, WORLD.height - 60);
      d.platforms.push(copy);
      st.selected = { kind, index: d.platforms.length - 1 };
    } else if (kind === "contraption" && d.contraptions[index]) {
      if (d.contraptions.length >= CUSTOM_MAP_LIMITS.maxContraptions) { toast("陷阱机关已达上限", "info"); return; }
      pushUndo();
      const copy = clone(d.contraptions[index]);
      copy.id = nid;
      if (copy.type === "spikes") copy.x = clamp(copy.x + copy.w + 10, 30, WORLD.width - copy.w - 30);
      else if (copy.type === "bumper" || copy.type === "tesla_coil" || copy.type === "flame_vent" || copy.type === "geyser") copy.x = clamp(copy.x + 80, 70, WORLD.width - 70);
      else if (copy.type === "pendulum") copy.pivotX = clamp(copy.pivotX + 100, 160, WORLD.width - 160);
      else if (copy.type === "laser_spinner") copy.cx = clamp(copy.cx + 100, 180, WORLD.width - 180);
      else if (copy.type === "crusher") copy.x = clamp(copy.x + copy.w + 20, 60, WORLD.width - copy.w - 60);
      else if (copy.type === "moving_plat" || copy.type === "sawblade") {
        copy.y0 = clamp(copy.y0 - 40, 140, WORLD.height - 70);
        copy.y1 = clamp(copy.y1 - 40, 140, WORLD.height - 70);
      }
      d.contraptions.push(copy);
      st.selected = { kind, index: d.contraptions.length - 1 };
    } else if (kind === "bouncePad" && d.bouncePads[index]) {
      if (d.bouncePads.length >= CUSTOM_MAP_LIMITS.maxBouncePads) return;
      pushUndo();
      const copy = clone(d.bouncePads[index]); copy.id = nid; copy.x = clamp(copy.x + 80, 30, WORLD.width - copy.w - 30);
      d.bouncePads.push(copy); st.selected = { kind, index: d.bouncePads.length - 1 };
    } else if (kind === "portal" && d.portals[index]) {
      if (d.portals.length >= CUSTOM_MAP_LIMITS.maxPortals) return;
      pushUndo();
      const copy = clone(d.portals[index]); copy.id = nid; copy.x = clamp(copy.x + 120, 70, WORLD.width - 70);
      d.portals.push(copy); st.selected = { kind, index: d.portals.length - 1 };
    } else if (kind === "updraft" && d.updrafts[index]) {
      if (d.updrafts.length >= CUSTOM_MAP_LIMITS.maxUpdrafts) return;
      pushUndo();
      const copy = clone(d.updrafts[index]); copy.id = nid; copy.x = clamp(copy.x + 100, 70, WORLD.width - 70);
      d.updrafts.push(copy); st.selected = { kind, index: d.updrafts.length - 1 };
    } else if (kind === "prop" && d.props[index]) {
      if (d.props.length >= CUSTOM_MAP_LIMITS.maxProps) return;
      pushUndo();
      const copy = clone(d.props[index]); copy.id = nid; copy.x = clamp(copy.x + 80, 40, WORLD.width - 40);
      d.props.push(copy); st.selected = { kind, index: d.props.length - 1 };
    } else {
      return;
    }
    updateCountsBar();
    renderInspector();
    persistDraftLocal();
  }

  /* ---- 底部上下文属性检查器 ---- */
  function renderInspector() {
    const wrap = ui.studioInspector;
    if (!wrap) return;
    wrap.textContent = "";
    if (!st.selected || !st.draft) {
      const sp = document.createElement("span");
      sp.className = "gm-insp-empty";
      sp.textContent = "💡 提示：直接从左侧拖素材到画布，或点击画布上已有物体来拖动位置、改宽、改方向或按 Ctrl+D 快速复制！右键物体秒删。";
      wrap.appendChild(sp);
      return;
    }

    const { kind, index } = st.selected;
    const d = st.draft;

    const addSlider = (label, min, max, step, val, onChange) => {
      const box = document.createElement("label");
      box.className = "gm-insp-field";
      const sp = document.createElement("span");
      sp.textContent = `${label}: ${val}`;
      const inp = document.createElement("input");
      inp.type = "range";
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(val);
      inp.addEventListener("input", () => {
        const nv = Number(inp.value);
        sp.textContent = `${label}: ${nv}`;
        onChange(nv);
        persistDraftLocal();
      });
      box.appendChild(sp);
      box.appendChild(inp);
      wrap.appendChild(box);
    };

    const addCheck = (label, checked, onChange) => {
      const box = document.createElement("label");
      box.className = "gm-insp-check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!checked;
      cb.addEventListener("change", () => {
        pushUndo();
        onChange(cb.checked);
        persistDraftLocal();
        renderInspector();
      });
      box.appendChild(cb);
      box.appendChild(document.createTextNode(label));
      wrap.appendChild(box);
    };

    const title = document.createElement("strong");
    title.className = "gm-insp-title";
    wrap.appendChild(title);

    if (kind === "platform" && d.platforms[index]) {
      const pl = d.platforms[index];
      const matName = PLATFORM_STYLE_BY_ID[pl.style]?.name || pl.style;
      title.textContent = `🧱 平台 #${index + 1} (${matName})`;
      addSlider("宽度", 60, 1280, 20, pl.w, (v) => { pl.w = clamp(v, 60, WORLD.width - pl.x - 20); });
      addCheck("可破坏", pl.destructible, (v) => {
        pl.destructible = v;
        if (v) { pl.maxHp = pl.maxHp || 60; pl.material = PLATFORM_STYLE_BY_ID[pl.style]?.material || "wood"; }
      });
      if (pl.destructible) {
        addSlider("耐久", 25, 160, 5, pl.maxHp || 60, (v) => { pl.maxHp = v; });
      }
      addCheck("滑冰", pl.ice, (v) => { pl.ice = v; });
    } else if (kind === "contraption" && d.contraptions[index]) {
      const c = d.contraptions[index];
      const info = TRAP_CARDS.find((t) => t.id === c.type);
      title.textContent = `⚙️ ${info ? info.name : c.type}`;
      if (c.type === "spikes") {
        addSlider("宽度", 48, 280, 16, c.w || 120, (v) => { c.w = clamp(v, 48, WORLD.width - c.x - 30); });
      } else if (c.type === "bumper") {
        addSlider("半径", 22, 56, 2, c.radius || 34, (v) => { c.radius = v; });
        addSlider("弹力", 850, 1650, 50, c.power || 1320, (v) => { c.power = v; });
      } else if (c.type === "tesla_coil") {
        addSlider("电圈半径", 85, 220, 5, c.radius || 140, (v) => { c.radius = v; });
        addSlider("放电周期ms", 2000, 7000, 200, c.periodMs || 3600, (v) => { c.periodMs = v; });
      } else if (c.type === "flame_vent") {
        const grp = document.createElement("div");
        grp.className = "gm-insp-dir-group";
        [["left", "⬅️向左"], ["up", "⬆️向上"], ["right", "➡️向右"]].forEach(([dirKey, txt]) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `gm-insp-dir-btn${c.dir === dirKey ? " is-active" : ""}`;
          b.textContent = txt;
          b.addEventListener("click", () => {
            pushUndo();
            c.dir = dirKey;
            persistDraftLocal();
            renderInspector();
          });
          grp.appendChild(b);
        });
        wrap.appendChild(grp);
        addSlider("火柱长度", 120, 360, 10, c.length || 230, (v) => { c.length = v; });
        addSlider("喷发周期ms", 2000, 7000, 200, c.periodMs || 3600, (v) => { c.periodMs = v; });
      } else if (c.type === "moving_plat") {
        addSlider("宽度", 100, 320, 20, c.w, (v) => { c.w = v; });
        addSlider("往返周期ms", 2000, 10000, 200, c.periodMs, (v) => { c.periodMs = v; });
      } else if (c.type === "pendulum") {
        addSlider("摆长", 200, 720, 20, c.length, (v) => { c.length = v; });
        addSlider("摆速周期ms", 2000, 8000, 200, c.periodMs, (v) => { c.periodMs = v; });
      } else if (c.type === "sawblade") {
        addSlider("锯半径", 22, 48, 2, c.radius || 34, (v) => { c.radius = v; });
        addSlider("巡航周期ms", 2000, 9000, 200, c.periodMs, (v) => { c.periodMs = v; });
      } else if (c.type === "crusher") {
        addSlider("砸落行程", 90, 460, 20, c.bottomY - c.topY, (v) => { c.bottomY = clamp(c.topY + v, c.topY + 80, WORLD.height - c.h - 40); });
        addSlider("砸地周期ms", 2400, 8000, 200, c.periodMs, (v) => { c.periodMs = v; });
      } else if (c.type === "geyser") {
        addSlider("喷高", 240, 860, 20, c.maxH, (v) => { c.maxH = v; });
        addSlider("喷发周期ms", 2400, 8000, 200, c.periodMs, (v) => { c.periodMs = v; });
      } else if (c.type === "laser_spinner") {
        addSlider("光束长", 240, 960, 20, c.length, (v) => { c.length = v; });
        addSlider("旋转周期ms", 3000, 12000, 300, c.periodMs, (v) => { c.periodMs = v; });
      }
    } else if (kind === "bouncePad" && d.bouncePads[index]) {
      const b = d.bouncePads[index];
      title.textContent = `🟠 弹跳板 #${index + 1}`;
      addSlider("上弹力", 650, 1150, 20, Math.abs(b.boostVy), (v) => { b.boostVy = -v; });
      addSlider("横向推力", -480, 480, 20, b.boostVx || 0, (v) => { b.boostVx = v; });
    } else if (kind === "portal" && d.portals[index]) {
      title.textContent = `🌀 星门 #${index + 1}（2个以上自动串联互传）`;
    } else if (kind === "updraft" && d.updrafts[index]) {
      const u = d.updrafts[index];
      title.textContent = `💨 反重力风道 #${index + 1}`;
      addSlider("宽度", 60, 150, 10, u.w, (v) => { u.w = v; });
      addSlider("风柱高度", 140, 500, 20, u.h, (v) => { u.h = v; });
    } else if (kind === "prop" && d.props[index]) {
      const pr = d.props[index];
      title.textContent = `✨ 像素装饰`;
      addSlider("缩放%", 70, 150, 10, Math.round((pr.scale || 1) * 100), (v) => { pr.scale = v / 100; });
    } else if (kind === "spawn") {
      title.textContent = `📍 角色出生点 #${index + 1}`;
    } else if (kind === "crate") {
      title.textContent = `📦 空投落点 #${index + 1}`;
    }

    const actBox = document.createElement("div");
    actBox.className = "gm-insp-actions";
    if (kind !== "spawn" && kind !== "crate") {
      const dupBtn = document.createElement("button");
      dupBtn.type = "button";
      dupBtn.className = "gm-insp-dup-btn";
      dupBtn.textContent = "📋 复制一份";
      dupBtn.title = "快捷键 Ctrl+D";
      dupBtn.addEventListener("click", duplicateSelected);
      actBox.appendChild(dupBtn);
    }
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "gm-insp-del-btn";
    delBtn.textContent = "🗑️ 删除";
    delBtn.addEventListener("click", () => deleteTarget(st.selected));
    actBox.appendChild(delBtn);
    wrap.appendChild(actBox);
  }

  /* ---- 坐标换算与高精度命中检测 ---- */
  function clientToWorld(clientX, clientY) {
    const r = ui.studioCanvas.getBoundingClientRect();
    const inside = clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    return {
      inside,
      x: clamp(((clientX - r.left) / Math.max(1, r.width)) * WORLD.width, 0, WORLD.width),
      y: clamp(((clientY - r.top) / Math.max(1, r.height)) * WORLD.height, 0, WORLD.height)
    };
  }

  function hitTest(wx, wy) {
    const d = st.draft;
    if (!d) return null;

    // 优先检测可拖拽的终点手柄与缩放手柄
    for (let i = d.contraptions.length - 1; i >= 0; i--) {
      const c = d.contraptions[i];
      if (c.type === "moving_plat" && Math.hypot(wx - (c.x1 + c.w / 2), wy - (c.y1 + c.h / 2)) <= 24) {
        return { kind: "contraption", index: i, part: "end" };
      }
      if (c.type === "sawblade" && Math.hypot(wx - c.x1, wy - c.y1) <= 24) {
        return { kind: "contraption", index: i, part: "end" };
      }
    }
    for (let i = d.platforms.length - 1; i >= 0; i--) {
      const pl = d.platforms[i];
      if (wx >= pl.x + pl.w - 14 && wx <= pl.x + pl.w + 14 && wy >= pl.y - 8 && wy <= pl.y + pl.h + 8) {
        return { kind: "platform", index: i, part: "resize_w" };
      }
    }
    for (let i = d.contraptions.length - 1; i >= 0; i--) {
      const c = d.contraptions[i];
      if (c.type === "spikes" && wx >= c.x + c.w - 12 && wx <= c.x + c.w + 12 && wy >= c.y - 10 && wy <= c.y + c.h + 10) {
        return { kind: "contraption", index: i, part: "resize_w" };
      }
    }

    // 上层物件：出生点、空投、传送门、弹跳板、陷阱、装饰、风道、平台
    for (let i = d.spawns.length - 1; i >= 0; i--) {
      const sp = d.spawns[i];
      if (wx >= sp.x - 6 && wx <= sp.x + 38 && wy >= sp.y - 6 && wy <= sp.y + 54) return { kind: "spawn", index: i, part: "body" };
    }
    for (let i = d.crateAnchors.length - 1; i >= 0; i--) {
      const cr = d.crateAnchors[i];
      if (Math.hypot(wx - cr.x, wy - (cr.y - 14)) <= 24) return { kind: "crate", index: i, part: "body" };
    }
    for (let i = d.portals.length - 1; i >= 0; i--) {
      const pt = d.portals[i];
      if (Math.hypot(wx - pt.x, wy - (pt.y - 34)) <= 42) return { kind: "portal", index: i, part: "body" };
    }
    for (let i = d.bouncePads.length - 1; i >= 0; i--) {
      const b = d.bouncePads[i];
      if (wx >= b.x - 6 && wx <= b.x + b.w + 6 && wy >= b.y - 10 && wy <= b.y + 22) return { kind: "bouncePad", index: i, part: "body" };
    }
    for (let i = d.contraptions.length - 1; i >= 0; i--) {
      const c = d.contraptions[i];
      if (c.type === "spikes" && wx >= c.x - 6 && wx <= c.x + c.w + 6 && wy >= c.y - 10 && wy <= c.y + c.h + 10) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "bumper" && Math.hypot(wx - c.x, wy - c.y) <= (c.radius || 34) + 12) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "tesla_coil" && Math.hypot(wx - c.x, wy - (c.y - 26)) <= 36) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "flame_vent" && Math.hypot(wx - c.x, wy - c.y) <= 30) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "moving_plat" && wx >= c.x0 - 6 && wx <= c.x0 + c.w + 6 && wy >= c.y0 - 10 && wy <= c.y0 + c.h + 10) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "pendulum" && Math.hypot(wx - c.pivotX, wy - c.pivotY) <= 44) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "sawblade" && Math.hypot(wx - c.x0, wy - c.y0) <= (c.radius || 32) + 14) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "crusher" && wx >= c.x && wx <= c.x + c.w && wy >= c.topY && wy <= c.topY + c.h) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "geyser" && wx >= c.x - c.w / 2 && wx <= c.x + c.w / 2 && wy >= WORLD.height - c.maxH) return { kind: "contraption", index: i, part: "body" };
      if (c.type === "laser_spinner" && Math.hypot(wx - c.cx, wy - c.cy) <= 44) return { kind: "contraption", index: i, part: "body" };
    }
    for (let i = d.props.length - 1; i >= 0; i--) {
      const pr = d.props[i];
      if (Math.hypot(wx - pr.x, wy - (pr.y - 28)) <= 34) return { kind: "prop", index: i, part: "body" };
    }
    for (let i = d.updrafts.length - 1; i >= 0; i--) {
      const u = d.updrafts[i];
      if (wx >= u.x - u.w / 2 && wx <= u.x + u.w / 2 && wy >= u.y - u.h && wy <= u.y + 12) return { kind: "updraft", index: i, part: "body" };
    }
    for (let i = d.platforms.length - 1; i >= 0; i--) {
      const pl = d.platforms[i];
      if (wx >= pl.x && wx <= pl.x + pl.w && wy >= pl.y - 6 && wy <= pl.y + pl.h + 8) return { kind: "platform", index: i, part: "body" };
    }
    return null;
  }

  /* ---- 全局素材卡片拖拽 -> 画布放置交互 ---- */
  function hideDragGhost() {
    if (ui.dragGhost) ui.dragGhost.style.display = "none";
    ui.canvasWrap?.classList.remove("is-drop-ready");
  }

  window.addEventListener("pointermove", (ev) => {
    const pd = st.paletteDrag;
    if (!pd) return;
    if (!pd.active) {
      if (Math.hypot(ev.clientX - pd.startX, ev.clientY - pd.startY) < 6) return;
      pd.active = true;
      setBrush(pd.brushKind, pd.brushId, pd.label);
      if (ui.dragGhost && ui.dragGhostCanvas) {
        const g = ui.dragGhostCanvas.getContext("2d");
        if (g && window.GunMayhemRenderer?.drawAssetPreview) {
          window.GunMayhemRenderer.drawAssetPreview(g, ui.dragGhostCanvas.width, ui.dragGhostCanvas.height, pd.previewKind, pd.subId, performance.now());
        }
        if (ui.dragGhostLabel) ui.dragGhostLabel.textContent = pd.label;
        ui.dragGhost.style.display = "flex";
      }
    }
    if (ui.dragGhost) {
      ui.dragGhost.style.left = `${ev.clientX}px`;
      ui.dragGhost.style.top = `${ev.clientY}px`;
    }
    const cw = clientToWorld(ev.clientX, ev.clientY);
    pd.overCanvas = cw.inside;
    pd.worldX = snap(cw.x);
    pd.worldY = snap(cw.y);
    ui.canvasWrap?.classList.toggle("is-drop-ready", cw.inside);
  });

  window.addEventListener("pointerup", (ev) => {
    const pd = st.paletteDrag;
    if (!pd) return;
    st.paletteDrag = null;
    hideDragGhost();

    if (pd.active) {
      const cw = clientToWorld(ev.clientX, ev.clientY);
      if (cw.inside) {
        placeAssetAt(pd.brushKind, pd.brushId, cw.x, cw.y);
      }
    } else {
      // 轻点卡片：选中为当前画笔；若是积木卡片且当前画布正选中了一块平台，顺手直接给平台换材质！
      setBrush(pd.brushKind, pd.brushId, pd.label);
      if (pd.brushKind === "platform" && st.selected?.kind === "platform") {
        const pl = st.draft?.platforms?.[st.selected.index];
        const def = PLATFORM_STYLE_BY_ID[pd.brushId];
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
  });

  /* ---- 画布零切换手感交互：点已有物体随时拖、右键秒删、空白处画平台/放当前素材 ---- */
  ui.studioCanvas.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    if (!st.open || !st.draft) return;
    const pt = clientToWorld(ev.clientX, ev.clientY);
    const hit = hitTest(pt.x, pt.y);
    if (hit) deleteTarget(hit);
  });

  ui.studioCanvas.addEventListener("pointerdown", (ev) => {
    if (!st.open || !st.draft || ev.button !== 0) return;
    const pt = clientToWorld(ev.clientX, ev.clientY);
    const hit = hitTest(pt.x, pt.y);

    if (hit) {
      // 任何时候点中画布已有物体 -> 立刻选中并开始流畅拖动/调宽/拉轨道！
      st.selected = { kind: hit.kind, index: hit.index };
      renderInspector();
      const d = st.draft;
      let orig = null;
      if (hit.kind === "platform") orig = clone(d.platforms[hit.index]);
      else if (hit.kind === "bouncePad") orig = clone(d.bouncePads[hit.index]);
      else if (hit.kind === "portal") orig = clone(d.portals[hit.index]);
      else if (hit.kind === "updraft") orig = clone(d.updrafts[hit.index]);
      else if (hit.kind === "prop") orig = clone(d.props[hit.index]);
      else if (hit.kind === "spawn") orig = clone(d.spawns[hit.index]);
      else if (hit.kind === "crate") orig = clone(d.crateAnchors[hit.index]);
      else if (hit.kind === "contraption") orig = clone(d.contraptions[hit.index]);
      pushUndo();
      st.canvasDrag = {
        mode: hit.part === "resize_w" ? "resize_w" : (hit.part === "end" ? "move_end" : "move"),
        startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y, orig
      };
      try { ui.studioCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
      return;
    }

    // 点击空白画布：若当前画笔是积木平台 -> 横向拖拽画任意宽度平台；否则立即放置当前选中的陷阱/道具！
    if (st.brush.kind === "platform") {
      if (st.draft.platforms.length >= CUSTOM_MAP_LIMITS.maxPlatforms) {
        toast(`最多放置 ${CUSTOM_MAP_LIMITS.maxPlatforms} 块平台`, "info");
        return;
      }
      const sx = snap(pt.x);
      const sy = clamp(snap(pt.y), 110, WORLD.height - 60);
      st.canvasDrag = { mode: "draw_plat", startX: sx, startY: sy, curX: sx, curY: sy };
      try { ui.studioCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
    } else {
      placeAssetAt(st.brush.kind, st.brush.id, pt.x, pt.y);
    }
  });

  ui.studioCanvas.addEventListener("pointermove", (ev) => {
    if (!st.open || !st.draft) return;
    const pt = clientToWorld(ev.clientX, ev.clientY);
    st.hoverPt = { x: snap(pt.x), y: snap(pt.y) };

    if (!st.canvasDrag) {
      st.hovered = hitTest(pt.x, pt.y);
      if (st.hovered?.part === "resize_w") ui.studioCanvas.style.cursor = "ew-resize";
      else if (st.hovered) ui.studioCanvas.style.cursor = "grab";
      else ui.studioCanvas.style.cursor = "crosshair";
      return;
    }

    ui.studioCanvas.style.cursor = st.canvasDrag.mode === "resize_w" ? "ew-resize" : "grabbing";
    st.canvasDrag.curX = snap(pt.x);
    st.canvasDrag.curY = snap(pt.y);

    if (st.canvasDrag.mode === "draw_plat") return;
    if (!st.selected) return;

    const { kind, index } = st.selected;
    const d = st.draft;
    const dx = pt.x - st.canvasDrag.startX;
    const dy = pt.y - st.canvasDrag.startY;
    const o = st.canvasDrag.orig;

    if (st.canvasDrag.mode === "resize_w") {
      if (kind === "platform" && d.platforms[index]) {
        d.platforms[index].w = clamp(snap(o.w + dx), 60, WORLD.width - d.platforms[index].x - 20);
      } else if (kind === "contraption" && d.contraptions[index]?.type === "spikes") {
        d.contraptions[index].w = clamp(snap(o.w + dx), 48, Math.min(280, WORLD.width - d.contraptions[index].x - 30));
      }
      renderInspector();
    } else if (st.canvasDrag.mode === "move_end" && kind === "contraption" && d.contraptions[index]) {
      const c = d.contraptions[index];
      if (c.type === "moving_plat") {
        c.x1 = clamp(snap(pt.x - c.w / 2), 40, WORLD.width - c.w - 40);
        c.y1 = clamp(snap(pt.y - c.h / 2), 130, WORLD.height - 70);
      } else if (c.type === "sawblade") {
        c.x1 = clamp(snap(pt.x), 80, WORLD.width - 80);
        c.y1 = clamp(snap(pt.y), 140, WORLD.height - 70);
      }
    } else if (st.canvasDrag.mode === "move") {
      if (kind === "platform" && d.platforms[index]) {
        d.platforms[index].x = clamp(snap(o.x + dx), 20, WORLD.width - o.w - 20);
        d.platforms[index].y = clamp(snap(o.y + dy), 110, WORLD.height - 60);
      } else if (kind === "bouncePad" && d.bouncePads[index]) {
        d.bouncePads[index].x = clamp(snap(o.x + dx), 30, WORLD.width - o.w - 30);
        d.bouncePads[index].y = clamp(snap(o.y + dy), 140, WORLD.height - 50);
      } else if (kind === "portal" && d.portals[index]) {
        d.portals[index].x = clamp(snap(o.x + dx), 70, WORLD.width - 70);
        d.portals[index].y = clamp(snap(o.y + dy), 130, WORLD.height - 70);
      } else if (kind === "updraft" && d.updrafts[index]) {
        d.updrafts[index].x = clamp(snap(o.x + dx), 70, WORLD.width - 70);
        d.updrafts[index].y = clamp(snap(o.y + dy), 220, WORLD.height - 40);
      } else if (kind === "prop" && d.props[index]) {
        d.props[index].x = clamp(snap(o.x + dx), 40, WORLD.width - 40);
        d.props[index].y = clamp(snap(o.y + dy), 90, WORLD.height - 40);
      } else if (kind === "spawn" && d.spawns[index]) {
        d.spawns[index].x = clamp(snap(o.x + dx), 60, WORLD.width - 60);
        d.spawns[index].y = clamp(snap(o.y + dy), 80, WORLD.height - 140);
      } else if (kind === "crate" && d.crateAnchors[index]) {
        d.crateAnchors[index].x = clamp(snap(o.x + dx), 70, WORLD.width - 70);
        d.crateAnchors[index].y = clamp(snap(o.y + dy), 120, WORLD.height - 50);
      } else if (kind === "contraption" && d.contraptions[index]) {
        const c = d.contraptions[index];
        if (c.type === "spikes") {
          c.x = clamp(snap(o.x + dx), 30, WORLD.width - o.w - 30);
          c.y = clamp(snap(o.y + dy), 120, WORLD.height - 40);
        } else if (c.type === "bumper") {
          c.x = clamp(snap(o.x + dx), 70, WORLD.width - 70);
          c.y = clamp(snap(o.y + dy), 110, WORLD.height - 80);
        } else if (c.type === "tesla_coil") {
          c.x = clamp(snap(o.x + dx), 70, WORLD.width - 70);
          c.y = clamp(snap(o.y + dy), 140, WORLD.height - 50);
        } else if (c.type === "flame_vent") {
          c.x = clamp(snap(o.x + dx), 50, WORLD.width - 50);
          c.y = clamp(snap(o.y + dy), 120, WORLD.height - 50);
        } else if (c.type === "moving_plat") {
          const sx = clamp(snap(o.x0 + dx), 40, WORLD.width - o.w - 40) - o.x0;
          const sy = clamp(snap(o.y0 + dy), 130, WORLD.height - 70) - o.y0;
          c.x0 = o.x0 + sx; c.y0 = o.y0 + sy;
          c.x1 = clamp(o.x1 + sx, 40, WORLD.width - o.w - 40);
          c.y1 = clamp(o.y1 + sy, 130, WORLD.height - 70);
        } else if (c.type === "pendulum") {
          c.pivotX = clamp(snap(o.pivotX + dx), 160, WORLD.width - 160);
          c.pivotY = clamp(snap(o.pivotY + dy), 20, 260);
        } else if (c.type === "sawblade") {
          const sx = clamp(snap(o.x0 + dx), 80, WORLD.width - 80) - o.x0;
          const sy = clamp(snap(o.y0 + dy), 140, WORLD.height - 70) - o.y0;
          c.x0 = o.x0 + sx; c.y0 = o.y0 + sy;
          c.x1 = clamp(o.x1 + sx, 80, WORLD.width - 80);
          c.y1 = clamp(o.y1 + sy, 140, WORLD.height - 70);
        } else if (c.type === "crusher") {
          const span = o.bottomY - o.topY;
          c.x = clamp(snap(o.x + dx), 60, WORLD.width - o.w - 60);
          c.topY = clamp(snap(o.topY + dy), 90, 620);
          c.bottomY = clamp(c.topY + span, c.topY + 70, WORLD.height - o.h - 40);
        } else if (c.type === "geyser") {
          c.x = clamp(snap(o.x + dx), 90, WORLD.width - 90);
        } else if (c.type === "laser_spinner") {
          c.cx = clamp(snap(o.cx + dx), 180, WORLD.width - 180);
          c.cy = clamp(snap(o.cy + dy), 180, WORLD.height - 160);
        }
      }
    }
  });

  ui.studioCanvas.addEventListener("pointerleave", () => {
    st.hoverPt = null;
    st.hovered = null;
  });

  ui.studioCanvas.addEventListener("pointerup", () => {
    if (!st.canvasDrag || !st.draft) return;
    if (st.canvasDrag.mode === "draw_plat") {
      const minX = Math.min(st.canvasDrag.startX, st.canvasDrag.curX);
      const maxX = Math.max(st.canvasDrag.startX, st.canvasDrag.curX);
      const w = maxX - minX < 36 ? 220 : clamp(maxX - minX, 80, 960);
      const x = maxX - minX < 36 ? clamp(snap(st.canvasDrag.startX - w / 2), 20, WORLD.width - w - 20) : clamp(minX, 20, WORLD.width - w - 20);
      const y = clamp(st.canvasDrag.startY, 110, WORLD.height - 60);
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
      st.dropPulse = { x: x + w / 2, y, at: performance.now() };
      updateCountsBar();
      renderInspector();
    }
    st.canvasDrag = null;
    persistDraftLocal();
  });

  /* ---- 辅助：绘制单个对象的轮廓高亮框 ---- */
  function drawItemHighlight(kind, index, color, solid = false) {
    const d = st.draft;
    if (!d) return;
    sCtx.save();
    sCtx.strokeStyle = color;
    sCtx.lineWidth = solid ? 2.5 : 3;
    if (!solid) sCtx.setLineDash([7, 4]);

    if (kind === "platform" && d.platforms[index]) {
      const pl = d.platforms[index];
      sCtx.strokeRect(pl.x - 4, pl.y - 4, pl.w + 8, pl.h + 8);
      if (!solid) {
        sCtx.setLineDash([]);
        sCtx.fillStyle = "#f97316";
        sCtx.fillRect(pl.x + pl.w - 6, pl.y - 5, 12, pl.h + 10);
      }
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
      if (c.type === "spikes") {
        sCtx.strokeRect(c.x - 4, c.y - 4, c.w + 8, c.h + 8);
        if (!solid) {
          sCtx.setLineDash([]);
          sCtx.fillStyle = "#f97316";
          sCtx.fillRect(c.x + c.w - 5, c.y - 4, 10, c.h + 8);
        }
      } else if (c.type === "bumper") {
        sCtx.beginPath(); sCtx.arc(c.x, c.y, (c.radius || 34) + 8, 0, Math.PI * 2); sCtx.stroke();
      } else if (c.type === "tesla_coil") {
        sCtx.beginPath(); sCtx.arc(c.x, c.y - 34, c.radius || 140, 0, Math.PI * 2); sCtx.stroke();
      } else if (c.type === "flame_vent") {
        sCtx.beginPath(); sCtx.arc(c.x, c.y, 28, 0, Math.PI * 2); sCtx.stroke();
      } else if (c.type === "moving_plat") {
        sCtx.strokeRect(c.x0 - 4, c.y0 - 4, c.w + 8, c.h + 8);
      } else if (c.type === "pendulum") {
        sCtx.beginPath(); sCtx.arc(c.pivotX, c.pivotY, 34, 0, Math.PI * 2); sCtx.stroke();
      } else if (c.type === "sawblade") {
        sCtx.beginPath(); sCtx.arc(c.x0, c.y0, (c.radius || 32) + 8, 0, Math.PI * 2); sCtx.stroke();
      } else if (c.type === "crusher") {
        sCtx.strokeRect(c.x - 4, c.topY - 4, c.w + 8, c.h + 8);
      } else if (c.type === "geyser") {
        sCtx.strokeRect(c.x - c.w / 2 - 4, WORLD.height - c.maxH, c.w + 8, c.maxH);
      } else if (c.type === "laser_spinner") {
        sCtx.beginPath(); sCtx.arc(c.cx, c.cy, 38, 0, Math.PI * 2); sCtx.stroke();
      }
    }
    sCtx.restore();
  }

  /* ---- 实时动画预览画布渲染 ---- */
  function renderStudioCanvas(now) {
    st.rafId = null;
    if (!st.open || !st.draft) return;
    st.rafId = window.requestAnimationFrame(renderStudioCanvas);

    // 定期刷新左侧 pixelfx 道具缩略图（让传送门/火把/水晶在素材库里也能活起来！）
    if (now - st.lastPreviewTick > 140) {
      st.lastPreviewTick = now;
      if (st.activeTab === "props") renderAllPaletteThumbnails(now);
    }

    const d = st.draft;
    const R = window.GunMayhemRenderer;
    sCtx.clearRect(0, 0, WORLD.width, WORLD.height);

    // 1. 背景
    if (R) R.renderMapBackdropTo(sCtx, d, false);
    else { sCtx.fillStyle = "#0f172a"; sCtx.fillRect(0, 0, WORLD.width, WORLD.height); }

    // 2. 对齐网格
    if (st.gridSnap) {
      sCtx.save();
      sCtx.strokeStyle = "rgba(255, 255, 255, 0.055)";
      sCtx.lineWidth = 1;
      for (let gx = 40; gx < WORLD.width; gx += 40) {
        sCtx.beginPath(); sCtx.moveTo(gx, 0); sCtx.lineTo(gx, WORLD.height); sCtx.stroke();
      }
      for (let gy = 40; gy < WORLD.height; gy += 40) {
        sCtx.beginPath(); sCtx.moveTo(0, gy); sCtx.lineTo(WORLD.width, gy); sCtx.stroke();
      }
      sCtx.restore();
    }

    // 3. 12 种实机像素积木平台
    for (const pl of d.platforms) {
      if (R) R.drawSinglePlatform(sCtx, pl, 1, 0, 0, d.theme);
    }

    // 4. 弹跳板
    for (const pad of d.bouncePads) {
      sCtx.fillStyle = "#1e293b"; sCtx.fillRect(pad.x + 8, pad.y + 4, pad.w - 16, 12);
      sCtx.fillStyle = "#f97316"; sCtx.fillRect(pad.x, pad.y, pad.w, 7);
      sCtx.fillStyle = "#fef08a"; sCtx.fillRect(pad.x + 6, pad.y + 1, pad.w - 12, 2);
      sCtx.strokeStyle = "#0f172a"; sCtx.lineWidth = 2; sCtx.strokeRect(pad.x, pad.y, pad.w, 7);
    }

    // 5. 动态像素装饰 + 反重力风道 + 星门传送门
    if (R) R.drawCustomMapExtras(sCtx, d, st.animatePreview ? now : 200);

    // 6. 所有 10 种动态陷阱实机效果渲染！
    const simTime = st.animatePreview ? ((now % 24000) + 10800) : 13200;
    const ct = computeMapContraptions(d, simTime, false);

    // 6a. 4 种新增创意陷阱（伸缩钢刺 / 弹力碰碰球 / 高压电弧塔 / 烈焰喷火口）直接复用实机像素渲染！
    if (R && typeof R.drawExtendedTrapsTo === "function") {
      R.drawExtendedTrapsTo(sCtx, ct, st.animatePreview ? now : 0);
    }

    // 6b. 6 种大型机关（移动渡船 / 大摆锤 / 轨道锯 / 冲压锤 / 熔岩喷泉 / 死光炮）+ 轨道终点拖拽手柄
    for (const c of d.contraptions) {
      sCtx.save();
      if (c.type === "moving_plat") {
        sCtx.strokeStyle = "rgba(56, 189, 248, 0.65)"; sCtx.lineWidth = 3; sCtx.setLineDash([10, 8]);
        sCtx.beginPath(); sCtx.moveTo(c.x0 + c.w / 2, c.y0 + c.h / 2); sCtx.lineTo(c.x1 + c.w / 2, c.y1 + c.h / 2); sCtx.stroke(); sCtx.setLineDash([]);
        sCtx.fillStyle = "#38bdf8"; sCtx.beginPath(); sCtx.arc(c.x1 + c.w / 2, c.y1 + c.h / 2, 11, 0, Math.PI * 2); sCtx.fill();
        sCtx.strokeStyle = "#0f172a"; sCtx.lineWidth = 2; sCtx.stroke();
        if (R) R.drawSinglePlatform(sCtx, { x: c.x0, y: c.y0, w: c.w, h: c.h, style: c.style || "gold" }, 1, 0, 0, d.theme);
      } else if (c.type === "sawblade") {
        sCtx.strokeStyle = "rgba(56, 189, 248, 0.72)"; sCtx.lineWidth = 5;
        sCtx.beginPath(); sCtx.moveTo(c.x0, c.y0); sCtx.lineTo(c.x1, c.y1); sCtx.stroke();
        const sw = ct.sawblades.find((x) => x.id === c.id);
        const sx = st.animatePreview && sw ? sw.x : c.x0;
        const sy = st.animatePreview && sw ? sw.y : c.y0;
        sCtx.fillStyle = "#e0f2fe"; sCtx.strokeStyle = "#0f172a"; sCtx.lineWidth = 2.5;
        sCtx.beginPath(); sCtx.arc(sx, sy, c.radius || 32, 0, Math.PI * 2); sCtx.fill(); sCtx.stroke();
        sCtx.fillStyle = "#0284c7"; sCtx.beginPath(); sCtx.arc(sx, sy, (c.radius || 32) * 0.45, 0, Math.PI * 2); sCtx.fill();
        sCtx.fillStyle = "#38bdf8"; sCtx.beginPath(); sCtx.arc(c.x1, c.y1, 11, 0, Math.PI * 2); sCtx.fill();
        sCtx.strokeStyle = "#0f172a"; sCtx.lineWidth = 2; sCtx.stroke();
      } else if (c.type === "pendulum") {
        sCtx.strokeStyle = "rgba(250, 204, 21, 0.45)"; sCtx.lineWidth = 3; sCtx.setLineDash([8, 8]);
        sCtx.beginPath(); sCtx.arc(c.pivotX, c.pivotY, c.length, Math.PI * 0.5 - (c.maxAngle || 1), Math.PI * 0.5 + (c.maxAngle || 1)); sCtx.stroke(); sCtx.setLineDash([]);
        const pd = ct.pendulums.find((p) => p.id === c.id);
        const bx = pd ? pd.bx : c.pivotX;
        const by = pd ? pd.by : (c.pivotY + c.length);
        sCtx.strokeStyle = "#94a3b8"; sCtx.lineWidth = 6;
        sCtx.beginPath(); sCtx.moveTo(c.pivotX, c.pivotY); sCtx.lineTo(bx, by); sCtx.stroke();
        sCtx.fillStyle = "#334155"; sCtx.strokeStyle = "#facc15"; sCtx.lineWidth = 3;
        sCtx.beginPath(); sCtx.arc(bx, by, c.radius || 42, 0, Math.PI * 2); sCtx.fill(); sCtx.stroke();
        sCtx.fillStyle = "#ef4444"; sCtx.beginPath(); sCtx.arc(bx, by, 12, 0, Math.PI * 2); sCtx.fill();
        sCtx.fillStyle = "#facc15"; sCtx.fillRect(c.pivotX - 18, c.pivotY - 10, 36, 20);
      } else if (c.type === "crusher") {
        sCtx.fillStyle = "rgba(239, 68, 68, 0.16)";
        sCtx.fillRect(c.x, c.topY + c.h, c.w, Math.max(0, c.bottomY - c.topY));
        sCtx.fillStyle = "#334155"; sCtx.strokeStyle = "#facc15"; sCtx.lineWidth = 3;
        sCtx.fillRect(c.x, c.topY, c.w, c.h); sCtx.strokeRect(c.x, c.topY, c.w, c.h);
        for (let hx = c.x; hx < c.x + c.w - 10; hx += 24) {
          sCtx.fillStyle = "#facc15"; sCtx.fillRect(hx, c.topY + c.h - 14, 12, 14);
          sCtx.fillStyle = "#111827"; sCtx.fillRect(hx + 12, c.topY + c.h - 14, 12, 14);
        }
      } else if (c.type === "geyser") {
        sCtx.fillStyle = "rgba(249, 115, 22, 0.34)";
        sCtx.fillRect(c.x - (c.w || 88) / 2, WORLD.height - (c.maxH || 520), c.w || 88, c.maxH || 520);
        sCtx.fillStyle = "#fde047"; sCtx.font = '900 18px "Microsoft YaHei", sans-serif'; sCtx.textAlign = "center";
        sCtx.fillText("🌋 熔岩喷泉", c.x, WORLD.height - 28);
      } else if (c.type === "laser_spinner") {
        const ls = ct.lasers.find((l) => l.id === c.id);
        const ang = ls ? ls.angle : 0;
        const len = c.length || 640;
        sCtx.strokeStyle = "rgba(244, 63, 94, 0.72)"; sCtx.lineWidth = 6;
        sCtx.beginPath();
        sCtx.moveTo(c.cx - Math.cos(ang) * len, c.cy - Math.sin(ang) * len);
        sCtx.lineTo(c.cx + Math.cos(ang) * len, c.cy + Math.sin(ang) * len);
        sCtx.stroke();
        sCtx.fillStyle = "#0f172a"; sCtx.strokeStyle = "#f43f5e"; sCtx.lineWidth = 3;
        sCtx.fillRect(c.cx - 22, c.cy - 16, 44, 32); sCtx.strokeRect(c.cx - 22, c.cy - 16, 44, 32);
      }
      sCtx.restore();
    }

    // 7. 出生点 & 空投落点徽章
    d.spawns.forEach((sp, i) => {
      sCtx.save();
      sCtx.fillStyle = "rgba(34, 197, 94, 0.25)"; sCtx.strokeStyle = "#4ade80"; sCtx.lineWidth = 2;
      sCtx.fillRect(sp.x, sp.y, 32, 48); sCtx.strokeRect(sp.x, sp.y, 32, 48);
      sCtx.fillStyle = "#ffffff"; sCtx.font = '900 13px "Bahnschrift", sans-serif'; sCtx.textAlign = "center";
      sCtx.fillText(`P${i + 1}`, sp.x + 16, sp.y + 29);
      sCtx.restore();
    });
    d.crateAnchors.forEach((cr) => {
      sCtx.save();
      sCtx.fillStyle = "rgba(250, 204, 21, 0.9)"; sCtx.strokeStyle = "#0f172a"; sCtx.lineWidth = 2;
      sCtx.fillRect(cr.x - 13, cr.y - 26, 26, 24); sCtx.strokeRect(cr.x - 13, cr.y - 26, 26, 24);
      sCtx.fillStyle = "#0f172a"; sCtx.font = '900 11px "Bahnschrift", sans-serif'; sCtx.textAlign = "center";
      sCtx.fillText("箱", cr.x, cr.y - 10);
      sCtx.restore();
    });

    // 8. 从素材库拖拽到画布时的精准落点预览虚影（或悬停空白处放置预览！）
    const ghostSrc = (st.paletteDrag?.active && st.paletteDrag.overCanvas)
      ? { x: st.paletteDrag.worldX, y: st.paletteDrag.worldY, kind: st.paletteDrag.brushKind, id: st.paletteDrag.brushId, strong: true }
      : (st.hoverPt && !st.hovered && !st.canvasDrag && st.brush ? { x: st.hoverPt.x, y: st.hoverPt.y, kind: st.brush.kind, id: st.brush.id, strong: false } : null);
    if (ghostSrc) {
      sCtx.save();
      sCtx.globalAlpha = ghostSrc.strong ? 0.78 : 0.42;
      if (ghostSrc.kind === "platform" && R) {
        R.drawSinglePlatform(sCtx, { x: ghostSrc.x - 110, y: ghostSrc.y, w: 220, h: 22, style: ghostSrc.id }, 1, 0, 0, d.theme);
      } else if (ghostSrc.kind === "trap") {
        sCtx.strokeStyle = "#fde047"; sCtx.lineWidth = 3; sCtx.setLineDash([6, 4]);
        if (ghostSrc.id === "spikes") sCtx.strokeRect(ghostSrc.x - 60, ghostSrc.y - 18, 120, 18);
        else if (ghostSrc.id === "bumper") { sCtx.beginPath(); sCtx.arc(ghostSrc.x, ghostSrc.y, 34, 0, Math.PI * 2); sCtx.stroke(); }
        else if (ghostSrc.id === "tesla_coil") { sCtx.beginPath(); sCtx.arc(ghostSrc.x, ghostSrc.y - 34, 140, 0, Math.PI * 2); sCtx.stroke(); }
        else if (ghostSrc.id === "flame_vent") { sCtx.strokeRect(ghostSrc.x - 18, ghostSrc.y - 18, 240, 36); }
        else { sCtx.beginPath(); sCtx.arc(ghostSrc.x, ghostSrc.y, 40, 0, Math.PI * 2); sCtx.stroke(); }
      } else {
        sCtx.strokeStyle = "#38bdf8"; sCtx.lineWidth = 3; sCtx.setLineDash([6, 4]);
        sCtx.beginPath(); sCtx.arc(ghostSrc.x, ghostSrc.y - 16, 32, 0, Math.PI * 2); sCtx.stroke();
      }
      sCtx.restore();
    }

    // 9. 横向拉动绘制平台虚影
    if (st.canvasDrag && st.canvasDrag.mode === "draw_plat") {
      const minX = Math.min(st.canvasDrag.startX, st.canvasDrag.curX);
      const w = Math.max(80, Math.abs(st.canvasDrag.curX - st.canvasDrag.startX));
      sCtx.save();
      sCtx.fillStyle = "rgba(250, 204, 21, 0.32)"; sCtx.strokeStyle = "#facc15"; sCtx.lineWidth = 3; sCtx.setLineDash([8, 6]);
      sCtx.fillRect(minX, st.canvasDrag.startY, w, 22); sCtx.strokeRect(minX, st.canvasDrag.startY, w, 22);
      sCtx.restore();
    }

    // 10. 放置成功光圈反馈脉冲
    if (st.dropPulse) {
      const age = (now - st.dropPulse.at) / 360;
      if (age < 1) {
        sCtx.save();
        sCtx.strokeStyle = `rgba(250, 204, 21, ${1 - age})`;
        sCtx.lineWidth = 4 * (1 - age);
        sCtx.beginPath();
        sCtx.arc(st.dropPulse.x, st.dropPulse.y, 18 + age * 54, 0, Math.PI * 2);
        sCtx.stroke();
        sCtx.restore();
      } else {
        st.dropPulse = null;
      }
    }

    // 11. 悬停淡蓝提示框 + 选中亮黄高亮框
    if (st.hovered && (!st.selected || st.hovered.kind !== st.selected.kind || st.hovered.index !== st.selected.index)) {
      drawItemHighlight(st.hovered.kind, st.hovered.index, "rgba(56, 189, 248, 0.72)", true);
    }
    if (st.selected) {
      drawItemHighlight(st.selected.kind, st.selected.index, "#fde047", false);
    }
  }

  /* ---- 打开/关闭地图工坊 ---- */
  function openGmMapStudio(existingRecord = null, remix = false) {
    closeGmMapGallery();
    buildStudioPalettes();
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
    switchPaletteTab(st.activeTab || "traps");
    setBrush(st.brush.kind, st.brush.id, st.brush.label);
    renderAllPaletteThumbnails(performance.now());
    updateCountsBar();
    renderInspector();
    if (!st.rafId) st.rafId = window.requestAnimationFrame(renderStudioCanvas);
  }

  function closeGmMapStudio() {
    st.open = false;
    st.paletteDrag = null;
    st.canvasDrag = null;
    hideDragGhost();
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

  /* ---- 班级地图库弹窗（官方 5 图 + 学生原创图库） ---- */
  async function loadClassGallery() {
    if (!ui.galleryClassGrid) return;
    ui.galleryClassGrid.innerHTML = '<div class="gm-gallery-empty">正在加载班级地图库...</div>';
    try {
      const res = await fetcher("/api/gm-maps");
      const data = await res.json();
      if (!res.ok || data.status !== "ok") {
        ui.galleryClassGrid.innerHTML = '<div class="gm-gallery-empty">请先登录后查看班级地图库</div>';
        return;
      }
      st.cachedGallery = Array.isArray(data.maps) ? data.maps : [];
      st.isAdmin = Boolean(data.isAdmin);
      renderClassGalleryCards();
    } catch (_) {
      ui.galleryClassGrid.innerHTML = '<div class="gm-gallery-empty">加载失败，请点击右上角刷新重试</div>';
    }
  }

  function renderOfficialCards() {
    if (!ui.galleryOfficialGrid) return;
    ui.galleryOfficialGrid.textContent = "";
    for (const id of MAP_ORDER) {
      const m = MAPS[id];
      if (!m) continue;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `gm-map-card gm-official-card tone-${m.theme || "sky"}`;
      const title = document.createElement("div");
      title.className = "gm-map-card-title";
      title.textContent = m.badge;
      const desc = document.createElement("p");
      desc.className = "gm-map-card-desc";
      desc.textContent = m.desc;
      card.appendChild(title);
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
        img.src = `${item.bgThumb}?v=${GM_VER}`;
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
  ui.paletteTabs?.querySelectorAll(".gm-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchPaletteTab(btn.dataset.gmTab));
  });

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

  ui.studioAnimBtn?.addEventListener("click", () => {
    st.animatePreview = !st.animatePreview;
    ui.studioAnimBtn.classList.toggle("is-active", st.animatePreview);
    ui.studioAnimBtn.textContent = st.animatePreview ? "▶️ 机关预览:开" : "⏸️ 机关预览:停";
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

  ui.studioClearTrapsBtn?.addEventListener("click", () => {
    if (!st.draft || st.draft.contraptions.length === 0) return;
    pushUndo();
    st.draft.contraptions = [];
    if (st.selected?.kind === "contraption") st.selected = null;
    updateCountsBar();
    renderInspector();
    persistDraftLocal();
    toast("🧹 已清空所有陷阱机关（可随时 Ctrl+Z 撤销）", "info", 2000);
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
  ui.aiClose?.addEventListener("click", () => {
    if (ui.aiModal) { ui.aiModal.style.display = "none"; ui.aiModal.classList.remove("active"); }
  });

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
      if (ui.aiModal) { ui.aiModal.style.display = "none"; ui.aiModal.classList.remove("active"); }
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
      if (st.selected) { ev.preventDefault(); deleteTarget(st.selected); }
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
      ev.preventDefault();
      undoDraft();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "d") {
      if (st.selected) { ev.preventDefault(); duplicateSelected(); }
    } else if (ev.key === "Escape") {
      if (ui.aiModal && ui.aiModal.style.display !== "none") {
        ui.aiModal.style.display = "none";
        ui.aiModal.classList.remove("active");
      } else {
        closeGmMapStudio();
      }
    }
  });

  window.openGmMapStudio = openGmMapStudio;
  window.closeGmMapStudio = closeGmMapStudio;
  window.openGmMapGallery = openGmMapGallery;
  window.closeGmMapGallery = closeGmMapGallery;
  window.__gmStudioDebug = {
    get open() { return st.open; },
    get galleryOpen() { return st.galleryOpen; },
    get activeTab() { return st.activeTab; },
    get draft() { return st.draft; },
    get brush() { return st.brush; },
    switchPaletteTab,
    placeAssetAt,
    duplicateSelected,
    openStudio: openGmMapStudio,
    openGallery: openGmMapGallery
  };
})();
