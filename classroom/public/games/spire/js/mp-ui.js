/* ============================================================================
   深渊尖塔 — 4-Player Multiplayer UI (Lobby, VS Splash, Co-op Map, Combat, Emotes)
   Showcases: Circular Avatars, Gothic VS Shield, Hourglass Timer, Signal, 6 Emotes
   ============================================================================ */
window.Spire = window.Spire || {};

window.Spire.MpUI = (function () {
  const DATA = window.Spire.DATA;
  const MapGen = window.Spire.MapGen;
  const Audio = window.Spire.Audio;
  const VFX = window.Spire.VFX;
  const MP = window.Spire.MP;

  const $hud = document.getElementById('hud');
  const $root = document.getElementById('screen-root');
  const $popups = document.getElementById('popup-layer');

  let active = false;
  let hubName = '暗黑契约者';
  let hubHero = 'warrior';
  let hubMode = 'coop';
  let selectedCardUid = null;
  let draggingCardUid = null;
  let dragOrigin = null;
  let hoveredTargetId = null;
  let mpMapPanCleanup = null;

  const ASSET_PATH_RE = /^assets\/[a-zA-Z0-9_./-]+\.(png|jpg|jpeg|webp|gif)(\?v=\d+)?$/;
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function safeAsset(url, fallback) {
    const s = String(url || '').trim();
    return ASSET_PATH_RE.test(s) && !s.includes('..') ? s : fallback;
  }
  function safeColor(col, fallback) {
    const s = String(col || '').trim();
    return HEX_COLOR_RE.test(s) ? s : (fallback || '#c9973e');
  }
  function safeNum(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function safeHero(heroId) {
    return DATA.HEROES[heroId] || DATA.HEROES.warrior;
  }

  function ui() { return window.Spire.UI; }

  // ==================== BOOT & EVENTS ====================
  function init() {
    MP.detectServer();
    MP.on('roomUpdated', r => { if (active) renderRoom(r); });
    MP.on('roomLeft', () => {
      active = false;
      cleanupMapPan();
      clearTargeting();
      ui().renderTitleScreen();
    });
    MP.on('emote', onRemoteEmote);
    MP.on('mpVfx', onRemoteVfx);
    MP.on('mpPopup', onRemotePopup);
    MP.on('timerTick', sec => {
      const valEl = document.getElementById('mp-timer-val');
      const pill = document.getElementById('mp-timer-pill');
      if (valEl) valEl.textContent = sec + 's';
      if (pill) pill.classList.toggle('urgent', sec <= 10);
    });
    MP.on('toast', msg => ui().showToast(msg));

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', e => {
      if (active && (selectedCardUid || draggingCardUid)) {
        e.preventDefault();
        clearTargeting();
      }
    });
    window.addEventListener('keydown', onKeyDown);
  }

  function cleanupMapPan() {
    if (mpMapPanCleanup) { mpMapPanCleanup(); mpMapPanCleanup = null; }
  }

  function clearTargeting() {
    selectedCardUid = null;
    draggingCardUid = null;
    dragOrigin = null;
    hoveredTargetId = null;
    VFX.setTargetArrow(null);
    document.querySelectorAll('.mp-targetable').forEach(el => el.classList.remove('targetable', 'target-hover'));
    document.querySelectorAll('.hand-zone .card').forEach(el => el.classList.remove('selected'));
  }

  function getTargetCenter(targetId) {
    const el = document.querySelector(`[data-mp-unit="${targetId}"] .unit-sprite-box`)
      || document.querySelector(`[data-mp-unit="${targetId}"]`)
      || document.querySelector(`[data-mp-seat="${targetId}"]`);
    if (!el) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.44 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 };
  }

  function onRemoteVfx(ev) {
    if (!active) return;
    const pos = getTargetCenter(ev.targetId);
    VFX.playEffect(ev.kind || 'slash_red', pos.x, pos.y, 1.0);
    const el = document.querySelector(`[data-mp-unit="${ev.targetId}"]`);
    if (el && (ev.kind === 'slash_red' || ev.kind === 'fire_slash' || ev.kind === 'crimson_slash' || ev.kind === 'slash_crit' || ev.kind === 'shadow_burst')) {
      el.classList.remove('hit-flash');
      void el.offsetWidth;
      el.classList.add('hit-flash');
      setTimeout(() => el.classList.remove('hit-flash'), 300);
    }
  }

  function onRemotePopup(ev) {
    if (!active) return;
    const pos = getTargetCenter(ev.targetId);
    const div = document.createElement('div');
    div.className = `float-popup ${ev.kind || 'damage'} ${ev.heavy ? 'heavy' : ''}`;
    div.textContent = ev.text;
    div.style.left = (pos.x + (Math.random() - 0.5) * 34) + 'px';
    div.style.top = (pos.y - 26 + (Math.random() - 0.5) * 20) + 'px';
    $popups.appendChild(div);
    setTimeout(() => div.remove(), 1080);
  }

  function onRemoteEmote(ev) {
    if (!active) return;
    // Anchor sticker right above the player's avatar card or battlefield hero!
    const anchor = document.querySelector(`[data-mp-seat="${ev.playerId}"]`)
      || document.querySelector(`[data-mp-unit="${ev.playerId}"]`)
      || document.querySelector('.mp-party-bar');
    let x = window.innerWidth * 0.5, y = window.innerHeight * 0.32;
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      x = Math.min(window.innerWidth - 100, Math.max(100, r.left + r.width * 0.5));
      y = Math.max(96, r.top + (r.top < 140 ? r.height + 54 : -24));
    }
    const pop = document.createElement('div');
    pop.className = 'emote-bubble-pop';
    pop.style.left = x + 'px';
    pop.style.top = y + 'px';
    const img = document.createElement('img');
    img.src = safeAsset(ev.icon, 'assets/mp/emote_thumbsup.png');
    img.alt = String(ev.label || '表情').slice(0, 24);
    const cap = document.createElement('div');
    cap.className = 'emote-bubble-caption';
    const strong = document.createElement('strong');
    strong.textContent = String(ev.playerName || '队友').slice(0, 24);
    cap.appendChild(strong);
    cap.appendChild(document.createTextNode('：' + String(ev.label || '').slice(0, 24)));
    pop.appendChild(img);
    pop.appendChild(cap);
    $popups.appendChild(pop);
    setTimeout(() => pop.remove(), 2400);
  }

  // ==================== MULTIPLAYER LOBBY HUB ====================
  async function openLobbyHub() {
    active = true;
    hubName = MP.getMyName();
    cleanupMapPan();
    clearTargeting();
    $hud.classList.add('hidden');
    VFX.setTheme('title');
    Audio.setTrack('explore');

    const srv = await MP.detectServer();
    const chatEmbedded = MP.getTransport() === 'chatroom';
    const rooms = await MP.listRooms();
    const heroes = ['warrior', 'hunter', 'warlock', 'paladin'].map(id => DATA.HEROES[id]);

    $root.innerHTML = `
      <div class="room-screen mp-hub-bg">
        <div class="gothic-panel mp-hub-panel">
          <div class="panel-header">
            <div style="display:flex;align-items:center;gap:14px;">
              <img src="assets/mp/ui_vs_shield.png" alt="VS" style="width:62px;height:62px;object-fit:contain;" />
              <div>
                <div class="panel-title">四人联机大厅 · 深渊集结</div>
                <div style="font-size:13px;color:#c2b7a6;">支持 2~4 人合作共攀 24 层手绘高塔，或尖塔竞技场实时混战！</div>
              </div>
            </div>
            <button class="gothic-btn secondary" id="mp-back-title">返回标题</button>
          </div>

          <!-- Network Signal Status Banner -->
          <div class="mp-net-banner ${srv.online ? 'online' : 'local'}">
            <img src="assets/mp/ui_signal.png" alt="Signal" />
            <div style="flex:1;">
              ${chatEmbedded
                ? `<div style="font-weight:800;color:#7bed9f;">聊天室云端联机已连接 · 使用当前登录账号</div>
                   <div style="font-size:13px;color:#d6ece0;margin-top:2px;">创建房间后会在聊天室生成邀请卡片，同学点击即可加入；支持 2~4 人实时合作与对战。</div>`
                : srv.online
                  ? `<div style="font-weight:800;color:#7bed9f;">局域网联机服务器在线 · 支持 4 台设备跨机联机</div>
                     <div style="font-size:13px;color:#d6ece0;margin-top:2px;">将此地址发给同 Wi-Fi / 局域网好友用浏览器打开：<code class="mp-code-pill">http://${esc(srv.lanIp)}:${esc(srv.port)}</code></div>`
                  : `<div style="font-weight:800;color:#f5b942;">本机多标签页 & AI 联机模式（零服务器即时游玩）</div>
                     <div style="font-size:12.5px;color:#d8cbb8;margin-top:2px;">可在浏览器多开 2~4 个标签页输入房号实时联机，或在房间内添加 AI 队友！</div>`}
            </div>
            ${!chatEmbedded && srv.online ? `<button class="hud-btn" id="mp-copy-lan">复制联机网址</button>` : ''}
          </div>

          <div class="mp-hub-grid">
            <!-- Left: Profile + Avatar Picker + Create Room -->
            <div class="mp-card-box">
              <div class="shop-section-title">1. 设置身份与职业头像</div>
              <div class="mp-input-row">
                <label>昵称</label>
                <input id="mp-nick-input" class="mp-input" maxlength="12" value="${esc(hubName)}" placeholder="输入你的昵称" ${chatEmbedded ? 'readonly title="昵称由聊天室账号提供"' : ''} />
              </div>
              <div class="mp-avatar-picker" id="mp-avatar-picker">
                ${heroes.map(h => `
                  <div class="mp-avatar-choice ${h.id === hubHero ? 'active' : ''}" data-hid="${h.id}">
                    <img src="${h.avatar}" alt="${h.name}" />
                    <span>${h.name}</span>
                  </div>
                `).join('')}
              </div>

              <div class="shop-section-title" style="margin-top:14px;">2. 创建四人房间</div>
              <div class="mp-mode-row">
                <button class="mp-mode-btn ${hubMode === 'coop' ? 'active' : ''}" data-mode="coop">
                  <strong>🤝 四人合作爬塔</strong>
                  <span>共享卷轴地图 · 组队讨伐首领</span>
                </button>
                <button class="mp-mode-btn ${hubMode === 'pvp' ? 'active' : ''}" data-mode="pvp">
                  <strong>⚔️ 尖塔对决竞技场</strong>
                  <span>2~4人同场混战 · 胜者为王</span>
                </button>
              </div>
              <button class="gothic-btn" id="mp-btn-create" style="width:100%;margin-top:10px;">✦ 创建四人房间</button>
            </div>

            <!-- Right: Join by Code + Active Rooms -->
            <div class="mp-card-box">
              <div class="shop-section-title">加入好友房间</div>
              <div class="mp-join-row">
                <input id="mp-code-input" class="mp-input" maxlength="6" placeholder="输入 4 位房间号（如 4821）" />
                <button class="gothic-btn emerald" id="mp-btn-join">加入</button>
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;margin-top:16px;margin-bottom:8px;">
                <div class="shop-section-title" style="margin:0;">大厅公开房间（${rooms.length}）</div>
                <button class="hud-btn" id="mp-btn-refresh">↻ 刷新</button>
              </div>
              <div class="mp-room-list" id="mp-room-list">
                ${rooms.length === 0
                  ? `<div style="text-align:center;color:#9e9689;padding:34px 12px;font-size:13px;">暂无开放房间，点击左侧创建一个四人房间吧！</div>`
                  : rooms.map(r => `
                    <div class="mp-room-row">
                      <div>
                        <div style="font-weight:800;color:#ffe08a;">#${esc(r.code)} · ${esc(r.hostName)}的房间</div>
                        <div style="font-size:12px;color:#b8afa0;">${r.mode === 'coop' ? '🤝 四人合作爬塔' : '⚔️ 尖塔对决竞技场'} · ${safeNum(r.players)}/4 人 · ${r.started ? '战斗中' : '等待中'}</div>
                      </div>
                      <button class="hud-btn" data-join-code="${esc(r.code)}" ${r.started || safeNum(r.players) >= 4 ? 'disabled' : ''}>进入</button>
                    </div>
                  `).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('mp-back-title').onclick = () => {
      active = false;
      Audio.play('click');
      ui().renderTitleScreen();
    };
    const copyBtn = document.getElementById('mp-copy-lan');
    if (copyBtn) {
      copyBtn.onclick = () => {
        const txt = `http://${srv.lanIp}:${srv.port}`;
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        ui().showToast('已复制局域网联机网址：' + txt);
      };
    }
    document.querySelectorAll('.mp-avatar-choice').forEach(el => {
      el.onclick = () => {
        hubHero = el.dataset.hid;
        Audio.play('click');
        document.querySelectorAll('.mp-avatar-choice').forEach(x => x.classList.toggle('active', x.dataset.hid === hubHero));
      };
    });
    document.querySelectorAll('.mp-mode-btn').forEach(el => {
      el.onclick = () => {
        hubMode = el.dataset.mode;
        Audio.play('click');
        document.querySelectorAll('.mp-mode-btn').forEach(x => x.classList.toggle('active', x.dataset.mode === hubMode));
      };
    });
    document.getElementById('mp-btn-create').onclick = async () => {
      hubName = document.getElementById('mp-nick-input').value.trim() || '深渊旅人';
      Audio.play('power');
      await MP.createRoom(hubName, hubHero, hubMode);
    };
    document.getElementById('mp-btn-join').onclick = async () => {
      hubName = document.getElementById('mp-nick-input').value.trim() || '尖塔队友';
      const code = document.getElementById('mp-code-input').value.trim();
      const res = await MP.joinRoom(code, hubName, hubHero);
      if (!res.ok) ui().showToast(res.error);
      else Audio.play('buff');
    };
    document.getElementById('mp-btn-refresh').onclick = () => openLobbyHub();
    document.querySelectorAll('[data-join-code]').forEach(btn => {
      btn.onclick = async () => {
        hubName = document.getElementById('mp-nick-input').value.trim() || '尖塔队友';
        const res = await MP.joinRoom(btn.dataset.joinCode, hubName, hubHero);
        if (!res.ok) ui().showToast(res.error);
        else Audio.play('buff');
      };
    });
  }

  // ==================== ROOM PHASE ROUTER ====================
  function renderRoom(room) {
    if (!room) return;
    cleanupMapPan();
    clearTargeting();
    ui().hideTooltip();
    $hud.classList.add('hidden'); // Multiplayer uses its own dedicated 4-Player Party HUD!

    if (room.phase === 'lobby') {
      Audio.setTrack('explore');
      renderLobbyRoom(room);
    } else if (room.phase === 'vs_splash') {
      Audio.setTrack('boss');
      renderVsSplash(room);
    } else if (room.phase === 'map') {
      Audio.setTrack('explore');
      renderCoopMap(room);
    } else if (room.phase === 'combat') {
      Audio.setTrack(room.mode === 'pvp' || room.combatNodeType === 'boss' ? 'boss' : 'combat');
      renderMpCombat(room);
    } else if (room.phase === 'reward') {
      Audio.setTrack('camp');
      renderMpReward(room);
    } else if (room.phase === 'rest') {
      Audio.setTrack('camp');
      renderMpRest(room);
    } else if (room.phase === 'victory' || room.phase === 'gameover') {
      Audio.setTrack(null);
      renderMpEnd(room);
    }
  }

  // ==================== 4-SEAT LOBBY ROOM ====================
  function renderLobbyRoom(room) {
    const me = room.players.find(p => p.id === MP.getMyId());
    const srv = MP.getServerInfo();
    const isHost = MP.isHost();
    const heroes = ['warrior', 'hunter', 'warlock', 'paladin'].map(id => DATA.HEROES[id]);

    $root.innerHTML = `
      <div class="room-screen mp-hub-bg">
        <div class="gothic-panel mp-hub-panel">
          <div class="panel-header">
            <div style="display:flex;align-items:center;gap:14px;">
              <img src="assets/mp/ui_vs_shield.png" alt="VS" style="width:58px;height:58px;object-fit:contain;" />
              <div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div class="panel-title">房间 #${esc(room.code)}</div>
                  <button class="hud-btn" id="btn-copy-code">📋 复制房号</button>
                  <img src="assets/mp/ui_signal.png" alt="Signal" style="width:34px;height:34px;object-fit:contain;" title="${srv.online ? '局域网在线' : '本机多标签页同步'}" />
                </div>
                <div style="font-size:13px;color:#c2b7a6;">
                  ${MP.getTransport() === 'chatroom'
                    ? `聊天室联机：返回聊天频道点击邀请卡片，或让同学输入房号 <strong>${esc(room.code)}</strong>`
                    : (srv.online ? `局域网邀请：<code>http://${esc(srv.lanIp)}:${esc(srv.port)}</code> → 输入房号 <strong>${esc(room.code)}</strong>` : `多标签页测试：新开浏览器标签打开本页 → 进入联机大厅 → 输入房号 <strong>${esc(room.code)}</strong>`)}
                </div>
              </div>
            </div>
            <div style="display:flex;gap:10px;align-items:center;">
              ${isHost ? `
                <button class="hud-btn ${room.mode === 'coop' ? 'active-pill' : ''}" id="btn-mode-coop">🤝 合作爬塔</button>
                <button class="hud-btn ${room.mode === 'pvp' ? 'active-pill' : ''}" id="btn-mode-pvp">⚔️ 竞技场VS</button>
              ` : `<span class="mp-mode-tag">${room.mode === 'coop' ? '🤝 四人合作爬塔' : '⚔️ 尖塔对决竞技场'}</span>`}
              <button class="gothic-btn secondary" id="btn-leave-room">退出房间</button>
            </div>
          </div>

          <!-- 4 Player Seats Grid -->
          <div class="mp-seats-grid">
            ${[0, 1, 2, 3].map(seatIdx => {
              const p = room.players[seatIdx];
              if (!p) {
                return `
                  <div class="mp-seat-card empty">
                    <div class="mp-seat-num">席位 P${seatIdx + 1}</div>
                    <div style="font-size:13px;color:#8e867c;margin:18px 0;">等待好友加入 (#${esc(room.code)})</div>
                    ${isHost ? `<button class="hud-btn" data-add-bot="1">+ 填入 AI 队友</button>` : ''}
                  </div>
                `;
              }
              const h = safeHero(p.heroId);
              const isMe = p.id === MP.getMyId();
              const pName = esc(p.name);
              const pId = esc(p.id);
              const pAvatar = safeAsset(p.avatar, h.avatar);
              const pSprite = safeAsset(p.sprite, h.sprite);
              return `
                <div class="mp-seat-card filled ${isMe ? 'is-me' : ''}" data-mp-seat="${pId}" style="border-color:${p.ready ? safeColor(h.color) : '#5a4e46'}">
                  <div class="mp-seat-top">
                    <span class="mp-seat-num">P${seatIdx + 1} ${seatIdx === 0 ? '👑房主' : (p.isBot ? '🤖AI' : '')}</span>
                    ${isHost && !isMe ? `<button class="mp-kick-btn" data-kick="${pId}">✕</button>` : ''}
                  </div>
                  <div class="mp-avatar-ring" style="border-color:${safeColor(h.color)}">
                    <img src="${pAvatar}" alt="${pName}" />
                  </div>
                  <div class="mp-seat-name">${pName} ${isMe ? '(你)' : ''}</div>
                  <div class="mp-seat-hero" style="color:${safeColor(h.color)}">${esc(h.name)} · ♥${safeNum(h.maxHp)}</div>
                  ${isMe ? `
                    <div class="mp-mini-hero-switch">
                      ${heroes.map(opt => `<img src="${safeAsset(opt.avatar, h.avatar)}" data-sw-hero="${esc(opt.id)}" class="${opt.id === p.heroId ? 'active' : ''}" title="${esc(opt.name)}" />`).join('')}
                    </div>
                  ` : `<img src="${pSprite}" class="mp-seat-sprite" alt="" />`}
                  <div class="mp-ready-pill ${p.ready ? 'ready' : ''}">${p.ready ? '✓ 已准备' : '等待准备'}</div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Bottom Bar: Emote Strip + Action Buttons -->
          <div class="mp-lobby-footer">
            <div class="mp-emote-bar">
              <span style="font-size:12px;color:#b8afa0;margin-right:4px;">快捷表情：</span>
              ${DATA.EMOTES.map(em => `<button class="mp-emote-btn" data-emote="${em.id}" title="${em.label}"><img src="${em.icon}" alt="${em.label}" /></button>`).join('')}
            </div>

            <div style="display:flex;gap:12px;align-items:center;">
              ${!isHost && me ? `<button class="gothic-btn ${me.ready ? 'secondary' : 'emerald'}" id="btn-toggle-ready">${me.ready ? '取消准备' : '✓ 准备就绪'}</button>` : ''}
              ${isHost ? `<button class="gothic-btn" id="btn-start-mp">⚔ 开始${room.mode === 'coop' ? '四人合作爬塔' : '尖塔竞技场对决'} (${room.players.length}/4)</button>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-copy-code').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(room.code).catch(() => {});
      ui().showToast(`房间号 #${room.code} 已复制！`);
    };
    document.getElementById('btn-leave-room').onclick = () => MP.leaveRoom();
    const mc = document.getElementById('btn-mode-coop');
    const mp = document.getElementById('btn-mode-pvp');
    if (mc) mc.onclick = () => MP.setMode('coop');
    if (mp) mp.onclick = () => MP.setMode('pvp');
    document.querySelectorAll('[data-add-bot]').forEach(b => b.onclick = () => { Audio.play('click'); MP.addBot(); });
    document.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => MP.removePlayer(b.dataset.kick));
    document.querySelectorAll('[data-sw-hero]').forEach(img => img.onclick = () => { Audio.play('click'); MP.selectHero(img.dataset.swHero); });
    document.querySelectorAll('[data-emote]').forEach(btn => btn.onclick = () => MP.sendEmote(btn.dataset.emote));
    const rdyBtn = document.getElementById('btn-toggle-ready');
    if (rdyBtn) rdyBtn.onclick = () => { Audio.play('click'); MP.toggleReady(); };
    const startBtn = document.getElementById('btn-start-mp');
    if (startBtn) startBtn.onclick = () => MP.startMatch();
  }

  // ==================== DRAMATIC GOTHIC VS MATCHMAKING SPLASH ====================
  function renderVsSplash(room) {
    const isCoop = room.mode === 'coop';
    const boss = DATA.ENEMIES.cursed_golem;
    const leftTeam = isCoop ? room.players : room.players.slice(0, Math.ceil(room.players.length / 2));
    const rightTeam = isCoop ? null : room.players.slice(Math.ceil(room.players.length / 2));

    $root.innerHTML = `
      <div class="mp-vs-splash">
        <div class="mp-vs-side">
          ${leftTeam.map(p => {
            const h = safeHero(p.heroId);
            const col = safeColor(p.color, h.color);
            return `
              <div class="mp-vs-player">
                <div class="mp-avatar-ring lg" style="border-color:${col}"><img src="${safeAsset(p.avatar, h.avatar)}" alt="${esc(p.name)}" /></div>
                <div class="mp-vs-pname">${esc(p.name)}</div>
                <div style="font-size:12px;color:${col}">${esc(h.name)}</div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="mp-vs-center">
          <img src="assets/mp/ui_vs_shield.png" alt="VS" class="mp-vs-emblem" />
          <div class="mp-vs-banner-text">${isCoop ? '四人合作 · 远征启程' : '尖塔竞技场 · 胜者为王'}</div>
        </div>

        <div class="mp-vs-side">
          ${isCoop ? `
            <div class="mp-vs-player">
              <img src="${safeAsset(boss.sprite, 'assets/enemies/cursed_golem.png')}" alt="${esc(boss.name)}" style="width:185px;height:185px;object-fit:contain;filter:drop-shadow(0 0 22px rgba(232,65,24,0.7));" />
              <div class="mp-vs-pname" style="color:#ff6b57;">深渊尖塔军团</div>
              <div style="font-size:12px;color:#d6ccba;">诅咒魔像 · 幽魂巫妖王</div>
            </div>
          ` : rightTeam.map(p => {
            const h = safeHero(p.heroId);
            const col = safeColor(p.color, h.color);
            return `
              <div class="mp-vs-player">
                <div class="mp-avatar-ring lg" style="border-color:${col}"><img src="${safeAsset(p.avatar, h.avatar)}" alt="${esc(p.name)}" /></div>
                <div class="mp-vs-pname">${esc(p.name)}</div>
                <div style="font-size:12px;color:${col}">${esc(h.name)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // ==================== SHARED TOP 4-PLAYER PARTY BAR ====================
  function buildPartyBarHtml(room) {
    const showTimer = room.phase === 'combat' && room.turnPhase === 'players';
    return `
      <header class="mp-party-bar">
        <div class="mp-party-seats">
          ${room.players.map((p, i) => {
            const h = safeHero(p.heroId);
            const hp = safeNum(p.hp), maxHp = Math.max(1, safeNum(p.maxHp, 80)), blk = safeNum(p.block);
            const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
            const isMe = p.id === MP.getMyId();
            const statusFlag = room.phase === 'combat'
              ? (p.downed ? '💀倒地' : (p.turnDone ? '✓就绪' : `⚡${safeNum(p.energy)}`))
              : (room.phase === 'map' ? (p.mapVote ? '✓已投票' : '选路中') : `✦${safeNum(p.gold)}`);
            return `
              <div class="mp-hud-player ${isMe ? 'me' : ''} ${p.downed ? 'downed' : ''} ${p.turnDone ? 'done' : ''}" data-mp-seat="${esc(p.id)}">
                <div class="mp-hud-av" style="border-color:${safeColor(p.color, h.color)}">
                  <img src="${safeAsset(p.avatar, h.avatar)}" alt="${esc(p.name)}" />
                </div>
                <div class="mp-hud-meta">
                  <div class="mp-hud-pname">${esc(p.name)}${isMe ? '(你)' : ''} <span class="mp-hud-flag">${statusFlag}</span></div>
                  <div class="mp-hud-hpbar">
                    <div class="mp-hud-hpfill" style="width:${pct}%"></div>
                    <span>♥ ${hp}/${maxHp}${blk > 0 ? ` 🛡${blk}` : ''}</span>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="mp-bar-right">
          ${showTimer ? `
            <div class="mp-timer-pill ${safeNum(room.turnSecLeft) <= 10 ? 'urgent' : ''}" id="mp-timer-pill">
              <img src="assets/mp/ui_hourglass.png" alt="Timer" />
              <span id="mp-timer-val">${safeNum(room.turnSecLeft)}s</span>
            </div>
          ` : `<div class="mp-room-badge">#${esc(room.code)} · 第${safeNum(room.act, 1)}幕 ${safeNum(room.floor)}F</div>`}
          <img src="assets/mp/ui_signal.png" alt="Signal" class="mp-signal-icon" title="联机同步正常" />
          <button class="hud-btn" id="mp-btn-perf" title="流畅模式（关闭多余粒子与晃动动画）">${VFX.isPerfMode() ? '⚡流畅' : '✨画质'}</button>
          <button class="hud-btn" id="mp-btn-bgm">${Audio.isBgmMuted() ? '🎵✕' : '🎵'}</button>
          <button class="hud-btn" id="mp-btn-sfx">${Audio.isSfxMuted() ? '🔇' : '🔊'}</button>
          <button class="hud-btn" id="mp-btn-leave">退出</button>
        </div>
      </header>
    `;
  }

  function wirePartyBarButtons() {
    const pf = document.getElementById('mp-btn-perf');
    const b = document.getElementById('mp-btn-bgm');
    const s = document.getElementById('mp-btn-sfx');
    const l = document.getElementById('mp-btn-leave');
    if (pf) pf.onclick = () => {
      const on = VFX.setPerfMode(!VFX.isPerfMode());
      pf.textContent = on ? '⚡流畅' : '✨画质';
    };
    if (b) b.onclick = () => { Audio.toggleBgm(); b.textContent = Audio.isBgmMuted() ? '🎵✕' : '🎵'; };
    if (s) s.onclick = () => { Audio.toggleSfx(); s.textContent = Audio.isSfxMuted() ? '🔇' : '🔊'; };
    if (l) l.onclick = () => MP.leaveRoom();
  }

  // ==================== 4-PLAYER SHARED PARCHMENT SCROLL MAP ====================
  function renderCoopMap(room) {
    const map = room.map;
    const reachable = MP.getReachableNodeIds();
    const bossEnemy = room.act === 1 ? DATA.ENEMIES.cursed_golem : DATA.ENEMIES.lich_boss;
    const bgUrl = room.act === 2 ? 'assets/bg/bg_boss_sanctum.jpg' : 'assets/bg/bg_dungeon.jpg';

    const rowCount = map.rows.length;
    const boardW = 780;
    const topHeaderH = 160, bossExtraH = 128, rowStep = 128, bottomPad = 115;
    const boardH = topHeaderH + bossExtraH + Math.max(1, rowCount - 2) * rowStep + bottomPad;

    // Count votes per reachable node
    const votesByNode = {};
    room.players.forEach(p => {
      if (p.mapVote) {
        if (!votesByNode[p.mapVote]) votesByNode[p.mapVote] = [];
        votesByNode[p.mapVote].push(p);
      }
    });

    $root.innerHTML = `
      ${buildPartyBarHtml(room)}
      <div class="map-screen mp-map-screen" style="background-image:url('${bgUrl}')">
        <div class="map-scroll-viewport" id="map-viewport">
          <div class="map-scroll-assembly">
            <img class="map-roller top" src="assets/map/map_roller.png" alt="" draggable="false" />
            <div class="map-board" id="map-board" style="height:${boardH}px;">
              <div class="map-scroll-header">
                <div class="map-scroll-act">${esc(map.title)} · 四人远征</div>
                <div class="map-scroll-sub">点击红圈节点投票选路 · 全员投票后共同进发！</div>
                <div class="map-scroll-divider"></div>
              </div>
              <svg class="map-svg" id="map-svg" viewBox="0 0 ${boardW} ${boardH}" preserveAspectRatio="none"></svg>
            </div>
            <img class="map-roller bottom" src="assets/map/map_roller.png" alt="" draggable="false" />
          </div>
        </div>

        <!-- Bottom-left Emote Bar + Bottom-right Controls -->
        <div class="mp-float-emotes">
          ${DATA.EMOTES.map(em => `<button class="mp-emote-btn" data-emote="${em.id}" title="${em.label}"><img src="${em.icon}" alt="${em.label}" /></button>`).join('')}
        </div>
        <div class="map-float-controls">
          <div class="map-float-btn-row">
            <button class="map-float-btn" id="btn-scroll-boss">▲ 眺望首领</button>
            <button class="map-float-btn" id="btn-scroll-cur">▼ 当前位置</button>
          </div>
        </div>
      </div>
    `;

    wirePartyBarButtons();
    document.querySelectorAll('[data-emote]').forEach(btn => btn.onclick = () => MP.sendEmote(btn.dataset.emote));

    const viewport = document.getElementById('map-viewport');
    const board = document.getElementById('map-board');
    const svg = document.getElementById('map-svg');

    const posById = {};
    const rowYs = [];
    for (let r = 0; r < rowCount; r++) {
      const y = (r === rowCount - 1)
        ? topHeaderH + 58
        : (boardH - bottomPad) - (r / Math.max(1, rowCount - 2)) * ((boardH - bottomPad) - (topHeaderH + bossExtraH + 50));
      rowYs.push(y);
      const tick = document.createElement('div');
      tick.className = 'map-floor-tick';
      tick.style.top = (y / boardH * 100) + '%';
      tick.textContent = (r === rowCount - 1) ? 'BOSS' : `${map.rows[r][0].floor}F`;
      board.appendChild(tick);

      map.rows[r].forEach(node => {
        posById[node.id] = { x: (node.xPct / 100) * boardW, y: y + (node.yJitter || 0) };
      });
    }

    let svgHtml = '';
    map.rows.forEach((row, rIdx) => {
      row.forEach((node, cIdx) => {
        const p1 = posById[node.id];
        node.next.forEach((nid, eIdx) => {
          const p2 = posById[nid];
          const isReachEdge = (node.id === room.currentNodeId && reachable.has(nid));
          const bend = (((rIdx + cIdx + eIdx) % 2 === 0) ? 1 : -1) * (14 + ((rIdx * 7 + cIdx * 5) % 14));
          const d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${((p1.x + p2.x) * 0.5 + bend).toFixed(1)} ${((p1.y + p2.y) * 0.5).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
          if (isReachEdge) {
            svgHtml += `<path d="${d}" fill="none" stroke="rgba(245, 185, 66, 0.55)" stroke-width="8" stroke-linecap="round" />`;
            svgHtml += `<path d="${d}" fill="none" stroke="#b91c1c" stroke-width="3.6" stroke-dasharray="9 7" stroke-linecap="round" />`;
          } else {
            svgHtml += `<path d="${d}" fill="none" stroke="#3b2615" stroke-width="2.6" stroke-dasharray="7 8" stroke-linecap="round" opacity="0.62" />`;
          }
        });
      });
    });
    svg.innerHTML = svgHtml;

    let focusY = rowYs[0];
    map.rows.forEach(row => {
      row.forEach(node => {
        const meta = MapGen.NODE_META[node.type];
        const pos = posById[node.id];
        const isReach = reachable.has(node.id);
        const isCur = node.id === room.currentNodeId;
        if (isReach) focusY = Math.min(focusY, pos.y);
        if (isCur) focusY = pos.y;

        const voters = votesByNode[node.id] || [];
        const el = document.createElement('div');
        el.className = 'map-node' +
          (node.type === 'boss' ? ' boss-node' : '') +
          (isReach ? ' reachable' : '') +
          (node.visited ? ' visited' : '') +
          (isCur ? ' current' : '') +
          (!isReach && !node.visited ? ' locked' : '');
        el.style.left = (pos.x / boardW * 100) + '%';
        el.style.top = (pos.y / boardH * 100) + '%';
        el.innerHTML = `
          <img src="${safeAsset(meta.icon, 'assets/map/node_combat.png')}" alt="${esc(meta.label)}" draggable="false" />
          <div class="map-node-label">${node.type === 'boss' ? `${esc(map.bossName)} (♥${safeNum(bossEnemy.hpMax)})` : esc(meta.label)}</div>
          ${voters.length ? `<div class="mp-vote-pins">${voters.map(v => `<img src="${safeAsset(v.avatar, safeHero(v.heroId).avatar)}" style="border-color:${safeColor(v.color)}" title="${esc(v.name)}" />`).join('')}</div>` : ''}
        `;
        ui().attachTooltip(el, `第 ${node.floor} 层 · ${meta.label}`, meta.desc + (isReach ? '<br><strong style="color:#f5b942">▶ 点击投票前往</strong>' : ''));
        if (isReach) {
          el.onclick = () => {
            if (viewport.dataset.dragMoved === '1') return;
            Audio.play('click');
            MP.voteMapNode(node.id);
          };
        }
        board.appendChild(el);
      });
    });

    const scrollToActive = (instant) => {
      const targetTop = Math.max(0, focusY + 120 - viewport.clientHeight * 0.56);
      if (instant) viewport.scrollTop = targetTop;
      else viewport.scrollTo({ top: targetTop, behavior: 'smooth' });
    };
    scrollToActive(true);
    requestAnimationFrame(() => scrollToActive(true));

    let down = false, sy = 0, sTop = 0;
    viewport.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      down = true; sy = e.clientY; sTop = viewport.scrollTop;
      viewport.dataset.dragMoved = '0'; viewport.classList.add('dragging');
    });
    const mv = e => { if (!down) return; if (Math.abs(e.clientY - sy) > 6) viewport.dataset.dragMoved = '1'; viewport.scrollTop = sTop - (e.clientY - sy); };
    const up = () => { if (!down) return; down = false; viewport.classList.remove('dragging'); setTimeout(() => viewport.dataset.dragMoved = '0', 40); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
    mpMapPanCleanup = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };

    document.getElementById('btn-scroll-boss').onclick = () => viewport.scrollTo({ top: 0, behavior: 'smooth' });
    document.getElementById('btn-scroll-cur').onclick = () => scrollToActive(false);
  }

  // ==================== 4-PLAYER CO-OP & PVP COMBAT SCREEN ====================
  function renderMpCombat(room) {
    const me = room.players.find(p => p.id === MP.getMyId()) || room.players[0];
    const isCoop = room.mode === 'coop';
    const allies = isCoop ? room.players.filter(p => p.id !== me.id) : [];
    const rivals = isCoop ? [] : room.players.filter(p => p.id !== me.id);
    const meHero = safeHero(me.heroId);
    const myHp = safeNum(me.hp), myMaxHp = Math.max(1, safeNum(me.maxHp, 80)), myBlk = safeNum(me.block);
    const myPct = Math.max(0, Math.min(100, (myHp / myMaxHp) * 100));

    $root.innerHTML = `
      ${buildPartyBarHtml(room)}
      <div class="combat-screen mp-combat-screen" style="background-image:url('${safeAsset(room.bg, 'assets/bg/bg_dungeon.jpg')}')">
        <!-- Live Action Feed -->
        <div class="mp-feed-box">
          ${(Array.isArray(room.feed) ? room.feed : []).slice(-4).map(line => `<div class="mp-feed-line">${esc(line)}</div>`).join('')}
        </div>

        <div class="battlefield mp-battlefield">
          <!-- Left Side: My Hero + Compact Co-op Allies -->
          <div class="mp-allies-stage">
            <div class="unit-wrap hero-unit ${me.downed ? 'dead' : ''}" data-mp-unit="${esc(me.id)}">
              <div class="unit-ground-shadow"></div>
              <div class="unit-sprite-box">
                <img class="unit-sprite" src="${safeAsset(me.sprite, meHero.sprite)}" alt="${esc(me.name)}" />
              </div>
              <div class="unit-name" style="color:${safeColor(me.color, meHero.color)}">${esc(me.name)} (你)</div>
              <div class="hp-bar-row">
                ${myBlk > 0 ? `<div class="block-shield-badge">${myBlk}</div>` : ''}
                <div class="hp-bar-track ${myBlk > 0 ? 'has-block' : ''}">
                  <div class="hp-bar-fill" style="width:${myPct}%"></div>
                  <div class="hp-bar-text">${myHp} / ${myMaxHp}</div>
                </div>
              </div>
              <div class="status-row">${renderMiniStatusHtml(me.status)}</div>
            </div>

            ${allies.length ? `
              <div class="mp-allies-backrow">
                ${allies.map(al => {
                  const ah = safeHero(al.heroId);
                  const alHp = safeNum(al.hp), alMax = Math.max(1, safeNum(al.maxHp, 80)), alBlk = safeNum(al.block);
                  const ap = Math.max(0, Math.min(100, (alHp / alMax) * 100));
                  return `
                    <div class="mp-ally-mini ${al.downed ? 'downed' : ''}" data-mp-unit="${esc(al.id)}">
                      <div class="unit-sprite-box"><img class="unit-sprite" src="${safeAsset(al.sprite, ah.sprite)}" alt="${esc(al.name)}" /></div>
                      <div class="unit-name" style="font-size:11.5px;color:${safeColor(al.color, ah.color)}">${esc(al.name)}${al.turnDone ? ' ✓' : ''}</div>
                      <div class="hp-bar-row" style="width:118px;">
                        ${alBlk > 0 ? `<div class="block-shield-badge" style="min-width:24px;height:24px;font-size:11px;">${alBlk}</div>` : ''}
                        <div class="hp-bar-track" style="height:16px;">
                          <div class="hp-bar-fill" style="width:${ap}%"></div>
                          <div class="hp-bar-text" style="font-size:10.5px;">${alHp}/${alMax}</div>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>

          <!-- Right Side: Scaled Enemies (Co-op) OR Rival Players (PvP!) -->
          <div class="enemies-row" id="mp-targets-row"></div>
        </div>

        <!-- Bottom Console + Emote Sticker Strip -->
        <div class="combat-console">
          <div class="console-side">
            <div class="mp-combat-emotes">
              ${DATA.EMOTES.map(em => `<button class="mp-emote-btn sm" data-emote="${em.id}" title="${em.label}"><img src="${em.icon}" alt="${em.label}" /></button>`).join('')}
            </div>
            <div class="energy-orb-box ${me.energy === 0 ? 'empty' : ''}">
              <img src="assets/ui/energy_orb.png" alt="Energy" />
              <div class="energy-orb-text">${me.energy}/${me.maxEnergy}</div>
            </div>
            <div class="pile-row">
              <button class="pile-btn" id="mp-btn-draw">抽牌 <span class="pile-count">${me.drawPile.length}</span></button>
            </div>
          </div>

          <div class="hand-zone" id="mp-hand-zone"></div>

          <div class="console-side">
            <div class="end-turn-wrap ${room.turnPhase !== 'players' || me.turnDone || me.downed ? 'disabled' : ''}" id="mp-btn-end">
              <img src="assets/ui/end_turn_btn.png" alt="End Turn" />
              <div class="end-turn-label">${me.downed ? '已倒地' : (me.turnDone ? '等待队友' : '结束回合')}</div>
            </div>
            <div class="pile-row">
              <button class="pile-btn" id="mp-btn-discard">弃牌 <span class="pile-count">${me.discardPile.length}</span></button>
            </div>
          </div>
        </div>
      </div>
    `;

    wirePartyBarButtons();
    document.querySelectorAll('[data-emote]').forEach(btn => btn.onclick = () => MP.sendEmote(btn.dataset.emote));

    // Render Right Targets (Enemies or PvP Rivals)
    const $tRow = document.getElementById('mp-targets-row');
    if (isCoop) {
      room.enemies.forEach(en => {
        const pct = Math.max(0, Math.min(100, (en.hp / en.maxHp) * 100));
        const targetPlayer = en.targetPlayerId === 'all' ? null : room.players.find(p => p.id === en.targetPlayerId);
        const intentBadge = renderMpEnemyIntent(en, targetPlayer);
        const wrap = document.createElement('div');
        wrap.className = 'unit-wrap enemy-unit mp-targetable' + (en.dead ? ' dead' : '');
        wrap.dataset.mpUnit = en.uid;
        wrap.dataset.targetId = en.uid;
        const enHp = safeNum(en.hp), enMax = Math.max(1, safeNum(en.maxHp, 40)), enBlk = safeNum(en.block);
        const enScale = Math.max(0.6, Math.min(1.6, safeNum(en.scale, 1)));
        wrap.innerHTML = `
          ${intentBadge && !en.dead ? intentBadge : '<div style="height:36px"></div>'}
          <div class="unit-ground-shadow"></div>
          <div class="unit-sprite-box">
            <img class="unit-sprite" src="${safeAsset(en.sprite, 'assets/enemies/bandit.png')}" alt="${esc(en.name)}" style="max-height:${Math.round(210 * enScale)}px;max-width:${Math.round(230 * enScale)}px;" />
          </div>
          <div class="unit-name">${esc(en.name)}</div>
          <div class="hp-bar-row">
            ${enBlk > 0 ? `<div class="block-shield-badge">${enBlk}</div>` : ''}
            <div class="hp-bar-track ${enBlk > 0 ? 'has-block' : ''}">
              <div class="hp-bar-fill" style="width:${pct}%"></div>
              <div class="hp-bar-text">${enHp} / ${enMax}</div>
            </div>
          </div>
          <div class="status-row">${renderMiniStatusHtml(en.status)}</div>
        `;
        wrap.onclick = () => {
          if (en.dead || !selectedCardUid) return;
          const uid = selectedCardUid;
          clearTargeting();
          MP.playCard(uid, en.uid);
        };
        $tRow.appendChild(wrap);
      });
    } else {
      // PvP Rival Players on the right (flipped facing left toward you!)
      rivals.forEach(rv => {
        const pct = Math.max(0, Math.min(100, (rv.hp / rv.maxHp) * 100));
        const wrap = document.createElement('div');
        wrap.className = 'unit-wrap enemy-unit mp-targetable mp-pvp-rival' + (rv.downed ? ' dead' : '');
        wrap.dataset.mpUnit = rv.id;
        wrap.dataset.targetId = rv.id;
        const rh = safeHero(rv.heroId);
        const rvHp = safeNum(rv.hp), rvMax = Math.max(1, safeNum(rv.maxHp, 80)), rvBlk = safeNum(rv.block);
        wrap.innerHTML = `
          <div class="intent-badge intent-buff">
            <img src="${safeAsset(rv.avatar, rh.avatar)}" style="border-radius:50%;" />
            <span>${rv.turnDone ? '✓ 已出手' : `⚡${safeNum(rv.energy)} 思考中`}</span>
          </div>
          <div class="unit-ground-shadow"></div>
          <div class="unit-sprite-box">
            <img class="unit-sprite mp-flip-left" src="${safeAsset(rv.sprite, rh.sprite)}" alt="${esc(rv.name)}" />
          </div>
          <div class="unit-name" style="color:${safeColor(rv.color, rh.color)}">${esc(rv.name)}</div>
          <div class="hp-bar-row">
            ${rvBlk > 0 ? `<div class="block-shield-badge">${rvBlk}</div>` : ''}
            <div class="hp-bar-track ${rvBlk > 0 ? 'has-block' : ''}">
              <div class="hp-bar-fill" style="width:${pct}%"></div>
              <div class="hp-bar-text">${rvHp} / ${rvMax}</div>
            </div>
          </div>
          <div class="status-row">${renderMiniStatusHtml(rv.status)}</div>
        `;
        wrap.onclick = () => {
          if (rv.downed || !selectedCardUid) return;
          const uid = selectedCardUid;
          clearTargeting();
          MP.playCard(uid, rv.id);
        };
        $tRow.appendChild(wrap);
      });
    }

    // Render My Hand
    const $hand = document.getElementById('mp-hand-zone');
    const handCards = me.hand.map(MP.hydrateCard);
    const n = handCards.length;
    const overlap = n > 7 ? -46 : (n > 5 ? -30 : -16);
    handCards.forEach((card, i) => {
      const mid = (n - 1) / 2;
      const offset = i - mid;
      const rot = n <= 1 ? 0 : offset * Math.min(4.2, 22 / n);
      const arcY = Math.abs(offset) * Math.abs(offset) * (n > 5 ? 3.5 : 4.5);
      const canPlay = room.turnPhase === 'players' && !me.turnDone && !me.downed && !card.unplayable && card.cost >= 0 && card.cost <= me.energy;

      const el = ui().createCardElement(card, { inCombat: false, keyHint: i < 9 ? (i + 1) : '' });
      el.classList.toggle('playable', canPlay);
      el.classList.toggle('unplayable', !canPlay);
      el.style.setProperty('--arc-rot', rot.toFixed(2) + 'deg');
      el.style.setProperty('--arc-y', arcY.toFixed(1) + 'px');
      el.style.setProperty('--overlap', overlap + 'px');
      el.style.zIndex = 10 + i;

      el.addEventListener('mouseenter', () => { if (!draggingCardUid) Audio.play('hover'); });
      el.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        if (!canPlay) {
          Audio.play('click');
          ui().showToast(me.turnDone ? '你已结束本回合，等待队友…' : '能量不足或无法打出！');
          return;
        }
        e.preventDefault();
        clearTargeting();
        draggingCardUid = card.uid;
        const r = el.getBoundingClientRect();
        dragOrigin = { x: r.left + r.width / 2, y: r.top + r.height * 0.35 };
        if (card.target === 'enemy') {
          document.querySelectorAll('.mp-targetable:not(.dead)').forEach(t => t.classList.add('targetable'));
        }
      });

      $hand.appendChild(el);
    });

    document.getElementById('mp-btn-end').onclick = () => {
      if (room.turnPhase === 'players' && !me.turnDone && !me.downed) {
        Audio.play('turn_end');
        clearTargeting();
        MP.endTurn();
      }
    };
    document.getElementById('mp-btn-draw').onclick = () => ui().openCardGridModal(`抽牌堆 (${me.drawPile.length})`, me.drawPile.map(MP.hydrateCard));
    document.getElementById('mp-btn-discard').onclick = () => ui().openCardGridModal(`弃牌堆 (${me.discardPile.length})`, me.discardPile.map(MP.hydrateCard));
  }

  function renderMiniStatusHtml(st) {
    if (!st) return '';
    let h = '';
    if (safeNum(st.strength))   h += `<div class="status-chip buff"><img src="assets/ui/icon_strength.png"/><span>${safeNum(st.strength)}</span></div>`;
    if (safeNum(st.dexterity))  h += `<div class="status-chip buff"><img src="assets/ui/icon_dexterity.png"/><span>${safeNum(st.dexterity)}</span></div>`;
    if (safeNum(st.vulnerable)) h += `<div class="status-chip debuff"><img src="assets/ui/icon_vulnerable.png"/><span>${safeNum(st.vulnerable)}</span></div>`;
    if (safeNum(st.weak))       h += `<div class="status-chip debuff"><img src="assets/ui/icon_weak.png"/><span>${safeNum(st.weak)}</span></div>`;
    if (safeNum(st.poison))     h += `<div class="status-chip poison"><img src="assets/ui/icon_poison.png"/><span>${safeNum(st.poison)}</span></div>`;
    return h;
  }

  function renderMpEnemyIntent(en, targetPlayer) {
    const it = en.intent;
    if (!it) return '';
    const whoHtml = en.targetPlayerId === 'all'
      ? `<span style="font-size:11px;color:#ffd166;">→全队</span>`
      : (targetPlayer ? `<img src="${safeAsset(targetPlayer.avatar, safeHero(targetPlayer.heroId).avatar)}" style="width:18px;height:18px;border-radius:50%;border:1px solid ${safeColor(targetPlayer.color)};" title="瞄准 ${esc(targetPlayer.name)}" />` : '');
    if (safeNum(it.damage)) {
      const hits = safeNum(it.hits, 1);
      const d = safeNum(it.damage) + safeNum(en.status && en.status.strength);
      return `<div class="intent-badge intent-attack"><img src="assets/ui/icon_strength.png" /><span>${hits > 1 ? `${d}×${hits}` : d}</span>${whoHtml}</div>`;
    }
    return `<div class="intent-badge intent-buff"><img src="assets/ui/icon_energy.png" /><span>${esc(it.name || '蓄力')}</span></div>`;
  }

  // ==================== MP DRAG & KEYBOARD CONTROLS ====================
  function findTargetAtPoint(x, y) {
    let bestId = null;
    let bestDist = Infinity;
    const pad = 24;
    document.querySelectorAll('.mp-targetable:not(.dead)').forEach(el => {
      const r = el.getBoundingClientRect();
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const d = Math.hypot(x - cx, y - cy);
        if (d < bestDist) {
          bestDist = d;
          bestId = el.dataset.targetId;
        }
      }
    });
    return bestId;
  }

  function onMouseMove(e) {
    if (!active) return;
    const room = MP.getRoom();
    if (!room || room.phase !== 'combat' || (!draggingCardUid && !selectedCardUid)) return;

    const found = findTargetAtPoint(e.clientX, e.clientY);
    document.querySelectorAll('.mp-targetable:not(.dead)').forEach(el => {
      el.classList.toggle('target-hover', !!found && el.dataset.targetId === found);
    });
    hoveredTargetId = found;

    if (dragOrigin) {
      const me = room.players.find(p => p.id === MP.getMyId());
      const activeUid = draggingCardUid || selectedCardUid;
      const mc = me && me.hand.find(c => c.uid === activeUid);
      const card = mc ? MP.hydrateCard(mc) : null;
      const valid = card && card.target !== 'enemy' ? (e.clientY < window.innerHeight - 235) : !!found;
      VFX.setTargetArrow({ x1: dragOrigin.x, y1: dragOrigin.y, x2: e.clientX, y2: e.clientY, valid });
    }
  }

  function onMouseUp(e) {
    if (!active || !draggingCardUid) return;
    const room = MP.getRoom();
    const uid = draggingCardUid;
    draggingCardUid = null;
    if (!room || room.phase !== 'combat') { clearTargeting(); return; }

    const me = room.players.find(p => p.id === MP.getMyId());
    const mc = me && me.hand.find(c => c.uid === uid);
    if (!mc) { clearTargeting(); return; }
    const card = MP.hydrateCard(mc);
    const dist = dragOrigin ? Math.hypot(e.clientX - dragOrigin.x, e.clientY - dragOrigin.y) : 0;

    const aliveTargets = room.mode === 'coop'
      ? room.enemies.filter(x => !x.dead)
      : room.players.filter(x => x.id !== me.id && !x.downed);

    if (dist > 42) {
      if (card.target === 'enemy') {
        const targetId = findTargetAtPoint(e.clientX, e.clientY) || hoveredTargetId;
        if (targetId) { clearTargeting(); MP.playCard(uid, targetId); return; }
        if (aliveTargets.length === 1 && e.clientY < window.innerHeight - 245) {
          clearTargeting(); MP.playCard(uid, aliveTargets[0].uid || aliveTargets[0].id); return;
        }
        clearTargeting(); return;
      } else {
        if (e.clientY < window.innerHeight - 220) { clearTargeting(); MP.playCard(uid, null); return; }
        clearTargeting(); return;
      }
    }

    // Simple click
    if (card.target !== 'enemy' || aliveTargets.length === 1) {
      clearTargeting();
      MP.playCard(uid, aliveTargets[0] ? (aliveTargets[0].uid || aliveTargets[0].id) : null);
      return;
    }
    selectedCardUid = uid;
    document.querySelectorAll('.mp-targetable:not(.dead)').forEach(t => t.classList.add('targetable'));
    const cardEl = document.querySelector(`.hand-zone .card[data-uid="${uid}"]`);
    if (cardEl) cardEl.classList.add('selected');
  }

  function onKeyDown(e) {
    if (!active) return;
    const room = MP.getRoom();
    if (!room || room.phase !== 'combat' || room.turnPhase !== 'players') return;
    if (e.key === 'Escape') { clearTargeting(); return; }
    const me = room.players.find(p => p.id === MP.getMyId());
    if (!me || me.turnDone || me.downed) return;
    if (e.key === 'e' || e.key === 'E' || e.code === 'Space') {
      e.preventDefault();
      Audio.play('turn_end');
      clearTargeting();
      MP.endTurn();
    }
  }

  // ==================== CO-OP REWARD, REST & MATCH END ====================
  function renderMpReward(room) {
    const me = room.players.find(p => p.id === MP.getMyId()) || room.players[0];
    const cards = (me.rewardChoices || []).map(MP.hydrateCard);
    $root.innerHTML = `
      ${buildPartyBarHtml(room)}
      <div class="room-screen">
        <div class="gothic-panel">
          <div class="panel-header">
            <div class="panel-title">小队战利品 · 个人抓牌</div>
            <button class="gothic-btn secondary" id="mp-skip-reward" ${me.rewardDone ? 'disabled' : ''}>${me.rewardDone ? '等待队友选牌…' : '跳过选牌'}</button>
          </div>
          <div class="shop-section-title">${me.rewardDone ? '✓ 你已完成选牌，等待其他队友…' : '挑选 1 张属于你的职业卡牌加入牌组：'}</div>
          <div class="reward-cards-row" id="mp-reward-cards"></div>
        </div>
      </div>
    `;
    wirePartyBarButtons();
    const $rc = document.getElementById('mp-reward-cards');
    cards.forEach(c => {
      const el = ui().createCardElement(c, { inCombat: false });
      if (me.rewardDone) { el.style.opacity = '0.35'; el.style.pointerEvents = 'none'; }
      else el.onclick = () => { Audio.play('card_draw'); MP.pickRewardCard(c.uid); };
      $rc.appendChild(el);
    });
    document.getElementById('mp-skip-reward').onclick = () => MP.skipReward();
  }

  function renderMpRest(room) {
    const me = room.players.find(p => p.id === MP.getMyId()) || room.players[0];
    const healAmt = Math.round(me.maxHp * 0.35);
    const upgradable = me.deck.map(MP.hydrateCard).filter(c => !c.upgraded && c.upgrade);

    $root.innerHTML = `
      ${buildPartyBarHtml(room)}
      <div class="room-screen">
        <div class="gothic-panel">
          <div class="panel-header">
            <div class="panel-title">小队营火休整处</div>
            <div style="font-size:13px;color:#b8afa0;">${me.restDone ? '✓ 已完成休整，等待其他队友…' : '每位玩家各自选择疗伤或强化卡牌'}</div>
          </div>
          <div class="rest-options" style="${me.restDone ? 'opacity:0.4;pointer-events:none;' : ''}">
            <div class="rest-card" id="mp-rest-heal">
              <img src="assets/map/node_rest.png" alt="Rest" />
              <div style="font-size:22px;font-weight:900;color:#55efc4;">营火疗伤</div>
              <div style="font-size:14px;color:#d6ccba;">回复 <strong style="color:#55efc4">+${healAmt} 生命</strong></div>
            </div>
            <div class="rest-card" id="mp-rest-upg" style="${upgradable.length === 0 ? 'opacity:0.4;pointer-events:none;' : ''}">
              <img src="assets/cards/heavy_bash.jpg" alt="Smith" style="border-radius:10px;border:2px solid #c9973e" />
              <div style="font-size:22px;font-weight:900;color:#f5b942;">铁砧锻造</div>
              <div style="font-size:14px;color:#d6ccba;">强化牌组中 1 张卡牌为「+」</div>
            </div>
          </div>
        </div>
      </div>
    `;
    wirePartyBarButtons();
    document.getElementById('mp-rest-heal').onclick = () => { Audio.play('heal'); MP.doRestChoice('heal', null); };
    document.getElementById('mp-rest-upg').onclick = () => {
      ui().openCardPickerModal('选择一张卡牌强化', upgradable, card => {
        ui().closeModal();
        Audio.play('power');
        MP.doRestChoice('upgrade', card.uid);
      }, true);
    };
  }

  function renderMpEnd(room) {
    const win = room.phase === 'victory';
    const winner = room.winnerId ? room.players.find(p => p.id === room.winnerId) : null;
    $root.innerHTML = `
      <div class="room-screen">
        <div class="gothic-panel" style="text-align:center;border-color:${win ? '#f5b942' : '#c0392b'}">
          <img src="assets/mp/ui_vs_shield.png" alt="" style="width:92px;height:92px;margin:0 auto;object-fit:contain;" />
          <div class="panel-title" style="font-size:36px;color:${win ? '#ffe08a' : '#ff5252'}">
            ${room.mode === 'pvp'
              ? (winner ? `👑 冠军：${esc(winner.name)}！` : '⚔️ 战局终结')
              : (win ? '👑 四人小队征服深渊尖塔！' : '💀 小队全员陨落')}
          </div>
          <div class="mp-seats-grid">
            ${room.players.map(p => {
              const h = safeHero(p.heroId);
              const col = safeColor(p.color, h.color);
              return `
                <div class="mp-seat-card filled" style="border-color:${p.id === room.winnerId ? '#f5b942' : col}">
                  <div class="mp-avatar-ring" style="border-color:${col}"><img src="${safeAsset(p.avatar, h.avatar)}" alt="${esc(p.name)}" /></div>
                  <div class="mp-seat-name">${esc(p.name)}</div>
                  <div style="font-size:12px;color:#b8afa0;">累计输出 <strong style="color:#ff7b54">${safeNum(p.dmgDealt)}</strong></div>
                  <div style="font-size:12px;color:#7bed9f;">剩余生命 ${safeNum(p.hp)}/${safeNum(p.maxHp)}</div>
                </div>
              `;
            }).join('')}
          </div>
          <div style="display:flex;justify-content:center;gap:14px;margin-top:8px;">
            ${MP.isHost() ? `<button class="gothic-btn" id="mp-btn-rematch">⚔ 原班人马再来一局</button>` : ''}
            <button class="gothic-btn secondary" id="mp-btn-exit-end">返回标题</button>
          </div>
        </div>
      </div>
    `;
    const rm = document.getElementById('mp-btn-rematch');
    if (rm) rm.onclick = () => MP.startMatch();
    document.getElementById('mp-btn-exit-end').onclick = () => MP.leaveRoom();
  }

  window.addEventListener('DOMContentLoaded', init);

  return {
    openLobbyHub,
    activateRoomView() { active = true; }
  };
})();
