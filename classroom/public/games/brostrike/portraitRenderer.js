"use strict";
/* Data-driven 80x80 Movie-Accurate Retro Arcade Portrait Renderer & Live Rescue Banner for BROSTRIKE.
 * Loads 320x80 (4-frame) pixel-art portrait strips (IDLE0, IDLE1, SHOOTING, HURT)
 * plus T-800 endoskeleton override for Governator special transformation.
 * Layers crisp arcade background patterns, visor glint, muzzle reflection,
 * <35% HP distress indicator, and skewed RESCUE_BANNER at native pixel precision.
 */
(() => {
    "use strict";
    const PAL = window.BroStrikePalette;
    const SIM = window.BroStrikeSim;
    const SIZE = 80;
    const HERO_IDS = [
        "rambone", "bazooker", "pyrobro", "falcon",
        "neobro", "governator", "robocop", "wickbro", "indiana", "judge",
    ];
    const CONFIGS = {
        rambone: {
            id: "rambone",
            name: "蓝波",
            codename: "RAMBONE",
            bgBase: "#3b1721",
            bgAccent: "#632230",
            pattern: "speedlines",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#2b4a26",
            suitMid: "#487836",
            suitBright: "#7fb04d",
            accent: "#e02b36",
            hasVisorGlint: false,
        },
        bazooker: {
            id: "bazooker",
            name: "爆破王",
            codename: "BAZOOKER",
            bgBase: "#1e2e20",
            bgAccent: "#2f4a32",
            pattern: "radar",
            skinBase: "#f2bb8c",
            skinMid: "#cc865c",
            skinShadow: "#6e3838",
            suitDark: "#2d3826",
            suitMid: "#49593e",
            suitBright: "#6d855c",
            accent: "#f0a626",
            hasVisorGlint: false,
        },
        pyrobro: {
            id: "pyrobro",
            name: "烈焰狂",
            codename: "PYROBRO",
            bgBase: "#331a18",
            bgAccent: "#5c2618",
            pattern: "embers",
            skinBase: "#e09c72",
            skinMid: "#a35e47",
            skinShadow: "#5c2e2e",
            suitDark: "#8f2c1b",
            suitMid: "#d45522",
            suitBright: "#ff8c2b",
            accent: "#ffb830",
            hasVisorGlint: true,
        },
        falcon: {
            id: "falcon",
            name: "苍鹰",
            codename: "FALCON",
            bgBase: "#1b2442",
            bgAccent: "#2b3a66",
            pattern: "sunset",
            skinBase: "#ffcf9e",
            skinMid: "#d98f66",
            skinShadow: "#6e3744",
            suitDark: "#1c2642",
            suitMid: "#2d3d66",
            suitBright: "#49639c",
            accent: "#3de8ff",
            hasVisorGlint: true,
        },
        neobro: {
            id: "neobro",
            name: "尼奥",
            codename: "THE ONE",
            bgBase: "#0a1c14",
            bgAccent: "#143d28",
            pattern: "radar",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#181d2b",
            suitMid: "#2a3347",
            suitBright: "#4a5875",
            accent: "#4aff9b",
            hasVisorGlint: true,
        },
        governator: {
            id: "governator",
            name: "州长",
            codename: "BROMINATOR",
            bgBase: "#2b121b",
            bgAccent: "#541d26",
            pattern: "speedlines",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#1e202b",
            suitMid: "#383d52",
            suitBright: "#8f9ec4",
            accent: "#ff3b47",
            hasVisorGlint: false,
        },
        robocop: {
            id: "robocop",
            name: "机械战警",
            codename: "BROBOCOP",
            bgBase: "#142038",
            bgAccent: "#243b66",
            pattern: "radar",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#2b364d",
            suitMid: "#5b6e94",
            suitBright: "#b8d0f2",
            accent: "#38dfff",
            hasVisorGlint: true,
        },
        wickbro: {
            id: "wickbro",
            name: "疾速杀神",
            codename: "BABA YAGA",
            bgBase: "#211626",
            bgAccent: "#422745",
            pattern: "sunset",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#181b24",
            suitMid: "#2d3242",
            suitBright: "#b5c4e6",
            accent: "#ffe787",
            hasVisorGlint: false,
        },
        indiana: {
            id: "indiana",
            name: "夺宝奇兵",
            codename: "DR. BRO",
            bgBase: "#302014",
            bgAccent: "#593b20",
            pattern: "embers",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#4a2a19",
            suitMid: "#784629",
            suitBright: "#edd49d",
            accent: "#ffba3b",
            hasVisorGlint: false,
        },
        judge: {
            id: "judge",
            name: "特警判官",
            codename: "BRO DREDD",
            bgBase: "#2b161b",
            bgAccent: "#572129",
            pattern: "speedlines",
            skinBase: "#ffcf9e",
            skinMid: "#eba06c",
            skinShadow: "#783a39",
            suitDark: "#1c2338",
            suitMid: "#2f3d63",
            suitBright: "#f7be38",
            accent: "#f7be38",
            hasVisorGlint: true,
        },
    };
    let initialized = false;
    const assets = new Map();
    const readyWaiters = [];
    let scratch = null;
    let bannerTimer = 0;
    const BANNER_DUR = 0.85;
    let bannerHeroId = "rambone";
    let bannerSubtitle = "JOINED THE FIGHT!";
    function bakePatternBg(cfg) {
        const { canvas, ctx } = PAL.createOffscreen(SIZE, SIZE);
        ctx.fillStyle = cfg.bgBase;
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.fillStyle = cfg.bgAccent;
        if (cfg.pattern === "speedlines") {
            for (const y of [6, 18, 30, 44, 58, 70])
                ctx.fillRect(0, y, SIZE, 4);
            ctx.fillStyle = "rgba(255,255,255,0.05)";
            for (const y of [12, 36, 64])
                ctx.fillRect(0, y, SIZE, 2);
        }
        else if (cfg.pattern === "embers") {
            ctx.fillRect(0, 48, SIZE, 32);
            for (const [ex, ey] of [[10, 14], [66, 12], [14, 38], [68, 44], [22, 62], [60, 26], [42, 10]]) {
                ctx.fillStyle = ex % 4 === 0 ? PAL.WARM_AMBER : PAL.RIM_GOLD;
                ctx.fillRect(ex, ey, 3, 3);
            }
        }
        else if (cfg.pattern === "sunset") {
            for (let y = 0; y < SIZE; y += 14)
                ctx.fillRect(0, y, SIZE, 6);
        }
        else {
            for (let g = 16; g < SIZE; g += 16) {
                ctx.fillRect(g, 0, 1, SIZE);
                ctx.fillRect(0, g, SIZE, 1);
            }
            ctx.fillStyle = "rgba(74, 255, 155, 0.08)";
            for (let g = 8; g < SIZE; g += 16)
                ctx.fillRect(0, g, SIZE, 1);
        }
        // Crisp dark corner vignette blocks for dramatic movie-poster depth
        ctx.fillStyle = "rgba(12, 8, 20, 0.35)";
        ctx.fillRect(0, 0, SIZE, 4);
        ctx.fillRect(0, SIZE - 4, SIZE, 4);
        return canvas;
    }
    function frameIndexFor(state, time) {
        if (state === "SHOOTING")
            return 2;
        if (state === "HURT")
            return 3;
        return Math.floor(time / 0.55) % 2;
    }
    function compositeInto(ctx, cfg, asset, state, time, lowHp, altMode = false) {
        ctx.drawImage(asset.bg, 0, 0);
        if (altMode) {
            ctx.fillStyle = "rgba(255, 36, 56, 0.24)";
            ctx.fillRect(0, 0, SIZE, SIZE);
        }
        const useAlt = altMode && asset.altLoaded && asset.altSheet;
        const img = useAlt ? asset.altSheet : (asset.loaded ? asset.sheet : null);
        if (img) {
            const fw = img.naturalHeight || asset.frameH || SIZE;
            const fh = img.naturalHeight || asset.frameH || SIZE;
            const frames = Math.max(1, Math.floor((img.naturalWidth || fw) / fw));
            const fIdx = Math.min(frames - 1, frameIndexFor(state, time));
            const bobY = state === "IDLE" ? (Math.floor(time / 0.55) % 2) * 2 : 0;
            const shootJx = state === "SHOOTING" && Math.floor(time * 32) % 2 === 0 ? 2 : 0;
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, fIdx * fw, 0, fw, fh, shootJx, bobY, SIZE, SIZE);
        }
        if (state === "HURT" && Math.floor(time * 24) % 4 < 3) {
            ctx.fillStyle = "rgba(255, 42, 68, 0.28)";
            ctx.fillRect(0, 0, SIZE, SIZE);
        }
        // Periodic 2.6s crisp diagonal visor glint
        if (cfg.hasVisorGlint && state !== "HURT" && !altMode) {
            const cycle = time % 2.6;
            if (cycle < 0.26) {
                const step = Math.floor((cycle / 0.26) * 28);
                ctx.fillStyle = "#FFFFFF";
                for (let i = 0; i < 6; i++) {
                    const gx = 24 + step - i;
                    const gy = 26 + i;
                    if (gx >= 24 && gx <= 56 && gy >= 24 && gy <= 35)
                        ctx.fillRect(gx, gy, 2, 2);
                }
            }
        }
        if (lowHp && !altMode) {
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(24, 42, 12, 6);
            ctx.fillStyle = "#f2dec4";
            ctx.fillRect(26, 44, 8, 2);
            const swY = 20 + (Math.floor(time * 4) % 5);
            ctx.fillStyle = PAL.SHADOW_INK;
            ctx.fillRect(58, swY, 5, 7);
            ctx.fillStyle = "#69e8ff";
            ctx.fillRect(60, swY + 2, 2, 4);
        }
    }
    function refreshDataUrls(hid) {
        const asset = assets.get(hid);
        if (!asset || typeof document === "undefined")
            return;
        const tmp = PAL.createOffscreen(SIZE, SIZE);
        const states = ["IDLE", "SHOOTING", "HURT"];
        for (const st of states) {
            tmp.ctx.clearRect(0, 0, SIZE, SIZE);
            compositeInto(tmp.ctx, CONFIGS[hid], asset, st, 0, false);
            asset.dataUrls[st] = tmp.canvas.toDataURL("image/png");
        }
    }
    function init() {
        if (initialized)
            return;
        initialized = true;
        const list = (SIM && SIM.HERO_ORDER) || HERO_IDS;
        for (const rawId of list) {
            const hid = CONFIGS[rawId] ? rawId : "rambone";
            if (assets.has(hid))
                continue;
            const asset = {
                bg: bakePatternBg(CONFIGS[hid]),
                sheet: null,
                loaded: false,
                frameW: SIZE,
                frameH: SIZE,
                altSheet: null,
                altLoaded: false,
                dataUrls: {},
            };
            assets.set(hid, asset);
            refreshDataUrls(hid);
            asset.sheet = PAL.loadImage(`assets/portrait_${hid}.png`, (img) => {
                asset.loaded = true;
                asset.frameW = img.naturalHeight || SIZE;
                asset.frameH = img.naturalHeight || SIZE;
                refreshDataUrls(hid);
                for (let i = 0; i < readyWaiters.length; i++)
                    readyWaiters[i]();
            });
            if (hid === "governator") {
                asset.altSheet = PAL.loadImage("assets/portrait_governator_t800.png", () => {
                    asset.altLoaded = true;
                });
            }
        }
    }
    function onReady(cb) {
        init();
        readyWaiters.push(cb);
        for (const a of assets.values()) {
            if (a.loaded) {
                cb();
                break;
            }
        }
    }
    function getConfig(heroId) {
        const hid = CONFIGS[heroId] ? heroId : "rambone";
        return CONFIGS[hid];
    }
    function getPortraitDataUrl(heroId, state = "IDLE") {
        init();
        const hid = CONFIGS[heroId] ? heroId : "rambone";
        const asset = assets.get(hid);
        return (asset && (asset.dataUrls[state] || asset.dataUrls.IDLE)) || "";
    }
    function renderPortrait(ctx, heroId, state, time, x, y, scale = 1, lowHp = false, altMode = false) {
        init();
        const hid = CONFIGS[heroId] ? heroId : "rambone";
        const asset = assets.get(hid);
        if (!asset)
            return;
        if (!scratch)
            scratch = PAL.createOffscreen(SIZE, SIZE);
        scratch.ctx.clearRect(0, 0, SIZE, SIZE);
        compositeInto(scratch.ctx, CONFIGS[hid], asset, state, time, lowHp, altMode);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(scratch.canvas, Math.round(x), Math.round(y), Math.round(SIZE * scale), Math.round(SIZE * scale));
        ctx.restore();
    }
    function triggerRescueBanner(heroId, subtitle) {
        init();
        bannerHeroId = CONFIGS[heroId] ? heroId : "rambone";
        bannerSubtitle = subtitle || "HERO SWITCHED · GO! GO! GO!";
        bannerTimer = BANNER_DUR;
    }
    function updateBanner(dt) {
        if (bannerTimer > 0)
            bannerTimer = Math.max(0, bannerTimer - dt);
    }
    function renderRescueBanner(ctx, viewW, time) {
        if (bannerTimer <= 0)
            return;
        const cfg = getConfig(bannerHeroId);
        const p = 1 - bannerTimer / BANNER_DUR;
        let slideY = 0;
        if (p < 0.14)
            slideY = -Math.round((1 - p / 0.14) * 90);
        else if (p > 0.84)
            slideY = -Math.round(((p - 0.84) / 0.16) * 90);
        const isNarrow = viewW < 360;
        const bw = Math.min(viewW - 20, 326);
        const bh = isNarrow ? 74 : 88;
        const bx = Math.round((viewW - bw) / 2);
        const by = (isNarrow ? 108 : 44) + slideY;
        ctx.save();
        ctx.fillStyle = PAL.SHADOW_INK;
        ctx.beginPath();
        ctx.moveTo(bx + 12, by);
        ctx.lineTo(bx + bw, by);
        ctx.lineTo(bx + bw - 12, by + bh);
        ctx.lineTo(bx, by + bh);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = cfg.bgBase;
        ctx.beginPath();
        ctx.moveTo(bx + 14, by + 3);
        ctx.lineTo(bx + bw - 3, by + 3);
        ctx.lineTo(bx + bw - 14, by + bh - 3);
        ctx.lineTo(bx + 3, by + bh - 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = PAL.RIM_GOLD;
        ctx.fillRect(bx + 14, by + 3, bw - 17, 2);
        ctx.fillRect(bx + 3, by + bh - 5, bw - 17, 2);
        const pBox = isNarrow ? 58 : 76;
        const pScale = pBox / SIZE;
        const px = bx + 16;
        const py = by + Math.round((bh - pBox) / 2);
        ctx.fillStyle = PAL.SHADOW_INK;
        ctx.fillRect(px - 2, py - 1, pBox + 4, pBox + 2);
        renderPortrait(ctx, bannerHeroId, "SHOOTING", time, px, py, pScale, false);
        const tx = px + pBox + 12;
        ctx.font = isNarrow ? "900 14px monospace" : "900 18px monospace";
        ctx.fillStyle = PAL.SHADOW_INK;
        ctx.fillText(cfg.codename, tx + 2, by + (isNarrow ? 26 : 33));
        ctx.fillStyle = PAL.RIM_GOLD;
        ctx.fillText(cfg.codename, tx, by + (isNarrow ? 24 : 31));
        ctx.font = isNarrow ? "bold 10px monospace" : "bold 12px monospace";
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(cfg.name, tx, by + (isNarrow ? 42 : 51));
        ctx.font = isNarrow ? "bold 9px monospace" : "bold 10px monospace";
        ctx.fillStyle = cfg.accent;
        ctx.fillText(bannerSubtitle, tx, by + (isNarrow ? 58 : 69));
        ctx.restore();
    }
    window.BroStrikePortraitRenderer = {
        init,
        onReady,
        getConfig,
        getPortraitDataUrl,
        renderPortrait,
        triggerRescueBanner,
        updateBanner,
        renderRescueBanner,
    };
})();
