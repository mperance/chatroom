"use strict";
/* Unified arcade pixel palette, deterministic hashing, Bayer dithering,
 * and boot-time offscreen sprite baking (alpha binarization + 1px outline + top-right solar rim light).
 * Zero per-frame getImageData/putImageData calls.
 */
(() => {
    "use strict";
    const SHADOW_INK = "#181425";
    const CHARCOAL_PURPLE = "#231B24";
    const RIM_GOLD = "#FFE787";
    const WARM_AMBER = "#F4A236";
    const IND_YELLOW = "#B8862B";
    const CANYON_HAZE = "rgba(215, 110, 55, 0.18)";
    const ENEMY_CORE = "#FFFFFF";
    const ENEMY_RIM = "#FF2468";
    const BAYER_4X4 = [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5],
    ];
    function hexToRgb(hex) {
        const clean = hex.replace("#", "");
        const n = parseInt(clean, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function hash2d(x, y) {
        let h = (x * 374761393 + y * 668265263) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    function createOffscreen(w, h) {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        return { canvas, ctx };
    }
    function bakePixelSprite(w, h, drawFn, opts) {
        const { canvas, ctx } = createOffscreen(w, h);
        drawFn(ctx);
        const binarize = opts?.binarize !== false;
        const outlineHex = opts?.outline === undefined ? SHADOW_INK : opts.outline;
        const rimHex = opts?.rimLight || null;
        const whiteFlash = !!opts?.whiteFlash;
        if (!binarize && !outlineHex && !rimHex && !whiteFlash) {
            return canvas;
        }
        const img = ctx.getImageData(0, 0, w, h);
        const data = img.data;
        const origOpaque = new Uint8Array(w * h);
        // Pass 1: Alpha Binarization (alpha < 128 -> 0, else 255)
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const idx = (y * w + x) * 4;
                const a = data[idx + 3];
                if (binarize) {
                    if (a < 128) {
                        data[idx + 3] = 0;
                    }
                    else {
                        data[idx + 3] = 255;
                        origOpaque[y * w + x] = 1;
                    }
                }
                else if (a > 0) {
                    origOpaque[y * w + x] = 1;
                }
            }
        }
        // Pass 2: Optional Top-Right Solar Rim Light on upper-right silhouette edges
        if (rimHex && !whiteFlash) {
            const [rr, rg, rb] = hexToRgb(rimHex);
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const p = y * w + x;
                    if (!origOpaque[p])
                        continue;
                    const upEmpty = y === 0 || origOpaque[(y - 1) * w + x] === 0;
                    const rightEmpty = x === w - 1 || origOpaque[y * w + (x + 1)] === 0;
                    const upRightEmpty = y === 0 || x === w - 1 || origOpaque[(y - 1) * w + (x + 1)] === 0;
                    if ((upEmpty && x >= Math.floor(w * 0.25)) || (rightEmpty && y <= Math.floor(h * 0.72)) || (upRightEmpty && (upEmpty || rightEmpty))) {
                        const idx = p * 4;
                        // Blend 65% toward warm solar rim color while preserving dark eye/metal contrast
                        const lum = data[idx] * 0.3 + data[idx + 1] * 0.59 + data[idx + 2] * 0.11;
                        if (lum > 34) {
                            data[idx] = Math.round(data[idx] * 0.35 + rr * 0.65);
                            data[idx + 1] = Math.round(data[idx + 1] * 0.35 + rg * 0.65);
                            data[idx + 2] = Math.round(data[idx + 2] * 0.35 + rb * 0.65);
                        }
                    }
                }
            }
        }
        // Pass 3: Optional pure-white hit flash silhouette
        if (whiteFlash) {
            for (let i = 0; i < w * h; i++) {
                if (origOpaque[i]) {
                    const idx = i * 4;
                    data[idx] = 255;
                    data[idx + 1] = 252;
                    data[idx + 2] = 240;
                    data[idx + 3] = 255;
                }
            }
        }
        // Pass 4: Auto 1px dark outline on empty pixels bordering original opaque silhouette
        if (outlineHex) {
            const [or, og, ob] = hexToRgb(outlineHex);
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const p = y * w + x;
                    if (origOpaque[p])
                        continue;
                    const hasNeighbor = (x > 0 && origOpaque[p - 1]) ||
                        (x < w - 1 && origOpaque[p + 1]) ||
                        (y > 0 && origOpaque[p - w]) ||
                        (y < h - 1 && origOpaque[p + w]);
                    if (hasNeighbor) {
                        const idx = p * 4;
                        data[idx] = or;
                        data[idx + 1] = og;
                        data[idx + 2] = ob;
                        data[idx + 3] = 255;
                    }
                }
            }
        }
        ctx.putImageData(img, 0, 0);
        return canvas;
    }
    function fillPixelCircle(ctx, cx, cy, r, color) {
        const ir = Math.max(1, Math.round(r));
        const ix = Math.round(cx);
        const iy = Math.round(cy);
        ctx.fillStyle = color;
        for (let dy = -ir; dy <= ir; dy++) {
            const span = Math.floor(Math.sqrt(ir * ir - dy * dy + 0.25));
            ctx.fillRect(ix - span, iy + dy, span * 2 + 1, 1);
        }
    }
    function fillBayerCircle(ctx, cx, cy, r, color, threshold = 8) {
        const ir = Math.max(1, Math.round(r));
        const ix = Math.round(cx);
        const iy = Math.round(cy);
        ctx.fillStyle = color;
        const r2 = ir * ir;
        for (let dy = -ir; dy <= ir; dy++) {
            for (let dx = -ir; dx <= ir; dx++) {
                if (dx * dx + dy * dy <= r2) {
                    const px = ix + dx;
                    const py = iy + dy;
                    if (BAYER_4X4[((py % 4) + 4) % 4][((px % 4) + 4) % 4] < threshold) {
                        ctx.fillRect(px, py, 1, 1);
                    }
                }
            }
        }
    }
    const assetBase = (() => {
        try {
            const cs = typeof document !== "undefined" ? document.currentScript : null;
            const src = cs && cs.src ? cs.src : "";
            if (src) {
                const u = new URL(src, window.location.href);
                const dir = u.pathname.replace(/(?:\/(?:dist|src))?\/[^/]+$/, "/");
                return u.origin + (dir.endsWith("/") ? dir : dir + "/");
            }
        }
        catch (_) {
            // Fallback to relative paths
        }
        return "";
    })();
    const imageCache = new Map();
    const jsonCache = new Map();
    const jsonPending = new Map();
    function resolveAssetUrl(relPath) {
        const clean = relPath.replace(/^\/+/, "");
        return assetBase ? (assetBase.endsWith("/") ? assetBase + clean : assetBase + "/" + clean) : clean;
    }
    function loadImage(relPath, onLoad) {
        const url = resolveAssetUrl(relPath);
        let img = imageCache.get(url);
        if (!img) {
            img = new Image();
            img.decoding = "sync";
            imageCache.set(url, img);
            img.src = url;
        }
        if (onLoad) {
            if (img.complete && img.naturalWidth > 0) {
                onLoad(img);
            }
            else {
                img.addEventListener("load", () => {
                    if (img && img.naturalWidth > 0)
                        onLoad(img);
                }, { once: true });
            }
        }
        return img;
    }
    function loadJson(relPath, cb) {
        const url = resolveAssetUrl(relPath);
        if (jsonCache.has(url)) {
            cb(jsonCache.get(url));
            return;
        }
        let waiters = jsonPending.get(url);
        if (waiters) {
            waiters.push(cb);
            return;
        }
        waiters = [cb];
        jsonPending.set(url, waiters);
        fetch(url)
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
            const list = jsonPending.get(url) || [];
            jsonPending.delete(url);
            if (!data)
                return;
            jsonCache.set(url, data);
            for (let i = 0; i < list.length; i++)
                list[i](data);
        })
            .catch(() => {
            jsonPending.delete(url);
        });
    }
    window.BroStrikePalette = {
        SHADOW_INK,
        CHARCOAL_PURPLE,
        RIM_GOLD,
        WARM_AMBER,
        IND_YELLOW,
        CANYON_HAZE,
        ENEMY_CORE,
        ENEMY_RIM,
        assetBase,
        hash2d,
        createOffscreen,
        bakePixelSprite,
        fillPixelCircle,
        fillBayerCircle,
        loadImage,
        loadJson,
    };
})();
