"use strict";
/* Tile Renderer for BROSTRIKE using codeart2d 4-bit bevel autotiles,
 * PixelSpec Mayan temple reliefs, crack overlays, grass/vine overhangs, and background structural braces.
 * Strictly zero per-frame getImageData/putImageData and zero manual canvas shape art.
 */
(() => {
    "use strict";
    const PAL = window.BroStrikePalette;
    const SIM = window.BroStrikeSim;
    let initialized = false;
    const autoCache = {
        dirt: [],
        stone: [],
        wood: [],
        steel: [],
    };
    const decalSprites = []; // 0: meander, 1: idol, 2: crack_light, 3: crack_heavy, 4: moss_patch
    const grassCaps = []; // 4 variants (16x10)
    const vineCaps = []; // 4 variants (16x10)
    const extraSprites = []; // 0..10 from tiles_extra.png
    let supportBraceCanvas = null;
    let backwallTempleCanvas = null;
    function makePlaceholder(w, h) {
        return PAL.createOffscreen(w, h).canvas;
    }
    function sliceInto(dstList, img, count, fw, fh) {
        for (let i = 0; i < count; i++) {
            const dst = dstList[i];
            if (!dst)
                continue;
            const c = dst.getContext("2d");
            if (!c)
                continue;
            c.imageSmoothingEnabled = false;
            c.clearRect(0, 0, fw, fh);
            c.drawImage(img, i * fw, 0, fw, fh, 0, 0, fw, fh);
        }
    }
    function init() {
        if (initialized)
            return;
        initialized = true;
        const T = SIM.TILE;
        const capH = 7;
        // 1. Pre-allocate 4-bit autotile canvases (16 masks x 4 variants)
        // Sheet layout: 4 cols x 16 rows, idx = variant * 16 + mask
        ["dirt", "stone", "wood", "steel"].forEach((mat) => {
            autoCache[mat] = [];
            for (let mask = 0; mask < 16; mask++) {
                const vars = [];
                for (let v = 0; v < 4; v++) {
                    vars.push(makePlaceholder(T, T));
                }
                autoCache[mat][mask] = vars;
            }
            PAL.loadImage(`assets/tile_${mat}_bevel.png`, (img) => {
                for (let v = 0; v < 4; v++) {
                    for (let mask = 0; mask < 16; mask++) {
                        const idx = v * 16 + mask;
                        const col = idx % 4;
                        const row = Math.floor(idx / 4);
                        const dst = autoCache[mat][mask][v];
                        const c = dst.getContext("2d");
                        if (!c)
                            continue;
                        c.imageSmoothingEnabled = false;
                        c.clearRect(0, 0, T, T);
                        c.drawImage(img, col * T, row * T, T, T, 0, 0, T, T);
                    }
                }
            });
        });
        // 2. Temple carved decals, damage cracks, moss patches (5 x T x T)
        for (let i = 0; i < 5; i++)
            decalSprites.push(makePlaceholder(T, T));
        PAL.loadImage("assets/tile_decals.png", (img) => sliceInto(decalSprites, img, 5, T, T));
        // 3. Grass tufts & hanging jungle vines (4 x T x capH)
        for (let i = 0; i < 4; i++)
            grassCaps.push(makePlaceholder(T, capH));
        PAL.loadImage("assets/grass_caps.png", (img) => sliceInto(grassCaps, img, 4, T, img.naturalHeight || capH));
        for (let i = 0; i < 4; i++)
            vineCaps.push(makePlaceholder(T, capH));
        PAL.loadImage("assets/vine_caps.png", (img) => sliceInto(vineCaps, img, 4, T, img.naturalHeight || capH));
        // 4. Extra structural tiles (11 x T x T)
        for (let i = 0; i < 11; i++)
            extraSprites.push(makePlaceholder(T, T));
        backwallTempleCanvas = extraSprites[9];
        supportBraceCanvas = extraSprites[10];
        PAL.loadImage("assets/tiles_extra.png", (img) => sliceInto(extraSprites, img, 11, T, T));
    }
    function tileMatchesGroup(t, self) {
        if (t === self)
            return true;
        // Let steel/stone/dirt join seamlessly at ground edges if desired? Keep material borders distinct!
        return false;
    }
    // Non-collision underground backwalls & X-braced timber/steel supports beneath bridges & platforms
    function renderSupports(ctx, st, camX, camY, viewW, viewH) {
        init();
        const T = SIM.TILE;
        const x0 = Math.max(1, Math.floor(camX / T) - 1);
        const x1 = Math.min(st.cols - 2, Math.ceil((camX + viewW) / T) + 1);
        const y0 = Math.max(0, Math.floor(camY / T) - 1);
        const y1 = Math.min(st.rows - 2, Math.ceil((camY + viewH) / T) + 1);
        // Non-collision underground backwalls & X-braced timber/steel supports beneath bridges & platforms
        // Zero per-tile ctx.save()/restore(): batch translucent braces cleanly!
        const prevAlpha = ctx.globalAlpha;
        const bracePositions = [];
        for (let ty = y0; ty <= y1; ty++) {
            const rowOff = ty * st.cols;
            for (let tx = x0; tx <= x1; tx++) {
                const t = st.tiles[rowOff + tx];
                if (t !== SIM.T_EMPTY && t !== SIM.T_LADDER && t !== SIM.T_SCAFFOLD)
                    continue;
                const wx = Math.round(tx * T - camX);
                const wy = Math.round(ty * T - camY);
                // 1. Recessed bunker/temple chamber interior backwall if roof sits 1..5 tiles above
                let hasRoof = false;
                for (let up = 1; up <= 5 && ty - up >= 0; up++) {
                    const rt = st.tiles[(ty - up) * st.cols + tx];
                    if (SIM.isSolidTile(rt) || rt === SIM.T_WOOD_BRIDGE || rt === SIM.T_SCAFFOLD) {
                        if (ty >= 14 || rt === SIM.T_DIRT || rt === SIM.T_STONE || rt === SIM.T_STEEL) {
                            hasRoof = true;
                        }
                        break;
                    }
                }
                if (hasRoof) {
                    if (backwallTempleCanvas)
                        ctx.drawImage(backwallTempleCanvas, wx, wy);
                    if (supportBraceCanvas && tx % 4 === 0) {
                        bracePositions.push(wx, wy, 0);
                    }
                    ctx.fillStyle = "rgba(18, 14, 24, 0.34)";
                    ctx.fillRect(wx, wy, T, T);
                    continue;
                }
                // 2. Vertical structural support pillars below floating wood bridges / hazard beams
                let overheadType = 0;
                let overheadTy = -1;
                for (let up = 1; up <= 4 && ty - up >= 0; up++) {
                    const rt = st.tiles[(ty - up) * st.cols + tx];
                    if (rt !== SIM.T_EMPTY) {
                        if (rt === SIM.T_WOOD_BRIDGE || rt === SIM.T_HAZARD || rt === SIM.T_SCAFFOLD) {
                            overheadType = rt;
                            overheadTy = ty - up;
                        }
                        break;
                    }
                }
                if (overheadType && overheadTy >= 0) {
                    const leftSame = SIM.getTile(st, tx - 1, overheadTy) === overheadType;
                    const rightSame = SIM.getTile(st, tx + 1, overheadTy) === overheadType;
                    if (!leftSame || !rightSame || (tx % 3 === 0)) {
                        if (supportBraceCanvas)
                            bracePositions.push(wx, wy, 1);
                    }
                }
            }
        }
        if (supportBraceCanvas && bracePositions.length > 0) {
            ctx.globalAlpha = 0.45;
            for (let i = 0; i < bracePositions.length; i += 3) {
                if (bracePositions[i + 2] === 0)
                    ctx.drawImage(supportBraceCanvas, bracePositions[i], bracePositions[i + 1]);
            }
            ctx.globalAlpha = 0.72;
            for (let i = 0; i < bracePositions.length; i += 3) {
                if (bracePositions[i + 2] === 1)
                    ctx.drawImage(supportBraceCanvas, bracePositions[i], bracePositions[i + 1]);
            }
            ctx.globalAlpha = prevAlpha;
        }
    }
    function renderTiles(ctx, st, camX, camY, viewW, viewH, time, protoView) {
        init();
        const T = SIM.TILE;
        const x0 = Math.max(0, Math.floor(camX / T) - 1);
        const x1 = Math.min(st.cols - 1, Math.ceil((camX + viewW) / T) + 1);
        const y0 = Math.max(0, Math.floor(camY / T) - 1);
        const y1 = Math.min(st.rows - 1, Math.ceil((camY + viewH) / T) + 1);
        if (protoView) {
            for (let ty = y0; ty <= y1; ty++) {
                for (let tx = x0; tx <= x1; tx++) {
                    const t = st.tiles[ty * st.cols + tx];
                    if (t === SIM.T_EMPTY)
                        continue;
                    const wx = Math.round(tx * T - camX);
                    const wy = Math.round(ty * T - camY);
                    const colorMap = {
                        [SIM.T_DIRT]: "#8a5232",
                        [SIM.T_STONE]: "#68665c",
                        [SIM.T_WOOD]: "#b06a3b",
                        [SIM.T_STEEL]: "#4d526b",
                        [SIM.T_SCAFFOLD]: "#746d87",
                        [SIM.T_LADDER]: "#c98b44",
                        [SIM.T_SPIKE]: "#c42d3e",
                        [SIM.T_LAVA]: "#ff5c21",
                        [SIM.T_HAZARD]: "#b8862b",
                        [SIM.T_WOOD_BRIDGE]: "#c97e42",
                        [SIM.T_BOULDER]: "#96907c",
                    };
                    ctx.fillStyle = colorMap[t] || "#ff00ff";
                    ctx.fillRect(wx, wy, T, t === SIM.T_WOOD_BRIDGE || t === SIM.T_SCAFFOLD ? 6 : T);
                    ctx.strokeStyle = "#181425";
                    ctx.strokeRect(wx + 0.5, wy + 0.5, T - 1, T - 1);
                }
            }
            return;
        }
        const stageTheme = SIM.STAGE_META[st.stageIndex || 0]?.theme || "jungle";
        const lavaIdx = Math.floor(time * 4) % 2 === 0 ? 5 : 6;
        // Pass 1: Base tiles + carved reliefs + damage cracks
        for (let ty = y0; ty <= y1; ty++) {
            for (let tx = x0; tx <= x1; tx++) {
                const idx = ty * st.cols + tx;
                const t = st.tiles[idx];
                if (t === SIM.T_EMPTY)
                    continue;
                const wx = Math.round(tx * T - camX);
                const wy = Math.round(ty * T - camY);
                const h = PAL.hash2d(tx, ty);
                const hp = st.tileHp[idx];
                let mat = null;
                if (t === SIM.T_DIRT)
                    mat = "dirt";
                else if (t === SIM.T_STONE)
                    mat = "stone";
                else if (t === SIM.T_WOOD)
                    mat = "wood";
                else if (t === SIM.T_STEEL)
                    mat = "steel";
                if (mat) {
                    const n = tileMatchesGroup(SIM.getTile(st, tx, ty - 1), t) ? 1 : 0;
                    const e = tileMatchesGroup(SIM.getTile(st, tx + 1, ty), t) ? 2 : 0;
                    const s = tileMatchesGroup(SIM.getTile(st, tx, ty + 1), t) ? 4 : 0;
                    const w = tileMatchesGroup(SIM.getTile(st, tx - 1, ty), t) ? 8 : 0;
                    const mask = n | e | s | w;
                    const variant = Math.floor(h * 4) % 4;
                    const tileCanvas = autoCache[mat]?.[mask]?.[variant];
                    if (tileCanvas)
                        ctx.drawImage(tileCanvas, wx, wy);
                    // Mayan temple reliefs strictly on jungle/canyon STONE (clean masonry elsewhere!)
                    if (t === SIM.T_STONE && decalSprites.length >= 5) {
                        const h2 = PAL.hash2d(tx + 19, ty - 7);
                        const hasMayanCarvings = stageTheme === "jungle" || stageTheme === "canyon";
                        if (hp >= 3) {
                            if (hasMayanCarvings && mask === 15 && h2 < 0.14) {
                                // Carved stone idol on interior temple blocks
                                ctx.drawImage(decalSprites[1], wx, wy);
                            }
                            else if (hasMayanCarvings && (mask & 5) === 5 && h2 > 0.72) {
                                // Mayan meander cornice / column relief
                                ctx.drawImage(decalSprites[0], wx, wy);
                            }
                            else if (SIM.getTile(st, tx, ty - 1) === SIM.T_EMPTY && h2 < 0.35 && stageTheme === "jungle") {
                                ctx.drawImage(decalSprites[4], wx, wy);
                            }
                        }
                        else if (hp === 2) {
                            ctx.drawImage(decalSprites[2], wx, wy);
                        }
                        else if (hp <= 1) {
                            ctx.drawImage(decalSprites[3], wx, wy);
                        }
                    }
                    else if (t === SIM.T_DIRT && stageTheme === "jungle" && SIM.getTile(st, tx, ty - 1) === SIM.T_EMPTY && decalSprites[4] && h > 0.74) {
                        ctx.drawImage(decalSprites[4], wx, wy);
                    }
                    continue;
                }
                if (t === SIM.T_HAZARD) {
                    ctx.drawImage(extraSprites[0], wx, wy);
                }
                else if (t === SIM.T_WOOD_BRIDGE) {
                    ctx.drawImage(extraSprites[1], wx, wy);
                }
                else if (t === SIM.T_SCAFFOLD) {
                    ctx.drawImage(extraSprites[2], wx, wy);
                }
                else if (t === SIM.T_LADDER) {
                    ctx.drawImage(extraSprites[3], wx, wy);
                }
                else if (t === SIM.T_SPIKE) {
                    ctx.drawImage(extraSprites[4], wx, wy);
                }
                else if (t === SIM.T_LAVA) {
                    ctx.drawImage(extraSprites[lavaIdx], wx, wy);
                }
                else if (t === SIM.T_BOULDER) {
                    ctx.drawImage(hp <= 2 ? extraSprites[8] : extraSprites[7], wx, wy);
                    if (hp === 1 && decalSprites[3])
                        ctx.drawImage(decalSprites[3], wx, wy);
                }
            }
        }
        // Pass 2: Grass tufts & hanging temple vines (strictly above/below exposed surfaces)
        for (let ty = y0; ty <= y1; ty++) {
            for (let tx = x0; tx <= x1; tx++) {
                const t = st.tiles[ty * st.cols + tx];
                if (t !== SIM.T_DIRT && t !== SIM.T_STONE && t !== SIM.T_WOOD_BRIDGE)
                    continue;
                const wx = Math.round(tx * T - camX);
                const wy = Math.round(ty * T - camY);
                const up = SIM.getTile(st, tx, ty - 1);
                const down = SIM.getTile(st, tx, ty + 1);
                const hv = PAL.hash2d(tx * 3 + 5, ty * 7 + 11);
                // Top grass blades on DIRT (and jungle exposed STONE)
                if (up === SIM.T_EMPTY && (t === SIM.T_DIRT || (t === SIM.T_STONE && stageTheme === "jungle" && hv < 0.45))) {
                    const gc = grassCaps[Math.floor(hv * 4) % grassCaps.length];
                    if (gc)
                        ctx.drawImage(gc, wx, wy - 2);
                }
                // Hanging ceiling vines under overhanging DIRT, STONE, or WOOD_BRIDGE
                if (down === SIM.T_EMPTY && stageTheme === "jungle" && hv > 0.48) {
                    const vc = vineCaps[Math.floor(PAL.hash2d(tx + 3, ty + 9) * 4) % vineCaps.length];
                    if (vc)
                        ctx.drawImage(vc, wx, wy + T - 1);
                }
            }
        }
        // Pass 3: Pixel-aligned scorch marks left by extinguished grass/wood/dirt fires
        const scorched = st.scorchedTiles || [];
        for (let i = 0; i < scorched.length; i++) {
            const sc = scorched[i];
            if (sc.tx < x0 || sc.tx > x1 || sc.ty < y0 || sc.ty > y1)
                continue;
            if (SIM.getTile(st, sc.tx, sc.ty) === SIM.T_EMPTY)
                continue;
            const sx = Math.round(sc.tx * T - camX);
            const sy = Math.round(sc.ty * T - camY);
            ctx.fillStyle = "rgba(24, 20, 37, 0.56)";
            ctx.fillRect(sx, sy, T, 3);
            if (Math.floor(time * 6 + i) % 3 === 0) {
                ctx.fillStyle = "#ff7a2b";
                ctx.fillRect(sx + ((i * 5) % (T - 2)), sy, 1, 1);
            }
        }
    }
    function renderBoulderEntity(ctx, sx, sy, rumbling, time, protoView) {
        init();
        const T = SIM.TILE;
        const half = Math.floor(T / 2);
        if (protoView) {
            ctx.fillStyle = "#96907c";
            ctx.fillRect(Math.round(sx - half + 1), Math.round(sy - half + 1), T - 2, T - 2);
            ctx.strokeStyle = PAL.RIM_GOLD;
            ctx.strokeRect(Math.round(sx - half + 1) + 0.5, Math.round(sy - half + 1) + 0.5, T - 3, T - 3);
            return;
        }
        const jx = rumbling && Math.floor(time * 36) % 2 === 0 ? 1 : 0;
        const spr = rumbling ? extraSprites[8] : extraSprites[7];
        if (spr)
            ctx.drawImage(spr, Math.round(sx - half + jx), Math.round(sy - half));
    }
    window.BroStrikeTileRenderer = {
        init,
        renderSupports,
        renderTiles,
        renderBoulderEntity,
    };
})();
