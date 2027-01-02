"use strict";
/* Impulse & Cannonball Physics for BROSTRIKE (武装突击队).
 * 1) Sustained directional recoil for players (prevents instant ground/air damping overwrite and enables aerial hover/recoil boost)
 * 2) Enemy "Launched" human-cannonball state:高速撞墙震碎薄地形 + 保龄球式连撞其他敌人伤害/击倒
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeImpulsePhysics = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
    "use strict";
    const TUNING = typeof module === "object" && module.exports && typeof require === "function"
        ? require("./tuning")
        : globalThis.BroStrikeTuning;
    function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
        return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
    }
    function applyPlayerRecoil(player, dirX, dirY, presetOrCfg) {
        const rTuning = TUNING.impulse.recoil;
        const isPreset = typeof presetOrCfg === "string";
        const preset = isPreset ? rTuning.presets[presetOrCfg] : undefined;
        const cfg = isPreset ? undefined : presetOrCfg;
        const len = Math.hypot(dirX, dirY) || 1;
        const nx = dirX / len;
        const ny = dirY / len;
        const vxMag = cfg?.vxImpulse ?? preset?.vxImpulse ?? 0;
        const vyMag = cfg?.vyImpulse ?? preset?.vyImpulse ?? 0;
        const dur = cfg?.duration ?? preset?.duration ?? rTuning.defaultDuration;
        const drag = cfg?.drag ?? preset?.drag ?? rTuning.defaultDrag;
        const airGravityScale = cfg?.airGravityScale ?? preset?.airGravityScale ?? rTuning.airHoverGravityScale;
        const inputBlend = cfg?.inputBlend ?? rTuning.inputBlendFactor;
        const addVx = nx * vxMag;
        const addVy = ny !== 0 ? ny * Math.abs(vyMag || vxMag) : vyMag;
        if (cfg?.replace || !player.recoilState) {
            player.recoilState = {
                vx: addVx,
                vy: addVy,
                timer: dur,
                maxTimer: dur,
                drag,
                airGravityScale,
                inputBlend,
            };
        }
        else {
            player.recoilState.vx += addVx;
            player.recoilState.vy += addVy;
            player.recoilState.timer = Math.max(player.recoilState.timer, dur);
            player.recoilState.maxTimer = Math.max(player.recoilState.maxTimer, dur);
            player.recoilState.drag = Math.min(player.recoilState.drag, drag);
            player.recoilState.airGravityScale = Math.min(player.recoilState.airGravityScale, airGravityScale);
            player.recoilState.inputBlend = inputBlend;
        }
        const r = player.recoilState;
        const curMag = Math.hypot(r.vx, r.vy);
        if (curMag > rTuning.maxSustainedSpeed) {
            const s = rTuning.maxSustainedSpeed / curMag;
            r.vx *= s;
            r.vy *= s;
        }
        player.vx += addVx;
        if (addVy < 0) {
            player.vy = Math.max(rTuning.airLiftMaxVy, Math.min(player.vy, addVy));
            player.onGround = false;
        }
        else if (addVy > 0) {
            player.vy += addVy;
        }
    }
    function stepPlayerRecoil(player, dt) {
        const r = player.recoilState;
        if (!r || r.timer <= 0) {
            player.recoilState = null;
            return {
                gravityScale: 1,
                maxFallSpeed: TUNING.physics.maxFallSpeed,
                inputBlend: 1,
                active: false,
            };
        }
        r.timer = Math.max(0, r.timer - dt);
        const decay = Math.exp(-r.drag * dt);
        r.vx *= decay;
        r.vy *= decay;
        // Reinforce sustained aerial recoil thrust against movement damping/gravity
        if (!player.onGround && r.vy < 0) {
            player.vy = Math.max(TUNING.impulse.recoil.airLiftMaxVy, player.vy + r.vy * Math.min(1, dt * 8));
        }
        const ratio = r.maxTimer > 0 ? (r.timer / r.maxTimer) : 0;
        const gravityScale = player.onGround ? 1 : (r.airGravityScale + (1 - r.airGravityScale) * (1 - ratio));
        const active = r.timer > 0;
        if (!active)
            player.recoilState = null;
        return {
            gravityScale,
            maxFallSpeed: TUNING.physics.maxFallSpeed,
            inputBlend: r.inputBlend,
            active,
        };
    }
    function launchEnemy(_state, enemy, vx, vy, opts) {
        if (!enemy.alive || enemy.kind === "turret")
            return;
        const cfg = TUNING.impulse.launched;
        enemy.vx = vx;
        enemy.vy = vy;
        enemy.telegraph = 0;
        enemy.onGround = false;
        enemy.launched = {
            timer: opts?.duration ?? cfg.defaultDuration,
            bouncesLeft: opts?.bouncesLeft ?? cfg.maxBounces,
            smashTilesLeft: opts?.maxSmashTiles ?? cfg.maxSmashTiles,
            wallSmashSpeedThreshold: opts?.wallSmashSpeedThreshold ?? cfg.wallSmashSpeedThreshold,
            hitEntityIds: [enemy.id],
            spinAngle: 0,
            ownerId: opts?.ownerId !== undefined ? opts.ownerId : null,
        };
    }
    function stepLaunchedEnemy(state, enemy, dt, helpers) {
        const l = enemy.launched;
        if (!l || l.timer <= 0) {
            enemy.launched = null;
            return false;
        }
        const cfg = TUNING.impulse.launched;
        const T = helpers.tileSize;
        const hw = enemy.w / 2;
        const attacker = l.ownerId ? state.players.find((p) => p.userId === l.ownerId) || null : null;
        l.timer = Math.max(0, l.timer - dt);
        l.spinAngle += (enemy.vx >= 0 ? 1 : -1) * cfg.spinRateRad * dt;
        enemy.vx *= Math.max(0, 1 - cfg.airDrag * dt);
        enemy.vy = Math.min(440, enemy.vy + cfg.gravity * dt);
        const trySmashCell = (tx, ty, tile, axisSpeed) => {
            const curHp = state.tileHp[ty * state.cols + tx] || 99;
            if (Math.abs(axisSpeed) >= l.wallSmashSpeedThreshold &&
                l.smashTilesLeft > 0 &&
                helpers.isDestructibleTile(tile) &&
                curHp <= cfg.smashableTileMaxHp &&
                helpers.damageTile(state, tx, ty, 99, true)) {
                l.smashTilesLeft -= 1;
                helpers.checkUnsupportedBoulders(state);
                helpers.emit(state, { type: "sfx", name: "boulder_crush", x: enemy.x });
                helpers.emit(state, { type: "shake", amount: cfg.smashTrauma });
                state.hitstop = Math.max(state.hitstop, cfg.smashHitstop);
                return true;
            }
            return false;
        };
        // 1. Horizontal step with high-speed thin-wall smashing (apply speed retain ONCE per wall column)
        enemy.x += enemy.vx * dt;
        const topY = Math.floor((enemy.y - enemy.h + 2) / T);
        const botY = Math.floor((enemy.y - 2) / T);
        const hEdgeTx = enemy.vx >= 0 ? Math.floor((enemy.x + hw) / T) : Math.floor((enemy.x - hw) / T);
        let wallHit = false;
        let smashedColumn = false;
        const speedBeforeCol = Math.hypot(enemy.vx, enemy.vy);
        for (let ty = topY; ty <= botY; ty++) {
            const t = helpers.getTile(state, hEdgeTx, ty);
            if (!helpers.isSolidTile(t))
                continue;
            if (trySmashCell(hEdgeTx, ty, t, smashedColumn ? l.wallSmashSpeedThreshold : speedBeforeCol)) {
                smashedColumn = true;
                continue;
            }
            wallHit = true;
            break;
        }
        if (smashedColumn && !wallHit) {
            enemy.vx *= cfg.smashSpeedRetain;
        }
        if (wallHit) {
            enemy.x = enemy.vx >= 0 ? (hEdgeTx * T - hw - 0.1) : ((hEdgeTx + 1) * T + hw + 0.1);
            helpers.hurtEnemy(state, enemy, cfg.wallImpactDamage, attacker, enemy.vx >= 0 ? -1 : 1, 0);
            helpers.emit(state, { type: "vfx", key: "cartoon_pow", x: enemy.x, y: enemy.y - enemy.h * 0.5, flip: false });
            helpers.emit(state, { type: "sfx", name: "boulder_land", x: enemy.x });
            if (l.bouncesLeft > 0 && enemy.alive) {
                l.bouncesLeft -= 1;
                enemy.vx = -enemy.vx * cfg.wallBounceRestitution;
                enemy.vy = Math.min(enemy.vy, -85);
            }
            else {
                enemy.vx = 0;
                l.timer = 0;
            }
        }
        enemy.x = Math.max(T + hw, Math.min((state.cols - 1) * T - hw, enemy.x));
        // 2. Vertical step with wood-bridge / thin-floor slam smash (requires steep vertical speed!) & bounce
        const prevY = enemy.y;
        enemy.y += enemy.vy * dt;
        const lX = Math.floor((enemy.x - hw + 1) / T);
        const rX = Math.floor((enemy.x + hw - 1) / T);
        let landed = false;
        if (enemy.vy >= 0) {
            const by = Math.floor(enemy.y / T);
            for (let tx = lX; tx <= rX; tx++) {
                const t = helpers.getTile(state, tx, by);
                if ((t === helpers.woodBridgeTile || helpers.isSolidTile(t)) && trySmashCell(tx, by, t, enemy.vy)) {
                    enemy.vy *= cfg.smashSpeedRetain;
                    continue;
                }
                if (helpers.isSolidTile(t) || (t === helpers.woodBridgeTile && prevY <= by * T + 4)) {
                    enemy.y = by * T;
                    landed = true;
                    break;
                }
            }
        }
        else {
            const ty = Math.floor((enemy.y - enemy.h) / T);
            for (let tx = lX; tx <= rX; tx++) {
                const t = helpers.getTile(state, tx, ty);
                if (!helpers.isSolidTile(t))
                    continue;
                if (trySmashCell(tx, ty, t, enemy.vy)) {
                    enemy.vy *= cfg.smashSpeedRetain;
                    continue;
                }
                enemy.y = (ty + 1) * T + enemy.h;
                enemy.vy = -enemy.vy * cfg.wallBounceRestitution;
                break;
            }
        }
        if (landed) {
            enemy.onGround = true;
            if (l.bouncesLeft > 0 && Math.abs(enemy.vy) > cfg.groundExitSpeedThreshold) {
                l.bouncesLeft -= 1;
                enemy.vy = -Math.abs(enemy.vy) * cfg.wallBounceRestitution;
                enemy.vx *= cfg.landVxRetain;
                helpers.emit(state, { type: "shake", amount: cfg.landImpactTrauma });
            }
            else {
                enemy.vy = 0;
                if (Math.abs(enemy.vx) < cfg.groundExitSpeedThreshold) {
                    l.timer = 0;
                }
            }
        }
        else {
            enemy.onGround = false;
        }
        // 3. Bowling collisions with other enemies, props & Boss
        if (enemy.alive) {
            const curSpd = Math.hypot(enemy.vx, enemy.vy);
            const moveDir = enemy.vx >= 0 ? 1 : -1;
            for (const other of state.enemies) {
                if (!other.alive || other.id === enemy.id || l.hitEntityIds.includes(other.id))
                    continue;
                if (rectsOverlap(enemy.x - hw, enemy.y - enemy.h, enemy.w, enemy.h, other.x - other.w / 2, other.y - other.h, other.w, other.h)) {
                    l.hitEntityIds.push(other.id);
                    helpers.emit(state, { type: "vfx", key: "cartoon_pow", x: (enemy.x + other.x) * 0.5, y: enemy.y - enemy.h * 0.5, flip: false });
                    let didChainLaunch = false;
                    if (curSpd >= cfg.bowlingChainLaunchThreshold && other.kind !== "turret") {
                        launchEnemy(state, other, moveDir * cfg.bowlingKnockback, cfg.bowlingVyLift, {
                            ownerId: l.ownerId,
                            maxSmashTiles: Math.max(1, l.smashTilesLeft - 1),
                        });
                        didChainLaunch = true;
                    }
                    helpers.hurtEnemy(state, other, cfg.bowlingEnemyDamage, attacker, moveDir, didChainLaunch ? 0 : cfg.bowlingKnockback);
                    other.vy = Math.min(other.vy, cfg.bowlingVyLift);
                    enemy.vx *= cfg.bowlingSpeedRetain;
                }
            }
            if (state.boss && state.boss.alive && !l.hitEntityIds.includes(state.boss.id)) {
                const bs = state.boss;
                if (rectsOverlap(enemy.x - hw, enemy.y - enemy.h, enemy.w, enemy.h, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    l.hitEntityIds.push(bs.id);
                    helpers.hurtBoss(state, cfg.bossImpactDamage, attacker);
                    enemy.vx = -enemy.vx * cfg.wallBounceRestitution;
                    helpers.emit(state, { type: "vfx", key: "cartoon_pow", x: enemy.x, y: enemy.y - 8, flip: false });
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(enemy.x - hw, enemy.y - enemy.h, enemy.w, enemy.h, pr.x - 8, pr.y - 16, 16, 16)) {
                    if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = Math.min(pr.lit ? (pr.fuse || 0.01) : 0.01, 0.01);
                        helpers.emit(state, { type: "sfx", name: "ignite", x: pr.x });
                    }
                    else if (pr.type === "cage") {
                        helpers.breakCage(state, pr, attacker);
                    }
                }
            }
        }
        if (l.timer <= 0 || !enemy.alive) {
            enemy.launched = null;
            return l.timer > 0; // finished tick in launched state if died mid-flight
        }
        return true;
    }
    return {
        applyPlayerRecoil,
        stepPlayerRecoil,
        launchEnemy,
        stepLaunchedEnemy,
    };
});
