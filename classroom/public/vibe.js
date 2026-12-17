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
    { title: "1. 给谁用、在哪用", desc: "先交代场景，例如「做成一个单独网页，没网也能打开，给班上同学上课用」。" },
    { title: "2. 解决什么问题", desc: "用一两句话说明白这个作品最核心的功能是什么。" },
    { title: "3. 一条条写清玩法", desc: "用 1、2、3 编号写清楚怎么点、怎么算分，以及「乱点/没填内容时怎么办」。" },
    { title: "4. 外观与材料要求", desc: "说清喜欢什么颜色风格、按钮放哪，或者叮嘱 AI「别去网上找打不开的图和音乐」。" },
    { title: "5. 怎么算做成功", desc: "提前写明几个检查标准（比如「点重置必须全部清零」），让 AI 做完自己先检查一遍。" }
  ];

  const CONTRAST_SCENARIOS = [
    {
      id: "snake",
      label: "小游戏 · 贪吃蛇",
      badPrompt: "帮我用 HTML 写一个好玩一点的贪吃蛇游戏，要漂亮一点。",
      badResult: "AI 全凭猜测发挥：经常出现连续按方向键时蛇直接原地掉头撞死自己、输了找不到重开按钮、手机上画面显示不全。",
      goodPrompt: "帮我做成一个单独的 HTML 网页版「霓虹贪吃蛇」（不用下载外部素材）：\n1. 手感规则：加一个最多记 2 步转弯的按键排队，严禁短时间连按两次键导致直接 180 度掉头撞死自己。\n2. 玩法和特效：按住空格加速变色、吃豆子炸出金色小火花、分数越高爬得越快。\n3. 操作兼容：同时支持键盘方向键和画面下方触屏方向按钮，输了按 R 或点按钮重开。",
      takeaway: "说清「单独网页 + 记两步不原地掉头 + 具体特效 + 触屏按钮」，一次就能做出高分作品。"
    },
    {
      id: "picker",
      label: "课堂工具 · 点名器",
      badPrompt: "写个点名器网页，能随机选一个学生。",
      badResult: "名字只能写死在代码里、每次都要刷新才能重置、同节课老抽到同一个人、从微信群复制逗号名单直接识别乱套。",
      goodPrompt: "做一个单个网页文件就能运行的「班级不重复点名器」：\n1. 名单兼容：输入框里不管是用换行、中文逗号、英文逗号还是空格粘贴名字，都能认出来并且去掉重复。\n2. 不重复规则：抽中过的同学放到下面已中奖小标签里不再重复抽，全班抽完友好提醒，提供「重置名单」按钮。\n3. 抽奖动效：点击开始后先把按钮锁住别让连点，名字先快后慢跳动 18 下，定格时变成金色放大。",
      takeaway: "把「老师粘贴名单格式五花八门」「抽完提醒」「抽奖时锁住按钮」想在前面，作品立马好用到飞起。"
    },
    {
      id: "modify",
      label: "功能升级 · 改旧网页",
      badPrompt: "帮我给番茄钟加个音效，顺便美化一下。",
      badResult: "AI 经常一不小心把整个网页重写一遍，结果你原本好好的圆环进度条弄没了，或者塞进一个打不开的国外音乐网址。",
      goodPrompt: "保留我原来的圆环进度条和倒计时功能不要乱改，只增加下面两个小功能：\n1. 倒计时归零时，让浏览器自己发出三声清脆铃声（千万别用网上的 MP3 链接，保证没网也能响）。\n2. 卡片底部加上「已完成 X 个番茄」统计；每次切换时长前，一定要先把上一次倒计时彻底停掉。",
      takeaway: "让 AI 改旧作品时，一定要写清「保留原有 X 不动，只加 Y」以及「别用网上音乐网址」。"
    },
    {
      id: "debug",
      label: "防坑规则 · 积分与闯关",
      badPrompt: "给我的闯关游戏加个积分奖励，通关就加 200 分。",
      badResult: "如果只把加分算在自己电脑浏览器里，调皮的同学按 F12 改个数字或者反复刷第 1 关就能无限白嫖积分。",
      goodPrompt: "给闯关游戏加上防作弊的积分奖励：\n1. 必须在后台服务器里记下每人已经领过奖的关卡，每关只有第一次打通才发 200 分，回头重玩同一关不重复发。\n2. 后台要检查上一关是否已经通过，不能跳过前面关卡直接偷领第 100 关奖励。\n3. 积分余额以服务器发回来的为准，网页只负责展示。",
      takeaway: "只要涉及「积分、排行榜、发奖励」，一定要告诉 AI「由后台服务器记账和检查，防止重复刷分」。"
    }
  ];

  const DEBUG_TEMPLATES = [
    {
      id: "dbg_console",
      title: "1. 点按钮没反应 / 网页变白屏了",
      when: "按了按钮毫无动静，按 F12 点「控制台(Console)」看到红色报错字",
      template: "我打开刚才的网页点【某个按钮】时没有反应（或白屏了），按 F12 看到控制台出现下面这些红字报错：\n【把红色报错英文和后面的数字行号复制到这里】\n请帮我查出哪里写错了，只修好这个问题，不要把其他好好的功能改掉。"
    },
    {
      id: "dbg_regression",
      title: "2. 加了新功能，旧功能反而坏了",
      when: "刚刚加上新玩法后，本来好好的计时、计分或按钮突然失灵",
      template: "加上【新功能】之后，本来正常的【旧功能名称】突然坏了（我本来希望它【怎么表现】，现在变成了【实际表现】）。\n请对比刚刚改过的地方，找出是哪一段影响了旧功能并修好，确保新旧功能都能正常用。"
    },
    {
      id: "dbg_layout",
      title: "3. 窗口变小或平板上按钮挤歪了",
      when: "全屏看着很正常，把窗口拉窄或在平板上打开时文字遮挡、要左右拖动",
      template: "这个网页在窄屏幕或平板宽度下排版挤在一起了：【具体说说哪个按钮或卡片被挡住/超出屏幕】。\n请保留电脑宽屏时的好看样子不变，帮我改成窗口变窄时自动换行、自动缩放，不要出现左右滚动条。"
    },
    {
      id: "dbg_state",
      title: "4. 连点好几次按钮画面乱掉了",
      when: "手快连续点「开始 / 抽奖 / 提交」，结果同时跑出两个倒计时或重复提交",
      template: "我测试时发现连续快速点击【某个按钮】，会让动作叠加在一起乱跳（或重复提交）。\n请帮我在点击后立刻把按钮暂时锁住变灰，直到这一轮结束或出错处理完再恢复可点击。"
    }
  ];

  const BUILDER_CONSTRAINTS = [
    { id: "single_html", label: "做成一个单独 HTML 网页", text: "做成一个单独、完整的 HTML 网页文件，下载保存到桌面双击就能直接用浏览器打开。" },
    { id: "offline_zero_cdn", label: "断网也能用（不连外部网址）", text: "不要引用任何网上的外部链接、远程图片或外部音乐文件，保证机房断网环境下 100% 能用。" },
    { id: "dark_glass", label: "深色酷炫玻璃卡片风格", text: "界面采用深色背景配合半透明发光玻璃卡片，字体大小和颜色对比清晰好认。" },
    { id: "responsive_touch", label: "电脑和平板/手机都能操作", text: "窗口大小变化时自动适配不乱跑，主要按钮在鼠标点击和触屏设备上都好按。" },
    { id: "web_audio", label: "自带轻快小提示音", text: "重要操作或倒计时结束时，让浏览器自己发出轻快的提示音效，不用外链音频，静音时不报错。" },
    { id: "edge_guard", label: "加上防手抖/防乱填保护", text: "做好空内容提醒、禁止狂点按钮叠加出错、点重置彻底清空恢复原状，怎么乱点都不崩溃。" }
  ];

  const BUILDER_PRESETS = {
    timer: {
      appType: "小工具",
      appName: "小组辩论赛双人倒计时台",
      goal: "给课堂辩论赛使用，左边正方、右边反方轮流倒计时，按一下切换就能自动暂停这一边、启动另一边。",
      features: "1. 顶部放「立论 2分钟 / 自由辩论 4分钟 / 总结 90秒」三个快速选时间按钮\n2. 左右两个大号数字钟分别代表正方（蓝）与反方（红），点中间「切换发言」自动暂停当前方并启动对方\n3. 剩最后 10 秒数字变红闪烁提醒，时间到了发出提示音并停表\n4. 顶部放「全部重置」按钮和声音开关",
      acceptance: "连续快速猛点切换按钮不会出现两边同时倒计时，点重置后双方时间和按钮状态完全恢复初始值。",
      constraints: ["single_html", "offline_zero_cdn", "dark_glass", "web_audio", "edge_guard"]
    },
    catcher: {
      appType: "小游戏",
      appName: "接住代码能量块（20 秒极速挑战）",
      goal: "单人休闲接物小游戏：控制底部的滑板左右移动接住掉落的绿色能量块，躲开红色炸弹。",
      features: "1. 游戏区大小适中，同时支持键盘左右方向键、A/D 键，以及鼠标或手指直接拖动滑板\n2. 接到绿色方块 +10 分，接到金色方块 +30 分，碰到红色炸弹扣 1 颗心（一共 3 颗心）\n3. 每局限时 20 秒，时间越往后掉落速度稍微加快增加紧张感\n4. 时间到或心扣光时显示得分、本机最高分和「再来一局」按钮",
      acceptance: "游戏结束时彻底停掉掉落和倒计时，点「再来一局」后分数、3 颗心和屏幕上的方块全部干干净净归零。",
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
        textContent: "安全隔离试玩模式：可以放心点按体验，这里的网页代码无法读取你的聊天室账号，也不能访问外部网站。"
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
    lines.push(`请帮我做一个【${b.appType}】：${b.appName.trim() || "（请补充作品名称）"}`);
    if (b.goal.trim()) {
      lines.push(`\n一、给谁用、解决什么问题\n${b.goal.trim()}`);
    }
    if (b.features.trim()) {
      lines.push(`\n二、具体怎么玩、怎么操作\n${b.features.trim()}`);
    }
    const pickedConstraints = BUILDER_CONSTRAINTS.filter((c) => b.constraints.has(c.id));
    if (pickedConstraints.length > 0) {
      lines.push(`\n三、外观与防坑要求`);
      pickedConstraints.forEach((c, idx) => lines.push(`${idx + 1}. ${c.text}`));
    }
    if (b.acceptance.trim()) {
      lines.push(`\n四、怎么算做成功（验收标准）\n${b.acceptance.trim()}`);
    }
    return lines.join("\n");
  }

  function evaluateBuilderPrompt(promptText) {
    const b = state.builder;
    let score = 15;
    const tips = [];

    if (b.appName.trim().length >= 3) score += 15;
    else tips.push("填一个清楚的作品名字，让 AI 一眼知道你想做什么。");

    if (b.goal.trim().length >= 12) score += 15;
    else tips.push("写明「给谁用、解决什么问题」，防止 AI 想歪。");

    const featureLines = b.features.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (featureLines.length >= 3) score += 25;
    else if (featureLines.length >= 1) {
      score += 12;
      tips.push("建议至少拆出 3 条编号说明（比如界面长啥样、怎么点、出问题怎么办）。");
    } else {
      tips.push("具体操作清单还空着：把想法拆成 1、2、3 条是写好提示词的核心秘诀！");
    }

    if (b.constraints.size >= 2) score += 15;
    else tips.push("建议至少勾选 2 个小积木（比如单独 HTML 网页、断网也能用）。");

    const hasEdgeWords = /防|禁|不许|不能|检查|上限|重置|归零|清零|空|提示|停|锁/.test(
      `${b.features}\n${b.acceptance}`
    );
    if (b.acceptance.trim().length >= 10 && hasEdgeWords) score += 15;
    else if (b.acceptance.trim().length >= 6) {
      score += 8;
      tips.push("成功标准里可以多加点防出错保护（如：猛点不出错、重置彻底归零）。");
    } else {
      tips.push("写一两句「做到什么现象才算成功」，AI 会做完自检再交给你。");
    }

    score = Math.min(100, score);
    const verdict = score >= 85 ? "写得很清楚 · 可直接发给 AI" : (score >= 60 ? "框架不错 · 再补一点防坑更好" : "说明太少 · AI 很容易乱发挥");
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
            activeCase.track === "platform" ? el("span", { className: "vibe-tag", textContent: "教学示范提问" }) : null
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
          textContent: `拆解：各功能怎么提问 (${(activeCase.modules || []).length})`,
          onClick: () => {
            state.caseDetailView = "modules";
            render();
          }
        }),
        el("button", {
          type: "button",
          className: state.caseDetailView === "timeline" ? "active" : "",
          textContent: `过程：一轮轮怎么改出来 (${(activeCase.timeline || []).length})`,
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
        el("h3", { textContent: "写好提示词的 5 个小秘诀" }),
        el("div", { className: "vibe-formula-grid" }, FORMULA_ELEMENTS.map((item) =>
          el("div", { className: "vibe-formula-item" }, [
            el("strong", { textContent: item.title }),
            el("span", { textContent: item.desc })
          ])
        ))
      ]),

      el("div", { className: "vibe-panel-card" }, [
        el("div", { className: "vibe-sub-head" }, [
          el("h3", { textContent: "「随便问 vs 聪明问」效果对比" }),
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
              el("strong", { textContent: "✅ 条理清晰的聪明问法", style: { color: "#6ee7b7" } }),
              el("button", { type: "button", className: "vibe-btn sm", textContent: "复制好例子", onClick: () => copyPrompt(activeContrast.goodPrompt) })
            ]),
            el("pre", { className: "vibe-prompt-box", textContent: activeContrast.goodPrompt, style: { marginBottom: "8px" } }),
            el("div", { textContent: `关键技巧：${activeContrast.takeaway}`, style: { color: "#a7f3d0" } })
          ])
        ])
      ]),

      el("div", { className: "vibe-panel-card" }, [
        el("h3", { textContent: "AI 做坏了怎么救场（常用追问话术）" }),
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
      placeholder: "例如：小组辩论赛双人倒计时台",
      value: b.appName,
      onInput: (e) => {
        b.appName = e.target.value;
        refreshBuilderPreview();
      }
    });
    const goalIn = el("textarea", {
      rows: 2,
      placeholder: "一句话说清给谁用、解决什么问题",
      value: b.goal,
      onInput: (e) => {
        b.goal = e.target.value;
        refreshBuilderPreview();
      }
    });
    const featuresIn = el("textarea", {
      rows: 5,
      placeholder: "建议按 1. 2. 3. 写出具体操作和规则，写得越细 AI 做得越准...",
      value: b.features,
      onInput: (e) => {
        b.features = e.target.value;
        refreshBuilderPreview();
      }
    });
    const acceptIn = el("textarea", {
      rows: 2,
      placeholder: "例如：狂点按钮不出错、点重置全部归零、没网也能打开",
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
      el("div", { className: "vibe-field" }, [el("label", { textContent: "给谁用、解决什么问题" }), goalIn]),
      el("div", { className: "vibe-field" }, [el("label", { textContent: "具体怎么玩、怎么操作（建议 1、2、3 分条写）" }), featuresIn]),
      el("div", { className: "vibe-field" }, [
        el("label", { textContent: "点选小要求积木" }),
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
      el("div", { className: "vibe-field" }, [el("label", { textContent: "怎么算做成功（防出错小要求）" }), acceptIn]),

      el("div", { className: "vibe-score-bar" }, [
        scoreTextEl,
        el("div", { className: "vibe-score-meter" }, [scoreFillEl]),
        scoreVerdictEl
      ]),
      tipsHost,
      el("div", { className: "vibe-field" }, [
        el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, [
          el("label", { textContent: "自动拼好的完整提示词" }),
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
