"use strict";
/* Hard-Edged Arcade Pixel HUD Renderer for BROSTRIKE:
 * - Decoupled Player Ownership Bar (P1..P4 color & username) + Hero Portrait & Stats Layer
 * - Live 40x40 animated Canvas portrait inside HUD cards (IDLE / SHOOTING / HURT / LOW_HP)
 * - Top-centered Boss HP bar with delayed white damage trail bar
 * - Controls legend auto-collapsing after 5 seconds into a minimal bottom-right [?] toggle
 */
(() => {
    "use strict";
    const SIM = window.BroStrikeSim;
    const PORTRAITS = window.BroStrikePortraitRenderer;
    let squadStripEl;
    let stageChipEl;
    let livesChipEl;
    let scoreChipEl;
    let bossBarEl;
    let bossNameEl;
    let bossHpTextEl;
    let bossFillEl;
    let bossTrailEl;
    let controlsBarEl;
    let controlsToggleEl;
    let protoBtnEl = null;
    let muteBtnEl = null;
    const cardPool = [];
    let bossTrailPct = 100;
    let bossTrailHold = 0;
    let lastBossHp = -1;
    let controlsTimer = 5.0;
    let controlsExpanded = true;
    let initialized = false;
    function escapeHtml(s) {
        return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c] || c));
    }
    function applyControlsVisibility() {
        if (!controlsBarEl || !controlsToggleEl)
            return;
        controlsBarEl.classList.toggle("collapsed", !controlsExpanded);
        controlsToggleEl.classList.toggle("show", !controlsExpanded);
    }
    function resetControlsTimer() {
        controlsTimer = 5.0;
        controlsExpanded = true;
        applyControlsVisibility();
    }
    function tickControlsAutoHide(dt, inGameplay) {
        if (!inGameplay) {
            if (controlsBarEl)
                controlsBarEl.classList.add("collapsed");
            if (controlsToggleEl)
                controlsToggleEl.classList.remove("show");
            return;
        }
        if (controlsExpanded && controlsTimer > 0) {
            controlsTimer -= dt;
            if (controlsTimer <= 0) {
                controlsExpanded = false;
                applyControlsVisibility();
            }
        }
    }
    function ensureCardCount(count) {
        while (cardPool.length < count) {
            const root = document.createElement("div");
            root.className = "bs-pcard";
            const ownerEl = document.createElement("div");
            ownerEl.className = "bs-pcard-owner";
            const body = document.createElement("div");
            body.className = "bs-pcard-body";
            const portraitCanvas = document.createElement("canvas");
            portraitCanvas.width = 80;
            portraitCanvas.height = 80;
            portraitCanvas.className = "bs-pcard-portrait";
            const portraitCtx = portraitCanvas.getContext("2d");
            portraitCtx.imageSmoothingEnabled = false;
            const info = document.createElement("div");
            info.className = "bs-pcard-info";
            const heroNameEl = document.createElement("div");
            heroNameEl.className = "bs-pcard-hero";
            const hpRowEl = document.createElement("div");
            hpRowEl.className = "bs-pips";
            const spRowEl = document.createElement("div");
            spRowEl.className = "bs-pips";
            info.appendChild(heroNameEl);
            info.appendChild(hpRowEl);
            info.appendChild(spRowEl);
            body.appendChild(portraitCanvas);
            body.appendChild(info);
            root.appendChild(ownerEl);
            root.appendChild(body);
            squadStripEl.appendChild(root);
            cardPool.push({
                root,
                ownerEl,
                portraitCanvas,
                portraitCtx,
                heroNameEl,
                hpRowEl,
                spRowEl,
                lastHeroId: "",
                lastOwnerSig: "",
                lastStatsSig: "",
                lastPortraitKey: "",
            });
        }
        while (cardPool.length > count) {
            const rem = cardPool.pop();
            rem?.root.remove();
        }
    }
    function init() {
        if (initialized)
            return;
        initialized = true;
        squadStripEl = document.getElementById("bs-squad-strip");
        stageChipEl = document.getElementById("bs-stage-chip");
        livesChipEl = document.getElementById("bs-lives-chip");
        scoreChipEl = document.getElementById("bs-score-chip");
        bossBarEl = document.getElementById("bs-boss-bar");
        bossNameEl = document.getElementById("bs-boss-name");
        bossHpTextEl = document.getElementById("bs-boss-hp-text");
        bossFillEl = document.getElementById("bs-boss-fill");
        bossTrailEl = document.getElementById("bs-boss-trail");
        controlsBarEl = document.getElementById("bs-controls-bar");
        controlsToggleEl = document.getElementById("bs-controls-toggle");
        protoBtnEl = document.getElementById("bs-btn-proto");
        muteBtnEl = document.getElementById("bs-btn-mute");
        controlsToggleEl?.addEventListener("click", () => {
            controlsExpanded = !controlsExpanded;
            controlsTimer = controlsExpanded ? 5.0 : 0;
            applyControlsVisibility();
        });
    }
    function setProtoLabel(proto) {
        if (protoBtnEl)
            protoBtnEl.textContent = proto ? "色块视图" : "像素视图";
    }
    function setMuteLabel(muted) {
        if (muteBtnEl)
            muteBtnEl.textContent = muted ? "静音" : "音效";
    }
    function update(st, time, playerStates) {
        init();
        if (!st)
            return;
        stageChipEl.textContent = SIM.STAGE_META[st.stageIndex]?.name || "丛林哨站";
        livesChipEl.textContent = `♥ ${st.lives}`;
        scoreChipEl.textContent = `${st.score} PTS`;
        const pls = st.players || [];
        squadStripEl?.classList.toggle("is-coop", pls.length >= 3);
        ensureCardCount(pls.length);
        for (let i = 0; i < pls.length; i++) {
            const p = pls[i];
            const card = cardPool[i];
            const pcol = SIM.PLAYER_COLORS[i % 4];
            const heroDef = SIM.HEROES[p.heroId] || SIM.HEROES.rambone;
            const pCfg = PORTRAITS.getConfig(p.heroId);
            // Layer 1: Player Ownership Header (fixed player name + P1-P4 border color + active RC / T-800 tag)
            const isHijacking = !!(p.hijack && p.hijack.active);
            const isT800 = (p.t800Timer || 0) > 0;
            const ownerSig = `${i}_${p.name}_${pcol}_${p.alive}_${isHijacking}_${isT800}`;
            if (card.lastOwnerSig !== ownerSig) {
                card.lastOwnerSig = ownerSig;
                card.root.style.borderColor = isT800 ? "#ff2442" : (isHijacking ? "#38dfff" : pcol);
                card.root.classList.toggle("is-dead", !p.alive);
                card.root.classList.toggle("is-t800", isT800);
                card.root.classList.toggle("is-rc", isHijacking);
                card.ownerEl.style.background = isT800 ? "#ff2442" : (isHijacking ? "#38dfff" : pcol);
                card.ownerEl.textContent = `P${i + 1} ${p.name}${isHijacking ? " [遥控]" : (isT800 ? " [T-800]" : "")}`;
            }
            // Layer 2: Current Hero Identity & Stats (updates cleanly on hero swap)
            const statsSig = `${p.heroId}_${p.hp}_${p.maxHp}_${p.specialCharges}`;
            if (card.lastStatsSig !== statsSig) {
                card.lastStatsSig = statsSig;
                card.heroNameEl.style.color = heroDef.color;
                card.heroNameEl.textContent = `${heroDef.name} · ${pCfg.codename}`;
                const maxHp = p.maxHp || 3;
                let hpHtml = "";
                for (let k = 0; k < maxHp; k++) {
                    hpHtml += `<span class="bs-heart-pip${k < p.hp ? " on" : ""}">♥</span>`;
                }
                card.hpRowEl.innerHTML = hpHtml;
                const maxSp = heroDef.maxSpecial || 3;
                let spHtml = "";
                for (let k = 0; k < maxSp; k++) {
                    spHtml += `<span class="bs-sp-pip${k < p.specialCharges ? " on" : ""}"></span>`;
                }
                card.spRowEl.innerHTML = spHtml;
            }
            // Live state-driven animated 80x80 native movie-accurate portrait (memoized per animation step!)
            const stInfo = playerStates.get(p.userId) || { state: "IDLE", lowHp: false };
            const t800Show = (p.t800Timer || 0) > 0 && ((p.t800Timer || 0) > 1.0 || Math.floor(time * 14) % 2 === 0);
            const bobIdx = stInfo.state === "IDLE" ? (Math.floor(time / 0.55) % 2) : 0;
            const shootIdx = stInfo.state === "SHOOTING" ? (Math.floor(time * 32) % 2) : 0;
            const hurtBlink = stInfo.state === "HURT" ? (Math.floor(time * 24) % 4 < 3 ? 1 : 0) : 0;
            const cycle = time % 2.6;
            const glintIdx = (pCfg.hasVisorGlint && stInfo.state !== "HURT" && !t800Show && cycle < 0.26)
                ? Math.floor((cycle / 0.26) * 28)
                : -1;
            const sweatIdx = (stInfo.lowHp && !t800Show) ? (Math.floor(time * 4) % 5) : -1;
            const portraitKey = `${p.heroId}_${stInfo.state}_${bobIdx}_${shootIdx}_${hurtBlink}_${glintIdx}_${sweatIdx}_${t800Show ? 1 : 0}`;
            if (card.lastPortraitKey !== portraitKey) {
                card.lastPortraitKey = portraitKey;
                card.portraitCtx.clearRect(0, 0, 80, 80);
                PORTRAITS.renderPortrait(card.portraitCtx, p.heroId, stInfo.state, time, 0, 0, 1, stInfo.lowHp, t800Show);
            }
        }
        // Top-center Boss HP Bar with delayed white damage trail
        if (st.boss && st.boss.alive && st.boss.active) {
            bossBarEl.classList.add("show");
            bossNameEl.textContent = `☠ ${st.boss.name || SIM.STAGE_META[st.stageIndex]?.bossType || "BOSS"}`;
            const curHp = Math.max(0, st.boss.hp);
            const maxHp = Math.max(1, st.boss.maxHp);
            const pct = Math.max(0, Math.min(100, (curHp / maxHp) * 100));
            bossHpTextEl.textContent = `${curHp} / ${maxHp}`;
            bossFillEl.style.width = `${pct}%`;
            if (lastBossHp < 0 || curHp > lastBossHp) {
                bossTrailPct = pct;
                bossTrailHold = 0;
            }
            else if (curHp < lastBossHp) {
                bossTrailHold = 0.25;
            }
            lastBossHp = curHp;
            if (bossTrailHold > 0) {
                bossTrailHold -= 1 / 60;
            }
            else if (bossTrailPct > pct) {
                bossTrailPct = Math.max(pct, bossTrailPct - 0.65);
            }
            bossTrailEl.style.width = `${bossTrailPct}%`;
        }
        else {
            bossBarEl.classList.remove("show");
            lastBossHp = -1;
            bossTrailPct = 100;
        }
        // Suppress unused helper warning if future expansion needs it
        void escapeHtml;
    }
    window.BroStrikeHudRenderer = {
        init,
        update,
        tickControlsAutoHide,
        resetControlsTimer,
        setProtoLabel,
        setMuteLabel,
    };
})();
