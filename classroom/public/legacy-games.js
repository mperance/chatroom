"use strict";

(() => {
  const games = [
    { id: "ball", name: "球球大作战", subtitle: "经典道具竞技", icon: "icon-gamepad-2", className: "snake-glow-icon" },
    { id: "gun", name: "混乱大枪战", subtitle: "经典平台击退", icon: "icon-crosshair", className: "arena-card-icon" }
  ];
  const list = document.getElementById("sidebar-games-list");
  if (!list) return;

  const overlay = document.createElement("div");
  overlay.className = "legacy-game-overlay";
  overlay.innerHTML = `
    <section class="legacy-game-dialog" role="dialog" aria-modal="true" aria-labelledby="legacy-game-title">
      <header class="legacy-game-head">
        <strong class="legacy-game-title" id="legacy-game-title">经典游戏</strong>
        <span class="legacy-game-status" id="legacy-game-status"></span>
        <button type="button" class="legacy-game-close" aria-label="关闭经典游戏">×</button>
      </header>
      <iframe class="legacy-game-frame" title="经典游戏画面" allow="autoplay; fullscreen; gamepad"></iframe>
    </section>`;
  document.body.appendChild(overlay);
  const frame = overlay.querySelector("iframe");
  const title = overlay.querySelector("#legacy-game-title");
  const status = overlay.querySelector("#legacy-game-status");
  const closeButton = overlay.querySelector(".legacy-game-close");
  let lastTrigger = null;

  function closeGame() {
    if (!overlay.classList.contains("open")) return;
    overlay.classList.remove("open");
    frame.src = "about:blank";
    document.body.style.overflow = "";
    if (lastTrigger) lastTrigger.focus();
  }
  async function openGame(game, trigger) {
    lastTrigger = trigger;
    title.textContent = game.name;
    status.textContent = "正在验证登录身份…";
    overlay.classList.add("open");
    document.body.style.overflow = "hidden";
    frame.src = "about:blank";
    closeButton.focus();
    try {
      const res = await authFetch("/api/legacy/ticket", { method: "POST" });
      const data = await res.json();
      if (!res.ok || data.status !== "ok" || !data.ticket) throw new Error(data.message || "无法获取游戏登录票据");
      status.textContent = "正在进入游戏…";
      frame.src = `/legacy/chat?game=${encodeURIComponent(game.id)}&ticket=${encodeURIComponent(data.ticket)}`;
      frame.onload = () => { status.textContent = "已连接 · 按 Esc 可退出局内画面"; };
    } catch (err) {
      status.textContent = err.message || "进入失败，请重新登录后再试";
    }
  }

  for (const game of games) {
    const card = document.createElement("div");
    card.className = "channel-card game-card legacy-game-card";
    card.id = `channel-card-legacy-${game.id}`;
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.innerHTML = `
      <div class="channel-avatar game-avatar ${game.className}" aria-hidden="true">
        <svg class="ui-icon"><use href="assets/icons.svg#${game.icon}"></use></svg>
      </div>
      <div class="channel-meta">
        <div class="channel-title-row"><span class="channel-name">${game.name}</span><span class="channel-tag">经典</span></div>
        <div class="channel-preview">${game.subtitle}</div>
      </div>`;
    const activate = () => openGame(game, card);
    card.addEventListener("click", activate);
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); }
    });
    list.appendChild(card);
  }

  closeButton.addEventListener("click", closeGame);
  overlay.addEventListener("click", event => { if (event.target === overlay) closeGame(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape") closeGame(); });
})();
