"use strict";
/* BROSTRIKE (武装突击队) Main Orchestrator:
 * - Dynamic integer-crisp horizontal viewport expansion (zero left/right sidebars)
 * - Pure-code procedural pixel art pipeline (TileRenderer, SpriteRenderer, VFXManager, PortraitRenderer, HudRenderer)
 * - Zero external PNGs, zero createRadialGradient, zero shadowBlur
 * - Input handling, Solo 60Hz loop & 4-Player Chatroom WS bridge
 */
(() => {
    "use strict";
    const SIM = window.BroStrikeSim;
    const AUDIO = window.BroAudio;
    const PAL = window.BroStrikePalette;
    const TILES = window.BroStrikeTileRenderer;
    const SPRITES = window.BroStrikeSpriteRenderer;
    const VFX = window.BroStrikeVFXManager;
    const PORTRAITS = window.BroStrikePortraitRenderer;
    const HUD = window.BroStrikeHudRenderer;
    const canvas = document.getElementById("bs-canvas");
    const stageEl = document.querySelector(".bs-stage");
    const ctx = canvas.getContext("2d");
    // Dynamic viewport dimensions aligned to crisp pixel grid (no letterbox sidebars!)
    let viewW = SIM.VIEW_W;
    let viewH = SIM.VIEW_H;
    function syncViewportSize() {
        if (!stageEl || !canvas)
            return;
        const cw = stageEl.clientWidth || 1280;
        const ch = stageEl.clientHeight || 720;
        if (cw <= 0 || ch <= 0)
            return;
        const aspect = cw / ch;
        const active = typeof soloState !== "undefined" ? (mode === "solo" ? soloState : (mode === "online_play" ? onlineView : previewState)) : null;
        const mapW = ((active && active.cols) || 192) * SIM.TILE;
        const mapH = ((active && active.rows) || 48) * SIM.TILE;
        let nextW = SIM.VIEW_W;
        let nextH = SIM.VIEW_H;
        if (aspect >= 1.18) {
            nextH = SIM.VIEW_H;
            nextW = Math.max(440, Math.min(mapW, Math.round(nextH * aspect)));
        }
        else {
            // Portrait mobile: keep 1:1 square pixels (288px = 18 tiles wide) and extend sky/bedrock vertically
            nextW = 288;
            nextH = Math.max(mapH, Math.round(nextW / aspect));
        }
        if (canvas.width !== nextW || canvas.height !== nextH) {
            canvas.width = nextW;
            canvas.height = nextH;
            viewW = nextW;
            viewH = nextH;
            ctx.imageSmoothingEnabled = false;
        }
    }
    // UI Overlays & Elements
    const bannerEl = document.getElementById("bs-banner");
    const lobbyOverlay = document.getElementById("bs-lobby-overlay");
    const roomOverlay = document.getElementById("bs-room-overlay");
    const endOverlay = document.getElementById("bs-end-overlay");
    const lockOverlay = document.getElementById("bs-lock-overlay");
    const lockMsgEl = document.getElementById("bs-lock-msg");
    const netStatusEl = document.getElementById("bs-net-status");
    const lobbyErrEl = document.getElementById("bs-lobby-error");
    const roomListEl = document.getElementById("bs-room-list");
    const rankListEl = document.getElementById("bs-rank-list");
    const heroPickerEl = document.getElementById("bs-hero-picker");
    const stagePickerEl = document.getElementById("bs-stage-picker");
    const roomTitleEl = document.getElementById("bs-room-title");
    const roomMetaEl = document.getElementById("bs-room-meta");
    const roomSlotsEl = document.getElementById("bs-room-slots");
    const roomStagesEl = document.getElementById("bs-room-stages");
    const roomHeroesEl = document.getElementById("bs-room-heroes");
    const btnRoomStart = document.getElementById("bs-btn-room-start");
    const endTitleEl = document.getElementById("bs-end-title");
    const endSubEl = document.getElementById("bs-end-sub");
    const endStatsEl = document.getElementById("bs-end-stats");
    const endPlayersEl = document.getElementById("bs-end-players");
    const btnNextStage = document.getElementById("bs-btn-next-stage");
    // App / Net State
    const isEmbed = new URLSearchParams(window.location.search).get("embed") === "chatroom";
    let isActive = !isEmbed;
    let isLocked = false;
    let protoView = false;
    let myUser = { userId: "solo_player", username: "突击先锋" };
    let selectedHero = "rambone";
    let selectedStage = 0;
    let mode = "lobby";
    let soloState = null;
    let onlineRoom = null;
    let onlineView = null;
    let lobbyData = { rooms: [], leaderboard: [], enabled: true };
    const previewState = SIM.createGameState(0, 777);
    // Per-player visual states & tracked boulder positions (zero sim.ts modifications!)
    const shootTimers = new Map();
    const prevHeroIds = new Map();
    const playerPortraitStates = new Map();
    const bulletTrails = new Map();
    const prevBoulderPos = new Map();
    const activeBulletIds = new Set();
    const seenBoulderIds = new Set();
    let volcanoGlowGrad = null;
    let volcanoGlowH = -1;
    let screenFlash = 0;
    let bannerTimer = 0;
    let endShownForPhase = "";
    let ambientTime = 0;
    // Broforce-style Insertion (Intro) & Extraction (Exit) Cutscene State
    const INTRO_DROP_AT = 0.85;
    const INTRO_END_AT = 2.05;
    let introElapsed = 99;
    let introDropDone = true;
    let introSpawnX = 64;
    let introSpawnY = 256;
    let endHoldTimer = 0;
    let lastOnlineFxBeat = -1;
    let onlineExtrapTime = 0;
    function getIntroChopperState() {
        if (introElapsed >= INTRO_END_AT || (mode !== "solo" && mode !== "online_play")) {
            return { active: false, dropping: false, x: 0, y: 0, rope: 0, tilt: 0 };
        }
        if (introElapsed < INTRO_DROP_AT) {
            const u = Math.max(0, Math.min(1, introElapsed / INTRO_DROP_AT));
            const ease = 1 - (1 - u) * (1 - u);
            return {
                active: true,
                dropping: true,
                x: introSpawnX - 72 * (1 - ease),
                y: introSpawnY - 52 - 90 * (1 - ease),
                rope: 38,
                tilt: 0.12 * (1 - ease * 0.6),
            };
        }
        const k = (introElapsed - INTRO_DROP_AT) / (INTRO_END_AT - INTRO_DROP_AT);
        return {
            active: true,
            dropping: false,
            x: introSpawnX + k * k * 195,
            y: introSpawnY - 52 - k * 145,
            rope: Math.max(0, Math.round(38 * (1 - k * 1.4))),
            tilt: 0.16,
        };
    }
    // Input State
    const keys = {
        left: false, right: false, up: false, down: false,
        jump: false, fire: false, special: false, melee: false,
    };
    let pendingJumpPress = false;
    let pendingJumpSource = "space";
    let pendingSpecialPress = false;
    let pendingMeleePress = false;
    let lastSentInput = "";
    let lastSentInputAt = 0;
    function postParent(msg) {
        if (window.parent && window.parent !== window) {
            window.parent.postMessage(msg, window.location.origin);
        }
    }
    function wsSend(wsType, payload) {
        postParent({ type: "BROSTRIKE_WS_SEND", wsType, payload: payload || {} });
    }
    function showError(msg, dur = 4200) {
        lobbyErrEl.textContent = msg || "";
        if (msg)
            setTimeout(() => { if (lobbyErrEl.textContent === msg)
                lobbyErrEl.textContent = ""; }, dur);
    }
    function showBanner(text, color = PAL.RIM_GOLD, dur = 2.4) {
        bannerEl.textContent = text;
        bannerEl.style.color = color;
        bannerEl.style.borderColor = color;
        bannerEl.classList.add("show");
        bannerTimer = dur;
    }
    function escapeHtml(s) {
        return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c] || c));
    }
    function triggerShootNear(x, y, st) {
        if (!st || !st.players)
            return;
        for (const p of st.players) {
            if (p.alive && Math.abs(p.x - x) < 28 && Math.abs(p.y - y) < 28) {
                shootTimers.set(p.userId, 0.16);
            }
        }
    }
    function processEvents(events, st) {
        if (!Array.isArray(events))
            return;
        for (const ev of events) {
            if (ev.type === "vfx" && ev.key) {
                const vx = ev.x || 0;
                const vy = ev.y || 0;
                if (ev.key.startsWith("muzzle") || ev.key === "flamethrower") {
                    VFX.triggerMuzzle(vx, vy, !!ev.flip, ev.key);
                    triggerShootNear(vx, vy, st);
                }
                else if (ev.key === "sword_slash") {
                    VFX.triggerSlash(vx, vy, !!ev.flip);
                }
                else if (ev.key === "respawn_beam") {
                    VFX.triggerBeam(vx, vy);
                }
                else if (ev.key === "hit_spark" || ev.key === "bullet_impact" || ev.key === "cartoon_pow") {
                    VFX.triggerImpact(vx, vy, ev.key, !!ev.flip);
                }
                else {
                    VFX.triggerEffect?.(ev.key, vx, vy, !!ev.flip);
                }
            }
            else if (ev.type === "debris") {
                VFX.pool.spawnDust(ev.x || 0, ev.y || 0, ev.kind || "dirt", ev.count || 5);
            }
            else if (ev.type === "sparks") {
                VFX.pool.spawnSparks(ev.x || 0, ev.y || 0, ev.count || 6, ev.dirX || 0);
            }
            else if (ev.type === "shell") {
                VFX.pool.spawnShell(ev.x || 0, ev.y || 0, ev.dir || -1);
            }
            else if (ev.type === "explode_fx") {
                const rad = ev.radius || 36;
                VFX.triggerExplosion(ev.x || 0, ev.y || 0, rad, rad >= 36);
                if (rad >= 34)
                    screenFlash = Math.max(screenFlash, rad >= 54 ? 0.28 : 0.18);
            }
            else if (ev.type === "sfx" && ev.name) {
                AUDIO.play(ev.name);
            }
            else if (ev.type === "shake") {
                VFX.addTrauma(ev.amount || 0.3);
            }
            else if (ev.type === "banner" && ev.text) {
                showBanner(ev.text, ev.color || PAL.RIM_GOLD);
            }
        }
    }
    // -------------------------------------------------------------------------
    // UI Pickers & Overlays (40x40 Code-Generated Portraits!)
    // -------------------------------------------------------------------------
    function renderHeroButtons(container, activeId, onPick) {
        container.innerHTML = "";
        for (const hid of SIM.HERO_ORDER) {
            const h = SIM.HEROES[hid];
            const cfg = PORTRAITS.getConfig(hid);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `bs-hero-btn${activeId === hid ? " active" : ""}`;
            btn.innerHTML = `<img src="${PORTRAITS.getPortraitDataUrl(hid)}" alt="${h.name}" />
        <div class="bs-hero-name" style="color:${h.color}">${h.name}</div>
        <div class="bs-hero-role">${h.weapon}</div>
        <div class="bs-hero-desc">${h.desc}</div>`;
            btn.addEventListener("click", () => onPick(hid));
            container.appendChild(btn);
        }
    }
    function renderHeroDetail(hid) {
        const detailEl = document.getElementById("bs-hero-detail");
        if (!detailEl)
            return;
        const h = SIM.HEROES[hid] || SIM.HEROES.rambone;
        const cfg = PORTRAITS.getConfig(hid);
        detailEl.innerHTML = `<img src="${PORTRAITS.getPortraitDataUrl(hid)}" alt="${h.name}" />
      <div>
        <div style="font-weight:900;font-size:13px;color:${h.color}">${h.name} · ${cfg.codename} <span style="font-size:11px;color:#ffe787">(${h.title} · HP ${h.maxHp})</span></div>
        <div style="color:#dfd7c8;margin-top:2px;">主武器：<strong>${h.weapon}</strong> ｜ 特技：<strong>${h.specialName}</strong> ｜ 近战：<strong>${h.meleeName}</strong></div>
        <div style="color:#b5adc2;margin-top:2px;">${h.desc}</div>
      </div>`;
    }
    function renderStageButtons(container, activeIdx, disabled, onPick) {
        container.innerHTML = "";
        SIM.STAGE_META.forEach((st, idx) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.disabled = !!disabled;
            btn.className = `bs-stage-pill${activeIdx === idx ? " active" : ""}`;
            const bossShort = st.subtitle.replace(/^第\d+关\s*·\s*/, "");
            btn.innerHTML = `<strong>${idx + 1}. ${st.name}</strong><span>${bossShort}</span>`;
            btn.addEventListener("click", () => onPick(idx));
            container.appendChild(btn);
        });
    }
    function syncPickers() {
        renderHeroButtons(heroPickerEl, selectedHero, (hid) => {
            selectedHero = hid;
            syncPickers();
        });
        renderHeroDetail(selectedHero);
        renderStageButtons(stagePickerEl, selectedStage, false, (idx) => {
            selectedStage = idx;
            syncPickers();
        });
    }
    function renderLobby() {
        netStatusEl.textContent = isEmbed ? (lobbyData.enabled ? "联机已连接" : "老师已暂停") : "单机模式";
        const rooms = lobbyData.rooms || [];
        if (rooms.length === 0) {
            roomListEl.innerHTML = `<div style="font-size:12px;color:#9990aa;padding:10px 4px;text-align:center;">暂无联机小队，点右上角「创建四人小队」邀请同学吧！</div>`;
        }
        else {
            roomListEl.innerHTML = "";
            for (const r of rooms) {
                const row = document.createElement("div");
                row.className = "bs-room-row";
                const statusTxt = r.status === "waiting" ? "等待出发" : (r.status === "playing" ? "激战中 · 可空降" : "已结算");
                const canJoin = r.playerCount < r.maxPlayers && r.status !== "victory" && r.status !== "defeat";
                row.innerHTML = `<div><strong>${escapeHtml(r.title)}</strong><small>${escapeHtml(r.stageName)} · ${r.playerCount}/${r.maxPlayers} 人 · ${statusTxt}</small></div>`;
                const jbtn = document.createElement("button");
                jbtn.type = "button";
                jbtn.className = "bs-btn bs-btn-coop";
                jbtn.style.padding = "5px 10px";
                jbtn.style.fontSize = "11px";
                jbtn.disabled = !canJoin;
                jbtn.textContent = r.status === "playing" ? "空降参战" : (canJoin ? "加入" : "已满");
                jbtn.addEventListener("click", () => {
                    if (!isEmbed) {
                        showError("请在聊天室中进入以使用联机小队功能。");
                        return;
                    }
                    wsSend("brostrike_join_room", { roomId: r.roomId, heroId: selectedHero });
                });
                row.appendChild(jbtn);
                roomListEl.appendChild(row);
            }
        }
        const lb = lobbyData.leaderboard || [];
        if (lb.length === 0) {
            rankListEl.innerHTML = `<div style="font-size:11px;color:#888099;">等待首支小队突破防线...</div>`;
        }
        else {
            rankListEl.innerHTML = lb.slice(0, 6).map((item, idx) => `<div class="bs-rank-row"><span>${idx + 1}. ${escapeHtml(item.name)}</span><span style="color:#ffe787">${item.clears}胜 · ${item.kills}杀 · 救${item.rescues}</span></div>`).join("");
        }
    }
    function renderWaitingRoom() {
        if (!onlineRoom)
            return;
        roomTitleEl.textContent = onlineRoom.title;
        roomMetaEl.textContent = `关卡：${onlineRoom.stageName} · ${onlineRoom.playerCount}/${onlineRoom.maxPlayers} 人（最多4人联机）`;
        const isHost = onlineRoom.hostId === myUser.userId;
        btnRoomStart.style.display = isHost ? "inline-flex" : "none";
        btnRoomStart.textContent = onlineRoom.playerCount > 1 ? "▶ 全员出发" : "▶ 立刻出发";
        roomSlotsEl.innerHTML = "";
        for (let i = 0; i < 4; i++) {
            const m = onlineRoom.members[i];
            const div = document.createElement("div");
            if (m) {
                div.className = "bs-slot filled";
                div.style.borderColor = m.color;
                const h = SIM.HEROES[m.heroId] || SIM.HEROES.rambone;
                div.innerHTML = `<img src="${PORTRAITS.getPortraitDataUrl(m.heroId)}" alt="" />
          <div style="font-size:12px;font-weight:900;color:${m.color}">P${i + 1} ${escapeHtml(m.name)}${m.isHost ? " ★" : ""}</div>
          <div style="font-size:10px;color:#dfd7c8">${h.name} · ${h.weapon}</div>`;
            }
            else {
                div.className = "bs-slot";
                div.innerHTML = `<div style="height:48px;display:flex;align-items:center;justify-content:center;font-size:20px;color:#554f66;">+</div>
          <div style="font-size:11px;color:#78708c;">P${i + 1} 等待队友</div>`;
            }
            roomSlotsEl.appendChild(div);
        }
        renderStageButtons(roomStagesEl, onlineRoom.stageIndex, !isHost, (idx) => {
            wsSend("brostrike_select_stage", { stageIndex: idx });
        });
        const myMember = onlineRoom.members.find((m) => m.userId === myUser.userId);
        renderHeroButtons(roomHeroesEl, myMember?.heroId || selectedHero, (hid) => {
            selectedHero = hid;
            wsSend("brostrike_select_hero", { heroId: hid });
        });
    }
    function showOverlays() {
        lobbyOverlay.classList.toggle("show", mode === "lobby");
        roomOverlay.classList.toggle("show", mode === "online_room");
        const st = getActiveView();
        const victoryReady = st && st.phase === "victory" && endHoldTimer >= 3.05;
        const defeatReady = st && st.phase === "defeat" && endHoldTimer >= 0.85;
        const ended = !!(victoryReady || defeatReady) && (mode === "solo" || mode === "online_play");
        endOverlay.classList.toggle("show", !!ended);
        if (ended && endShownForPhase !== `${st.phase}_${st.stageIndex}`) {
            endShownForPhase = `${st.phase}_${st.stageIndex}`;
            const win = st.phase === "victory";
            endTitleEl.textContent = win ? "🚁 任务圆满完成！" : "💀 全员阵亡 · 任务失败";
            endTitleEl.style.color = win ? PAL.RIM_GOLD : "#ff6e5e";
            endSubEl.textContent = win
                ? `成功突破【${SIM.STAGE_META[st.stageIndex].name}】！`
                : "再试一次，多炸红油桶和救战俘能加命哦！";
            btnNextStage.style.display = win && st.stageIndex < SIM.STAGE_META.length - 1 ? "inline-flex" : "none";
            endStatsEl.innerHTML = [
                [st.score, "总积分"],
                [st.kills, "歼敌数"],
                [st.rescues, "营救战俘"],
                [st.explosions, "引爆次数"],
            ].map(([v, l]) => `<div class="bs-stat-box"><strong>${v}</strong><span>${l}</span></div>`).join("");
            endPlayersEl.innerHTML = (st.players || []).map((p, i) => `<div class="bs-rank-row" style="padding:5px 10px;">
          <span style="color:${SIM.PLAYER_COLORS[i % 4]};font-weight:800;">P${i + 1} ${escapeHtml(p.name)}（${SIM.HEROES[p.heroId]?.name || ""}）</span>
          <span>${p.kills}杀 · 救${p.rescues} · 阵亡${p.deaths}</span>
        </div>`).join("");
        }
        if (!ended)
            endShownForPhase = "";
        lockOverlay.classList.toggle("show", isLocked);
    }
    function startSolo(stageIdx) {
        mode = "solo";
        selectedStage = stageIdx;
        soloState = SIM.createGameState(stageIdx, Date.now() & 0xffffff);
        SIM.addPlayer(soloState, { userId: myUser.userId, name: myUser.username, heroId: selectedHero });
        VFX.clear();
        shootTimers.clear();
        prevHeroIds.clear();
        prevHeroIds.set(myUser.userId, selectedHero);
        bulletTrails.clear();
        prevBoulderPos.clear();
        getParallaxTheme(SIM.STAGE_META[stageIdx]?.theme || "jungle");
        screenFlash = 0;
        endHoldTimer = 0;
        lastOnlineFxBeat = -1;
        introElapsed = 0;
        introDropDone = false;
        introSpawnX = soloState.spawnX;
        introSpawnY = soloState.spawnY;
        const p0 = soloState.players[0];
        soloState.events.length = 0; // Suppress teleport beam; helicopter insertion handles intro!
        if (p0) {
            p0.x = introSpawnX - 72;
            p0.y = introSpawnY - 112;
            p0.vx = 0;
            p0.vy = 0;
        }
        AUDIO.play("chopper");
        HUD.resetControlsTimer();
        showBanner(`${SIM.STAGE_META[stageIdx].name} · 武装空降突击！`, PAL.RIM_GOLD, 1.8);
        PORTRAITS.triggerRescueBanner(selectedHero, "AIRDROP · MISSION START");
        showOverlays();
        syncLoop();
    }
    function getActiveView() {
        if (mode === "solo")
            return soloState;
        if (mode === "online_play")
            return onlineView;
        return previewState;
    }
    function applyFullOnline(full) {
        onlineView = {
            stageIndex: full.stageIndex,
            cols: full.cols,
            rows: full.rows,
            tiles: new Uint8Array(full.tiles),
            tileHp: new Uint8Array(full.tileHp),
            camX: full.camX,
            camY: full.camY,
            phase: full.phase,
            lives: full.lives,
            score: full.score,
            kills: full.kills,
            rescues: full.rescues,
            explosions: full.explosions,
            time: full.time,
            evac: { ...full.evac },
            boss: full.boss ? { ...full.boss } : null,
            players: full.players || [],
            enemies: full.enemies || [],
            corpses: full.corpses || [],
            props: full.props || [],
            boulders: full.boulders || [],
            bullets: full.bullets || [],
            grenades: full.grenades || [],
            firePools: full.firePools || [],
            scorchedTiles: full.scorchedTiles || [],
        };
        prevHeroIds.clear();
        for (const p of onlineView.players) {
            prevHeroIds.set(p.userId, p.heroId);
        }
        endHoldTimer = 0;
        lastOnlineFxBeat = -1;
        if ((full.time || 0) < 0.75) {
            introElapsed = full.time || 0;
            introDropDone = true;
            introSpawnX = full.spawnX || (onlineView.players[0]?.x || 64);
            introSpawnY = full.spawnY || (onlineView.players[0]?.y || 376);
            AUDIO.play("chopper");
        }
        else {
            introElapsed = 99;
            introDropDone = true;
        }
    }
    function applyDeltaOnline(d) {
        if (!onlineView)
            return;
        onlineExtrapTime = 0;
        onlineView.camX += (d.cx - onlineView.camX) * 0.65;
        onlineView.camY += (d.cy - onlineView.camY) * 0.65;
        onlineView.phase = d.ph;
        onlineView.lives = d.lv;
        onlineView.score = d.sc;
        onlineView.kills = d.kl;
        onlineView.rescues = d.rs;
        onlineView.explosions = d.ex;
        onlineView.time = d.tm;
        if (d.ev) {
            onlineView.evac.active = d.ev.a;
            onlineView.evac.arrived = d.ev.r;
            onlineView.evac.currentY = d.ev.y;
        }
        if (d.bs && onlineView.boss) {
            onlineView.boss.alive = d.bs.a;
            onlineView.boss.active = d.bs.act;
            onlineView.boss.x = d.bs.x;
            onlineView.boss.y = d.bs.y;
            onlineView.boss.dir = d.bs.dir;
            onlineView.boss.hp = d.bs.hp;
            onlineView.boss.maxHp = d.bs.mhp;
            onlineView.boss.hurtTimer = d.bs.h;
            onlineView.boss.telegraph = d.bs.tl;
            onlineView.boss.anim = d.bs.an;
            onlineView.boss.dashTimer = d.bs.dt || 0;
            onlineView.boss.aimTimer = d.bs.at || 0;
            onlineView.boss.aimX = d.bs.ax;
            onlineView.boss.aimY = d.bs.ay;
        }
        if (Array.isArray(d.tc)) {
            for (let i = 0; i < d.tc.length; i += 3) {
                const idx = d.tc[i];
                onlineView.tiles[idx] = d.tc[i + 1];
                onlineView.tileHp[idx] = d.tc[i + 2];
            }
        }
        onlineView.players = (d.pl || []).map((a) => ({
            slot: a[0], userId: a[1], name: a[2], heroId: a[3],
            x: a[4], y: a[5], vx: a[6], vy: a[7], dir: a[8],
            onGround: !!a[9], onWall: a[10], hp: a[11], maxHp: SIM.HEROES[a[3]]?.maxHp || 3,
            alive: !!a[12], invuln: a[13], specialCharges: a[14], meleeAnim: a[15],
            hurtTimer: a[16], kills: a[17], rescues: a[18], deaths: a[19], anim: a[20],
            wallClimbing: !!a[21],
            burnTimer: a[22] || 0,
            grapple: a[23] ? { active: true, anchorX: a[23][0], anchorY: a[23][1] } : null,
            hijack: a[24] ? { active: true, entityId: a[24][0], timer: a[24][1] } : null,
            targetLocks: Array.isArray(a[25]) ? { active: true, targets: a[25].map((t) => ({ x: t[0], y: t[1], stacks: t[2] })) } : null,
            stunTimer: a[26] ? 1 : 0,
            cookActive: !!a[27],
            cookElapsed: a[28] || 0,
            t800Timer: a[29] || 0,
            minigunSpin: a[30] || 0,
            auto9ChargePct: a[31] || 0,
            auto9Charging: (a[31] || 0) > 0,
            lockScanActive: !!a[32],
            mozCount: a[33] || 0,
            dashTimer: a[34] || 0,
            whipFx: a[35] ? { x0: a[35][0], y0: a[35][1], x1: a[35][2], y1: a[35][3], dir: a[35][4], timer: a[35][5] } : null,
            wickTraceFx: Array.isArray(a[36]) ? a[36].map((w) => ({ x0: w[0], y0: w[1], x1: w[2], y1: w[3], timer: w[4] })) : [],
        }));
        onlineView.enemies = (d.en || []).map((a) => ({
            id: a[0], kind: a[1], x: a[2], y: a[3], dir: a[4], hp: a[5],
            alert: !!a[6], telegraph: a[7], burnTimer: a[8], hurtTimer: a[9], anim: a[10],
            fearTimer: a[11] || 0, stunTimer: a[12] || 0,
            launched: a[13] !== null && a[13] !== undefined ? { spinAngle: a[13] } : null,
        }));
        onlineView.corpses = (d.co || []).map((a) => ({
            id: a[0], kind: a[1], x: a[2], y: a[3], dir: a[4], rot: a[5] || 0,
        }));
        onlineView.props = (d.pr || []).map((a) => ({
            id: a[0], type: a[1], x: a[2], y: a[3], lit: !!a[4], ignited: !!a[4], raised: !!a[5], hp: a[6], rot: a[7] || 0,
        }));
        onlineView.boulders = (d.bl || []).map((a) => ({
            id: a[0], x: a[1], y: a[2], rumble: a[3],
        }));
        onlineView.bullets = (d.bu || []).map((a) => ({
            id: a[9], x: a[0], y: a[1], vx: a[2], vy: a[3], kind: a[4], fromPlayer: !!a[5],
            frozen: !!a[6], reflected: !!a[7], controllable: !!a[8],
        }));
        onlineView.grenades = (d.gr || []).map((a) => ({
            kind: a[0], x: a[1], y: a[2], fuse: a[3], stuck: !!a[4],
        }));
        onlineView.firePools = (d.fp || []).map((a) => ({ x: a[0], y: a[1], radius: a[2] }));
        onlineView.scorchedTiles = (d.scT || []).map((a) => ({ tx: a[0], ty: a[1], timer: a[2] }));
        processEvents(d.evts, onlineView);
    }
    const parallaxCache = new Map();
    const THEME_COLORS = {
        jungle: { skyTop: "#459ed4", deepFill: "#275270" },
        canyon: { skyTop: "#241634", deepFill: "#361c2d" },
        harbor: { skyTop: "#1a2742", deepFill: "#1b283b" },
        bunker: { skyTop: "#181425", deepFill: "#201729" },
        neoncity: { skyTop: "#0c141c", deepFill: "#101e24" },
        arctic: { skyTop: "#19284d", deepFill: "#274363" },
        citadel: { skyTop: "#12101f", deepFill: "#191526" },
        volcano: { skyTop: "#180c17", deepFill: "#22101a" },
    };
    function getParallaxTheme(theme) {
        let entry = parallaxCache.get(theme);
        if (!entry) {
            entry = { layers: [] };
            parallaxCache.set(theme, entry);
            PAL.loadJson(`assets/bg/${theme}/parallax-plan.json`, (plan) => {
                if (!plan || !Array.isArray(plan.layers))
                    return;
                const list = [];
                for (const l of plan.layers) {
                    const item = {
                        id: String(l.id || ""),
                        role: String(l.role || l.kind || ""),
                        img: null,
                        loaded: false,
                        sx: Array.isArray(l.scroll_factor) ? Number(l.scroll_factor[0] || 0) : 0,
                        sy: Array.isArray(l.scroll_factor) ? Number(l.scroll_factor[1] || 0) : 0,
                        repeatX: Array.isArray(l.repeat) ? !!l.repeat[0] : true,
                        ox: Array.isArray(l.offset) ? Number(l.offset[0] || 0) : 0,
                        oy: Array.isArray(l.offset) ? Number(l.offset[1] || 0) : 0,
                    };
                    item.img = PAL.loadImage(`assets/bg/${theme}/${l.image}`, () => {
                        item.loaded = true;
                    });
                    list.push(item);
                }
                entry.layers = list;
            });
        }
        return entry.layers;
    }
    function drawBackground(theme, camX, t, camY = 66) {
        if (protoView) {
            ctx.fillStyle = "#181425";
            ctx.fillRect(0, 0, viewW, viewH);
            ctx.fillStyle = "rgba(255,231,135,0.06)";
            const gridStep = SIM.TILE;
            const offX = -(Math.round(camX) % gridStep);
            for (let x = offX; x < viewW; x += gridStep)
                ctx.fillRect(x, 0, 1, viewH);
            for (let y = 0; y < viewH; y += gridStep)
                ctx.fillRect(0, y, viewW, 1);
            return;
        }
        const palette = THEME_COLORS[theme] || THEME_COLORS.jungle;
        ctx.fillStyle = palette.skyTop;
        ctx.fillRect(0, 0, viewW, viewH);
        const layers = getParallaxTheme(theme);
        for (let i = 0; i < layers.length; i++) {
            const layer = layers[i];
            if (!layer.loaded || !layer.img || !layer.img.naturalWidth)
                continue;
            const iw = layer.img.naturalWidth;
            const ih = layer.img.naturalHeight;
            const yFactor = layer.id === "sky" ? 0.22
                : layer.id === "clouds" ? 0.28
                    : layer.id === "far" ? 0.72
                        : layer.id === "mid" ? 0.90
                            : 1.0;
            let dy = camY < 0
                ? (layer.id === "sky" || layer.id === "clouds" ? Math.round(-camY * 0.45) : Math.round(-camY))
                : Math.round(-camY * yFactor + layer.oy);
            if (camY >= 0) {
                if (dy > 0)
                    dy = 0;
                if (dy + ih < viewH)
                    dy = viewH - ih;
            }
            const drift = layer.id === "clouds" ? t * 7 : 0;
            const rawX = -(camX * layer.sx + drift) + layer.ox;
            const startX = layer.repeatX || viewW > iw
                ? ((((Math.round(rawX) % iw) + iw) % iw) - iw)
                : Math.round(rawX);
            for (let x = startX; x < viewW; x += iw) {
                ctx.drawImage(layer.img, x, dy);
                if (!layer.repeatX && viewW <= iw)
                    break;
            }
            // Fill tall portrait bottom extension cleanly below ridge silhouettes
            if (layer.id === layers[layers.length - 1].id && dy + ih < viewH) {
                ctx.fillStyle = palette.deepFill;
                ctx.fillRect(0, dy + ih, viewW, viewH - (dy + ih));
            }
            // Atmospheric aerial perspective haze separating background planes from combat tiles
            if (layer.id === "far" && theme === "neoncity") {
                ctx.fillStyle = "rgba(40, 199, 111, 0.08)";
                ctx.fillRect(0, 0, viewW, viewH);
            }
            else if (layer.id === "far" && theme === "arctic") {
                ctx.fillStyle = "rgba(160, 224, 255, 0.10)";
                ctx.fillRect(0, 0, viewW, viewH);
            }
            else if (layer.id === "far" && theme === "volcano") {
                ctx.fillStyle = "rgba(225, 78, 32, 0.16)";
                ctx.fillRect(0, 0, viewW, viewH);
            }
            else if (layer.id === "far" && theme !== "jungle") {
                ctx.fillStyle = PAL.CANYON_HAZE;
                ctx.fillRect(0, 0, viewW, viewH);
            }
            else if (layer.id === "mid" && theme === "jungle") {
                ctx.fillStyle = "rgba(180, 232, 250, 0.12)";
                ctx.fillRect(0, 0, viewW, viewH);
            }
        }
    }
    function drawAtmosphere(theme, camX, t) {
        if (protoView)
            return;
        if (theme === "jungle") {
            // Diagonal warm sunlight shafts drifting subtly through canopy
            ctx.save();
            ctx.fillStyle = "rgba(255, 242, 180, 0.055)";
            const shift = Math.round(camX * 0.12) % 160;
            for (let x = -120 - shift; x < viewW + 120; x += 160) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x + 34, 0);
                ctx.lineTo(x - 42, viewH);
                ctx.lineTo(x - 76, viewH);
                ctx.closePath();
                ctx.fill();
            }
            ctx.restore();
        }
        else if (theme === "arctic") {
            // Crisp pixel snowflakes drifting diagonally
            ctx.fillStyle = "rgba(235, 248, 255, 0.85)";
            for (let i = 0; i < 36; i++) {
                const sx = ((i * 73 + Math.floor(t * (18 + (i % 5) * 4) + camX * 0.25)) % (viewW + 16) + viewW + 16) % (viewW + 16) - 8;
                const sy = ((i * 41 + Math.floor(t * (26 + (i % 4) * 6))) % viewH + viewH) % viewH;
                ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
            }
        }
        else if (theme === "neoncity" || theme === "harbor") {
            // Stylized moody pixel rain streaks
            ctx.fillStyle = theme === "neoncity" ? "rgba(86, 255, 196, 0.26)" : "rgba(180, 224, 255, 0.28)";
            for (let i = 0; i < 34; i++) {
                const rx = ((i * 59 - Math.floor(t * 95 + camX * 0.4)) % viewW + viewW) % viewW;
                const ry = ((i * 37 + Math.floor(t * 210)) % viewH + viewH) % viewH;
                ctx.fillRect(rx, ry, 1, 7);
                ctx.fillRect(rx + 1, ry + 5, 1, 3);
            }
        }
        else if (theme === "volcano") {
            // Cached molten under-glow gradient (zero per-frame gradient allocation!)
            if (!volcanoGlowGrad || volcanoGlowH !== viewH) {
                volcanoGlowH = viewH;
                volcanoGlowGrad = ctx.createLinearGradient(0, viewH - 54, 0, viewH);
                volcanoGlowGrad.addColorStop(0, "rgba(255, 92, 24, 0)");
                volcanoGlowGrad.addColorStop(1, "rgba(255, 92, 24, 0.16)");
            }
            ctx.fillStyle = volcanoGlowGrad;
            ctx.fillRect(0, viewH - 54, viewW, 54);
        }
    }
    // -------------------------------------------------------------------------
    // Main Render Pipeline
    // -------------------------------------------------------------------------
    function computeViewCamX(st) {
        if (!st)
            return 0;
        const maxCamX = Math.max(0, st.cols * SIM.TILE - viewW);
        if (viewW < SIM.VIEW_W) {
            const players = st.players || [];
            let sx = 0;
            let aliveN = 0;
            for (let i = 0; i < players.length; i++) {
                const pl = players[i];
                if (!pl.alive)
                    continue;
                const focus = SIM.getPlayerCameraFocus ? SIM.getPlayerCameraFocus(st, pl) : { x: pl.x };
                sx += focus.x;
                aliveN++;
            }
            if (aliveN > 0) {
                return Math.max(0, Math.min(maxCamX, sx / aliveN - viewW * 0.42));
            }
            return Math.max(0, Math.min(maxCamX, (st.spawnX || 64) - viewW * 0.42));
        }
        return Math.max(0, Math.min(maxCamX, st.camX - (viewW - SIM.VIEW_W) / 2));
    }
    function render() {
        syncViewportSize();
        ctx.imageSmoothingEnabled = false;
        const st = getActiveView();
        if (!st)
            return;
        const theme = SIM.STAGE_META[st.stageIndex]?.theme || "jungle";
        const shake = VFX.getShakeTransform(ambientTime);
        // Dynamically center sim camera inside expanded viewW x viewH (and player-centered on narrow mobile)
        const mapH = st.rows * SIM.TILE;
        const baseCamX = computeViewCamX(st);
        const baseCamY = viewH > mapH
            ? -Math.round((viewH - mapH) * 0.52)
            : Math.max(0, Math.min(mapH - viewH, st.camY - (viewH - SIM.VIEW_H) / 2));
        const camX = Math.round(baseCamX - shake.ox);
        const camY = Math.round(baseCamY - shake.oy);
        // 1. Parallax Sky + Mountains + 18% Aerial Perspective Haze
        drawBackground(theme, baseCamX, ambientTime, baseCamY);
        ctx.save();
        if (Math.abs(shake.angle) > 0.0002) {
            ctx.translate(Math.round(viewW / 2), Math.round(viewH / 2));
            ctx.rotate(shake.angle);
            ctx.translate(-Math.round(viewW / 2), -Math.round(viewH / 2));
        }
        // 2. Non-colliding structural support columns & bracing
        if (!protoView) {
            TILES.renderSupports(ctx, st, camX, camY, viewW, viewH);
        }
        // 3. 4-Bit Auto-tiled Terrain, De-noised Hazard Girders, Wood Bridges & Boulders
        TILES.renderTiles(ctx, st, camX, camY, viewW, viewH, ambientTime, protoView);
        // Extend solid deep bedrock below row 21 on tall portrait mobile screens
        const worldBottomY = mapH - camY;
        if (worldBottomY < viewH) {
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(0, worldBottomY, viewW, viewH - worldBottomY);
        }
        // 4. Dynamic Falling Boulders
        const halfTile = Math.round(SIM.TILE / 2);
        for (const b of st.boulders || []) {
            const bx = Math.round(b.x - camX);
            const by = Math.round(b.y - camY) - halfTile;
            TILES.renderBoulderEntity(ctx, bx, by, (b.rumble || 0) > 0, ambientTime, protoView);
        }
        // 5. Local 2-frame warm-yellow illumination around shots/blasts
        VFX.renderLocalHighlights(ctx, camX, camY);
        // 6. Props, Enemies, Boss (+ <40% battle damage), Evac Chopper, Players & High-Contrast Projectiles
        SPRITES.renderProps(ctx, st, camX, camY, viewW, ambientTime, protoView);
        SPRITES.renderEnemies(ctx, st, camX, camY, viewW, ambientTime, protoView);
        SPRITES.renderBoss(ctx, st, camX, camY, ambientTime, protoView);
        SPRITES.renderEvac(ctx, st, camX, camY, ambientTime);
        const introChopper = getIntroChopperState();
        if (introChopper.active && SPRITES.renderChopper) {
            SPRITES.renderChopper(ctx, Math.round(introChopper.x - camX), Math.round(introChopper.y - camY), ambientTime, introChopper.rope, introChopper.tilt, true);
        }
        SPRITES.renderPlayers(ctx, st, camX, camY, ambientTime, protoView, shootTimers);
        SPRITES.renderProjectiles(ctx, st, camX, camY, viewW, ambientTime, bulletTrails);
        // 7. Pure-Pixel Explosions, 500-slot Particle Pool, Sparks, Bouncing Shells & Ambient Embers
        VFX.renderWorldVfx(ctx, camX, camY, viewW, viewH);
        VFX.renderAmbientParticles(ctx, camX, camY, viewW, viewH);
        drawAtmosphere(theme, baseCamX, ambientTime);
        ctx.restore();
        // 8. RC Missile Hijack Telemetry HUD + Rescue Banner + Exfil Celebration Ribbon
        const activeHijackPlayer = (st.players || []).find((pl) => pl.hijack?.active);
        if (activeHijackPlayer && (mode === "solo" || mode === "online_play")) {
            ctx.save();
            ctx.fillStyle = "rgba(56, 223, 255, 0.05)";
            for (let y = 0; y < viewH; y += 3)
                ctx.fillRect(0, y, viewW, 1);
            ctx.strokeStyle = Math.floor(ambientTime * 10) % 2 === 0 ? "#ffe787" : "#38dfff";
            ctx.lineWidth = 2;
            ctx.strokeRect(4, 4, viewW - 8, viewH - 8);
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(Math.round(viewW / 2 - 96), 12, 192, 18);
            ctx.fillStyle = "#38dfff";
            ctx.fillRect(Math.round(viewW / 2 - 95), 13, 190, 16);
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(Math.round(viewW / 2 - 93), 15, 186, 12);
            ctx.fillStyle = "#ffe787";
            ctx.font = "bold 9px monospace";
            ctx.textAlign = "center";
            ctx.fillText(`RC MISSILE ${(activeHijackPlayer.hijack.timer || 0).toFixed(1)}s | [K/X] BOOST`, Math.round(viewW / 2), 24);
            ctx.restore();
        }
        PORTRAITS.renderRescueBanner(ctx, viewW, ambientTime);
        if ((mode === "solo" || mode === "online_play") && st.phase === "victory" && endHoldTimer < 3.05) {
            const cy = Math.round(viewH * 0.22);
            ctx.save();
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(0, cy - 16, viewW, 34);
            ctx.fillStyle = "#b8862b";
            ctx.fillRect(0, cy - 15, viewW, 2);
            ctx.fillRect(0, cy + 16, viewW, 2);
            ctx.textAlign = "center";
            ctx.font = "900 14px monospace";
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillText("AREA LIBERATED · 全员乘梯撤离！", Math.round(viewW / 2) + 2, cy + 6);
            ctx.fillStyle = PAL.RIM_GOLD;
            ctx.fillText("AREA LIBERATED · 全员乘梯撤离！", Math.round(viewW / 2), cy + 4);
            ctx.restore();
        }
        // 9. Brief pure-white explosion screen flash (stepped pixel overlay)
        if (screenFlash > 0.01) {
            ctx.fillStyle = `rgba(255, 252, 232, ${Math.min(0.24, screenFlash)})`;
            ctx.fillRect(0, 0, viewW, viewH);
        }
    }
    // -------------------------------------------------------------------------
    // Main Animation Loop (freezes cleanly when hidden or inactive!)
    // -------------------------------------------------------------------------
    let rafId = 0;
    let lastFrameAt = 0;
    let soloAcc = 0;
    function shouldRunLoop() {
        return isActive && !document.hidden;
    }
    function sendOnlineInput(force = false) {
        if (mode !== "online_play")
            return;
        const payload = {
            left: keys.left, right: keys.right, up: keys.up, down: keys.down,
            jump: keys.jump, jumpPressed: pendingJumpPress, jumpSource: pendingJumpSource,
            fire: keys.fire, special: keys.special, specialPressed: pendingSpecialPress,
            melee: keys.melee, meleePressed: pendingMeleePress,
        };
        const sig = `${+payload.left}${+payload.right}${+payload.up}${+payload.down}${+payload.jump}${+payload.jumpPressed}${payload.jumpSource}${+payload.fire}${+payload.special}${+payload.specialPressed}${+payload.melee}${+payload.meleePressed}`;
        const now = performance.now();
        if (force || sig !== lastSentInput || now - lastSentInputAt > 120) {
            wsSend("brostrike_input", payload);
            lastSentInput = sig;
            lastSentInputAt = now;
            pendingJumpPress = false;
            pendingSpecialPress = false;
            pendingMeleePress = false;
        }
    }
    function updateVisualPlayerStates(dt, st) {
        if (!st || !st.players)
            return;
        for (const p of st.players) {
            let stTimer = shootTimers.get(p.userId) || 0;
            if (stTimer > 0)
                stTimer = Math.max(0, stTimer - dt);
            if (p.userId === myUser.userId && keys.fire && p.alive) {
                stTimer = Math.max(stTimer, 0.12);
            }
            shootTimers.set(p.userId, stTimer);
            const prevH = prevHeroIds.get(p.userId);
            if (prevH && prevH !== p.heroId && p.alive) {
                PORTRAITS.triggerRescueBanner(p.heroId, "REINFORCEMENT");
            }
            prevHeroIds.set(p.userId, p.heroId);
            const state = p.hurtTimer > 0
                ? "HURT"
                : (stTimer > 0 ? "SHOOTING" : "IDLE");
            const lowHp = p.alive && (p.hp / Math.max(1, p.maxHp || 3)) < 0.35;
            playerPortraitStates.set(p.userId, { state, lowHp });
        }
        // Track 3-frame trails for enemy projectiles + dense billowing smoke trails for RPG/Salvo rockets
        activeBulletIds.clear();
        const bullets = st.bullets || [];
        for (let i = 0; i < bullets.length; i++) {
            const b = bullets[i];
            if ((b.kind === "rocket" || b.kind === "airstrike_missile" || b.kind === "homing" || b.kind === "highex") && !b.frozen) {
                const spd = Math.hypot(b.vx || 0, b.vy || 0) || 1;
                const nx = (b.vx || 0) / spd;
                const ny = (b.vy || 0) / spd;
                const tailX = b.x - nx * 7;
                const tailY = b.y - ny * 7;
                VFX.pool.spawnSmokePuff(tailX + (Math.random() - 0.5) * 2, tailY + (Math.random() - 0.5) * 2, -nx * 22 + (Math.random() - 0.5) * 14, -14 - Math.random() * 14, 4.2 + Math.random() * 1.8, 0.42 + Math.random() * 0.16);
                VFX.pool.spawnSmokePuff(tailX - nx * 4, tailY - ny * 4, -nx * 12, -20, 5.0, 0.52);
                if (Math.floor(ambientTime * 30 + i) % 2 === 0) {
                    VFX.pool.spawnSparks(tailX, tailY, 1, -nx);
                }
            }
            else if (b.kind === "flame") {
                if (Math.floor(ambientTime * 60 + i) % 2 === 0) {
                    VFX.pool.spawnSparks(b.x, b.y, 1, b.vx >= 0 ? 1 : -1);
                }
                if (Math.floor(ambientTime * 20 + i) % 3 === 0) {
                    VFX.pool.spawnSmokePuff(b.x, b.y - 2, (Math.random() - 0.5) * 16, -24 - Math.random() * 14, 3.0, 0.28);
                }
            }
            if (b.fromPlayer || !b.id)
                continue;
            activeBulletIds.add(b.id);
            let tr = bulletTrails.get(b.id);
            if (!tr) {
                tr = [];
                bulletTrails.set(b.id, tr);
            }
            tr.push({ x: b.x, y: b.y });
            if (tr.length > 3)
                tr.shift();
        }
        for (const id of bulletTrails.keys()) {
            if (!activeBulletIds.has(id))
                bulletTrails.delete(id);
        }
        // Emit rising bright-red pixel smoke plume & crimson sparks from thrown/landed signal flares
        const grenades = st.grenades || [];
        for (let i = 0; i < grenades.length; i++) {
            const g = grenades[i];
            if (g.kind !== "flare")
                continue;
            VFX.pool.spawnSmokePuff(g.x + (Math.random() - 0.5) * 3, g.y - 4, (Math.random() - 0.5) * 18, -48 - Math.random() * 26, 3.6 + Math.random() * 2.0, 0.74, "#ff2b45");
            if (Math.floor(ambientTime * 30 + i) % 2 === 0) {
                VFX.pool.spawnSmokePuff(g.x + (Math.random() - 0.5) * 4, g.y - 7, (Math.random() - 0.5) * 14, -62 - Math.random() * 22, 4.2, 0.85, "#ff5c6c");
            }
            if (Math.floor(ambientTime * 20 + i) % 3 === 0) {
                VFX.pool.spawnSparks(g.x, g.y - 4, 1, 0);
            }
        }
        // Track falling boulders to emit pixelfx ground_slam when they crush or land
        const curBoulders = st.boulders || [];
        seenBoulderIds.clear();
        for (let i = 0; i < curBoulders.length; i++) {
            const b = curBoulders[i];
            seenBoulderIds.add(b.id);
            prevBoulderPos.set(b.id, { x: b.x, y: b.y });
        }
        for (const [bid, pos] of prevBoulderPos.entries()) {
            if (!seenBoulderIds.has(bid)) {
                VFX.triggerEffect?.("ground_slam", pos.x, pos.y + Math.round(SIM.TILE / 2), false);
                prevBoulderPos.delete(bid);
            }
        }
    }
    function loop(now) {
        rafId = 0;
        if (!shouldRunLoop())
            return;
        if (!lastFrameAt)
            lastFrameAt = now;
        const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
        lastFrameAt = now;
        ambientTime += dt;
        if (screenFlash > 0)
            screenFlash = Math.max(0, screenFlash - dt * 3.5);
        if (bannerTimer > 0) {
            bannerTimer -= dt;
            if (bannerTimer <= 0)
                bannerEl.classList.remove("show");
        }
        PORTRAITS.updateBanner(dt);
        const activeView = getActiveView();
        const baseCamX = computeViewCamX(activeView);
        const baseCamY = activeView ? Math.max(0, Math.min(activeView.rows * SIM.TILE - viewH, activeView.camY - (viewH - SIM.VIEW_H) / 2)) : 0;
        VFX.update(dt, activeView, baseCamX, baseCamY, viewW, viewH);
        if (!isLocked) {
            if (introElapsed < INTRO_END_AT && (mode === "solo" || mode === "online_play")) {
                introElapsed += dt;
                const ch = getIntroChopperState();
                if (ch.dropping && Math.floor(ambientTime * 18) % 2 === 0) {
                    VFX.pool.spawnDust(introSpawnX, introSpawnY, "dust", 1);
                }
            }
            if (mode === "solo" && soloState) {
                const ch = getIntroChopperState();
                const p = soloState.players[0];
                if (ch.dropping && p) {
                    const u = Math.max(0, Math.min(1, introElapsed / INTRO_DROP_AT));
                    p.x = ch.x;
                    p.y = Math.round(ch.y + 28 + u * (introSpawnY - (ch.y + 28)));
                    p.vx = 0;
                    p.vy = 0;
                    p.dir = 1;
                    p.onGround = false;
                }
                else {
                    if (!introDropDone && p) {
                        introDropDone = true;
                        p.x = introSpawnX;
                        p.y = introSpawnY;
                        p.vx = 0;
                        p.vy = 0;
                        p.onGround = true;
                        VFX.triggerEffect?.("poof", introSpawnX, introSpawnY, false);
                        VFX.pool.spawnDust(introSpawnX, introSpawnY, "dirt", 8);
                        AUDIO.play("pickup");
                        showBanner("GO! GO! GO!", PAL.RIM_GOLD, 1.3);
                    }
                    if (p) {
                        p.input.left = keys.left;
                        p.input.right = keys.right;
                        p.input.up = keys.up;
                        p.input.down = keys.down;
                        p.input.jump = keys.jump;
                        p.input.jumpSource = pendingJumpSource;
                        if (pendingJumpPress) {
                            p.input.jumpPressed = true;
                            pendingJumpPress = false;
                        }
                        p.input.fire = keys.fire;
                        p.input.special = keys.special;
                        if (pendingSpecialPress) {
                            p.input.specialPressed = true;
                            pendingSpecialPress = false;
                        }
                        p.input.melee = keys.melee;
                        if (pendingMeleePress) {
                            p.input.meleePressed = true;
                            pendingMeleePress = false;
                        }
                    }
                    soloAcc += dt;
                    let steps = 0;
                    while (soloAcc >= SIM.TICK_DT && steps < 4) {
                        SIM.step(soloState, SIM.TICK_DT);
                        soloAcc -= SIM.TICK_DT;
                        steps += 1;
                    }
                }
                if (soloState.events.length > 0) {
                    processEvents(soloState.events.splice(0, soloState.events.length), soloState);
                }
                if (soloState.phase === "victory" || soloState.phase === "defeat") {
                    endHoldTimer += dt;
                }
                else {
                    endHoldTimer = 0;
                }
                updateVisualPlayerStates(dt, soloState);
                if (soloState.phase !== "playing")
                    showOverlays();
                HUD.tickControlsAutoHide(dt, true);
                HUD.update(soloState, ambientTime, playerPortraitStates);
            }
            else if (mode === "online_play") {
                sendOnlineInput(false);
                // Smooth 60Hz dead-reckoning between 20Hz authoritative snapshots (clamped <= 55ms!)
                if (onlineView && onlineView.phase === "playing" && onlineExtrapTime < 0.055) {
                    const stepDt = Math.min(dt, 0.055 - onlineExtrapTime);
                    onlineExtrapTime += stepDt;
                    const pls = onlineView.players;
                    for (let i = 0; i < pls.length; i++) {
                        const pl = pls[i];
                        if (!pl.alive)
                            continue;
                        pl.x += pl.vx * stepDt;
                        if (!pl.onGround)
                            pl.y += pl.vy * stepDt;
                    }
                    const bls = onlineView.bullets;
                    for (let i = 0; i < bls.length; i++) {
                        const bl = bls[i];
                        if (bl.frozen)
                            continue;
                        bl.x += bl.vx * stepDt;
                        bl.y += bl.vy * stepDt;
                    }
                }
                if (onlineView && (onlineView.phase === "victory" || onlineView.phase === "defeat")) {
                    endHoldTimer += dt;
                    showOverlays();
                }
                else {
                    endHoldTimer = 0;
                }
                updateVisualPlayerStates(dt, onlineView);
                HUD.tickControlsAutoHide(dt, true);
                HUD.update(onlineView, ambientTime, playerPortraitStates);
            }
            else if (mode === "lobby" || mode === "online_room") {
                previewState.camX = 60 + Math.sin(ambientTime * 0.16) * 280 + 220;
                previewState.camY = 160;
                HUD.tickControlsAutoHide(dt, false);
                HUD.update(previewState, ambientTime, playerPortraitStates);
            }
        }
        render();
        rafId = requestAnimationFrame(loop);
    }
    function syncLoop() {
        if (shouldRunLoop()) {
            if (!rafId) {
                lastFrameAt = 0;
                rafId = requestAnimationFrame(loop);
            }
        }
        else if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    }
    document.addEventListener("visibilitychange", syncLoop);
    window.addEventListener("resize", syncViewportSize);
    // -------------------------------------------------------------------------
    // Keyboard & Touch Input
    // -------------------------------------------------------------------------
    function setKey(name, down, src) {
        if (down && !keys[name]) {
            if (name === "jump") {
                pendingJumpPress = true;
                if (src)
                    pendingJumpSource = src;
            }
            if (name === "special")
                pendingSpecialPress = true;
            if (name === "melee")
                pendingMeleePress = true;
        }
        keys[name] = down;
        if (mode === "online_play")
            sendOnlineInput(true);
    }
    window.addEventListener("keydown", (e) => {
        const code = e.code;
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code))
            e.preventDefault();
        if (code === "KeyA" || code === "ArrowLeft")
            setKey("left", true);
        else if (code === "KeyD" || code === "ArrowRight")
            setKey("right", true);
        else if (code === "KeyW" || code === "ArrowUp") {
            setKey("up", true);
            setKey("jump", true, "up");
        }
        else if (code === "Space")
            setKey("jump", true, "space");
        else if (code === "KeyS" || code === "ArrowDown")
            setKey("down", true);
        else if (code === "KeyJ" || code === "KeyZ")
            setKey("fire", true);
        else if (code === "KeyK" || code === "KeyX")
            setKey("special", true);
        else if (code === "KeyL" || code === "KeyC")
            setKey("melee", true);
        else if (code === "KeyV") {
            protoView = !protoView;
            HUD.setProtoLabel(protoView);
        }
        else if (code === "KeyM") {
            HUD.setMuteLabel(AUDIO.toggleMute());
        }
        else if (code === "KeyR" && mode === "solo") {
            startSolo(selectedStage);
        }
    });
    window.addEventListener("keyup", (e) => {
        const code = e.code;
        if (code === "KeyA" || code === "ArrowLeft")
            setKey("left", false);
        else if (code === "KeyD" || code === "ArrowRight")
            setKey("right", false);
        else if (code === "KeyW" || code === "ArrowUp") {
            setKey("up", false);
            setKey("jump", false);
        }
        else if (code === "Space")
            setKey("jump", false);
        else if (code === "KeyS" || code === "ArrowDown")
            setKey("down", false);
        else if (code === "KeyJ" || code === "KeyZ")
            setKey("fire", false);
        else if (code === "KeyK" || code === "KeyX")
            setKey("special", false);
        else if (code === "KeyL" || code === "KeyC")
            setKey("melee", false);
    });
    canvas.addEventListener("pointerdown", (e) => {
        if (mode !== "solo" && mode !== "online_play")
            return;
        if (e.button === 0)
            setKey("fire", true);
        else if (e.button === 2)
            setKey("special", true);
    });
    window.addEventListener("pointerup", () => {
        setKey("fire", false);
        setKey("special", false);
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    document.querySelectorAll(".bs-touch-btn").forEach((btn) => {
        const k = btn.dataset.key;
        btn.addEventListener("pointerdown", (e) => { e.preventDefault(); setKey(k, true, "touch"); });
        btn.addEventListener("pointerup", (e) => { e.preventDefault(); setKey(k, false); });
        btn.addEventListener("pointercancel", () => setKey(k, false));
    });
    // -------------------------------------------------------------------------
    // UI Button Bindings
    // -------------------------------------------------------------------------
    document.getElementById("bs-btn-solo")?.addEventListener("click", () => startSolo(selectedStage));
    document.getElementById("bs-btn-create-room")?.addEventListener("click", () => {
        if (!isEmbed) {
            showError("联机小队需在聊天室中打开；当前可直接点「单人立刻开战」！", 4000);
            return;
        }
        wsSend("brostrike_create_room", { stageIndex: selectedStage, heroId: selectedHero });
    });
    btnRoomStart.addEventListener("click", () => wsSend("brostrike_start", {}));
    document.getElementById("bs-btn-room-leave")?.addEventListener("click", () => {
        wsSend("brostrike_leave_room", {});
        onlineRoom = null;
        onlineView = null;
        mode = "lobby";
        showOverlays();
    });
    document.getElementById("bs-btn-lobby")?.addEventListener("click", () => {
        if (mode === "online_play" || mode === "online_room") {
            wsSend("brostrike_leave_room", {});
            onlineRoom = null;
            onlineView = null;
        }
        mode = "lobby";
        soloState = null;
        showOverlays();
        if (isEmbed)
            wsSend("brostrike_lobby_sub", {});
    });
    document.getElementById("bs-btn-end-lobby")?.addEventListener("click", () => {
        if (mode === "online_play")
            wsSend("brostrike_leave_room", {});
        onlineRoom = null;
        onlineView = null;
        soloState = null;
        mode = "lobby";
        showOverlays();
    });
    document.getElementById("bs-btn-retry")?.addEventListener("click", () => {
        const st = getActiveView();
        const sIdx = st ? st.stageIndex : selectedStage;
        if (mode === "solo")
            startSolo(sIdx);
        else
            wsSend("brostrike_restart", { stageIndex: sIdx });
    });
    btnNextStage.addEventListener("click", () => {
        const st = getActiveView();
        const nextIdx = Math.min(SIM.STAGE_META.length - 1, (st ? st.stageIndex : 0) + 1);
        if (mode === "solo")
            startSolo(nextIdx);
        else
            wsSend("brostrike_restart", { stageIndex: nextIdx });
    });
    document.getElementById("bs-btn-proto")?.addEventListener("click", () => {
        protoView = !protoView;
        HUD.setProtoLabel(protoView);
    });
    document.getElementById("bs-btn-mute")?.addEventListener("click", () => {
        HUD.setMuteLabel(AUDIO.toggleMute());
    });
    // -------------------------------------------------------------------------
    // Parent Chatroom Bridge (postMessage)
    // -------------------------------------------------------------------------
    window.addEventListener("message", (event) => {
        if (event.origin !== window.location.origin)
            return;
        const msg = event.data || {};
        if (msg.type === "BROSTRIKE_INIT" && msg.user) {
            myUser = {
                userId: String(msg.user.userId),
                username: String(msg.user.username || "突击手"),
            };
            if (isActive)
                wsSend("brostrike_lobby_sub", {});
        }
        else if (msg.type === "BROSTRIKE_SET_ACTIVE") {
            isActive = !!msg.active;
            if (isActive)
                wsSend("brostrike_lobby_sub", {});
            else
                wsSend("brostrike_lobby_unsub", {});
            syncLoop();
        }
        else if (msg.type === "BROSTRIKE_SET_MUTE") {
            AUDIO.active = !msg.muted;
        }
        else if (msg.type === "BROSTRIKE_GAME_LOCKED") {
            isLocked = !!msg.locked;
            lockMsgEl.textContent = msg.message || "老师已暂停【武装突击队】，请专心听讲。";
            showOverlays();
            syncLoop();
        }
        else if (msg.type === "BROSTRIKE_WS_EVENT" && msg.message) {
            const m = msg.message;
            const p = m.payload || {};
            if (m.type === "brostrike_lobby") {
                lobbyData = p;
                renderLobby();
            }
            else if (m.type === "brostrike_room") {
                onlineRoom = p.room || null;
                if (!onlineRoom) {
                    if (mode === "online_room" || mode === "online_play") {
                        onlineView = null;
                        mode = "lobby";
                    }
                }
                else if (onlineRoom.status === "waiting") {
                    mode = "online_room";
                    renderWaitingRoom();
                }
                else if (onlineRoom.status === "playing") {
                    if (mode !== "online_play")
                        mode = "online_play";
                }
                showOverlays();
            }
            else if (m.type === "brostrike_full") {
                onlineRoom = p.room || onlineRoom;
                applyFullOnline(p.full);
                mode = "online_play";
                VFX.clear();
                HUD.resetControlsTimer();
                showOverlays();
                showBanner(`${SIM.STAGE_META[p.full.stageIndex].name} · 联机突击开始！`, "#38dfff", 2.0);
                syncLoop();
            }
            else if (m.type === "brostrike_state") {
                applyDeltaOnline(p.delta);
                if (onlineView && onlineView.phase !== "playing")
                    showOverlays();
            }
            else if (m.type === "brostrike_paused") {
                isLocked = !!p.paused;
                if (p.message)
                    lockMsgEl.textContent = p.message;
                showOverlays();
            }
            else if (m.type === "brostrike_error") {
                showError(p.message || "操作失败");
            }
        }
    });
    // Boot all CodeArt2D / PixelFX pipelines (cached asynchronously via asset manifest)
    PAL.hash2d(0, 0);
    TILES.init();
    SPRITES.init();
    PORTRAITS.init();
    getParallaxTheme("jungle");
    getParallaxTheme("canyon");
    getParallaxTheme("neoncity");
    getParallaxTheme("volcano");
    PORTRAITS.onReady?.(() => {
        syncPickers();
        if (mode === "online_room")
            renderWaitingRoom();
    });
    HUD.init();
    HUD.setMuteLabel(AUDIO.muted);
    syncViewportSize();
    syncPickers();
    renderLobby();
    showOverlays();
    syncLoop();
    postParent({ type: "BROSTRIKE_READY" });
})();
