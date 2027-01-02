"use strict";
/* Extended Projectile Behaviors for BROSTRIKE (武装突击队).
 * Supports Freeze & Reflect (mid-air suspension then velocity/allegiance flip),
 * Cone-FOV Smooth Homing (supports TargetLocker IDs or auto-scan),
 * and Surface-Normal Ricochet off hard walls/ceilings.
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeProjectileExt = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
    "use strict";
    const TUNING = typeof module === "object" && module.exports && typeof require === "function"
        ? require("./tuning")
        : globalThis.BroStrikeTuning;
    function normalizeAngle(rad) {
        let a = rad;
        while (a > Math.PI)
            a -= Math.PI * 2;
        while (a < -Math.PI)
            a += Math.PI * 2;
        return a;
    }
    function releaseFrozenBullet(state, b, newOwnerId, opts) {
        const cfg = TUNING.projectile.freezeReflect;
        const wasFromPlayer = b.fromPlayer;
        const baseVx = (b.frozenVx !== undefined ? b.frozenVx : b.vx) || 0;
        const baseVy = (b.frozenVy !== undefined ? b.frozenVy : b.vy) || 0;
        const speedMult = opts?.speedMult !== undefined ? opts.speedMult : cfg.reflectSpeedMultiplier;
        const origSpeed = Math.hypot(baseVx, baseVy) || TUNING.projectile.homing.defaultFallbackSpeed;
        if (opts?.overrideAngleRad !== undefined) {
            const nextSpd = origSpeed * speedMult;
            b.vx = Math.cos(opts.overrideAngleRad) * nextSpd;
            b.vy = Math.sin(opts.overrideAngleRad) * nextSpd;
        }
        else {
            b.vx = -baseVx * speedMult;
            b.vy = baseVy * cfg.reflectVyMultiplier * speedMult;
        }
        b.frozenTimer = 0;
        b.frozenVx = undefined;
        b.frozenVy = undefined;
        const resolvedOwner = newOwnerId !== undefined ? newOwnerId : (b.controllerPlayerId || b.ownerId || null);
        b.fromPlayer = opts?.toFromPlayer !== undefined ? opts.toFromPlayer : (resolvedOwner ? true : !wasFromPlayer);
        b.ownerId = resolvedOwner;
        b.reflected = true;
        b.dmg = Math.max(cfg.minReflectedDamage, Math.round(b.dmg * cfg.reflectDamageMultiplier));
        b.kind = opts?.overrideKind || cfg.reflectOverrideKind;
        b.life = Math.max(b.life, cfg.reflectLifeBonus);
        b.hitIds = b.pierce ? [] : b.hitIds;
        state.events.push({ type: "vfx", key: "parry_flash", x: b.x, y: b.y, flip: false });
        state.events.push({ type: "sfx", name: "ricochet", x: b.x });
    }
    function freezeBulletsInRadius(state, cx, cy, radius, opts) {
        const cfg = TUNING.projectile.freezeReflect;
        const filterFromPlayer = opts?.fromPlayerFilter !== undefined ? opts.fromPlayerFilter : false;
        const dur = opts?.freezeDuration !== undefined ? opts.freezeDuration : cfg.defaultFreezeDuration;
        let count = 0;
        for (const b of state.bullets) {
            if (b.fromPlayer !== filterFromPlayer)
                continue;
            if ((b.frozenTimer || 0) > 0)
                continue;
            if (Math.hypot(b.x - cx, b.y - cy) <= radius) {
                b.frozenVx = b.vx;
                b.frozenVy = b.vy;
                b.vx = 0;
                b.vy = 0;
                b.frozenTimer = dur;
                b.controllerPlayerId = opts?.ownerId !== undefined ? opts.ownerId : b.controllerPlayerId;
                b.life = Math.max(b.life, dur + cfg.reflectLifeBonus);
                count += 1;
                state.events.push({ type: "vfx", key: "parry_flash", x: b.x, y: b.y, flip: false });
            }
        }
        return count;
    }
    function resolveHomingTarget(state, b, maxRange, fovCos) {
        const hCfg = b.homing;
        if (hCfg && hCfg.lockTargetId !== undefined && hCfg.lockTargetId !== null) {
            if (hCfg.lockTargetKind === "boss") {
                if (state.boss && state.boss.alive && state.boss.id === hCfg.lockTargetId) {
                    return { x: state.boss.x, y: state.boss.y - state.boss.h * 0.5 };
                }
            }
            else if (hCfg.lockTargetKind === "prop") {
                const pr = state.props.find((p) => p.alive && p.id === hCfg.lockTargetId);
                if (pr)
                    return { x: pr.x, y: pr.y - 8 };
            }
            else {
                const e = state.enemies.find((en) => en.alive && en.id === hCfg.lockTargetId);
                if (e)
                    return { x: e.x, y: e.y - e.h * 0.55 };
            }
            if (hCfg.reacquireOnLost === false || (!hCfg.reacquireOnLost && !TUNING.projectile.homing.reacquireOnLost)) {
                return null;
            }
            hCfg.lockTargetId = null;
        }
        const spd = Math.hypot(b.vx, b.vy);
        const fx = spd > 1e-4 ? b.vx / spd : 1;
        const fy = spd > 1e-4 ? b.vy / spd : 0;
        let bestScore = Infinity;
        let bestPos = null;
        if (b.fromPlayer) {
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                const tx = e.x;
                const ty = e.y - e.h * 0.55;
                const dx = tx - b.x;
                const dy = ty - b.y;
                const d = Math.hypot(dx, dy);
                if (d > maxRange || d <= 0.001)
                    continue;
                const dot = (dx / d) * fx + (dy / d) * fy;
                if (dot < fovCos)
                    continue;
                const score = d * (1.25 - 0.25 * dot);
                if (score < bestScore) {
                    bestScore = score;
                    bestPos = { x: tx, y: ty };
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const tx = state.boss.x;
                const ty = state.boss.y - state.boss.h * 0.5;
                const dx = tx - b.x;
                const dy = ty - b.y;
                const d = Math.hypot(dx, dy);
                if (d <= maxRange + 24 && d > 0.001) {
                    const dot = (dx / d) * fx + (dy / d) * fy;
                    if (dot >= fovCos) {
                        const score = d * (1.25 - 0.25 * dot);
                        if (score < bestScore) {
                            bestPos = { x: tx, y: ty };
                        }
                    }
                }
            }
        }
        else {
            for (const p of state.players) {
                if (!p.alive)
                    continue;
                const tx = p.x;
                const ty = p.y - p.h * 0.5;
                const dx = tx - b.x;
                const dy = ty - b.y;
                const d = Math.hypot(dx, dy);
                if (d > maxRange || d <= 0.001)
                    continue;
                const dot = (dx / d) * fx + (dy / d) * fy;
                if (dot >= fovCos && d < bestScore) {
                    bestScore = d;
                    bestPos = { x: tx, y: ty };
                }
            }
        }
        return bestPos;
    }
    function stepBulletExtensions(state, b, dt) {
        if ((b.frozenTimer || 0) > 0) {
            b.frozenTimer = Math.max(0, (b.frozenTimer || 0) - dt);
            if (b.frozenTimer <= 0) {
                releaseFrozenBullet(state, b, b.controllerPlayerId || b.ownerId);
                return { frozen: false };
            }
            return { frozen: true };
        }
        if (b.homing || b.kind === "homing") {
            const defaults = TUNING.projectile.homing;
            const preset = b.homing?.preset ? defaults.presets[b.homing.preset] : defaults.presets.default;
            const maxRange = b.homing?.maxRange ?? preset?.maxRange ?? defaults.defaultMaxRange;
            const fovCos = b.homing?.fovCos ?? preset?.fovCos ?? Math.cos(defaults.defaultFovDeg * (Math.PI / 180));
            const turnRateRad = b.homing?.turnRateRad ?? preset?.turnRateRad ?? defaults.defaultTurnRateRad;
            const fallbackSpeed = b.homing?.fallbackSpeed ?? preset?.fallbackSpeed ?? defaults.defaultFallbackSpeed;
            const tgt = resolveHomingTarget(state, b, maxRange, fovCos);
            if (tgt) {
                const spd = Math.hypot(b.vx, b.vy) || fallbackSpeed;
                const curAng = Math.atan2(b.vy, b.vx);
                const tgtAng = Math.atan2(tgt.y - b.y, tgt.x - b.x);
                const diff = normalizeAngle(tgtAng - curAng);
                const maxStep = turnRateRad * dt;
                const nextAng = curAng + Math.max(-maxStep, Math.min(maxStep, diff));
                b.vx = Math.cos(nextAng) * spd;
                b.vy = Math.sin(nextAng) * spd;
            }
        }
        return { frozen: false };
    }
    function tryRicochet(state, b, prevX, prevY, hitTx, hitTy, hitTile, emit) {
        const cfg = TUNING.projectile.ricochet;
        const bounces = b.ricochet ? b.ricochet.bouncesLeft : (b.bouncesLeft || 0);
        if (bounces <= 0)
            return false;
        const allowedTiles = b.ricochet?.bounceTileTypes || cfg.bounceTileTypes;
        if (!allowedTiles.includes(hitTile))
            return false;
        const T = TUNING.physics.tileSize;
        const tileLeft = hitTx * T;
        const tileRight = (hitTx + 1) * T;
        const tileTop = hitTy * T;
        const tileBottom = (hitTy + 1) * T;
        const crossedX = prevX < tileLeft || prevX >= tileRight;
        const crossedY = prevY < tileTop || prevY >= tileBottom;
        const restitution = b.ricochet?.restitution ?? cfg.restitution;
        const decay = b.ricochet?.speedDecay ?? cfg.speedDecayPerBounce;
        let flipX = crossedX;
        let flipY = crossedY;
        if (!flipX && !flipY) {
            flipX = Math.abs(b.vx) >= Math.abs(b.vy);
            flipY = !flipX;
        }
        if (flipX) {
            b.vx = -b.vx * restitution;
            b.x = prevX < tileLeft ? tileLeft - cfg.wallNudgePx : tileRight + cfg.wallNudgePx;
        }
        if (flipY) {
            b.vy = -b.vy * restitution;
            b.y = prevY < tileTop ? tileTop - cfg.wallNudgePx : tileBottom + cfg.wallNudgePx;
        }
        b.vx *= decay;
        b.vy *= decay;
        const curSpd = Math.hypot(b.vx, b.vy);
        if (curSpd > 0.001 && curSpd < cfg.minSpeedAfterBounce) {
            const s = cfg.minSpeedAfterBounce / curSpd;
            b.vx *= s;
            b.vy *= s;
        }
        const nextBounces = bounces - 1;
        b.bouncesLeft = nextBounces;
        if (b.ricochet)
            b.ricochet.bouncesLeft = nextBounces;
        b.dmg += b.ricochet?.damageBonus ?? cfg.damageBonusPerBounce;
        if (b.ricochetLifeBonus)
            b.life = Math.max(b.life, b.ricochetLifeBonus);
        // Allow piercing/reflect bullets to hit newly lined-up enemies after bounce
        if (b.hitIds)
            b.hitIds.length = 0;
        emit(state, { type: "vfx", key: "hit_spark", x: b.x, y: b.y, flip: b.vx < 0 });
        emit(state, { type: "sparks", x: b.x, y: b.y, count: 4, dirX: b.vx >= 0 ? 1 : -1 });
        emit(state, { type: "sfx", name: "ricochet", x: b.x });
        return true;
    }
    return {
        freezeBulletsInRadius,
        releaseFrozenBullet,
        stepBulletExtensions,
        tryRicochet,
    };
});
