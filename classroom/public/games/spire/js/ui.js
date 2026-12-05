/* ============================================================================
   深渊尖塔 (Spire of the Abyss) — Complete Gothic UI Renderer & Controller
   ============================================================================ */
(function () {
  const DATA = window.Spire.DATA;
  const MapGen = window.Spire.MapGen;
  const Audio = window.Spire.Audio;
  const VFX = window.Spire.VFX;
  const Engine = window.Spire.Engine;

  const $app = document.getElementById('app');
  const $hud = document.getElementById('hud');
  const $root = document.getElementById('screen-root');
  const $popups = document.getElementById('popup-layer');
  const $banner = document.getElementById('banner-layer');
  const $modal = document.getElementById('modal-root');
  const $tooltip = document.getElementById('tooltip');
  const $toasts = document.getElementById('toast-layer');
  const $canvas = document.getElementById('vfx-canvas');

  // Local UI interaction state
  let selectedCardUid = null;
  let draggingCardUid = null;
  let dragOrigin = null; // { x, y }
  let activePotionSlot = null;
  let hoveredEnemyUid = null;
  let bannerTimer = null;
  let cleanupMapPan = null;

  // ================= INIT =================
  function init() {
    VFX.init($canvas);

    Engine.on('stateChanged', render);
    Engine.on('popup', onPopup);
    Engine.on('vfx', onVfx);
    Engine.on('hit', onHit);
    Engine.on('heroLunge', onHeroLunge);
    Engine.on('enemyAct', onEnemyAct);
    Engine.on('relicPulse', onRelicPulse);
    Engine.on('turnBanner', d => showBanner(d.text, d.sub));
    Engine.on('actBanner', d => showBanner(d.title, d.sub));
    Engine.on('toast', showToast);

    // Global mouse listeners for targeting arrow & tooltips
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onRightClick);
    window.addEventListener('keydown', onKeyDown);

    // Unlock Web Audio cleanly on first user interaction so BGM starts right away!
    const unlockAudio = () => {
      Audio.startAmbient();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);

    renderTitleScreen();
  }

  // ================= HELPERS =================
  function getUnitCenter(target) {
    let el = null;
    if (target === 'player') {
      el = document.querySelector('.hero-unit .unit-sprite-box');
    } else {
      el = document.querySelector(`.enemy-unit[data-uid="${target}"] .unit-sprite-box`);
    }
    if (!el) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.45 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.48 };
  }

  function showBanner(title, sub) {
    clearTimeout(bannerTimer);
    $banner.innerHTML = `<div class="banner-title">${title}</div>${sub ? `<div class="banner-sub">${sub}</div>` : ''}`;
    $banner.classList.remove('hidden');
    // Restart animation cleanly
    $banner.style.animation = 'none';
    void $banner.offsetWidth;
    $banner.style.animation = '';
    bannerTimer = setTimeout(() => $banner.classList.add('hidden'), 1450);
  }

  function showToast(msg) {
    const div = document.createElement('div');
    div.className = 'toast-msg';
    div.textContent = msg;
    $toasts.appendChild(div);
    setTimeout(() => div.remove(), 2650);
  }

  function showTooltip(title, body, x, y) {
    $tooltip.innerHTML = `<div class="tooltip-title">${title}</div><div>${body}</div>`;
    $tooltip.classList.remove('hidden');
    positionTooltip(x, y);
  }

  function positionTooltip(x, y) {
    if ($tooltip.classList.contains('hidden')) return;
    const pad = 16;
    const tw = $tooltip.offsetWidth || 240;
    const th = $tooltip.offsetHeight || 80;
    let lx = x + pad;
    let ly = y + pad;
    if (lx + tw > window.innerWidth - 10) lx = x - tw - pad;
    if (ly + th > window.innerHeight - 10) ly = y - th - pad;
    $tooltip.style.left = Math.max(8, lx) + 'px';
    $tooltip.style.top = Math.max(8, ly) + 'px';
  }

  function hideTooltip() {
    $tooltip.classList.add('hidden');
  }

  function attachTooltip(el, title, body) {
    el.addEventListener('mouseenter', e => showTooltip(title, body, e.clientX, e.clientY));
    el.addEventListener('mousemove', e => positionTooltip(e.clientX, e.clientY));
    el.addEventListener('mouseleave', hideTooltip);
  }

  // ================= ENGINE VISUAL EVENT HANDLERS =================
  function onPopup(data) {
    const pos = getUnitCenter(data.target);
    const el = document.createElement('div');
    el.className = `float-popup ${data.kind || 'damage'} ${data.heavy ? 'heavy' : ''}`;
    el.textContent = data.text;
    const jitterX = (Math.random() - 0.5) * 44;
    const jitterY = (Math.random() - 0.5) * 26;
    el.style.left = (pos.x + jitterX) + 'px';
    el.style.top = (pos.y - 26 + jitterY) + 'px';
    $popups.appendChild(el);
    setTimeout(() => el.remove(), 1080);
  }

  function onVfx(data) {
    const state = Engine.getState();
    if (data.target === 'all_enemies' && state && state.combat) {
      state.combat.enemies.filter(e => !e.dead).forEach(e => {
        const pos = getUnitCenter(e.uid);
        VFX.playEffect(data.kind, pos.x, pos.y, 1.0);
      });
    } else {
      const pos = getUnitCenter(data.target);
      VFX.playEffect(data.kind, pos.x, pos.y, data.target === 'player' ? 1.0 : 1.08);
    }
  }

  function onHit(data) {
    const sel = data.target === 'player'
      ? '.hero-unit'
      : `.enemy-unit[data-uid="${data.target}"]`;
    const el = document.querySelector(sel);
    if (el) {
      el.classList.remove('hit-flash');
      void el.offsetWidth;
      el.classList.add('hit-flash');
      setTimeout(() => el.classList.remove('hit-flash'), 300);
    }
    const shakeCls = data.heavy ? 'shake-lg' : 'shake-sm';
    $app.classList.remove('shake-sm', 'shake-lg');
    void $app.offsetWidth;
    $app.classList.add(shakeCls);
    setTimeout(() => $app.classList.remove(shakeCls), 350);
  }

  function onHeroLunge() {
    const el = document.querySelector('.hero-unit');
    if (!el) return;
    el.classList.remove('lunge-right');
    void el.offsetWidth;
    el.classList.add('lunge-right');
    setTimeout(() => el.classList.remove('lunge-right'), 300);
  }

  function onEnemyAct(uid) {
    const el = document.querySelector(`.enemy-unit[data-uid="${uid}"]`);
    if (!el) return;
    el.classList.remove('lunge-left');
    void el.offsetWidth;
    el.classList.add('lunge-left');
    setTimeout(() => el.classList.remove('lunge-left'), 320);
  }

  function onRelicPulse(relicId) {
    const el = document.querySelector(`.relic-icon[data-relic="${relicId}"]`);
    if (!el) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  // ================= CARD RENDERER =================
  function formatCardDesc(card, inCombat, targetEnemy) {
    let raw = card.desc(card);
    if (raw.includes('!D!')) {
      const calc = inCombat ? Engine.calcCardDamage(card, targetEnemy) : { value: card.damage || 0, mod: 0 };
      const cls = calc.mod > 0 ? 'val-up' : (calc.mod < 0 ? 'val-down' : 'val-norm');
      raw = raw.replace(/!D!/g, `<span class="${cls}">${calc.value}</span>`);
    }
    if (raw.includes('!B!')) {
      const calc = inCombat ? Engine.calcCardBlock(card) : { value: card.block || 0, mod: 0 };
      const cls = calc.mod > 0 ? 'val-up' : (calc.mod < 0 ? 'val-down' : 'val-norm');
      raw = raw.replace(/!B!/g, `<span class="${cls}">${calc.value}</span>`);
    }
    return raw;
  }

  function typeLabel(t) {
    if (t === 'attack') return '攻击';
    if (t === 'skill') return '技能';
    if (t === 'power') return '能力';
    if (t === 'status') return '状态';
    if (t === 'curse') return '诅咒';
    return t;
  }

  function createCardElement(card, opts) {
    const o = opts || {};
    const div = document.createElement('div');
    const playable = o.inCombat ? Engine.canPlayCard(card) : true;
    div.className = 'card' +
      (card.upgraded ? ' upgraded' : '') +
      (o.inCombat ? (playable ? ' playable' : ' unplayable') : '') +
      (o.selected ? ' selected' : '');
    div.dataset.uid = card.uid;

    let costText = card.cost < 0 ? '✕' : String(card.cost);
    let costCls = 'card-cost';
    if (card.cost < 0) costCls += ' unplayable-cost';
    else if (card.cost === 0) costCls += ' zero-cost';
    else if (o.inCombat && !playable) costCls += ' no-energy';

    const descHtml = formatCardDesc(card, !!o.inCombat, o.targetEnemy || null);
    const plainDescLen = descHtml.replace(/<[^>]+>/g, '').length;
    const descLenCls = plainDescLen >= 28 ? ' is-xlong' : (plainDescLen >= 22 ? ' is-long' : '');

    div.innerHTML = `
      <div class="${costCls}">${costText}</div>
      <div class="card-inner">
        <div class="card-title">${card.name}</div>
        <div class="card-art-wrap"><img src="${card.art}" alt="${card.name}" draggable="false" decoding="async" /></div>
        <div class="card-type-pill ${card.type}">${typeLabel(card.type)}</div>
        <div class="card-desc${descLenCls}"><span>${descHtml}</span></div>
      </div>
      <img class="card-frame-overlay" src="${card.frame}" alt="" draggable="false" />
      ${o.keyHint ? `<div class="card-key-hint">${o.keyHint}</div>` : ''}
    `;

    return div;
  }

  // ================= GLOBAL TARGETING & KEYBOARD =================
  function clearTargeting() {
    selectedCardUid = null;
    draggingCardUid = null;
    dragOrigin = null;
    activePotionSlot = null;
    hoveredEnemyUid = null;
    VFX.setTargetArrow(null);
    document.querySelectorAll('.enemy-unit').forEach(el => el.classList.remove('targetable', 'target-hover'));
    document.querySelectorAll('.hand-zone .card').forEach(el => el.classList.remove('selected'));
    document.querySelectorAll('.potion-slot').forEach(el => el.classList.remove('active-potion'));
  }

  function findEnemyAtPoint(x, y) {
    let bestUid = null;
    let bestDist = Infinity;
    const pad = 24;
    const enemyEls = document.querySelectorAll('.enemy-unit:not(.dead)');
    enemyEls.forEach(el => {
      const r = el.getBoundingClientRect();
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const d = Math.hypot(x - cx, y - cy);
        if (d < bestDist) {
          bestDist = d;
          bestUid = el.dataset.uid;
        }
      }
    });
    return bestUid;
  }

  function onMouseMove(e) {
    const state = Engine.getState();
    if (!state || state.screen !== 'combat' || !state.combat) return;

    const isTargeting = (draggingCardUid || selectedCardUid || activePotionSlot !== null);
    if (!isTargeting) return;

    // Detect hovered enemy under pointer (nearest center if padded hitboxes overlap)
    const foundEnemy = findEnemyAtPoint(e.clientX, e.clientY);
    document.querySelectorAll('.enemy-unit:not(.dead)').forEach(el => {
      el.classList.toggle('target-hover', !!foundEnemy && el.dataset.uid === foundEnemy);
    });

    if (hoveredEnemyUid !== foundEnemy) {
      hoveredEnemyUid = foundEnemy;
      // Dynamically refresh selected card's live damage preview against hovered enemy!
      const activeUid = draggingCardUid || selectedCardUid;
      if (activeUid) {
        const card = state.combat.hand.find(c => c.uid === activeUid);
        const cardEl = document.querySelector(`.hand-zone .card[data-uid="${activeUid}"] .card-desc span`);
        if (card && cardEl) {
          const en = state.combat.enemies.find(x => x.uid === foundEnemy);
          cardEl.innerHTML = formatCardDesc(card, true, en);
        }
      }
    }

    if (dragOrigin) {
      let valid = !!foundEnemy;
      if (draggingCardUid || selectedCardUid) {
        const card = state.combat.hand.find(c => c.uid === (draggingCardUid || selectedCardUid));
        if (card && card.target !== 'enemy') {
          valid = e.clientY < window.innerHeight - 235;
        }
      }
      VFX.setTargetArrow({
        x1: dragOrigin.x,
        y1: dragOrigin.y,
        x2: e.clientX,
        y2: e.clientY,
        valid
      });
    }
  }

  function onMouseUp(e) {
    if (!draggingCardUid) return;
    const state = Engine.getState();
    const uid = draggingCardUid;
    draggingCardUid = null;

    if (!state || state.screen !== 'combat' || !state.combat) {
      clearTargeting();
      return;
    }

    const card = state.combat.hand.find(c => c.uid === uid);
    if (!card) { clearTargeting(); return; }

    const movedDist = dragOrigin ? Math.hypot(e.clientX - dragOrigin.x, e.clientY - dragOrigin.y) : 0;

    // Case 1: Dragged card onto target / battlefield!
    if (movedDist > 42) {
      if (card.target === 'enemy') {
        const targetUid = findEnemyAtPoint(e.clientX, e.clientY) || hoveredEnemyUid;
        if (targetUid) {
          clearTargeting();
          Engine.playCard(uid, targetUid);
          return;
        }
        // Single alive enemy convenience: releasing high in battlefield hits it!
        const alive = state.combat.enemies.filter(x => !x.dead);
        if (alive.length === 1 && e.clientY < window.innerHeight - 245) {
          clearTargeting();
          Engine.playCard(uid, alive[0].uid);
          return;
        }
        clearTargeting();
        return;
      } else {
        // Self / AoE card: releasing in battlefield casts immediately!
        if (e.clientY < window.innerHeight - 220) {
          clearTargeting();
          Engine.playCard(uid, null);
          return;
        }
        clearTargeting();
        return;
      }
    }

    // Case 2: Simple Click!
    if (card.target !== 'enemy') {
      // Self / AoE plays immediately on click!
      clearTargeting();
      Engine.playCard(uid, null);
      return;
    }

    // Enemy-targeted card click: if only 1 alive enemy, clicking plays immediately; otherwise enter click-targeting mode!
    const alive = state.combat.enemies.filter(x => !x.dead);
    if (alive.length === 1) {
      clearTargeting();
      Engine.playCard(uid, alive[0].uid);
      return;
    }

    // Enter sticky targeting mode (click an enemy next!)
    selectedCardUid = uid;
    document.querySelectorAll('.enemy-unit:not(.dead)').forEach(el => el.classList.add('targetable'));
    const cardEl = document.querySelector(`.hand-zone .card[data-uid="${uid}"]`);
    if (cardEl) cardEl.classList.add('selected');
  }

  function onRightClick(e) {
    if (selectedCardUid || draggingCardUid || activePotionSlot !== null) {
      e.preventDefault();
      clearTargeting();
    }
  }

  function onKeyDown(e) {
    const state = Engine.getState();
    if (!state || state.screen !== 'combat' || !state.combat) return;
    if (!$modal.classList.contains('hidden')) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    if (e.key === 'Escape') {
      clearTargeting();
      return;
    }
    if ((e.key === 'e' || e.key === 'E' || e.code === 'Space') && state.combat.phase === 'player' && !state.combat.busy) {
      e.preventDefault();
      clearTargeting();
      Engine.endPlayerTurn();
      return;
    }
    const num = parseInt(e.key, 10);
    if (num >= 1 && num <= 9 && state.combat.phase === 'player' && !state.combat.busy) {
      const card = state.combat.hand[num - 1];
      if (!card || !Engine.canPlayCard(card)) return;
      const alive = state.combat.enemies.filter(x => !x.dead);
      if (card.target !== 'enemy' || alive.length === 1) {
        clearTargeting();
        Engine.playCard(card.uid, alive[0] ? alive[0].uid : null);
      } else {
        clearTargeting();
        selectedCardUid = card.uid;
        const cardEl = document.querySelector(`.hand-zone .card[data-uid="${card.uid}"]`);
        if (cardEl) {
          cardEl.classList.add('selected');
          const r = cardEl.getBoundingClientRect();
          dragOrigin = { x: r.left + r.width / 2, y: r.top + r.height * 0.3 };
        }
        document.querySelectorAll('.enemy-unit:not(.dead)').forEach(el => el.classList.add('targetable'));
      }
    }
  }

  // ================= MAIN RENDER ROUTER =================
  function render(state) {
    if (cleanupMapPan) { cleanupMapPan(); cleanupMapPan = null; }
    clearTargeting();
    hideTooltip();
    if (!state) {
      renderTitleScreen();
      return;
    }

    if (state.screen === 'title') {
      $hud.classList.add('hidden');
      VFX.setTheme('title');
      renderTitleScreen();
      return;
    }

    // Sync adaptive BGM track BEFORE rendering HUD so track tooltip stays exact!
    if (state.screen === 'map') {
      Audio.setTrack('explore');
    } else if (state.screen === 'combat') {
      Audio.setTrack(state.combat && state.combat.nodeType === 'boss' ? 'boss' : 'combat');
    } else if (state.screen === 'reward' || state.screen === 'rest' || state.screen === 'shop' || state.screen === 'event') {
      Audio.setTrack('camp');
    } else if (state.screen === 'victory' || state.screen === 'gameover') {
      Audio.setTrack(null);
    }

    renderHUD(state);
    $hud.classList.remove('hidden');

    if (state.screen === 'map') {
      VFX.setTheme(state.act === 2 ? 'sanctum' : 'dungeon');
      renderMapScreen(state);
    } else if (state.screen === 'combat') {
      VFX.setTheme((state.act === 2 || state.combat.nodeType === 'boss') ? 'sanctum' : 'dungeon');
      renderCombatScreen(state);
    } else if (state.screen === 'reward') {
      renderRewardScreen(state);
    } else if (state.screen === 'rest') {
      renderRestScreen(state);
    } else if (state.screen === 'shop') {
      renderShopScreen(state);
    } else if (state.screen === 'event') {
      renderEventScreen(state);
    } else if (state.screen === 'victory' || state.screen === 'gameover') {
      renderEndScreen(state);
    }
  }

  // ================= TOP HUD =================
  function renderHUD(state) {
    const perAct = (state.map && state.map.rows) ? state.map.rows.length : 12;
    const totalFloors = perAct * 2;
    $hud.innerHTML = `
      <div class="hud-group">
        <div class="hud-hero-badge">
          <img src="${state.hero.sprite}" alt="${state.hero.name}" />
          <div>
            <div class="hud-hero-name" style="color:${state.hero.color}">${state.hero.name}</div>
          </div>
        </div>
        <div class="hud-stat hp">♥ ${state.hp} / ${state.maxHp}</div>
        <div class="hud-stat gold">✦ ${state.gold} 金币</div>
        <div class="hud-stat floor">第 ${state.act} 幕 · ${state.floor} / ${totalFloors} 层</div>
      </div>

      <div class="hud-group">
        <div class="hud-potions" id="hud-potions"></div>
        <div class="hud-relics" id="hud-relics"></div>
      </div>

      <div class="hud-group">
        <button class="hud-btn" id="btn-view-deck">🎴 牌组 (${state.deck.length})</button>
        <button class="hud-btn" id="btn-perf">${VFX.isPerfMode() ? '⚡流畅' : '✨画质'}</button>
        <button class="hud-btn" id="btn-help">?</button>
        <button class="hud-btn" id="btn-bgm">${Audio.isBgmMuted() ? '🎵✕' : '🎵'}</button>
        <button class="hud-btn" id="btn-sfx">${Audio.isSfxMuted() ? '🔇' : '🔊'}</button>
        <button class="hud-btn" id="btn-title">返回标题</button>
      </div>
    `;

    // Render 3 Potion Slots
    const $pots = document.getElementById('hud-potions');
    state.potions.forEach((potId, idx) => {
      const slot = document.createElement('div');
      slot.className = 'potion-slot' + (potId ? ' filled' : '');
      if (potId) {
        const pot = DATA.POTIONS[potId];
        slot.innerHTML = `<img src="${pot.icon}" alt="${pot.name}" />`;
        attachTooltip(slot, pot.name, pot.desc + (state.screen === 'combat' ? '<br><em style="color:#f5b942">点击使用</em>' : (potId === 'heal_potion' ? '<br><em style="color:#4cd137">点击饮用</em>' : '<br><em style="color:#999">仅限战斗中使用</em>')));
        slot.addEventListener('click', e => {
          e.stopPropagation();
          if (pot.target === 'enemy') {
            if (state.screen !== 'combat' || !state.combat || state.combat.phase !== 'player') {
              showToast('攻击类药水仅可在战斗回合中使用！');
              return;
            }
            const alive = state.combat.enemies.filter(x => !x.dead);
            if (alive.length === 1) {
              Engine.usePotion(idx, alive[0].uid);
            } else {
              clearTargeting();
              activePotionSlot = idx;
              slot.classList.add('active-potion');
              const r = slot.getBoundingClientRect();
              dragOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              document.querySelectorAll('.enemy-unit:not(.dead)').forEach(el => el.classList.add('targetable'));
              showToast(`请选择「${pot.name}」的施放目标`);
            }
          } else {
            if (!Engine.usePotion(idx, null)) {
              showToast('该药水需在战斗中使用！');
            }
          }
        });
      } else {
        attachTooltip(slot, '空药水栏', '击败怪物或在黑市商店可获得强力药水。');
      }
      $pots.appendChild(slot);
    });

    // Render Relics Bar
    const $relics = document.getElementById('hud-relics');
    state.relics.forEach(rid => {
      const rel = DATA.RELICS[rid];
      if (!rel) return;
      const div = document.createElement('div');
      div.className = 'relic-icon';
      div.dataset.relic = rid;
      div.innerHTML = `<img src="${rel.icon}" alt="${rel.name}" />`;
      attachTooltip(div, `【遗物】${rel.name}`, rel.desc);
      $relics.appendChild(div);
    });

    document.getElementById('btn-view-deck').onclick = () => openCardGridModal('完整牌组', state.deck);
    const perfBtn = document.getElementById('btn-perf');
    attachTooltip(perfBtn, '性能 / 流畅模式', '低配电脑或网页课堂环境可切换为「⚡流畅」模式，关闭环境粒子与待机动画，极大降低 CPU/GPU 占用。');
    perfBtn.onclick = () => {
      const on = VFX.setPerfMode(!VFX.isPerfMode());
      perfBtn.textContent = on ? '⚡流畅' : '✨画质';
    };
    document.getElementById('btn-help').onclick = openHelpModal;
    const bgmBtn = document.getElementById('btn-bgm');
    const sfxBtn = document.getElementById('btn-sfx');
    const trackNames = { explore: '灰烬圣咏（探索）', combat: '尖塔交锋（战斗）', boss: '终焉挽歌（首领战）', camp: '余烬低语（营地）' };
    attachTooltip(bgmBtn, '背景音乐 (BGM)', `当前曲目：${trackNames[Audio.getTrack()] || '待机'}<br>点击开关背景音乐。`);
    attachTooltip(sfxBtn, '战斗打击音效 (SFX)', '点击开关打击与界面音效。');
    bgmBtn.onclick = () => {
      Audio.toggleBgm();
      bgmBtn.textContent = Audio.isBgmMuted() ? '🎵✕' : '🎵';
    };
    sfxBtn.onclick = () => {
      Audio.toggleSfx();
      sfxBtn.textContent = Audio.isSfxMuted() ? '🔇' : '🔊';
    };
    document.getElementById('btn-title').onclick = () => {
      Audio.play('click');
      $hud.classList.add('hidden');
      renderTitleScreen();
    };
  }

  // ================= TITLE & HERO SELECT SCREEN =================
  function renderTitleScreen() {
    VFX.setTheme('title');
    if (Audio.getTrack()) Audio.setTrack('explore');
    $hud.classList.add('hidden');
    const stats = Engine.getStats();
    const hasSave = Engine.hasSavedRun();
    const heroList = ['warrior', 'hunter', 'warlock', 'paladin'].map(id => DATA.HEROES[id]);

    $root.innerHTML = `
      <div class="title-screen">
        <div class="title-content title-content-wide">
          <div>
            <div class="title-eyebrow">DARK FANTASY ROGUELIKE DECKBUILDER · 1~4 PLAYERS</div>
            <h1 class="title-main">深渊尖塔</h1>
            <p class="title-sub">
              单人独闯 24 层手绘高塔，或与最多 4 位好友联机合作讨伐首领、竞技场对决！
            </p>
          </div>

          <div class="title-actions-top">
            <button class="gothic-btn mp-launch-btn" id="btn-open-mp">🌐 四人联机大厅（合作 / VS对战）</button>
            ${hasSave ? `<button class="gothic-btn emerald" id="btn-continue">▶ 继续单人远征</button>` : ''}
            <button class="gothic-btn secondary" id="btn-title-help">📖 玩法指南</button>
            <button class="gothic-btn secondary" id="btn-title-bgm">${Audio.isBgmMuted() ? '🎵 BGM：关' : '🎵 BGM：开'}</button>
          </div>

          <div class="hero-select-grid hero-grid-4">
            ${heroList.map(h => {
              const rel = DATA.RELICS[h.starterRelic];
              return `
                <div class="hero-card ${h.id}" data-pick-hero="${h.id}">
                  <img class="hero-card-sprite" src="${h.sprite}" alt="${h.name}" />
                  <div class="hero-card-info">
                    <div class="hero-card-role">${h.title}</div>
                    <div class="hero-card-name" style="display:flex;align-items:center;gap:8px;">
                      <img src="${h.avatar}" alt="" class="hero-mini-avatar" />
                      <span>${h.name}</span>
                    </div>
                    <div class="hero-card-sub">${h.subtitle}</div>
                    <div class="hero-card-stats">
                      <span style="color:#ff6b6b">♥ ${h.maxHp} 生命</span>
                      <span style="color:#f5b942">⚡ ${h.energy} 能量</span>
                    </div>
                    <div class="hero-card-relic">
                      <img src="${rel.icon}" alt="${rel.name}" />
                      <div><strong>${rel.name}</strong>：${rel.desc}</div>
                    </div>
                    <div class="hero-tags">${h.tags.map(t => `<span class="hero-tag">${t}</span>`).join('')}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="title-footer">
          <div>历史战绩：远征 <strong>${stats.runs}</strong> 次 · 通关 <strong>${stats.wins}</strong> 次 · 最高抵达 <strong>第 ${stats.bestFloor} 层</strong></div>
          <div>单人：点击下方职业卡即刻启程 · 四人联机：点击上方「四人联机大厅」</div>
        </div>
      </div>
    `;

    document.querySelectorAll('[data-pick-hero]').forEach(card => {
      card.onclick = () => {
        const hid = card.dataset.pickHero;
        Audio.play(hid === 'hunter' || hid === 'warlock' ? 'shadow' : 'power');
        Audio.startAmbient();
        Engine.newRun(hid);
      };
    });
    document.getElementById('btn-open-mp').onclick = () => {
      Audio.play('power');
      Audio.startAmbient();
      if (window.Spire.MpUI) window.Spire.MpUI.openLobbyHub();
    };
    const contBtn = document.getElementById('btn-continue');
    if (contBtn) {
      contBtn.onclick = () => {
        Audio.play('click');
        Audio.startAmbient();
        Engine.loadRun();
      };
    }
    document.getElementById('btn-title-help').onclick = openHelpModal;
    const tBgm = document.getElementById('btn-title-bgm');
    if (tBgm) {
      tBgm.onclick = () => {
        Audio.toggleBgm();
        if (!Audio.isBgmMuted()) Audio.setTrack('explore');
        tBgm.textContent = Audio.isBgmMuted() ? '🎵 BGM：关' : '🎵 BGM：开';
      };
    }
  }

  // ================= HAND-DRAWN PARCHMENT SCROLL MAP SCREEN =================
  function renderMapScreen(state) {
    const map = state.map;
    const reachable = Engine.getReachableNodeIds();
    const bossEnemy = state.act === 1 ? DATA.ENEMIES.cursed_golem : DATA.ENEMIES.lich_boss;
    const bgUrl = state.act === 2 ? 'assets/bg/bg_boss_sanctum.jpg' : 'assets/bg/bg_dungeon.jpg';

    const rowCount = map.rows.length;
    const boardW = 780;
    const topHeaderH = 160;
    const bossExtraH = 128;
    const rowStep = 128;
    const bottomPad = 115;
    const boardH = topHeaderH + bossExtraH + Math.max(1, rowCount - 2) * rowStep + bottomPad;

    $root.innerHTML = `
      <div class="map-screen" style="background-image:url('${bgUrl}')">
        <div class="map-scroll-viewport" id="map-viewport">
          <div class="map-scroll-assembly">
            <img class="map-roller top" src="assets/map/map_roller.png" alt="" draggable="false" />

            <div class="map-board" id="map-board" style="height:${boardH}px;">
              <div class="map-scroll-header">
                <div class="map-scroll-act">${map.title}</div>
                <div class="map-scroll-sub">${map.subtitle || (state.act === 1 ? 'ACT I · THE GOTHIC CRYPT' : 'ACT II · THE BLOOD SANCTUM')}</div>
                <div class="map-scroll-divider"></div>
              </div>
              <svg class="map-svg" id="map-svg" viewBox="0 0 ${boardW} ${boardH}" preserveAspectRatio="none"></svg>
            </div>

            <img class="map-roller bottom" src="assets/map/map_roller.png" alt="" draggable="false" />
          </div>
        </div>

        <!-- Compact unobtrusive floating controls in bottom-right -->
        <div class="map-float-controls">
          <div class="map-legend-popover hidden" id="map-legend-pop">
            ${['combat', 'elite', 'rest', 'shop', 'chest', 'event', 'altar', 'boss'].map(k => {
              const m = MapGen.NODE_META[k];
              return `<div class="map-legend-item"><img src="${m.icon}" alt="${m.label}" /><span>${m.label}</span></div>`;
            }).join('')}
          </div>
          <div class="map-float-btn-row">
            <button class="map-float-btn" id="btn-scroll-boss">▲ 眺望首领</button>
            <button class="map-float-btn" id="btn-scroll-cur">▼ 当前位置</button>
            <button class="map-float-btn" id="btn-toggle-legend">🗺 图例</button>
          </div>
        </div>
      </div>
    `;

    const viewport = document.getElementById('map-viewport');
    const board = document.getElementById('map-board');
    const svg = document.getElementById('map-svg');

    // Compute organic node coordinates (Row 0 at bottom, Boss Row at top below header!)
    const posById = {};
    const rowYs = [];
    for (let r = 0; r < rowCount; r++) {
      let y;
      if (r === rowCount - 1) {
        y = topHeaderH + 58; // Boss Crest sits proudly right beneath the Act title!
      } else {
        // Ascending bottom-to-top from (boardH - bottomPad) up to (topHeaderH + bossExtraH + 34)
        const normalRows = rowCount - 1;
        const bottomY = boardH - bottomPad;
        const topNormalY = topHeaderH + bossExtraH + 50;
        const t = normalRows <= 1 ? 0 : r / (normalRows - 1);
        y = bottomY - t * (bottomY - topNormalY);
      }
      rowYs.push(y);

      // Subtle hand-inked floor marker along left parchment margin
      const tick = document.createElement('div');
      tick.className = 'map-floor-tick';
      tick.style.top = (y / boardH * 100) + '%';
      tick.textContent = (r === rowCount - 1) ? 'BOSS' : `${map.rows[r][0].floor}F`;
      board.appendChild(tick);

      map.rows[r].forEach(node => {
        posById[node.id] = {
          x: (node.xPct / 100) * boardW,
          y: y + (node.yJitter || 0)
        };
      });
    }

    // Draw organic hand-inked curved Bezier trails!
    let svgHtml = '';
    map.rows.forEach((row, rIdx) => {
      row.forEach((node, cIdx) => {
        const p1 = posById[node.id];
        node.next.forEach((nid, eIdx) => {
          const p2 = posById[nid];
          const isReachableEdge = (node.id === state.currentNodeId && reachable.has(nid));
          const isTraversed = node.visited && findVisited(map, nid);

          // Deterministic gentle hand-drawn curve bend
          const bendSign = ((rIdx + cIdx + eIdx) % 2 === 0) ? 1 : -1;
          const mx = (p1.x + p2.x) * 0.5 + bendSign * (14 + ((rIdx * 7 + cIdx * 5) % 14));
          const my = (p1.y + p2.y) * 0.5;
          const d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;

          if (isReachableEdge) {
            svgHtml += `<path d="${d}" fill="none" stroke="rgba(245, 185, 66, 0.55)" stroke-width="8" stroke-linecap="round" />`;
            svgHtml += `<path d="${d}" fill="none" stroke="#b91c1c" stroke-width="3.6" stroke-dasharray="9 7" stroke-linecap="round" />`;
          } else if (isTraversed) {
            svgHtml += `<path d="${d}" fill="none" stroke="#8a1c14" stroke-width="4.2" stroke-linecap="round" opacity="0.92" />`;
          } else {
            svgHtml += `<path d="${d}" fill="none" stroke="#3b2615" stroke-width="2.6" stroke-dasharray="7 8" stroke-linecap="round" opacity="0.62" />`;
          }
        });
      });
    });
    svg.innerHTML = svgHtml;

    // Render hand-drawn nodes directly on the parchment!
    let focusY = rowYs[0];
    map.rows.forEach(row => {
      row.forEach(node => {
        const meta = MapGen.NODE_META[node.type];
        const pos = posById[node.id];
        const isReach = reachable.has(node.id);
        const isCur = node.id === state.currentNodeId;
        if (isReach) focusY = Math.min(focusY, pos.y);
        if (isCur) focusY = pos.y;

        const el = document.createElement('div');
        el.className = 'map-node' +
          (node.type === 'boss' ? ' boss-node' : '') +
          (isReach ? ' reachable' : '') +
          (node.visited ? ' visited' : '') +
          (isCur ? ' current' : '') +
          (!isReach && !node.visited ? ' locked' : '');
        el.style.left = (pos.x / boardW * 100) + '%';
        el.style.top = (pos.y / boardH * 100) + '%';

        const labelText = node.type === 'boss' ? `${map.bossName} (♥${bossEnemy.hpMax})` : meta.label;
        el.innerHTML = `
          <img src="${meta.icon}" alt="${meta.label}" draggable="false" />
          <div class="map-node-label">${labelText}</div>
        `;
        attachTooltip(el, `第 ${node.floor} 层 · ${node.type === 'boss' ? map.bossName : meta.label}`, meta.desc + (isReach ? '<br><strong style="color:#f5b942">▶ 点击启程</strong>' : ''));
        if (isReach) {
          el.addEventListener('click', e => {
            if (viewport.dataset.dragMoved === '1') return;
            e.stopPropagation();
            Engine.enterNode(node.id);
          });
        }
        board.appendChild(el);
      });
    });

    // Helper: scroll viewport to active floor (offset by top roller height)
    const scrollToActive = (instant) => {
      const targetTop = Math.max(0, focusY + 120 - viewport.clientHeight * 0.56);
      if (instant) viewport.scrollTop = targetTop;
      else viewport.scrollTo({ top: targetTop, behavior: 'smooth' });
    };

    // Auto-position scroll straight to your current floor on open!
    scrollToActive(true);
    requestAnimationFrame(() => scrollToActive(true));

    // Smooth click-and-drag scroll panning like unrolling a real map!
    let isDown = false, startY = 0, startScrollTop = 0;
    viewport.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      isDown = true;
      startY = e.clientY;
      startScrollTop = viewport.scrollTop;
      viewport.dataset.dragMoved = '0';
      viewport.classList.add('dragging');
    });
    const onPanMove = e => {
      if (!isDown) return;
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 6) viewport.dataset.dragMoved = '1';
      viewport.scrollTop = startScrollTop - dy;
    };
    const onPanUp = () => {
      if (!isDown) return;
      isDown = false;
      viewport.classList.remove('dragging');
      setTimeout(() => { if (viewport) viewport.dataset.dragMoved = '0'; }, 40);
    };
    window.addEventListener('mousemove', onPanMove);
    window.addEventListener('mouseup', onPanUp);
    cleanupMapPan = () => {
      window.removeEventListener('mousemove', onPanMove);
      window.removeEventListener('mouseup', onPanUp);
    };

    // Floating quick buttons
    document.getElementById('btn-scroll-boss').onclick = () => viewport.scrollTo({ top: 0, behavior: 'smooth' });
    document.getElementById('btn-scroll-cur').onclick = () => scrollToActive(false);
    document.getElementById('btn-toggle-legend').onclick = () => {
      document.getElementById('map-legend-pop').classList.toggle('hidden');
    };
  }

  function findVisited(map, nid) {
    for (const r of map.rows) {
      for (const n of r) if (n.id === nid) return n.visited;
    }
    return false;
  }

  // ================= COMBAT SCREEN =================
  function buildStatusChips(statusObj) {
    const chips = [];
    if (statusObj.strength) {
      chips.push({ icon: 'assets/ui/icon_strength.png', val: statusObj.strength, cls: 'buff', title: '力量', desc: `所有攻击牌与攻击意图伤害 +${statusObj.strength}。` });
    }
    if (statusObj.dexterity) {
      chips.push({ icon: 'assets/ui/icon_dexterity.png', val: statusObj.dexterity, cls: 'buff', title: '敏捷', desc: `所有卡牌提供的格挡 +${statusObj.dexterity}。` });
    }
    if (statusObj.vulnerable) {
      chips.push({ icon: 'assets/ui/icon_vulnerable.png', val: statusObj.vulnerable, cls: 'debuff', title: '易伤', desc: `受到的攻击伤害提高 50%（剩余 ${statusObj.vulnerable} 回合）。` });
    }
    if (statusObj.weak) {
      chips.push({ icon: 'assets/ui/icon_weak.png', val: statusObj.weak, cls: 'debuff', title: '虚弱', desc: `造成的攻击伤害降低 25%（剩余 ${statusObj.weak} 回合）。` });
    }
    if (statusObj.poison) {
      chips.push({ icon: 'assets/ui/icon_poison.png', val: statusObj.poison, cls: 'poison', title: '中毒', desc: `敌人回合开始时无视格挡受到 ${statusObj.poison} 点剧毒伤害，随后层数 -1。` });
    }
    if (statusObj.flameBarrier) {
      chips.push({ icon: 'assets/potions/fire_potion.png', val: statusObj.flameBarrier, cls: 'buff', title: '烈焰壁垒', desc: `本回合每次受到攻击时反弹 ${statusObj.flameBarrier} 点伤害。` });
    }
    if (statusObj.demonForm) {
      chips.push({ icon: 'assets/cards/demon_form.jpg', val: statusObj.demonForm, cls: 'buff', title: '恶魔形态', desc: `每回合开始获得 +${statusObj.demonForm} 点力量。` });
    }
    if (statusObj.noxiousFumes) {
      chips.push({ icon: 'assets/cards/noxious_fumes.jpg', val: statusObj.noxiousFumes, cls: 'poison', title: '剧毒瘴气', desc: `每回合开始给予所有敌人 ${statusObj.noxiousFumes} 层中毒。` });
    }
    if (statusObj.blur) {
      chips.push({ icon: 'assets/cards/shadow_step.jpg', val: statusObj.blur, cls: 'buff', title: '暗影护身', desc: `下回合开始时保留当前格挡！` });
    }
    return chips;
  }

  function renderIntentMeta(enemy) {
    const it = enemy.intent;
    if (!it) return null;
    if (it.damage) {
      const dmg = Engine.calcEnemyIntentDamage(enemy);
      const hits = it.hits || 1;
      const dmgTxt = hits > 1 ? `${dmg}×${hits}` : `${dmg}`;
      let extra = '';
      if (it.weak) extra += `并附加 ${it.weak} 层虚弱`;
      if (it.vulnerable) extra += `并附加 ${it.vulnerable} 层易伤`;
      if (it.addCard) extra += `并向弃牌堆塞入状态牌`;
      if (it.heal) extra += `并回复 ${it.heal} 生命`;
      return {
        cls: 'intent-attack',
        icon: 'assets/ui/icon_strength.png',
        text: dmgTxt,
        title: `意图：${it.name}`,
        desc: `准备发动攻击，造成 ${hits > 1 ? `${dmg} 点伤害 × ${hits} 次` : `${dmg} 点伤害`} ${extra}。`
      };
    }
    if (it.type === 'summon') {
      return {
        cls: 'intent-summon',
        icon: 'assets/map/node_event.png',
        text: '召唤',
        title: `意图：${it.name}`,
        desc: `准备召唤亡灵随从并获得 ${it.block || 0} 点格挡！`
      };
    }
    if (it.type === 'buff_block' || it.type === 'buff') {
      return {
        cls: 'intent-buff',
        icon: it.block ? 'assets/potions/block_potion.png' : 'assets/ui/icon_energy.png',
        text: it.block ? `强化·盾` : `强化`,
        title: `意图：${it.name}`,
        desc: `准备强化自身${it.strength ? `（+${it.strength} 力量）` : ''}${it.block ? ` 并获得 ${it.block} 格挡` : ''}${it.vulnerable ? ` 并施加易伤` : ''}。`
      };
    }
    return {
      cls: 'intent-debuff',
      icon: 'assets/ui/icon_vulnerable.png',
      text: '诅咒',
      title: `意图：${it.name}`,
      desc: `准备施加负面状态或塞入灼伤/创伤牌！`
    };
  }

  function renderCombatScreen(state) {
    const c = state.combat;
    const heroPct = Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100));

    $root.innerHTML = `
      <div class="combat-screen" style="background-image:url('${c.bg}')">
        <div class="battlefield">
          <!-- Hero Side -->
          <div class="unit-wrap hero-unit">
            <div class="unit-ground-shadow"></div>
            <div class="unit-sprite-box">
              <img class="unit-sprite" src="${state.hero.sprite}" alt="${state.hero.name}" />
            </div>
            <div class="unit-name">${state.hero.name}</div>
            <div class="hp-bar-row">
              ${c.block > 0 ? `<div class="block-shield-badge">${c.block}</div>` : ''}
              <div class="hp-bar-track ${c.block > 0 ? 'has-block' : ''}">
                <div class="hp-bar-fill" style="width:${heroPct}%"></div>
                <div class="hp-bar-text">${state.hp} / ${state.maxHp}</div>
              </div>
            </div>
            <div class="status-row" id="hero-statuses"></div>
          </div>

          <!-- Enemies Side -->
          <div class="enemies-row" id="enemies-row"></div>
        </div>

        <!-- Bottom Console -->
        <div class="combat-console">
          <div class="console-side">
            <div class="energy-orb-box ${c.energy === 0 ? 'empty' : ''}" id="energy-orb">
              <img src="assets/ui/energy_orb.png" alt="Energy" />
              <div class="energy-orb-text">${c.energy}/${c.maxEnergy}</div>
            </div>
            <div class="pile-row">
              <button class="pile-btn" id="btn-draw-pile">抽牌堆 <span class="pile-count">${c.drawPile.length}</span></button>
            </div>
          </div>

          <div class="hand-zone" id="hand-zone"></div>

          <div class="console-side">
            <div class="end-turn-wrap ${c.phase !== 'player' || c.busy ? 'disabled' : ''}" id="btn-end-turn">
              <img src="assets/ui/end_turn_btn.png" alt="End Turn" />
              <div class="end-turn-label">${c.phase === 'player' ? '结束回合' : '敌方行动'}</div>
            </div>
            <div class="pile-row">
              <button class="pile-btn" id="btn-discard-pile">弃牌 <span class="pile-count">${c.discardPile.length}</span></button>
              ${c.exhaustPile.length > 0 ? `<button class="pile-btn" id="btn-exhaust-pile">消耗 <span class="pile-count">${c.exhaustPile.length}</span></button>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    // Hero statuses
    const $hs = document.getElementById('hero-statuses');
    buildStatusChips(c.status).forEach(st => {
      const chip = document.createElement('div');
      chip.className = `status-chip ${st.cls}`;
      chip.innerHTML = `<img src="${st.icon}" alt="" /><span>${st.val}</span>`;
      attachTooltip(chip, st.title, st.desc);
      $hs.appendChild(chip);
    });

    // Energy Orb tooltip
    attachTooltip(document.getElementById('energy-orb'), '暗黑符文能量', `当前能量 ${c.energy} / ${c.maxEnergy}。每回合开始时恢复至上限。`);

    // Render Enemies
    const $erow = document.getElementById('enemies-row');
    c.enemies.forEach(en => {
      const wrap = document.createElement('div');
      wrap.className = 'unit-wrap enemy-unit' + (en.dead ? ' dead' : '');
      wrap.dataset.uid = en.uid;
      const pct = Math.max(0, Math.min(100, (en.hp / en.maxHp) * 100));
      const intentMeta = renderIntentMeta(en);

      wrap.innerHTML = `
        ${intentMeta && !en.dead ? `<div class="intent-badge ${intentMeta.cls}"><img src="${intentMeta.icon}" alt="" /><span>${intentMeta.text}</span></div>` : '<div style="height:36px"></div>'}
        <div class="unit-ground-shadow"></div>
        <div class="unit-sprite-box">
          <img class="unit-sprite" src="${en.sprite}" alt="${en.name}" style="max-height:${Math.round(215 * (en.scale || 1))}px;max-width:${Math.round(235 * (en.scale || 1))}px;" />
        </div>
        <div class="unit-name">${en.name}</div>
        <div class="hp-bar-row">
          ${en.block > 0 ? `<div class="block-shield-badge">${en.block}</div>` : ''}
          <div class="hp-bar-track ${en.block > 0 ? 'has-block' : ''}">
            <div class="hp-bar-fill" style="width:${pct}%"></div>
            <div class="hp-bar-text">${en.hp} / ${en.maxHp}</div>
          </div>
        </div>
        <div class="status-row"></div>
      `;

      if (intentMeta && !en.dead) {
        const badge = wrap.querySelector('.intent-badge');
        if (badge) attachTooltip(badge, intentMeta.title, intentMeta.desc);
      }

      const $st = wrap.querySelector('.status-row');
      buildStatusChips(en.status).forEach(st => {
        const chip = document.createElement('div');
        chip.className = `status-chip ${st.cls}`;
        chip.innerHTML = `<img src="${st.icon}" alt="" /><span>${st.val}</span>`;
        attachTooltip(chip, st.title, st.desc);
        $st.appendChild(chip);
      });

      // Clicking enemy when a card or potion is selected!
      wrap.addEventListener('click', () => {
        if (en.dead) return;
        if (activePotionSlot !== null) {
          const slot = activePotionSlot;
          clearTargeting();
          Engine.usePotion(slot, en.uid);
        } else if (selectedCardUid) {
          const uid = selectedCardUid;
          clearTargeting();
          Engine.playCard(uid, en.uid);
        }
      });

      $erow.appendChild(wrap);
    });

    // Render Arched Fanning Hand
    const $hand = document.getElementById('hand-zone');
    const n = c.hand.length;
    const overlap = n > 7 ? -46 : (n > 5 ? -30 : -16);
    c.hand.forEach((card, i) => {
      const mid = (n - 1) / 2;
      const offset = i - mid;
      const rot = n <= 1 ? 0 : offset * Math.min(4.2, 22 / n);
      const arcY = Math.abs(offset) * Math.abs(offset) * (n > 5 ? 3.5 : 4.5);

      const el = createCardElement(card, { inCombat: true, keyHint: i < 9 ? (i + 1) : '' });
      el.style.setProperty('--arc-rot', rot.toFixed(2) + 'deg');
      el.style.setProperty('--arc-y', arcY.toFixed(1) + 'px');
      el.style.setProperty('--overlap', overlap + 'px');
      el.style.zIndex = 10 + i;

      el.addEventListener('mouseenter', () => {
        if (!draggingCardUid) Audio.play('hover');
      });

      el.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        if (!Engine.canPlayCard(card)) {
          Audio.play('click');
          showToast(card.unplayable ? '该状态/诅咒牌无法打出！' : '能量不足！');
          return;
        }
        e.preventDefault();
        clearTargeting();
        draggingCardUid = card.uid;
        const r = el.getBoundingClientRect();
        dragOrigin = { x: r.left + r.width / 2, y: r.top + r.height * 0.35 };
        if (card.target === 'enemy') {
          document.querySelectorAll('.enemy-unit:not(.dead)').forEach(enEl => enEl.classList.add('targetable'));
        }
      });

      $hand.appendChild(el);
    });

    // End Turn & Pile buttons
    const endBtn = document.getElementById('btn-end-turn');
    endBtn.onclick = () => {
      if (c.phase === 'player' && !c.busy) {
        clearTargeting();
        Engine.endPlayerTurn();
      }
    };
    document.getElementById('btn-draw-pile').onclick = () => openCardGridModal(`抽牌堆（${c.drawPile.length} 张 · 顺序已隐匿）`, c.drawPile.slice().sort((a, b) => a.name.localeCompare(b.name)));
    document.getElementById('btn-discard-pile').onclick = () => openCardGridModal(`弃牌堆（${c.discardPile.length} 张）`, c.discardPile);
    const exhBtn = document.getElementById('btn-exhaust-pile');
    if (exhBtn) exhBtn.onclick = () => openCardGridModal(`消耗堆（${c.exhaustPile.length} 张）`, c.exhaustPile);
  }

  // ================= REWARD SCREEN =================
  function renderRewardScreen(state) {
    const rw = state.reward;
    const title = rw.nodeType === 'chest' ? '秘宝之匣开启' : (rw.isAct1Boss ? '首领伏诛 · 第一幕通关！' : '战斗胜利 · 战利品');

    $root.innerHTML = `
      <div class="room-screen">
        <div class="gothic-panel">
          <div class="panel-header">
            <div class="panel-title">${title}</div>
            <button class="gothic-btn" id="btn-finish-reward">${rw.isAct1Boss ? '踏入第二幕（满血恢复） ▶' : '返回高塔地图 ▶'}</button>
          </div>

          <div class="loot-buttons" id="loot-buttons">
            <div class="loot-item ${rw.goldClaimed ? 'claimed' : ''}" id="loot-gold">
              <img src="assets/map/node_chest.png" alt="Gold" />
              <div>
                <div style="font-weight:800;color:#f5b942">+${rw.gold} 金币</div>
                <div style="font-size:12px;color:#a89f91">${rw.goldClaimed ? '已拾取' : '点击收入囊中'}</div>
              </div>
            </div>
            ${rw.relic ? `
              <div class="loot-item ${rw.relicClaimed ? 'claimed' : ''}" id="loot-relic">
                <img src="${rw.relic.icon}" alt="${rw.relic.name}" />
                <div>
                  <div style="font-weight:800;color:#ffe08a">遗物：${rw.relic.name}</div>
                  <div style="font-size:12px;color:#b8afa0">${rw.relicClaimed ? '已装备' : rw.relic.desc}</div>
                </div>
              </div>
            ` : ''}
            ${rw.potion ? `
              <div class="loot-item ${rw.potionClaimed ? 'claimed' : ''}" id="loot-potion">
                <img src="${DATA.POTIONS[rw.potion].icon}" alt="Potion" />
                <div>
                  <div style="font-weight:800;color:#7bed9f">药水：${DATA.POTIONS[rw.potion].name}</div>
                  <div style="font-size:12px;color:#b8afa0">${rw.potionClaimed ? '已收起' : DATA.POTIONS[rw.potion].desc}</div>
                </div>
              </div>
            ` : ''}
          </div>

          ${rw.cards.length > 0 ? `
            <div>
              <div class="shop-section-title">${rw.cardClaimed ? '✓ 已挑选新卡牌加入牌组' : '挑选 1 张卡牌加入你的牌组（也可跳过）'}</div>
              <div class="reward-cards-row" id="reward-cards"></div>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    document.getElementById('loot-gold').onclick = () => Engine.claimRewardGold();
    const relEl = document.getElementById('loot-relic');
    if (relEl) relEl.onclick = () => Engine.claimRewardRelic();
    const potEl = document.getElementById('loot-potion');
    if (potEl) potEl.onclick = () => Engine.claimRewardPotion();

    if (rw.cards.length > 0) {
      const $rc = document.getElementById('reward-cards');
      rw.cards.forEach(card => {
        const el = createCardElement(card, { inCombat: false });
        if (rw.cardClaimed) {
          el.style.opacity = '0.35';
          el.style.pointerEvents = 'none';
        } else {
          el.onclick = () => Engine.claimRewardCard(card.uid);
        }
        $rc.appendChild(el);
      });
    }

    document.getElementById('btn-finish-reward').onclick = () => {
      // Auto-claim unclaimed gold & relic so player never forgets by accident!
      if (!rw.goldClaimed) Engine.claimRewardGold();
      if (rw.relic && !rw.relicClaimed) Engine.claimRewardRelic();
      Engine.finishReward();
    };
  }

  // ================= REST SITE SCREEN =================
  function renderRestScreen(state) {
    const healAmt = Math.round(state.maxHp * 0.32);
    const upgradable = state.deck.filter(c => !c.upgraded && c.upgrade);

    $root.innerHTML = `
      <div class="room-screen">
        <div class="gothic-panel">
          <div class="panel-header">
            <div class="panel-title">营火休整处</div>
            <div style="color:#b8afa0;font-size:14px;">橘红的火焰驱散了尖塔的寒意，选择一项行动：</div>
          </div>

          <div class="rest-options">
            <div class="rest-card" id="rest-heal">
              <img src="assets/map/node_rest.png" alt="Rest" />
              <div style="font-size:22px;font-weight:900;color:#55efc4;">休憩疗伤</div>
              <div style="font-size:14px;color:#d6ccba;">回复 32% 最大生命值（<strong style="color:#55efc4">+${healAmt} 生命</strong>）</div>
            </div>

            <div class="rest-card" id="rest-smith" style="${upgradable.length === 0 ? 'opacity:0.4;pointer-events:none;' : ''}">
              <img src="assets/cards/heavy_bash.jpg" alt="Smith" style="border-radius:10px;border:2px solid #c9973e" />
              <div style="font-size:22px;font-weight:900;color:#f5b942;">铁砧锻造</div>
              <div style="font-size:14px;color:#d6ccba;">挑选牌组中的 1 张卡牌强化为 <strong style="color:#7bed9f">「+」</strong> 版本</div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('rest-heal').onclick = () => Engine.restHeal();
    document.getElementById('rest-smith').onclick = () => {
      openCardPickerModal('选择一张卡牌进行锻造强化', upgradable, card => {
        closeModal();
        Engine.upgradeDeckCard(card.uid, false);
      }, true);
    };
  }

  // ================= MERCHANT SHOP SCREEN =================
  function renderShopScreen(state) {
    const sh = state.shop;
    $root.innerHTML = `
      <div class="room-screen">
        <div class="gothic-panel">
          <div class="panel-header">
            <div style="display:flex;align-items:center;gap:14px;">
              <img src="assets/map/node_shop.png" alt="Shop" style="width:58px;height:58px;object-fit:contain;" />
              <div>
                <div class="panel-title">暗影黑市商人</div>
                <div style="font-size:13px;color:#b8afa0;">“只要金币够多，尖塔里的任何秘密我都卖给你……”</div>
              </div>
            </div>
            <button class="gothic-btn" id="btn-leave-shop">离开商店 ▶</button>
          </div>

          <div>
            <div class="shop-section-title">精选卡牌</div>
            <div class="shop-cards-grid" id="shop-cards"></div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
            <div>
              <div class="shop-section-title">珍稀遗物</div>
              <div class="shop-goods-row" id="shop-relics"></div>
            </div>
            <div>
              <div class="shop-section-title">秘制药水 & 牌组净化</div>
              <div class="shop-goods-row" id="shop-potions"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    const $sc = document.getElementById('shop-cards');
    sh.cards.forEach((item, idx) => {
      const slot = document.createElement('div');
      slot.className = 'shop-slot' + (item.sold ? ' sold' : '');
      const cardEl = createCardElement(item.card, { inCombat: false });
      const canAfford = state.gold >= item.price;
      const tag = document.createElement('div');
      tag.className = 'price-tag' + (item.onSale ? ' sale' : '') + (!canAfford ? ' too-expensive' : '');
      tag.textContent = item.sold ? '已售罄' : (item.onSale ? `特惠 ✦ ${item.price}` : `✦ ${item.price}`);
      slot.appendChild(cardEl);
      slot.appendChild(tag);
      if (!item.sold) {
        slot.onclick = () => {
          if (state.gold < item.price) { showToast('金币不足！'); return; }
          Engine.buyShopCard(idx);
        };
      }
      $sc.appendChild(slot);
    });

    const $sr = document.getElementById('shop-relics');
    sh.relics.forEach((item, idx) => {
      const el = document.createElement('div');
      el.className = 'loot-item' + (item.sold ? ' claimed' : '');
      el.innerHTML = `
        <img src="${item.relic.icon}" alt="${item.relic.name}" />
        <div>
          <div style="font-weight:800;color:#ffe08a">${item.relic.name}</div>
          <div style="font-size:12px;color:${state.gold >= item.price ? '#f5b942' : '#ff6b6b'}">${item.sold ? '已售出' : '✦ ' + item.price + ' 金币'}</div>
        </div>
      `;
      attachTooltip(el, item.relic.name, item.relic.desc);
      if (!item.sold) {
        el.onclick = () => {
          if (state.gold < item.price) { showToast('金币不足！'); return; }
          Engine.buyShopRelic(idx);
        };
      }
      $sr.appendChild(el);
    });

    const $sp = document.getElementById('shop-potions');
    sh.potions.forEach((item, idx) => {
      const el = document.createElement('div');
      el.className = 'loot-item' + (item.sold ? ' claimed' : '');
      el.style.minWidth = '165px';
      el.innerHTML = `
        <img src="${item.potion.icon}" alt="${item.potion.name}" />
        <div>
          <div style="font-weight:800;color:#7bed9f">${item.potion.name}</div>
          <div style="font-size:12px;color:${state.gold >= item.price ? '#f5b942' : '#ff6b6b'}">${item.sold ? '已售出' : '✦ ' + item.price + ' 金币'}</div>
        </div>
      `;
      attachTooltip(el, item.potion.name, item.potion.desc);
      if (!item.sold) {
        el.onclick = () => {
          if (state.gold < item.price) { showToast('金币不足！'); return; }
          Engine.buyShopPotion(idx);
        };
      }
      $sp.appendChild(el);
    });

    // Card Removal Service
    const remEl = document.createElement('div');
    remEl.className = 'loot-item' + (sh.removeUsed ? ' claimed' : '');
    remEl.style.minWidth = '175px';
    remEl.innerHTML = `
      <img src="assets/map/node_event.png" alt="Remove" />
      <div>
        <div style="font-weight:800;color:#d8b4fe">永久移除 1 张卡牌</div>
        <div style="font-size:12px;color:${state.gold >= sh.removePrice ? '#f5b942' : '#ff6b6b'}">${sh.removeUsed ? '本次已用' : '✦ ' + sh.removePrice + ' 金币'}</div>
      </div>
    `;
    if (!sh.removeUsed) {
      remEl.onclick = () => {
        if (state.gold < sh.removePrice) { showToast('金币不足！'); return; }
        openCardPickerModal(`选择要永久移除的卡牌（费用 ${sh.removePrice} 金币）`, state.deck, card => {
          closeModal();
          Engine.confirmShopRemove(card.uid);
        }, false);
      };
    }
    $sp.appendChild(remEl);

    document.getElementById('btn-leave-shop').onclick = () => Engine.returnToMap();
  }

  // ================= MYSTERY EVENT SCREEN =================
  function renderEventScreen(state) {
    const ev = state.event;
    if (ev.pendingAction === 'remove_40') {
      openCardPickerModal('虚空净化：选择 1 张卡牌永久移除（40 金币）', state.deck, card => {
        closeModal();
        Engine.completePendingEventCard(card.uid);
      }, false, () => { ev.pendingAction = null; });
    } else if (ev.pendingAction === 'choose_upgrade') {
      const upg = state.deck.filter(c => !c.upgraded && c.upgrade);
      if (upg.length === 0) {
        ev.pendingAction = null;
        ev.resolved = true;
        ev.resultText = '你的所有卡牌都已经强化完毕！';
      } else {
        openCardPickerModal('暗黑铁砧：选择 1 张卡牌升级', upg, card => {
          closeModal();
          Engine.completePendingEventCard(card.uid);
        }, true, () => { ev.pendingAction = null; });
      }
    }

    $root.innerHTML = `
      <div class="room-screen">
        <div class="gothic-panel">
          <div class="panel-header">
            <div class="panel-title">${ev.def.title}</div>
            <div style="font-size:13px;color:#a855f7;font-weight:700;">尖塔奇遇</div>
          </div>

          <div class="event-body">
            <img class="event-art" src="${ev.def.art}" alt="${ev.def.title}" />
            <div class="event-story">${ev.resolved ? `<strong style="color:#f5b942">${ev.resultText}</strong>` : ev.def.text}</div>
          </div>

          ${ev.resolved ? `
            <div style="display:flex;justify-content:flex-end;">
              <button class="gothic-btn" id="btn-event-leave">继续攀登 ▶</button>
            </div>
          ` : `
            <div class="event-choices" id="event-choices"></div>
          `}
        </div>
      </div>
    `;

    if (ev.resolved) {
      document.getElementById('btn-event-leave').onclick = () => Engine.returnToMap();
    } else {
      const $ec = document.getElementById('event-choices');
      ev.def.choices.forEach(ch => {
        const btn = document.createElement('button');
        btn.className = 'event-choice-btn';
        btn.innerHTML = `<span>▶ ${ch.label}</span><span class="event-risk">${ch.risk}</span>`;
        btn.onclick = () => Engine.resolveEventChoice(ch.effect);
        $ec.appendChild(btn);
      });
    }
  }

  // ================= VICTORY / DEFEAT SCREEN =================
  function renderEndScreen(state) {
    const win = state.screen === 'victory';
    $root.innerHTML = `
      <div class="room-screen">
        <div class="gothic-panel" style="text-align:center;border-color:${win ? '#f5b942' : '#c0392b'}">
          <div style="font-size:13px;letter-spacing:4px;color:${win ? '#7bed9f' : '#ff6b6b'}">
            ${win ? 'THE SPIRE HAS FALLEN' : 'CONSUMED BY THE ABYSS'}
          </div>
          <div class="panel-title" style="font-size:40px;color:${win ? '#ffe08a' : '#ff5252'}">
            ${win ? '👑 征服深渊尖塔！' : '💀 陨落于尖塔深渊'}
          </div>
          <p style="font-size:16px;color:#d6ccba;">
            ${win
              ? `伟大的${state.hero.name}，你击败了诅咒魔像与幽魂巫妖王，打破了笼罩尖塔的永恒诅咒！`
              : `${state.hero.name}倒在了第 ${state.floor} 层的黑暗之中……但新的契约者必将再度启程。`}
          </p>

          <div class="end-stats-grid">
            <div class="end-stat-box"><div class="end-stat-val">${state.floor} / ${(state.map && state.map.rows ? state.map.rows.length * 2 : 24)}</div><div class="end-stat-lbl">抵达层数</div></div>
            <div class="end-stat-box"><div class="end-stat-val">${state.kills}</div><div class="end-stat-lbl">击杀怪物</div></div>
            <div class="end-stat-box"><div class="end-stat-val">${state.cardsPlayedTotal}</div><div class="end-stat-lbl">打出卡牌</div></div>
            <div class="end-stat-box"><div class="end-stat-val">${state.relics.length}</div><div class="end-stat-lbl">收集遗物</div></div>
          </div>

          <div style="display:flex;justify-content:center;gap:16px;margin-top:8px;">
            <button class="gothic-btn" id="btn-retry">⚔ 再来一局（${state.hero.name}）</button>
            <button class="gothic-btn secondary" id="btn-back-title">返回职业选择</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-retry').onclick = () => {
      Audio.play('power');
      Engine.newRun(state.heroId);
    };
    document.getElementById('btn-back-title').onclick = () => {
      Audio.play('click');
      renderTitleScreen();
    };
  }

  // ================= MODALS (DECK / PICKER / HELP) =================
  function closeModal() {
    $modal.classList.add('hidden');
    $modal.innerHTML = '';
    $modal.onclick = null;
  }

  function openCardGridModal(title, cards) {
    $modal.innerHTML = `
      <div class="gothic-panel">
        <div class="panel-header">
          <div class="panel-title">${title}</div>
          <button class="gothic-btn secondary" id="modal-close">关闭</button>
        </div>
        <div class="modal-card-grid" id="modal-grid"></div>
      </div>
    `;
    const grid = document.getElementById('modal-grid');
    if (!cards.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:#9e9689;padding:30px;">牌堆为空</div>`;
    } else {
      cards.forEach(c => grid.appendChild(createCardElement(c, { inCombat: false })));
    }
    $modal.classList.remove('hidden');
    document.getElementById('modal-close').onclick = closeModal;
    $modal.onclick = e => { if (e.target === $modal) closeModal(); };
  }

  function openCardPickerModal(title, cards, onPick, previewUpgrade, onCancel) {
    $modal.innerHTML = `
      <div class="gothic-panel">
        <div class="panel-header">
          <div class="panel-title">${title}</div>
          <button class="gothic-btn secondary" id="modal-close">取消</button>
        </div>
        <div style="font-size:13px;color:#b8afa0;">${previewUpgrade ? '悬停可查看升级后的「+」效果，点击确认强化！' : '点击一张卡牌以确认选择。'}</div>
        <div class="modal-card-grid" id="modal-grid"></div>
      </div>
    `;
    const grid = document.getElementById('modal-grid');
    cards.forEach(c => {
      const displayCard = previewUpgrade ? DATA.createCard(c.id, true) : c;
      const el = createCardElement(displayCard, { inCombat: false });
      el.onclick = () => onPick(c);
      grid.appendChild(el);
    });
    $modal.classList.remove('hidden');
    const cancel = () => { closeModal(); if (onCancel) onCancel(); };
    document.getElementById('modal-close').onclick = cancel;
    $modal.onclick = e => { if (e.target === $modal) cancel(); };
  }

  function openHelpModal() {
    $modal.innerHTML = `
      <div class="gothic-panel" style="max-width:700px;">
        <div class="panel-header">
          <div class="panel-title">深渊尖塔 · 冒险指南</div>
          <button class="gothic-btn secondary" id="modal-close">明白</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;font-size:14px;line-height:1.7;color:#dfd6c5;">
          <div><strong style="color:#f5b942">1. 出牌操作：</strong>支持<strong>拖拽出牌</strong>（拖向敌人或拖到战场上方释放）与<strong>点击出牌</strong>；亦可使用键盘数字键 <code>1-9</code> 快捷出牌，<code>空格 / E</code> 结束回合，右键或 <code>ESC</code> 取消瞄准。</div>
          <div><strong style="color:#f5b942">2. 观察意图：</strong>敌人头顶会显示下回合的行动意图（剑为攻击伤害、盾为防御强化、紫标为诅咒/召唤），请合理分配<strong>格挡</strong>与<strong>输出</strong>。</div>
          <div><strong style="color:#f5b942">3. 核心状态：</strong>
            <br>• <strong>易伤</strong>：受到的攻击伤害 +50%
            <br>• <strong>虚弱</strong>：造成的攻击伤害 -25%
            <br>• <strong>力量 / 敏捷</strong>：分别永久提升攻击伤害 / 卡牌格挡值
            <br>• <strong>中毒</strong>：无视格挡，在敌方回合开始时造成等量剧毒伤害并减 1 层
          </div>
          <div><strong style="color:#f5b942">4. 两幕卷轴攀登：</strong>每幕拥有长达 12 层的手绘羊皮卷轴路线（支持滚轮与拖拽滑动查看）。第一幕（1-12层）关底首领为<strong>诅咒魔像</strong>，击败后自动回满生命踏入第二幕终焉圣殿（13-24层），直面最终首领<strong>幽魂巫妖王</strong>！进度自动存档。</div>
        </div>
      </div>
    `;
    $modal.classList.remove('hidden');
    document.getElementById('modal-close').onclick = closeModal;
    $modal.onclick = e => { if (e.target === $modal) closeModal(); };
  }

  // Clean full-lifecycle unmount hook (for SPA chatroom exit with zero residual loops/timers!)
  window.Spire.destroyAll = function () {
    if (cleanupMapPan) { cleanupMapPan(); cleanupMapPan = null; }
    clearTargeting();
    VFX.destroy();
    Audio.destroy();
    if (window.Spire.MP && window.Spire.MP.destroy) window.Spire.MP.destroy();
  };

  // Expose helpers cleanly for Multiplayer UI module
  window.Spire.UI = {
    renderTitleScreen,
    createCardElement,
    formatCardDesc,
    attachTooltip,
    hideTooltip,
    showToast,
    openCardGridModal,
    openCardPickerModal,
    closeModal
  };

  // Boot!
  window.addEventListener('DOMContentLoaded', init);
})();
