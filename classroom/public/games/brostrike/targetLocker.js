"use strict";
/* Multi-Target Locker System for BROSTRIKE (武装突击队).
 * Scans alive threats inside the active viewport, supports prioritized reticle locking,
 * per-target stacking limits, lock-grace persistence, and consumes locks for homing/salvo weapons.
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeTargetLocker = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
    "use strict";
    const TUNING = typeof module === "object" && module.exports && typeof require === "function"
        ? require("./tuning")
        : globalThis.BroStrikeTuning;
    function ensureLockState(player) {
        if (!player.targetLocks) {
            player.targetLocks = {
                active: false,
                timer: 0,
                scanTimer: 0,
                targets: [],
            };
        }
        return player.targetLocks;
    }
    function resolveCandidatePosition(state, kind, targetId) {
        if (kind === "boss") {
            if (!state.boss || state.boss.id !== targetId)
                return null;
            return { x: state.boss.x, y: state.boss.y - state.boss.h * 0.5, alive: state.boss.alive && state.boss.active };
        }
        if (kind === "prop") {
            const pr = state.props.find((item) => item.id === targetId);
            if (!pr)
                return null;
            return { x: pr.x, y: pr.y - 8, alive: pr.alive };
        }
        const e = state.enemies.find((item) => item.id === targetId);
        if (!e)
            return null;
        return { x: e.x, y: e.y - e.h * 0.55, alive: e.alive };
    }
    function setScanning(state, player, active, duration, viewBounds) {
        const ls = ensureLockState(player);
        ls.active = active;
        if (active) {
            ls.timer = duration !== undefined ? duration : TUNING.targetLocker.defaultLockDuration;
            ls.scanTimer = 0;
            if (viewBounds)
                scanTargets(state, player, viewBounds);
        }
        else {
            ls.timer = 0;
            ls.targets = [];
        }
    }
    function scanTargets(state, player, viewBounds, opts) {
        const cfg = TUNING.targetLocker;
        const ls = ensureLockState(player);
        const maxTargets = opts?.maxTargets ?? cfg.maxTargets;
        const maxRange = opts?.maxRange ?? cfg.maxRange;
        const maxStacks = opts?.maxStacksPerTarget ?? cfg.maxStacksPerTarget;
        const allowRepeat = opts?.allowRepeat !== undefined ? opts.allowRepeat : cfg.allowRepeatLockOnSingleTarget;
        const includeBoss = opts?.includeBoss ?? cfg.includeBoss;
        const includeProps = opts?.includeProps ?? cfg.includeProps;
        const minX = viewBounds.camX - cfg.viewportPaddingX;
        const maxX = viewBounds.camX + viewBounds.viewW + cfg.viewportPaddingX;
        const minY = viewBounds.camY - cfg.viewportPaddingY;
        const maxY = viewBounds.camY + viewBounds.viewH + cfg.viewportPaddingY;
        const originX = player.x;
        const originY = player.y - player.h * 0.5;
        const aimDir = player.dir || 1;
        const candidates = [];
        const consider = (targetId, kind, tx, ty, threatWeight) => {
            if (tx < minX || tx > maxX || ty < minY || ty > maxY)
                return;
            const dx = tx - originX;
            const dy = ty - originY;
            const dist = Math.hypot(dx, dy);
            if (dist > maxRange)
                return;
            const dot = dist > 1e-4 ? (dx / dist) * aimDir : 1;
            if (dot < cfg.forwardConeCos)
                return;
            let score = dist;
            if (cfg.priorityMode === "reticle_distance") {
                score = dist * (1.2 - 0.35 * dot);
            }
            else if (cfg.priorityMode === "threat") {
                score = dist / Math.max(0.5, threatWeight);
            }
            candidates.push({ targetId, kind, x: tx, y: ty, dist, score, threatWeight });
        };
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            consider(e.id, "enemy", e.x, e.y - e.h * 0.55, e.kind === "rocket" || e.kind === "turret" ? 1.5 : 1.0);
        }
        if (includeBoss && state.boss && state.boss.alive && state.boss.active) {
            consider(state.boss.id, "boss", state.boss.x, state.boss.y - state.boss.h * 0.5, 2.2);
        }
        if (includeProps.length > 0) {
            for (const pr of state.props) {
                if (!pr.alive || !includeProps.includes(pr.type))
                    continue;
                consider(pr.id, "prop", pr.x, pr.y - 8, 0.7);
            }
        }
        candidates.sort((a, b) => a.score - b.score);
        const prevMap = new Map();
        for (const old of ls.targets) {
            prevMap.set(`${old.kind}:${old.targetId}`, old);
        }
        const nextTargets = [];
        let usedSlots = 0;
        // First allocate 1 lock per distinct visible prioritized target up to maxTargets
        for (let i = 0; i < candidates.length && usedSlots < maxTargets; i++) {
            const c = candidates[i];
            nextTargets.push({
                targetId: c.targetId,
                kind: c.kind,
                x: c.x,
                y: c.y,
                stacks: 1,
                graceTimer: cfg.graceDuration,
            });
            usedSlots += 1;
        }
        // Keep temporarily occluded existing targets inside grace window if slots remain
        for (const old of ls.targets) {
            if (usedSlots >= maxTargets)
                break;
            if (nextTargets.some((t) => t.kind === old.kind && t.targetId === old.targetId))
                continue;
            if (old.graceTimer <= 0)
                continue;
            const pos = resolveCandidatePosition(state, old.kind, old.targetId);
            if (!pos || !pos.alive)
                continue;
            nextTargets.push({
                targetId: old.targetId,
                kind: old.kind,
                x: pos.x,
                y: pos.y,
                stacks: 1,
                graceTimer: old.graceTimer,
            });
            usedSlots += 1;
        }
        // Restore previous stacks or distribute remaining salvo slots round-robin up to maxStacksPerTarget
        if (allowRepeat && nextTargets.length > 0) {
            for (const entry of nextTargets) {
                if (usedSlots >= maxTargets)
                    break;
                const prev = prevMap.get(`${entry.kind}:${entry.targetId}`);
                if (prev && prev.stacks > 1) {
                    const want = Math.min(maxStacks, prev.stacks) - entry.stacks;
                    const add = Math.max(0, Math.min(want, maxTargets - usedSlots));
                    entry.stacks += add;
                    usedSlots += add;
                }
            }
            let guard = 0;
            while (usedSlots < maxTargets && guard < maxTargets * maxStacks) {
                let added = false;
                for (const entry of nextTargets) {
                    if (usedSlots >= maxTargets)
                        break;
                    if (entry.stacks < maxStacks) {
                        entry.stacks += 1;
                        usedSlots += 1;
                        added = true;
                    }
                }
                if (!added)
                    break;
                guard++;
            }
        }
        const totalBefore = ls.targets.reduce((acc, item) => acc + item.stacks, 0);
        const totalAfter = nextTargets.reduce((acc, item) => acc + item.stacks, 0);
        if (totalAfter > totalBefore) {
            state.events.push({ type: "sfx", name: "lock_on", x: player.x });
        }
        ls.targets = nextTargets;
        return ls.targets;
    }
    function stepLocks(state, player, dt, viewBounds) {
        const ls = player.targetLocks;
        if (!ls || (!ls.active && ls.targets.length === 0))
            return;
        // Refresh positions & prune dead targets cleanly every tick
        for (let i = ls.targets.length - 1; i >= 0; i--) {
            const entry = ls.targets[i];
            const pos = resolveCandidatePosition(state, entry.kind, entry.targetId);
            if (!pos || !pos.alive) {
                ls.targets.splice(i, 1);
                continue;
            }
            entry.x = pos.x;
            entry.y = pos.y;
            entry.graceTimer = Math.max(0, entry.graceTimer - dt);
        }
        if (!ls.active)
            return;
        if (ls.timer > 0) {
            ls.timer = Math.max(0, ls.timer - dt);
            if (ls.timer === 0) {
                ls.active = false;
            }
        }
        ls.scanTimer -= dt;
        if (ls.scanTimer <= 0) {
            ls.scanTimer = TUNING.targetLocker.scanInterval;
            scanTargets(state, player, viewBounds);
        }
    }
    function consumeLocks(player, clearAfter = true) {
        const ls = player.targetLocks;
        if (!ls || ls.targets.length === 0)
            return [];
        const expanded = [];
        for (const entry of ls.targets) {
            const n = Math.max(1, entry.stacks || 1);
            for (let k = 0; k < n; k++) {
                expanded.push({
                    targetId: entry.targetId,
                    kind: entry.kind,
                    x: entry.x,
                    y: entry.y,
                    stacks: 1,
                    graceTimer: entry.graceTimer,
                });
            }
        }
        if (clearAfter) {
            ls.targets = [];
            ls.active = false;
            ls.timer = 0;
        }
        return expanded;
    }
    return {
        setScanning,
        scanTargets,
        stepLocks,
        consumeLocks,
    };
});
