(() => {
  "use strict";

  const EFFECT_LABELS = {
    shield: (e) => `护盾+${e.value}`,
    draw: (e) => `抽牌+${e.value}`,
    energy: (e) => `回能+${e.value}`,
    burn: (e) => `灼烧${e.value}×${e.turns}`,
    lifesteal: (e) => `吸血${e.value}%`,
    weaken: (e) => `虚弱-${e.value}%`,
    thorns: (e) => `反伤${e.value}×${e.turns}`,
    pierce: () => "破甲",
    freeze: () => "冻结-1能",
    execute: (e) => `斩杀+${e.value}%`,
    shock: () => "震慑弃牌"
  };

  const QTYPE_LABELS = {
    choice: "四选一",
    input: "手输",
    combo: "连击"
  };

  const state = {
    sessionToken: "",
    self: null,
    gameEnabled: true,
    activeTab: "arena",
    subjectFilter: "全部",
    reviewFilter: "pending",
    approvedDecks: [],
    myDecks: [],
    leaderboard: [],
    champion: null,
    recentMatches: [],
    pvpRooms: [],
    adminQueue: [],
    aiConfig: null,
    rulesMeta: null,
    selectedDeckId: "",
    editingDeckId: "",
    pendingAvatarUrl: "",
    lastAsyncTargetDeckId: "",
    battle: null,
    challengeStepIdx: 0,
    challengeAnswers: [],
    challengeTimerId: null,
    studentPromptText: ""
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(raw) {
    return String(raw ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = null;
  function showToast(msg, ms = 2600) {
    const el = $("toast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.classList.remove("is-hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("is-hidden"), ms);
  }

  function getAuthHeaders(extra = {}) {
    const headers = { ...extra };
    if (state.sessionToken) {
      headers.Authorization = `Bearer ${state.sessionToken}`;
    }
    return headers;
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: "include",
      ...opts,
      headers: getAuthHeaders({
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
        ...(opts.headers || {})
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || `请求失败 (${res.status})`);
      err.data = data;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function sendParentWs(type, payload = {}) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "CARD_ARENA_WS_OUT", wsType: type, payload }, window.location.origin);
    }
  }

  function renderAvatarHtml(hero, cls = "hero-avatar") {
    if (hero?.avatarUrl) {
      return `<div class="${cls}"><img src="${escapeHtml(hero.avatarUrl)}" alt="${escapeHtml(hero.name || "")}"></div>`;
    }
    return `<div class="${cls}" style="border-color:${escapeHtml(hero?.accentColor || "#3b82f6")}55">${escapeHtml(hero?.emoji || "⚔️")}</div>`;
  }

  function formatEffectBadge(ef) {
    const fn = EFFECT_LABELS[ef.type];
    return fn ? fn(ef) : ef.type;
  }

  function extractJsonFromInput(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const candidate = fence ? fence[1].trim() : text;
    try {
      return JSON.parse(candidate);
    } catch (_) {
      const firstBrace = candidate.indexOf("{");
      const lastBrace = candidate.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      }
      throw new Error("JSON 语法无效，请检查括号与逗号是否完整");
    }
  }

  // ============================================================================
  // 数据加载与渲染
  // ============================================================================
  async function loadBootstrap() {
    try {
      const data = await api("/api/card-arena/bootstrap");
      state.self = data.self;
      state.gameEnabled = data.gameEnabled !== false;
      state.approvedDecks = data.approvedDecks || [];
      state.myDecks = data.myDecks || [];
      state.leaderboard = data.leaderboard || [];
      state.champion = data.champion || null;
      state.recentMatches = data.recentMatches || [];
      state.pvpRooms = data.pvpRooms || [];
      state.rulesMeta = data.rulesMeta || null;
      if (data.aiConfig) state.aiConfig = data.aiConfig;

      updateLockedUI();
      updateUserChrome(data.pendingCount || 0);
      syncActiveDeckSelect();
      renderArenaView();
      renderMyDecksView();

      if (data.activeMatch && data.activeMatch.status === "playing") {
        enterBattle(data.activeMatch);
      }
      if (state.self?.isAdmin && state.activeTab === "review") {
        await loadAdminQueue();
      }
    } catch (err) {
      if (err.status === 401) {
        $("user-pill").textContent = "请先在聊天室登录";
      } else {
        showToast(err.message);
      }
    }
  }

  async function loadAdminQueue() {
    if (!state.self?.isAdmin) return;
    try {
      const data = await api("/api/card-arena/admin/queue");
      state.adminQueue = data.decks || [];
      state.aiConfig = data.aiConfig || null;
      updatePendingBadge(data.pendingCount || 0);
      renderReviewView();
    } catch (err) {
      showToast(err.message);
    }
  }

  function updateLockedUI() {
    const locked = state.gameEnabled === false;
    $("locked-overlay").classList.toggle("is-hidden", !locked);
  }

  function updatePendingBadge(count) {
    const badge = $("review-pending-badge");
    if (!badge) return;
    badge.textContent = String(count);
    badge.classList.toggle("is-hidden", count <= 0);
  }

  function updateUserChrome(pendingCount) {
    const pill = $("user-pill");
    if (state.self) {
      const roleTag = state.self.isAdmin ? "教师" : "学生";
      pill.textContent = `${state.self.username} · ${roleTag}`;
    }
    const reviewTab = $("tab-btn-review");
    reviewTab.classList.toggle("is-hidden", !state.self?.isAdmin);
    updatePendingBadge(pendingCount);
  }

  function getPlayableDecks() {
    const mineApproved = state.myDecks.filter((d) => d.status === "approved");
    const officials = state.approvedDecks.filter((d) => d.isOfficial);
    const merged = [...mineApproved];
    for (const o of officials) {
      if (!merged.some((m) => m.deckId === o.deckId)) merged.push(o);
    }
    return merged;
  }

  function syncActiveDeckSelect() {
    const sel = $("active-deck-select");
    const playable = getPlayableDecks();
    if (!playable.some((d) => d.deckId === state.selectedDeckId)) {
      state.selectedDeckId = playable[0]?.deckId || "";
    }
    sel.innerHTML = playable
      .map((d) => `<option value="${escapeHtml(d.deckId)}">${escapeHtml(d.deckName)} (${escapeHtml(d.subject)})</option>`)
      .join("");
    sel.value = state.selectedDeckId;
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tab);
    });
    $("view-arena").classList.toggle("is-hidden", tab !== "arena");
    $("view-decks").classList.toggle("is-hidden", tab !== "decks");
    $("view-review").classList.toggle("is-hidden", tab !== "review");
    if (tab === "review" && state.self?.isAdmin) {
      loadAdminQueue();
    }
  }

  // ============================================================================
  // 渲染：擂台广场 / 我的卡组 / 教师审核
  // ============================================================================
  function renderArenaView() {
    // 1. 擂主条
    const champ = state.champion;
    const champEl = $("champion-banner");
    if (champ) {
      champEl.innerHTML = `
        <div class="champ-left">
          ${renderAvatarHtml({ avatarUrl: champ.heroAvatarUrl, emoji: champ.heroEmoji, name: champ.heroName, accentColor: "#f5b942" })}
          <div>
            <div class="champ-kicker">👑 当前擂主</div>
            <div class="champ-name">${escapeHtml(champ.heroName)} · ${escapeHtml(champ.username)}</div>
            <div class="champ-meta">${escapeHtml(champ.deckName)} · ${escapeHtml(champ.subject || "综合")} · 积分 ${champ.rating} · ${champ.wins} 胜${champ.streak >= 2 ? ` · ${champ.streak} 连胜` : ""}</div>
          </div>
        </div>
        <div>
          ${champ.deckId ? `<button type="button" class="btn btn-gold" data-challenge-deck="${escapeHtml(champ.deckId)}">挑战擂主</button>` : ""}
        </div>
      `;
    } else {
      champEl.innerHTML = `<div class="muted">等待首位擂主登台</div>`;
    }

    // 2. 实时 1v1 房间
    const myId = state.self?.userId || "";
    const myHosting = state.pvpRooms.find((r) => r.hostUserId === myId);
    $("btn-create-pvp").classList.toggle("is-hidden", !!myHosting);
    $("btn-cancel-pvp").classList.toggle("is-hidden", !myHosting);
    if (myHosting) {
      $("btn-cancel-pvp").textContent = `取消 #${myHosting.roomId}`;
    }

    const roomsEl = $("pvp-rooms-inline");
    if (state.pvpRooms.length === 0) {
      roomsEl.innerHTML = `<span class="muted" style="font-size:12px;">暂无等待房间</span>`;
    } else {
      roomsEl.innerHTML = state.pvpRooms
        .map((r) => {
          const isMine = r.hostUserId === myId;
          return `
            <span class="room-chip">
              <span>${escapeHtml(r.hero?.emoji || "⚔️")} ${escapeHtml(r.hostName)} · ${escapeHtml(r.subject)}</span>
              ${isMine
                ? `<span class="muted">等待中</span>`
                : `<button type="button" class="btn btn-primary btn-sm" data-join-room="${escapeHtml(r.roomId)}">应战</button>`}
            </span>
          `;
        })
        .join("");
    }

    // 3. 学科筛选
    const subjects = ["全部", ...Array.from(new Set(state.approvedDecks.map((d) => d.subject).filter(Boolean)))];
    if (!subjects.includes(state.subjectFilter)) state.subjectFilter = "全部";
    $("subject-filters").innerHTML = subjects
      .map((s) => `<button type="button" class="pill ${s === state.subjectFilter ? "is-active" : ""}" data-subject="${escapeHtml(s)}">${escapeHtml(s)}</button>`)
      .join("");

    // 4. 过审卡组网格
    const list = state.subjectFilter === "全部"
      ? state.approvedDecks
      : state.approvedDecks.filter((d) => d.subject === state.subjectFilter);

    const grid = $("approved-decks-grid");
    if (list.length === 0) {
      grid.innerHTML = `<div class="empty-muted">暂无上架卡组</div>`;
    } else {
      grid.innerHTML = list
        .map((d) => `
          <article class="deck-card">
            <div class="deck-card-head">
              ${renderAvatarHtml(d.hero)}
              <div style="min-width:0;flex:1;">
                <div class="deck-title">${escapeHtml(d.deckName)}</div>
                <div class="deck-sub">${escapeHtml(d.hero.name)} · ${escapeHtml(d.ownerName)}</div>
              </div>
            </div>
            <div class="tags-row">
              <span class="tag tag-subject">${escapeHtml(d.subject)}</span>
              ${d.isOfficial ? `<span class="tag tag-official">官方示例</span>` : ""}
              <span class="tag">${d.cards.length} 张卡</span>
              <span class="tag">${d.summary?.totalUniqueQuestions || 0} 题库</span>
            </div>
            <div class="deck-card-foot">
              <span class="deck-record">${d.wins || 0}胜 ${d.losses || 0}负</span>
              <div class="deck-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-inspect-deck="${escapeHtml(d.deckId)}">详情</button>
                <button type="button" class="btn btn-primary btn-sm" data-challenge-deck="${escapeHtml(d.deckId)}">挑战</button>
              </div>
            </div>
          </article>
        `)
        .join("");
    }

    // 5. 排行榜
    const lbEl = $("leaderboard-list");
    if (state.leaderboard.length === 0) {
      lbEl.innerHTML = `<div class="empty-muted">暂无战绩</div>`;
    } else {
      lbEl.innerHTML = state.leaderboard
        .slice(0, 10)
        .map((r) => `
          <div class="rank-row">
            <div class="rank-left">
              <span class="rank-num ${r.rank === 1 ? "top1" : ""}">${r.rank}</span>
              <span>${escapeHtml(r.username)}</span>
            </div>
            <span class="rank-rating">${r.rating} · ${r.wins}胜</span>
          </div>
        `)
        .join("");
    }

    // 6. 近期战报
    const rmEl = $("recent-matches-list");
    if (state.recentMatches.length === 0) {
      rmEl.innerHTML = `<div class="empty-muted">暂无对局</div>`;
    } else {
      rmEl.innerHTML = state.recentMatches
        .slice(0, 6)
        .map((m) => `
          <div class="match-row">
            <b>${escapeHtml(m.winnerName)}</b> 击败 ${escapeHtml(m.loserName)}
            <div>${escapeHtml(m.winnerDeckName)} · ${m.turns}回合</div>
          </div>
        `)
        .join("");
    }
  }

  function renderMyDecksView() {
    $("my-decks-count").textContent = `${state.myDecks.length}/3`;
    const grid = $("my-decks-grid");
    if (state.myDecks.length === 0) {
      grid.innerHTML = `<div class="empty-muted">还没有自创卡组，点右上角「+ 导入卡组」提交你的第一套 AI 卡组</div>`;
      return;
    }

    const statusMap = {
      pending: { text: "审核中", cls: "tag-pending" },
      approved: { text: "已上架", cls: "tag-approved" },
      rejected: { text: "需修改", cls: "tag-rejected" }
    };

    grid.innerHTML = state.myDecks
      .map((d) => {
        const st = statusMap[d.status] || statusMap.pending;
        return `
          <article class="deck-card">
            <div class="deck-card-head">
              ${renderAvatarHtml(d.hero)}
              <div style="min-width:0;flex:1;">
                <div class="deck-title">${escapeHtml(d.deckName)}</div>
                <div class="deck-sub">${escapeHtml(d.hero.name)} · ${escapeHtml(d.subject)} · ${escapeHtml(d.gradeLevel || "")}</div>
              </div>
              <span class="tag ${st.cls}">${st.text}</span>
            </div>
            <div class="tags-row">
              <span class="tag">${d.cards.length} 张卡</span>
              <span class="tag">${d.summary?.totalUniqueQuestions || 0} 去重题</span>
              <span class="tag">${d.wins || 0}胜 ${d.losses || 0}负</span>
            </div>
            ${d.reviewFeedback ? `<div class="feedback-strip">审核意见：${escapeHtml(d.reviewFeedback)}</div>` : ""}
            <div class="deck-card-foot">
              <span class="deck-record">${d.status === "approved" ? "可上台对战" : "过审后上线"}</span>
              <div class="deck-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-edit-deck="${escapeHtml(d.deckId)}">编辑</button>
                <button type="button" class="btn btn-danger btn-sm" data-delete-deck="${escapeHtml(d.deckId)}">删除</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderReviewView() {
    document.querySelectorAll("#review-filters .pill").forEach((p) => {
      p.classList.toggle("is-active", p.dataset.status === state.reviewFilter);
    });
    const list = state.reviewFilter === "all"
      ? state.adminQueue
      : state.adminQueue.filter((d) => d.status === state.reviewFilter);

    const el = $("review-queue-list");
    if (list.length === 0) {
      el.innerHTML = `<div class="empty-muted">当前分类暂无卡组</div>`;
      return;
    }

    const statusMap = {
      pending: { text: "待审核", cls: "tag-pending" },
      approved: { text: "已上架", cls: "tag-approved" },
      rejected: { text: "已驳回", cls: "tag-rejected" }
    };

    el.innerHTML = list
      .map((d) => {
        const st = statusMap[d.status] || statusMap.pending;
        const cardsHtml = (d.cards || [])
          .map((c) => {
            let sample = "";
            if (Array.isArray(c.vocabPairs) && c.vocabPairs.length) {
              sample = c.vocabPairs.slice(0, 3).map((v) => `${v.term}=${v.meaning}`).join(" ｜ ");
            } else if (c.formulaTemplate) {
              sample = `动态公式：${c.formulaTemplate.promptTemplate} [${c.formulaTemplate.expression}]`;
            } else if (Array.isArray(c.questionPool) && c.questionPool.length) {
              sample = c.questionPool.slice(0, 2).map((q) => `${q.prompt} → ${q.answer}`).join(" ｜ ");
            }
            const statLine = c.kind === "attack"
              ? `伤害 ${c.damage}`
              : `${c.shield ? `护盾 ${c.shield} ` : ""}${c.heal ? `回血 ${c.heal}` : ""}`;
            const efStr = (c.effects || []).map(formatEffectBadge).join("、");
            return `
              <div class="review-card-item">
                <b>[${c.cost}费] ${escapeHtml(c.name)}</b> · ${QTYPE_LABELS[c.questionType] || c.questionType} · ${statLine} ${efStr ? `· ${escapeHtml(efStr)}` : ""} · 题量 ${c.statsMeta?.effectivePoolSize || 0} · 预算 ${c.statsMeta?.spentBudget || 0}/${c.statsMeta?.allowedBudget || 0}
                <div class="review-sample-q">${escapeHtml(sample)}</div>
              </div>
            `;
          })
          .join("");

        return `
          <article class="review-card" data-review-id="${escapeHtml(d.deckId)}">
            <div class="review-head">
              <div class="deck-card-head">
                ${renderAvatarHtml(d.hero)}
                <div>
                  <div class="deck-title">${escapeHtml(d.deckName)} <span class="tag ${st.cls}" style="margin-left:6px;">${st.text}</span></div>
                  <div class="deck-sub">${escapeHtml(d.ownerName)} · ${escapeHtml(d.subject)} · ${escapeHtml(d.gradeLevel || "")} · ${d.cards.length}张卡 · ${d.summary?.totalUniqueQuestions || 0}去重题</div>
                </div>
              </div>
              <div class="bar-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-copy-audit="${escapeHtml(d.deckId)}">复制给 AI 审核</button>
                <button type="button" class="btn btn-ghost btn-sm" data-run-ai="${escapeHtml(d.deckId)}">AI 自动初审</button>
              </div>
            </div>

            ${d.aiReview ? `
              <div class="review-ai-box"><b>AI 初审（${escapeHtml(d.aiReview.verdict || "")}${d.aiReview.score !== null ? ` · ${d.aiReview.score}/100` : ""}）</b>\n${escapeHtml(d.aiReview.rawText || "")}</div>
            ` : ""}

            <details class="review-cards-toggle">
              <summary>展开查看全部 ${d.cards.length} 张卡牌与抽样题库</summary>
              <div class="review-card-table">${cardsHtml}</div>
            </details>

            <div class="review-actions-row">
              <input type="text" class="text-input review-feedback-input" data-fb-input="${escapeHtml(d.deckId)}" value="${escapeHtml(d.reviewFeedback || "")}" placeholder="可选：给学生的修改意见或评语">
              <button type="button" class="btn btn-danger btn-sm" data-review-act="reject" data-review-deck="${escapeHtml(d.deckId)}">驳回</button>
              <button type="button" class="btn btn-success btn-sm" data-review-act="approve" data-review-deck="${escapeHtml(d.deckId)}">通过上架</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // ============================================================================
  // 战斗视图与答题交互
  // ============================================================================
  function enterBattle(battleState) {
    state.battle = battleState;
    $("lobby-view").classList.add("is-hidden");
    $("battle-view").classList.remove("is-hidden");
    renderBattle();
  }

  function exitBattleToLobby() {
    clearChallengeCountdown();
    state.battle = null;
    $("challenge-modal").classList.add("is-hidden");
    $("result-modal").classList.add("is-hidden");
    $("battle-view").classList.add("is-hidden");
    $("lobby-view").classList.remove("is-hidden");
    loadBootstrap();
  }

  function renderFighterBar(f, isMe, canEndTurn) {
    const hpPct = Math.max(0, Math.min(100, Math.round((f.hp / f.maxHp) * 100)));
    const statuses = [];
    if (f.shield > 0) statuses.push(`<span class="stat-chip stat-shield">🛡️ ${f.shield}</span>`);
    if (f.burn) statuses.push(`<span class="stat-chip stat-burn">🔥 ${f.burn.value}×${f.burn.turns}</span>`);
    if (f.weaken) statuses.push(`<span class="stat-chip stat-debuff">虚弱-${f.weaken.value}%</span>`);
    if (f.thorns) statuses.push(`<span class="stat-chip stat-shield">反伤${f.thorns.value}</span>`);
    if (f.nextFreezePenalty > 0) statuses.push(`<span class="stat-chip stat-debuff">❄️ 下回合-1能</span>`);

    return `
      <div class="fighter-identity" title="${escapeHtml(f.hero.passiveName ? `被动【${f.hero.passiveName}】${f.hero.passiveDesc}` : "")}">
        ${renderAvatarHtml(f.hero)}
        <div>
          <div style="font-weight:700;">${escapeHtml(f.hero.name)} <span class="muted" style="font-weight:400;font-size:12px;">· ${escapeHtml(f.username)}</span></div>
          <div style="font-size:11px;color:var(--muted);">${escapeHtml(f.deckName)} · 牌库 ${f.drawCount}</div>
        </div>
      </div>

      <div class="fighter-hp-wrap">
        <div class="hp-top">
          <span>HP</span>
          <b>${f.hp} / ${f.maxHp}</b>
        </div>
        <div class="hp-track">
          <div class="hp-fill ${hpPct <= 35 ? "is-low" : ""}" style="width:${hpPct}%"></div>
        </div>
      </div>

      <div class="fighter-stats">
        <span class="stat-chip stat-energy">⚡ ${f.energy}/${f.maxEnergy}</span>
        ${statuses.join("")}
        ${isMe
          ? `<button type="button" class="btn btn-gold btn-sm" id="btn-end-turn" ${canEndTurn ? "" : "disabled"}>结束回合</button>`
          : `<span class="stat-chip">手牌 ${f.handCount}</span>`}
      </div>
    `;
  }

  function renderBattle() {
    const b = state.battle;
    if (!b) return;

    const canAct = b.status === "playing" && b.isMyTurn && !b.pendingChallenge;
    $("battle-opp-bar").innerHTML = renderFighterBar(b.opp, false, false);
    $("battle-me-bar").innerHTML = renderFighterBar(b.me, true, canAct);
    $("btn-end-turn")?.addEventListener("click", handleEndTurn);

    const turnChip = $("battle-turn-chip");
    turnChip.textContent = `第 ${b.turnNumber} 回合 · ${b.isMyTurn ? "你的回合" : "对手回合"}`;
    turnChip.classList.toggle("my-turn", b.isMyTurn);

    // 结算与答错学习解析卡片
    const resEl = $("battle-resolution-card");
    if (b.lastResolution) {
      const r = b.lastResolution;
      const wrongItems = (r.results || []).filter((it) => !it.correct);
      const learnHtml = wrongItems.length > 0 && r.responderSide === "me"
        ? wrongItems
          .map((it) => `
            <div class="resolution-learn">
              <div>${escapeHtml(it.prompt)}</div>
              <div class="learn-ans">正确答案：${escapeHtml(it.correctAnswer)}</div>
              <div class="learn-exp">${escapeHtml(it.explanation || "")}</div>
            </div>
          `)
          .join("")
        : "";
      resEl.innerHTML = `<div class="resolution-headline">${escapeHtml(r.summaryText || "")}</div>${learnHtml}`;
      resEl.classList.remove("is-hidden");
    } else {
      resEl.classList.add("is-hidden");
    }

    // 等待对手答题提示
    const waitEl = $("battle-wait-banner");
    if (b.pendingChallenge && !b.pendingChallenge.isMyAnswer) {
      waitEl.textContent = `对手正在作答【${b.pendingChallenge.cardName}】...`;
      waitEl.classList.remove("is-hidden");
    } else {
      waitEl.classList.add("is-hidden");
    }

    // 精简战报流
    $("battle-log-strip").innerHTML = (b.logs || [])
      .slice(-2)
      .map((l) => `<span>${escapeHtml(l.text)}</span>`)
      .join("<span>·</span>");

    // 渲染手牌
    const handEl = $("battle-hand");
    handEl.innerHTML = (b.me.hand || [])
      .map((c) => {
        const playable = canAct && c.cost <= b.me.energy;
        const mainStat = c.kind === "attack"
          ? `⚔️ ${c.damage}`
          : [c.shield ? `🛡️ ${c.shield}` : "", c.heal ? `❤️ ${c.heal}` : ""].filter(Boolean).join(" ") || "✨ 增益";
        const efBadges = (c.effects || [])
          .map((e) => `<span class="tcg-ef-badge">${escapeHtml(formatEffectBadge(e))}</span>`)
          .join("");
        return `
          <button type="button" class="tcg-card kind-${c.kind}" data-play-uid="${escapeHtml(c.uid)}" ${playable ? "" : "disabled"}>
            <div class="tcg-head">
              <span class="tcg-cost">${c.cost}</span>
              <span class="tcg-name">${escapeHtml(c.name)}</span>
            </div>
            <div class="tcg-main-stat">${mainStat}</div>
            <div class="tcg-effects">${efBadges}</div>
            <div class="tcg-meta">
              <span>${QTYPE_LABELS[c.questionType] || c.questionType}${c.comboCount > 1 ? `×${c.comboCount}` : ""}</span>
              <span>${c.poolSize}题</span>
            </div>
          </button>
        `;
      })
      .join("");

    // 答题弹窗
    if (b.status === "playing" && b.pendingChallenge && b.pendingChallenge.isMyAnswer) {
      openChallengeModal(b.pendingChallenge);
    } else {
      clearChallengeCountdown();
      $("challenge-modal").classList.add("is-hidden");
    }

    // 终局结算
    const resModal = $("result-modal");
    if (b.status === "finished") {
      const iWon = b.winnerSide === "me";
      $("result-icon").textContent = iWon ? "🏆" : "⚔️";
      $("result-title").textContent = iWon ? "擂台获胜" : "惜败落幕";
      $("result-sub").textContent = `${b.me.hero.name} vs ${b.opp.hero.name} · 共 ${b.turnNumber} 回合`;
      $("btn-result-rematch").classList.toggle("is-hidden", b.mode !== "async");
      resModal.classList.remove("is-hidden");
    } else {
      resModal.classList.add("is-hidden");
    }
  }

  function clearChallengeCountdown() {
    if (state.challengeTimerId) {
      clearInterval(state.challengeTimerId);
      state.challengeTimerId = null;
    }
  }

  let currentOpenChallengeId = "";
  function openChallengeModal(pc) {
    if (currentOpenChallengeId !== pc.challengeId) {
      currentOpenChallengeId = pc.challengeId;
      state.challengeStepIdx = 0;
      state.challengeAnswers = [];
    }
    const modal = $("challenge-modal");
    modal.classList.remove("is-hidden");
    const tag = $("challenge-tag");
    const isAttack = pc.cardKind === "attack";
    tag.textContent = isAttack ? `🛡️ 防御 · ${pc.cardName}` : `✨ 发动 · ${pc.cardName}`;
    tag.classList.toggle("is-support", !isAttack);

    const updateTimer = () => {
      const left = Math.max(0, Math.ceil((pc.expiresAt - Date.now()) / 1000));
      $("challenge-timer").textContent = `${left}s`;
    };
    clearChallengeCountdown();
    updateTimer();
    state.challengeTimerId = setInterval(updateTimer, 300);

    renderChallengeStep(pc);
  }

  function renderChallengeStep(pc) {
    const items = pc.items || [];
    const item = items[state.challengeStepIdx];
    if (!item) return;

    const stepEl = $("challenge-step");
    stepEl.classList.toggle("is-hidden", items.length <= 1);
    stepEl.textContent = `第 ${state.challengeStepIdx + 1} / ${items.length} 题`;

    $("challenge-prompt").textContent = item.prompt;
    const optsEl = $("challenge-options");
    const formEl = $("challenge-input-form");

    if (item.mode === "choice" && Array.isArray(item.options) && item.options.length > 0) {
      formEl.classList.add("is-hidden");
      optsEl.classList.remove("is-hidden");
      optsEl.innerHTML = item.options
        .map((opt) => `<button type="button" class="option-btn" data-answer-opt="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`)
        .join("");
    } else {
      optsEl.classList.add("is-hidden");
      formEl.classList.remove("is-hidden");
      const input = $("challenge-text-input");
      input.value = "";
      setTimeout(() => input.focus(), 20);
    }
  }

  async function recordStepAnswer(answerText) {
    const b = state.battle;
    const pc = b?.pendingChallenge;
    if (!pc) return;
    state.challengeAnswers.push(String(answerText || "").trim());
    if (state.challengeStepIdx + 1 < pc.items.length) {
      state.challengeStepIdx += 1;
      renderChallengeStep(pc);
      return;
    }

    const payload = {
      matchId: b.matchId,
      challengeId: pc.challengeId,
      answers: state.challengeAnswers.slice()
    };
    currentOpenChallengeId = "";
    clearChallengeCountdown();

    if (b.mode === "pvp") {
      sendParentWs("card_arena_answer", payload);
      return;
    }
    try {
      const res = await api("/api/card-arena/battle/answer", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      state.battle = res.state;
      renderBattle();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handlePlayCard(cardUid) {
    const b = state.battle;
    if (!b || b.status !== "playing") return;
    if (b.mode === "pvp") {
      sendParentWs("card_arena_play_card", { matchId: b.matchId, cardUid });
      return;
    }
    try {
      const res = await api("/api/card-arena/battle/play", {
        method: "POST",
        body: JSON.stringify({ matchId: b.matchId, cardUid })
      });
      state.battle = res.state;
      renderBattle();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleEndTurn() {
    const b = state.battle;
    if (!b || b.status !== "playing") return;
    if (b.mode === "pvp") {
      sendParentWs("card_arena_end_turn", { matchId: b.matchId });
      return;
    }
    try {
      const res = await api("/api/card-arena/battle/end-turn", {
        method: "POST",
        body: JSON.stringify({ matchId: b.matchId })
      });
      state.battle = res.state;
      renderBattle();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleSurrender() {
    const b = state.battle;
    if (!b) return;
    if (b.status === "finished") {
      exitBattleToLobby();
      return;
    }
    if (b.mode === "pvp") {
      sendParentWs("card_arena_surrender", { matchId: b.matchId });
      return;
    }
    try {
      const res = await api("/api/card-arena/battle/surrender", {
        method: "POST",
        body: JSON.stringify({ matchId: b.matchId })
      });
      state.battle = res.state;
      renderBattle();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function startAsyncChallenge(targetDeckId) {
    state.lastAsyncTargetDeckId = targetDeckId;
    try {
      const res = await api("/api/card-arena/async/start", {
        method: "POST",
        body: JSON.stringify({
          myDeckId: state.selectedDeckId,
          targetDeckId
        })
      });
      enterBattle(res.state);
    } catch (err) {
      showToast(err.message);
    }
  }

  // ============================================================================
  // 导入、校验、头像上传、规范提示词与审核操作
  // ============================================================================
  function openImportModal(editDeck = null) {
    state.editingDeckId = editDeck ? editDeck.deckId : "";
    state.pendingAvatarUrl = editDeck?.hero?.avatarUrl || "";
    $("import-modal-title").textContent = editDeck ? `编辑卡组 · ${editDeck.deckName}` : "导入 AI 卡组";

    if (editDeck) {
      const editable = {
        schemaVersion: "1.0",
        deckName: editDeck.deckName,
        subject: editDeck.subject,
        gradeLevel: editDeck.gradeLevel,
        hero: editDeck.hero,
        cards: editDeck.cards
      };
      $("import-json-input").value = JSON.stringify(editable, null, 2);
    } else {
      $("import-json-input").value = "";
    }

    updateImportAvatarPreview(editDeck?.hero?.emoji || "⚔️");
    $("import-validation-box").innerHTML = `<div class="empty-muted">粘贴 JSON 后点击「校验预览」</div>`;
    $("import-modal").classList.remove("is-hidden");
  }

  function updateImportAvatarPreview(fallbackEmoji = "⚔️") {
    const el = $("import-avatar-preview");
    if (state.pendingAvatarUrl) {
      el.innerHTML = `<img src="${escapeHtml(state.pendingAvatarUrl)}" alt="角色图">`;
    } else {
      el.textContent = fallbackEmoji;
    }
  }

  async function handleAvatarFileSelected(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast("图片不能超过 2MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const ext = (file.name.split(".").pop() || "png").toLowerCase();
        const res = await api("/api/upload/avatar", {
          method: "POST",
          body: JSON.stringify({ data: reader.result, ext })
        });
        state.pendingAvatarUrl = res.url;
        updateImportAvatarPreview();
        // 同步写入当前 JSON 框的 hero.avatarUrl
        try {
          const parsed = extractJsonFromInput($("import-json-input").value);
          if (parsed && parsed.hero) {
            parsed.hero.avatarUrl = res.url;
            $("import-json-input").value = JSON.stringify(parsed, null, 2);
          }
        } catch (_) {}
        showToast("角色立绘已上传");
      } catch (err) {
        showToast(err.message);
      }
    };
    reader.readAsDataURL(file);
  }

  function renderValidationResult(res) {
    const box = $("import-validation-box");
    const lines = [];
    if (res.ok) {
      lines.push(`<div class="val-ok">✓ 规则与预算校验通过（${res.summary.cardCount} 张卡 · ${res.summary.totalUniqueQuestions} 去重题）</div>`);
    } else {
      lines.push(`<div class="val-err"><b>未通过校验：</b></div>`);
      for (const e of res.errors || []) {
        lines.push(`<div class="val-err">• ${escapeHtml(e)}</div>`);
      }
    }
    for (const r of res.cardReports || []) {
      const over = r.spentBudget > r.allowedBudget;
      lines.push(`
        <div class="val-row">
          <span>[${r.cost}费] ${escapeHtml(r.name)} (${QTYPE_LABELS[r.questionType] || r.questionType} · ${r.effectivePoolSize}题)</span>
          <span style="color:${over ? "#fca5a5" : "#6ee7b7"};font-weight:700;">${r.spentBudget}/${r.allowedBudget}</span>
        </div>
      `);
    }
    box.innerHTML = lines.join("");
  }

  async function validateCurrentImportJson() {
    let parsed;
    try {
      parsed = extractJsonFromInput($("import-json-input").value);
      if (!parsed) throw new Error("请先粘贴卡组 JSON");
    } catch (err) {
      $("import-validation-box").innerHTML = `<div class="val-err">${escapeHtml(err.message)}</div>`;
      return null;
    }
    if (state.pendingAvatarUrl && parsed.hero) {
      parsed.hero.avatarUrl = state.pendingAvatarUrl;
    }
    if (parsed.hero?.emoji) updateImportAvatarPreview(parsed.hero.emoji);
    try {
      const res = await api("/api/card-arena/validate", {
        method: "POST",
        body: JSON.stringify({ deck: parsed })
      });
      renderValidationResult(res);
      return { parsed, res };
    } catch (err) {
      showToast(err.message);
      return null;
    }
  }

  async function submitCurrentImportDeck() {
    const checked = await validateCurrentImportJson();
    if (!checked || !checked.res.ok) {
      showToast("请先修正标红的规则或预算项");
      return;
    }
    try {
      await api("/api/card-arena/decks", {
        method: "POST",
        body: JSON.stringify({
          deckId: state.editingDeckId || undefined,
          deck: checked.parsed
        })
      });
      $("import-modal").classList.add("is-hidden");
      showToast("已提交老师审核");
      await loadBootstrap();
    } catch (err) {
      if (err.data?.errors) renderValidationResult({ ok: false, ...err.data });
      showToast(err.message);
    }
  }

  async function openStudentPromptModal() {
    $("prompt-modal").classList.remove("is-hidden");
    if (!state.studentPromptText) {
      try {
        const res = await fetch("./docs/student-ai-prompt.md?v=ca1");
        state.studentPromptText = await res.text();
      } catch (_) {
        state.studentPromptText = "读取规范文档失败";
      }
    }
    $("student-prompt-content").textContent = state.studentPromptText;
  }

  function openInspectModal(deckId) {
    const deck = state.approvedDecks.find((d) => d.deckId === deckId) || state.myDecks.find((d) => d.deckId === deckId);
    if (!deck) return;
    $("inspect-title").textContent = `${deck.deckName} · ${deck.hero.name}`;
    const passive = state.rulesMeta?.passives?.[deck.hero.passiveId];
    const cardsHtml = deck.cards
      .map((c) => {
        const stat = c.kind === "attack"
          ? `⚔️ ${c.damage}`
          : [c.shield ? `🛡️ ${c.shield}` : "", c.heal ? `❤️ ${c.heal}` : ""].filter(Boolean).join(" ");
        const ef = (c.effects || []).map(formatEffectBadge).join(" · ");
        return `
          <div class="review-card-item">
            <b>[${c.cost}费] ${escapeHtml(c.name)}</b> · ${stat} ${ef ? `· ${escapeHtml(ef)}` : ""}
            <div class="review-sample-q">${QTYPE_LABELS[c.questionType] || c.questionType} · 题池 ${c.statsMeta?.effectivePoolSize || 0} 题${c.flavor ? ` · ${escapeHtml(c.flavor)}` : ""}</div>
          </div>
        `;
      })
      .join("");
    $("inspect-body").innerHTML = `
      <div class="deck-card-head" style="margin-bottom:12px;">
        ${renderAvatarHtml(deck.hero)}
        <div>
          <div class="deck-title">${escapeHtml(deck.hero.name)} <span class="muted" style="font-size:12px;">${escapeHtml(deck.hero.title || "")}</span></div>
          <div class="deck-sub">${escapeHtml(deck.subject)} · 被动：${escapeHtml(passive ? `${passive.name}（${passive.desc}）` : deck.hero.passiveId)}</div>
        </div>
      </div>
      <div class="review-card-table">${cardsHtml}</div>
    `;
    $("inspect-modal").classList.remove("is-hidden");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    }
  }

  // ============================================================================
  // 事件绑定
  // ============================================================================
  function bindEvents() {
    $("main-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-tab");
      if (btn?.dataset.tab) switchTab(btn.dataset.tab);
    });

    $("active-deck-select").addEventListener("change", (e) => {
      state.selectedDeckId = e.target.value;
    });

    $("btn-refresh-arena").addEventListener("click", () => {
      loadBootstrap();
      sendParentWs("card_arena_list_rooms");
    });

    $("btn-refresh-review").addEventListener("click", loadAdminQueue);

    $("btn-create-pvp").addEventListener("click", () => {
      sendParentWs("card_arena_create_room", { deckId: state.selectedDeckId });
    });

    $("btn-cancel-pvp").addEventListener("click", () => {
      sendParentWs("card_arena_cancel_room", {});
    });

    // 擂台点击代理
    $("view-arena").addEventListener("click", (e) => {
      const subj = e.target.closest("[data-subject]");
      if (subj) {
        state.subjectFilter = subj.dataset.subject;
        renderArenaView();
        return;
      }
      const join = e.target.closest("[data-join-room]");
      if (join) {
        sendParentWs("card_arena_join_room", {
          roomId: join.dataset.joinRoom,
          deckId: state.selectedDeckId
        });
        return;
      }
      const challenge = e.target.closest("[data-challenge-deck]");
      if (challenge) {
        startAsyncChallenge(challenge.dataset.challengeDeck);
        return;
      }
      const inspect = e.target.closest("[data-inspect-deck]");
      if (inspect) {
        openInspectModal(inspect.dataset.inspectDeck);
      }
    });

    // 我的卡组代理
    $("btn-open-import").addEventListener("click", () => openImportModal(null));
    $("btn-open-prompt").addEventListener("click", openStudentPromptModal);

    $("my-decks-grid").addEventListener("click", async (e) => {
      const editBtn = e.target.closest("[data-edit-deck]");
      if (editBtn) {
        const deck = state.myDecks.find((d) => d.deckId === editBtn.dataset.editDeck);
        if (deck) openImportModal(deck);
        return;
      }
      const delBtn = e.target.closest("[data-delete-deck]");
      if (delBtn) {
        const id = delBtn.dataset.deleteDeck;
        if (!confirm("确定删除这套卡组吗？")) return;
        try {
          await api(`/api/card-arena/decks/${encodeURIComponent(id)}`, { method: "DELETE" });
          showToast("卡组已删除");
          await loadBootstrap();
        } catch (err) {
          showToast(err.message);
        }
      }
    });

    // 审核面板代理
    $("review-filters").addEventListener("click", (e) => {
      const p = e.target.closest("[data-status]");
      if (p) {
        state.reviewFilter = p.dataset.status;
        renderReviewView();
      }
    });

    $("review-queue-list").addEventListener("click", async (e) => {
      const copyBtn = e.target.closest("[data-copy-audit]");
      if (copyBtn) {
        try {
          const res = await api(`/api/card-arena/admin/decks/${encodeURIComponent(copyBtn.dataset.copyAudit)}/audit-prompt`);
          await copyText(res.prompt);
          showToast("已复制审核提示词与完整卡组 JSON");
        } catch (err) {
          showToast(err.message);
        }
        return;
      }
      const aiBtn = e.target.closest("[data-run-ai]");
      if (aiBtn) {
        aiBtn.disabled = true;
        aiBtn.textContent = "初审中...";
        try {
          await api(`/api/card-arena/admin/decks/${encodeURIComponent(aiBtn.dataset.runAi)}/ai-review`, {
            method: "POST"
          });
          showToast("AI 初审已完成");
          await loadAdminQueue();
        } catch (err) {
          showToast(err.message, 3600);
          aiBtn.disabled = false;
          aiBtn.textContent = "AI 自动初审";
        }
        return;
      }
      const revBtn = e.target.closest("[data-review-act]");
      if (revBtn) {
        const deckId = revBtn.dataset.reviewDeck;
        const action = revBtn.dataset.reviewAct;
        const fbInput = document.querySelector(`[data-fb-input="${CSS.escape(deckId)}"]`);
        const feedback = fbInput ? fbInput.value.trim() : "";
        try {
          await api(`/api/card-arena/admin/decks/${encodeURIComponent(deckId)}/review`, {
            method: "POST",
            body: JSON.stringify({ action, feedback })
          });
          showToast(action === "approve" ? "已通过并上架擂台" : "已驳回给学生修改");
          await loadAdminQueue();
          await loadBootstrap();
        } catch (err) {
          showToast(err.message);
        }
      }
    });

    // AI 接口配置弹窗
    $("btn-open-ai-config").addEventListener("click", () => {
      const cfg = state.aiConfig || {};
      $("cfg-base-url").value = cfg.baseUrl || "";
      $("cfg-model").value = cfg.model || "deepseek-chat";
      $("cfg-api-key").value = "";
      $("cfg-key-hint").textContent = cfg.configured ? `(已配置 ${cfg.apiKeyMasked})` : "(未配置)";
      $("ai-config-modal").classList.remove("is-hidden");
    });

    $("btn-save-ai-config").addEventListener("click", async () => {
      try {
        const rawKey = $("cfg-api-key").value.trim();
        const res = await api("/api/card-arena/admin/ai-config", {
          method: "POST",
          body: JSON.stringify({
            baseUrl: $("cfg-base-url").value.trim(),
            model: $("cfg-model").value.trim(),
            apiKey: rawKey || (state.aiConfig?.configured ? "__KEEP__" : "")
          })
        });
        state.aiConfig = res.aiConfig;
        $("ai-config-modal").classList.add("is-hidden");
        showToast("审核 AI 接口配置已保存");
      } catch (err) {
        showToast(err.message);
      }
    });

    // 导入弹窗按钮
    $("btn-upload-avatar").addEventListener("click", () => $("import-avatar-file").click());
    $("import-avatar-file").addEventListener("change", (e) => {
      handleAvatarFileSelected(e.target.files?.[0]);
      e.target.value = "";
    });
    $("btn-pick-json").addEventListener("click", () => $("import-json-file").click());
    $("import-json-file").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $("import-json-input").value = String(reader.result || "");
        validateCurrentImportJson();
      };
      reader.readAsText(file);
      e.target.value = "";
    });
    $("btn-load-sample").addEventListener("click", async () => {
      try {
        const res = await api("/api/card-arena/decks/official_english_starter/sample");
        $("import-json-input").value = JSON.stringify(res.deck, null, 2);
        await validateCurrentImportJson();
      } catch (err) {
        showToast(err.message);
      }
    });
    $("btn-validate-json").addEventListener("click", validateCurrentImportJson);
    $("btn-submit-deck").addEventListener("click", submitCurrentImportDeck);

    $("btn-copy-student-prompt").addEventListener("click", async () => {
      await copyText(state.studentPromptText || "");
      showToast("规范提示词已复制");
    });

    // 战斗交互
    $("battle-hand").addEventListener("click", (e) => {
      const cardBtn = e.target.closest("[data-play-uid]");
      if (cardBtn && !cardBtn.disabled) {
        handlePlayCard(cardBtn.dataset.playUid);
      }
    });

    $("challenge-options").addEventListener("click", (e) => {
      const opt = e.target.closest("[data-answer-opt]");
      if (opt) recordStepAnswer(opt.dataset.answerOpt);
    });

    $("challenge-input-form").addEventListener("submit", (e) => {
      e.preventDefault();
      recordStepAnswer($("challenge-text-input").value);
    });

    $("btn-battle-surrender").addEventListener("click", handleSurrender);
    $("btn-result-lobby").addEventListener("click", exitBattleToLobby);
    $("btn-result-rematch").addEventListener("click", () => {
      if (state.lastAsyncTargetDeckId) startAsyncChallenge(state.lastAsyncTargetDeckId);
      else exitBattleToLobby();
    });

    // 关闭弹窗
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => $(btn.dataset.close)?.classList.add("is-hidden"));
    });
  }

  // ============================================================================
  // 父页面（聊天室）通信桥接
  // ============================================================================
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data || {};
    if (msg.type === "CARD_ARENA_INIT") {
      state.sessionToken = String(msg.sessionToken || "");
      loadBootstrap().then(() => sendParentWs("card_arena_list_rooms"));
    } else if (msg.type === "CARD_ARENA_GAME_LOCKED") {
      state.gameEnabled = !msg.locked;
      updateLockedUI();
      if (msg.locked && state.battle) {
        exitBattleToLobby();
      }
    } else if (msg.type === "CARD_ARENA_LOGOUT") {
      state.sessionToken = "";
      state.self = null;
      exitBattleToLobby();
    } else if (msg.type === "CARD_ARENA_WS_IN") {
      const wsType = msg.wsType;
      const payload = msg.payload || {};
      if (wsType === "card_arena_rooms") {
        state.pvpRooms = payload.rooms || [];
        renderArenaView();
      } else if (wsType === "card_arena_room_created") {
        showToast(`已创建 1v1 约战房间 #${payload.room?.roomId || ""}`);
      } else if (wsType === "card_arena_state") {
        enterBattle(payload);
      } else if (wsType === "card_arena_error") {
        showToast(payload.message || "操作失败");
      }
    }
  });

  bindEvents();
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: "CARD_ARENA_READY" }, window.location.origin);
  } else {
    // 独立直开调试模式：自动尝试读取 cookie 会话
    loadBootstrap();
  }
})();
