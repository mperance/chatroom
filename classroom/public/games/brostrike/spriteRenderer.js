"use strict";
/* Sprite Renderer for BROSTRIKE loading CodeArt2D-generated PixelSpec sheets (assets/sprites.json).
 * Zero manual character/enemy/boss/prop canvas shape art.
 * Features:
 * - Articulated 28x28 heroes (11 frames + white hit flash) facing RIGHT
 * - Articulated 28x28 enemies (6 frames + white hit flash; 28x22 turret x 2) facing LEFT
 * - Heavy bosses (tank 64x44, mech 56x60, gunship 96x48 + 2f white hurt flash + <40% HP smoke & cyan pixelfx arcs)
 * - Props (barrel, crate, propane, cage, flag, mine, evac chopper) & high-contrast projectiles
 * - Pixelfx burning / rocket exhaust / fireball trails anchored directly to entities
 */
(() => {
    "use strict";
    const PAL = window.BroStrikePalette;
    const SIM = window.BroStrikeSim;
    const VFX = window.BroStrikeVFXManager;
    let initialized = false;
    const heroSheets = new Map();
    const enemySheets = new Map();
    const bossSheets = new Map();
    const propSheets = new Map();
    let projSheet = null;
    let lastBossSmokeAt = -10;
    let lastBossZapAt = -10;
    function loadSheet(meta) {
        const entry = {
            meta,
            img: null,
            loaded: false,
            flashImg: null,
            flashLoaded: false,
        };
        entry.img = PAL.loadImage(`assets/${meta.file}`, () => {
            entry.loaded = true;
        });
        if (meta.flashFile) {
            entry.flashImg = PAL.loadImage(`assets/${meta.flashFile}`, () => {
                entry.flashLoaded = true;
            });
        }
        return entry;
    }
    function init() {
        if (initialized)
            return;
        initialized = true;
        PAL.loadJson("assets/sprites.json", (data) => {
            if (!data)
                return;
            if (data.heroes) {
                for (const k of Object.keys(data.heroes)) {
                    if (data.heroes[k]?.sheet)
                        heroSheets.set(k, loadSheet(data.heroes[k].sheet));
                }
            }
            if (data.enemies) {
                for (const k of Object.keys(data.enemies)) {
                    enemySheets.set(k, loadSheet(data.enemies[k]));
                }
            }
            if (data.bosses) {
                for (const k of Object.keys(data.bosses)) {
                    bossSheets.set(k, loadSheet(data.bosses[k]));
                }
            }
            if (data.props) {
                for (const k of Object.keys(data.props)) {
                    if (k === "projectiles")
                        projSheet = loadSheet(data.props[k]);
                    else
                        propSheets.set(k, loadSheet(data.props[k]));
                }
            }
        });
    }
    function drawSheetFrame(ctx, sheet, frameIdx, sx, sy, ax, ay, flipX, useFlash = false) {
        if (!sheet)
            return false;
        const img = useFlash && sheet.flashLoaded ? sheet.flashImg : sheet.img;
        const ok = useFlash && sheet.flashLoaded ? sheet.flashLoaded : sheet.loaded;
        if (!ok || !img)
            return false;
        const f = ((frameIdx % sheet.meta.count) + sheet.meta.count) % sheet.meta.count;
        const fw = sheet.meta.fw;
        const fh = sheet.meta.fh;
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.translate(Math.round(sx), Math.round(sy));
        if (flipX)
            ctx.scale(-1, 1);
        ctx.drawImage(img, f * fw, 0, fw, fh, Math.round(ax), Math.round(ay), fw, fh);
        ctx.restore();
        return true;
    }
    function renderProps(ctx, st, camX, camY, viewW, time, protoView) {
        init();
        const props = st.props || [];
        for (let i = 0; i < props.length; i++) {
            const pr = props[i];
            if (!pr.alive && pr.type !== "flag")
                continue;
            const sx = Math.round(pr.x - camX);
            const sy = Math.round(pr.y - camY);
            if (sx < -40 || sx > viewW + 40)
                continue;
            if (protoView) {
                const w = pr.type === "cage" ? 20 : 14;
                const h = pr.type === "flag" ? 28 : pr.type === "cage" ? 20 : 14;
                ctx.fillStyle = pr.type === "barrel" || pr.type === "propane" ? "#e0382e" : pr.type === "cage" ? "#ffd447" : "#8c5b32";
                ctx.fillRect(sx - Math.round(w / 2), sy - h, w, h);
                ctx.strokeStyle = PAL.SHADOW_INK;
                ctx.strokeRect(sx - Math.round(w / 2) + 0.5, sy - h + 0.5, w - 1, h - 1);
                continue;
            }
            if (pr.type === "barrel") {
                const fr = pr.ignited ? (Math.floor(time * 22) % 2) : 0;
                drawSheetFrame(ctx, propSheets.get("barrel"), fr, sx, sy, -8, -16, false);
                if (pr.ignited && Math.floor(time * 18) % 2 === 0) {
                    VFX.drawLoopEffect?.(ctx, "burning", sx, sy - 14, false, time + i);
                }
            }
            else if (pr.type === "propane") {
                drawSheetFrame(ctx, propSheets.get("propane"), 0, sx, sy, -8, -16, false);
                if (pr.lit)
                    VFX.drawLoopEffect?.(ctx, "burning", sx, sy - 13, false, time);
            }
            else if (pr.type === "crate") {
                drawSheetFrame(ctx, propSheets.get("crate"), 0, sx, sy, -8, -16, false);
            }
            else if (pr.type === "cage") {
                const fr = Math.floor(time * 2.5 + i) % 2;
                drawSheetFrame(ctx, propSheets.get("cage"), fr, sx, sy, -10, -22, false);
            }
            else if (pr.type === "flag") {
                const fr = pr.raised ? (1 + (Math.floor(time * 5) % 2)) : 0;
                drawSheetFrame(ctx, propSheets.get("flag"), fr, sx, sy, -8, -32, false);
            }
            else if (pr.type === "mine") {
                const fr = Math.floor(time * 4 + i) % 2;
                drawSheetFrame(ctx, propSheets.get("mine"), fr, sx, sy, -8, -16, false);
            }
        }
    }
    function renderEnemies(ctx, st, camX, camY, viewW, time, protoView) {
        init();
        const enemies = st.enemies || [];
        for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (!e.alive)
                continue;
            const sx = Math.round(e.x - camX);
            const sy = Math.round(e.y - camY);
            if (sx < -48 || sx > viewW + 48)
                continue;
            if (protoView) {
                ctx.fillStyle = e.hurtTimer > 0 ? "#ffffff" : "#d92b3a";
                ctx.fillRect(sx - Math.round(e.w / 2), sy - e.h, e.w, e.h);
                ctx.strokeStyle = PAL.SHADOW_INK;
                ctx.strokeRect(sx - Math.round(e.w / 2) + 0.5, sy - e.h + 0.5, e.w - 1, e.h - 1);
                continue;
            }
            const sheet = enemySheets.get(e.kind);
            // Enemy PNGs are drawn facing LEFT; mirror horizontally when facing RIGHT (dir > 0)
            const flip = e.dir > 0;
            const fh = sheet ? sheet.meta.fh : 28;
            let frame = 0;
            if (e.kind === "turret") {
                frame = e.telegraph > 0 ? 1 : 0;
            }
            else if (e.telegraph > 0) {
                frame = 1;
            }
            else if (Math.abs(e.vx) > 6) {
                frame = 2 + (Math.floor(Math.abs(e.anim || time * 6)) % 4);
            }
            const isFlash = e.hurtTimer > 0 && Math.floor(time * 26) % 2 === 0;
            drawSheetFrame(ctx, sheet, frame, sx, sy, -14, -fh + 2, flip, isFlash);
            // Alert telegraph "!" marker
            if (e.telegraph > 0) {
                ctx.fillStyle = PAL.SHADOW_INK;
                ctx.fillRect(sx - 2, sy - fh - 5, 4, 7);
                ctx.fillStyle = PAL.RIM_GOLD;
                ctx.fillRect(sx - 1, sy - fh - 4, 2, 3);
                ctx.fillRect(sx - 1, sy - fh, 2, 1);
            }
            // Active burn status via pixelfx spirit-flame!
            if (e.burnTimer > 0) {
                VFX.drawLoopEffect?.(ctx, "burning", sx, sy - 2, flip, time + i * 0.23);
            }
        }
    }
    function renderBoss(ctx, st, camX, camY, time, protoView) {
        init();
        const b = st.boss;
        if (!b || !b.alive)
            return;
        const sx = Math.round(b.x - camX);
        const sy = Math.round(b.y - camY);
        if (protoView) {
            ctx.fillStyle = b.hurtTimer > 0 ? "#ffffff" : "#8f2238";
            ctx.fillRect(sx - Math.round(b.w / 2), sy - b.h, b.w, b.h);
            ctx.strokeStyle = PAL.RIM_GOLD;
            ctx.strokeRect(sx - Math.round(b.w / 2) + 0.5, sy - b.h + 0.5, b.w - 1, b.h - 1);
            return;
        }
        const sheet = bossSheets.get(b.type);
        const fw = sheet ? sheet.meta.fw : 64;
        const fh = sheet ? sheet.meta.fh : 44;
        const ax = -Math.round(fw / 2);
        const ay = -fh + (b.type === "gunship" ? 8 : b.type === "tank" ? 2 : 1);
        // Boss PNGs face LEFT by default; mirror when dir > 0
        const flip = b.dir > 0;
        let frame = 0;
        if (sheet && sheet.meta.count >= 4) {
            if (b.telegraph > 0 || (b.dashTimer || 0) > 0)
                frame = 3;
            else if (Math.abs(b.vx || 0) > 6)
                frame = 1 + (Math.floor(Math.abs(b.anim || time * 5)) % 2);
            else
                frame = Math.floor(time * 2.5) % 2;
        }
        else {
            frame = b.type === "gunship" ? (Math.floor(time * 24) % 2) : (Math.floor(Math.abs(b.anim || time * 5)) % 2);
        }
        // Dash trail afterimage during high-speed Boss blitz/charge
        if ((b.dashTimer || 0) > 0) {
            ctx.save();
            ctx.globalAlpha = 0.42;
            drawSheetFrame(ctx, sheet, 3, sx - b.dir * 8, sy, ax, ay, flip, false);
            ctx.restore();
        }
        // Phantom Sniper crimson targeting beam during lock-on telegraph
        if ((b.aimTimer || 0) > 0 && b.aimX !== undefined && b.aimY !== undefined) {
            const lx0 = sx + b.dir * 12;
            const ly0 = sy - Math.round(b.h * 0.56);
            const lx1 = Math.round(b.aimX - camX);
            const ly1 = Math.round(b.aimY - camY);
            const flashWhite = b.aimTimer < 0.16 && Math.floor(time * 36) % 2 === 0;
            ctx.save();
            ctx.strokeStyle = flashWhite ? "#ffffff" : "#ff2468";
            ctx.lineWidth = flashWhite ? 2 : 1;
            ctx.beginPath();
            ctx.moveTo(lx0, ly0);
            ctx.lineTo(lx1, ly1);
            ctx.stroke();
            ctx.restore();
        }
        // 2-frame pure-white hit flash silhouette on impact
        const useFlash = b.hurtTimer > 0.04;
        drawSheetFrame(ctx, sheet, frame, sx, sy, ax, ay, flip, useFlash);
        // Boss <40% HP battle damage: rising grey smoke plumes + intermittent cyan pixelfx electric arcs
        const ratio = b.hp / Math.max(1, b.maxHp || 1);
        if (ratio < 0.4) {
            if (time < lastBossSmokeAt)
                lastBossSmokeAt = time - 0.2;
            if (time < lastBossZapAt)
                lastBossZapAt = time - 0.4;
            if (time - lastBossSmokeAt >= 0.14) {
                lastBossSmokeAt = time;
                const jx = (PAL.hash2d(Math.round(time * 31), 1) - 0.5) * b.w * 0.65;
                VFX.pool.spawnSmokePuff(b.x + jx, b.y - b.h * 0.62, jx * 0.4, -26, 6, 0.7);
            }
            if (time - lastBossZapAt >= 0.34) {
                lastBossZapAt = time;
                const zx = (PAL.hash2d(Math.round(time * 43), 7) - 0.5) * b.w * 0.55;
                const zy = -b.h * (0.28 + PAL.hash2d(Math.round(time * 19), 3) * 0.45);
                VFX.triggerEffect?.("boss_zap", b.x + zx, b.y + zy, b.dir > 0);
            }
        }
    }
    function renderChopper(ctx, sx, sy, time, ropeLen = 36, tiltRad = 0, flipX = false) {
        init();
        const rotorFrame = Math.floor(time * 24) % 2;
        const rx = Math.round(sx);
        const ry = Math.round(sy);
        ctx.save();
        if (Math.abs(tiltRad) > 0.005) {
            ctx.translate(rx, ry - 14);
            ctx.rotate(tiltRad);
            ctx.translate(-rx, -(ry - 14));
        }
        if (ropeLen > 0) {
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(rx - 3, ry - 4, 6, ropeLen + 4);
            ctx.fillStyle = "#b8862b";
            ctx.fillRect(rx - 2, ry - 2, 1, ropeLen);
            ctx.fillRect(rx + 1, ry - 2, 1, ropeLen);
            for (let py = 2; py < ropeLen; py += 5) {
                ctx.fillStyle = "#d99d5e";
                ctx.fillRect(rx - 2, ry + py, 4, 1);
            }
        }
        drawSheetFrame(ctx, propSheets.get("chopper"), rotorFrame, rx, ry, -32, -34, flipX);
        ctx.restore();
    }
    function renderEvac(ctx, st, camX, camY, time) {
        init();
        const ev = st.evac;
        if (!ev || !ev.active)
            return;
        const sx = Math.round(ev.x - camX);
        const sy = Math.round((ev.currentY || ev.y) - camY);
        const isClimbing = st.phase === "victory" && (st.victoryTimer || 0) > 0.2;
        renderChopper(ctx, sx, sy, time, 36, isClimbing ? 0.12 : 0, isClimbing);
    }
    function renderPlayers(ctx, st, camX, camY, time, protoView, shootTimers) {
        init();
        const players = st.players || [];
        for (let i = 0; i < players.length; i++) {
            const p = players[i];
            if (!p.alive)
                continue;
            if (p.invuln > 0 && Math.floor(time * 20) % 2 === 0 && p.hurtTimer <= 0) {
                // Brief spawn blink
            }
            const sx = Math.round(p.x - camX);
            const sy = Math.round(p.y - camY);
            if (protoView) {
                ctx.fillStyle = SIM.HEROES[p.heroId]?.color || "#36c9ff";
                ctx.fillRect(sx - Math.round(p.w / 2), sy - p.h, p.w, p.h);
                ctx.strokeStyle = PAL.SHADOW_INK;
                ctx.strokeRect(sx - Math.round(p.w / 2) + 0.5, sy - p.h + 0.5, p.w - 1, p.h - 1);
                continue;
            }
            const sheet = heroSheets.get(p.heroId) || heroSheets.get("rambone");
            const flip = p.dir < 0;
            const isShoot = (shootTimers.get(p.userId) || 0) > 0;
            let frame = Math.floor(time * 3) % 2; // idle 0..1
            if (p.meleeAnim > 0) {
                frame = 9 + (p.meleeAnim < 0.09 ? 1 : 0);
            }
            else if (p.onWall !== 0 && !p.onGround) {
                frame = 8;
            }
            else if (!p.onGround) {
                frame = p.vy < 0 ? 6 : 7;
            }
            else if (Math.abs(p.vx) > 10) {
                frame = 2 + (Math.floor(Math.abs(p.anim || time * 9)) % 4);
            }
            else if (isShoot) {
                frame = 2; // braced shooting stance
            }
            const isFlash = p.hurtTimer > 0 && Math.floor(time * 24) % 2 === 0;
            drawSheetFrame(ctx, sheet, frame, sx, sy, -14, -26, flip, isFlash);
            // Burning status
            if ((p.burnTimer || 0) > 0) {
                VFX.drawLoopEffect?.(ctx, "burning", sx, sy - 2, flip, time + i);
            }
            // Co-op P1..P4 crisp player chevron overhead
            if (players.length > 1) {
                const col = SIM.PLAYER_COLORS[i % SIM.PLAYER_COLORS.length];
                ctx.fillStyle = PAL.SHADOW_INK;
                ctx.fillRect(sx - 5, sy - 33, 10, 7);
                ctx.fillStyle = col;
                ctx.fillRect(sx - 4, sy - 32, 8, 5);
                ctx.fillStyle = PAL.SHADOW_INK;
                ctx.font = "bold 6px monospace";
                ctx.fillText(`P${i + 1}`, sx - 3, sy - 27);
            }
        }
    }
    function renderProjectiles(ctx, st, camX, camY, viewW, time, bulletTrails) {
        init();
        // 1. Fire pools (burning oil/wood patches rendered via pixelfx burning sheets!)
        const firePools = st.firePools || [];
        for (let i = 0; i < firePools.length; i++) {
            const fp = firePools[i];
            const sx = Math.round(fp.x - camX);
            const sy = Math.round(fp.y - camY);
            if (sx < -32 || sx > viewW + 32)
                continue;
            VFX.drawLoopEffect?.(ctx, "burning", sx - 4, sy, false, time + i * 0.21);
            VFX.drawLoopEffect?.(ctx, "burning", sx + 4, sy, true, time + i * 0.37);
        }
        // 2. Enemy bullet 3-frame shrinking high-contrast trail
        for (const [, pts] of bulletTrails) {
            for (let t = 0; t < pts.length; t++) {
                const sz = t === pts.length - 1 ? 3 : (t === pts.length - 2 ? 2 : 1);
                const tx = Math.round(pts[t].x - camX);
                const ty = Math.round(pts[t].y - camY);
                ctx.fillStyle = t === pts.length - 1 ? PAL.ENEMY_CORE : PAL.ENEMY_RIM;
                ctx.fillRect(tx - Math.floor(sz / 2), ty - Math.floor(sz / 2), sz, sz);
            }
        }
        // 3. Bullets, Rockets, Flame jets
        const bullets = st.bullets || [];
        for (let i = 0; i < bullets.length; i++) {
            const b = bullets[i];
            const sx = Math.round(b.x - camX);
            const sy = Math.round(b.y - camY);
            if (sx < -32 || sx > viewW + 32)
                continue;
            if (b.kind === "flame") {
                VFX.drawLoopEffect?.(ctx, "fireball_proj", sx, sy, b.vx < 0, time + i * 0.13);
                continue;
            }
            if (b.kind === "rocket" || b.kind === "enemy_rocket" || b.kind === "homing" || b.kind === "highex") {
                const flip = b.vx < 0;
                VFX.drawLoopEffect?.(ctx, "rocket_flame", sx + (flip ? 4 : -4), sy, flip, time + i * 0.11);
                drawSheetFrame(ctx, projSheet, (b.kind === "homing" || b.kind === "highex") ? 11 : 1, sx, sy, -8, -4, flip);
                continue;
            }
            if (b.kind === "laser_bolt") {
                drawSheetFrame(ctx, projSheet, 7, sx, sy, -8, -4, b.vx < 0);
            }
            else if (b.kind === "shuriken") {
                drawSheetFrame(ctx, projSheet, 8, sx, sy, -8, -4, Math.floor(time * 24 + i) % 2 === 0);
            }
            else if (b.kind === "sniper_round") {
                drawSheetFrame(ctx, projSheet, 9, sx, sy, -8, -4, b.vx < 0);
            }
            else if (b.kind === "sawblade") {
                drawSheetFrame(ctx, projSheet, 10, sx, sy, -8, -4, Math.floor(time * 28 + i) % 2 === 0);
            }
            else if (!b.fromPlayer) {
                const frame = b.kind === "boss_shell" ? 6 : 5;
                drawSheetFrame(ctx, projSheet, frame, sx, sy, -8, -4, b.vx < 0);
            }
            else {
                drawSheetFrame(ctx, projSheet, 0, sx, sy, -8, -4, b.vx < 0);
            }
        }
        // 4. Thrown Grenades, Sticky C4, Molotovs
        const grenades = st.grenades || [];
        for (let i = 0; i < grenades.length; i++) {
            const g = grenades[i];
            const sx = Math.round(g.x - camX);
            const sy = Math.round(g.y - camY);
            if (sx < -24 || sx > viewW + 24)
                continue;
            const frame = g.kind === "c4" ? 3 : (g.kind === "molotov" ? 4 : 2);
            drawSheetFrame(ctx, projSheet, frame, sx, sy, -8, -4, false);
            if (g.kind === "c4" && Math.floor(time * 8) % 2 === 0) {
                ctx.fillStyle = "#ff2b45";
                ctx.fillRect(sx, sy - 3, 2, 2);
            }
        }
    }
    window.BroStrikeSpriteRenderer = {
        init,
        renderProps,
        renderEnemies,
        renderBoss,
        renderEvac,
        renderChopper,
        renderPlayers,
        renderProjectiles,
    };
})();
