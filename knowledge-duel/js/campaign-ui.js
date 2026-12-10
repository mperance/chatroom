/* 《脑力守护者：知识卡牌对决》开心消消乐式 100 关手绘闯关地图界面
 * - 4 大手绘水彩篇章标签页（1-25 晨光书院村 / 26-50 墨香竹林渡 / 51-75 星辉古塔坡 / 76-100 云巅圣殿峰）
 * - 精准贴合每张手绘底图道路的 25 关 S 型攀登路径 + 进度金线 + 当前主角头像定位
 * - 关卡节点直观显示星级、Boss 皇冠、学科免疫/特攻徽章
 * - 战前弹窗：展示对手特质、卡组克制检测、一键切换推荐流派、满血出战保障
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  let activeChapterId = 'ch1';
  let previewStageId = null;

  function pickDefaultChapter() {
    const camp = KD.Profile ? KD.Profile.getCampaignProgress() : { highestUnlocked: 1 };
    const cur = Math.min(100, Math.max(1, Number(camp.highestUnlocked) || 1));
    const st = KD.Campaign.getStage(cur);
    return st ? st.chapterId : 'ch1';
  }

  function buildSvgPath(stages, clearedSet) {
    if (!stages || stages.length === 0) return '';
    const fullPts = stages.map((s) => `${s.x.toFixed(1)},${s.y.toFixed(1)}`);
    let dFull = `M ${fullPts[0]}`;
    for (let i = 1; i < stages.length; i += 1) {
      const prev = stages[i - 1];
      const cur = stages[i];
      const mx = ((prev.x + cur.x) / 2).toFixed(1);
      const my = ((prev.y + cur.y) / 2).toFixed(1);
      dFull += ` Q ${prev.x.toFixed(1)},${prev.y.toFixed(1)} ${mx},${my}`;
    }
    const last = stages[stages.length - 1];
    dFull += ` L ${last.x.toFixed(1)},${last.y.toFixed(1)}`;

    // 已通关高亮金线
    let lastClearedIdx = -1;
    for (let i = 0; i < stages.length; i += 1) {
      if (clearedSet.has(stages[i].id)) lastClearedIdx = i;
    }
    let dGold = '';
    if (lastClearedIdx >= 0) {
      const endIdx = Math.min(stages.length - 1, lastClearedIdx + 1);
      dGold = `M ${stages[0].x.toFixed(1)},${stages[0].y.toFixed(1)}`;
      for (let i = 1; i <= endIdx; i += 1) {
        const prev = stages[i - 1];
        const cur = stages[i];
        const mx = ((prev.x + cur.x) / 2).toFixed(1);
        const my = ((prev.y + cur.y) / 2).toFixed(1);
        dGold += ` Q ${prev.x.toFixed(1)},${prev.y.toFixed(1)} ${mx},${my}`;
      }
      const endSt = stages[endIdx];
      dGold += ` L ${endSt.x.toFixed(1)},${endSt.y.toFixed(1)}`;
    }

    return `
      <svg class="cmap-svg-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="${dFull}" fill="none" stroke="rgba(43,33,24,0.42)" stroke-width="1.05" stroke-dasharray="1.8 1.4" stroke-linecap="round" />
        <path d="${dFull}" fill="none" stroke="rgba(250,242,223,0.78)" stroke-width="0.58" stroke-dasharray="1.8 1.4" stroke-linecap="round" />
        ${dGold ? `<path d="${dGold}" fill="none" stroke="#e8a728" stroke-width="0.88" stroke-linecap="round" />` : ''}
      </svg>
    `;
  }

  function open(opts) {
    const cfg = opts || {};
    if (cfg.chapterId) activeChapterId = cfg.chapterId;
    else if (cfg.focusStageId) {
      const s = KD.Campaign.getStage(cfg.focusStageId);
      activeChapterId = s ? s.chapterId : pickDefaultChapter();
    } else if (!activeChapterId) {
      activeChapterId = pickDefaultChapter();
    }
    previewStageId = cfg.openStageId || null;
    render();
  }

  function render() {
    const DATA = KD.DATA;
    const { esc, safeAsset } = DATA;
    const stageRoot = document.getElementById('stage-root');
    const topBar = document.getElementById('top-bar');
    const modalRoot = document.getElementById('modal-root');
    if (!stageRoot) return;
    if (topBar) topBar.classList.add('hidden');
    if (modalRoot) modalRoot.classList.add('hidden');

    const isTeacher = KD.Profile.isTeacher();
    const prog = KD.Profile.getCampaignProgress();
    const clearedMap = prog.stars || {};
    const clearedSet = new Set(Object.keys(clearedMap).map(Number).filter((n) => clearedMap[n] > 0));
    const totalCleared = clearedSet.size;
    const totalStars = Object.values(clearedMap).reduce((s, v) => s + (Number(v) || 0), 0);
    const frontier = Math.min(100, Math.max(1, Number(prog.highestUnlocked) || 1));

    const chapter = KD.Campaign.getChapter(activeChapterId);
    const stages = KD.Campaign.getChapterStages(chapter.id);
    const playerCharId = (KD.UI && KD.UI.getSetupCharId) ? KD.UI.getSetupCharId() : 'boy_mage';
    const playerChar = DATA.CHARACTERS[playerCharId] || DATA.CHARACTERS.boy_mage;

    const tabsHtml = KD.Campaign.CHAPTERS.map((ch) => {
      const chStages = KD.Campaign.getChapterStages(ch.id);
      const chCleared = chStages.filter((s) => clearedSet.has(s.id)).length;
      const chUnlocked = isTeacher || frontier >= ch.startStage;
      return `
        <button type="button" class="cmap-chapter-tab ${ch.id === chapter.id ? 'active' : ''} ${chUnlocked ? '' : 'is-locked'}"
          data-cmap-ch="${esc(ch.id)}" style="--ch-accent:${ch.accent};">
          <span class="cmap-tab-title">${ch.badge} ${esc(ch.name)}</span>
          <span class="cmap-tab-sub">${ch.startStage}-${ch.endStage}关 · ${chCleared}/25${!chUnlocked ? ' 🔒' : ''}</span>
        </button>
      `;
    }).join('');

    const nodesHtml = stages.map((st) => {
      const stars = Number(clearedMap[st.id]) || 0;
      const isCleared = stars > 0;
      const isFrontier = st.id === frontier;
      const isUnlocked = isTeacher || st.id <= frontier;
      const enemyChar = DATA.CHARACTERS[st.enemyCharId] || DATA.CHARACTERS.boy_tech;
      const trait = st.trait;
      const starsStr = isCleared
        ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`
        : (st.isBoss ? 'BOSS' : '');

      return `
        <button type="button"
          class="cmap-node ${st.isBoss ? 'is-boss' : ''} ${st.isChapterBoss ? 'is-chapter-boss' : ''} ${isCleared ? 'is-cleared' : ''} ${isFrontier ? 'is-frontier' : ''} ${isUnlocked ? 'is-unlocked' : 'is-locked'}"
          data-stage-id="${st.id}"
          style="left:${st.x.toFixed(1)}%; top:${st.y.toFixed(1)}%;"
          title="第 ${st.id} 关 · ${esc(st.enemyName)}（${esc(trait.name)}）">
          ${isFrontier ? `<div class="cmap-player-pin"><img src="${safeAsset(playerChar.avatar)}" alt="我" /><span>当前</span></div>` : ''}
          ${st.isBoss ? `<div class="cmap-boss-crown">${st.isChapterBoss ? '👑终战' : '👑Boss'}</div>` : ''}
          <div class="cmap-node-disc">
            ${st.isBoss
              ? `<img class="cmap-boss-ava" src="${safeAsset(enemyChar.avatar)}" alt="${esc(st.enemyName)}" />`
              : `<span class="cmap-node-num">${isUnlocked ? st.id : '🔒'}</span>`}
            ${st.isBoss ? `<span class="cmap-boss-num">${st.id}</span>` : ''}
          </div>
          ${starsStr ? `<div class="cmap-node-stars ${isCleared ? 'lit' : ''}">${starsStr}</div>` : ''}
          ${trait.shortBadge ? `<div class="cmap-trait-tag" style="color:${trait.color};background:${trait.bg};border-color:${trait.color};">${esc(trait.shortBadge)}</div>` : ''}
        </button>
      `;
    }).join('');

    stageRoot.innerHTML = `
      <div class="cmap-screen">
        <header class="cmap-topbar">
          <div class="cmap-topbar-left">
            <button type="button" class="secondary-btn" id="btn-cmap-back" style="padding:6px 13px;">← 返回大厅</button>
            <div class="cmap-title-block">
              <h2>🗺️ 知识大冒险 · 百关手绘闯关</h2>
              <span class="cmap-fullhp-pill">❤️ 每通完一关自动回满血 (120/120)</span>
            </div>
          </div>
          <div class="cmap-topbar-right">
            <span class="cmap-stat-chip">🚩 进度 ${totalCleared}/100</span>
            <span class="cmap-stat-chip">⭐ 星数 ${totalStars}/300</span>
            <span class="coin-badge ${isTeacher ? 'is-teacher-coin' : ''}" style="font-size:12.5px;padding:4px 10px;">
              ${isTeacher ? '👩‍🏫 老师 ∞ 金币 · 100关直通' : `💰 ${KD.Profile.formatCoins()}`}
            </span>
            <button type="button" class="cta-pill deck-btn" id="btn-cmap-deck" style="padding:5px 11px;font-size:12px;">🎴 配卡</button>
            <button type="button" class="cta-pill ritual-btn" id="btn-cmap-ritual" style="padding:5px 11px;font-size:12px;">🕯️ 开包</button>
          </div>
        </header>

        <nav class="cmap-chapter-tabs">${tabsHtml}</nav>

        <div class="cmap-scroll-viewport" id="cmap-scroll-viewport">
          <div class="cmap-canvas-wrap" style="--ch-accent:${chapter.accent};">
            <div class="cmap-chapter-banner">
              <span>${chapter.badge} 第 ${chapter.index} 篇章 · ${esc(chapter.name)}</span>
              <span style="font-size:12px;opacity:.88;">${esc(chapter.subtitle)}</span>
            </div>
            <img class="cmap-bg-img" src="${safeAsset(chapter.mapImg)}" alt="${esc(chapter.name)}" decoding="async" />
            ${buildSvgPath(stages, clearedSet)}
            <div class="cmap-nodes-layer">${nodesHtml}</div>
          </div>
        </div>
      </div>
    `;

    bindMapEvents(chapter, frontier, isTeacher);

    // 自动平滑滚动到当前进度节点（类似开心消消乐打开即定位当前关）
    requestAnimationFrame(() => {
      const vp = document.getElementById('cmap-scroll-viewport');
      const targetNode = stageRoot.querySelector(`.cmap-node[data-stage-id="${previewStageId || frontier}"]`)
        || stageRoot.querySelector(`.cmap-node[data-stage-id="${chapter.startStage}"]`);
      if (vp && targetNode) {
        const top = targetNode.offsetTop - vp.clientHeight * 0.52;
        vp.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
      if (previewStageId) {
        const sid = previewStageId;
        previewStageId = null;
        openStageDetailModal(sid);
      }
    });
  }

  function bindMapEvents(chapter, frontier, isTeacher) {
    document.getElementById('btn-cmap-back')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      KD.UI.renderTitleScreen();
    });
    document.getElementById('btn-cmap-deck')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      KD.UI.openDeckBuilderModal(() => render());
    });
    document.getElementById('btn-cmap-ritual')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      KD.UI.openPackRitualRoom();
    });

    document.querySelectorAll('[data-cmap-ch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        KD.Audio.playSfx('click');
        activeChapterId = btn.dataset.cmapCh;
        render();
      });
    });

    document.querySelectorAll('.cmap-node').forEach((node) => {
      node.addEventListener('click', () => {
        const sid = Number(node.dataset.stageId);
        if (!isTeacher && sid > frontier) {
          KD.Audio.playSfx('wrong');
          KD.UI.showToast(`🔒 请先通关第 ${frontier} 关后再挑战第 ${sid} 关！`);
          return;
        }
        KD.Audio.playSfx('click');
        openStageDetailModal(sid);
      });
    });
  }

  function openStageDetailModal(stageId, selectedDeckMode) {
    const st = KD.Campaign.getStage(stageId);
    if (!st) return;
    const DATA = KD.DATA;
    const { esc, safeAsset } = DATA;
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;

    const prog = KD.Profile.getCampaignProgress();
    const prevStars = Number((prog.stars || {})[st.id]) || 0;
    const isFirstClear = prevStars === 0;
    const enemyChar = DATA.CHARACTERS[st.enemyCharId] || DATA.CHARACTERS.boy_tech;
    const trait = st.trait;
    const deckMode = selectedDeckMode || 'custom';
    const previewDeckIds = deckMode === 'custom'
      ? KD.Profile.getActiveDeckIds()
      : DATA.buildFactionDeck(deckMode).map((c) => c.card_id);
    const evalInfo = KD.Campaign.evaluateDeckForStage(previewDeckIds, st);
    const packReward = st.firstClearPackId ? DATA.CARD_PACKS.find((p) => p.id === st.firstClearPackId) : null;

    const deckChoices = [
      { id: 'custom', label: '🎴 我的 15 张卡组' },
      { id: 'Math', label: '📐 数学克制流' },
      { id: 'Chinese', label: '📜 语文意境流' },
      { id: 'English', label: '🌍 英语单元流' },
      { id: 'Combo', label: '⚡ 20s 连击流' }
    ].map((opt) => {
      const isRec = trait.recommendDeck && opt.id === trait.recommendDeck;
      return `
        <button type="button" class="opt-pill ${deckMode === opt.id ? 'active' : ''}" data-cstage-deck="${opt.id}">
          ${esc(opt.label)}${isRec ? ' ⭐推荐' : ''}
        </button>
      `;
    }).join('');

    modalRoot.classList.remove('hidden');
    modalRoot.innerHTML = `
      <div class="modal-card cmap-stage-modal">
        <div class="modal-title" style="margin-bottom:8px;">
          <span>${st.isBoss ? '👑 ' : '🚩 '}第 ${st.id} 关 · ${esc(st.chapterName)}（${st.localNum}/25）</span>
          <button type="button" class="secondary-btn" id="btn-cstage-close" style="padding:5px 12px;">关闭</button>
        </div>

        <div class="cstage-enemy-card">
          <img class="cstage-enemy-ava" src="${safeAsset(enemyChar.avatar)}" alt="${esc(st.enemyName)}" />
          <div style="flex:1;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:17px;color:#2b2118;">${esc(st.enemyName)}</strong>
              <span class="grade-tag" style="color:#8c2a1e;">❤️ 生命 ${st.enemyHp}</span>
              <span class="grade-tag" style="color:#2b598a;">${esc(DATA.GRADES[st.grade]?.name || '')}</span>
              ${prevStars > 0 ? `<span class="grade-tag" style="color:#b87614;">已获 ${'★'.repeat(prevStars)}${'☆'.repeat(3 - prevStars)}</span>` : ''}
            </div>
            <div class="cstage-trait-box" style="border-color:${trait.color};background:${trait.bg};color:${trait.color};">
              <strong>${trait.icon} 关卡对手特质：${esc(trait.name)}</strong>
              <div>${esc(trait.desc)}</div>
            </div>
          </div>
        </div>

        <div class="cstage-deck-box">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
            <strong style="font-size:13px;color:#2b2118;">🎴 选择本关出战卡组（我方满血 ${DATA.DEFAULT_MAX_HP}/${DATA.DEFAULT_MAX_HP} 出战）</strong>
            <button type="button" class="mini-btn info" id="btn-cstage-edit-deck">编辑我的卡组</button>
          </div>
          <div class="pill-group">${deckChoices}</div>
          ${evalInfo.warning ? `<div class="cstage-alert warn">⚠️ ${esc(evalInfo.warning)}</div>` : ''}
          ${evalInfo.praise ? `<div class="cstage-alert ok">${esc(evalInfo.praise)}</div>` : ''}
        </div>

        <div class="cstage-reward-row">
          <div>
            <strong>🎁 过关奖励：</strong>
            ${isFirstClear
              ? `首通 +${st.firstClearCoins} 💰${packReward ? ` + 免费赠 1 包【${esc(packReward.name)}】` : ''}`
              : `重复挑战 +${st.repeatCoins} 💰`}
            ${!KD.Profile.isTeacher()
              ? ((KD.Auth && KD.Auth.hasCsStageRewarded && KD.Auth.hasCsStageRewarded(st.id))
                ? ' <span class="cstage-cs-tag is-done">✅ CS武器库 +200积分已发</span>'
                : ' <span class="cstage-cs-tag">🎁 +200 CS武器库积分（武器库可领）</span>')
              : ''}
          </div>
          <span style="color:#236b32;font-weight:900;">❤️ 过关后自动回复满血！</span>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;flex-wrap:wrap;">
          <button type="button" class="secondary-btn" id="btn-cstage-cancel">再想想</button>
          <button type="button" class="primary-btn" id="btn-cstage-fight" style="padding:10px 24px;font-size:15px;">
            ⚔️ 满血出战第 ${st.id} 关
          </button>
        </div>
      </div>
    `;

    document.getElementById('btn-cstage-close')?.addEventListener('click', () => modalRoot.classList.add('hidden'));
    document.getElementById('btn-cstage-cancel')?.addEventListener('click', () => modalRoot.classList.add('hidden'));
    document.getElementById('btn-cstage-edit-deck')?.addEventListener('click', () => {
      KD.Audio.playSfx('click');
      KD.UI.openDeckBuilderModal(() => {
        render();
        openStageDetailModal(stageId, 'custom');
      });
    });
    modalRoot.querySelectorAll('[data-cstage-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        KD.Audio.playSfx('click');
        openStageDetailModal(stageId, btn.dataset.cstageDeck);
      });
    });
    document.getElementById('btn-cstage-fight')?.addEventListener('click', () => {
      modalRoot.classList.add('hidden');
      startStageBattle(stageId, deckMode);
    });
  }

  function startStageBattle(stageId, deckMode) {
    const st = KD.Campaign.getStage(stageId);
    if (!st) return;
    KD.Audio.unlock();
    KD.Audio.playSfx('cardCast');
    KD.Audio.startBgm();
    activeChapterId = st.chapterId;

    const authUser = (KD.Auth && KD.Auth.getUser()) || (KD.ChatBridge && KD.ChatBridge.getUser());
    const redName = (authUser && (authUser.username || authUser.name)) || '挑战学员';
    const redChar = (KD.UI && KD.UI.getSetupCharId) ? KD.UI.getSetupCharId() : 'boy_mage';
    const useCustom = !deckMode || deckMode === 'custom';
    const customDeckIds = useCustom ? KD.Profile.getActiveDeckIds() : null;
    const subjectFocus = useCustom ? 'All' : deckMode;

    KD.Engine.startMatch({
      mode: 'campaign',
      campaignStageId: st.id,
      campaignStage: st,
      aiPresetObj: st.aiPreset,
      subjectFocus,
      p0: { name: redName, charId: redChar, customDeckIds, maxHp: KD.DATA.DEFAULT_MAX_HP },
      p1: { name: st.enemyName, charId: st.enemyCharId, maxHp: st.enemyHp }
    });
  }

  KD.CampaignUI = {
    open,
    render,
    openStageDetailModal,
    startStageBattle,
    getActiveChapterId: () => activeChapterId
  };
})();
