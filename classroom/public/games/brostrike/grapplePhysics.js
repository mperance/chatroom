"use strict";
/* 2D Pendulum Grapple & Wall-Climb Skill Module for BROSTRIKE (武装突击队).
 * 1) Upward-diagonal terrain anchor raycast + 2D pendulum swing physics
 *    (Left/Right swing pump, Up/Down rope reeling, Jump release keeping tangential momentum)
 * 2) Unified HeroDef.allowWhileWallClimbing policy + wall aim helper
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeGrapple = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
    "use strict";
    const TUNING = typeof module === "object" && module.exports && typeof require === "function"
        ? require("./tuning")
        : globalThis.BroStrikeTuning;
    const TILE = TUNING.physics.tileSize;
    function isSolidOrAnchor(t) {
        return t === 1 || t === 2 || t === 3 || t === 4 || t === 9 || t === 10 || t === 11;
    }
    function castGrapple(state, player, aimDir) {
        const cfg = TUNING.grapple;
        const dir = aimDir !== undefined ? (aimDir >= 0 ? 1 : -1) : (player.dir || 1);
        const ox = player.x;
        const oy = player.y + cfg.originOffsetY;
        for (const deg of cfg.rayAnglesDeg) {
            const rad = deg * (Math.PI / 180);
            const rx = dir * Math.cos(rad);
            const ry = Math.sin(rad); // deg < 0 points diagonally upward
            for (let d = cfg.minLength * 0.5; d <= cfg.maxRange; d += cfg.rayStepPx) {
                const px = ox + rx * d;
                const py = oy + ry * d;
                const tx = Math.floor(px / TILE);
                const ty = Math.floor(py / TILE);
                if (tx <= 0 || tx >= state.cols - 1 || ty < 0 || ty >= state.rows - 1)
                    continue;
                const idx = ty * state.cols + tx;
                const t = state.tiles[idx];
                if (!isSolidOrAnchor(t))
                    continue;
                const rawLen = Math.hypot(px - ox, py - oy);
                const length = Math.max(cfg.minLength, Math.min(cfg.maxLength, rawLen * cfg.initialSlackFactor));
                const angle = Math.atan2(ox - px, oy - py);
                const tangVx = Math.cos(angle);
                const tangVy = -Math.sin(angle);
                const tangSpd = player.vx * tangVx + player.vy * tangVy;
                player.grapple = {
                    active: true,
                    anchorX: px,
                    anchorY: py,
                    length,
                    angle,
                    angularVel: Math.max(-cfg.maxAngularSpeed, Math.min(cfg.maxAngularSpeed, tangSpd / Math.max(cfg.minLength, length))),
                };
                player.onLadder = false;
                player.wallClimbing = false;
                player.onGround = false;
                state.events.push({ type: "sfx", name: "grapple_cast", x: px });
                state.events.push({ type: "sparks", x: px, y: py, count: 4, dirX: -dir });
                return true;
            }
        }
        return false;
    }
    function releaseGrapple(state, player, withJumpBoost) {
        const g = player.grapple;
        const cfg = TUNING.grapple;
        if (g && g.active) {
            const tangSpeed = g.angularVel * g.length * cfg.tangentialReleaseBoost;
            const vx = tangSpeed * Math.cos(g.angle);
            const vy = -tangSpeed * Math.sin(g.angle);
            player.vx = Math.max(-cfg.maxDetachedSwingVx, Math.min(cfg.maxDetachedSwingVx, vx));
            player.vy = withJumpBoost ? Math.min(vy, cfg.releaseJumpVy) : vy;
            player.releaseMomentumTimer = cfg.releaseMomentumDuration;
            player.onGround = false;
            player.coyote = 0;
            player.jumpBuf = 0;
            if (withJumpBoost) {
                state.events.push({ type: "sfx", name: "jump", x: player.x });
            }
        }
        player.grapple = null;
    }
    function stepGrapple(state, player, dt, helpers) {
        const g = player.grapple;
        if (!g || !g.active)
            return false;
        const cfg = TUNING.grapple;
        const anchorTx = Math.floor(g.anchorX / TILE);
        const anchorTy = Math.floor(g.anchorY / TILE);
        if (!isSolidOrAnchor(helpers.getTile(state, anchorTx, anchorTy))) {
            releaseGrapple(state, player, false);
            return false;
        }
        const inp = player.input;
        const jumpPressed = inp.jump && !player.prevJump;
        const explicitDetachJump = (jumpPressed || inp.jumpPressed) && inp.jumpSource !== "up";
        if (explicitDetachJump) {
            inp.jumpPressed = false;
            releaseGrapple(state, player, true);
            return false;
        }
        // Up / Down adjusts rope length safely
        const reelInput = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
        if (reelInput !== 0) {
            const nextLen = Math.max(cfg.minLength, Math.min(cfg.maxLength, g.length + reelInput * cfg.reelSpeed * dt));
            if (reelInput > 0) {
                const probeY = g.anchorY + nextLen * Math.cos(g.angle) - cfg.originOffsetY;
                const probeX = g.anchorX + nextLen * Math.sin(g.angle);
                if (!helpers.isSolidTile(helpers.getTile(state, Math.floor(probeX / TILE), Math.floor(probeY / TILE)))) {
                    g.length = nextLen;
                }
            }
            else {
                g.length = nextLen;
            }
        }
        // Left / Right drives tangential swing acceleration
        const move = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
        const invLen = 1 / Math.max(cfg.minLength, g.length);
        const gravAlpha = -(cfg.pendulumGravity * invLen) * Math.sin(g.angle);
        const pumpSign = Math.max(0.35, Math.abs(Math.cos(g.angle)));
        const pumpAlpha = move * cfg.swingPumpAccel * invLen * pumpSign;
        g.angularVel = (g.angularVel + (gravAlpha + pumpAlpha) * dt) * cfg.angularDamping;
        g.angularVel = Math.max(-cfg.maxAngularSpeed, Math.min(cfg.maxAngularSpeed, g.angularVel));
        const nextAngle = g.angle + g.angularVel * dt;
        const targetChestX = g.anchorX + g.length * Math.sin(nextAngle);
        const targetChestY = g.anchorY + g.length * Math.cos(nextAngle);
        const targetFeetY = targetChestY - cfg.originOffsetY;
        const safeDt = Math.max(1e-4, dt);
        player.vx = (targetChestX - player.x) / safeDt;
        player.vy = (targetFeetY - player.y) / safeDt;
        helpers.moveAndCollide(state, player, dt, false);
        const actualChestX = player.x;
        const actualChestY = player.y + cfg.originOffsetY;
        const resolvedDx = actualChestX - g.anchorX;
        const resolvedDy = actualChestY - g.anchorY;
        if (Math.hypot(actualChestX - targetChestX, actualChestY - targetChestY) > 1.2) {
            g.angle = Math.atan2(resolvedDx, resolvedDy);
            g.angularVel *= -0.25;
            if (player.onGround && g.angle * move < 0) {
                g.angularVel = move * 1.4;
            }
        }
        else {
            g.angle = nextAngle;
        }
        if (move !== 0)
            player.dir = move;
        else if (Math.abs(g.angularVel) > 0.35)
            player.dir = g.angularVel > 0 ? 1 : -1;
        player.anim += dt * 4;
        return true;
    }
    function canUseWallSkill(heroDef, slot, player) {
        if (!player.wallClimbing)
            return true;
        const policy = heroDef.allowWhileWallClimbing;
        if (typeof policy === "boolean")
            return policy;
        if (policy && policy[slot] !== undefined)
            return !!policy[slot];
        const defaults = TUNING.grapple.wallSkill;
        if (slot === "primary")
            return defaults.defaultAllowPrimary;
        if (slot === "special")
            return defaults.defaultAllowSpecial;
        return defaults.defaultAllowMelee;
    }
    function getWallSkillDir(player, heroDef, _slot) {
        if (!player.wallClimbing || player.onWall === 0)
            return player.dir || 1;
        const policy = heroDef.allowWhileWallClimbing;
        const fireAway = typeof policy === "object" && policy.fireAwayFromWall !== undefined
            ? policy.fireAwayFromWall
            : TUNING.grapple.wallSkill.defaultFireAwayFromWall;
        return fireAway ? -player.onWall : (player.dir || 1);
    }
    return {
        castGrapple,
        releaseGrapple,
        stepGrapple,
        canUseWallSkill,
        getWallSkillDir,
    };
});
