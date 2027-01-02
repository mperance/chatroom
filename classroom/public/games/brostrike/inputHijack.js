"use strict";
/* Input Hijack & Camera Focus Controller for BROSTRIKE (武装突击队).
 * Transfers directional input and camera focus to an active controllable entity
 * (e.g. guided missile) while keeping the hero standing in-world with full hurtbox vulnerability,
 * and safely restores control on impact, timeout, hurt, or manual cancel.
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeInputHijack = factory();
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
    function startHijack(_state, player, opts) {
        const cfg = TUNING.inputHijack;
        const maxDur = opts.maxDuration !== undefined ? opts.maxDuration : cfg.maxDuration;
        player.hijack = {
            active: true,
            entityKind: opts.entityKind,
            entityId: opts.entityId,
            timer: maxDur,
            maxDuration: maxDur,
            abortOnHurt: opts.abortOnHurt !== undefined ? opts.abortOnHurt : cfg.abortOnHurt,
            restoreLockTimer: 0,
        };
    }
    function endHijack(_state, player, _reason) {
        player.hijack = null;
        player.restoreInputGrace = TUNING.inputHijack.restoreInputGrace;
        player.input.jumpPressed = false;
        player.input.specialPressed = false;
        player.input.meleePressed = false;
    }
    function findControlledEntity(state, hijack) {
        if (!hijack || !hijack.active)
            return null;
        if (hijack.entityKind === "bullet" || hijack.entityKind === "missile") {
            const b = state.bullets.find((item) => item.id === hijack.entityId);
            if (b)
                return { x: b.x, y: b.y, entity: b };
        }
        else if (hijack.entityKind === "prop") {
            const pr = state.props.find((item) => item.alive && item.id === hijack.entityId);
            if (pr)
                return { x: pr.x, y: pr.y - 8, entity: pr };
        }
        return null;
    }
    function stepHijack(state, player, dt, helpers) {
        if (player.restoreInputGrace > 0) {
            player.restoreInputGrace = Math.max(0, player.restoreInputGrace - dt);
        }
        const h = player.hijack;
        if (!h || !h.active)
            return false;
        const cfg = TUNING.inputHijack;
        const inp = player.input;
        if (!player.alive || state.phase !== "playing") {
            endHijack(state, player, "dead");
            return false;
        }
        if (h.abortOnHurt && player.hurtTimer > 0) {
            endHijack(state, player, "hurt");
            return false;
        }
        if ((cfg.allowCancelWithSpecial && inp.specialPressed) ||
            (cfg.allowCancelWithJump && inp.jumpPressed)) {
            const cancelFound = findControlledEntity(state, h);
            const cancelEnt = cancelFound?.entity;
            if (cancelEnt && cancelEnt.boostOnCancel) {
                const mult = cancelEnt.boostSpeedMult || 2.1;
                cancelEnt.vx *= mult;
                cancelEnt.vy *= mult;
                cancelEnt.controllable = false;
                cancelEnt.boostedRunaway = true;
                cancelEnt.life = Math.min(cancelEnt.life || 3, 2.2);
                helpers.emit(state, { type: "vfx", key: "muzzle_shotgun", x: cancelEnt.x, y: cancelEnt.y, flip: cancelEnt.vx < 0 });
                helpers.emit(state, { type: "sfx", name: "rc_boost", x: cancelEnt.x });
            }
            inp.specialPressed = false;
            inp.jumpPressed = false;
            endHijack(state, player, "cancelled");
            return true;
        }
        h.timer -= dt;
        const found = findControlledEntity(state, h);
        if (!found || h.timer <= 0) {
            endHijack(state, player, !found ? "detonated" : "timeout");
            return false;
        }
        // Steer controlled missile / projectile using player's directional inputs
        const ent = found.entity;
        const ix = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
        const iy = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
        if ((ix !== 0 || iy !== 0) && ent && typeof ent.vx === "number" && typeof ent.vy === "number") {
            const spd = Math.hypot(ent.vx, ent.vy) || cfg.controllableDefaults.missileSpeed;
            const curAng = Math.atan2(ent.vy, ent.vx);
            const tgtAng = Math.atan2(iy, ix);
            const diff = normalizeAngle(tgtAng - curAng);
            const turnRate = ent.turnRateRad || cfg.controllableDefaults.missileTurnRateRad;
            const stepAng = Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
            const nextAng = curAng + stepAng;
            ent.vx = Math.cos(nextAng) * spd;
            ent.vy = Math.sin(nextAng) * spd;
        }
        // Consume edge presses so hero body does not trigger actions while remote steering
        inp.jumpPressed = false;
        inp.specialPressed = false;
        inp.meleePressed = false;
        // Keep hero body standing stationary and physically interactive (gravity + hurtbox stay active)
        const fric = cfg.heroStandFriction * dt;
        if (Math.abs(player.vx) <= fric)
            player.vx = 0;
        else
            player.vx -= Math.sign(player.vx) * fric;
        player.vy = Math.min(TUNING.physics.maxFallSpeed, player.vy + TUNING.physics.gravity * dt);
        helpers.moveAndCollide(state, player, dt, false);
        player.anim += dt * 1.5;
        return true;
    }
    function getPlayerCameraFocus(state, player) {
        const h = player?.hijack;
        if (h && h.active) {
            const found = findControlledEntity(state, h);
            if (found) {
                return { x: found.x, y: found.y, hijacked: true };
            }
            if (typeof h.entityId === "number") {
                const b = (state.bullets || []).find((item) => item.id === h.entityId);
                if (b)
                    return { x: b.x, y: b.y, hijacked: true };
            }
        }
        return { x: player.x, y: player.y, hijacked: false };
    }
    return {
        startHijack,
        endHijack,
        findControlledEntity,
        stepHijack,
        getPlayerCameraFocus,
    };
});
