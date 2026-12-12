/* 《脑力守护者：知识卡牌对决》V3.0 完整界面：三派系状态栏 / 实体卡包商店 / 15张卡组构筑 / 羊皮纸考纲 / 烈焰 1.5x 秒表 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const DATA = KD.DATA;
  const { esc, safeAsset } = DATA;

  const dom = {};
  let setupCfg = {
    mode: 'campaign', // 'campaign' | 'ai' | 'online'
    aiPreset: 'normal',
    deckSource: 'custom', // 'custom' | 'Math' | 'Chinese' | 'English' | 'Combo'
    redChar: 'boy_mage',
    blueChar: 'boy_tech',
    redName: '红方同学'
  };
  let deckBuilderOnClose = null;

  let builderFilter = { grade: 'all', subject: 'all', rarity: 'all' };
  let selectedCardUid = null;
  let dragState = null;
  let activeQuote = { 0: '', 1: '' };
  let quoteTimers = { 0: null, 1: null };
  let lastUrgentBeepSec = -1;
  let inspectorEl = null;

  function cacheDom() {
    dom.app = document.getElementById('app');
    dom.topBar = document.getElementById('top-bar');
    dom.stageRoot = document.getElementById('stage-root');
    dom.duelOverlay = document.getElementById('duel-overlay');
    dom.bannerLayer = document.getElementById('banner-layer');
    dom.popupLayer = document.getElementById('popup-layer');
    dom.modalRoot = document.getElementById('modal-root');
    dom.toastLayer = document.getElementById('toast-layer');
  }

  function showToast(msg, ms) {
    if (!dom.toastLayer) return;
    while (dom.toastLayer.children.length >= 2) {
      dom.toastLayer.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.textContent = String(msg || '');
    dom.toastLayer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, ms || 2300);
  }

  function getActiveState() {
    if (KD.MP && KD.MP.isInOnlineMatch()) return KD.MP.getViewState();
    return KD.Engine.getState();
  }

  function getLocalSeatIdx(st) {
    if (!st) return 0;
    if (st.mode === 'online' && KD.MP) return KD.MP.getMySeatIdx();
    return 0;
  }

  function canLocalControl(st) {
    if (!st || st.phase !== 'action') return false;
    const myIdx = getLocalSeatIdx(st);
    const active = st.players[st.activeIdx];
    if (!active || active.isAI) return false;
    return st.activeIdx === myIdx;
  }

  function getHeroCenter(idx) {
    const el = document.querySelector(`.hero-zone[data-player-idx="${idx}"] .hero-sprite-wrap`);
    if (el) {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 };
    }
    return { x: idx === 0 ? window.innerWidth * 0.24 : window.innerWidth * 0.76, y: window.innerHeight * 0.48 };
  }

  function spawnPopup(playerIdx, text, kind) {
    const pt = getHeroCenter(playerIdx);
    const el = document.createElement('div');
    el.className = `float-popup ${kind || 'dmg'}`;
    el.textContent = text;
    el.style.left = `${pt.x + (Math.random() - 0.5) * 32}px`;
    el.style.top = `${pt.y - 24}px`;
    dom.popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  function triggerHeroAnim(playerIdx, cls, ms) {
    const zone = document.querySelector(`.hero-zone[data-player-idx="${playerIdx}"]`);
    if (!zone) return;
    zone.classList.remove('anim-attack-right', 'anim-attack-left', 'anim-hit', 'anim-fizzle');
    void zone.offsetWidth;
    zone.classList.add(cls);
    setTimeout(() => zone.classList.remove(cls), ms || 520);
  }

  function triggerScreenShake(large) {
    if (!dom.app) return;
    const cls = large ? 'shake-lg' : 'shake-sm';
    dom.app.classList.remove('shake-sm', 'shake-lg');
    void dom.app.offsetWidth;
    dom.app.classList.add(cls);
    setTimeout(() => dom.app.classList.remove(cls), 420);
  }

  function showHeroQuote(playerIdx, text, ms) {
    activeQuote[playerIdx] = text;
    if (quoteTimers[playerIdx]) clearTimeout(quoteTimers[playerIdx]);
    const el = document.getElementById(`hero-quote-${playerIdx}`);
    if (el) {
      el.textContent = text;
      el.classList.remove('hidden');
    }
    quoteTimers[playerIdx] = setTimeout(() => {
      activeQuote[playerIdx] = '';
      const qEl = document.getElementById(`hero-quote-${playerIdx}`);
      if (qEl) qEl.classList.add('hidden');
    }, ms || 2200);
  }

  // ==================== 标题大厅界面 ====================
  function renderTitleScreen() {
    if (!dom.topBar || !dom.stageRoot) return;
    if (setupCfg.mode !== 'campaign' && setupCfg.mode !== 'online') {
      setupCfg.mode = 'campaign';
    }
    setupCfg.deckSource = 'custom';
    selectedCardUid = null;
    clearDrag();
    dom.topBar.classList.add('hidden');
    dom.duelOverlay.classList.add('hidden');
    dom.bannerLayer.classList.add('hidden');
    dom.bannerLayer.classList.remove('interactive');

    const prof = KD.Profile.getProfile();
    const deckSum = KD.Profile.getDeckSummary();
    const colProg = KD.Profile.getCollectionProgress();
    const redChar = DATA.CHARACTERS[setupCfg.redChar] || DATA.CHARACTERS.boy_mage;
    const blueChar = DATA.CHARACTERS[setupCfg.blueChar] || DATA.CHARACTERS.boy_tech;

    const charChipsHtml = (selectedId, targetKey) => DATA.PLAYABLE_CHAR_IDS.map((cid) => {
      const ch = DATA.CHARACTERS[cid];
      return `
        <button type="button" class="char-chip ${selectedId === cid ? 'active' : ''}"
          data-pick-char="${esc(cid)}" data-pick-side="${targetKey}" title="${esc(ch.name)} · ${esc(ch.title)}">
          <img src="${safeAsset(ch.avatar)}" alt="${esc(ch.name)}" decoding="async" />
        </button>
      `;
    }).join('');

    let rightSetupHtml = '';
    const campProg = KD.Profile.getCampaignProgress ? KD.Profile.getCampaignProgress() : { highestUnlocked: 1, stars: {} };
    const campCleared = Object.values(campProg.stars || {}).filter((v) => v > 0).length;
    const campTotalStars = Object.values(campProg.stars || {}).reduce((s, v) => s + (Number(v) || 0), 0);
    const frontierStage = KD.Campaign ? KD.Campaign.getStage(campProg.highestUnlocked || 1) : null;

    if (setupCfg.mode === 'campaign') {
      const fTrait = frontierStage && frontierStage.trait ? frontierStage.trait : null;
      rightSetupHtml = `
        <div class="setup-box">
          <div class="setup-label">
            <span>🗺️ 百关手绘大冒险进度</span>
            <span style="color:#8c3d15;">已通 ${campCleared}/100 关 · ⭐ ${campTotalStars}/300</span>
          </div>
          <div style="font-size:12px;color:#3d2f22;line-height:1.55;font-weight:700;">
            当前前沿：<strong>第 ${campProg.highestUnlocked || 1} 关 · ${esc(frontierStage ? frontierStage.chapterName : '晨光书院村')}</strong>
            ${fTrait && fTrait.id !== 'none' ? `<span class="grade-tag" style="color:${fTrait.color};background:${fTrait.bg};margin-left:4px;">${fTrait.icon} ${esc(fTrait.name)}</span>` : ''}<br/>
            ❤️ <strong>每通完一关自动回满血</strong> · 🎁 <strong>学生每首通一关自动发放 +200 CS武器库积分！</strong>
          </div>
        </div>
      `;
    } else {
      const envNote = KD.ChatBridge && KD.ChatBridge.embedded
        ? '已接入聊天室实时 WebSocket 联机 · 独立设备携带 15 张卡组与实时抢答打断'
        : (KD.MP && KD.MP.isLanHttpMode()
          ? '独立设备 WebSocket 实时对抗 · 支持电脑/平板/手机一键快速匹配或房号对战！'
          : '支持跨浏览器标签页 WebSocket/通道 1v1 联机实测 · 自动同步 15 张卡组');
      rightSetupHtml = `
        <div class="setup-box">
          <div class="setup-label"><span>🌐 在线实时 PvP（独立设备 WebSocket）</span></div>
          <div style="font-size:12px;color:#3d546e;line-height:1.5;font-weight:700;">
            ${esc(envNote)}<br/>点击下方「进入在线对战大厅」即可一键匹配或开房 PK！
          </div>
        </div>
      `;
    }

    const startLabel = setupCfg.mode === 'campaign'
      ? '🗺️ 进入百关手绘闯关地图'
      : '🌐 进入在线对战大厅';
    const isTeacher = KD.Profile.isTeacher();
    const authUser = (KD.Auth && KD.Auth.getUser()) || (KD.Profile.getBoundAccount && KD.Profile.getBoundAccount());
    const isCloudSynced = !!(KD.Auth && KD.Auth.isCloudSynced && KD.Auth.isCloudSynced());
    const csPoints = (KD.Auth && KD.Auth.getCsPoints) ? KD.Auth.getCsPoints() : 0;
    const displayUserName = authUser ? (authUser.username || authUser.name || authUser.account || '同学') : '同学';
    const coinText = isTeacher ? '💰 金币：∞ · 卡包：∞' : `💰 学分金币：${prof.coins}`;
    const packCountLabel = isTeacher ? '∞无限' : `${KD.Profile.getTotalOwnedPacks()}包`;
    const showBackToClassroomLink = !isCloudSynced && !(KD.ChatBridge && KD.ChatBridge.embedded) && location.pathname.startsWith('/knowledge-duel');
    const isSuperAdmin = !!(authUser && (authUser.isSuperAdmin || String(authUser.role || '').toLowerCase() === 'super_admin'));
    const roleLabel = isSuperAdmin
      ? `👑 ${esc(displayUserName)} · 超管账号`
      : (isTeacher
        ? `👩‍🏫 ${esc(displayUserName)} · 老师账号`
        : (isCloudSynced ? `🎓 ${esc(displayUserName)} · 学生账号` : `🎓 ${esc(displayUserName)} · 体验模式`));

    dom.stageRoot.innerHTML = `
      <div class="title-screen">
        <div class="title-econ-bar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="account-role-badge ${isTeacher ? 'is-teacher' : 'is-student'}" title="${isCloudSynced ? esc(`已同步云课堂账号：${authUser?.account || authUser?.userId}（${authUser?.role}），闯关与卡组自动保存至服务器`) : '从云课堂主站进入即可自动同步个人账号存档'}">
              ${roleLabel}${isCloudSynced ? ' ☁️' : ''}
            </span>
            <span class="coin-badge ${isTeacher ? 'is-teacher-coin' : ''}" id="title-coin-val">${coinText}</span>
            ${isCloudSynced ? `<span class="coin-badge cs-pts-pill" id="title-cs-pts-val" title="CS 武器库积分（可按 1积分 ⇄ 2金币 双向兑换）">🧰 武器库积分：${isTeacher ? '∞' : csPoints}</span>` : ''}
            ${showBackToClassroomLink ? '<a class="mini-btn" href="/" style="text-decoration:none;" title="返回云课堂主站自动同步学生/老师身份与云端存档">🔗 回云课堂同步</a>' : ''}
            <span style="font-size:12px;color:#5c4938;font-weight:800;">
              🗺️ ${campCleared}/100关 · 📚 图鉴 ${colProg.unlocked}/${colProg.total}
            </span>
          </div>
          <div class="econ-actions">
            ${!isTeacher && KD.Profile.canClaimDaily() ? '<button type="button" class="cta-pill daily-btn" id="btn-claim-daily">✨ 领今日 +120💰</button>' : ''}
            <button type="button" class="cta-pill exchange-btn" id="btn-open-exchange">💱 积分⇄金币</button>
            <button type="button" class="cta-pill campaign-btn" id="btn-open-campaign">🗺️ 百关地图 (${campCleared}/100)</button>
            <button type="button" class="cta-pill ritual-btn ${(isTeacher || KD.Profile.getTotalOwnedPacks() > 0) ? 'has-packs' : ''}" id="btn-open-ritual">🕯️ 开包室 (${packCountLabel})</button>
            <button type="button" class="cta-pill deck-btn" id="btn-open-builder">🎴 卡组 (${deckSum.total}/${deckSum.exact})</button>
            <button type="button" class="cta-pill pack-btn" id="btn-open-packs">🎁 买卡包</button>
          </div>
        </div>

        <div class="title-hero-showcase">
          <div class="title-char-wrap red-side">
            <img class="title-char" src="${safeAsset(redChar.sprite)}" alt="${esc(redChar.name)}" decoding="async" />
          </div>
          <div class="title-logo-center">
            <img class="title-vs-badge" src="${safeAsset('assets/ui_vs_logo.png')}" alt="VS" decoding="async" />
            <h1 class="game-title">脑力守护者：知识卡牌对决</h1>
            <p class="game-subtitle">手绘百关大冒险 × 学科免疫与特攻 × 佛山 40 单元英语 × 纯计算限时连击</p>
          </div>
          <div class="title-char-wrap blue-side">
            <img class="title-char" src="${safeAsset(blueChar.sprite)}" alt="${esc(blueChar.name)}" decoding="async" />
          </div>
        </div>

        <div class="title-panel">
          <div class="mode-grid">
            <button type="button" class="mode-card ${setupCfg.mode === 'campaign' ? 'is-selected' : ''}" data-mode="campaign">
              <div class="mode-card-title">🗺️ 百关手绘闯关 · 4 大篇章</div>
              <div class="mode-card-desc">开心消消乐式 100 关蜿蜒地图！每通完一关自动回满血，首通即赠 +200 CS 武器库积分！</div>
            </button>
            <button type="button" class="mode-card ${setupCfg.mode === 'online' ? 'is-selected' : ''}" data-mode="online">
              <div class="mode-card-title">🌐 在线实时 PvP</div>
              <div class="mode-card-desc">独立设备 WebSocket 跨屏 1v1，携带你的专属 15 张卡组与同学实时抢答打断！</div>
            </button>
          </div>

          <div class="setup-row">
            <div class="setup-box">
              <div class="setup-label"><span>🔴 我方 / 红方角色</span><span>${esc(redChar.name)} · ${esc(redChar.specialty)}</span></div>
              <div class="char-picker">${charChipsHtml(setupCfg.redChar, 'redChar')}</div>
            </div>
            ${rightSetupHtml}
          </div>

          <div class="setup-box" style="margin-bottom:14px;">
            <div class="setup-label">
              <span>🎴 当前出战卡组（严格 15 张自组卡组）</span>
              <span>数 ${deckSum.subjects.Math} · 语 ${deckSum.subjects.Chinese} · 英 ${deckSum.subjects.English}</span>
            </div>
            <div class="my-deck-only-row">
              <span class="opt-pill active" style="cursor:default;">🎴 我的卡组 (${deckSum.total}/${deckSum.exact}张)</span>
              <span class="my-deck-sub-pill">📐 数学 ${deckSum.subjects.Math} 张</span>
              <span class="my-deck-sub-pill">📜 语文 ${deckSum.subjects.Chinese} 张</span>
              <span class="my-deck-sub-pill">🌍 英语 ${deckSum.subjects.English} 张</span>
              <button type="button" class="mini-btn info" id="btn-title-edit-deck" style="margin-left:auto;">✏️ 编辑 / 调整我的卡组</button>
            </div>
          </div>

          <div class="title-actions">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="secondary-btn" id="btn-show-rules">📖 三大派系与公式</button>
              <button type="button" class="secondary-btn" id="btn-open-banks">📚 海量题库 (200英/100语)</button>
              <button type="button" class="secondary-btn" id="btn-title-perf">${KD.VFX.getPerfMode() === 'fast' ? '⚡ 流畅模式' : '✨ 画质模式'}</button>
              <button type="button" class="secondary-btn" id="btn-title-bgm">${KD.Audio.isBgmMuted() ? '🔇 音乐关' : '🎵 音乐开'}</button>
            </div>
            <button type="button" class="primary-btn" id="btn-start-game">${startLabel}</button>
          </div>
        </div>
      </div>
    `;

    bindTitleEvents();
  }

  function bindTitleEvents() {
    document.getElementById('btn-claim-daily')?.addEventListener('click', () => {
      const res = KD.Profile.claimDailyCoins();
      if (res.ok) {
        KD.Audio.playSfx('correct');
        showToast(`✨ 领取今日学分补给 +${res.amount} 💰！`);
        renderTitleScreen();
      } else showToast(res.error);
    });

    document.getElementById('btn-open-exchange')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openExchangeModal('points_to_coins');
    });

    document.getElementById('btn-open-campaign')?.addEventListener('click', () => {
      KD.Audio.unlock();
      KD.Audio.playSfx('click');
      if (KD.CampaignUI) KD.CampaignUI.open();
    });

    document.getElementById('btn-open-ritual')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openPackRitualRoom();
    });

    document.getElementById('btn-open-builder')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openDeckBuilderModal();
    });

    document.getElementById('btn-title-edit-deck')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openDeckBuilderModal();
    });

    document.getElementById('btn-open-packs')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openPackShopModal();
    });

    dom.stageRoot.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        KD.Audio.playSfx('click');
        setupCfg.mode = btn.dataset.mode === 'online' ? 'online' : 'campaign';
        renderTitleScreen();
      });
    });

    dom.stageRoot.querySelectorAll('[data-pick-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        KD.Audio.playSfx('click');
        setupCfg[btn.dataset.pickSide] = btn.dataset.pickChar;
        renderTitleScreen();
      });
    });

    document.getElementById('btn-show-rules')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openRulesModal();
    });

    document.getElementById('btn-open-banks')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      if (KD.ComboUI) KD.ComboUI.openBankExplorerModal(dom.modalRoot);
    });

    document.getElementById('btn-title-perf')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      const m = KD.VFX.togglePerfMode();
      showToast(m === 'fast' ? '已切换 ⚡ 流畅模式' : '已切换 ✨ 画质模式');
      renderTitleScreen();
    });

    document.getElementById('btn-title-bgm')?.addEventListener('click', () => {
      KD.Audio.toggleBgm();
      KD.Audio.playSfx('click');
      renderTitleScreen();
    });

    document.getElementById('btn-start-game')?.addEventListener('click', () => {
      KD.Audio.unlock();
      KD.Audio.playSfx('cardCast');
      if (setupCfg.mode === 'online') {
        KD.Audio.startBgm();
        openOnlineLobbyModal();
        return;
      }
      if (KD.CampaignUI) KD.CampaignUI.open();
    });
  }

  // ==================== 💱 CS 武器库积分 ⇄ 知识大乱斗金币双向交易所 ====================
  function openExchangeModal(initialDir) {
    let direction = initialDir === 'coins_to_points' ? 'coins_to_points' : 'points_to_coins';
    let pointsVal = 50;
    let busy = false;
    let feedbackText = '';
    let feedbackIsError = false;

    const renderExchange = () => {
      const isTeacher = KD.Profile.isTeacher();
      const isCloud = !!(KD.Auth && KD.Auth.isCloudSynced && KD.Auth.isCloudSynced());
      const csPoints = (KD.Auth && KD.Auth.getCsPoints) ? KD.Auth.getCsPoints() : 0;
      const kdCoins = KD.Profile.getProfile().coins || 0;
      const maxPts = direction === 'points_to_coins' ? csPoints : Math.floor(kdCoins / 2);
      const safePts = Math.max(1, Math.min(10000, Math.floor(Number(pointsVal) || 1)));
      const coinAmount = safePts * 2;
      const canSubmit = !busy && isCloud && !isTeacher && maxPts >= safePts && safePts >= 1;

      dom.modalRoot.classList.remove('hidden');
      dom.modalRoot.innerHTML = `
        <div class="modal-card ex-modal-card">
          <div class="modal-title" style="margin-bottom:10px;">
            <span>💱 CS 武器库积分 ⇄ 学分金币交易所</span>
            <button type="button" class="secondary-btn" id="btn-ex-close" style="padding:5px 12px;">关闭</button>
          </div>

          <div class="ex-rate-pill">⚖️ 固定双向汇率：<strong>1 CS 积分 ⇄ 2 学分金币</strong> · 实时同步双方余额</div>

          <div class="ex-balance-grid">
            <div class="ex-bal-card is-cs">
              <div class="ex-bal-label">🧰 CS 武器库积分</div>
              <div class="ex-bal-num" id="ex-cs-bal">${isTeacher ? '∞ 无限' : `${csPoints} 积分`}</div>
            </div>
            <div class="ex-bal-arrow">⇄</div>
            <div class="ex-bal-card is-kd">
              <div class="ex-bal-label">💰 知识大乱斗金币</div>
              <div class="ex-bal-num" id="ex-kd-bal">${isTeacher ? '∞ 无限' : `${kdCoins} 金币`}</div>
            </div>
          </div>

          ${!isCloud ? `
            <div class="cstage-alert warn" style="margin:10px 0;">
              🔗 请先在云课堂主站登录学生账号后，即可在 CS 武器库积分与知识大乱斗金币之间自由双向兑换。
            </div>
          ` : isTeacher ? `
            <div class="cstage-alert ok" style="margin:10px 0;">
              👑 老师 / 超管账号在 CS 武器库和知识大乱斗均已享 <strong>∞ 无限资源</strong>，无需兑换！
            </div>
          ` : `
            <div class="ex-dir-tabs">
              <button type="button" class="opt-pill ${direction === 'points_to_coins' ? 'active' : ''}" data-ex-dir="points_to_coins">
                📥 积分换金币（1 积分 → 2 金币）
              </button>
              <button type="button" class="opt-pill ${direction === 'coins_to_points' ? 'active' : ''}" data-ex-dir="coins_to_points">
                📤 金币换积分（2 金币 → 1 积分）
              </button>
            </div>

            <div class="ex-input-block">
              <label class="ex-input-label" for="ex-points-input">
                <span>${direction === 'points_to_coins' ? '投入 CS 武器库积分数量' : '目标换取 CS 武器库积分数量'}</span>
                <span style="color:#6d5940;">当前最多可换：<strong>${maxPts}</strong> 积分（${maxPts * 2} 金币）</span>
              </label>
              <div class="ex-input-row">
                <input type="number" id="ex-points-input" class="text-input ex-num-input" min="1" max="10000" step="1" value="${safePts}" />
                <span class="ex-unit-tag">积分 ⇄ <strong id="ex-coins-mirror">${coinAmount}</strong> 金币</span>
              </div>
              <div class="pill-group" style="margin-top:8px;">
                <button type="button" class="mini-btn" data-ex-quick="10">10 积分 (20金币)</button>
                <button type="button" class="mini-btn" data-ex-quick="50">50 积分 (100金币)</button>
                <button type="button" class="mini-btn" data-ex-quick="100">100 积分 (200金币)</button>
                <button type="button" class="mini-btn" data-ex-quick="200">200 积分 (400金币)</button>
                <button type="button" class="mini-btn info" data-ex-quick="max">最大可换</button>
              </div>
            </div>

            <div class="ex-preview-box" id="ex-preview-box">
              ${direction === 'points_to_coins'
                ? `本次兑换：消耗 <strong>${safePts} CS 积分</strong> → 获得 <strong style="color:#1e6b34;">+${coinAmount} 学分金币</strong>`
                : `本次兑换：消耗 <strong>${coinAmount} 学分金币</strong> → 获得 <strong style="color:#1e6b34;">+${safePts} CS 积分</strong>`}
              ${maxPts < safePts ? `<div style="color:#a32d22;margin-top:4px;">⚠️ ${direction === 'points_to_coins' ? 'CS 武器库积分余额不足' : '学分金币余额不足'}</div>` : ''}
            </div>

            ${feedbackText ? `<div class="cstage-alert ${feedbackIsError ? 'warn' : 'ok'}" id="ex-feedback" style="margin-top:8px;">${esc(feedbackText)}</div>` : ''}

            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap;">
              <button type="button" class="secondary-btn" id="btn-ex-open-cases">🧰 打开 CS 武器库</button>
              <button type="button" class="primary-btn" id="btn-ex-submit" ${canSubmit ? '' : 'disabled'} style="padding:9px 22px;font-size:14.5px;">
                ${busy ? '⏳ 兑换记账中…' : (direction === 'points_to_coins' ? `确认兑换 +${coinAmount} 金币` : `确认兑换 +${safePts} 积分`)}
              </button>
            </div>
          `}
        </div>
      `;

      document.getElementById('btn-ex-close')?.addEventListener('click', () => {
        dom.modalRoot.classList.add('hidden');
        if (!KD.Engine.getState()) renderTitleScreen();
      });

      document.getElementById('btn-ex-open-cases')?.addEventListener('click', () => {
        KD.Audio.playSfx('click');
        if (KD.Auth && KD.Auth.openClassroomCases) KD.Auth.openClassroomCases();
      });

      dom.modalRoot.querySelectorAll('[data-ex-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          KD.Audio.playSfx('click');
          direction = btn.dataset.exDir;
          feedbackText = '';
          renderExchange();
        });
      });

      const inputEl = document.getElementById('ex-points-input');
      inputEl?.addEventListener('input', () => {
        const v = Math.floor(Number(inputEl.value));
        pointsVal = Number.isFinite(v) && v >= 1 ? Math.min(10000, v) : 1;
        const mirror = document.getElementById('ex-coins-mirror');
        if (mirror) mirror.textContent = String(pointsVal * 2);
        const curMax = direction === 'points_to_coins'
          ? ((KD.Auth && KD.Auth.getCsPoints) ? KD.Auth.getCsPoints() : 0)
          : Math.floor((KD.Profile.getProfile().coins || 0) / 2);
        const pv = document.getElementById('ex-preview-box');
        if (pv) {
          pv.innerHTML = (direction === 'points_to_coins'
            ? `本次兑换：消耗 <strong>${pointsVal} CS 积分</strong> → 获得 <strong style="color:#1e6b34;">+${pointsVal * 2} 学分金币</strong>`
            : `本次兑换：消耗 <strong>${pointsVal * 2} 学分金币</strong> → 获得 <strong style="color:#1e6b34;">+${pointsVal} CS 积分</strong>`)
            + (curMax < pointsVal ? `<div style="color:#a32d22;margin-top:4px;">⚠️ ${direction === 'points_to_coins' ? 'CS 武器库积分余额不足' : '学分金币余额不足'}</div>` : '');
        }
        const sub = document.getElementById('btn-ex-submit');
        if (sub) {
          sub.disabled = busy || curMax < pointsVal || pointsVal < 1;
          sub.textContent = direction === 'points_to_coins'
            ? `确认兑换 +${pointsVal * 2} 金币`
            : `确认兑换 +${pointsVal} 积分`;
        }
      });

      dom.modalRoot.querySelectorAll('[data-ex-quick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          KD.Audio.playSfx('click');
          const raw = btn.dataset.exQuick;
          if (raw === 'max') {
            pointsVal = Math.max(1, Math.min(10000, maxPts));
          } else {
            pointsVal = Math.max(1, Number(raw) || 10);
          }
          feedbackText = '';
          renderExchange();
        });
      });

      document.getElementById('btn-ex-submit')?.addEventListener('click', async () => {
        if (busy) return;
        const pts = Math.floor(Number(document.getElementById('ex-points-input')?.value || pointsVal));
        if (!Number.isFinite(pts) || pts < 1) return;
        busy = true;
        feedbackText = '';
        renderExchange();
        const res = await KD.Auth.exchangeCurrency(direction, pts);
        busy = false;
        if (!res.ok) {
          KD.Audio.playSfx('wrong');
          feedbackText = res.error || '兑换失败';
          feedbackIsError = true;
          renderExchange();
          return;
        }
        KD.Audio.playSfx('correct');
        feedbackText = `✅ ${res.message}`;
        feedbackIsError = false;
        showToast(res.message, 2600);
        if (!KD.Engine.getState()) renderTitleScreen();
        renderExchange();
      });
    };

    renderExchange();
    if (KD.Auth && KD.Auth.refreshCsPoints) {
      KD.Auth.refreshCsPoints().then(() => {
        if (!dom.modalRoot.classList.contains('hidden') && document.getElementById('ex-cs-bal')) {
          renderExchange();
        }
      });
    }
  }

  // ==================== 🎴 严格 15 张卡组构筑器（统一卡面 + 局部刷新零跳回顶部） ====================
  function renderVaultCardControlsHtml(cardId, owned, inDeck, deckFull) {
    if (owned <= 0) {
      return '<button type="button" class="mini-btn" data-goto-packs="1">🎁 去抽卡解锁</button>';
    }
    const canAdd = owned > inDeck && inDeck < DATA.MAX_COPIES_PER_CARD && !deckFull;
    const isMaxed = inDeck >= DATA.MAX_COPIES_PER_CARD || inDeck >= owned;
    const addLabel = inDeck > 0
      ? (isMaxed ? `✓ 已编 ${inDeck}/${DATA.MAX_COPIES_PER_CARD}` : `➕ 再加 (${inDeck}/${DATA.MAX_COPIES_PER_CARD})`)
      : (deckFull ? '卡组已满 15 张' : '➕ 加入卡组');
    return `
      ${inDeck > 0 ? `<button type="button" class="mini-btn rm-inline" data-deck-rm="${esc(cardId)}" title="移出 1 张">➖</button>` : ''}
      <button type="button" class="mini-btn add ${isMaxed ? 'in-deck-full' : ''}" data-deck-add="${esc(cardId)}" ${canAdd ? '' : 'disabled'}>${addLabel}</button>
    `;
  }

  function renderDeckSidebarInnerHtml(prof, sum) {
    const grouped = [];
    const seen = new Map();
    prof.deck.forEach((cid) => {
      if (!DATA.CARDS[cid]) return;
      if (seen.has(cid)) seen.get(cid).count += 1;
      else {
        const entry = { card: DATA.CARDS[cid], count: 1 };
        seen.set(cid, entry);
        grouped.push(entry);
      }
    });

    const deckListHtml = grouped.length === 0
      ? '<div style="font-size:12px;color:#5c4938;text-align:center;padding:24px 8px;">卡组为空，请从左侧选满 15 张卡牌！</div>'
      : grouped.map(({ card, count }) => {
        const subj = DATA.SUBJECTS[card.subject] || DATA.SUBJECTS.Math;
        const gr = DATA.GRADES[card.grade] || DATA.GRADES.g12;
        const rar = DATA.RARITIES[card.rarity] || DATA.RARITIES.common;
        return `
          <div class="deck-slot-row ${subj.borderClass}">
            <span class="deck-slot-cost">${card.cost}</span>
            <div class="deck-slot-name" title="${esc(card.card_name)} · ${esc(card.topic_hint)}">
              <span style="color:${rar.color};margin-right:2px;">${rar.gem}</span>${esc(card.card_name)}
              <div style="font-size:10px;color:#6f5a46;font-weight:700;">${esc(DATA.describeCardEffect(card))} · ${esc(gr.short)}</div>
            </div>
            <span class="deck-slot-cnt">×${count}</span>
            <button type="button" class="mini-btn info" data-inspect-card="${esc(card.card_id)}" title="查看知识考纲" style="padding:3px 6px;">📖</button>
            <button type="button" class="mini-btn" data-deck-rm="${esc(card.card_id)}" title="移出 1 张" style="padding:3px 7px;">➖</button>
          </div>
        `;
      }).join('');

    return `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:14px;color:#2b2118;">当前卡组 (${sum.total}/${sum.exact})</strong>
        <span style="font-size:11px;color:${sum.valid ? '#236b32' : '#9c2218'};font-weight:900;">
          ${sum.valid ? '✓ 满编15张可战' : `需正好 ${sum.exact} 张`}
        </span>
      </div>
      <div class="curve-row">
        <div class="curve-pill">1费：${sum.costCurve[1]}张</div>
        <div class="curve-pill">2费：${sum.costCurve[2]}张</div>
        <div class="curve-pill">3费：${sum.costCurve[3]}张</div>
      </div>
      ${sum.warning ? `<div class="deck-warning">⚠️ ${esc(sum.warning)}</div>` : ''}
      <div class="deck-list-scroll" id="deck-list-scroll">${deckListHtml}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        <button type="button" class="mini-btn add" id="btn-deck-auto" style="padding:7px;">✨ 智能配15张</button>
        <button type="button" class="mini-btn" id="btn-deck-reset" style="padding:7px;">🔄 重置新手组</button>
      </div>
    `;
  }

  function refreshDeckBuilderInPlace() {
    const colScroll = document.getElementById('deck-collection-scroll');
    const sidebarEl = document.getElementById('deck-sidebar-panel');
    if (!colScroll || !sidebarEl) {
      openDeckBuilderModal(null, { preserveScroll: true });
      return;
    }
    const prevColScrollTop = colScroll.scrollTop;
    const prevDeckScrollTop = document.getElementById('deck-list-scroll')?.scrollTop || 0;
    const prof = KD.Profile.getProfile();
    const sum = KD.Profile.getDeckSummary();
    const deckFull = sum.total >= sum.exact;

    // 1. 仅局部刷新每张仓库卡的持有角标与底部加/减按钮，绝不重建滚动容器（0px 跳动！）
    colScroll.querySelectorAll('.kd-vault-item[data-vault-cid]').forEach((tile) => {
      const cid = tile.dataset.vaultCid;
      const owned = KD.Profile.getOwnedCount(cid);
      const inDeck = KD.Profile.getDeckCount(cid);
      const ownBadge = tile.querySelector('.kd-art-badge');
      if (ownBadge) {
        if (owned > 0) {
          ownBadge.className = `kd-art-badge is-own ${inDeck > 0 ? 'in-deck' : ''}`;
          ownBadge.textContent = inDeck > 0 ? `已编 ${inDeck}/${owned}` : `拥有 ${owned}/${DATA.MAX_COPIES_PER_CARD}`;
        } else {
          ownBadge.className = 'kd-art-badge is-locked';
          ownBadge.textContent = '🔒 未解锁';
        }
      }
      const ctrl = tile.querySelector('.kd-vault-controls');
      if (ctrl) {
        ctrl.innerHTML = renderVaultCardControlsHtml(cid, owned, inDeck, deckFull);
      }
    });

    // 2. 更新右侧 15 张卡组栏并恢复其滚动位置
    sidebarEl.innerHTML = renderDeckSidebarInnerHtml(prof, sum);
    bindDeckSidebarActions(sidebarEl);

    const newDeckList = document.getElementById('deck-list-scroll');
    if (newDeckList) newDeckList.scrollTop = prevDeckScrollTop;
    colScroll.scrollTop = prevColScrollTop;
  }

  function bindDeckSidebarActions(sidebarEl) {
    if (!sidebarEl) return;
    sidebarEl.querySelectorAll('[data-inspect-card]').forEach((b) => {
      b.addEventListener('click', () => { KD.Audio.playSfx('click'); openCardInspectorModal(b.dataset.inspectCard); });
    });
    sidebarEl.querySelectorAll('[data-deck-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        if (KD.Profile.removeCardFromDeck(b.dataset.deckRm).ok) {
          KD.Audio.playSfx('click');
          refreshDeckBuilderInPlace();
        }
      });
    });
    sidebarEl.querySelector('#btn-deck-auto')?.addEventListener('click', () => {
      const res = KD.Profile.autoBuildDeck(builderFilter.grade);
      if (res.ok) {
        KD.Audio.playSfx('correct');
        showToast(`✨ 已智能配齐 ${res.count} 张派系强力卡组！`);
        refreshDeckBuilderInPlace();
      } else {
        showToast(res.error);
      }
    });
    sidebarEl.querySelector('#btn-deck-reset')?.addEventListener('click', () => {
      KD.Profile.resetStarterDeck();
      KD.Audio.playSfx('click');
      showToast('已恢复 15 张三派系新手平衡组');
      refreshDeckBuilderInPlace();
    });
  }

  function openDeckBuilderModal(onCloseCb, renderOpts) {
    if (typeof onCloseCb === 'function') deckBuilderOnClose = onCloseCb;
    const preserveScroll = !!(renderOpts && renderOpts.preserveScroll);
    const savedColScroll = preserveScroll ? (document.getElementById('deck-collection-scroll')?.scrollTop || 0) : 0;
    const savedDeckScroll = preserveScroll ? (document.getElementById('deck-list-scroll')?.scrollTop || 0) : 0;

    const prof = KD.Profile.getProfile();
    const isTeacher = KD.Profile.isTeacher();
    const sum = KD.Profile.getDeckSummary();
    const deckFull = sum.total >= sum.exact;

    const filteredCards = DATA.CARD_LIST.filter((c) => {
      if (builderFilter.grade !== 'all' && c.grade !== builderFilter.grade) return false;
      if (builderFilter.subject !== 'all' && c.subject !== builderFilter.subject) return false;
      if (builderFilter.rarity !== 'all' && c.rarity !== builderFilter.rarity) return false;
      return true;
    }).sort((a, b) => {
      const ra = (DATA.RARITIES[a.rarity]?.order || 1);
      const rb = (DATA.RARITIES[b.rarity]?.order || 1);
      if (rb !== ra) return rb - ra;
      return a.cost - b.cost;
    });

    const gradeBtns = [
      { id: 'all', label: '全部年级' },
      ...Object.values(DATA.GRADES).map((g) => ({ id: g.id, label: `${g.badge} ${g.name}` }))
    ].map((g) => `
      <button type="button" class="opt-pill ${builderFilter.grade === g.id ? 'active' : ''}" data-bf-grade="${g.id}">
        ${esc(g.label)}
      </button>
    `).join('');

    const subjBtns = [
      { id: 'all', label: '全派系' },
      { id: 'Math', label: '📐 数学' },
      { id: 'Chinese', label: '📜 语文' },
      { id: 'English', label: '🌍 英语' }
    ].map((s) => `
      <button type="button" class="opt-pill ${builderFilter.subject === s.id ? 'active' : ''}" data-bf-subj="${s.id}">
        ${esc(s.label)}
      </button>
    `).join('');

    const rarityCounts = { legendary: 0, epic: 0, rare: 0, common: 0 };
    DATA.CARD_LIST.forEach((c) => { rarityCounts[c.rarity] = (rarityCounts[c.rarity] || 0) + 1; });
    const rarityBtns = [
      { id: 'all', label: `全部品质 (${DATA.CARD_LIST.length})` },
      ...(DATA.RARITY_ORDER || ['legendary', 'epic', 'rare', 'common']).map((rid) => {
        const r = DATA.RARITIES[rid];
        return { id: rid, label: `${r.badge} (${rarityCounts[rid] || 0})`, color: r.color, bg: r.gemBg };
      })
    ].map((rb) => `
      <button type="button" class="opt-pill rarity-filter-pill ${builderFilter.rarity === rb.id ? 'active' : ''}"
        data-bf-rarity="${rb.id}"
        style="${rb.color && builderFilter.rarity !== rb.id ? `color:${rb.color};background:${rb.bg};` : ''}">
        ${esc(rb.label)}
      </button>
    `).join('');

    const cardsHtml = filteredCards.map((c) => {
      const owned = KD.Profile.getOwnedCount(c.card_id);
      const inDeck = KD.Profile.getDeckCount(c.card_id);
      const artTopRightHtml = owned > 0
        ? `<span class="kd-art-badge is-own ${inDeck > 0 ? 'in-deck' : ''}">${inDeck > 0 ? `已编 ${inDeck}/${owned}` : `拥有 ${owned}/${DATA.MAX_COPIES_PER_CARD}`}</span>`
        : '<span class="kd-art-badge is-locked">🔒 未解锁</span>';
      const cardFace = DATA.renderUnifiedCardHtml(c, {
        variant: 'vault',
        locked: owned === 0,
        artTopRightHtml,
        inspectAttr: `data-inspect-card="${esc(c.card_id)}"`
      });
      return `
        <div class="kd-vault-item" data-vault-cid="${esc(c.card_id)}">
          ${cardFace}
          <div class="kd-vault-controls">
            ${renderVaultCardControlsHtml(c.card_id, owned, inDeck, deckFull)}
          </div>
        </div>
      `;
    }).join('');

    dom.modalRoot.classList.remove('hidden');
    dom.modalRoot.innerHTML = `
      <div class="modal-card is-wide" id="deck-builder-modal-card">
        <div class="modal-title" style="margin-bottom:8px;">
          <span>🎴 我的 15 张卡组构筑与法术仓库（同名限 ${DATA.MAX_COPIES_PER_CARD} 张）</span>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="coin-badge" style="font-size:12.5px;padding:4px 10px;">💰 ${KD.Profile.formatCoins()}</span>
            ${isTeacher ? '<button type="button" class="cta-pill ritual-btn" id="btn-teacher-unlock-all" style="padding:5px 11px;font-size:12px;">🔓 老师备课全解锁</button>' : ''}
            <button type="button" class="secondary-btn" id="btn-builder-packs" style="padding:6px 12px;">🎁 买年级卡包</button>
            <button type="button" class="primary-btn" id="btn-builder-done" style="padding:6px 16px;font-size:13.5px;">✅ 保存出战</button>
          </div>
        </div>

        <div class="builder-filters">
          <div class="pill-group">${gradeBtns}</div>
          <div class="pill-group">${subjBtns}</div>
          <div class="pill-group">${rarityBtns}</div>
        </div>

        <div class="builder-layout">
          <div class="collection-scroll" id="deck-collection-scroll">${cardsHtml}</div>
          <aside class="deck-sidebar" id="deck-sidebar-panel">
            ${renderDeckSidebarInnerHtml(prof, sum)}
          </aside>
        </div>
      </div>
    `;

    const colScrollEl = document.getElementById('deck-collection-scroll');
    const deckListEl = document.getElementById('deck-list-scroll');
    if (preserveScroll) {
      if (colScrollEl) colScrollEl.scrollTop = savedColScroll;
      if (deckListEl) deckListEl.scrollTop = savedDeckScroll;
    }

    // 左侧仓库采用事件委托：局部刷新按钮后无需重绑监听，且完全不触发滚动条归零！
    colScrollEl?.addEventListener('click', (ev) => {
      const inspectBtn = ev.target.closest('[data-inspect-card]');
      if (inspectBtn) {
        ev.stopPropagation();
        KD.Audio.playSfx('click');
        openCardInspectorModal(inspectBtn.dataset.inspectCard);
        return;
      }
      const addBtn = ev.target.closest('[data-deck-add]');
      if (addBtn && !addBtn.disabled) {
        const res = KD.Profile.addCardToDeck(addBtn.dataset.deckAdd);
        if (!res.ok) showToast(res.error);
        else { KD.Audio.playSfx('cardPick'); refreshDeckBuilderInPlace(); }
        return;
      }
      const rmBtn = ev.target.closest('[data-deck-rm]');
      if (rmBtn) {
        if (KD.Profile.removeCardFromDeck(rmBtn.dataset.deckRm).ok) {
          KD.Audio.playSfx('click');
          refreshDeckBuilderInPlace();
        }
        return;
      }
      const packBtn = ev.target.closest('[data-goto-packs]');
      if (packBtn) {
        KD.Audio.playSfx('click');
        openPackShopModal();
      }
    });

    bindDeckSidebarActions(document.getElementById('deck-sidebar-panel'));

    dom.modalRoot.querySelectorAll('[data-bf-grade]').forEach((b) => {
      b.addEventListener('click', () => { KD.Audio.playSfx('click'); builderFilter.grade = b.dataset.bfGrade; openDeckBuilderModal(); });
    });
    dom.modalRoot.querySelectorAll('[data-bf-subj]').forEach((b) => {
      b.addEventListener('click', () => { KD.Audio.playSfx('click'); builderFilter.subject = b.dataset.bfSubj; openDeckBuilderModal(); });
    });
    dom.modalRoot.querySelectorAll('[data-bf-rarity]').forEach((b) => {
      b.addEventListener('click', () => { KD.Audio.playSfx('click'); builderFilter.rarity = b.dataset.bfRarity; openDeckBuilderModal(); });
    });
    document.getElementById('btn-teacher-unlock-all')?.addEventListener('click', () => {
      const r = KD.Profile.unlockAllCardsForTeacher();
      if (r.ok) { KD.Audio.playSfx('victory'); showToast(`👩‍🏫 备课全解锁完成！全部 ${r.total} 张卡牌已满编！`); openDeckBuilderModal(null, { preserveScroll: true }); }
    });
    document.getElementById('btn-builder-packs')?.addEventListener('click', () => { KD.Audio.playSfx('click'); openPackShopModal(); });
    document.getElementById('btn-builder-done')?.addEventListener('click', () => {
      const cur = KD.Profile.getDeckSummary();
      if (!cur.valid) {
        showToast(`当前 ${cur.total} 张，需要正好 ${cur.exact} 张才能出战（可点「智能配15张」）`, 2800);
        return;
      }
      KD.Audio.playSfx('click');
      dom.modalRoot.classList.add('hidden');
      const cb = deckBuilderOnClose;
      deckBuilderOnClose = null;
      if (typeof cb === 'function') cb();
      else renderTitleScreen();
    });
  }

  // ==================== 📖 羊皮纸法术解析 / 知识考纲图鉴 ====================
  function openCardInspectorModal(cardId) {
    const card = (DATA.getCardDef && DATA.getCardDef(cardId)) || DATA.CARDS[cardId];
    if (!card) return;
    closeCardInspector();

    const isEnergyCoin = card.subject === 'Bonus' || card.mechanic === 'gain_energy';
    const subj = isEnergyCoin
      ? { id: 'Bonus', name: '后手能量币', faction: '先/后手平衡机制', icon: '🪙', borderClass: 'subj-energy' }
      : (DATA.SUBJECTS[card.subject] || DATA.SUBJECTS.Math);
    const grade = isEnergyCoin
      ? { name: '后手专属', color: '#a86408' }
      : (DATA.GRADES[card.grade] || DATA.GRADES.g12);
    const rar = DATA.RARITIES[card.rarity] || DATA.RARITIES.common;
    const knowledge = DATA.getCardKnowledgeItems(card);

    const speedBoxes = card.mechanic === 'gain_energy'
      ? `
        <div class="speed-preview-box" style="grid-column:1 / -1;text-align:left;padding:10px 14px;">
          <strong style="color:#9e5906;">🪙 后手专属补偿牌（0费免答题 · 消耗卡 Exhaust）</strong>：
          <div style="margin-top:4px;color:#5c3d16;font-weight:800;">
            打出后本回合立刻额外获得 <strong>+${card.mechanic_value || 1} 点能量</strong>（可临时突破本回合能量上限，如第 1 回合变成 2/1 费！），使用后移出本局。
          </div>
        </div>
      `
      : (card.no_question
        ? `
          <div class="speed-preview-box" style="grid-column:1 / -1;text-align:left;padding:10px 14px;">
            <strong style="color:#255e2c;">💥 免答题终结技（消耗卡 Exhaust）</strong>：直接引爆当前累积的全部英语「词汇碎片」！
            <div style="margin-top:4px;color:#8c4212;font-weight:800;">
              2 层碎片 = 32 伤 · 4 层碎片 = 64 伤 · 6 层碎片 = 96 伤（肃杀意境下再提升 ×1.6！）
            </div>
          </div>
        `
        : DATA.SPEED_PREVIEW_SAMPLES.map((s) => `
          <div class="speed-preview-box">
            <div style="color:${s.color};font-weight:900;">${esc(s.label)}</div>
            <div style="font-size:10.5px;color:#6f5a46;font-weight:700;">连续倍率 ×${s.mult.toFixed(2)}</div>
            <div style="font-size:14px;font-weight:900;color:#2b2118;margin-top:2px;">
              ${Math.round(card.calculated_damage * s.mult)}
            </div>
          </div>
        `).join(''));

    let bodyHtml = '';
    if (knowledge.type === 'faction_finisher') {
      bodyHtml = `
        <div class="knowledge-item-box" style="margin-top:10px;">
          <div style="font-weight:900;color:#255e2c;font-size:14px;">🔥 英语「词汇熔炉流」核心终结技</div>
          <div style="margin-top:6px;color:#3d2f22;line-height:1.65;">
            1. 前期通过任意英语词汇卡答对不断累积 <strong>词汇碎片</strong>（每张 +1 ~ +3 层，跨回合永久保留）。<br/>
            2. 攒够碎片后打出【单词大爆炸】，<strong>无需答题</strong>立即造成 <strong>18 × 碎片数</strong> 巨额伤害（0 层保底 15）。<br/>
            3. 本卡为 <strong>消耗卡 (Exhaust)</strong>，打出后碎片清零且本卡移出本局牌库，请把握一击必杀时机！
          </div>
        </div>
      `;
    } else if (knowledge.type === 'draw_bank') {
      const sampleItems = DATA.shuffle(knowledge.items || []).slice(0, 6);
      bodyHtml = `
        <div style="margin-top:8px;">
          <strong style="color:#8c3d15;font-size:14px;">🃏 过牌专属新题库 · 共收录 ${(knowledge.items || []).length} 道精选题目（答对立刻抽 ${card.draw_count || 1} 张牌！）</strong>
        </div>
        <div class="knowledge-grid">
          ${sampleItems.map((it, idx) => `
            <div class="knowledge-item-box">
              <div style="font-weight:900;color:#2b2118;">示例 ${idx + 1}：${esc(it.q)}</div>
              <div style="color:#236b32;font-weight:900;margin-top:4px;">答案：${esc(it.ans)}</div>
              <div style="color:#5c4938;font-size:11px;margin-top:2px;">${esc(it.exp || '')}</div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (knowledge.type === 'math_rule') {
      const examples = KD.Questions.getMathRuleExamples(knowledge.rule, 3);
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
          <strong style="color:#2b598a;font-size:14px;">📐 随机计算规则：${esc(card.topic_hint)}</strong>
          <button type="button" class="mini-btn add" id="btn-refresh-math-ex">🎲 换一批随机算式</button>
        </div>
        ${card.mechanic === 'math_fission' ? '<div style="font-size:12px;color:#9c4412;font-weight:800;margin-top:4px;">⚡ 指数连击表：本回合连击 n=0→12 | n=1→24 | n=2→48 | n≥3→96（最高 ×8 上限，再叠乘极速时间加成！）</div>' : ''}
        <div class="knowledge-grid" id="math-examples-grid">
          ${examples.map((ex, i) => `
            <div class="knowledge-item-box">
              <div style="font-weight:900;color:#2b2118;">示例 ${i + 1}：${esc(ex.content)}</div>
              <div style="color:#236b32;font-weight:900;margin-top:4px;">答案：${esc(ex.answer)}</div>
              <div style="color:#5c4938;font-size:11px;margin-top:2px;">${esc(ex.explain)}</div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (knowledge.type === 'poems') {
      bodyHtml = `
        <div style="margin-top:8px;">
          <strong style="color:#963526;font-size:14px;">📜 内含古诗共 ${knowledge.items.length} 首（X=${knowledge.items.length}，出牌随机抽上下句或作者）</strong>
        </div>
        <div class="knowledge-grid">
          ${knowledge.items.map((p) => `
            <div class="knowledge-item-box">
              <div style="font-weight:900;color:#8c321e;">《${esc(p.title)}》 <span style="font-weight:700;color:#6f5a46;">· ${esc(p.author)}</span></div>
              <div style="margin-top:4px;color:#2b2118;">${p.lines.map((ln) => esc(ln)).join('，<br/>')}。</div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (knowledge.type === 'idioms') {
      bodyHtml = `
        <div style="margin-top:8px;">
          <strong style="color:#963526;font-size:14px;">📜 内含成语典故共 ${knowledge.items.length} 则（X=${knowledge.items.length}）</strong>
        </div>
        <div class="knowledge-grid">
          ${knowledge.items.map((it) => `
            <div class="knowledge-item-box">
              <div style="font-weight:900;color:#8c321e;">${esc(it.idiom)} <span style="font-weight:700;color:#6f5a46;">· ${esc(it.hero)}</span></div>
              <div style="margin-top:4px;color:#2b2118;">${esc(it.meaning)}</div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (knowledge.type === 'words') {
      const hasTenses = knowledge.askTenses && knowledge.items.some((w) => w.past);
      const hasPhonetic = knowledge.items.some((w) => w.phonetic);
      const hasSentence = knowledge.items.some((w) => w.sentence);
      bodyHtml = `
        <div style="margin-top:8px;">
          <strong style="color:#255e2c;font-size:14px;">🌍 ${card.curriculum_ref ? `${esc(card.curriculum_ref)} · ` : ''}本单元收录单词共 ${knowledge.items.length} 个（${hasTenses ? '词义 + 动词全时态' : (hasSentence ? '拼写 + 课堂语境例句' : '词义互译')}）</strong>
        </div>
        <table class="word-table">
          <thead>
            <tr>
              <th>单词 / 短语</th>
              ${hasPhonetic ? '<th>音标</th>' : ''}
              <th>词性</th>
              <th>中文释义</th>
              ${hasTenses ? '<th>过去式</th><th>-ing</th><th>过去分词</th>' : (hasSentence ? '<th>课堂语境例句</th>' : '')}
            </tr>
          </thead>
          <tbody>
            ${knowledge.items.map((w) => `
              <tr>
                <td style="font-weight:900;color:#2b2118;">${esc(w.w)}</td>
                ${hasPhonetic ? `<td style="color:#4b6785;font-size:11px;">${esc(w.phonetic || '')}</td>` : ''}
                <td style="color:#6f5a46;font-weight:700;">${esc(w.pos || '')}</td>
                <td style="color:#8c3d15;font-weight:800;">${esc(w.cn)}</td>
                ${hasTenses
                  ? `<td>${esc(w.past || '-')}</td><td>${esc(w.ing || '-')}</td><td>${esc(w.pp || '-')}</td>`
                  : (hasSentence ? `<td style="font-size:11.5px;color:#3d2f22;">${esc((w.sentence || '').replace('____', w.w))}</td>` : '')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }

    inspectorEl = document.createElement('div');
    inspectorEl.className = 'inspector-overlay';
    inspectorEl.innerHTML = `
      <div class="inspector-card grimoire-style">
        <div class="inspector-head" style="align-items:flex-start;gap:14px;">
          ${DATA.renderUnifiedCardHtml(card, { variant: 'preview' })}
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <span style="font-size:20px;font-weight:900;color:#2b2118;">${subj.icon} ${esc(card.card_name)}</span>
              <span class="grade-tag" style="color:${grade.color}">${grade.badge} ${esc(grade.name)}</span>
              <span class="grade-tag" style="color:${rar.color}">${esc(rar.name)}</span>
              <span class="grade-tag" style="color:#2b598a;">费用 ${card.cost}</span>
              ${card.exhaust ? '<span class="grade-tag" style="color:#255e2c;background:#d7ecd0;">消耗卡</span>' : ''}
            </div>
            <div style="font-size:13px;color:#4d3b2b;font-weight:700;margin-top:8px;line-height:1.6;">${esc(card.card_desc)}</div>
          </div>
          <button type="button" class="secondary-btn" id="btn-close-inspector" style="padding:6px 14px;">关闭</button>
        </div>

        <div style="font-size:12px;font-weight:900;color:#8c3d15;margin-top:10px;">
          ⚡ 连续速度加成（公式：1.0 + 剩余时间占比 × 0.5，最高 1.50x）：
        </div>
        <div class="speed-preview-strip">${speedBoxes}</div>
        ${bodyHtml}
      </div>
    `;

    inspectorEl.addEventListener('click', (e) => { if (e.target === inspectorEl) closeCardInspector(); });
    document.body.appendChild(inspectorEl);

    inspectorEl.querySelector('#btn-close-inspector')?.addEventListener('click', closeCardInspector);
    inspectorEl.querySelector('#btn-refresh-math-ex')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      const fresh = KD.Questions.getMathRuleExamples(knowledge.rule, 3);
      const grid = inspectorEl.querySelector('#math-examples-grid');
      if (grid) {
        grid.innerHTML = fresh.map((ex, i) => `
          <div class="knowledge-item-box">
            <div style="font-weight:900;color:#2b2118;">示例 ${i + 1}：${esc(ex.content)}</div>
            <div style="color:#236b32;font-weight:900;margin-top:4px;">答案：${esc(ex.answer)}</div>
            <div style="color:#5c4938;font-size:11px;margin-top:2px;">${esc(ex.explain)}</div>
          </div>
        `).join('');
      }
    });
  }

  function closeCardInspector() {
    if (inspectorEl) {
      inspectorEl.remove();
      inspectorEl = null;
    }
  }

  // ==================== 🎁 分年级立体卡包商店与翻牌揭晓 ====================
  function openPackShopModal(revealResult) {
    const prof = KD.Profile.getProfile();
    dom.modalRoot.classList.remove('hidden');

    if (revealResult) {
      const pullsHtml = revealResult.pulls.map((item, idx) => {
        const c = item.card;
        const inDeck = KD.Profile.getDeckCount(c.card_id);
        const canAdd = item.ownedAfter > inDeck && inDeck < DATA.MAX_COPIES_PER_CARD && KD.Profile.getDeckSummary().total < DATA.DECK_EXACT_SIZE;
        const floatingBadgeHtml = [
          item.isNew ? '<span class="new-ribbon">NEW!</span>' : '',
          item.convertedCoins > 0 ? `<span class="new-ribbon" style="background:#0ea5e9;">满编 +${item.convertedCoins}💰</span>` : ''
        ].join('');
        const cardFace = DATA.renderUnifiedCardHtml(c, {
          variant: 'vault',
          floatingBadgeHtml,
          artTopRightHtml: `<span class="kd-art-badge is-own">现有 ${item.ownedAfter}/${DATA.MAX_COPIES_PER_CARD}</span>`,
          inspectAttr: `data-rev-inspect="${esc(c.card_id)}"`
        });
        return `
          <div class="kd-vault-item reveal-item" style="animation-delay:${idx * 0.11}s;">
            ${cardFace}
            <div class="kd-vault-controls">
              <button type="button" class="mini-btn add" data-rev-add="${esc(c.card_id)}" ${canAdd ? '' : 'disabled'}>${canAdd ? '➕ 编入卡组' : '去仓库替换'}</button>
            </div>
          </div>
        `;
      }).join('');

      dom.modalRoot.innerHTML = `
        <div class="modal-card is-wide">
          <div class="modal-title">
            <span>🎉 开启【${esc(revealResult.pack.name)}】成功！</span>
            <span class="coin-badge" style="font-size:13px;">💰 剩余：${KD.Profile.formatCoins()}</span>
          </div>
          ${revealResult.totalRefund > 0 ? `<div style="font-size:12.5px;color:#2b598a;font-weight:800;">💎 已满 ${DATA.MAX_COPIES_PER_CARD} 张的重复卡自动分解返还 +${revealResult.totalRefund} 💰！</div>` : ''}
          <div class="reveal-grid">${pullsHtml}</div>
          <div style="display:flex;justify-content:center;gap:12px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" class="secondary-btn" id="btn-rev-back">返回卡包商店</button>
            <button type="button" class="cta-pill deck-btn" id="btn-rev-builder">🎴 去编辑 15 张卡组</button>
            <button type="button" class="primary-btn" id="btn-rev-again" style="padding:9px 22px;font-size:14px;">
              再抽一包（${revealResult.pack.price} 💰）
            </button>
          </div>
        </div>
      `;

      dom.modalRoot.querySelectorAll('[data-rev-inspect]').forEach((b) => {
        b.addEventListener('click', () => openCardInspectorModal(b.dataset.revInspect));
      });
      dom.modalRoot.querySelectorAll('[data-rev-add]').forEach((b) => {
        b.addEventListener('click', () => {
          const res = KD.Profile.addCardToDeck(b.dataset.revAdd);
          if (res.ok) { KD.Audio.playSfx('cardPick'); showToast('已加入我的卡组！'); b.disabled = true; b.textContent = '✓ 已入组'; }
          else showToast(res.error);
        });
      });
      document.getElementById('btn-rev-back')?.addEventListener('click', () => openPackShopModal());
      document.getElementById('btn-rev-builder')?.addEventListener('click', () => openDeckBuilderModal());
      document.getElementById('btn-rev-again')?.addEventListener('click', () => handleBuyPack(revealResult.pack.id));
      return;
    }

    const isTeacher = KD.Profile.isTeacher();
    const ownedBag = KD.Profile.getOwnedPacks();
    const totalOwnedPacks = KD.Profile.getTotalOwnedPacks();
    const packsHtml = DATA.CARD_PACKS.map((pk) => {
      const canBuy = isTeacher || prof.coins >= pk.price;
      const inBagCnt = ownedBag[pk.id] || 0;
      const maxOrder = (DATA.GRADES[pk.maxGrade] || DATA.GRADES.g79).order;
      const poolCount = DATA.CARD_LIST.filter((c) => (DATA.GRADES[c.grade]?.order || 1) <= maxOrder).length;
      const tintCls = pk.id === 'pack_g12' ? 'tint-green' : (pk.id === 'pack_g56' ? 'tint-purple' : '');
      const isoLabel = pk.focusGrade === 'all'
        ? `全年级 ${poolCount} 种 · 保底 ✦史诗 / 👑传说`
        : `仅含 ${(DATA.GRADES[pk.maxGrade] || DATA.GRADES.g12).name} 及以下（${poolCount}种）`;
      return `
        <div class="pack-card" style="border-color:${pk.color};">
          <div class="pack-head">
            <span style="color:${pk.color};">${pk.badge} ${esc(pk.name)}</span>
            ${isTeacher ? '<span class="pack-bag-pill">∞ 无限免费</span>' : (inBagCnt > 0 ? `<span class="pack-bag-pill">袋中 ${inBagCnt} 包</span>` : '')}
          </div>
          <div class="pack-art-wrap ${tintCls}">
            <img src="${safeAsset(pk.art)}" alt="${esc(pk.name)}" decoding="async" />
          </div>
          <div class="pack-isolation-tag">${esc(isoLabel)} · 开 ${pk.count} 张</div>
          <div class="pack-desc">${esc(pk.desc)}</div>
          <div class="pack-shop-btn-row">
            <button type="button" class="primary-btn" data-buy-open-ritual="${esc(pk.id)}"
              style="padding:8px 10px;font-size:13px;${canBuy ? '' : 'opacity:0.45;filter:grayscale(0.5);'}">
              ${isTeacher ? '🕯️ 免费开启仪式 (∞)' : `🕯️ 买并开包 (${pk.price}💰)`}
            </button>
            <button type="button" class="secondary-btn" data-buy-to-bag="${esc(pk.id)}"
              title="购入并放入皮袋，稍后在开包仪式室一起撕开"
              style="padding:8px 10px;font-size:12px;${canBuy ? '' : 'opacity:0.45;'}">
              ${isTeacher ? '🎒 +1备课' : '🎒 囤包'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    const rarityLegendHtml = (DATA.RARITY_ORDER || ['legendary', 'epic', 'rare', 'common']).map((rid) => {
      const r = DATA.RARITIES[rid];
      return `<span class="rarity-badge-pill rarity-${rid}" style="color:${r.color};background:${r.gemBg};border-color:${r.border};">${esc(r.badge)} ${r.dropPct}</span>`;
    }).join('');

    dom.modalRoot.innerHTML = `
      <div class="modal-card is-wide">
        <div class="modal-title">
          <span>🎁 魔法学院 · 年级卡包集市（四档品质 · 难度隔离）</span>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="coin-badge ${isTeacher ? 'is-teacher-coin' : ''}" style="font-size:13px;">
              ${isTeacher ? '👩‍🏫 老师特权 · 💰 ∞' : `💰 学分金币：${prof.coins}`}
            </span>
            <button type="button" class="cta-pill ritual-btn ${(isTeacher || totalOwnedPacks > 0) ? 'has-packs' : ''}" id="btn-shop-ritual" style="padding:6px 13px;">
              🕯️ 开包仪式室 (${isTeacher ? '∞无限' : `${totalOwnedPacks}包`})
            </button>
            <button type="button" class="secondary-btn" id="btn-shop-builder" style="padding:6px 12px;">🎴 15张卡组</button>
            <button type="button" class="secondary-btn" id="btn-shop-close" style="padding:6px 12px;">关闭</button>
          </div>
        </div>
        <div class="rarity-legend-strip">
          <span style="font-size:12px;font-weight:900;color:#4a3827;">卡牌品质梯度：</span>
          ${rarityLegendHtml}
          <span style="font-size:11.5px;color:#5c4938;font-weight:700;">（${isTeacher ? '老师账号跳过货币检查，可无限次免费拆任意年级包测试题库！' : '满编重复卡自动返还金币！'}）</span>
        </div>
        <div class="pack-grid">${packsHtml}</div>
      </div>
    `;

    dom.modalRoot.querySelectorAll('[data-buy-open-ritual]').forEach((btn) => {
      btn.addEventListener('click', () => handleBuyAndOpenRitual(btn.dataset.buyOpenRitual));
    });
    dom.modalRoot.querySelectorAll('[data-buy-to-bag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = KD.Profile.purchasePackToBag(btn.dataset.buyToBag, 1);
        if (!res.ok) {
          KD.Audio.playSfx('wrong');
          showToast(res.error);
          return;
        }
        KD.Audio.playSfx('packGrab');
        showToast(`🎒 已将 1 包【${res.pack.name}】放入皮袋（当前 ${res.ownedCount} 包）！`);
        openPackShopModal();
      });
    });
    document.getElementById('btn-shop-ritual')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      dom.modalRoot.classList.add('hidden');
      openPackRitualRoom();
    });
    document.getElementById('btn-shop-builder')?.addEventListener('click', () => openDeckBuilderModal());
    document.getElementById('btn-shop-close')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
      renderTitleScreen();
    });
  }

  function openPackRitualRoom(autoOpenPackId) {
    if (!KD.PackRitual) {
      openPackShopModal();
      return;
    }
    dom.modalRoot.classList.add('hidden');
    KD.PackRitual.open({
      autoOpenPackId: autoOpenPackId || null,
      onClose: () => {
        if (!KD.Engine.getState()) renderTitleScreen();
      },
      onOpenMarket: () => openPackShopModal(),
      onOpenCollection: () => openDeckBuilderModal(),
      onInspectCard: (cid) => openCardInspectorModal(cid)
    });
  }

  function handleBuyAndOpenRitual(packId) {
    const res = KD.Profile.purchasePackToBag(packId, 1);
    if (!res.ok) {
      KD.Audio.playSfx('wrong');
      showToast(res.error);
      return;
    }
    KD.Audio.playSfx('packGrab');
    openPackRitualRoom(packId);
  }

  function handleBuyPack(packId) {
    const res = KD.Profile.buyPack(packId);
    if (!res.ok) {
      KD.Audio.playSfx('wrong');
      showToast(res.error);
      return;
    }
    const hasHigh = res.pulls.some((x) => x.card.rarity === 'epic' || x.card.rarity === 'legendary');
    KD.Audio.playSfx(hasHigh ? 'victory' : 'correct');
    if (hasHigh) KD.VFX.playVictoryConfetti();
    openPackShopModal(res);
  }

  // ==================== 顶部状态栏渲染 ====================
  function renderTopBar(st) {
    if (!st) return;
    dom.topBar.classList.remove('hidden');

    const renderSide = (p, side) => {
      const ch = DATA.CHARACTERS[p.charId] || DATA.CHARACTERS.boy_mage;
      const pct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
      const isAct = st.activeIdx === p.idx && st.phase !== 'gameover';
      const bannerImg = safeAsset(side === 'red' ? 'assets/ui_banner_red.png' : 'assets/ui_banner_blue.png');
      return `
        <div class="hud-player side-${side} ${isAct ? 'is-active' : ''}">
          <img class="hud-banner-icon" src="${bannerImg}" alt="${side}" decoding="async" />
          <div class="hud-avatar-wrap">
            <img src="${safeAsset(ch.avatar)}" alt="${esc(p.name)}" decoding="async" />
          </div>
          <div class="hud-info">
            <div class="hud-name-row">
              <span class="hud-name">${esc(p.name)}</span>
              ${isAct ? '<span class="hud-turn-tag">⚡ 行动中</span>' : ''}
              ${p.stats.streak >= 2 ? `<span class="hud-turn-tag">🔥 ${p.stats.streak}连对</span>` : ''}
            </div>
            <div class="hud-bars-row">
              <div class="hp-track">
                <div class="hp-fill" style="width:${pct.toFixed(1)}%"></div>
                <div class="hp-text">${p.hp} / ${p.maxHp}</div>
              </div>
              ${p.shield > 0 ? `
                <div class="shield-badge" title="当前护盾 ${p.shield}">
                  <img src="${safeAsset('assets/ui_shield.png')}" alt="护盾" decoding="async" />
                  <span>${p.shield}</span>
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    };

    const isUnlimitedTurn = !!(st.turnTimeUnlimited && st.phase !== 'duel');
    const secLeft = st.phase === 'duel' && st.activeDuel
      ? Math.max(0, Math.ceil((st.activeDuel.endsAt - Date.now()) / 1000))
      : Math.max(0, Math.ceil((st.turnTimeLeftMs || 0) / 1000));

    const campStageTag = st.campaignStage
      ? `<div class="hud-stage-pill">${st.campaignStage.isBoss ? '👑 ' : '🚩 '}第 ${st.campaignStage.id} 关 · ${esc(st.campaignStage.chapterName)}</div>`
      : '';

    dom.topBar.innerHTML = `
      ${renderSide(st.players[0], 'red')}
      <div class="hud-center">
        <div class="hud-vs-block">
          ${campStageTag}
          <img class="hud-vs-img" src="${safeAsset('assets/ui_vs_logo.png')}" alt="VS" decoding="async" />
          <div class="hud-clock-pill ${isUnlimitedTurn ? 'is-unlimited' : (secLeft <= 10 && st.phase === 'action' ? 'urgent' : '')}" id="top-timer-pill">
            <span>第 ${st.round} 回合</span>
            <span>·</span>
            <span id="top-timer-val">${isUnlimitedTurn ? '∞ 不限时' : `⏱ ${secLeft}s`}</span>
          </div>
        </div>
      </div>
      ${renderSide(st.players[1], 'blue')}
    `;
  }

  function updateTimerDisplay(tick) {
    const valEl = document.getElementById('top-timer-val');
    const pillEl = document.getElementById('top-timer-pill');
    if (valEl && tick.kind === 'turn') {
      valEl.textContent = `⏱ ${tick.secLeft}s`;
      if (pillEl) {
        pillEl.classList.remove('is-unlimited');
        pillEl.classList.toggle('urgent', tick.secLeft <= 10);
      }
    }
    if (tick.kind === 'duel') {
      const dNum = document.getElementById('duel-timer-val');
      const dBar = document.getElementById('duel-progress-fill');
      const sBadge = document.getElementById('duel-speed-tier');
      const sPower = document.getElementById('duel-speed-power');
      if (dNum) {
        dNum.textContent = `${tick.secLeft}s`;
        dNum.classList.toggle('urgent', tick.msLeft <= 4500);
      }
      if (dBar && tick.totalMs > 0) {
        const pct = Math.max(0, Math.min(100, (tick.msLeft / tick.totalMs) * 100));
        dBar.style.width = `${pct.toFixed(1)}%`;
      }
      if (tick.speedBonus && sBadge) {
        sBadge.textContent = `${tick.speedBonus.label} ×${tick.speedBonus.mult.toFixed(2)}`;
        sBadge.style.color = tick.speedBonus.color;
      }
      if (tick.projectedPower != null && sPower) {
        sPower.textContent = `预计威力：${tick.projectedPower}`;
      }
      if (KD.ComboUI && KD.ComboUI.updateClashBeamVisual) {
        KD.ComboUI.updateClashBeamVisual(tick);
      }
      const intSec = Math.ceil(tick.msLeft / 1000);
      if (intSec > 0 && intSec <= (tick.isCombo ? 6 : 4) && intSec !== lastUrgentBeepSec) {
        lastUrgentBeepSec = intSec;
        KD.Audio.playSfx(tick.isCombo ? 'fuseTick' : 'tickUrgent');
      }
    }
  }

  // ==================== 战斗主舞台渲染（含三大派系状态徽章 + 动态卡面数值） ====================
  function renderFactionStatusHtml(p) {
    const pills = [];
    if ((p.vocabShards || 0) > 0) {
      pills.push(`
        <span class="faction-pill shard" title="英语词汇碎片：打出【单词大爆炸】引爆 18×层数 伤害">
          <img src="assets/icon_vocab_shard.png" alt="碎片" />
          碎片 ×${p.vocabShards}
        </span>
      `);
    }
    if (p.stance === 'fierce') {
      pills.push(`
        <span class="faction-pill fierce" title="语文【肃杀】意境：全攻击伤害×2，但答题限时减半！">
          <img src="assets/icon_stance_fierce.png" alt="肃杀" />
          肃杀 (伤×2/限时半)
        </span>
      `);
    } else if (p.stance === 'serene') {
      pills.push(`
        <span class="faction-pill serene" title="语文【空灵】意境：每次答对额外获得 +12 护盾">
          <img src="assets/icon_stance_serene.png" alt="空灵" />
          空灵 (答对+12盾)
        </span>
      `);
    }
    if ((p.mathChain || 0) > 0) {
      pills.push(`
        <span class="faction-pill math-chain" title="本回合数学算子连击层数，驱动【几何裂变】2^n 爆发">
          📐 连击 ×${p.mathChain}
        </span>
      `);
    }
    if (p.mathMulNext) {
      pills.push(`
        <span class="faction-pill math-mul" title="本回合下一张数学卡牌威力翻倍！">
          ✖️ 下张数学×2
        </span>
      `);
    }
    return `<div class="faction-status-row">${pills.join('')}</div>`;
  }

  function renderBattleScreen(st) {
    if (!st) return;
    renderTopBar(st);

    const myIdx = getLocalSeatIdx(st);
    const myPlayer = st.players[myIdx];
    const isMyTurn = canLocalControl(st);
    const isCasting0 = st.phase === 'duel' && st.activeDuel && st.activeDuel.casterIdx === 0;
    const isCasting1 = st.phase === 'duel' && st.activeDuel && st.activeDuel.casterIdx === 1;

    const renderHero = (p, side, isCasting) => {
      const ch = DATA.CHARACTERS[p.charId] || DATA.CHARACTERS.boy_mage;
      const quote = activeQuote[p.idx] || '';
      const stanceCls = p.stance === 'fierce' ? 'stance-fierce' : (p.stance === 'serene' ? 'stance-serene' : '');
      const trait = p.trait && p.trait.id !== 'none' ? p.trait : null;
      return `
        <div class="hero-zone side-${side} ${stanceCls} ${isCasting ? 'is-casting' : ''}" data-player-idx="${p.idx}">
          <div class="hero-quote ${quote ? '' : 'hidden'}" id="hero-quote-${p.idx}">${esc(quote)}</div>
          <div class="magic-circle"></div>
          <div class="hero-sprite-wrap">
            <img class="hero-sprite" src="${safeAsset(ch.sprite)}" alt="${esc(ch.name)}" decoding="async" />
          </div>
          <div class="hero-plate">
            <span>${side === 'red' ? '🔴' : '🔵'} ${esc(p.name || ch.name)}</span>
            <span style="opacity:.65">·</span>
            <span style="color:#8c3d15">答对 ${p.stats.correctCount}</span>
          </div>
          ${trait ? `<div class="hero-trait-badge" style="color:${trait.color};background:${trait.bg};border-color:${trait.color};" title="${esc(trait.desc)}">${trait.icon} ${esc(trait.name)}</div>` : ''}
          ${renderFactionStatusHtml(p)}
        </div>
      `;
    };

    const latestLog = st.log && st.log[0] ? st.log[0].text : '拖拽卡牌至目标，巧用三派系连招与极速抢答！';
    const enemyTarget = st.players[1 - myIdx];

    let handHtml = '';
    if (!isMyTurn && myPlayer.hand.length === 0) {
      handHtml = `<div class="hand-waiting-msg">等待对方行动中…</div>`;
    } else {
      const cards = myPlayer.hand || [];
      handHtml = cards.length === 0
        ? `<div class="hand-waiting-msg">本回合手牌已全部打出！</div>`
        : cards.map((card) => renderCardHtml(card, myPlayer, isMyTurn && myPlayer.energy >= card.cost, enemyTarget)).join('');
    }

    const pipsHtml = [];
    for (let i = 0; i < DATA.MAX_ENERGY_CAP; i += 1) {
      const isUnlocked = i < myPlayer.energyMax;
      const isFilled = i < myPlayer.energy;
      pipsHtml.push(`<span class="energy-pip ${isFilled ? 'filled' : ''}" style="${isUnlocked ? '' : 'opacity:0.25'}"></span>`);
    }

    const noPlayable = isMyTurn && !DATA.hasPlayableCardFallback(myPlayer);
    const perfLabel = KD.VFX.getPerfMode() === 'fast' ? '⚡流畅' : '✨画质';
    const exCnt = (myPlayer.exhaustPile || []).length;
    const handCount = (myPlayer.hand || []).length;
    const deckCount = (myPlayer.deck || []).length;
    const discardCount = (myPlayer.discard || []).length;
    const isCrowdedHand = handCount >= 6;
    const manaFrame = Math.max(0, Math.min(5, Number(myPlayer.energy) || 0));
    const isManaOvercharged = myPlayer.energy > myPlayer.energyMax;

    if (st.phase !== 'action' && KD.DrawAnim && KD.DrawAnim.cancelActive) {
      KD.DrawAnim.cancelActive();
    }

    dom.stageRoot.innerHTML = `
      <div class="hud-tools">
        <button type="button" class="tool-pill" id="btn-perf-mode">${perfLabel}</button>
        <button type="button" class="tool-pill ${KD.Audio.isBgmMuted() ? 'is-muted' : ''}" id="btn-toggle-bgm">${KD.Audio.isBgmMuted() ? '🔇音乐' : '🎵音乐'}</button>
        <button type="button" class="tool-pill ${KD.Audio.isSfxMuted() ? 'is-muted' : ''}" id="btn-toggle-sfx">${KD.Audio.isSfxMuted() ? '🔇音效' : '🔊音效'}</button>
        <button type="button" class="tool-pill" id="btn-battle-rules">❓规则</button>
        <button type="button" class="tool-pill" id="btn-exit-battle">🚪返回</button>
      </div>

      <div class="battle-layout">
        <section class="arena-stage" id="arena-stage">
          ${renderHero(st.players[0], 'red', isCasting0)}
          <div class="arena-mid-column">
            <div class="mid-log-pill">${esc(latestLog)}</div>
          </div>
          ${renderHero(st.players[1], 'blue', isCasting1)}
        </section>

        <section class="action-dock" id="action-dock">
          <div class="left-dock-panel">
            <div class="deck-box-widget ${deckCount === 0 ? 'is-empty' : ''}" id="player-deck-box" title="抽卡牌库：剩余 ${deckCount} 张 · 弃牌堆 ${discardCount} 张（每回合开始从左侧牌库自动抽 1 张，牌库空时弃牌堆洗回）">
              <img class="deck-box-img" src="${safeAsset('assets/deck_box.jpg')}" alt="抽卡堆" decoding="async" draggable="false" />
              <span class="deck-box-count" id="player-deck-count">${deckCount}</span>
              <span class="deck-box-label">牌库</span>
            </div>
          </div>

          <div class="hand-zone ${isCrowdedHand ? 'is-crowded' : ''}" id="hand-zone">
            ${handHtml}
          </div>

          <div class="right-dock-panel">
            <div class="end-turn-panel">
              <button type="button" class="end-turn-btn ${noPlayable ? 'highlight' : ''}" id="btn-end-turn" ${isMyTurn ? '' : 'disabled'}>
                结束回合
              </button>
              <div class="action-tip">
                ${isMyTurn
                  ? (selectedCardUid ? '点击目标或再点出牌' : '拖牌释放 · 每回合抽1张')
                  : (st.players[st.activeIdx].isAI ? '对手行动中 · 准备反打!' : '等待对手行动 · 准备反打!')}
              </div>
            </div>
            <div class="mana-bar-wrap">
              <div class="mana-bar-widget ${myPlayer.energy <= 0 ? 'is-empty' : ''} ${isManaOvercharged ? 'is-overcharged' : ''}" id="mana-bar-widget" data-mana-frame="${manaFrame}" style="--mana-frame:${manaFrame};background-image:url('${safeAsset('assets/ui_mana_bar_sheet.png')}');" title="当前能量 ${myPlayer.energy}/${myPlayer.energyMax}（每回合上限 +1，最高 5 颗法力水晶）">
                <div class="mana-shield-text">
                  <span class="mana-shield-num">${myPlayer.energy}/${myPlayer.energyMax}</span>
                  <span class="mana-shield-sub">能量</span>
                </div>
              </div>
              <div class="mana-discard-line">弃牌 ${discardCount}${exCnt > 0 ? ` · 消耗 ${exCnt}` : ''}</div>
            </div>
          </div>
        </section>
      </div>
    `;

    bindBattleEvents(st);
    renderDuelOverlay(st);
  }

  function renderCardHtml(card, owner, playable, enemyTarget) {
    const isDef = DATA.isDefensiveCard(card);
    const livePower = KD.Engine.previewCardBasePower(card, owner, isDef ? null : enemyTarget);
    const boosted = livePower > (card.combo_base_mult || card.calculated_damage);
    const isSel = selectedCardUid === card.uid;

    let affinityTagHtml = '';
    if (!isDef && enemyTarget && enemyTarget.trait) {
      const tr = enemyTarget.trait;
      if (Array.isArray(tr.immuneSubjects) && tr.immuneSubjects.includes(card.subject)) {
        affinityTagHtml = '<span class="kd-art-badge is-immune">🚫免疫</span>';
      } else if (tr.weakSubjects && tr.weakSubjects[card.subject] > 1) {
        affinityTagHtml = `<span class="kd-art-badge is-weak">🎯×${tr.weakSubjects[card.subject]}</span>`;
      }
    }

    return DATA.renderUnifiedCardHtml(card, {
      variant: 'hand',
      extraClasses: `duel-card ${playable ? 'playable' : 'unplayable'} ${isSel ? 'is-selected' : ''}`,
      attrs: `data-card-uid="${esc(card.uid)}" data-card-id="${esc(card.card_id)}"`,
      livePower,
      boosted,
      artTopRightHtml: affinityTagHtml,
      inspectAttr: `data-hand-inspect="${esc(card.card_id)}"`
    });
  }

  function bindBattleEvents(st) {
    document.getElementById('btn-perf-mode')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      const m = KD.VFX.togglePerfMode();
      showToast(m === 'fast' ? '已切换 ⚡流畅模式' : '已切换 ✨画质模式');
      renderBattleScreen(getActiveState());
    });
    document.getElementById('btn-toggle-bgm')?.addEventListener('click', () => {
      KD.Audio.toggleBgm();
      KD.Audio.playSfx('click');
      renderBattleScreen(getActiveState());
    });
    document.getElementById('btn-toggle-sfx')?.addEventListener('click', () => {
      KD.Audio.toggleSfx();
      renderBattleScreen(getActiveState());
    });
    document.getElementById('btn-battle-rules')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      openRulesModal();
    });
    document.getElementById('btn-exit-battle')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      const curSt = getActiveState();
      const returnStageId = curSt && curSt.mode === 'campaign' ? curSt.campaignStageId : null;
      if (KD.MP && KD.MP.isInRoom()) KD.MP.leaveRoom();
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      dom.modalRoot.classList.add('hidden');
      closeCardInspector();
      if (returnStageId && KD.CampaignUI) KD.CampaignUI.open({ focusStageId: returnStageId });
      else renderTitleScreen();
    });
    document.getElementById('btn-end-turn')?.addEventListener('click', () => {
      if (!canLocalControl(st)) return;
      KD.Audio.playSfx('click');
      selectedCardUid = null;
      dispatchEndTurn();
    });

    dom.stageRoot.querySelectorAll('[data-hand-inspect]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        KD.Audio.playSfx('click');
        openCardInspectorModal(btn.dataset.handInspect);
      });
    });

    dom.stageRoot.querySelectorAll('.hero-zone').forEach((zone) => {
      zone.addEventListener('click', () => {
        if (!selectedCardUid || !canLocalControl(st)) return;
        const myIdx = getLocalSeatIdx(st);
        const card = st.players[myIdx].hand.find((c) => c.uid === selectedCardUid);
        if (!card) return;
        const clickedIdx = Number(zone.dataset.playerIdx);
        const expectedIdx = DATA.isDefensiveCard(card) ? myIdx : (1 - myIdx);
        if (clickedIdx === expectedIdx) {
          const uid = selectedCardUid;
          selectedCardUid = null;
          dispatchPlayCard(uid);
        }
      });
    });

    dom.stageRoot.querySelectorAll('.duel-card.playable').forEach((cardEl) => {
      cardEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openCardInspectorModal(cardEl.dataset.cardId);
      });
      cardEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target && e.target.closest && e.target.closest('[data-hand-inspect]')) return;
        const curState = getActiveState();
        if (!canLocalControl(curState)) return;
        const myIdx = getLocalSeatIdx(curState);
        const uid = cardEl.dataset.cardUid;
        const card = curState.players[myIdx].hand.find((c) => c.uid === uid);
        if (!card || curState.players[myIdx].energy < card.cost) return;

        e.preventDefault();
        KD.Audio.playSfx('cardPick');
        const rect = cardEl.getBoundingClientRect();
        dragState = {
          card,
          cardEl,
          myIdx,
          expectedTargetIdx: DATA.isDefensiveCard(card) ? myIdx : (1 - myIdx),
          startX: rect.left + rect.width * 0.5,
          startY: rect.top + 18,
          downX: e.clientX,
          downY: e.clientY,
          curX: e.clientX,
          curY: e.clientY,
          moved: false,
          validTargetIdx: null
        };
      });
    });
  }

  function findDropTarget(x, y, ds) {
    if (!ds) return null;
    const dock = document.getElementById('action-dock');
    const dockTop = dock ? dock.getBoundingClientRect().top : window.innerHeight - 210;
    if (y > dockTop + 12) return null;

    const targetZone = document.querySelector(`.hero-zone[data-player-idx="${ds.expectedTargetIdx}"]`);
    if (targetZone) {
      const r = targetZone.getBoundingClientRect();
      const pad = 56;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
        return ds.expectedTargetIdx;
      }
    }
    if (y < dockTop - 36) return ds.expectedTargetIdx;
    return null;
  }

  function updateDropZoneHighlight(validIdx, isDef, isInstant) {
    document.querySelectorAll('.hero-zone').forEach((z) => {
      z.classList.remove('drop-valid-attack', 'drop-valid-defend');
      const oldBadge = z.querySelector('.drop-hint-badge');
      if (oldBadge) oldBadge.remove();
    });
    if (validIdx == null) return;
    const zone = document.querySelector(`.hero-zone[data-player-idx="${validIdx}"]`);
    if (!zone) return;
    zone.classList.add(isDef ? 'drop-valid-defend' : 'drop-valid-attack');
    const badge = document.createElement('div');
    badge.className = 'drop-hint-badge';
    badge.textContent = isInstant
      ? '💥 松手免答题引爆全部碎片！'
      : (isDef ? '✨ 松手答题强化！' : '🎯 松手发起极速知识攻击！');
    zone.appendChild(badge);
  }

  function clearDrag() {
    if (dragState && dragState.cardEl) dragState.cardEl.classList.remove('is-dragging');
    dragState = null;
    KD.VFX.setDragArrow(null);
    updateDropZoneHighlight(null, false, false);
  }

  function onGlobalPointerMove(e) {
    if (!dragState) return;
    dragState.curX = e.clientX;
    dragState.curY = e.clientY;
    const dist = Math.hypot(e.clientX - dragState.downX, e.clientY - dragState.downY);
    if (!dragState.moved && dist > 10) {
      dragState.moved = true;
      dragState.cardEl.classList.add('is-dragging');
    }
    if (!dragState.moved) return;

    const targetIdx = findDropTarget(e.clientX, e.clientY, dragState);
    dragState.validTargetIdx = targetIdx;
    const isDef = DATA.isDefensiveCard(dragState.card);
    const subj = DATA.SUBJECTS[dragState.card.subject] || DATA.SUBJECTS.Math;

    updateDropZoneHighlight(targetIdx, isDef, !!dragState.card.no_question);
    KD.VFX.setDragArrow({
      sx: dragState.startX,
      sy: dragState.startY,
      ex: e.clientX,
      ey: e.clientY,
      color: isDef ? '#4f824b' : subj.color,
      valid: targetIdx != null
    });
  }

  function onGlobalPointerUp(e) {
    if (!dragState) return;
    const ds = dragState;
    const resolvedTarget = ds.moved ? findDropTarget(e.clientX, e.clientY, ds) : null;
    clearDrag();

    if (ds.moved) {
      if (resolvedTarget != null) {
        selectedCardUid = null;
        dispatchPlayCard(ds.card.uid);
      }
      return;
    }

    if (selectedCardUid === ds.card.uid) {
      selectedCardUid = null;
      dispatchPlayCard(ds.card.uid);
    } else {
      selectedCardUid = ds.card.uid;
      renderBattleScreen(getActiveState());
    }
  }

  function dispatchPlayCard(cardUid) {
    KD.Audio.playSfx('cardCast');
    if (KD.MP && KD.MP.isInOnlineMatch()) KD.MP.sendPlayCard(cardUid);
    else KD.Engine.playCard(cardUid);
  }

  function dispatchSubmitAnswer(optionIdx) {
    if (KD.MP && KD.MP.isInOnlineMatch()) KD.MP.sendSubmitAnswer(optionIdx);
    else KD.Engine.submitAnswer(optionIdx, false);
  }

  function dispatchComboSubmit(answerVal, questionSeq) {
    if (KD.MP && KD.MP.isInOnlineMatch()) KD.MP.sendSubmitCombo(answerVal, questionSeq);
    else KD.Engine.submitComboAnswer(answerVal, false, questionSeq);
  }

  function dispatchInterrupt(answerVal, questionSeq) {
    const st = getActiveState();
    const myIdx = getLocalSeatIdx(st);
    if (KD.MP && KD.MP.isInOnlineMatch()) KD.MP.sendInterruptCombo(answerVal, questionSeq);
    else KD.Engine.attemptCounter(myIdx, answerVal, questionSeq);
  }

  function dispatchCounter(answerVal, questionSeq) {
    const st = getActiveState();
    const myIdx = getLocalSeatIdx(st);
    if (KD.MP && KD.MP.isInOnlineMatch()) KD.MP.sendCounter(answerVal, questionSeq);
    else KD.Engine.attemptCounter(myIdx, answerVal, questionSeq);
  }

  function dispatchEndTurn() {
    if (KD.MP && KD.MP.isInOnlineMatch()) KD.MP.sendEndTurn();
    else KD.Engine.endTurn(false);
  }

  // ==================== 中央答题决斗面板（含 20s 连击草稿纸 / 抢答打断 / 诗词碎片拼接） ====================
  function renderDuelOverlay(st) {
    if (!st || (st.phase !== 'duel' && st.phase !== 'resolving') || !st.activeDuel) {
      dom.duelOverlay.classList.add('hidden');
      dom.duelOverlay.innerHTML = '';
      lastUrgentBeepSec = -1;
      if (KD.ComboUI) KD.ComboUI.resetComboKey();
      return;
    }

    closeCardInspector();
    if (dom.bannerLayer && !dom.bannerLayer.classList.contains('interactive')) {
      dom.bannerLayer.classList.add('hidden');
    }

    // 20 秒限时连击牌：切入场景 A（草稿纸连刷）或场景 B（对手实时抢答打断对决）
    if (st.activeDuel.isCombo && KD.ComboUI) {
      KD.ComboUI.renderComboOverlay(dom.duelOverlay, st, {
        myIdx: getLocalSeatIdx(st),
        getActiveState,
        showToast,
        dispatchComboSubmit,
        dispatchInterrupt
      });
      return;
    }
    if (KD.ComboUI) KD.ComboUI.resetComboKey();

    const duel = st.activeDuel;
    const card = duel.card;
    const q = duel.question;
    const subj = DATA.SUBJECTS[card.subject] || DATA.SUBJECTS.Math;
    const grade = DATA.GRADES[card.grade] || DATA.GRADES.g12;
    const caster = st.players[duel.casterIdx];
    const myIdx = getLocalSeatIdx(st);
    const isMyDuel = !caster.isAI && duel.casterIdx === myIdx;
    const res = st.phase === 'resolving' ? st.lastResolution : null;
    const isDefenderCounter = !isMyDuel && !duel.answered && !res;
    const canAnswer = !duel.answered && !res && (isMyDuel || (isDefenderCounter && !duel.defenderLockedOut));
    const showClashBar = !res && (isDefenderCounter || duel.aiCounterActive || st.mode === 'online');

    const remMs = duel.answered ? 0 : Math.max(0, duel.endsAt - Date.now());
    const secLeft = Number((remMs / 1000).toFixed(remMs < 5000 ? 1 : 0));
    const pct = duel.answered ? 0 : Math.max(0, Math.min(100, (remMs / (duel.timeLimitSec * 1000)) * 100));
    const elapsedSec = duel.startedAt ? Math.max(0.1, (Date.now() - duel.startedAt) / 1000) : 0.1;
    const curSpeed = res && res.speedInfo ? res.speedInfo : DATA.calcSpeedBonus(elapsedSec, duel.timeLimitSec);
    const basePrev = duel.previewBasePower || card.calculated_damage;
    const projPower = res ? res.finalPower : Math.round(basePrev * curSpeed.mult);
    const keys = ['A', 'B', 'C', 'D'];

    const optionsHtml = (q.options || []).map((optText, i) => {
      let cls = '';
      if (res) {
        if (i === res.correctIndex) cls = 'is-correct';
        else if (i === res.chosenIndex && !res.isCorrect) cls = 'is-wrong';
      } else if (isDefenderCounter && duel.defenderLockedOut && i === duel.defenderWrongIdx) {
        cls = 'is-wrong';
      }
      const disabled = !canAnswer;
      return `
        <button type="button" class="duel-opt-btn ${isDefenderCounter && !duel.defenderLockedOut ? 'is-counter-opt' : ''} ${cls}" data-opt-idx="${i}" ${disabled ? 'disabled' : ''}>
          <span class="opt-key">${keys[i]}</span>
          <span>${esc(optText)}</span>
        </button>
      `;
    }).join('');

    let counterAlertHtml = '';
    if (isDefenderCounter) {
      counterAlertHtml = duel.defenderLockedOut
        ? `<div class="duel-counter-banner is-locked">🔒 反打答错已锁定本题，等待 ${esc(caster.name)} 作答…</div>`
        : `<div class="duel-counter-banner is-active">⚡ 实时反打机会！抢在 ${esc(caster.name)} 之前答对，立刻令【${esc(card.card_name)}】失效且不返还能量！（可按 1-4 / A-D 抢答）</div>`;
    } else if (isMyDuel && !res && (duel.aiCounterActive || st.mode === 'online')) {
      counterAlertHtml = `<div class="duel-counter-banner is-warning">⚠️ 对手正在同步读题企图反打！抢先答对以免卡牌失效！</div>`;
    }

    const clashBarHtml = showClashBar ? `
      <div class="clash-beam-wrap" style="margin-bottom:8px;">
        <span class="clash-side-label red">🔴 ${esc(st.players[0].name)}</span>
        <div class="clash-beam-track">
          <div class="clash-beam-red" id="clash-beam-red" style="width:50%"></div>
          <div class="clash-beam-spark" id="clash-beam-spark" style="left:50%">⚡</div>
          <div class="clash-beam-blue" id="clash-beam-blue" style="width:50%"></div>
        </div>
        <span class="clash-side-label blue">${esc(st.players[1].name)} 🔵</span>
      </div>
    ` : '';

    const counterBubbleHtml = (res && res.interrupted)
      ? `<div class="interrupt-jagged-bubble">⚡ 反打成功！卡牌失效！COUNTER!</div>`
      : '';

    let bottomHtml = '';
    if (res) {
      const isInt = !!res.interrupted;
      const notesHtml = (res.factionNotes && res.factionNotes.length > 0)
        ? `<div class="faction-notes-strip">${res.factionNotes.map((n) => `<span class="faction-note-chip">${esc(n)}</span>`).join('')}</div>`
        : '';
      bottomHtml = `
        <div class="duel-feedback ${isInt ? 'fail is-interrupted' : (res.isCorrect ? 'ok' : 'fail')}">
          <div style="flex:1;">
            <div class="duel-feedback-title">
              ${isInt ? `⚡ ${esc(res.effectText)}` : (res.isCorrect ? `✨ ${esc(res.effectText)}` : `💨 ${esc(res.effectText)}`)}
            </div>
            <div class="duel-feedback-explain">
              ${!res.isCorrect && res.correctText ? `<strong>正确答案：${esc(res.correctText)}</strong> · ` : ''}
              ${esc(res.explain || '知识就是力量，继续加油！')}
            </div>
            ${notesHtml}
          </div>
          ${st.mode !== 'online' ? '<button type="button" class="secondary-btn" id="btn-duel-continue">继续</button>' : ''}
        </div>
      `;
    } else if (isDefenderCounter) {
      bottomHtml = `
        <div class="duel-spectator-bar ${duel.defenderLockedOut ? '' : 'is-counter-ready'}">
          ${duel.defenderLockedOut
            ? `⏳ ${esc(caster.name)} 正在继续作答【${esc(card.card_name)}】…`
            : `⚡ ${esc(caster.name)} 正在施法【${esc(card.card_name)}】—— 立刻点选或按 <strong>1-4 / A-D</strong> 抢答反打！`}
        </div>
      `;
    } else {
      bottomHtml = `
        <div style="margin-top:10px;text-align:center;font-size:12px;color:#5c4938;font-weight:700;">
          💡 键盘 <strong>1-4</strong> 或 <strong>A-D</strong> 极速抢答 · 答题越快连续倍率越高（最高 <strong>1.50x</strong>）！
        </div>
      `;
    }

    dom.duelOverlay.classList.remove('hidden');
    dom.duelOverlay.innerHTML = `
      <div class="duel-board ${subj.borderClass} ${isDefenderCounter && !duel.defenderLockedOut ? 'is-counter-mode' : ''} ${res && res.interrupted ? 'is-shattered' : ''}">
        ${counterBubbleHtml}
        <div class="duel-header">
          <div class="duel-card-meta">
            <img class="duel-prop-img" src="${safeAsset(subj.prop)}" alt="${esc(subj.name)}" decoding="async" />
            <div>
              <div class="duel-card-title">
                ${esc(caster.name)} 施放【${esc(card.card_name)}】
                <span class="grade-tag" style="color:${grade.color};vertical-align:middle;">${esc(grade.name)}</span>
              </div>
              <div class="duel-formula">
                ${esc(subj.name)}·${esc(subj.faction)} · ${esc(card.scope_label || card.topic_hint)} · 当前基础 ${basePrev}
              </div>
            </div>
          </div>
          <div class="duel-timer-box">
            <div class="duel-timer-num ${remMs <= 4500 && !res ? 'urgent' : ''}" id="duel-timer-val">
              ${res ? (res.interrupted ? '⚡' : (res.isCorrect ? '✓' : '✕')) : `${secLeft}s`}
            </div>
          </div>
        </div>

        ${counterAlertHtml}

        <div class="duel-progress-wrap">
          <span>快</span>
          <div class="duel-progress-track">
            <div class="duel-progress-fill" id="duel-progress-fill" style="width:${pct.toFixed(1)}%"></div>
          </div>
          <span>慢</span>
        </div>

        ${clashBarHtml}

        ${duel.fierceActive ? `
          <div class="duel-fierce-alert">
            <img src="assets/icon_stance_fierce.png" alt="肃杀" />
            <span>⚔️ 肃杀意境生效中：攻击伤害 ×1.6，答题限时缩短至 ${duel.timeLimitSec}s！</span>
          </div>
        ` : ''}

        <div class="duel-speed-bar">
          <div style="display:flex;align-items:center;gap:8px;">
            <img class="speed-stopwatch-img" src="${safeAsset('assets/ui_speed_bonus.png')}" alt="1.5x Speed Bonus" decoding="async" />
            <span class="speed-tier-pill" id="duel-speed-tier" style="color:${curSpeed.color}">
              ${esc(curSpeed.label)} ×${curSpeed.mult.toFixed(2)}
            </span>
          </div>
          <span id="duel-speed-power" style="color:#9c2c16;font-size:15px;">预计威力：${projPower}</span>
        </div>

        <div class="duel-question-text">${esc(q.content)}</div>
        ${q.isAssemble && Array.isArray(q.fragments) && canAnswer ? `
          <div class="poem-assemble-box" id="poem-assemble-box">
            <div class="poem-assemble-tray">
              <span class="assemble-label">🧩 ${isDefenderCounter ? '抢答拼接反打：' : '依次点击下方诗句碎片拼接：'}</span>
              <span class="assemble-preview" id="assemble-preview">（点击碎片组合完整诗句）</span>
              <button type="button" class="sp-tool-btn" id="btn-assemble-reset">↩ 重排</button>
            </div>
            <div class="poem-frag-chips" id="poem-frag-chips">
              ${q.fragments.map((frag, fi) => `<button type="button" class="poem-frag-chip" data-frag-idx="${fi}">${esc(frag)}</button>`).join('')}
            </div>
          </div>
        ` : ''}
        <div class="duel-options">${optionsHtml}</div>
        ${bottomHtml}
      </div>
    `;

    // 绑定诗词碎片拼接交互（施法方与反打方均可抢拼！）
    const asmBox = dom.duelOverlay.querySelector('#poem-assemble-box');
    if (asmBox && Array.isArray(q.fragments)) {
      const picked = [];
      const prevEl = asmBox.querySelector('#assemble-preview');
      const chips = Array.from(asmBox.querySelectorAll('.poem-frag-chip'));
      const updatePreview = () => {
        if (prevEl) prevEl.textContent = picked.length ? picked.map((i) => q.fragments[i]).join(' ') : '（点击碎片组合完整诗句）';
      };
      chips.forEach((btn) => {
        btn.addEventListener('click', () => {
          const fi = Number(btn.dataset.fragIdx);
          if (picked.includes(fi) || duel.answered) return;
          KD.Audio.playSfx('cardPick');
          picked.push(fi);
          btn.disabled = true;
          btn.classList.add('is-used');
          updatePreview();
          if (picked.length === q.fragments.length) {
            const joined = picked.map((i) => q.fragments[i]).join('');
            if (isDefenderCounter) {
              dispatchCounter(joined, duel.questionSeq);
            } else {
              const matchIdx = (q.options || []).findIndex((o) => String(o) === joined);
              if (matchIdx !== -1) {
                dispatchSubmitAnswer(matchIdx);
              } else {
                const wrongIdx = (q.options || []).findIndex((o, idx) => idx !== q.correct_index);
                dispatchSubmitAnswer(wrongIdx >= 0 ? wrongIdx : 0);
              }
            }
          }
        });
      });
      asmBox.querySelector('#btn-assemble-reset')?.addEventListener('click', () => {
        picked.length = 0;
        chips.forEach((b) => { b.disabled = false; b.classList.remove('is-used'); });
        updatePreview();
      });
    }

    dom.duelOverlay.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!canAnswer || duel.answered) return;
        KD.Audio.playSfx('click');
        const optIdx = Number(btn.dataset.optIdx);
        if (isDefenderCounter) dispatchCounter(optIdx, duel.questionSeq);
        else dispatchSubmitAnswer(optIdx);
      });
    });

    document.getElementById('btn-duel-continue')?.addEventListener('click', () => {
      KD.Engine.finishResolution();
    });
  }

  function showTurnBanner(title, sub) {
    if (dom.bannerLayer.classList.contains('interactive')) return;
    dom.bannerLayer.classList.remove('hidden');
    dom.bannerLayer.innerHTML = `
      <div class="turn-banner-card">
        <div class="turn-banner-title">${esc(title)}</div>
        <div class="turn-banner-sub">${esc(sub)}</div>
      </div>
    `;
    setTimeout(() => {
      if (!dom.bannerLayer.classList.contains('interactive')) dom.bannerLayer.classList.add('hidden');
    }, 950);
  }

  function buildCsRewardBannerInner(st) {
    if (!st || st.mode !== 'campaign' || !st.campaignStage || st.winnerIdx !== 0) return '';
    const isTeacher = KD.Profile.isTeacher();
    const isCloud = !!(KD.Auth && KD.Auth.isCloudSynced && KD.Auth.isCloudSynced());
    if (!isCloud) return '';
    if (isTeacher) {
      return `
        <div class="cs-reward-banner is-teacher">
          <div><strong>👑 CS 武器库联动</strong><span>老师 / 超管账号在 CS 武器库已享 ∞ 无限积分</span></div>
        </div>
      `;
    }
    if (st.csRewardStatus === 'pending' && !st.csRewardResult) {
      return `
        <div class="cs-reward-banner is-pending">
          <div><strong>🎁 CS 武器库开箱联动</strong><span>正在向「武器库 → 领取积分」发放 +200 积分…</span></div>
        </div>
      `;
    }
    const r = st.csRewardResult;
    if (r && r.ok && r.pointsAwarded > 0) {
      return `
        <div class="cs-reward-banner is-awarded">
          <div>
            <strong>🎁 CS 武器库开箱联动：已发放 +${r.pointsAwarded} 积分！</strong>
            <span>已送达「CS 武器库 → 领取积分」界面（当前待领 ${r.pendingCount || 1} 笔），可立即前往领取并开箱！</span>
          </div>
          <button type="button" class="primary-btn cs-reward-go-btn" id="btn-res-open-cases">🧰 去武器库领积分</button>
        </div>
      `;
    }
    if (r && r.ok && r.alreadyRewarded) {
      return `
        <div class="cs-reward-banner is-done">
          <div>
            <strong>✅ 本关 +200 CS 武器库积分已发放过</strong>
            <span>挑战下一新关可继续领取 +200 CS 武器库开箱积分！</span>
          </div>
          <button type="button" class="secondary-btn cs-reward-go-btn" id="btn-res-open-cases">🧰 查看武器库</button>
        </div>
      `;
    }
    if (r && !r.ok && r.message) {
      return `
        <div class="cs-reward-banner is-warn">
          <div>
            <strong>⚠️ CS 武器库积分提示</strong>
            <span>${esc(r.message)}</span>
          </div>
          <button type="button" class="secondary-btn cs-reward-go-btn" id="btn-res-open-cases">🧰 打开武器库</button>
        </div>
      `;
    }
    return '';
  }

  function bindCsRewardOpenButton() {
    document.getElementById('btn-res-open-cases')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      if (KD.Auth && KD.Auth.openClassroomCases) {
        KD.Auth.openClassroomCases();
      }
    });
  }

  // ==================== 结算弹窗 ====================
  function showMatchResultModal(st) {
    if (!st) return;
    const winner = st.players[st.winnerIdx];
    const myIdx = getLocalSeatIdx(st);
    const iWon = st.winnerIdx === myIdx;
    KD.Audio.playSfx(iWon ? 'victory' : 'defeat');
    if (iWon) KD.VFX.playVictoryConfetti();

    const pCard = (p) => {
      const totalAns = p.stats.correctCount + p.stats.wrongCount;
      const acc = totalAns > 0 ? Math.round((p.stats.correctCount / totalAns) * 100) : 0;
      const isWin = p.idx === st.winnerIdx;
      return `
        <div class="result-player-card ${isWin ? 'winner' : ''}">
          <div style="font-size:16px;font-weight:900;margin-bottom:6px;">
            ${isWin ? '🏆 ' : ''}${esc(p.name)}
          </div>
          <div class="stat-line"><span>剩余生命</span><strong>${p.hp} / ${p.maxHp}</strong></div>
          <div class="stat-line"><span>累计伤害</span><strong>${p.stats.dmgDealt}</strong></div>
          <div class="stat-line"><span>答题正确率</span><strong>${acc}% (${p.stats.correctCount}/${totalAns})</strong></div>
          <div class="stat-line"><span>极速抢答次数</span><strong>⚡ ${p.stats.fastAnswers || 0} 次</strong></div>
        </div>
      `;
    };

    const rw = st.rewardInfo;
    const campStage = st.mode === 'campaign' ? st.campaignStage : null;
    const campRes = st.mode === 'campaign' ? st.campaignResult : null;
    const isTeacher = KD.Profile.isTeacher();

    const fullHpBannerHtml = (campStage && iWon && st.fullHpRestored) ? `
      <div class="campaign-fullhp-banner">
        <div>
          <strong>❤️ 通关第 ${campStage.id} 关成功！生命值已自动回复满血（${st.players[0].hp} / ${st.players[0].maxHp}）</strong>
          <div style="font-size:12px;color:#23592f;margin-top:2px;">
            评价星级：<span style="color:#d98c14;font-size:15px;">${'★'.repeat(campRes?.stars || 1)}${'☆'.repeat(3 - (campRes?.stars || 1))}</span>
            ${campRes?.bonusPack ? ` · 🎁 守关 Boss 首通额外赠送 1 包【${esc(campRes.bonusPack.name)}】！` : ''}
          </div>
        </div>
      </div>
    ` : '';

    const defeatTipHtml = (campStage && !iWon && campStage.trait && campStage.trait.id !== 'none') ? `
      <div class="cstage-alert warn" style="margin:6px 0;">
        💡 闯关攻略：本关对手拥有【${esc(campStage.trait.name)}】—— ${esc(campStage.trait.desc)}
      </div>
    ` : '';

    const rewardHtml = rw ? `
      <div class="reward-banner">
        <div>
          <strong>💰 ${isTeacher ? '老师账号：金币余额 ∞（无限）' : `本局获得 +${rw.total} 学分金币！`}</strong>
          ${!isTeacher ? `<span style="font-size:12px;color:#6b3b10;font-weight:700;margin-left:6px;">
            （过关/对局 +${rw.baseCoins} · 答对 +${rw.correctCoins} · 极速 +${rw.speedCoins}）
          </span>` : ''}
        </div>
        <strong>当前余额：${isTeacher ? '∞' : rw.coinsAfter} 💰</strong>
      </div>
    ` : '';

    let actionBtnsHtml = '';
    if (campStage) {
      const nextId = campRes && campRes.nextStageId;
      actionBtnsHtml = `
        <button type="button" class="secondary-btn" id="btn-res-map">🗺️ 返回百关地图</button>
        <button type="button" class="cta-pill ritual-btn" id="btn-res-ritual">🕯️ 去开包</button>
        ${iWon && nextId
          ? `<button type="button" class="primary-btn" id="btn-res-next-stage" style="padding:9px 22px;font-size:14.5px;">⚔️ 满血挑战第 ${nextId} 关 →</button>`
          : `<button type="button" class="primary-btn" id="btn-res-rematch" style="padding:9px 20px;font-size:14px;">🔄 满血重战第 ${campStage.id} 关</button>`}
      `;
    } else {
      actionBtnsHtml = `
        <button type="button" class="secondary-btn" id="btn-res-home">返回大厅</button>
        <button type="button" class="cta-pill pack-btn" id="btn-res-packs">🎁 买年级卡包</button>
        ${st.mode !== 'online' ? '<button type="button" class="primary-btn" id="btn-res-rematch" style="padding:9px 20px;font-size:14px;">再来一局</button>' : ''}
      `;
    }

    const csRewardInner = buildCsRewardBannerInner(st);
    const csRewardWrapHtml = (campStage && iWon)
      ? `<div id="res-cs-reward-box">${csRewardInner}</div>`
      : '';

    dom.modalRoot.classList.remove('hidden');
    dom.modalRoot.innerHTML = `
      <div class="modal-card">
        <div class="modal-title">
          <span>${campStage ? (iWon ? `🏆 第 ${campStage.id} 关通关！` : `💨 第 ${campStage.id} 关惜败`) : `${winner.side === 'red' ? '🔴' : '🔵'} ${esc(winner.name)} 获胜！`}</span>
          <span style="font-size:14px;color:#5c4938;">共 ${st.round} 回合</span>
        </div>
        ${fullHpBannerHtml}
        ${csRewardWrapHtml}
        ${defeatTipHtml}
        <div class="result-grid">
          ${pCard(st.players[0])}
          ${pCard(st.players[1])}
        </div>
        ${rewardHtml}
        <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
          ${actionBtnsHtml}
        </div>
      </div>
    `;

    bindCsRewardOpenButton();

    document.getElementById('btn-res-map')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      const targetId = (iWon && campRes && campRes.nextStageId) ? campRes.nextStageId : campStage.id;
      if (KD.CampaignUI) KD.CampaignUI.open({ focusStageId: targetId });
      else renderTitleScreen();
    });
    document.getElementById('btn-res-ritual')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      openPackRitualRoom();
    });
    document.getElementById('btn-res-next-stage')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
      const nextId = campRes && campRes.nextStageId;
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      if (nextId && KD.CampaignUI) {
        KD.CampaignUI.open({ focusStageId: nextId, openStageId: nextId });
      }
    });
    document.getElementById('btn-res-home')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
      if (KD.MP && KD.MP.isInRoom()) KD.MP.leaveRoom();
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      renderTitleScreen();
    });
    document.getElementById('btn-res-packs')?.addEventListener('click', () => {
      if (KD.MP && KD.MP.isInRoom()) KD.MP.leaveRoom();
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      renderTitleScreen();
      openPackShopModal();
    });
    document.getElementById('btn-res-rematch')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
      if (campStage && KD.CampaignUI) {
        KD.CampaignUI.startStageBattle(campStage.id, st.subjectFocus === 'All' ? 'custom' : st.subjectFocus);
        return;
      }
      const useCustom = setupCfg.deckSource === 'custom';
      const customDeckIds = useCustom ? KD.Profile.getActiveDeckIds() : null;
      KD.Engine.startMatch({
        mode: st.mode,
        aiPreset: st.aiPresetId,
        subjectFocus: st.subjectFocus,
        p0: { name: st.players[0].name, charId: st.players[0].charId, customDeckIds },
        p1: {
          name: st.players[1].name,
          charId: st.players[1].charId
        }
      });
    });
  }

  // ==================== 规则与三大派系说明书 ====================
  function openRulesModal() {
    dom.modalRoot.classList.remove('hidden');
    dom.modalRoot.innerHTML = `
      <div class="modal-card">
        <div class="modal-title">
          <span>📖 三大派系流派与战斗公式</span>
          <button type="button" class="secondary-btn" id="btn-close-modal" style="padding:5px 12px;">关闭</button>
        </div>
        <div style="font-size:13.5px;line-height:1.7;color:#2b2118;display:flex;flex-direction:column;gap:10px;">
          <div><strong>📐 数学派系 · 算子连击流：</strong><br/>
            每张数学卡答对叠 <code>算子连击 +1</code>；乘法卡激活 <strong>下张数学卡威力 ×1.6</strong>（连击牌 ×1.4）；<strong>纯计算限时连击牌</strong>无选择题选项，需结合右侧草稿纸手算输入（百位加减 <strong>35s</strong>、千位加减 <strong>45s</strong>）；终结技<strong>【几何裂变】</strong>按连击阶梯触发 <code>14 → 24 → 40 → 64</code> 平衡爆发！
          </div>
          <div><strong>📜 语文派系 · 诗词意境流：</strong><br/>
            • <strong>⚔️ 肃杀意境</strong>（边塞/豪放诗）：攻击伤害 <strong>×1.6</strong>，答题限时缩短至 <strong>9 秒</strong>！<br/>
            • <strong>🪷 空灵意境</strong>（山水/田园诗）：每次答对额外获得 <strong>+9 护盾</strong>！<br/>
            • 终结技<strong>【千古绝唱】</strong>：肃杀下造成 <strong>1.6倍穿盾真伤</strong>，空灵下附带 <strong>45% 吸血</strong>！
          </div>
          <div><strong>🌍 英语派系 · 佛山 40 单元词汇熔炉流：</strong><br/>
            覆盖广东佛山课标 4 阶段 × 10 单元（共 400 词）！拥有 <strong>⚡速译叠片 / 🔤拼写破甲（≥2片穿盾+5伤）/ 📖语境共鸣（≥3片回1能量）/ ⏱️时态风暴（每片+3伤）/ 💚词韵守护</strong> 五大打法，终结技<strong>【单词大爆炸】</strong>免答题引爆全部碎片造成 <code>16 × 碎片数</code> 爆发！
          </div>
          <div><strong>🎴 炉石式抽牌、过牌新题型与先后手规则：</strong><br/>
            开局先手 <strong>3 张牌</strong>、后手 <strong>4 张牌（含 1 张 0 费【灵感能量币】）</strong>；每回合开始从左侧抽卡堆<strong>抽 1 张牌</strong>！全阶段卡包新增 <strong>9 张三科过牌卡</strong>（数列找规律/周长面积/逻辑比例、错别字/修辞/文史病句、情景问答/核心语法/近反义词），答对即刻连抽 1~2 张牌！
          </div>
          <div><strong>⚡ 全模式 · 全卡牌实时反打机制：</strong><br/>
            对方出牌做题时，你也可以同步抢答！<strong>只要比对方更快答对</strong>，立即触发反打令该牌<strong>当场失效（0 效果）且消耗能量不返还</strong>！PvE 爬塔前期关卡 NPC 基本不会反打（可放心练习反打），后期关卡 NPC 反打能力会逐步提高！
          </div>
          <div><strong>🗺️ 百关手绘爬塔与护眼长考：</strong><br/>
            4 大篇章共 100 关，<strong>选牌思考不限时（∞）</strong>、<strong>做题时间延长至 30 秒</strong>（纯计算连击牌额外 +10 秒），<strong>每通完一关自动回复满血</strong>！留意对手的 <strong>🚫学科免疫</strong> 与 <strong>🎯学科特攻</strong>！
          </div>
          <div><strong>⚡ 连续速度加成：</strong>
            <code>TimeBonus = 1.0 + (剩余时间 / 总限时) × 0.5</code>，答题越快倍率越高（最高 <strong>1.50x</strong>）！
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      dom.modalRoot.classList.add('hidden');
    });
  }

  // ==================== 联机房间大厅 ====================
  function openOnlineLobbyModal() {
    if (!KD.MP) return;
    renderOnlineLobbyModal();
    KD.MP.refreshRooms().then(() => renderOnlineLobbyModal());
  }

  function renderOnlineLobbyModal() {
    if (!KD.MP) return;
    const room = KD.MP.getRoom();
    const rooms = KD.MP.getAvailableRooms();
    const chatUser = KD.ChatBridge && KD.ChatBridge.getUser();
    const defaultNick = (chatUser && chatUser.name) || setupCfg.redName;
    const myDeckLen = KD.Profile.getActiveDeckIds().length;

    dom.modalRoot.classList.remove('hidden');

    if (room) {
      const isHost = KD.MP.isHost();
      const seatHtml = [0, 1].map((idx) => {
        const p = room.seats[idx];
        if (!p) {
          return `
            <div class="result-player-card" style="opacity:0.75;text-align:center;padding:24px 12px;">
              <div style="font-size:15px;font-weight:800;">${idx === 0 ? '🔴 红方席位' : '🔵 蓝方席位'}</div>
              <div style="font-size:12px;color:#5c4938;margin-top:6px;">等待同学输入房号 #${esc(room.code)} 加入…</div>
            </div>
          `;
        }
        const ch = DATA.CHARACTERS[p.charId] || DATA.CHARACTERS.boy_mage;
        return `
          <div class="result-player-card">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="${safeAsset(ch.avatar)}" style="width:48px;height:48px;border-radius:50%;border:2px solid #fde047;" />
              <div>
                <div style="font-weight:900;font-size:15px;">${idx === 0 ? '🔴' : '🔵'} ${esc(p.name)}</div>
                <div style="font-size:12px;color:#5c4938;">${esc(ch.name)} · 15张卡组已就绪</div>
              </div>
            </div>
          </div>
        `;
      }).join('');

      const canStart = isHost && room.seats[0] && room.seats[1];
      dom.modalRoot.innerHTML = `
        <div class="modal-card">
          <div class="modal-title">
            <span>🌐 对战房间 #${esc(room.code)}</span>
            <button type="button" class="secondary-btn" id="btn-mp-leave" style="padding:5px 12px;">离开房间</button>
          </div>
          <div class="result-grid">${seatHtml}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            ${KD.ChatBridge && KD.ChatBridge.embedded && isHost
              ? '<button type="button" class="secondary-btn" id="btn-mp-invite">📨 发送邀请卡到聊天室</button>'
              : `<span style="font-size:12px;color:#5c4938;">将 4 位房号 <strong>#${esc(room.code)}</strong> 发给同学即可加入</span>`}
            ${isHost
              ? `<button type="button" class="primary-btn" id="btn-mp-start" ${canStart ? '' : 'disabled style="opacity:.45;cursor:not-allowed;"'}>⚔️ 开始 1v1 知识对决</button>`
              : '<span style="font-size:13px;color:#8c3d15;font-weight:900;">等待房主开始对战…</span>'}
          </div>
        </div>
      `;

      document.getElementById('btn-mp-leave')?.addEventListener('click', () => {
        KD.MP.leaveRoom();
        dom.modalRoot.classList.add('hidden');
      });
      document.getElementById('btn-mp-invite')?.addEventListener('click', () => {
        KD.ChatBridge.sendInvite(room);
        showToast('已向聊天室发送对战邀请卡！');
      });
      document.getElementById('btn-mp-start')?.addEventListener('click', () => {
        if (!canStart) return;
        dom.modalRoot.classList.add('hidden');
        KD.MP.startOnlineMatch('All');
      });
      return;
    }

    const listHtml = rooms.length === 0
      ? '<div style="font-size:12.5px;color:#5c4938;text-align:center;padding:12px;">暂无公开等待中的房间，点击上方创建一个吧！</div>'
      : rooms.map((r) => `
          <div class="room-row">
            <div>
              <strong>#${esc(r.code)}</strong> · ${esc(r.hostName || '同学')} 的房间
              <span style="font-size:12px;color:#6f5a46;margin-left:6px;">${r.players || 1}/2 人</span>
            </div>
            <button type="button" class="secondary-btn" data-join-code="${esc(r.code)}" style="padding:6px 14px;">加入</button>
          </div>
        `).join('');

    dom.modalRoot.innerHTML = `
      <div class="modal-card">
        <div class="modal-title">
          <span>🌐 在线实时 PvP 对战大厅（独立设备 WebSocket）</span>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="grade-tag" style="color:#236b32;">${esc(KD.MP.getTransportLabel ? KD.MP.getTransportLabel() : 'WebSocket')}</span>
            <button type="button" class="secondary-btn" id="btn-close-lobby" style="padding:5px 12px;">关闭</button>
          </div>
        </div>
        <div style="font-size:12.5px;color:#4d3b2b;font-weight:700;margin-bottom:8px;">
          昵称：<input class="text-input" id="mp-nick-input" value="${esc(defaultNick)}" maxlength="16" style="width:170px;padding:6px 10px;margin-left:6px;" />
          <span style="margin-left:8px;color:#8c3d15;font-weight:900;">携带我的卡组 (${myDeckLen}张)</span>
        </div>
        <div class="room-input-row">
          <button type="button" class="primary-btn" id="btn-mp-quick" style="padding:10px 16px;font-size:14px;">⚡ 一键快速匹配</button>
          <button type="button" class="secondary-btn" id="btn-mp-create" style="padding:10px 14px;">➕ 建房</button>
          <input class="text-input" id="mp-code-input" placeholder="4位房号…" maxlength="6" />
          <button type="button" class="secondary-btn" id="btn-mp-join">加入</button>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <span style="font-size:12.5px;font-weight:900;color:#2b2118;">活跃等待房间（支持跨设备实时抢答打断 INTERRUPT）</span>
          <button type="button" class="secondary-btn" id="btn-mp-refresh" style="padding:4px 10px;font-size:12px;">🔄 刷新</button>
        </div>
        <div class="room-list">${listHtml}</div>
      </div>
    `;

    const getNick = () => (document.getElementById('mp-nick-input')?.value || defaultNick).trim().slice(0, 16) || '同学';
    document.getElementById('btn-close-lobby')?.addEventListener('click', () => dom.modalRoot.classList.add('hidden'));
    document.getElementById('btn-mp-quick')?.addEventListener('click', () => {
      KD.MP.quickMatch(getNick(), setupCfg.redChar).then((res) => {
        if (!res.ok) showToast(res.error || '匹配失败'); else renderOnlineLobbyModal();
      });
    });
    document.getElementById('btn-mp-create')?.addEventListener('click', () => {
      KD.MP.createRoom(getNick(), setupCfg.redChar, 'All').then((res) => {
        if (!res.ok) showToast(res.error || '创建失败'); else renderOnlineLobbyModal();
      });
    });
    document.getElementById('btn-mp-join')?.addEventListener('click', () => {
      const code = (document.getElementById('mp-code-input')?.value || '').trim();
      if (!/^\d{4,6}$/.test(code)) { showToast('请输入 4-6 位数字房间号'); return; }
      KD.MP.joinRoom(code, getNick(), setupCfg.redChar).then((res) => {
        if (!res.ok) showToast(res.error || '加入失败'); else renderOnlineLobbyModal();
      });
    });
    document.getElementById('btn-mp-refresh')?.addEventListener('click', () => {
      KD.MP.refreshRooms().then(() => renderOnlineLobbyModal());
    });
    dom.modalRoot.querySelectorAll('[data-join-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        KD.MP.joinRoom(btn.dataset.joinCode, getNick(), setupCfg.redChar).then((res) => {
          if (!res.ok) showToast(res.error || '加入失败'); else renderOnlineLobbyModal();
        });
      });
    });
  }

  // ==================== 引擎事件联动动画、音效与特效 ====================
  function handleResolutionFeedback(res) {
    if (!res) return;
    const fromPt = getHeroCenter(res.casterIdx);
    const toPt = getHeroCenter(res.targetIdx);
    const isFastCrit = res.speedInfo && res.speedInfo.mult >= 1.24;
    const speedPrefix = res.instantFinisher
      ? '💥 大爆炸 '
      : (res.isCombo ? `⚡${res.comboCount}连击 ` : (isFastCrit ? (res.speedInfo.mult >= 1.38 ? '⚡神速 ' : '🔥疾风 ') : ''));

    // 全卡实时反打触发碎屏特效 + 卡牌失效 + 能量不返还提示！
    if (res.interrupted) {
      KD.Audio.playSfx('interruptClash');
      KD.VFX.playShatterInterrupt({ x: window.innerWidth * 0.5, y: window.innerHeight * 0.45 });
      triggerScreenShake(true);
      triggerHeroAnim(res.casterIdx, 'anim-fizzle', 560);
      KD.VFX.playFizzleAsh(fromPt);
      const popText = res.backlashDmg > 0 ? `💥 被反打! -${res.backlashDmg}` : '⚡ 被反打! 卡牌失效';
      spawnPopup(res.casterIdx, popText, 'fizzle');
      showToast(`⚡ ${res.interrupterName || '对手'} 实时反打成功！【${res.card?.card_name || '卡牌'}】失效且能量不返还！`, 2400);
      return;
    }

    if (res.isCorrect) {
      KD.Audio.playSfx(res.instantFinisher ? 'victory' : 'correct');
      if (res.instantFinisher) {
        showToast(res.effectText, 2400);
      }

      if (res.card.action_type === 'shield') {
        KD.Audio.playSfx('shieldUp');
        KD.VFX.playShieldBurst(fromPt);
        spawnPopup(res.casterIdx, `${speedPrefix}+${res.shieldAmt} 护盾`, 'shield');
      } else if (res.card.action_type === 'heal') {
        KD.Audio.playSfx('healUp');
        KD.VFX.playHealBurst(fromPt);
        spawnPopup(res.casterIdx, `${speedPrefix}+${res.healAmt} HP`, 'heal');
        if (res.shieldAmt > 0) spawnPopup(res.casterIdx, `+${res.shieldAmt} 盾`, 'shield');
      } else if (res.card.action_type === 'heal_shield') {
        KD.Audio.playSfx('healUp');
        KD.VFX.playHealBurst(fromPt);
        KD.VFX.playShieldBurst(fromPt);
        spawnPopup(res.casterIdx, `${speedPrefix}+${res.healAmt}HP/+${res.shieldAmt}盾`, 'heal');
      } else if (res.immuneBlocked) {
        triggerHeroAnim(res.casterIdx, res.casterIdx === 0 ? 'anim-attack-right' : 'anim-attack-left', 420);
        KD.VFX.playSpellProjectile(fromPt, toPt, res.card.subject, () => {
          KD.Audio.playSfx('wrong');
          spawnPopup(res.targetIdx, '🚫 学科免疫! 0 伤', 'fizzle');
        });
      } else {
        triggerHeroAnim(res.casterIdx, res.casterIdx === 0 ? 'anim-attack-right' : 'anim-attack-left', 480);
        KD.VFX.playSpellProjectile(fromPt, toPt, res.card.subject, () => {
          const hitSfx = res.card.subject === 'Math' ? 'hitMath'
            : (res.card.subject === 'Chinese' ? 'hitChinese' : 'hitEnglish');
          KD.Audio.playSfx(hitSfx);
          triggerHeroAnim(res.targetIdx, 'anim-hit', 460);
          triggerScreenShake(res.finalPower >= 38 || isFastCrit || res.instantFinisher || (res.weaknessMult > 1));
          const totalHit = res.dmgToHp + res.dmgToShield;
          const weakTag = res.weaknessMult > 1 ? `🎯特攻×${res.weaknessMult} ` : '';
          const tag = res.pierceShield ? ' (穿盾真伤!)' : (res.dmgToShield > 0 ? ' (破盾)' : '');
          spawnPopup(res.targetIdx, `${weakTag}${speedPrefix}-${totalHit}${tag}`, 'dmg');
        });
        if (res.healAmt > 0) {
          KD.VFX.playHealBurst(fromPt);
          spawnPopup(res.casterIdx, `+${res.healAmt} 吸血`, 'heal');
        }
        if (res.shieldAmt > 0) {
          KD.VFX.playShieldBurst(fromPt);
          spawnPopup(res.casterIdx, `🪷 +${res.shieldAmt} 空灵盾`, 'shield');
        }
      }
    } else {
      KD.Audio.playSfx('wrong');
      triggerHeroAnim(res.casterIdx, 'anim-fizzle', 560);
      KD.VFX.playFizzleAsh(fromPt);
      spawnPopup(res.casterIdx, res.timedOut ? '⏱ 超时失效!' : '💨 施法失败!', 'fizzle');
    }
  }

  function bindEngineEvents() {
    KD.Engine.on('matchStarted', (st) => {
      dom.modalRoot.classList.add('hidden');
      closeCardInspector();
      renderBattleScreen(st);
      const p0Char = DATA.CHARACTERS[st.players[0].charId];
      const p1Char = DATA.CHARACTERS[st.players[1].charId];
      if (p0Char) showHeroQuote(0, p0Char.quote, 2600);
      if (p1Char) setTimeout(() => showHeroQuote(1, p1Char.quote, 2600), 600);
    });

    KD.Engine.on('turnStarted', (info, st) => {
      if (KD.MP && KD.MP.isInOnlineMatch()) return;
      if (!info.hotseatGate) {
        KD.Audio.playSfx('turnStart');
        const p = st.players[info.playerIdx];
        const drawTxt = info.drawnCard ? '抽 1 张牌' : '手牌已满';
        const timeTxt = st.turnTimeUnlimited ? ' · 选牌不限时' : '';
        showTurnBanner(`第 ${st.round} 回合 · ${p.name}`, `能量 ${p.energy}/${p.energyMax} · ${drawTxt}${timeTxt}`);
      }
    });

    KD.Engine.on('cardDrawn', (drawInfo, st) => {
      if (KD.MP && KD.MP.isInOnlineMatch()) return;
      const myIdx = getLocalSeatIdx(st);
      if (drawInfo && drawInfo.playerIdx === myIdx && KD.DrawAnim && KD.DrawAnim.playDrawAnimation) {
        KD.DrawAnim.playDrawAnimation(drawInfo);
      }
    });

    KD.Engine.on('energyCoinUsed', (info, st) => {
      KD.Audio.playSfx('healUp');
      const p = st && st.players[info.casterIdx];
      spawnPopup(info.casterIdx, `🪙 能量 +${info.gain || 1}!`, 'heal');
      showToast(`🪙 ${p ? p.name : ''} 使用【灵感能量币】，本回合额外获得 +${info.gain || 1} 能量！`, 1800);
    });

    KD.Engine.on('duelStarted', () => {
      KD.Audio.playSfx('duelOpen');
      lastUrgentBeepSec = -1;
    });

    KD.Engine.on('duelResolved', (res) => { handleResolutionFeedback(res); });

    KD.Engine.on('comboProgress', (info) => {
      KD.Audio.playComboHit(info.comboCorrectCount);
    });

    KD.Engine.on('counterMissed', (info) => {
      KD.Audio.playSfx('wrong');
      if (info && info.isAI) {
        showToast('😅 对手抢答反打答错了！你可以安心作答！', 1600);
      } else {
        showToast('❌ 反打答错！本题已锁定，等待对方作答…', 1500);
      }
    });

    KD.Engine.on('interruptMissed', () => {
      KD.Audio.playSfx('wrong');
      if (KD.ComboUI) KD.ComboUI.markInterruptCooldown();
      showToast('❌ 抢答答错！冷却 1.4 秒后可再反打', 1300);
    });

    KD.Engine.on('autoEndTurn', (info, st) => {
      const p = st.players[info.playerIdx];
      showToast(`${p.name} 能量耗尽，自动切换回合`, 1500);
    });

    KD.Engine.on('timerTick', (tick) => { updateTimerDisplay(tick); });

    KD.Engine.on('stateChanged', (st) => {
      if (KD.MP && KD.MP.isInOnlineMatch()) return;
      renderBattleScreen(st);
    });

    KD.Engine.on('matchEnded', (_info, st) => {
      if (KD.MP && KD.MP.isInOnlineMatch()) return;
      setTimeout(() => {
        if (KD.Engine.getState() === st) showMatchResultModal(st);
      }, 750);
    });

    KD.Engine.on('csRewardResolved', ({ state: resolvedSt }) => {
      const box = document.getElementById('res-cs-reward-box');
      if (!box || KD.Engine.getState() !== resolvedSt) return;
      box.innerHTML = buildCsRewardBannerInner(resolvedSt);
      bindCsRewardOpenButton();
    });
  }

  function onGlobalKeyDown(e) {
    if (e.key === 'Escape' && inspectorEl) { closeCardInspector(); return; }
    const st = getActiveState();
    if (!st) return;

    if (st.phase === 'duel' && st.activeDuel && !st.activeDuel.answered) {
      if (st.activeDuel.isCombo) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const duel = st.activeDuel;
      const caster = st.players[duel.casterIdx];
      const myIdx = getLocalSeatIdx(st);
      const isMyDuel = !caster.isAI && duel.casterIdx === myIdx;
      const isDefenderCounter = !isMyDuel && !duel.defenderLockedOut;
      if (!isMyDuel && !isDefenderCounter) return;

      const keyMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
      const idx = keyMap[String(e.key || '').toLowerCase()];
      if (idx != null) {
        e.preventDefault();
        KD.Audio.playSfx('click');
        if (isDefenderCounter) dispatchCounter(idx, duel.questionSeq);
        else dispatchSubmitAnswer(idx);
      }
      return;
    }

    if (st.phase === 'resolving' && st.mode !== 'online' && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      KD.Engine.finishResolution();
    }
  }

  DATA.hasPlayableCardFallback = function (player) {
    return !!(player && player.hand && player.hand.some((c) => c.cost <= player.energy));
  };

  function init() {
    cacheDom();
    KD.VFX.init();
    bindEngineEvents();
    window.addEventListener('pointermove', onGlobalPointerMove);
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', clearDrag);
    window.addEventListener('keydown', onGlobalKeyDown);
    renderTitleScreen();
    if (KD.Auth && KD.Auth.restoreOrPrompt) {
      KD.Auth.restoreOrPrompt();
    }
  }

  KD.UI = {
    init,
    showToast,
    renderTitleScreen,
    renderBattleScreen,
    openDeckBuilderModal,
    openExchangeModal,
    openCardInspectorModal,
    openPackShopModal,
    openPackRitualRoom,
    renderOnlineLobbyModal,
    openOnlineLobbyModal,
    showMatchResultModal,
    showTurnBanner,
    updateTimerDisplay,
    handleResolutionFeedback,
    getSetupCharId: () => setupCfg.redChar,
    setDefaultIdentity(user) {
      if (user && (user.username || user.name)) setupCfg.redName = String(user.username || user.name).slice(0, 16);
    },
    destroyAll() {
      KD.Engine.stopMatch();
      KD.Audio.stopBgm();
      KD.VFX.pause();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
