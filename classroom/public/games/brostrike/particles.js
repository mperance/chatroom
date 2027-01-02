"use strict";
/* Pre-allocated 500-slot Pure-Pixel Particle Object Pool for BROSTRIKE.
 * Zero heap allocations during gameplay; zero smooth canvas arc/gradient calls.
 * Supports pixel dust, sparks, ground-bouncing shell casings, and 3-stage pixel-circle explosions:
 *   1-2f: pure white flash core -> 3-6f: staggered bright yellow/orange pixel circles -> 7-15f: shrinking grey/purple smoke.
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeParticles = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
    "use strict";
    const POOL_SIZE = 500;
    const DEBRIS_PALETTES = {
        dirt: ["#633d2e", "#503028", "#3b2324", "#487c3b"],
        stone: ["#565a6e", "#767b94", "#313244", "#969cb0"],
        wood: ["#845032", "#b57442", "#4e2b24"],
        enemy: ["#e6192e", "#b80f24", "#ff3b4e", "#2b2226"],
        hero: ["#ff5a4e", "#4b703d", "#ffe787"],
        dust: ["#b8ab9e", "#8f8378", "#dcd2c6"],
    };
    const CIRCLE_SPANS = [];
    for (let ir = 0; ir <= 32; ir++) {
        const row = [];
        for (let dy = -ir; dy <= ir; dy++) {
            row.push(Math.floor(Math.sqrt(Math.max(0, ir * ir - dy * dy + 0.25))));
        }
        CIRCLE_SPANS.push(row);
    }
    function drawSolidPixelCircle(ctx, cx, cy, r, color) {
        const ir = Math.max(1, Math.round(r));
        const ix = Math.round(cx);
        const iy = Math.round(cy);
        ctx.fillStyle = color;
        if (ir <= 32) {
            const spans = CIRCLE_SPANS[ir];
            for (let k = 0; k < spans.length; k++) {
                const span = spans[k];
                ctx.fillRect(ix - span, iy + (k - ir), span * 2 + 1, 1);
            }
            return;
        }
        for (let dy = -ir; dy <= ir; dy++) {
            const span = Math.floor(Math.sqrt(ir * ir - dy * dy + 0.25));
            ctx.fillRect(ix - span, iy + dy, span * 2 + 1, 1);
        }
    }
    function makeEmptySlot() {
        return {
            active: false,
            kind: "dust",
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            size: 2,
            endSize: 1,
            age: 0,
            maxLife: 0.5,
            gravity: 0,
            drag: 1,
            bounce: 0,
            rot: 0,
            vrot: 0,
            color: "#ffffff",
            grounded: false,
        };
    }
    function createPool(capacity = POOL_SIZE) {
        const slots = new Array(capacity);
        for (let i = 0; i < capacity; i++) {
            slots[i] = makeEmptySlot();
        }
        let cursor = 0;
        let activeCount = 0;
        function allocSlot() {
            for (let n = 0; n < capacity; n++) {
                const idx = (cursor + n) % capacity;
                if (!slots[idx].active) {
                    cursor = (idx + 1) % capacity;
                    slots[idx].active = true;
                    activeCount += 1;
                    return slots[idx];
                }
            }
            const recycled = slots[cursor];
            cursor = (cursor + 1) % capacity;
            recycled.active = true;
            return recycled;
        }
        function clear() {
            for (let i = 0; i < capacity; i++) {
                slots[i].active = false;
            }
            activeCount = 0;
            cursor = 0;
        }
        function spawnDust(x, y, kind, count = 5) {
            const pal = DEBRIS_PALETTES[kind] || DEBRIS_PALETTES.dirt;
            const n = Math.min(count, 16);
            for (let i = 0; i < n; i++) {
                const p = allocSlot();
                p.kind = "dust";
                p.x = x + (Math.random() - 0.5) * 6;
                p.y = y + (Math.random() - 0.5) * 6;
                p.vx = (Math.random() - 0.5) * 165;
                p.vy = -65 - Math.random() * 145;
                p.size = 2 + Math.floor(Math.random() * 2);
                p.endSize = p.size;
                p.age = 0;
                p.maxLife = 0.6 + Math.random() * 0.7;
                p.gravity = 410;
                p.drag = 0.99;
                p.bounce = 0.34;
                p.rot = 0;
                p.vrot = 0;
                p.color = pal[Math.floor(Math.random() * pal.length)];
                p.grounded = false;
            }
        }
        function spawnSparks(x, y, count = 6, dirX = 0) {
            const n = Math.min(count, 20);
            for (let i = 0; i < n; i++) {
                const p = allocSlot();
                p.kind = "spark";
                p.x = x;
                p.y = y;
                const spread = (Math.random() - 0.5) * 180;
                p.vx = (dirX !== 0 ? dirX * (70 + Math.random() * 120) : 0) + spread * (dirX === 0 ? 1.2 : 0.45);
                p.vy = -50 - Math.random() * 140;
                p.size = 2;
                p.endSize = 1;
                p.age = 0;
                p.maxLife = 0.16 + Math.random() * 0.22;
                p.gravity = 260;
                p.drag = 0.96;
                p.bounce = 0.55;
                p.rot = 0;
                p.vrot = 0;
                p.color = Math.random() > 0.35 ? "#FFE787" : "#FF8C24";
                p.grounded = false;
            }
        }
        function spawnShell(x, y, dirX) {
            const p = allocSlot();
            p.kind = "shell";
            p.x = x;
            p.y = y;
            p.vx = (dirX || -1) * (45 + Math.random() * 48);
            p.vy = -95 - Math.random() * 45;
            p.size = 3;
            p.endSize = 3;
            p.age = 0;
            p.maxLife = 1.65;
            p.gravity = 480;
            p.drag = 0.99;
            p.bounce = 0.46;
            p.rot = Math.random() * Math.PI;
            p.vrot = (Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 10);
            p.color = "#FFE787";
            p.grounded = false;
        }
        function spawnSmokePuff(x, y, vx, vy, size, life, colorOverride) {
            const p = allocSlot();
            p.kind = "smoke";
            p.x = x;
            p.y = y;
            p.vx = vx;
            p.vy = vy;
            p.size = size;
            p.endSize = Math.max(2, size * (colorOverride ? 1.55 : 1.4));
            p.age = colorOverride ? 0 : life * 0.52; // custom smoke (e.g. crimson signal flare) renders full duration cleanly
            p.maxLife = life;
            p.gravity = colorOverride ? -38 : -28;
            p.drag = 0.95;
            p.bounce = 0;
            p.rot = 0;
            p.vrot = 0;
            p.color = colorOverride || "#554D5E";
            p.grounded = false;
        }
        function spawnExplosionCloud(x, y, radius = 36) {
            // Phase 1 (1~2 frames ~0.04s): Pure white pixel flash core
            const fl = allocSlot();
            fl.kind = "flash";
            fl.x = x;
            fl.y = y;
            fl.vx = 0;
            fl.vy = 0;
            fl.size = Math.max(8, Math.round(radius * 0.55));
            fl.endSize = Math.round(radius * 0.95);
            fl.age = 0;
            fl.maxLife = 0.045; // 2-3 frames crisp white flash
            fl.gravity = 0;
            fl.drag = 1;
            fl.bounce = 0;
            fl.rot = 0;
            fl.vrot = 0;
            fl.color = "#FFFFFF";
            fl.grounded = false;
            // Phase 2 & 3: Staggered expanding bright yellow/orange pixel circles -> rising shrinking grey/purple smoke
            const count = Math.min(24, Math.max(10, Math.round(radius * 0.45)));
            for (let i = 0; i < count; i++) {
                const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
                const spd = 24 + Math.random() * (radius * 1.9);
                const p = allocSlot();
                p.kind = "smoke";
                p.x = x + Math.cos(ang) * (Math.random() * 8);
                p.y = y + Math.sin(ang) * (Math.random() * 8);
                p.vx = Math.cos(ang) * spd;
                p.vy = Math.sin(ang) * spd * 0.85 - 24;
                p.size = 4 + Math.random() * 5;
                p.endSize = 7 + Math.random() * 6;
                p.age = 0;
                p.maxLife = 0.36 + Math.random() * 0.28; // ~15-35 frames crisp arcade timing
                p.gravity = -40;
                p.drag = 0.90;
                p.bounce = 0;
                p.rot = 0;
                p.vrot = 0;
                p.color = "#FFFFFF";
                p.grounded = false;
            }
            // Gravity bright orange pixel sparks
            spawnSparks(x, y, Math.min(18, Math.round(radius * 0.38)), 0);
        }
        function update(dt, isSolidAt) {
            let alive = 0;
            const dt60 = dt * 60;
            const drag99 = Math.pow(0.99, dt60);
            const drag96 = Math.pow(0.96, dt60);
            const drag95 = Math.pow(0.95, dt60);
            const drag90 = Math.pow(0.90, dt60);
            for (let i = 0; i < capacity; i++) {
                const p = slots[i];
                if (!p.active)
                    continue;
                p.age += dt;
                if (p.age >= p.maxLife) {
                    p.active = false;
                    continue;
                }
                alive += 1;
                if (!p.grounded) {
                    p.vy += p.gravity * dt;
                    if (p.drag < 1) {
                        const dragPow = p.drag === 0.99 ? drag99
                            : p.drag === 0.96 ? drag96
                                : p.drag === 0.95 ? drag95
                                    : p.drag === 0.90 ? drag90
                                        : Math.pow(p.drag, dt60);
                        p.vx *= dragPow;
                        if (p.kind === "smoke")
                            p.vy *= dragPow;
                    }
                    const nx = p.x + p.vx * dt;
                    const ny = p.y + p.vy * dt;
                    if (isSolidAt && p.bounce > 0) {
                        if (isSolidAt(nx, p.y)) {
                            p.vx = -p.vx * p.bounce;
                        }
                        else {
                            p.x = nx;
                        }
                        if (isSolidAt(p.x, ny)) {
                            if (p.vy > 0 && Math.abs(p.vy) < 38) {
                                p.vy = 0;
                                p.vx *= 0.45;
                                p.vrot = 0;
                                if (p.kind === "shell") {
                                    p.rot = 0;
                                    p.grounded = true;
                                }
                            }
                            else {
                                p.vy = -p.vy * p.bounce;
                                p.vx *= 0.7;
                                p.vrot *= 0.65;
                            }
                        }
                        else {
                            p.y = ny;
                        }
                    }
                    else {
                        p.x = nx;
                        p.y = ny;
                    }
                    p.rot += p.vrot * dt;
                }
                else {
                    p.vx *= 0.75;
                    p.x += p.vx * dt;
                }
            }
            activeCount = alive;
        }
        function render(ctx, camX, camY, viewW, viewH) {
            for (let i = 0; i < capacity; i++) {
                const p = slots[i];
                if (!p.active)
                    continue;
                const sx = Math.round(p.x - camX);
                const sy = Math.round(p.y - camY);
                if (sx < -24 || sx > viewW + 24 || sy < -24 || sy > viewH + 24)
                    continue;
                const prog = p.age / p.maxLife;
                if (p.kind === "flash") {
                    const rad = Math.round(p.size + (p.endSize - p.size) * prog);
                    drawSolidPixelCircle(ctx, sx, sy, rad, "#FFFFFF");
                }
                else if (p.kind === "smoke") {
                    if (p.color !== "#554D5E") {
                        // Custom colored smoke plume (e.g. glowing crimson red signal flare smoke)
                        const col = prog < 0.68 ? p.color : "#7a1228";
                        const r = Math.max(1, (p.size + (p.endSize - p.size) * Math.min(1, prog * 1.3)) * (1 - prog * 0.42));
                        drawSolidPixelCircle(ctx, sx, sy, r, col);
                    }
                    else {
                        // Pure integer pixel circle ramp:
                        // 1-2f: pure white -> 3-6f: bright yellow/orange-red expanding -> 7-15f: shrinking dark-grey/dark-purple smoke
                        let col = "#FFFFFF";
                        let r = p.size;
                        if (prog < 0.14) {
                            col = "#FFFFFF";
                            r = p.size * 0.9;
                        }
                        else if (prog < 0.42) {
                            col = prog < 0.27 ? "#FFE787" : "#FF5E2B";
                            const t = (prog - 0.14) / 0.28;
                            r = p.size + (p.endSize - p.size) * t;
                        }
                        else {
                            col = prog < 0.72 ? "#554D5E" : "#2A2233";
                            const t = (prog - 0.42) / 0.58;
                            r = Math.max(1, p.endSize * (1 - t * 0.78));
                        }
                        if (r >= 1) {
                            drawSolidPixelCircle(ctx, sx, sy, r, col);
                        }
                    }
                }
                else if (p.kind === "shell") {
                    const horiz = Math.abs(Math.cos(p.rot)) >= 0.45;
                    ctx.fillStyle = "#181425";
                    ctx.fillRect(sx - 2, sy - 1, horiz ? 4 : 3, horiz ? 3 : 4);
                    ctx.fillStyle = "#B8862B";
                    ctx.fillRect(sx - 1, sy, horiz ? 3 : 1, horiz ? 1 : 2);
                    ctx.fillStyle = "#FFE787";
                    ctx.fillRect(sx - 1, sy, horiz ? 2 : 1, 1);
                }
                else if (p.kind === "spark") {
                    ctx.fillStyle = prog < 0.28 ? "#FFFFFF" : p.color;
                    ctx.fillRect(sx, sy, 2, 2);
                    ctx.fillStyle = "#FF5E2B";
                    ctx.fillRect(Math.round(sx - p.vx * 0.015), Math.round(sy - p.vy * 0.015), 1, 1);
                }
                else {
                    // dust / debris
                    if (prog > 0.88 && (Math.floor(p.age * 30) % 2 === 0))
                        continue;
                    ctx.fillStyle = "#181425";
                    ctx.fillRect(sx - 1, sy - 1, p.size + 1, p.size + 1);
                    ctx.fillStyle = p.color;
                    ctx.fillRect(sx, sy, p.size, p.size);
                }
            }
        }
        return {
            get capacity() { return capacity; },
            get activeCount() { return activeCount; },
            slots,
            clear,
            spawnDust,
            spawnSparks,
            spawnShell,
            spawnExplosionCloud,
            spawnSmokePuff,
            update,
            render,
        };
    }
    return {
        POOL_SIZE,
        createPool,
    };
});
