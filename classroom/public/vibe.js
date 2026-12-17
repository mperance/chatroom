/**
 * ======================================================================
 * VibeCoding 实验室 (classroom/public/vibe.js)
 * 1. 案例解剖馆：双轨预置案例 + 功能模块/多轮迭代双视角对照 + 教师增删改
 * 2. 提示词工坊：五要素方法论 + 正反 Prompt 对比 + Debug 话术 + 交互积木组装与自检
 * 3. 作品投稿墙：学生提交 Prompt/截图/单页 HTML + 严格沙盒试玩 + 教师审核发奖 + 点赞复用
 * ======================================================================
 */
(function () {
  "use strict";

  const MAX_HTML_BYTES = 150 * 1024;
  const SANDBOX_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:;";

  const CATEGORY_LABELS = {
    tool: "实用小工具",
    game: "互动小游戏",
    page: "创意网页",
    experiment: "AI 实验"
  };

  const FORMULA_ELEMENTS = [
    { title: "1. 角色与语境", desc: "交代运行环境与受众，例如「单文件 HTML 离线运行，给初中课堂大屏使用」。" },
    { title: "2. 核心目标", desc: "用一句话说清它解决什么问题、最终用户拿到什么核心成果。" },
    { title: "3. 功能与交互边界", desc: "分条编号写出操作流程与异常保护（如空输入、防连点、防跳关）。" },
    { title: "4. 技术与视觉约束", desc: "指定风格、字体排版、尺寸或禁用项（如「禁止引入外链 CDN」）。" },
    { title: "5. 验收自测标准", desc: "明确写出「做到什么现象才算成功」，让 AI 生成前先对照自查。" }
  ];

  const CONTRAST_SCENARIOS = [
    {
      id: "snake",
      label: "小游戏 · 贪吃蛇",
      badPrompt: "帮我用 HTML 写一个好玩一点的贪吃蛇游戏，要漂亮一点。",
      badResult: "AI 自由发挥，经常出现快按方向键时蛇头直接 180° 掉头撞死自己、没有重开按钮、屏幕尺寸写死导致手机端溢出的问题。",
      goodPrompt: "在单个 HTML 文件中做 18×18 网格的霓虹贪吃蛇（零外链）：\n1. 手感规则：使用长度上限为 2 的方向缓冲队列，禁止同一帧连按两键导致反向自杀。\n2. 玩法与反馈：按住空格加速、吃食物喷射金色粒子、随分数渐进提速。\n3. 兼容性：同时支持键盘方向键/WASD 与底部触控按钮，结束界面按 R 一键重开。",
      takeaway: "指明「零外链 + 2格输入缓冲 + 具体的反馈效果 + 双端操作」，直接跳过 3 次返工。"
    },
    {
      id: "picker",
      label: "课堂工具 · 点名器",
      badPrompt: "写个点名器网页，能随机选一个学生。",
      badResult: "只能把名字写死在代码里、每次刷新才能换名单、同一节课连续抽到同一个同学、从微信群复制逗号名单直接报错。",
      goodPrompt: "制作单个 HTML「班级不重复点名器」：\n1. 输入解析：多行文本框支持换行、中英文逗号、顿号和空格混合粘贴，自动去重。\n2. 抽取规则：已抽中的人移入历史标签区不重复抽中，提供「重置本轮」按钮；抽完提示「本轮已全员抽完」。\n3. 舞台动效：点击后锁定按钮，18 步先快后慢滚动定格并金色放大高亮。",
      takeaway: "把真实上课场景的「脏数据输入」和「防重复/防连点」提前写清楚，作品立刻达到可交付标准。"
    },
    {
      id: "modify",
      label: "功能迭代 · 改现有网页",
      badPrompt: "帮我给番茄钟加个音效，顺便美化一下。",
      badResult: "AI 可能会重写整个文件把你原本调好的进度环搞丢，或者引入一个打不开的国外 mp3 链接。",
      goodPrompt: "保留现有番茄钟的 SVG 圆环与计时逻辑不变，只新增两项能力：\n1. 倒计时归零时用浏览器原生 Web Audio API 合成三音符提示音（禁止使用外部音频 URL），加 try/catch 防止浏览器拦截报错。\n2. 卡片底部增加「本节已完成 X 个番茄」计数器；切换模式时务必 clearInterval 清空旧定时器。",
      takeaway: "迭代改代码时一定要写「保留现有 X 不变，只修改 Y」+「禁用外链资源」。"
    },
    {
      id: "debug",
      label: "架构约束 · 联机与防刷",
      badPrompt: "给我的闯关游戏加个积分奖励，通关就加 200 分。",
      badResult: "把加分逻辑写在浏览器前端，学生在控制台调用一次接口或重复刷第 1 关就能无限刷分。",
      goodPrompt: "为闯关系统接入服务端防刷发奖：\n1. 必须由服务端维护 csRewardedStages 已领奖关卡集合，仅在首次通关某关时发奖，重刷同一关返回 alreadyRewarded。\n2. 必须校验上一关已解锁，严禁客户端传参跳关直领第 100 关。\n3. 积分发放与本地状态更新保持原子一致性，前端仅负责展示服务端返回的最新余额。",
      takeaway: "涉及积分/权限时，必须把「服务端权威校验 + 防重领集合 + 防跳关」当作硬需求下发。"
    }
  ];

  const DEBUG_TEMPLATES = [
    {
      id: "dbg_console",
      title: "1. 页面白屏 / 控制台红字报错",
      when: "点击按钮没反应，按 F12 看到 TypeError / ReferenceError",
      template: "我运行刚才的代码时页面异常，浏览器控制台报错如下：\n【在这里粘贴完整的 F12 红色报错信息与行号】\n复现步骤：点击【某按钮】后无响应。\n请先定位报错的根本原因，给出最小范围修复补丁，不要删改我现有的其他功能。"
    },
    {
      id: "dbg_regression",
      title: "2. 改了新功能把旧功能改坏了",
      when: "加完新特效后，原本正常的计时/计分突然失效",
      template: "加入【新功能】后出现回归问题：【原本正常的某功能】现在表现异常（期望结果是 X，实际变成了 Y）。\n请对照改动前后逻辑，找出破坏原有状态流的地方并修复，确保新旧功能同时正常工作。"
    },
    {
      id: "dbg_layout",
      title: "3. 小屏幕/平板上按钮错位或溢出",
      when: "全屏正常，窗口缩小后元素遮挡或出现横向滚动条",
      template: "当前页面在宽度 375px~768px 的窗口下出现排版问题：【具体描述哪个区域被遮挡或溢出】。\n请保留桌面端布局不变，补充响应式 CSS（flex-wrap / minmax / 媒体查询），消除横向滚动条并保证所有按钮可点击。"
    },
    {
      id: "dbg_state",
      title: "4. 连点按钮导致重复触发 / 卡死",
      when: "快速连点开始/抽奖/提交按钮，动画叠在一起或重复提交",
      template: "测试发现快速连续点击【某按钮】时，会并发触发多次定时任务或重复请求。\n请为该流程加上「执行中互斥锁 / loading 禁用态」，并在 try/finally 中确保无论成功或异常都能可靠解锁状态。"
    }
  ];

  const BUILDER_CONSTRAINTS = [
    { id: "single_html", label: "单文件 HTML（CSS+JS 内联）", text: "输出单个自包含 HTML 文件（CSS 写在 <style>，JS 写在 <script>），复制保存即可双击运行。" },
    { id: "offline_zero_cdn", label: "纯离线零外部 CDN", text: "严禁引用任何外部 CDN、外链字体、外链图片或远程音频，确保断网机房环境 100% 可用。" },
    { id: "dark_glass", label: "深色玻璃拟态风格", text: "界面采用深色科技玻璃拟态质感，卡片带圆角边框与微光层次，文字对比度清晰。" },
    { id: "responsive_touch", label: "兼容桌面与触控屏", text: "布局自适应桌面与平板屏幕，无横向溢出，核心操作同时兼容鼠标/键盘与点击触控。" },
    { id: "web_audio", label: "Web Audio 原生音效", text: "关键动作使用浏览器原生 Web Audio API 合成轻量提示音（做好静音兜底和 try/catch）。" },
    { id: "edge_guard", label: "严格边界防护与防连点", text: "做好空输入提示、数值上下限校验、定时器清理与防连点互斥锁，确保连续乱点不崩溃。" }
  ];

  const BUILDER_PRESETS = {
    timer: {
      appType: "小工具",
      appName: "小组辩论赛倒计时裁判台",
      goal: "供课堂辩论赛使用，支持正方/反方双计时器交替倒计时，一侧暂停时另一侧自动开始。",
      features: "1. 顶部预设「立论 2分钟 / 自由辩论 4分钟 / 总结 90秒」快捷切换\n2. 左右两个大号数字面板分别代表正方（蓝）与反方（红），点击「切换发言」自动暂停当前方并启动对方\n3. 剩余最后 10 秒数字变红闪烁，时间归零时蜂鸣提醒并锁定按钮\n4. 顶部提供「全部重置」按钮与声音开关",
      acceptance: "连续快速点击切换不会出现双方同时倒计时，重置后时间与按钮状态完整复位。",
      constraints: ["single_html", "offline_zero_cdn", "dark_glass", "web_audio", "edge_guard"]
    },
    catcher: {
      appType: "小游戏",
      appName: "接住代码能量块（20 秒极速挑战）",
      goal: "单人休闲接物小游戏：底部托盘左右移动接住掉落的绿色能量块，躲避红色 Bug 炸弹。",
      features: "1. Canvas 区域 420×480，支持键盘左右方向键、A/D 与鼠标/触摸拖动托盘\n2. 绿色能量块 +10 分，金色超级块 +30 分，碰到红色 Bug 扣 1 颗心（共 3 颗心）\n3. 每局 20 秒倒计时，随剩余时间加快掉落速度\n4. 结算界面展示总分、历史最高分与「再来一局」按钮",
      acceptance: "游戏结束时彻底停止生成新物体并清理定时器，重开后分数、血量和物体列表完全清零。",
      constraints: ["single_html", "offline_zero_cdn", "responsive_touch", "web_audio", "edge_guard"]
    }
  };

  const state = {
    activeTab: "cases",
    vibeEnabled: true,
    cases: [],
    submissions: [],
    caseTrackFilter: "all",
    selectedCaseId: "",
    caseDetailView: "modules",
    contrastId: CONTRAST_SCENARIOS[0].id,
    showcaseFilter: "approved",
    loading: false,
    loadedOnce: false,
    builder: {
      appType: "小工具",
      appName: "",
      goal: "",
      features: "",
      acceptance: "",
      constraints: new Set(["single_html", "offline_zero_cdn", "edge_guard"])
    }
  };

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null) continue;
      if (k === "className") node.className = String(v);
      else if (k === "textContent") node.textContent = String(v);
      else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === "checked" || k === "disabled" || k === "selected") node[k] = Boolean(v);
      else if (k === "value") node.value = String(v);
      else node.setAttribute(k, String(v));
    }
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === undefined || child === null || child === false) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function isUserAdmin() {
    return typeof myIdentity !== "undefined" && !!myIdentity?.isAdmin;
  }

  function currentUserId() {
    return typeof myIdentity !== "undefined" ? String(myIdentity?.userId || "") : "";
  }

  function toast(msg, type = "info", duration = 3200) {
    if (typeof showToast === "function") {
      showToast(msg, type, duration);
    }
  }

  function copyPrompt(text, successMsg = "Prompt 已复制到剪贴板") {
    const str = String(text || "");
    if (!str.trim()) return;
    if (typeof copyTextToClipboard === "function") {
      copyTextToClipboard(str, () => toast(successMsg, "success", 2400));
      return;
    }
    try {
      navigator.clipboard?.writeText(str);
      toast(successMsg, "success", 2400);
    } catch (_) {}
  }

  async function apiRequest(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const fetcher = typeof authFetch === "function" ? authFetch : fetch;
    const res = await fetcher(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.status === "error") {
      const err = new Error(data.message || `请求失败 (${res.status})`);
      err.code = data.code || "";
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function formatTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${mm}-${dd} ${hh}:${mi}`;
  }

  function utf8Bytes(str) {
    return new TextEncoder().encode(String(str || "")).length;
  }

  /**
   * 构造严格隔离的沙盒 HTML：移除任何试图改写 CSP 或 base 的标签，注入强制 CSP 与安全存储兜底。
   */
  function buildSandboxedHtml(rawHtml) {
    const cleaned = String(rawHtml || "")
      .replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "")
      .replace(/<base\b[^>]*>/gi, "");
    const headInject =
      `<meta charset="UTF-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1.0">` +
      `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">` +
      `<script>(function(){try{var _ls=window.localStorage;}catch(_e){var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;},setItem:function(k,v){m[String(k)]=String(v);},removeItem:function(k){delete m[String(k)];},clear:function(){m={};}};try{Object.defineProperty(window,'localStorage',{value:s,configurable:true});Object.defineProperty(window,'sessionStorage',{value:s,configurable:true});}catch(_d){}}})();<\/script>`;

    if (/<head[^>]*>/i.test(cleaned)) {
      return cleaned.replace(/<head[^>]*>/i, (match) => `${match}\n${headInject}\n`);
    }
    if (/<html[^>]*>/i.test(cleaned)) {
      return cleaned.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${headInject}</head>\n`);
    }
    return `<!DOCTYPE html><html lang="zh-CN"><head>${headInject}</head><body>${cleaned}</body></html>`;
  }

  // ======================================================================
  // 模态弹窗管理（安全沙盒试玩 / 学生投稿 / 教师案例编辑）
  // ======================================================================
  function ensureModalRoot() {
    let host = document.getElementById("vibe-modals-host");
    if (!host) {
      host = el("div", { id: "vibe-modals-host" });
      document.body.appendChild(host);
    }
    return host;
  }

  function closeAllVibeModals() {
    const host = document.getElementById("vibe-modals-host");
    if (host) host.textContent = "";
  }

  function openSandboxModal(title, htmlSource, promptText = "") {
    const host = ensureModalRoot();
    host.textContent = "";

    const iframe = el("iframe", {
      className: "vibe-sandbox-frame",
      sandbox: "allow-scripts",
      referrerpolicy: "no-referrer",
      title: `${title} 安全沙盒预览`
    });
    iframe.srcdoc = buildSandboxedHtml(htmlSource);

    const card = el("div", { className: "vibe-modal-card is-sandbox" }, [
      el("div", { className: "vibe-sub-head" }, [
        el("div", {}, [
          el("span", { className: "vibe-badge", textContent: "安全沙盒试玩" }),
          el("h3", { textContent: title, style: { margin: "6px 0 0", fontSize: "18px" } })
        ]),
        el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, [
          promptText ? el("button", {
            type: "button",
            className: "vibe-btn sm",
            textContent: "复制同款 Prompt",
            onClick: () => copyPrompt(promptText)
          }) : null,
          el("button", {
            type: "button",
            className: "vibe-btn sm",
            textContent: "重跑沙盒",
            onClick: () => {
              iframe.srcdoc = buildSandboxedHtml(htmlSource);
            }
          }),
          el("button", {
            type: "button",
            className: "vibe-btn sm danger",
            textContent: "关闭",
            onClick: closeAllVibeModals
          })
        ])
      ]),
      el("div", {
        className: "vibe-sandbox-notice",
        textContent: "已启用隔离沙盒（allow-scripts 独立空源 + 禁外链 CSP）：可安全交互试玩，无法读取登录凭据、父页面或向外发送网络请求。"
      }),
      iframe
    ]);

    const overlay = el("div", {
      className: "im-modal-overlay active",
      role: "dialog",
      "aria-modal": "true",
      onClick: (e) => {
        if (e.target === overlay) closeAllVibeModals();
      }
    }, [card]);

    host.appendChild(overlay);
  }

  function openSubmissionModal(existingSub = null, prefillPrompt = "") {
    const host = ensureModalRoot();
    host.textContent = "";
    const isEdit = Boolean(existingSub && existingSub.submissionId);

    let uploadedShotUrl = existingSub?.screenshotUrl || "";
    const titleInput = el("input", {
      type: "text",
      maxLength: 60,
      placeholder: "例如：会变色的班级点名器 / 极速接方块游戏",
      value: existingSub?.title || ""
    });
    const catSelect = el("select", {}, Object.entries(CATEGORY_LABELS).map(([val, label]) =>
      el("option", { value: val, textContent: label, selected: (existingSub?.category || "tool") === val })
    ));
    const promptInput = el("textarea", {
      rows: 6,
      maxLength: 4000,
      placeholder: "贴入你用来生成这个作品的完整提示词（至少 10 个字）...",
      value: existingSub?.promptText || prefillPrompt || ""
    });
    const reflectionInput = el("textarea", {
      rows: 3,
      maxLength: 600,
      placeholder: "可选：分享你经历了哪几轮修改、踩了什么坑、哪句提示词最管用？",
      value: existingSub?.reflection || ""
    });
    const htmlInput = el("textarea", {
      rows: 6,
      placeholder: "可选：直接粘贴单页完整 HTML 代码，或点击下方「读取 .html 文件」（上限 150KB）",
      value: existingSub?.demoHtml || ""
    });
    const htmlSizeLabel = el("span", { style: { fontSize: "12px", color: "#94a3b8" } });
    const updateHtmlSizeLabel = () => {
      const bytes = utf8Bytes(htmlInput.value);
      const kb = (bytes / 1024).toFixed(1);
      htmlSizeLabel.textContent = `当前 HTML 体积：${kb} KB / 150 KB`;
      htmlSizeLabel.style.color = bytes > MAX_HTML_BYTES ? "#fca5a5" : "#94a3b8";
    };
    htmlInput.addEventListener("input", updateHtmlSizeLabel);
    updateHtmlSizeLabel();

    const shotPreviewWrap = el("div", { style: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" } });
    const renderShotPreview = () => {
      shotPreviewWrap.textContent = "";
      if (uploadedShotUrl) {
        shotPreviewWrap.appendChild(el("img", {
          src: uploadedShotUrl,
          alt: "作品效果图预览",
          style: { width: "120px", height: "72px", objectFit: "cover", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.2)" }
        }));
        shotPreviewWrap.appendChild(el("button", {
          type: "button",
          className: "vibe-btn sm danger",
          textContent: "移除截图",
          onClick: () => {
            uploadedShotUrl = "";
            renderShotPreview();
          }
        }));
      }
    };
    renderShotPreview();

    const shotFileInput = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", style: { display: "none" } });
    const uploadShotBtn = el("button", {
      type: "button",
      className: "vibe-btn sm",
      textContent: "上传效果截图",
      onClick: () => shotFileInput.click()
    });
    shotFileInput.addEventListener("change", async () => {
      const file = shotFileInput.files?.[0];
      if (!file) return;
      uploadShotBtn.disabled = true;
      uploadShotBtn.textContent = "上传中...";
      try {
        const res = await (typeof authFetch === "function" ? authFetch : fetch)("/api/upload/chat-attachment", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-File-Name": encodeURIComponent(file.name || `vibe_shot_${Date.now()}.png`)
          },
          body: file
        });
        const data = await res.json();
        if (!res.ok || data.status !== "ok" || data.attachment?.kind !== "image") {
          throw new Error(data.message || "仅支持上传 png/jpg/webp/gif 图片");
        }
        uploadedShotUrl = data.attachment.url;
        renderShotPreview();
        toast("效果截图已上传", "success", 2000);
      } catch (err) {
        toast(err.message || "上传截图失败", "error");
      } finally {
        uploadShotBtn.disabled = false;
        uploadShotBtn.textContent = "上传效果截图";
        shotFileInput.value = "";
      }
    });

    const htmlFileInput = el("input", { type: "file", accept: ".html,.htm,text/html", style: { display: "none" } });
    const loadHtmlBtn = el("button", {
      type: "button",
      className: "vibe-btn sm",
      textContent: "读取本地 .html 文件",
      onClick: () => htmlFileInput.click()
    });
    htmlFileInput.addEventListener("change", () => {
      const file = htmlFileInput.files?.[0];
      if (!file) return;
      if (file.size > MAX_HTML_BYTES) {
        toast("所选 HTML 文件超过 150KB 上限，请精简后再试", "error");
        htmlFileInput.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        htmlInput.value = String(reader.result || "");
        updateHtmlSizeLabel();
        toast(`已读取 ${file.name}`, "success", 2000);
      };
      reader.readAsText(file, "utf-8");
      htmlFileInput.value = "";
    });

    const errBanner = el("div", { className: "cases-market-modal-err", style: { display: "none" } });
    const submitBtn = el("button", {
      type: "button",
      className: "vibe-btn primary",
      textContent: isEdit ? "保存修改并重交审核" : "提交作品等待老师审核"
    });

    submitBtn.addEventListener("click", async () => {
      errBanner.style.display = "none";
      const htmlVal = htmlInput.value.trim();
      if (htmlVal && utf8Bytes(htmlVal) > MAX_HTML_BYTES) {
        errBanner.textContent = "单页 HTML 源码不能超过 150KB";
        errBanner.style.display = "block";
        return;
      }
      submitBtn.disabled = true;
      try {
        const body = JSON.stringify({
          title: titleInput.value.trim(),
          category: catSelect.value,
          promptText: promptInput.value.trim(),
          reflection: reflectionInput.value.trim(),
          screenshotUrl: uploadedShotUrl,
          demoHtml: htmlVal
        });
        if (isEdit) {
          await apiRequest(`/api/vibe/submissions/${encodeURIComponent(existingSub.submissionId)}`, {
            method: "PUT",
            body
          });
          toast("修改已保存，已重新进入老师审核队列", "success");
        } else {
          await apiRequest("/api/vibe/submissions", { method: "POST", body });
          toast("投稿成功！老师审核通过后将上线全班投稿墙", "success");
        }
        closeAllVibeModals();
        state.activeTab = "showcase";
        state.showcaseFilter = "mine";
        await loadVibeState();
      } catch (err) {
        errBanner.textContent = err.message || "提交失败";
        errBanner.style.display = "block";
      } finally {
        submitBtn.disabled = false;
      }
    });

    const card = el("div", { className: "vibe-modal-card" }, [
      el("div", { className: "vibe-sub-head" }, [
        el("h3", { textContent: isEdit ? "编辑并重新提交作品" : "投稿我的 VibeCoding 作品", style: { margin: 0 } }),
        el("button", { type: "button", className: "vibe-btn sm danger", textContent: "关闭", onClick: closeAllVibeModals })
      ]),
      el("div", { style: { display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(140px, 0.8fr)", gap: "10px" } }, [
        el("div", { className: "vibe-field" }, [el("label", { textContent: "作品标题 *" }), titleInput]),
        el("div", { className: "vibe-field" }, [el("label", { textContent: "作品分类" }), catSelect])
      ]),
      el("div", { className: "vibe-field" }, [el("label", { textContent: "核心提示词全文 *" }), promptInput]),
      el("div", { className: "vibe-field" }, [el("label", { textContent: "创作心得 / 多轮优化经验" }), reflectionInput]),
      el("div", { className: "vibe-field" }, [
        el("label", { textContent: "效果截图（可选）" }),
        el("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, [uploadShotBtn, shotFileInput]),
        shotPreviewWrap
      ]),
      el("div", { className: "vibe-field" }, [
        el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" } }, [
          el("label", { textContent: "单页 HTML 作品源码（可选，支持沙盒试玩）" }),
          el("div", { style: { display: "flex", gap: "8px", alignItems: "center" } }, [
            loadHtmlBtn,
            htmlFileInput,
            el("button", {
              type: "button",
              className: "vibe-btn sm",
              textContent: "试玩自检",
              onClick: () => {
                if (!htmlInput.value.trim()) return toast("请先粘贴或读取 HTML 代码", "info");
                openSandboxModal(titleInput.value.trim() || "本地自检预览", htmlInput.value, promptInput.value);
              }
            })
          ])
        ]),
        htmlInput,
        htmlSizeLabel
      ]),
      errBanner,
      el("div", { style: { display: "flex", justifyContent: "flex-end", gap: "8px" } }, [
        el("button", { type: "button", className: "vibe-btn", textContent: "取消", onClick: closeAllVibeModals }),
        submitBtn
      ])
    ]);

    const overlay = el("div", {
      className: "im-modal-overlay active",
      role: "dialog",
      "aria-modal": "true",
      onClick: (e) => {
        if (e.target === overlay) closeAllVibeModals();
      }
    }, [card]);
    host.appendChild(overlay);
  }

  function openCaseEditorModal(existingCase = null) {
    const host = ensureModalRoot();
    host.textContent = "";
    const isEdit = Boolean(existingCase && existingCase.id);

    const titleIn = el("input", { type: "text", maxLength: 80, value: existingCase?.title || "" });
    const badgeIn = el("input", { type: "text", maxLength: 40, value: existingCase?.badge || "教师自定义 · 课堂案例" });
    const subIn = el("input", { type: "text", maxLength: 140, value: existingCase?.subtitle || "" });
    const diffIn = el("input", { type: "text", maxLength: 32, value: existingCase?.difficulty || "入门实战" });
    const tagsIn = el("input", { type: "text", placeholder: "用逗号分隔标签，如：单文件HTML, 动画, 防重复", value: (existingCase?.tags || []).join(", ") });
    const sumIn = el("textarea", { rows: 2, maxLength: 500, value: existingCase?.summary || "" });

    const demoTypeSel = el("select", {}, [
      el("option", { value: "none", textContent: "无内置演示", selected: (existingCase?.demoType || "none") === "none" }),
      el("option", { value: "html", textContent: "内嵌单页 HTML 沙盒 Demo", selected: existingCase?.demoType === "html" }),
      el("option", { value: "route", textContent: "站内路由直达体验", selected: existingCase?.demoType === "route" })
    ]);
    const demoTargetIn = el("input", { type: "text", placeholder: "如 /games/squire 或 /cases", value: existingCase?.demoTarget || "" });
    const demoHtmlIn = el("textarea", { rows: 4, placeholder: "仅当选择 HTML Demo 时填写（<= 150KB）", value: existingCase?.demoHtml || "" });

    const demoTargetWrap = el("div", { className: "vibe-field" }, [el("label", { textContent: "站内跳转路径" }), demoTargetIn]);
    const demoHtmlWrap = el("div", { className: "vibe-field" }, [el("label", { textContent: "沙盒 Demo HTML 代码" }), demoHtmlIn]);
    const syncDemoInputs = () => {
      demoTargetWrap.style.display = demoTypeSel.value === "route" ? "flex" : "none";
      demoHtmlWrap.style.display = demoTypeSel.value === "html" ? "flex" : "none";
    };
    demoTypeSel.addEventListener("change", syncDemoInputs);
    syncDemoInputs();

    const modDrafts = (existingCase?.modules && existingCase.modules.length > 0
      ? existingCase.modules
      : [{ name: "", summary: "", prompt: "", whyItWorks: "", pitfallTip: "" }]
    ).map((m) => ({ ...m }));

    const tlDrafts = (existingCase?.timeline && existingCase.timeline.length > 0
      ? existingCase.timeline
      : [{ round: 1, stage: "", prompt: "", outcome: "" }]
    ).map((t) => ({ ...t }));

    const modListHost = el("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } });
    const tlListHost = el("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } });

    const renderModRows = () => {
      modListHost.textContent = "";
      modDrafts.forEach((m, idx) => {
        const nameI = el("input", { type: "text", placeholder: "功能模块名称", value: m.name || "", onInput: (e) => { m.name = e.target.value; } });
        const sumI = el("input", { type: "text", placeholder: "一句话功能简述", value: m.summary || "", onInput: (e) => { m.summary = e.target.value; } });
        const prI = el("textarea", { rows: 3, placeholder: "实现该模块使用的提示词...", value: m.prompt || "", onInput: (e) => { m.prompt = e.target.value; } });
        const whyI = el("input", { type: "text", placeholder: "为什么这样写有效（教学点评）", value: m.whyItWorks || "", onInput: (e) => { m.whyItWorks = e.target.value; } });
        const pitI = el("input", { type: "text", placeholder: "常见避坑提示", value: m.pitfallTip || "", onInput: (e) => { m.pitfallTip = e.target.value; } });
        modListHost.appendChild(el("div", { className: "vibe-module-card" }, [
          el("div", { className: "vibe-sub-head" }, [
            el("strong", { textContent: `功能模块 #${idx + 1}`, style: { fontSize: "13px", color: "#6ee7b7" } }),
            modDrafts.length > 1 ? el("button", {
              type: "button",
              className: "vibe-btn sm danger",
              textContent: "移除",
              onClick: () => {
                modDrafts.splice(idx, 1);
                renderModRows();
              }
            }) : null
          ]),
          el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } }, [nameI, sumI]),
          prI,
          el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } }, [whyI, pitI])
        ]));
      });
    };

    const renderTlRows = () => {
      tlListHost.textContent = "";
      tlDrafts.forEach((t, idx) => {
        const stI = el("input", { type: "text", placeholder: "本轮目标，如：搭出核心骨架", value: t.stage || "", onInput: (e) => { t.stage = e.target.value; } });
        const outI = el("input", { type: "text", placeholder: "产出结果", value: t.outcome || "", onInput: (e) => { t.outcome = e.target.value; } });
        const prI = el("textarea", { rows: 2, placeholder: "该轮发送给 AI 的提示词...", value: t.prompt || "", onInput: (e) => { t.prompt = e.target.value; } });
        tlListHost.appendChild(el("div", { className: "vibe-timeline-card" }, [
          el("div", { className: "vibe-sub-head" }, [
            el("strong", { textContent: `Round ${idx + 1}`, style: { fontSize: "13px", color: "#7dd3fc" } }),
            tlDrafts.length > 1 ? el("button", {
              type: "button",
              className: "vibe-btn sm danger",
              textContent: "移除",
              onClick: () => {
                tlDrafts.splice(idx, 1);
                renderTlRows();
              }
            }) : null
          ]),
          el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } }, [stI, outI]),
          prI
        ]));
      });
    };

    renderModRows();
    renderTlRows();

    const errBanner = el("div", { className: "cases-market-modal-err", style: { display: "none" } });
    const saveBtn = el("button", { type: "button", className: "vibe-btn primary", textContent: isEdit ? "保存案例更新" : "发布新教学案例" });
    saveBtn.addEventListener("click", async () => {
      errBanner.style.display = "none";
      saveBtn.disabled = true;
      try {
        const modules = modDrafts.filter((m) => m.name?.trim() && m.prompt?.trim());
        const timeline = tlDrafts
          .filter((t) => t.stage?.trim() && t.prompt?.trim())
          .map((t, i) => ({ ...t, round: i + 1 }));
        const payload = {
          title: titleIn.value.trim(),
          badge: badgeIn.value.trim(),
          subtitle: subIn.value.trim(),
          difficulty: diffIn.value.trim(),
          summary: sumIn.value.trim(),
          tags: tagsIn.value.split(/[,，、]+/).map((s) => s.trim()).filter(Boolean),
          demoType: demoTypeSel.value,
          demoTarget: demoTargetIn.value.trim(),
          demoHtml: demoHtmlIn.value.trim(),
          modules,
          timeline
        };
        if (isEdit) {
          const res = await apiRequest(`/api/vibe/cases/${encodeURIComponent(existingCase.id)}`, {
            method: "PUT",
            body: JSON.stringify(payload)
          });
          state.selectedCaseId = res.caseItem?.id || existingCase.id;
          toast("教学案例已更新", "success");
        } else {
          const res = await apiRequest("/api/vibe/cases", {
            method: "POST",
            body: JSON.stringify(payload)
          });
          state.selectedCaseId = res.caseItem?.id || "";
          toast("新教学案例已发布", "success");
        }
        closeAllVibeModals();
        await loadVibeState();
      } catch (err) {
        errBanner.textContent = err.message || "保存失败";
        errBanner.style.display = "block";
      } finally {
        saveBtn.disabled = false;
      }
    });

    const card = el("div", { className: "vibe-modal-card" }, [
      el("div", { className: "vibe-sub-head" }, [
        el("h3", { textContent: isEdit ? `编辑案例：${existingCase.title}` : "教师新增 VibeCoding 教学案例", style: { margin: 0 } }),
        el("button", { type: "button", className: "vibe-btn sm danger", textContent: "关闭", onClick: closeAllVibeModals })
      ]),
      el("div", { style: { display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: "10px" } }, [
        el("div", { className: "vibe-field" }, [el("label", { textContent: "案例标题 *" }), titleIn]),
        el("div", { className: "vibe-field" }, [el("label", { textContent: "徽章标签" }), badgeIn])
      ]),
      el("div", { style: { display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: "10px" } }, [
        el("div", { className: "vibe-field" }, [el("label", { textContent: "副标题" }), subIn]),
        el("div", { className: "vibe-field" }, [el("label", { textContent: "难度标签" }), diffIn])
      ]),
      el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" } }, [
        el("div", { className: "vibe-field" }, [el("label", { textContent: "技能标签（逗号分隔）" }), tagsIn]),
        el("div", { className: "vibe-field" }, [el("label", { textContent: "配套交互演示类型" }), demoTypeSel])
      ]),
      demoTargetWrap,
      demoHtmlWrap,
      el("div", { className: "vibe-field" }, [el("label", { textContent: "案例简介" }), sumIn]),
      el("div", { className: "vibe-sub-head" }, [
        el("strong", { textContent: "功能模块 ↔ Prompt 拆解", style: { fontSize: "14px" } }),
        el("button", {
          type: "button",
          className: "vibe-btn sm",
          textContent: "+ 添加模块",
          onClick: () => {
            modDrafts.push({ name: "", summary: "", prompt: "", whyItWorks: "", pitfallTip: "" });
            renderModRows();
          }
        })
      ]),
      modListHost,
      el("div", { className: "vibe-sub-head" }, [
        el("strong", { textContent: "多轮迭代时间线", style: { fontSize: "14px" } }),
        el("button", {
          type: "button",
          className: "vibe-btn sm",
          textContent: "+ 添加轮次",
          onClick: () => {
            tlDrafts.push({ round: tlDrafts.length + 1, stage: "", prompt: "", outcome: "" });
            renderTlRows();
          }
        })
      ]),
      tlListHost,
      errBanner,
      el("div", { style: { display: "flex", justifyContent: "flex-end", gap: "8px" } }, [
        el("button", { type: "button", className: "vibe-btn", textContent: "取消", onClick: closeAllVibeModals }),
        saveBtn
      ])
    ]);

    const overlay = el("div", {
      className: "im-modal-overlay active",
      role: "dialog",
      "aria-modal": "true",
      onClick: (e) => {
        if (e.target === overlay) closeAllVibeModals();
      }
    }, [card]);
    host.appendChild(overlay);
  }

  // ======================================================================
  // 提示词工坊：组装器与本地规则评分
  // ======================================================================
  function assembleBuilderPrompt() {
    const b = state.builder;
    const lines = [];
    lines.push(`请帮我开发一个【${b.appType}】：${b.appName.trim() || "（请补充作品名称）"}`);
    if (b.goal.trim()) {
      lines.push(`\n一、核心目标与使用场景\n${b.goal.trim()}`);
    }
    if (b.features.trim()) {
      lines.push(`\n二、功能拆解与交互规则\n${b.features.trim()}`);
    }
    const pickedConstraints = BUILDER_CONSTRAINTS.filter((c) => b.constraints.has(c.id));
    if (pickedConstraints.length > 0) {
      lines.push(`\n三、技术与视觉约束`);
      pickedConstraints.forEach((c, idx) => lines.push(`${idx + 1}. ${c.text}`));
    }
    if (b.acceptance.trim()) {
      lines.push(`\n四、验收标准与防坑要求\n${b.acceptance.trim()}`);
    }
    return lines.join("\n");
  }

  function evaluateBuilderPrompt(promptText) {
    const b = state.builder;
    let score = 15;
    const tips = [];

    if (b.appName.trim().length >= 3) score += 15;
    else tips.push("补充清晰的作品名称，帮助 AI 锚定主题。");

    if (b.goal.trim().length >= 12) score += 15;
    else tips.push("写明「给谁用、解决什么问题」，避免 AI 自由发挥跑偏。");

    const featureLines = b.features.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (featureLines.length >= 3) score += 25;
    else if (featureLines.length >= 1) {
      score += 12;
      tips.push("建议至少拆出 3 条编号功能（布局、交互、异常状态），生成效果更稳。");
    } else {
      tips.push("核心功能清单为空：把功能拆成 1/2/3 点是写好提示词的关键。");
    }

    if (b.constraints.size >= 2) score += 15;
    else tips.push("至少勾选 2 项技术/视觉约束（如单文件 HTML、纯离线可用）。");

    const hasEdgeWords = /防|禁|校验|上限|重置|清零|空|报错|边界|验收|锁定/.test(
      `${b.features}\n${b.acceptance}`
    );
    if (b.acceptance.trim().length >= 10 && hasEdgeWords) score += 15;
    else if (b.acceptance.trim().length >= 6) {
      score += 8;
      tips.push("验收标准可补充边界检查词（如：防连点、清空定时器、重置复位）。");
    } else {
      tips.push("补充「做到什么才算完成」的验收标准，方便 AI 自查 Bug。");
    }

    score = Math.min(100, score);
    const verdict = score >= 85 ? "结构扎实 · 可直接发给 AI" : (score >= 60 ? "骨架不错 · 建议再补齐边界" : "信息偏少 · 容易让 AI 自由翻车");
    return { score, verdict, tips, promptLength: promptText.length };
  }

  // ======================================================================
  // 主视图渲染：Cases / Workshop / Showcase
  // ======================================================================
  function renderSubnav() {
    document.querySelectorAll(".vibe-subtab-btn[data-vibe-tab]").forEach((btn) => {
      const tab = btn.getAttribute("data-vibe-tab");
      const active = tab === state.activeTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const pendingCount = isUserAdmin()
      ? state.submissions.filter((s) => s.status === "pending").length
      : 0;
    const badge = document.getElementById("vibe-pending-badge");
    if (badge) {
      badge.textContent = String(pendingCount);
      badge.style.display = pendingCount > 0 ? "inline-flex" : "none";
    }

    const rightEl = document.getElementById("vibe-subnav-right");
    if (!rightEl) return;
    rightEl.textContent = "";
    if (isUserAdmin() && state.activeTab === "cases") {
      rightEl.appendChild(el("button", {
        type: "button",
        className: "vibe-btn primary",
        textContent: "+ 新增教学案例",
        onClick: () => openCaseEditorModal(null)
      }));
    }
    if (state.activeTab === "showcase" || state.activeTab === "workshop") {
      rightEl.appendChild(el("button", {
        type: "button",
        className: "vibe-btn primary",
        textContent: "+ 投稿我的作品",
        onClick: () => {
          const draft = state.activeTab === "workshop" ? assembleBuilderPrompt() : "";
          openSubmissionModal(null, draft);
        }
      }));
    }
  }

  function renderCasesTab(root) {
    const filtered = state.cases.filter((c) => {
      if (state.caseTrackFilter === "all") return true;
      return c.track === state.caseTrackFilter;
    });

    if (!filtered.some((c) => c.id === state.selectedCaseId)) {
      state.selectedCaseId = filtered[0]?.id || "";
    }
    const activeCase = filtered.find((c) => c.id === state.selectedCaseId) || null;

    const trackFilters = [
      { id: "all", label: `全部案例 (${state.cases.length})` },
      { id: "platform", label: "本校实战模块" },
      { id: "starter", label: "零基础入门" },
      { id: "custom", label: "教师自定义" }
    ];

    root.appendChild(el("div", { className: "vibe-filter-bar" }, [
      el("div", { className: "vibe-pill-group" }, trackFilters.map((f) => el("button", {
        type: "button",
        className: `vibe-filter-pill${state.caseTrackFilter === f.id ? " active" : ""}`,
        textContent: f.label,
        onClick: () => {
          state.caseTrackFilter = f.id;
          render();
        }
      }))),
      el("span", {
        style: { fontSize: "12px", color: "rgba(226,240,235,0.68)" },
        textContent: "提示：点击左侧任意案例，可切换「功能模块拆解」与「多轮迭代时间线」查看 Prompt 写法"
      })
    ]));

    if (filtered.length === 0) {
      root.appendChild(el("div", { className: "vibe-panel-card" }, [
        el("h3", { textContent: "该分类下暂无案例" }),
        el("p", {
          style: { margin: 0, color: "#94a3b8", fontSize: "13px" },
          textContent: isUserAdmin() ? "老师可点击右上角「+ 新增教学案例」录入外部案例或学生精选范例。" : "可切换到「全部案例」查看所有教程。"
        })
      ]));
      return;
    }

    const listCol = el("div", { className: "vibe-case-list" }, filtered.map((c) => {
      const badgeCls = c.track === "starter" ? "vibe-badge starter" : (c.track === "custom" ? "vibe-badge custom" : "vibe-badge");
      return el("button", {
        type: "button",
        className: `vibe-case-card${c.id === state.selectedCaseId ? " active" : ""}`,
        onClick: () => {
          state.selectedCaseId = c.id;
          render();
        }
      }, [
        el("div", { className: "vibe-case-card-top" }, [
          el("span", { className: badgeCls, textContent: c.badge }),
          el("span", { style: { fontSize: "11px", color: "#94a3b8" }, textContent: `${c.roundsCount || 1} 轮演进` })
        ]),
        el("h3", { textContent: c.title }),
        el("p", { textContent: c.subtitle }),
        el("div", { className: "vibe-tag-row" }, (c.tags || []).slice(0, 4).map((t) =>
          el("span", { className: "vibe-tag", textContent: t })
        ))
      ]);
    }));

    const detailCol = el("div", { className: "vibe-detail-panel" });
    if (activeCase) {
      const headerActions = [];
      if (activeCase.demoType === "route" && activeCase.demoTarget) {
        headerActions.push(el("button", {
          type: "button",
          className: "vibe-btn primary",
          textContent: activeCase.demoLabel || "前往体验该功能 →",
          onClick: () => {
            if (typeof window.AppRouter?.navigateTo === "function") {
              window.AppRouter.navigateTo(activeCase.demoTarget);
            }
          }
        }));
      } else if (activeCase.demoType === "html" && activeCase.demoHtml) {
        headerActions.push(el("button", {
          type: "button",
          className: "vibe-btn primary",
          textContent: activeCase.demoLabel || "▶ 安全沙盒试玩 Demo",
          onClick: () => openSandboxModal(activeCase.title, activeCase.demoHtml, activeCase.modules?.[0]?.prompt || "")
        }));
      }
      if (isUserAdmin()) {
        headerActions.push(el("button", {
          type: "button",
          className: "vibe-btn sm",
          textContent: "编辑案例",
          onClick: () => openCaseEditorModal(activeCase)
        }));
        if (activeCase.isSeed && activeCase.isCustomized) {
          headerActions.push(el("button", {
            type: "button",
            className: "vibe-btn sm warn",
            textContent: "还原默认",
            onClick: async () => {
              await apiRequest(`/api/vibe/cases/${encodeURIComponent(activeCase.id)}`, { method: "DELETE" });
              toast("已还原预置案例默认内容", "success");
              await loadVibeState();
            }
          }));
        } else if (!activeCase.isSeed) {
          headerActions.push(el("button", {
            type: "button",
            className: "vibe-btn sm danger",
            textContent: "删除案例",
            onClick: async () => {
              await apiRequest(`/api/vibe/cases/${encodeURIComponent(activeCase.id)}`, { method: "DELETE" });
              toast("已删除自定义案例", "success");
              await loadVibeState();
            }
          }));
        }
      }

      const badgeCls = activeCase.track === "starter" ? "vibe-badge starter" : (activeCase.track === "custom" ? "vibe-badge custom" : "vibe-badge");
      detailCol.appendChild(el("div", { className: "vibe-detail-header" }, [
        el("div", { style: { flex: "1 1 320px" } }, [
          el("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, [
            el("span", { className: badgeCls, textContent: activeCase.badge }),
            el("span", { className: "vibe-tag", textContent: activeCase.difficulty }),
            activeCase.track === "platform" ? el("span", { className: "vibe-tag", textContent: "教学级还原示范 Prompt" }) : null
          ]),
          el("h2", { className: "vibe-detail-title", textContent: activeCase.title }),
          el("p", { className: "vibe-detail-sub", textContent: activeCase.subtitle })
        ]),
        el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, headerActions)
      ]));

      if (activeCase.summary) {
        detailCol.appendChild(el("div", { className: "vibe-detail-summary", textContent: activeCase.summary }));
      }

      detailCol.appendChild(el("div", { className: "vibe-view-switch" }, [
        el("button", {
          type: "button",
          className: state.caseDetailView === "modules" ? "active" : "",
          textContent: `功能模块 ↔ Prompt 对照 (${(activeCase.modules || []).length})`,
          onClick: () => {
            state.caseDetailView = "modules";
            render();
          }
        }),
        el("button", {
          type: "button",
          className: state.caseDetailView === "timeline" ? "active" : "",
          textContent: `从 0 到 1 迭代时间线 (${(activeCase.timeline || []).length})`,
          onClick: () => {
            state.caseDetailView = "timeline";
            render();
          }
        })
      ]));

      if (state.caseDetailView === "modules") {
        (activeCase.modules || []).forEach((m, idx) => {
          detailCol.appendChild(el("div", { className: "vibe-module-card" }, [
            el("div", { className: "vibe-module-head" }, [
              el("div", {}, [
                el("h4", { textContent: `${idx + 1}. ${m.name}` }),
                m.summary ? el("span", { style: { fontSize: "12px", color: "#94a3b8" }, textContent: m.summary }) : null
              ]),
              el("div", { style: { display: "flex", gap: "6px" } }, [
                el("button", {
                  type: "button",
                  className: "vibe-btn sm",
                  textContent: "复制 Prompt",
                  onClick: () => copyPrompt(m.prompt)
                }),
                el("button", {
                  type: "button",
                  className: "vibe-btn sm primary",
                  textContent: "用此模块去改写",
                  onClick: () => {
                    state.builder.appName = `${activeCase.title} · ${m.name}`;
                    state.builder.goal = m.summary || activeCase.subtitle;
                    state.builder.features = m.prompt;
                    state.activeTab = "workshop";
                    render();
                    toast("已载入提示词工坊，可按需修改后复制或投稿", "info", 2800);
                  }
                })
              ])
            ]),
            el("pre", { className: "vibe-prompt-box", textContent: m.prompt }),
            (m.whyItWorks || m.pitfallTip) ? el("div", { className: "vibe-insight-grid" }, [
              m.whyItWorks ? el("div", { className: "vibe-insight-box why" }, [
                el("strong", { textContent: "为什么这样写有效：" }),
                m.whyItWorks
              ]) : null,
              m.pitfallTip ? el("div", { className: "vibe-insight-box pitfall" }, [
                el("strong", { textContent: "实战避坑指南：" }),
                m.pitfallTip
              ]) : null
            ]) : null
          ]));
        });
      } else {
        (activeCase.timeline || []).forEach((t) => {
          detailCol.appendChild(el("div", { className: "vibe-timeline-card" }, [
            el("div", { className: "vibe-module-head" }, [
              el("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, [
                el("span", { className: "vibe-badge", textContent: `Round ${t.round}` }),
                el("h4", { textContent: t.stage })
              ]),
              el("button", {
                type: "button",
                className: "vibe-btn sm",
                textContent: "复制该轮 Prompt",
                onClick: () => copyPrompt(t.prompt)
              })
            ]),
            el("pre", { className: "vibe-prompt-box", textContent: t.prompt }),
            t.outcome ? el("div", { className: "vibe-insight-box why" }, [
              el("strong", { textContent: "本轮产出成果：" }),
              t.outcome
            ]) : null
          ]));
        });
      }
    }

    root.appendChild(el("div", { className: "vibe-cases-layout" }, [listCol, detailCol]));
  }

  function renderWorkshopTab(root) {
    const activeContrast = CONTRAST_SCENARIOS.find((s) => s.id === state.contrastId) || CONTRAST_SCENARIOS[0];

    const leftCol = el("div", { style: { display: "flex", flexDirection: "column", gap: "14px" } }, [
      el("div", { className: "vibe-panel-card" }, [
        el("h3", { textContent: "好提示词的五要素公式" }),
        el("div", { className: "vibe-formula-grid" }, FORMULA_ELEMENTS.map((item) =>
          el("div", { className: "vibe-formula-item" }, [
            el("strong", { textContent: item.title }),
            el("span", { textContent: item.desc })
          ])
        ))
      ]),

      el("div", { className: "vibe-panel-card" }, [
        el("div", { className: "vibe-sub-head" }, [
          el("h3", { textContent: "「差 Prompt vs 好 Prompt」效果对照" }),
          el("div", { className: "vibe-pill-group" }, CONTRAST_SCENARIOS.map((s) =>
            el("button", {
              type: "button",
              className: `vibe-filter-pill${s.id === activeContrast.id ? " active" : ""}`,
              textContent: s.label,
              onClick: () => {
                state.contrastId = s.id;
                render();
              }
            })
          ))
        ]),
        el("div", { className: "vibe-compare-grid" }, [
          el("div", { className: "vibe-compare-col bad" }, [
            el("strong", { textContent: "❌ 一句话模糊提问", style: { color: "#fca5a5", display: "block", marginBottom: "6px" } }),
            el("pre", { className: "vibe-prompt-box", textContent: activeContrast.badPrompt, style: { borderColor: "rgba(248,113,113,0.3)", color: "#fecaca", marginBottom: "8px" } }),
            el("div", { textContent: `常见翻车点：${activeContrast.badResult}`, style: { color: "#fecaca" } })
          ]),
          el("div", { className: "vibe-compare-col good" }, [
            el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" } }, [
              el("strong", { textContent: "✅ 结构化 VibeCoding 提问", style: { color: "#6ee7b7" } }),
              el("button", { type: "button", className: "vibe-btn sm", textContent: "复制好例子", onClick: () => copyPrompt(activeContrast.goodPrompt) })
            ]),
            el("pre", { className: "vibe-prompt-box", textContent: activeContrast.goodPrompt, style: { marginBottom: "8px" } }),
            el("div", { textContent: `关键技巧：${activeContrast.takeaway}`, style: { color: "#a7f3d0" } })
          ])
        ])
      ]),

      el("div", { className: "vibe-panel-card" }, [
        el("h3", { textContent: "AI 翻车急救（Debug 追问话术库）" }),
        el("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "10px" } },
          DEBUG_TEMPLATES.map((d) => el("div", { className: "vibe-module-card" }, [
            el("div", { className: "vibe-module-head" }, [
              el("strong", { textContent: d.title, style: { fontSize: "13px", color: "#f8fafc" } }),
              el("button", { type: "button", className: "vibe-btn sm", textContent: "复制话术", onClick: () => copyPrompt(d.template) })
            ]),
            el("span", { style: { fontSize: "11.5px", color: "#94a3b8" }, textContent: `适用时机：${d.when}` }),
            el("pre", { className: "vibe-prompt-box", textContent: d.template, style: { fontSize: "11.5px" } })
          ]))
        )
      ])
    ]);

    const b = state.builder;
    const previewPre = el("pre", { className: "vibe-prompt-box" });
    const scoreTextEl = el("strong", { style: { fontSize: "14px", color: "#6ee7b7" } });
    const scoreVerdictEl = el("span", { style: { fontSize: "12px", color: "#cbd5e1" } });
    const scoreFillEl = el("div", { className: "vibe-score-fill" });
    const tipsHost = el("div", { style: { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#fde68a" } });

    const refreshBuilderPreview = () => {
      const assembled = assembleBuilderPrompt();
      const ev = evaluateBuilderPrompt(assembled);
      previewPre.textContent = assembled;
      scoreTextEl.textContent = `完整度 ${ev.score}/100`;
      scoreVerdictEl.textContent = ev.verdict;
      scoreFillEl.style.width = `${ev.score}%`;
      tipsHost.textContent = "";
      ev.tips.forEach((tip) => {
        tipsHost.appendChild(el("div", { textContent: `• ${tip}` }));
      });
    };

    const typeSel = el("select", {
      onChange: (e) => {
        b.appType = e.target.value;
        refreshBuilderPreview();
      }
    }, ["小工具", "小游戏", "展示网页", "旧功能迭代"].map((t) =>
      el("option", { value: t, textContent: t, selected: b.appType === t })
    ));

    const nameIn = el("input", {
      type: "text",
      placeholder: "例如：小组辩论赛倒计时裁判台",
      value: b.appName,
      onInput: (e) => {
        b.appName = e.target.value;
        refreshBuilderPreview();
      }
    });
    const goalIn = el("textarea", {
      rows: 2,
      placeholder: "一句话描述谁在什么场景下使用、解决什么问题",
      value: b.goal,
      onInput: (e) => {
        b.goal = e.target.value;
        refreshBuilderPreview();
      }
    });
    const featuresIn = el("textarea", {
      rows: 5,
      placeholder: "按 1. 2. 3. 列出核心功能与异常规则，越具体越不容易翻车...",
      value: b.features,
      onInput: (e) => {
        b.features = e.target.value;
        refreshBuilderPreview();
      }
    });
    const acceptIn = el("textarea", {
      rows: 2,
      placeholder: "例如：快点切换不并发、重置后状态全清零、断网可正常操作",
      value: b.acceptance,
      onInput: (e) => {
        b.acceptance = e.target.value;
        refreshBuilderPreview();
      }
    });

    const loadPreset = (key) => {
      if (key === "clear") {
        b.appType = "小工具";
        b.appName = "";
        b.goal = "";
        b.features = "";
        b.acceptance = "";
        b.constraints = new Set(["single_html", "offline_zero_cdn", "edge_guard"]);
      } else {
        const p = BUILDER_PRESETS[key];
        if (!p) return;
        b.appType = p.appType;
        b.appName = p.appName;
        b.goal = p.goal;
        b.features = p.features;
        b.acceptance = p.acceptance;
        b.constraints = new Set(p.constraints);
      }
      render();
    };

    const rightCol = el("div", { className: "vibe-panel-card" }, [
      el("div", { className: "vibe-sub-head" }, [
        el("h3", { textContent: "交互式「提示词积木组装器」" }),
        el("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } }, [
          el("button", { type: "button", className: "vibe-btn sm", textContent: "示例：辩论倒计时", onClick: () => loadPreset("timer") }),
          el("button", { type: "button", className: "vibe-btn sm", textContent: "示例：接能量块", onClick: () => loadPreset("catcher") }),
          el("button", { type: "button", className: "vibe-btn sm", textContent: "清空", onClick: () => loadPreset("clear") })
        ])
      ]),
      el("div", { style: { display: "grid", gridTemplateColumns: "0.75fr 1.25fr", gap: "10px" } }, [
        el("div", { className: "vibe-field" }, [el("label", { textContent: "作品类型" }), typeSel]),
        el("div", { className: "vibe-field" }, [el("label", { textContent: "作品名称" }), nameIn])
      ]),
      el("div", { className: "vibe-field" }, [el("label", { textContent: "核心目标与使用场景" }), goalIn]),
      el("div", { className: "vibe-field" }, [el("label", { textContent: "功能拆解清单（编号写法最佳）" }), featuresIn]),
      el("div", { className: "vibe-field" }, [
        el("label", { textContent: "勾选技术与视觉约束积木" }),
        el("div", { style: { display: "flex", flexWrap: "wrap", gap: "7px" } }, BUILDER_CONSTRAINTS.map((c) => {
          const chk = el("input", {
            type: "checkbox",
            checked: b.constraints.has(c.id),
            onChange: (e) => {
              if (e.target.checked) b.constraints.add(c.id);
              else b.constraints.delete(c.id);
              refreshBuilderPreview();
            }
          });
          return el("label", { className: "vibe-chip-check" }, [chk, c.label]);
        }))
      ]),
      el("div", { className: "vibe-field" }, [el("label", { textContent: "验收标准与防坑边界" }), acceptIn]),

      el("div", { className: "vibe-score-bar" }, [
        scoreTextEl,
        el("div", { className: "vibe-score-meter" }, [scoreFillEl]),
        scoreVerdictEl
      ]),
      tipsHost,
      el("div", { className: "vibe-field" }, [
        el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, [
          el("label", { textContent: "实时组装生成的结构化 Prompt" }),
          el("div", { style: { display: "flex", gap: "8px" } }, [
            el("button", { type: "button", className: "vibe-btn sm", textContent: "一键复制", onClick: () => copyPrompt(assembleBuilderPrompt()) }),
            el("button", {
              type: "button",
              className: "vibe-btn sm primary",
              textContent: "带入投稿墙提交 →",
              onClick: () => openSubmissionModal(null, assembleBuilderPrompt())
            })
          ])
        ]),
        previewPre
      ])
    ]);

    refreshBuilderPreview();
    root.appendChild(el("div", { className: "vibe-workshop-grid" }, [leftCol, rightCol]));
  }

  function renderShowcaseTab(root) {
    const uid = currentUserId();
    const admin = isUserAdmin();

    const approvedList = state.submissions.filter((s) => s.status === "approved");
    const mineList = state.submissions.filter((s) => s.authorId === uid);
    const pendingList = state.submissions.filter((s) => s.status === "pending");
    const rejectedList = state.submissions.filter((s) => s.status === "rejected");

    const filterDefs = [
      { id: "approved", label: `全班展示墙 (${approvedList.length})` },
      { id: "mine", label: `我的投稿 (${mineList.length})` }
    ];
    if (admin) {
      filterDefs.push({ id: "pending", label: `待审核队列 (${pendingList.length})` });
      filterDefs.push({ id: "rejected", label: `已退回记录 (${rejectedList.length})` });
    } else if (!filterDefs.some((f) => f.id === state.showcaseFilter)) {
      state.showcaseFilter = "approved";
    }

    const list = state.showcaseFilter === "mine"
      ? mineList
      : (state.showcaseFilter === "pending"
        ? pendingList
        : (state.showcaseFilter === "rejected" ? rejectedList : approvedList));

    root.appendChild(el("div", { className: "vibe-filter-bar" }, [
      el("div", { className: "vibe-pill-group" }, filterDefs.map((f) => el("button", {
        type: "button",
        className: `vibe-filter-pill${state.showcaseFilter === f.id ? " active" : ""}`,
        textContent: f.label,
        onClick: () => {
          state.showcaseFilter = f.id;
          render();
        }
      }))),
      el("span", {
        style: { fontSize: "12px", color: "rgba(226,240,235,0.72)" },
        textContent: "鼓励提交 Prompt 方案 + 效果截图或单页 HTML，老师审核通过后可获 CS 武器库积分奖励"
      })
    ]));

    if (list.length === 0) {
      root.appendChild(el("div", { className: "vibe-panel-card" }, [
        el("h3", { textContent: "这里还没有作品哦" }),
        el("p", {
          style: { margin: 0, color: "#94a3b8", fontSize: "13px" },
          textContent: state.showcaseFilter === "mine"
            ? "点击右上角「+ 投稿我的作品」，分享你用提示词做出的第一个工具或小游戏吧！"
            : "等待同学们投稿并经过老师审核后，精彩作品将在这里展示。"
        })
      ]));
      return;
    }

    const grid = el("div", { className: "vibe-submissions-grid" });
    list.forEach((sub) => {
      const cardCls = `vibe-sub-card${sub.status === "pending" ? " is-pending" : (sub.status === "rejected" ? " is-rejected" : "")}`;
      const statusText = sub.status === "approved"
        ? (sub.rewardPoints > 0 ? `已上线 · +${sub.rewardPoints} 积分` : "已上线")
        : (sub.status === "pending" ? "待老师审核" : "需修改重交");
      const statusBadgeCls = sub.status === "approved"
        ? "vibe-badge starter"
        : (sub.status === "pending" ? "vibe-badge custom" : "vibe-badge");

      const avatarNode = el("span", { className: "vibe-sub-avatar" });
      if (String(sub.authorAvatar || "").startsWith("/")) {
        avatarNode.appendChild(el("img", { src: sub.authorAvatar, alt: sub.authorName }));
      } else {
        avatarNode.textContent = sub.authorAvatar || String(sub.authorName || "同").slice(0, 1);
      }

      const actionsLeft = [
        sub.status === "approved" ? el("button", {
          type: "button",
          className: `vibe-btn sm${sub.likedByMe ? " primary" : ""}`,
          textContent: `❤ ${sub.likeCount || 0}`,
          onClick: async () => {
            try {
              await apiRequest(`/api/vibe/submissions/${encodeURIComponent(sub.submissionId)}/like`, { method: "POST" });
              await loadVibeState();
            } catch (err) {
              toast(err.message || "点赞失败", "error");
            }
          }
        }) : null,
        el("button", {
          type: "button",
          className: "vibe-btn sm",
          textContent: "复制 Prompt",
          onClick: () => copyPrompt(sub.promptText)
        }),
        el("button", {
          type: "button",
          className: "vibe-btn sm",
          textContent: "导入工坊",
          onClick: () => {
            state.builder.appName = `${sub.title}（改写版）`;
            state.builder.features = sub.promptText;
            state.activeTab = "workshop";
            render();
            toast("已将该作品的 Prompt 导入积木工坊", "info");
          }
        })
      ];

      const actionsRight = [];
      if (sub.hasDemoHtml && sub.demoHtml) {
        actionsRight.push(el("button", {
          type: "button",
          className: "vibe-btn sm primary",
          textContent: "▶ 沙盒试玩",
          onClick: () => openSandboxModal(sub.title, sub.demoHtml, sub.promptText)
        }));
      }
      if ((sub.authorId === uid && sub.status !== "approved") || admin) {
        actionsRight.push(el("button", {
          type: "button",
          className: "vibe-btn sm",
          textContent: "编辑",
          onClick: () => openSubmissionModal(sub)
        }));
      }
      if (sub.authorId === uid || admin) {
        actionsRight.push(el("button", {
          type: "button",
          className: "vibe-btn sm danger",
          textContent: "删除",
          onClick: async () => {
            try {
              await apiRequest(`/api/vibe/submissions/${encodeURIComponent(sub.submissionId)}`, { method: "DELETE" });
              toast("已删除作品投稿", "success");
              await loadVibeState();
            } catch (err) {
              toast(err.message || "删除失败", "error");
            }
          }
        }));
      }

      let reviewPanel = null;
      if (admin && sub.status !== "approved") {
        const rewardSel = el("select", { style: { padding: "5px 8px", borderRadius: "8px", background: "#0b1315", color: "#fff", border: "1px solid rgba(255,255,255,0.18)", fontSize: "12px" } }, [
          el("option", { value: "50", textContent: "奖励 +50 CS 积分", selected: true }),
          el("option", { value: "100", textContent: "精选 +100 CS 积分" }),
          el("option", { value: "30", textContent: "鼓励 +30 CS 积分" }),
          el("option", { value: "0", textContent: "通过不发积分 (0)" })
        ]);
        const noteIn = el("input", {
          type: "text",
          placeholder: "审核评语（退回时建议说明修改点）",
          style: { width: "100%", padding: "6px 9px", borderRadius: "8px", background: "#0b1315", color: "#fff", border: "1px solid rgba(255,255,255,0.18)", fontSize: "12px" }
        });
        const doReview = async (decision) => {
          try {
            const res = await apiRequest(`/api/vibe/submissions/${encodeURIComponent(sub.submissionId)}/review`, {
              method: "POST",
              body: JSON.stringify({
                decision,
                rewardPoints: Number(rewardSel.value),
                reviewNote: noteIn.value.trim()
              })
            });
            toast(
              decision === "approve"
                ? `已审核通过${res.pointsAwarded ? `，并发放 +${res.pointsAwarded} 积分` : ""}`
                : "已退回给同学修改",
              "success"
            );
            await loadVibeState();
          } catch (err) {
            toast(err.message || "审核操作失败", "error");
          }
        };
        reviewPanel = el("div", { className: "vibe-review-box" }, [
          el("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" } }, [
            el("strong", { textContent: sub.rewardGranted ? "教师重审（已发过积分不重发）" : "教师审核操作", style: { fontSize: "12px", color: "#fde68a" } }),
            sub.rewardGranted ? null : rewardSel
          ]),
          noteIn,
          el("div", { style: { display: "flex", gap: "8px", justifyContent: "flex-end" } }, [
            el("button", { type: "button", className: "vibe-btn sm danger", textContent: "退回修改", onClick: () => doReview("reject") }),
            el("button", { type: "button", className: "vibe-btn sm primary", textContent: "通过并上线", onClick: () => doReview("approve") })
          ])
        ]);
      }

      const card = el("div", { className: cardCls }, [
        el("div", { className: "vibe-sub-head" }, [
          el("div", { className: "vibe-sub-author" }, [
            avatarNode,
            el("div", {}, [
              el("div", { style: { fontSize: "13px", fontWeight: "700", color: "#f8fafc" }, textContent: sub.authorName }),
              el("div", { style: { fontSize: "11px", color: "#94a3b8" }, textContent: `${CATEGORY_LABELS[sub.category] || "作品"} · ${formatTime(sub.updatedAt)}` })
            ])
          ]),
          el("span", { className: statusBadgeCls, textContent: statusText })
        ]),
        el("h4", { style: { margin: 0, fontSize: "15.5px", color: "#f8fafc" }, textContent: sub.title }),
        sub.screenshotUrl ? el("img", { className: "vibe-sub-shot", src: sub.screenshotUrl, alt: `${sub.title} 效果截图` }) : null,
        sub.reflection ? el("p", { style: { margin: 0, fontSize: "12.5px", color: "#cbd5e1", lineHeight: "1.5" }, textContent: sub.reflection }) : null,
        sub.reviewNote ? el("div", {
          className: `vibe-insight-box ${sub.status === "rejected" ? "pitfall" : "why"}`,
          textContent: `老师点评（${sub.reviewedBy || "教师"}）：${sub.reviewNote}`
        }) : null,
        el("pre", { className: "vibe-sub-prompt-snippet", textContent: sub.promptText }),
        reviewPanel,
        el("div", { className: "vibe-sub-actions" }, [
          el("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } }, actionsLeft),
          el("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } }, actionsRight)
        ])
      ]);
      grid.appendChild(card);
    });
    root.appendChild(grid);
  }

  function render() {
    renderSubnav();
    const root = document.getElementById("vibe-root");
    if (!root) return;
    root.textContent = "";

    if (state.loading && !state.loadedOnce) {
      root.appendChild(el("div", { className: "vibe-panel-card", textContent: "正在加载 VibeCoding 实验室内容..." }));
      return;
    }

    if (state.activeTab === "cases") renderCasesTab(root);
    else if (state.activeTab === "workshop") renderWorkshopTab(root);
    else renderShowcaseTab(root);
  }

  async function loadVibeState(opts = {}) {
    state.loading = true;
    try {
      const data = await apiRequest("/api/vibe/state");
      state.vibeEnabled = data.vibeEnabled !== false;
      state.cases = Array.isArray(data.cases) ? data.cases : [];
      state.submissions = Array.isArray(data.submissions) ? data.submissions : [];
      state.loadedOnce = true;
      if (opts.silent) {
        renderSubnav();
      } else {
        render();
      }
    } catch (err) {
      if (err.code === "VIBE_DISABLED" && !isUserAdmin()) {
        closeAllVibeModals();
        if (typeof window.AppRouter?.navigateTo === "function") {
          window.AppRouter.navigateTo("/", { replace: true });
        }
        toast(err.message || "老师已暂停 VibeCoding 实验室", "info");
        return;
      }
      if (!state.loadedOnce) {
        const root = document.getElementById("vibe-root");
        if (root) {
          root.textContent = "";
          root.appendChild(el("div", { className: "vibe-panel-card", textContent: err.message || "加载实验室失败，请稍后重试" }));
        }
      }
    } finally {
      state.loading = false;
    }
  }

  function bindStaticControls() {
    document.querySelectorAll(".vibe-subtab-btn[data-vibe-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.getAttribute("data-vibe-tab");
        if (!tab) return;
        state.activeTab = tab;
        render();
      });
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.getElementById("vibe-modals-host")?.hasChildNodes()) {
        closeAllVibeModals();
      }
    });
  }

  bindStaticControls();

  window.VibeLab = {
    onRouteEnter() {
      render();
      loadVibeState();
    },
    onServerStateChanged() {
      if (typeof window.AppRouter?.getRoute === "function" && window.AppRouter.getRoute() === "vibe") {
        const modalOpen = Boolean(document.getElementById("vibe-modals-host")?.hasChildNodes());
        const typingInWorkshop = state.activeTab === "workshop";
        loadVibeState({ silent: modalOpen || typingInWorkshop });
      } else {
        state.loadedOnce = false;
      }
    },
    onLabToggled(enabled) {
      state.vibeEnabled = !!enabled;
      if (!enabled && !isUserAdmin()) {
        closeAllVibeModals();
      }
    },
    closeModals: closeAllVibeModals
  };

  if (typeof window.AppRouter?.getRoute === "function" && window.AppRouter.getRoute() === "vibe") {
    window.VibeLab.onRouteEnter();
  }
})();
