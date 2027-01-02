"use strict";
/* Shared deterministic simulation core for BROSTRIKE (武装突击队).
 * Runs identically in Node.js (authoritative 4-player server) and browser (prediction / solo).
 */
((root, factory) => {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    }
    else {
        root.BroStrikeSim = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
    "use strict";
    const TILE = 16;
    const VIEW_W = 480;
    const VIEW_H = 270;
    const TICK_DT = 1 / 60;
    const MAX_PLAYERS = 4;
    // Tile types (16x16 destructible tile grid)
    const T_EMPTY = 0;
    const T_DIRT = 1; // HP = 1, destructible by bullets, melee, crush & explosions
    const T_STONE = 2; // HP = 3, destructible by multiple shots or explosions
    const T_WOOD = 3; // HP = 1, destructible & flammable
    const T_STEEL = 4; // Indestructible boundary / load-bearing pillar
    const T_SCAFFOLD = 5; // One-way pass-through platform
    const T_LADDER = 6;
    const T_SPIKE = 7;
    const T_LAVA = 8;
    const T_HAZARD = 9;
    const T_WOOD_BRIDGE = 10; // HP = 1, destructible bridge (supports feet/boulders, crushes & burns)
    const T_BOULDER = 11; // HP = 4, converts into falling dynamic boulder when support beneath breaks
    const T_BARREL = 12; // Tile grid alias that spawns a BARREL prop (HP = 1, 0.15s / 0.12s fuse)
    const TILE_HP = {
        [T_DIRT]: 1,
        [T_STONE]: 3,
        [T_WOOD]: 1,
        [T_WOOD_BRIDGE]: 1,
        [T_BOULDER]: 4,
        [T_STEEL]: 999999,
        [T_HAZARD]: 999999,
        [T_SCAFFOLD]: 999999,
        [T_LADDER]: 999999,
        [T_SPIKE]: 999999,
        [T_LAVA]: 999999,
    };
    function isSolidTile(t) {
        return t === T_DIRT || t === T_STONE || t === T_WOOD || t === T_STEEL || t === T_HAZARD || t === T_BOULDER;
    }
    function isDestructibleTile(t) {
        return t === T_DIRT || t === T_STONE || t === T_WOOD || t === T_WOOD_BRIDGE || t === T_BOULDER;
    }
    function isSupportTile(t) {
        return isSolidTile(t) || t === T_WOOD_BRIDGE || t === T_SCAFFOLD;
    }
    const HERO_ORDER = [
        "rambone",
        "bazooker",
        "pyrobro",
        "falcon",
        "neobro",
        "governator",
        "robocop",
        "wickbro",
        "indiana",
        "judge",
    ];
    const HEROES = {
        rambone: {
            id: "rambone",
            name: "蓝波",
            title: "重机枪突击",
            weapon: "重机枪",
            specialName: "破片手雷",
            meleeName: "军刀突刺",
            color: "#ff5a4e",
            maxHp: 3,
            speed: 112,
            jumpVel: -268,
            fireCd: 0.088,
            specialCd: 0.45,
            maxSpecial: 3,
            meleeCd: 0.28,
            desc: "高射速重机枪压制 + 反弹爆破手雷",
        },
        bazooker: {
            id: "bazooker",
            name: "爆破王",
            title: "火箭爆破手",
            weapon: "RPG火箭筒",
            specialName: "遥控C4炸药",
            meleeName: "工兵铲重击",
            color: "#ffd145",
            maxHp: 3,
            speed: 102,
            jumpVel: -258,
            fireCd: 0.56,
            specialCd: 0.35,
            maxSpecial: 2,
            meleeCd: 0.34,
            desc: "大范围炸穿地形 + 高伤粘性C4",
        },
        pyrobro: {
            id: "pyrobro",
            name: "烈焰狂",
            title: "喷火清道夫",
            weapon: "烈焰喷射器",
            specialName: "燃烧瓶",
            meleeName: "消防战斧",
            color: "#ff8c2b",
            maxHp: 3,
            speed: 108,
            jumpVel: -262,
            fireCd: 0.065,
            specialCd: 0.65,
            maxSpecial: 3,
            meleeCd: 0.3,
            desc: "持续点燃敌军木墙 + 火焰区域封锁",
        },
        falcon: {
            id: "falcon",
            name: "苍鹰",
            title: "霰弹刀锋",
            weapon: "战术霰弹枪",
            specialName: "瞬步拔刀斩",
            meleeName: "疾风苦无",
            color: "#38dfff",
            maxHp: 3,
            speed: 122,
            jumpVel: -278,
            fireCd: 0.42,
            specialCd: 1.5,
            maxSpecial: 2,
            meleeCd: 0.24,
            desc: "五发贴脸轰杀 + 无敌穿透居合斩",
        },
        neobro: {
            id: "neobro",
            name: "尼奥",
            title: "救世主矩阵",
            weapon: "双持脉冲枪",
            specialName: "子弹时间弹反",
            meleeName: "寸拳冲击",
            color: "#4aff9b",
            maxHp: 3,
            speed: 118,
            jumpVel: -278,
            fireCd: 0.14,
            specialCd: 1.1,
            maxSpecial: 3,
            meleeCd: 0.22,
            desc: "双枪齐射 + 子弹时间震波反弹全弹幕",
        },
        governator: {
            id: "governator",
            name: "州长",
            title: "T-800终结者",
            weapon: "M134加特林",
            specialName: "合金霸体连雷",
            meleeName: "液压重拳",
            color: "#ff4757",
            maxHp: 4,
            speed: 104,
            jumpVel: -258,
            fireCd: 0.052,
            specialCd: 1.5,
            maxSpecial: 2,
            meleeCd: 0.32,
            desc: "超高射速火神炮扫荡 + 2.2秒霸体无敌炸弹雨",
        },
        robocop: {
            id: "robocop",
            name: "机械战警",
            title: "底特律铁警",
            weapon: "自动九三连发",
            specialName: "追踪飞弹齐射",
            meleeName: "数据刺刀",
            color: "#70a1ff",
            maxHp: 4,
            speed: 100,
            jumpVel: -254,
            fireCd: 0.26,
            specialCd: 1.1,
            maxSpecial: 3,
            meleeCd: 0.28,
            desc: "三连发穿甲点射 + 自动索敌追踪微飞弹",
        },
        wickbro: {
            id: "wickbro",
            name: "疾速杀神",
            title: "夜魔刺客",
            weapon: "莫桑比克穿甲",
            specialName: "枪斗翻滚齐射",
            meleeName: "致命铅笔",
            color: "#eccc68",
            maxHp: 3,
            speed: 120,
            jumpVel: -274,
            fireCd: 0.21,
            specialCd: 1.1,
            maxSpecial: 3,
            meleeCd: 0.20,
            desc: "贯穿重弹串烧整排敌人 + 无敌翻滚双面枪斗术",
        },
        indiana: {
            id: "indiana",
            name: "夺宝奇兵",
            title: "遗迹冒险家",
            weapon: "重型左轮",
            specialName: "超距引爆长鞭",
            meleeName: "响尾皮鞭",
            color: "#ffa502",
            maxHp: 3,
            speed: 114,
            jumpVel: -270,
            fireCd: 0.32,
            specialCd: 0.72,
            maxSpecial: 3,
            meleeCd: 0.25,
            desc: "高伤左轮破甲 + 超长鞭击远程引爆油桶/破笼",
        },
        judge: {
            id: "judge",
            name: "特警判官",
            title: "重装执法者",
            weapon: "立法者燃烧枪",
            specialName: "高爆审判重炮",
            meleeName: "电击警棍",
            color: "#ffd32a",
            maxHp: 4,
            speed: 108,
            jumpVel: -262,
            fireCd: 0.24,
            specialCd: 1.15,
            maxSpecial: 2,
            meleeCd: 0.26,
            desc: "燃烧弹持续灼烧 + 大当量高爆破壁重炮",
        },
    };
    const PLAYER_COLORS = ["#ff5252", "#3db4ff", "#49e07d", "#ffba3b"];
    const STAGE_META = [
        { id: "jungle", name: "丛林哨站", subtitle: "第1关 · 铁血重装战车", theme: "jungle", bossType: "tank" },
        { id: "canyon", name: "断崖游击营", subtitle: "第2关 · 人形Boss 血狼上校", theme: "canyon", bossType: "commando_boss" },
        { id: "harbor", name: "深海钻井港", subtitle: "第3关 · 人形Boss 炼狱纵火狂", theme: "harbor", bossType: "pyro_boss" },
        { id: "proving_ground", name: "爆破试验掩体", subtitle: "第4关 · 泰坦重装机甲", theme: "bunker", bossType: "mech" },
        { id: "neoncity", name: "霓虹矩阵大厦", subtitle: "第5关 · 人形Boss 矩阵特工长官", theme: "neoncity", bossType: "agent_boss" },
        { id: "arctic", name: "极地冰原前哨", subtitle: "第6关 · 人形Boss 幽灵狙击手", theme: "arctic", bossType: "sniper_boss" },
        { id: "citadel_dojo", name: "暗影忍宗要塞", subtitle: "第7关 · 人形Boss 绯红暗影忍者", theme: "citadel", bossType: "ninja_boss" },
        { id: "foundry", name: "熔岩铸造厂", subtitle: "第8关 · 人形Boss 链锯狂徒", theme: "volcano", bossType: "juggernaut_boss" },
        { id: "skycarrier", name: "高空钢铁母舰", subtitle: "第9关 · 黑鹰重型炮舰", theme: "citadel", bossType: "gunship" },
        { id: "final_citadel", name: "赤钢终极堡垒", subtitle: "第10关 · 终极人形Boss 赤钢大统领", theme: "volcano", bossType: "overlord_boss" },
    ];
    // Deterministic PRNG (Mulberry32)
    function rngNext(state) {
        let t = (state.seed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }
    function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
        return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
    }
    function emit(state, ev) {
        if (state.events.length < 220) {
            state.events.push(ev);
        }
    }
    function getTile(state, tx, ty) {
        if (tx < 0 || tx >= state.cols || ty < 0)
            return T_STEEL;
        if (ty >= state.rows)
            return T_STEEL;
        return state.tiles[ty * state.cols + tx];
    }
    function setTile(state, tx, ty, val, hpVal) {
        if (tx < 0 || tx >= state.cols || ty < 0 || ty >= state.rows)
            return;
        if (val === T_BARREL) {
            // Spawn a BARREL prop at this grid cell and leave tile empty
            state.props.push({
                id: state.nextId++,
                type: "barrel",
                x: tx * TILE + TILE / 2,
                y: (ty + 1) * TILE,
                vx: 0,
                vy: 0,
                alive: true,
                lit: false,
                ignited: false,
                fuse: 0,
                raised: false,
                hp: 1,
            });
            val = T_EMPTY;
            hpVal = 0;
        }
        const idx = ty * state.cols + tx;
        const nextHp = hpVal !== undefined ? hpVal : (TILE_HP[val] || 0);
        if (state.tiles[idx] === val && state.tileHp[idx] === nextHp)
            return;
        state.tiles[idx] = val;
        state.tileHp[idx] = nextHp;
        state.dirtyTiles.set(idx, [val, nextHp]);
    }
    function makeGrid(cols, rows) {
        const tiles = new Uint8Array(cols * rows);
        const tileHp = new Uint8Array(cols * rows);
        return { cols, rows, tiles, tileHp };
    }
    function fillRect(g, x0, y0, w, h, t) {
        const hp = Math.min(255, TILE_HP[t] || 0);
        for (let y = y0; y < y0 + h; y++) {
            if (y < 0 || y >= g.rows)
                continue;
            for (let x = x0; x < x0 + w; x++) {
                if (x < 0 || x >= g.cols)
                    continue;
                const i = y * g.cols + x;
                g.tiles[i] = t;
                g.tileHp[i] = hp;
            }
        }
    }
    // -------------------------------------------------------------------------
    // Handcrafted 10-Stage Campaign Builders (120 cols x 30 rows = 1920 x 480 px)
    // Tall 3-5 story buildings (up to 21 tiles / 336px high) + destructible bunkers
    // -------------------------------------------------------------------------
    function buildStage(stageIndex) {
        const idx = clamp(stageIndex | 0, 0, STAGE_META.length - 1);
        const cols = 120;
        const rows = 30;
        const groundY = 25;
        const g = makeGrid(cols, rows);
        const props = [];
        const enemies = [];
        const checkpoints = [];
        let nextId = 1;
        const nid = () => nextId++;
        const addProp = (type, tx, ty, extra) => {
            props.push(Object.assign({
                id: nid(),
                type,
                x: tx * TILE + TILE / 2,
                y: (ty + 1) * TILE,
                vx: 0,
                vy: 0,
                alive: true,
                lit: false,
                ignited: false,
                fuse: 0,
                raised: false,
                hp: type === "cage" ? 2 : 1,
            }, extra || {}));
        };
        const addEnemy = (kind, tx, ty, extra) => {
            const stats = {
                rifle: { hp: 2 + Math.floor(idx / 4), w: 12, h: 15, fireCd: Math.max(1.05, 1.45 - idx * 0.04), speed: 34 },
                shotgun: { hp: 4 + Math.floor(idx / 4), w: 13, h: 15, fireCd: 1.65, speed: 26 },
                rocket: { hp: 4 + Math.floor(idx / 3), w: 13, h: 15, fireCd: 2.25, speed: 22 },
                shield: { hp: 5 + Math.floor(idx / 3), w: 14, h: 16, fireCd: 1.85, speed: 24 },
                kamikaze: { hp: 2, w: 12, h: 15, fireCd: 99, speed: 78 },
                turret: { hp: 6 + Math.floor(idx / 3), w: 22, h: 16, fireCd: 1.1, speed: 0 },
            }[kind];
            enemies.push(Object.assign({
                id: nid(),
                kind,
                x: tx * TILE + TILE / 2,
                y: (ty + 1) * TILE,
                vx: 0,
                vy: 0,
                w: stats.w,
                h: stats.h,
                dir: -1,
                hp: stats.hp,
                maxHp: stats.hp,
                alive: true,
                alert: false,
                alertTimer: 0,
                fireTimer: 0.6 + (nextId % 5) * 0.16,
                telegraph: 0,
                speed: stats.speed,
                baseFireCd: stats.fireCd,
                burnTimer: 0,
                hurtTimer: 0,
                patrolOrigin: tx * TILE + TILE / 2,
                anim: 0,
            }, extra || {}));
        };
        // Indestructible bottom bedrock (rows 28..29) + outer world walls
        fillRect(g, 0, rows - 2, cols, 2, T_STEEL);
        fillRect(g, 0, 0, 1, rows, T_STEEL);
        fillRect(g, cols - 1, 0, 1, rows, T_STEEL);
        // Tall Multi-Story Tower Builder (each story 4 tiles high; 3-5 stories = 12-20 tiles tall!)
        const addTower = (tx0, baseY, w, stories, wallT, floorT, ladderSide = "right", garrison = ["rifle", "shotgun", "rocket"]) => {
            const storyH = 4;
            const topY = Math.max(3, baseY - stories * storyH);
            const lx = ladderSide === "left" ? tx0 + 1 : (ladderSide === "center" ? tx0 + Math.floor(w / 2) : tx0 + w - 2);
            for (let s = 0; s < stories; s++) {
                const fy = baseY - (s + 1) * storyH;
                const interiorY = baseY - s * storyH - 1;
                // Side pillars (leave ground-level doorway open on s === 0)
                if (s > 0) {
                    fillRect(g, tx0, fy + 1, 1, storyH - 1, wallT);
                    fillRect(g, tx0 + w - 1, fy + 1, 1, storyH - 1, wallT);
                }
                else {
                    fillRect(g, tx0, fy + 1, 1, 1, wallT);
                    fillRect(g, tx0 + w - 1, fy + 1, 1, 1, wallT);
                }
                // Story ceiling/floor slab (upper floors become bridges/roof slabs)
                const slab = s === stories - 1 ? floorT : ((s % 2 === 0) ? T_WOOD_BRIDGE : floorT);
                fillRect(g, tx0, fy, w, 1, slab);
                // Enemies & barrels inside floors
                const ek = garrison[(s + idx) % garrison.length];
                addEnemy(ek, tx0 + 2 + ((s * 2) % Math.max(2, w - 4)), interiorY);
                if (s % 2 === 0)
                    addProp("barrel", tx0 + Math.max(2, Math.floor(w / 2) - 1), interiorY);
                if (s === stories - 1) {
                    // Rooftop lookout + optional hanging boulder + rescue cage
                    addEnemy(idx >= 4 ? "rocket" : "rifle", tx0 + 2, fy - 1);
                    addProp("cage", tx0 + Math.max(3, Math.floor(w / 2)), fy - 1);
                    if (w >= 7) {
                        const bx = ladderSide === "left" ? tx0 + 2 : tx0 + 1;
                        fillRect(g, bx, fy, 2, 1, T_WOOD_BRIDGE);
                        fillRect(g, bx, fy - 1, 1, 1, T_BOULDER);
                    }
                }
            }
            // Full-height ladder climbing cleanly to rooftop topY (allowing top jump!)
            for (let ly = topY; ly < baseY; ly++) {
                const cur = getTile({ cols, rows, tiles: g.tiles }, lx, ly);
                if (cur === T_EMPTY || cur === T_WOOD_BRIDGE || cur === T_SCAFFOLD || cur === floorT) {
                    fillRect(g, lx, ly, 1, 1, T_LADDER);
                }
            }
        };
        const addSkyBridge = (tx0, w, by, hazard) => {
            fillRect(g, tx0, groundY, w, 3, T_EMPTY);
            fillRect(g, tx0, groundY + 2, w, 1, hazard);
            fillRect(g, tx0, by, w, 1, T_WOOD_BRIDGE);
            fillRect(g, tx0 + 1, by - 5, Math.max(3, w - 2), 1, T_SCAFFOLD);
            addProp("barrel", tx0 + Math.floor(w / 2), by - 1);
            addEnemy(idx >= 5 ? "rocket" : "rifle", tx0 + Math.floor(w / 2) - 1, by - 6);
        };
        let spawnX = 4 * TILE;
        let spawnY = (groundY - 1) * TILE - 8;
        const evacX = 115 * TILE + 8;
        const evacY = (groundY - 7) * TILE;
        const themeFloor = [
            T_DIRT, T_DIRT, T_STONE, T_DIRT, T_STONE,
            T_STONE, T_STONE, T_STONE, T_STEEL, T_STONE,
        ][idx];
        const themeWall = [
            T_WOOD, T_STONE, T_WOOD, T_DIRT, T_STONE,
            T_STONE, T_WOOD, T_STONE, T_STEEL, T_STONE,
        ][idx];
        // Base continuous ground (rows 25..27)
        fillRect(g, 1, groundY, cols - 2, 3, themeFloor);
        if (themeFloor === T_DIRT)
            fillRect(g, 1, groundY + 2, cols - 2, 1, T_STONE);
        if (idx === 3) {
            // === Stage 4: Subterranean Proving Bunker + 4-Story Watchtower + 5 Chain Barrels + Boulders ===
            fillRect(g, 2, groundY, 6, 1, T_STEEL);
            addProp("crate", 6, groundY - 1);
            // Underground Bunker Chamber beneath destructible ceiling (tx=10..26, ty=26..27)
            fillRect(g, 10, groundY + 1, 16, 2, T_EMPTY);
            fillRect(g, 9, groundY, 1, 3, T_STEEL);
            fillRect(g, 26, groundY, 1, 3, T_STEEL);
            fillRect(g, 10, groundY, 16, 1, T_DIRT);
            fillRect(g, 12, groundY, 3, 1, T_STONE);
            fillRect(g, 18, groundY, 2, 1, T_WOOD);
            fillRect(g, 22, groundY, 3, 1, T_STONE);
            fillRect(g, 25, groundY, 1, 3, T_LADDER);
            fillRect(g, 26, groundY + 1, 1, 2, T_WOOD);
            addEnemy("rifle", 14, groundY + 2);
            addEnemy("shield", 19, groundY + 2);
            addEnemy("shotgun", 23, groundY + 2);
            addProp("cage", 16, groundY + 2);
            addProp("crate", 21, groundY + 2);
            // 5 wave-chain barrels spaced 3 tiles apart (tx=11,14,17,20,23) + tall overhead boulder decks!
            for (const bx of [11, 14, 17, 20, 23])
                addProp("barrel", bx, groundY - 1);
            fillRect(g, 10, groundY - 5, 4, 1, T_SCAFFOLD);
            fillRect(g, 14, groundY - 5, 10, 1, T_WOOD_BRIDGE);
            fillRect(g, 15, groundY - 6, 1, 1, T_BOULDER);
            fillRect(g, 18, groundY - 6, 1, 1, T_BOULDER);
            fillRect(g, 21, groundY - 6, 1, 1, T_BOULDER);
            fillRect(g, 22, groundY - 3, 2, 1, T_WOOD_BRIDGE);
            fillRect(g, 22, groundY - 4, 1, 1, T_BOULDER);
            addTower(13, groundY - 5, 11, 3, T_WOOD, T_STONE, "left", ["rifle", "shotgun", "rocket"]);
            // Wall-Climb / Wall-Jump Deep Shaft Pit (tx=30..36)
            fillRect(g, 29, groundY - 4, 2, 4, T_STEEL);
            fillRect(g, 30, groundY, 6, 3, T_EMPTY);
            fillRect(g, 30, groundY + 2, 6, 1, T_DIRT);
            fillRect(g, 36, groundY - 6, 2, 9, T_STEEL);
            addProp("crate", 32, groundY + 1);
            addProp("flag", 39, groundY - 1, { cpIdx: 0 });
            checkpoints.push({ x: 39 * TILE + 8, y: (groundY - 1) * TILE, raised: false });
            // Towering 4-Story Armory & Second Underground Bunker
            addTower(44, groundY, 12, 4, T_STONE, T_STONE, "right", ["shotgun", "shield", "rocket", "turret"]);
            addProp("propane", 57, groundY - 1);
            fillRect(g, 61, groundY + 1, 16, 2, T_EMPTY);
            fillRect(g, 60, groundY, 1, 3, T_STONE);
            fillRect(g, 77, groundY, 1, 3, T_STONE);
            fillRect(g, 61, groundY, 16, 1, T_DIRT);
            fillRect(g, 66, groundY, 4, 1, T_WOOD_BRIDGE);
            fillRect(g, 67, groundY - 1, 1, 1, T_BOULDER);
            addTower(64, groundY - 1, 10, 4, T_WOOD, T_STONE, "left", ["rifle", "kamikaze", "rocket"]);
            addProp("barrel", 63, groundY - 1);
            addProp("barrel", 70, groundY + 2);
            addProp("barrel", 73, groundY + 2);
            addEnemy("shield", 65, groundY + 2);
            addEnemy("rocket", 75, groundY + 2);
            addProp("cage", 72, groundY + 2);
            addProp("flag", 81, groundY - 1, { cpIdx: 1 });
            checkpoints.push({ x: 81 * TILE + 8, y: (groundY - 1) * TILE, raised: false });
            addTower(84, groundY, 9, 3, T_STONE, T_WOOD_BRIDGE, "right", ["turret", "shotgun"]);
        }
        else {
            // === Tall Dynamic Multi-Story Fortress Architecture for Stages 1..3, 5..10 ===
            const extraFloor = idx >= 4 ? 1 : 0; // Later campaigns climb 4 to 5 full stories tall!
            // Zone 1 (tx = 11..34): Outpost Gatehouse + Tall Watchtower (3-4 stories)
            fillRect(g, 9, groundY - 1, 3, 1, themeWall);
            addProp("barrel", 11, groundY - 2);
            addEnemy("rifle", 12, groundY - 2);
            addTower(15, groundY, 10, 3 + extraFloor, themeWall, themeFloor, "right", ["rifle", "shotgun", "kamikaze"]);
            addProp("propane", 26, groundY - 1);
            addProp("mine", 28, groundY - 1);
            addEnemy("turret", 30, groundY - 1);
            // Zone 2 (tx = 32..56): Deep Hazard Chasm + High Sky-Bridge + Towering Skyscraper/Citadel (4-5 stories)
            const hazard = idx >= 6 ? T_LAVA : T_SPIKE;
            addSkyBridge(33, 9, groundY - 1, hazard);
            addProp("flag", 44, groundY - 1, { cpIdx: 0 });
            checkpoints.push({ x: 44 * TILE + 8, y: (groundY - 1) * TILE, raised: false });
            addProp("crate", 46, groundY - 1);
            addTower(49, groundY, 11, 4 + extraFloor, themeFloor, T_STONE, "left", ["shield", "shotgun", "rocket", "rifle"]);
            addProp("barrel", 51, groundY - 1);
            addProp("barrel", 54, groundY - 1);
            // Zone 3 (tx = 62..92): Subterranean Vault OR Elevated Twin Towers + Checkpoint 2
            if (idx % 2 === 1) {
                fillRect(g, 63, groundY + 1, 14, 2, T_EMPTY);
                fillRect(g, 62, groundY, 1, 3, T_STEEL);
                fillRect(g, 77, groundY, 1, 3, T_STEEL);
                fillRect(g, 63, groundY, 14, 1, T_DIRT);
                fillRect(g, 68, groundY, 4, 1, T_WOOD_BRIDGE);
                fillRect(g, 76, groundY, 1, 3, T_LADDER);
                addEnemy("shotgun", 66, groundY + 2);
                addEnemy("rocket", 72, groundY + 2);
                addProp("barrel", 69, groundY + 2);
                addProp("cage", 74, groundY + 2);
            }
            else {
                addSkyBridge(63, 8, groundY - 1, hazard);
            }
            addTower(64, groundY - 1, 10, 4 + extraFloor, themeWall, themeFloor, "center", ["rocket", "shield", "turret", "shotgun"]);
            addTower(78, groundY, 10, 3 + extraFloor, themeFloor, T_STONE, "right", ["kamikaze", "shotgun", "rocket"]);
            addProp("barrel", 80, groundY - 1);
            addProp("barrel", 83, groundY - 1);
            addProp("propane", 86, groundY - 1);
            addProp("flag", 90, groundY - 1, { cpIdx: 1 });
            checkpoints.push({ x: 90 * TILE + 8, y: (groundY - 1) * TILE, raised: false });
            addProp("crate", 92, groundY - 1);
            addProp("cage", 92, groundY - 5);
            fillRect(g, 91, groundY - 4, 3, 1, T_SCAFFOLD);
        }
        // === Boss Arena (tx = 94..118) with Multi-Tier Tall Tactical Catwalks & Rooftop Helipad ===
        fillRect(g, 94, groundY, 25, 3, idx >= 8 ? T_STEEL : T_STONE);
        if (idx === 8 || idx === 9)
            fillRect(g, 94, groundY, 25, 1, T_HAZARD);
        fillRect(g, 97, groundY - 5, 5, 1, T_SCAFFOLD);
        fillRect(g, 105, groundY - 9, 6, 1, T_SCAFFOLD);
        fillRect(g, 98, groundY - 13, 5, 1, T_WOOD_BRIDGE);
        fillRect(g, 106, groundY - 14, 1, 1, T_BOULDER);
        fillRect(g, 105, groundY - 13, 3, 1, T_WOOD_BRIDGE);
        // Tall Boss-arena flanking ladder for aerial dodges & high ground
        fillRect(g, 97, groundY - 13, 1, 13, T_LADDER);
        addProp("barrel", 96, groundY - 1);
        addProp("barrel", 103, groundY - 1);
        addProp("propane", 108, groundY - 10);
        addProp("barrel", 111, groundY - 1);
        // Extraction landing platform
        fillRect(g, 112, groundY - 4, 7, 1, T_HAZARD);
        const bossConfigs = {
            tank: { name: "铁血战车", w: 50, h: 36, hp: 240, vx: -30 },
            commando_boss: { name: "血狼上校", w: 28, h: 38, hp: 310, vx: -48 },
            pyro_boss: { name: "炼狱纵火狂", w: 30, h: 40, hp: 360, vx: -44 },
            mech: { name: "泰坦重装机甲", w: 44, h: 52, hp: 420, vx: -26 },
            agent_boss: { name: "矩阵特工长官", w: 26, h: 38, hp: 460, vx: -54 },
            sniper_boss: { name: "幽灵狙击手", w: 28, h: 38, hp: 480, vx: -38 },
            ninja_boss: { name: "绯红暗影忍者", w: 28, h: 38, hp: 520, vx: -62 },
            juggernaut_boss: { name: "链锯狂徒", w: 36, h: 42, hp: 600, vx: -40 },
            gunship: { name: "黑鹰重型炮舰", w: 76, h: 34, hp: 640, vx: -42, airborne: true },
            overlord_boss: { name: "赤钢大统领", w: 38, h: 46, hp: 780, vx: -50 },
        };
        const bType = STAGE_META[idx].bossType;
        const bCfg = bossConfigs[bType];
        const boss = {
            id: nid(),
            type: bType,
            name: bCfg.name,
            x: 109 * TILE,
            y: bCfg.airborne ? (groundY - 12) * TILE : groundY * TILE,
            vx: bCfg.vx,
            vy: 0,
            w: bCfg.w,
            h: bCfg.h,
            dir: -1,
            hp: bCfg.hp,
            maxHp: bCfg.hp,
            alive: true,
            active: false,
            phase: 1,
            attackTimer: 1.35,
            spawnTimer: 7.5,
            hurtTimer: 0,
            telegraph: 0,
            dashTimer: 0,
            skillStep: 0,
            aimTimer: 0,
            arenaMinX: 95 * TILE,
            arenaMaxX: 116 * TILE,
            hoverY: bCfg.airborne ? (groundY - 11.5) * TILE : undefined,
            anim: 0,
        };
        return {
            stageIndex: idx,
            cols,
            rows,
            tiles: g.tiles,
            tileHp: g.tileHp,
            dirtyTiles: new Map(),
            spawnX,
            spawnY,
            props,
            enemies,
            checkpoints,
            activeCheckpoint: -1,
            boss,
            evac: { active: false, x: evacX, y: evacY, targetY: (groundY - 4.5) * TILE, currentY: -40, arrived: false },
            nextId,
        };
    }
    function createGameState(stageIndex, seed) {
        const level = buildStage(stageIndex || 0);
        return {
            seed: ((seed || 133742) >>> 0) || 133742,
            time: 0,
            tick: 0,
            stageIndex: level.stageIndex,
            cols: level.cols,
            rows: level.rows,
            tiles: level.tiles,
            tileHp: level.tileHp,
            dirtyTiles: level.dirtyTiles,
            spawnX: level.spawnX,
            spawnY: level.spawnY,
            checkpoints: level.checkpoints,
            activeCheckpoint: -1,
            players: [],
            enemies: level.enemies,
            props: level.props,
            boulders: [],
            bullets: [],
            grenades: [],
            firePools: [],
            boss: level.boss,
            evac: level.evac,
            nextId: level.nextId,
            lives: 6,
            score: 0,
            kills: 0,
            rescues: 0,
            explosions: 0,
            phase: "playing",
            victoryTimer: 0,
            bossDeadTimer: 0,
            bossExplodeSeq: 0,
            camX: 0,
            camY: 185,
            events: [],
            hitstop: 0,
        };
    }
    function addPlayer(state, info) {
        const slot = state.players.length;
        if (slot >= MAX_PLAYERS)
            return null;
        const rawHero = info.heroId;
        const heroId = HEROES[rawHero] ? rawHero : HERO_ORDER[slot % HERO_ORDER.length];
        const h = HEROES[heroId];
        const sx = state.activeCheckpoint >= 0 ? state.checkpoints[state.activeCheckpoint].x : state.spawnX;
        const sy = state.activeCheckpoint >= 0 ? state.checkpoints[state.activeCheckpoint].y - 10 : state.spawnY;
        const p = {
            slot,
            userId: String(info.userId || `p${slot + 1}`),
            name: String(info.name || `突击手${slot + 1}`),
            color: PLAYER_COLORS[slot % PLAYER_COLORS.length],
            heroId,
            x: sx + (slot % 2) * 14,
            y: sy,
            vx: 0,
            vy: 0,
            w: 12,
            h: 15,
            dir: 1,
            onGround: false,
            onWall: 0,
            wallClimbing: false,
            onLadder: false,
            coyote: 0,
            jumpBuf: 0,
            dropTimer: 0,
            hp: h.maxHp,
            maxHp: h.maxHp,
            alive: true,
            respawnTimer: 0,
            invuln: 1.4,
            fireTimer: 0,
            specialTimer: 0,
            specialCharges: h.maxSpecial,
            specialRefill: 0,
            meleeTimer: 0,
            meleeAnim: 0,
            dashTimer: 0,
            ladderCooldown: 0,
            c4Id: null,
            hurtTimer: 0,
            kills: 0,
            rescues: 0,
            deaths: 0,
            damageDealt: 0,
            anim: 0,
            input: {
                left: false, right: false, up: false, down: false,
                jump: false, jumpPressed: false,
                fire: false, special: false, specialPressed: false,
                melee: false, meleePressed: false,
            },
            prevJump: false,
            prevSpecial: false,
            prevMelee: false,
        };
        state.players.push(p);
        emit(state, { type: "vfx", key: "respawn_beam", x: p.x, y: p.y + 8, flip: false });
        return p;
    }
    function removePlayer(state, userId) {
        const idx = state.players.findIndex((p) => p.userId === userId);
        if (idx >= 0)
            state.players.splice(idx, 1);
        state.players.forEach((p, i) => {
            p.slot = i;
            p.color = PLAYER_COLORS[i % PLAYER_COLORS.length];
        });
    }
    function setPlayerHero(state, userId, heroId) {
        const p = state.players.find((pl) => pl.userId === userId);
        const hid = heroId;
        if (!p || !HEROES[hid])
            return false;
        const h = HEROES[hid];
        p.heroId = hid;
        p.maxHp = h.maxHp;
        p.hp = h.maxHp;
        p.specialCharges = h.maxSpecial;
        p.specialRefill = 0;
        p.c4Id = null;
        return true;
    }
    // -------------------------------------------------------------------------
    // Terrain Destruction, Boulder Collapse & Fire Spread
    // -------------------------------------------------------------------------
    function checkUnsupportedBoulders(state) {
        // Scan bottom-up so stacked boulders detach in proper column order
        for (let ty = state.rows - 3; ty >= 0; ty--) {
            for (let tx = 1; tx < state.cols - 1; tx++) {
                if (getTile(state, tx, ty) !== T_BOULDER)
                    continue;
                const below = getTile(state, tx, ty + 1);
                if (!isSupportTile(below)) {
                    setTile(state, tx, ty, T_EMPTY, 0);
                    state.boulders.push({
                        id: state.nextId++,
                        x: tx * TILE + 8,
                        y: (ty + 1) * TILE,
                        vx: 0,
                        vy: 28,
                        w: 14,
                        h: 14,
                        rumble: 0.06,
                        crushedTiles: 0,
                        ownerId: null,
                        hitIds: [],
                    });
                    emit(state, { type: "debris", x: tx * TILE + 8, y: (ty + 1) * TILE, kind: "stone", count: 4 });
                    emit(state, { type: "sfx", name: "boulder_rumble", x: tx * TILE + 8 });
                }
            }
        }
    }
    function damageTile(state, tx, ty, dmg, isExplosion) {
        const t = getTile(state, tx, ty);
        if (!isDestructibleTile(t))
            return false;
        // Bullets chip STONE (HP=3) & BOULDER (HP=4); explosions break faster
        const i = ty * state.cols + tx;
        const curHp = state.tileHp[i] || TILE_HP[t];
        const nextHp = curHp - dmg;
        if (nextHp <= 0) {
            setTile(state, tx, ty, T_EMPTY, 0);
            const kind = (t === T_WOOD || t === T_WOOD_BRIDGE) ? "wood" : ((t === T_STONE || t === T_BOULDER) ? "stone" : "dirt");
            emit(state, {
                type: "debris",
                x: tx * TILE + 8,
                y: ty * TILE + 8,
                kind,
                count: isExplosion ? 4 : 5,
            });
            return true;
        }
        setTile(state, tx, ty, t, nextHp);
        if (!isExplosion && (t === T_STONE || t === T_BOULDER)) {
            emit(state, { type: "sparks", x: tx * TILE + 8, y: ty * TILE + 8, count: 3, dirX: 0 });
        }
        return false;
    }
    function igniteSurfaceFire(state, tx, ty, ownerId, life = 3.0) {
        const existing = state.firePools.find((f) => f.isSurface && f.tx === tx && f.ty === ty);
        if (existing) {
            existing.life = Math.max(existing.life, life);
            return;
        }
        if (state.firePools.length >= 32)
            return;
        state.firePools.push({
            x: tx * TILE + 8,
            y: ty * TILE,
            life,
            radius: 9,
            ownerId,
            tx,
            ty,
            isSurface: true,
        });
    }
    function explode(state, cx, cy, radius, dmg, ownerId, isBig) {
        state.explosions += 1;
        const big = !!isBig || radius >= 36;
        emit(state, {
            type: "vfx",
            key: big ? "big_explosion" : (radius >= 32 ? "barrel_explosion" : "small_explosion"),
            x: cx,
            y: cy + 8,
            flip: false,
        });
        if (big || radius >= 30) {
            emit(state, { type: "vfx", key: "dirt_explosion", x: cx, y: cy + 10, flip: false });
        }
        emit(state, { type: "explode_fx", x: cx, y: cy, radius, count: big ? 20 : 12 });
        emit(state, { type: "sfx", name: big ? "big_boom" : "boom", x: cx });
        emit(state, { type: "shake", amount: big ? 0.85 : (radius >= 30 ? 0.55 : 0.34) });
        // Hitstop: 30-50ms freeze on large explosions
        if (big)
            state.hitstop = Math.max(state.hitstop, 0.048);
        else if (radius >= 28)
            state.hitstop = Math.max(state.hitstop, 0.032);
        // 1. Traverse tile grid inside radius and damage destructible tiles
        const tx0 = Math.floor((cx - radius) / TILE);
        const tx1 = Math.floor((cx + radius) / TILE);
        const ty0 = Math.floor((cy - radius) / TILE);
        const ty1 = Math.floor((cy + radius) / TILE);
        const r2 = radius * radius;
        for (let ty = ty0; ty <= ty1; ty++) {
            for (let tx = tx0; tx <= tx1; tx++) {
                const tcX = tx * TILE + 8;
                const tcY = ty * TILE + 8;
                const d2 = (tcX - cx) * (tcX - cx) + (tcY - cy) * (tcY - cy);
                if (d2 <= r2) {
                    const tileDmg = d2 <= r2 * 0.55 ? 8 : Math.max(3, Math.ceil(dmg * 0.6));
                    damageTile(state, tx, ty, tileDmg, true);
                }
            }
        }
        // 2. Fire spread on adjacent surviving wood / wood_bridge / dirt surfaces (3 seconds)
        const ftx0 = Math.max(1, tx0 - 1);
        const ftx1 = Math.min(state.cols - 2, tx1 + 1);
        const fty0 = Math.max(1, ty0 - 1);
        const fty1 = Math.min(state.rows - 2, ty1 + 1);
        for (let ty = fty0; ty <= fty1; ty++) {
            for (let tx = ftx0; tx <= ftx1; tx++) {
                const t = getTile(state, tx, ty);
                if (t !== T_WOOD && t !== T_WOOD_BRIDGE && t !== T_DIRT)
                    continue;
                if (getTile(state, tx, ty - 1) !== T_EMPTY)
                    continue;
                const dist = Math.hypot(tx * TILE + 8 - cx, ty * TILE + 8 - cy);
                if (dist <= radius + 22) {
                    const prob = (t === T_WOOD || t === T_WOOD_BRIDGE) ? 0.58 : 0.32;
                    if (rngNext(state) < prob) {
                        igniteSurfaceFire(state, tx, ty, ownerId || null, 3.0);
                    }
                }
            }
        }
        // Check if any BOULDER lost its support underneath
        checkUnsupportedBoulders(state);
        // 3. Radial knockback & damage on enemies
        const owner = ownerId ? state.players.find((p) => p.userId === ownerId) || null : null;
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            const dx = e.x - cx;
            const dy = (e.y - e.h / 2) - cy;
            const dist = Math.hypot(dx, dy);
            if (dist <= radius + 12) {
                const falloff = clamp(1 - (dist / (radius + 18)) * 0.55, 0.25, 1);
                const kbDir = dx >= 0 ? 1 : -1;
                e.vy = Math.min(e.vy, -130 * falloff);
                hurtEnemy(state, e, Math.max(1, Math.round(dmg * falloff)), owner, kbDir, 195 * falloff);
            }
        }
        // 4. Hurt boss
        if (state.boss && state.boss.alive && state.boss.active) {
            const b = state.boss;
            const bx = b.x;
            const by = b.y - b.h / 2;
            const dist = Math.hypot(bx - cx, by - cy);
            if (dist <= radius + Math.max(b.w, b.h) * 0.5) {
                hurtBoss(state, Math.max(2, Math.round(dmg * 1.15)), owner);
            }
        }
        // 5. Chain-react props (BARREL -> IGNITED with 0.12s staggered wave fuse!)
        for (const pr of state.props) {
            if (!pr.alive)
                continue;
            const dist = Math.hypot(pr.x - cx, (pr.y - 8) - cy);
            if (dist <= radius + 12) {
                if (pr.type === "barrel" && !pr.lit) {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.12;
                    emit(state, { type: "sfx", name: "ignite", x: pr.x });
                    emit(state, { type: "sparks", x: pr.x, y: pr.y - 12, count: 4, dirX: pr.x >= cx ? 1 : -1 });
                }
                else if (pr.type === "propane" && !pr.lit) {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.7;
                    pr.vx = (pr.x >= cx ? 1 : -1) * 210;
                    pr.vy = -50;
                    emit(state, { type: "sfx", name: "rpg", x: pr.x });
                }
                else if (pr.type === "mine") {
                    pr.alive = false;
                    pr.lit = true;
                    pr.fuse = 0.01;
                }
                else if (pr.type === "cage") {
                    breakCage(state, pr, owner);
                }
            }
        }
        // 6. Outward radial knockback on players
        for (const p of state.players) {
            if (!p.alive)
                continue;
            const dx = p.x - cx;
            const dy = (p.y - p.h / 2) - cy;
            const dist = Math.hypot(dx, dy);
            if (dist <= radius + 12) {
                const force = clamp(1 - dist / (radius + 16), 0.18, 1);
                p.vx += (dx >= 0 ? 1 : -1) * 160 * force;
                p.vy = Math.min(p.vy, -145 * force);
                if (!ownerId && dist <= radius * 0.72) {
                    hurtPlayer(state, p, 1, dx >= 0 ? 1 : -1);
                }
            }
        }
    }
    function breakCage(state, pr, rescuer) {
        if (!pr.alive)
            return;
        pr.alive = false;
        state.rescues += 1;
        state.lives = Math.min(12, state.lives + 1);
        state.score += 200;
        if (rescuer)
            rescuer.rescues += 1;
        emit(state, { type: "vfx", key: "poof", x: pr.x, y: pr.y - 8, flip: false });
        emit(state, { type: "sfx", name: "rescue", x: pr.x });
        const fallen = state.players.find((p) => !p.alive);
        if (fallen) {
            fallen.alive = true;
            fallen.respawnTimer = 0;
            fallen.x = pr.x;
            fallen.y = pr.y - 4;
            fallen.vx = 0;
            fallen.vy = -120;
            fallen.hp = fallen.maxHp;
            fallen.invuln = 2.0;
            emit(state, { type: "vfx", key: "respawn_beam", x: pr.x, y: pr.y, flip: false });
            emit(state, { type: "banner", text: `营救成功！${fallen.name} 归队！`, color: "#49e07d" });
        }
        else if (rescuer && rescuer.alive) {
            const others = HERO_ORDER.filter((h) => h !== rescuer.heroId);
            const nextHero = others[Math.floor(rngNext(state) * others.length)];
            setPlayerHero(state, rescuer.userId, nextHero);
            emit(state, { type: "vfx", key: "respawn_beam", x: rescuer.x, y: rescuer.y, flip: false });
            emit(state, { type: "banner", text: `援军切换：${HEROES[nextHero].name}（+1 生命）`, color: HEROES[nextHero].color });
        }
        else {
            emit(state, { type: "banner", text: "战俘获救！团队生命 +1", color: "#ffd84a" });
        }
    }
    function hurtEnemy(state, e, dmg, attacker, dir, kb) {
        if (!e.alive)
            return;
        e.hp -= dmg;
        e.hurtTimer = 0.1;
        e.alert = true;
        e.vx += (dir || 1) * (kb || 85);
        if (attacker)
            attacker.damageDealt += dmg;
        emit(state, { type: "vfx", key: "hit_spark", x: e.x, y: e.y - 8, flip: dir < 0 });
        emit(state, { type: "sparks", x: e.x, y: e.y - 8, count: 5, dirX: dir || 1 });
        if (e.hp <= 0) {
            e.alive = false;
            state.kills += 1;
            state.score += e.kind === "turret" ? 120 : (e.kind === "shield" || e.kind === "rocket" ? 100 : 60);
            if (attacker)
                attacker.kills += 1;
            // Hitstop 30-50ms on enemy kill
            state.hitstop = Math.max(state.hitstop, 0.036);
            emit(state, { type: "vfx", key: "poof", x: e.x, y: e.y - 8, flip: false });
            emit(state, { type: "debris", x: e.x, y: e.y - 8, kind: "enemy", count: 7 });
            emit(state, { type: "sparks", x: e.x, y: e.y - 8, count: 8, dirX: dir || 1 });
            emit(state, { type: "sfx", name: "enemy_die", x: e.x });
            if (e.kind === "kamikaze") {
                explode(state, e.x, e.y - 8, 34, 6, null, false);
            }
        }
    }
    function hurtBoss(state, dmg, attacker) {
        const b = state.boss;
        if (!b || !b.alive)
            return;
        b.active = true;
        b.hp -= dmg;
        b.hurtTimer = 0.08;
        if (attacker)
            attacker.damageDealt += dmg;
        emit(state, { type: "vfx", key: "hit_spark", x: b.x + (rngNext(state) - 0.5) * b.w * 0.6, y: b.y - b.h * 0.5 + (rngNext(state) - 0.5) * b.h * 0.4, flip: false });
        if (b.hp <= b.maxHp * 0.5 && b.phase === 1) {
            b.phase = 2;
            emit(state, { type: "banner", text: `⚠️ ${b.name} 进入狂暴阶段！`, color: "#ff5c40" });
            emit(state, { type: "shake", amount: 0.55 });
        }
        if (b.hp <= 0) {
            b.hp = 0;
            b.alive = false;
            state.score += 1000;
            state.bossDeadTimer = 2.6;
            state.bossExplodeSeq = 5;
            state.hitstop = Math.max(state.hitstop, 0.05);
            explode(state, b.x, b.y - b.h * 0.5, 48, 10, attacker ? attacker.userId : null, true);
            emit(state, { type: "vfx", key: "cartoon_pow", x: b.x, y: b.y - b.h * 0.6, flip: false });
            emit(state, { type: "banner", text: `💥 ${b.name} 已摧毁！快上撤离直升机！`, color: "#ffe054" });
            state.evac.active = true;
        }
    }
    function hurtPlayer(state, p, dmg, knockDir) {
        if (!p.alive || p.invuln > 0 || p.dashTimer > 0)
            return;
        p.hp -= dmg;
        p.hurtTimer = 0.14;
        p.invuln = 1.05;
        p.vx = (knockDir || -p.dir) * 120;
        p.vy = -120;
        emit(state, { type: "sfx", name: "hurt", x: p.x });
        emit(state, { type: "shake", amount: 0.45 });
        if (p.hp <= 0) {
            p.hp = 0;
            p.alive = false;
            p.deaths += 1;
            p.respawnTimer = 1.75;
            emit(state, { type: "vfx", key: "poof", x: p.x, y: p.y - 8, flip: false });
            emit(state, { type: "debris", x: p.x, y: p.y - 8, kind: "hero", count: 7 });
            if (state.lives > 0) {
                state.lives -= 1;
            }
            else {
                const anyAlive = state.players.some((pl) => pl.alive);
                if (!anyAlive) {
                    state.phase = "defeat";
                    emit(state, { type: "banner", text: "任务失败 · 全员阵亡", color: "#ff4f4f" });
                }
            }
        }
    }
    // -------------------------------------------------------------------------
    // Collision Helpers (tile-based AABB; x is center, y is feet bottom)
    // -------------------------------------------------------------------------
    function moveAndCollide(state, ent, dt, allowOneWayDrop) {
        const hw = ent.w / 2;
        const h = ent.h;
        // Horizontal
        ent.x += ent.vx * dt;
        let wall = 0;
        const topY = Math.floor((ent.y - h + 2) / TILE);
        const botY = Math.floor((ent.y - 2) / TILE);
        if (ent.vx > 0) {
            const rx = Math.floor((ent.x + hw) / TILE);
            for (let ty = topY; ty <= botY; ty++) {
                if (isSolidTile(getTile(state, rx, ty))) {
                    ent.x = rx * TILE - hw - 0.01;
                    ent.vx = 0;
                    wall = 1;
                    break;
                }
            }
        }
        else if (ent.vx < 0) {
            const lx = Math.floor((ent.x - hw) / TILE);
            for (let ty = topY; ty <= botY; ty++) {
                if (isSolidTile(getTile(state, lx, ty))) {
                    ent.x = (lx + 1) * TILE + hw + 0.01;
                    ent.vx = 0;
                    wall = -1;
                    break;
                }
            }
        }
        // Clamp to world bounds
        ent.x = clamp(ent.x, TILE + hw, (state.cols - 1) * TILE - hw);
        // Check touching vertical tile edge slightly even with vx=0 (for wall-climb / wall-jump)
        if (wall === 0) {
            const ltx = Math.floor((ent.x - hw - 1.5) / TILE);
            const rtx = Math.floor((ent.x + hw + 1.5) / TILE);
            const midY = Math.floor((ent.y - h * 0.5) / TILE);
            const lowY = Math.floor((ent.y - 3) / TILE);
            if (isSolidTile(getTile(state, rtx, midY)) || isSolidTile(getTile(state, rtx, lowY)))
                wall = 1;
            else if (isSolidTile(getTile(state, ltx, midY)) || isSolidTile(getTile(state, ltx, lowY)))
                wall = -1;
        }
        // Vertical
        const prevY = ent.y;
        ent.y += ent.vy * dt;
        let onGround = false;
        const lX = Math.floor((ent.x - hw + 1) / TILE);
        const rX = Math.floor((ent.x + hw - 1) / TILE);
        if (ent.vy >= 0) {
            const by = Math.floor(ent.y / TILE);
            for (let tx = lX; tx <= rX; tx++) {
                const t = getTile(state, tx, by);
                if (isSolidTile(t)) {
                    ent.y = by * TILE;
                    ent.vy = 0;
                    onGround = true;
                    break;
                }
                if ((t === T_SCAFFOLD || t === T_WOOD_BRIDGE) && !allowOneWayDrop && prevY <= by * TILE + 4) {
                    ent.y = by * TILE;
                    ent.vy = 0;
                    onGround = true;
                    break;
                }
            }
        }
        else if (ent.vy < 0) {
            const ty = Math.floor((ent.y - h) / TILE);
            for (let tx = lX; tx <= rX; tx++) {
                if (isSolidTile(getTile(state, tx, ty))) {
                    ent.y = (ty + 1) * TILE + h;
                    ent.vy = 0;
                    break;
                }
            }
        }
        ent.onGround = onGround;
        ent.onWall = onGround ? 0 : wall;
    }
    // -------------------------------------------------------------------------
    // Weapons & Attacks
    // -------------------------------------------------------------------------
    function spawnBullet(state, opts) {
        state.bullets.push(Object.assign({
            id: state.nextId++,
            x: 0, y: 0, vx: 0, vy: 0,
            dmg: 1,
            fromPlayer: true,
            ownerId: null,
            kind: "bullet",
            life: 1.0,
            radius: 2,
            gravity: 0,
            pierce: false,
            hitIds: null,
        }, opts));
    }
    function performPrimary(state, p) {
        const h = HEROES[p.heroId];
        p.fireTimer = h.fireCd;
        const mx = p.x + p.dir * 11;
        const my = p.y - 8;
        if (p.heroId === "rambone") {
            const spread = (rngNext(state) - 0.5) * 18;
            spawnBullet(state, { x: mx, y: my, vx: p.dir * 355, vy: spread, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.72, radius: 2 });
            p.vx -= p.dir * 14;
            emit(state, { type: "vfx", key: "muzzle_smg", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
        else if (p.heroId === "bazooker") {
            spawnBullet(state, { x: mx, y: my - 1, vx: p.dir * 255, vy: 0, dmg: 4, fromPlayer: true, ownerId: p.userId, kind: "rocket", life: 1.6, radius: 3 });
            p.vx -= p.dir * 52;
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sparks", x: p.x - p.dir * 4, y: p.y - 9, count: 5, dirX: -p.dir });
            emit(state, { type: "sfx", name: "rpg", x: p.x });
            emit(state, { type: "shake", amount: 0.22 });
        }
        else if (p.heroId === "pyrobro") {
            for (let i = 0; i < 2; i++) {
                spawnBullet(state, {
                    x: mx,
                    y: my + (rngNext(state) - 0.5) * 4,
                    vx: p.dir * (145 + rngNext(state) * 45),
                    vy: (rngNext(state) - 0.5) * 46,
                    dmg: 1,
                    fromPlayer: true,
                    ownerId: p.userId,
                    kind: "flame",
                    life: 0.34 + rngNext(state) * 0.14,
                    radius: 4,
                    pierce: true,
                });
            }
            if (state.tick % 6 === 0)
                emit(state, { type: "sfx", name: "flame", x: p.x });
            if (state.tick % 4 === 0)
                emit(state, { type: "vfx", key: "flamethrower", x: mx + p.dir * 18, y: my + 2, flip: p.dir < 0 });
        }
        else if (p.heroId === "falcon") {
            for (let i = -2; i <= 2; i++) {
                spawnBullet(state, {
                    x: mx,
                    y: my,
                    vx: p.dir * (310 + Math.abs(i) * -18),
                    vy: i * 32 + (rngNext(state) - 0.5) * 14,
                    dmg: 1,
                    fromPlayer: true,
                    ownerId: p.userId,
                    kind: "pellet",
                    life: 0.28,
                    radius: 2,
                });
            }
            p.vx -= p.dir * 68;
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "shotgun", x: p.x });
            emit(state, { type: "shake", amount: 0.25 });
        }
        else if (p.heroId === "neobro") {
            spawnBullet(state, { x: mx, y: my - 2, vx: p.dir * 385, vy: (rngNext(state) - 0.5) * 10, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "laser_bolt", life: 0.72, radius: 2 });
            spawnBullet(state, { x: mx + p.dir * 4, y: my + 2, vx: p.dir * 385, vy: (rngNext(state) - 0.5) * 10, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "laser_bolt", life: 0.72, radius: 2 });
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
        else if (p.heroId === "governator") {
            const spread = (rngNext(state) - 0.5) * 28;
            spawnBullet(state, { x: mx + p.dir * 2, y: my + (rngNext(state) - 0.5) * 3, vx: p.dir * 395, vy: spread, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.68, radius: 2 });
            p.vx -= p.dir * 22;
            emit(state, { type: "vfx", key: "muzzle_smg", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            if (state.tick % 2 === 0)
                emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
        else if (p.heroId === "robocop") {
            for (let i = 0; i < 3; i++) {
                spawnBullet(state, { x: mx - p.dir * i * 4, y: my, vx: p.dir * (360 + i * 24), vy: (i - 1) * 8, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.75, radius: 2 });
            }
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
        else if (p.heroId === "wickbro") {
            spawnBullet(state, { x: mx, y: my, vx: p.dir * 455, vy: 0, dmg: 3, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.75, radius: 2, pierce: true, hitIds: [] });
            p.vx -= p.dir * 24;
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "shotgun", x: p.x });
        }
        else if (p.heroId === "indiana") {
            spawnBullet(state, { x: mx, y: my, vx: p.dir * 380, vy: 0, dmg: 3, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.78, radius: 3 });
            p.vx -= p.dir * 32;
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "shotgun", x: p.x });
        }
        else if (p.heroId === "judge") {
            spawnBullet(state, { x: mx, y: my, vx: p.dir * 340, vy: (rngNext(state) - 0.5) * 14, dmg: 2, fromPlayer: true, ownerId: p.userId, kind: "incin", life: 0.75, radius: 2 });
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sparks", x: mx, y: my, count: 4, dirX: p.dir });
            emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
    }
    function performSpecial(state, p) {
        const h = HEROES[p.heroId];
        if (p.heroId === "bazooker" && p.c4Id !== null) {
            const c4 = state.grenades.find((g) => g.id === p.c4Id);
            if (c4) {
                c4.fuse = 0;
                p.c4Id = null;
                return;
            }
            p.c4Id = null;
        }
        if (p.specialCharges <= 0 || p.specialTimer > 0)
            return;
        p.specialCharges -= 1;
        p.specialTimer = h.specialCd;
        const mx = p.x + p.dir * 8;
        const my = p.y - 10;
        if (p.heroId === "rambone") {
            state.grenades.push({
                id: state.nextId++,
                kind: "grenade",
                x: mx, y: my,
                vx: p.dir * 175 + p.vx * 0.25,
                vy: -175,
                fuse: 1.15,
                ownerId: p.userId,
                sticky: false,
            });
            emit(state, { type: "sfx", name: "throw", x: p.x });
        }
        else if (p.heroId === "bazooker") {
            const gid = state.nextId++;
            state.grenades.push({
                id: gid,
                kind: "c4",
                x: mx, y: my,
                vx: p.dir * 140,
                vy: -110,
                fuse: 2.2,
                ownerId: p.userId,
                sticky: true,
                stuck: false,
            });
            p.c4Id = gid;
            emit(state, { type: "sfx", name: "throw", x: p.x });
        }
        else if (p.heroId === "pyrobro") {
            state.grenades.push({
                id: state.nextId++,
                kind: "molotov",
                x: mx, y: my,
                vx: p.dir * 165,
                vy: -165,
                fuse: 1.4,
                ownerId: p.userId,
                sticky: false,
            });
            emit(state, { type: "sfx", name: "throw", x: p.x });
        }
        else if (p.heroId === "falcon") {
            p.dashTimer = 0.18;
            p.invuln = Math.max(p.invuln, 0.28);
            const startX = p.x;
            const steps = 6;
            for (let s = 0; s < steps; s++) {
                const nextX = p.x + p.dir * 11;
                const tx = Math.floor(nextX / TILE);
                const ty = Math.floor((p.y - 8) / TILE);
                const hitT = getTile(state, tx, ty);
                if (isSolidTile(hitT)) {
                    if (hitT === T_WOOD)
                        damageTile(state, tx, ty, 3, false);
                    else
                        break;
                }
                p.x = clamp(nextX, TILE + 8, (state.cols - 1) * TILE - 8);
            }
            const xMin = Math.min(startX, p.x) - 10;
            const xMax = Math.max(startX, p.x) + 14;
            for (const e of state.enemies) {
                if (e.alive && e.x >= xMin && e.x <= xMax && Math.abs(e.y - p.y) <= 22) {
                    hurtEnemy(state, e, 5, p, p.dir, 140);
                }
            }
            if (state.boss && state.boss.alive && state.boss.active && Math.abs(state.boss.x - p.x) <= 44 && Math.abs(state.boss.y - p.y) <= 42) {
                hurtBoss(state, 10, p);
            }
            for (const pr of state.props) {
                if (pr.alive && pr.type === "cage" && pr.x >= xMin && pr.x <= xMax && Math.abs(pr.y - p.y) <= 22) {
                    breakCage(state, pr, p);
                }
            }
            emit(state, { type: "vfx", key: "sword_slash", x: (startX + p.x) / 2, y: p.y - 8, flip: p.dir < 0 });
            emit(state, { type: "vfx", key: "cartoon_pow", x: p.x + p.dir * 8, y: p.y - 10, flip: false });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            emit(state, { type: "shake", amount: 0.35 });
        }
        else if (p.heroId === "neobro") {
            p.invuln = Math.max(p.invuln, 0.55);
            const R = 96;
            emit(state, { type: "vfx", key: "emp_blast", x: p.x, y: p.y - 8, flip: false });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            emit(state, { type: "shake", amount: 0.42 });
            for (const b of state.bullets) {
                if (!b.fromPlayer && Math.hypot(b.x - p.x, b.y - (p.y - 8)) <= R) {
                    b.fromPlayer = true;
                    b.ownerId = p.userId;
                    b.vx = -b.vx * 1.45;
                    b.vy = -b.vy * 1.1;
                    b.dmg = 4;
                    b.kind = "laser_bolt";
                    emit(state, { type: "vfx", key: "parry_flash", x: b.x, y: b.y, flip: false });
                }
            }
            for (const e of state.enemies) {
                if (e.alive && Math.hypot(e.x - p.x, e.y - p.y) <= R) {
                    const kd = e.x >= p.x ? 1 : -1;
                    e.vy = -150;
                    hurtEnemy(state, e, 5, p, kd, 220);
                }
            }
            if (state.boss && state.boss.alive && state.boss.active && Math.hypot(state.boss.x - p.x, state.boss.y - p.y) <= R + 18) {
                hurtBoss(state, 9, p);
            }
            const ctxTile = Math.floor(p.x / TILE);
            const ctyTile = Math.floor((p.y - 8) / TILE);
            for (let ty = ctyTile - 2; ty <= ctyTile + 1; ty++) {
                for (let tx = ctxTile - 2; tx <= ctxTile + 2; tx++) {
                    const tt = getTile(state, tx, ty);
                    if (tt === T_DIRT || tt === T_WOOD)
                        damageTile(state, tx, ty, 2, false);
                }
            }
        }
        else if (p.heroId === "governator") {
            p.invuln = Math.max(p.invuln, 2.2);
            for (let k = -1; k <= 1; k++) {
                state.grenades.push({
                    id: state.nextId++,
                    kind: "grenade",
                    x: mx, y: my,
                    vx: p.dir * (145 + k * 42),
                    vy: -165 - Math.abs(k) * 28,
                    fuse: 0.72 + Math.abs(k) * 0.14,
                    ownerId: p.userId,
                    sticky: false,
                });
            }
            emit(state, { type: "vfx", key: "cartoon_pow", x: p.x, y: p.y - 12, flip: false });
            emit(state, { type: "sfx", name: "big_boom", x: p.x });
            emit(state, { type: "shake", amount: 0.45 });
        }
        else if (p.heroId === "robocop") {
            for (let k = 0; k < 2; k++) {
                spawnBullet(state, {
                    x: mx,
                    y: my - k * 4,
                    vx: p.dir * 225,
                    vy: k === 0 ? -45 : -95,
                    dmg: 6,
                    fromPlayer: true,
                    ownerId: p.userId,
                    kind: "homing",
                    life: 2.0,
                    radius: 4,
                });
            }
            emit(state, { type: "sfx", name: "rpg", x: p.x });
        }
        else if (p.heroId === "wickbro") {
            p.dashTimer = 0.22;
            p.invuln = Math.max(p.invuln, 0.36);
            p.vx = p.dir * 255;
            p.vy = Math.min(p.vy, -85);
            for (let k = 0; k < 4; k++) {
                spawnBullet(state, { x: mx, y: my - 2 + k * 2, vx: p.dir * (390 + k * 25), vy: (k - 1.5) * 18, dmg: 2, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.65, radius: 2, pierce: true, hitIds: [] });
            }
            for (let k = 0; k < 2; k++) {
                spawnBullet(state, { x: p.x - p.dir * 8, y: my + k * 2, vx: -p.dir * 380, vy: (k - 0.5) * 20, dmg: 2, fromPlayer: true, ownerId: p.userId, kind: "bullet", life: 0.65, radius: 2 });
            }
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "shotgun", x: p.x });
        }
        else if (p.heroId === "indiana") {
            const reach = 96;
            const xMin = p.dir > 0 ? p.x - 4 : p.x - reach;
            const xMax = p.dir > 0 ? p.x + reach : p.x + 4;
            emit(state, { type: "vfx", key: "sword_slash", x: p.x + p.dir * 32, y: p.y - 8, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            let tipX = p.x + p.dir * reach;
            for (const e of state.enemies) {
                if (e.alive && e.x >= xMin && e.x <= xMax && Math.abs(e.y - p.y) <= 26) {
                    hurtEnemy(state, e, 5, p, -p.dir, 140);
                    tipX = e.x;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active && state.boss.x >= xMin - 20 && state.boss.x <= xMax + 20 && Math.abs(state.boss.y - p.y) <= 44) {
                hurtBoss(state, 8, p);
                tipX = state.boss.x;
            }
            for (const pr of state.props) {
                if (!pr.alive || pr.x < xMin || pr.x > xMax || Math.abs(pr.y - p.y) > 28)
                    continue;
                if (pr.type === "cage")
                    breakCage(state, pr, p);
                else if (pr.type === "barrel") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.04;
                }
                else if (pr.type === "propane") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.35;
                    pr.vx = p.dir * 220;
                }
            }
            explode(state, tipX, p.y - 8, 24, 5, p.userId, false);
        }
        else if (p.heroId === "judge") {
            spawnBullet(state, { x: mx, y: my - 1, vx: p.dir * 290, vy: 0, dmg: 11, fromPlayer: true, ownerId: p.userId, kind: "highex", life: 1.5, radius: 4 });
            p.vx -= p.dir * 60;
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "rpg", x: p.x });
            emit(state, { type: "shake", amount: 0.3 });
        }
    }
    function performMelee(state, p) {
        const h = HEROES[p.heroId];
        p.meleeTimer = h.meleeCd;
        p.meleeAnim = 0.22;
        if (p.heroId === "falcon") {
            spawnBullet(state, { x: p.x + p.dir * 10, y: p.y - 8, vx: p.dir * 320, vy: 0, dmg: 2, fromPlayer: true, ownerId: p.userId, kind: "kunai", life: 0.55, radius: 3 });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            return;
        }
        const reach = p.heroId === "indiana" ? 44 : (p.heroId === "neobro" ? 30 : (p.heroId === "pyrobro" ? 26 : 22));
        const meleeDmg = p.heroId === "wickbro" ? 5 : (p.heroId === "governator" || p.heroId === "bazooker" ? 4 : 3);
        const tileDmg = p.heroId === "governator" ? 3 : (p.heroId === "bazooker" ? 2 : 1);
        const bx = p.dir > 0 ? p.x : p.x - reach;
        const by = p.y - 17;
        emit(state, { type: "vfx", key: p.heroId === "neobro" ? "parry_flash" : "sword_slash", x: p.x + p.dir * 12, y: p.y - 8, flip: p.dir < 0 });
        emit(state, { type: "sfx", name: "slash", x: p.x });
        const tx = Math.floor((p.x + p.dir * 14) / TILE);
        const ty1 = Math.floor((p.y - 4) / TILE);
        const ty2 = Math.floor((p.y - 12) / TILE);
        const tyFoot = Math.floor((p.y + 2) / TILE);
        const cx = Math.floor(p.x / TILE);
        damageTile(state, tx, ty1, tileDmg, false);
        damageTile(state, tx, ty2, tileDmg, false);
        if (getTile(state, cx, tyFoot) === T_WOOD_BRIDGE) {
            damageTile(state, cx, tyFoot, 2, false);
        }
        checkUnsupportedBoulders(state);
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            if (rectsOverlap(bx, by, reach, 18, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                hurtEnemy(state, e, meleeDmg, p, p.dir, p.heroId === "governator" ? 220 : 170);
                emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 10, flip: false });
            }
        }
        for (const pr of state.props) {
            if (!pr.alive)
                continue;
            if (rectsOverlap(bx, by, reach, 18, pr.x - 10, pr.y - 20, 20, 20)) {
                if (pr.type === "cage")
                    breakCage(state, pr, p);
                else if (pr.type === "barrel") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.15;
                    pr.vx = p.dir * 140;
                    pr.vy = -80;
                }
                else if (pr.type === "propane") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.8;
                    pr.vx = p.dir * 220;
                    pr.vy = -40;
                }
            }
        }
        for (const b of state.bullets) {
            const deflectPad = p.heroId === "neobro" ? 14 : 4;
            if (!b.fromPlayer && rectsOverlap(bx - deflectPad, by - 4, reach + deflectPad * 2, 26, b.x - 4, b.y - 4, 8, 8)) {
                b.fromPlayer = true;
                b.ownerId = p.userId;
                b.vx = -b.vx * 1.35;
                b.vy = -b.vy * 0.6;
                b.dmg = 3;
                emit(state, { type: "vfx", key: "parry_flash", x: b.x, y: b.y, flip: false });
            }
        }
    }
    function victoryCollapseBlast(state, cx, cy, rad) {
        state.explosions += 1;
        emit(state, { type: "vfx", key: rad >= 54 ? "nuke_explosion" : "big_explosion", x: cx, y: cy + 12, flip: false });
        emit(state, { type: "vfx", key: "dirt_explosion", x: cx + (rngNext(state) - 0.5) * 20, y: cy + 10, flip: false });
        emit(state, { type: "explode_fx", x: cx, y: cy, radius: rad, count: 24 });
        emit(state, { type: "sparks", x: cx, y: cy, count: 16, dirX: 0 });
        emit(state, { type: "sfx", name: "big_boom", x: cx });
        emit(state, { type: "shake", amount: 0.78 });
        const tx0 = Math.max(1, Math.floor((cx - rad) / TILE));
        const tx1 = Math.min(state.cols - 2, Math.floor((cx + rad) / TILE));
        const ty0 = Math.max(1, Math.floor((cy - rad) / TILE));
        // Collapse everything down to bedrock (preserve bottom 2 bedrock rows so abyss looks grounded)
        const ty1 = Math.min(state.rows - 3, Math.floor((cy + rad) / TILE));
        const r2 = rad * rad;
        for (let ty = ty0; ty <= ty1; ty++) {
            for (let tx = tx0; tx <= tx1; tx++) {
                const cur = getTile(state, tx, ty);
                if (cur === T_EMPTY)
                    continue;
                const d2 = (tx * TILE + 8 - cx) ** 2 + (ty * TILE + 8 - cy) ** 2;
                if (d2 <= r2) {
                    setTile(state, tx, ty, T_EMPTY, 0);
                    if ((tx + ty) % 2 === 0) {
                        emit(state, {
                            type: "debris",
                            x: tx * TILE + 8,
                            y: ty * TILE + 8,
                            kind: cur === T_WOOD || cur === T_WOOD_BRIDGE ? "wood" : (cur === T_DIRT ? "dirt" : "stone"),
                            count: 4,
                        });
                    }
                }
            }
        }
        checkUnsupportedBoulders(state);
        for (const pr of state.props) {
            if (!pr.alive)
                continue;
            if (Math.hypot(pr.x - cx, pr.y - cy) <= rad + 16) {
                if (pr.type === "barrel" || pr.type === "propane" || pr.type === "mine") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.08;
                }
            }
        }
    }
    // -------------------------------------------------------------------------
    // Main Fixed 60Hz Step
    // -------------------------------------------------------------------------
    function step(state, dt = TICK_DT) {
        if (state.phase !== "playing") {
            if (state.phase === "victory") {
                const prevVic = state.victoryTimer;
                state.victoryTimer += dt;
                // Epic Broforce Extraction Collapse: chopper climbs upward & away while fortress crumbles!
                if (state.victoryTimer >= 0.18 && state.victoryTimer <= 2.95) {
                    state.evac.currentY -= 80 * dt;
                    state.evac.x += 48 * dt;
                }
                const aliveList = state.players.filter((pl) => pl.alive);
                for (let i = 0; i < aliveList.length; i++) {
                    const pl = aliveList[i];
                    pl.x = state.evac.x + (i - (aliveList.length - 1) * 0.5) * 9;
                    pl.y = state.evac.currentY + 28;
                    pl.vx = 0;
                    pl.vy = 0;
                    pl.dir = 1;
                    pl.onGround = false;
                }
                // Update any falling boulders released by collapsing buildings!
                for (let i = state.boulders.length - 1; i >= 0; i--) {
                    const b = state.boulders[i];
                    b.rumble = 0;
                    b.vy = Math.min(440, b.vy + 780 * dt);
                    b.y += b.vy * dt;
                    if (b.y >= (state.rows - 2) * TILE) {
                        emit(state, { type: "debris", x: b.x, y: b.y, kind: "stone", count: 6 });
                        state.boulders.splice(i, 1);
                    }
                }
                // Earth-shattering sweeping chain collapse across entire fortress every 0.10s!
                if (state.victoryTimer > 0.04 && state.victoryTimer < 2.85) {
                    const prevBeat = Math.floor(prevVic / 0.10);
                    const nextBeat = Math.floor(state.victoryTimer / 0.10);
                    if (nextBeat > prevBeat) {
                        const xMin = Math.max(16 * TILE, Math.round(state.camX) - 24);
                        const xMax = Math.min((state.cols - 2) * TILE, Math.round(state.camX + VIEW_W + 48));
                        const burstCount = nextBeat % 3 === 0 ? 3 : 2;
                        for (let k = 0; k < burstCount; k++) {
                            // Pick surviving structural tiles across visible viewport & sweep buildings top-to-bottom!
                            let ex = xMin + rngNext(state) * Math.max(64, xMax - xMin);
                            let ey = (8 + Math.floor(rngNext(state) * 18)) * TILE;
                            for (let probe = 0; probe < 12; probe++) {
                                const ptx = Math.floor((xMin + rngNext(state) * Math.max(64, xMax - xMin)) / TILE);
                                const pty = 4 + Math.floor(rngNext(state) * (state.rows - 7));
                                if (getTile(state, ptx, pty) !== T_EMPTY) {
                                    ex = ptx * TILE + 8;
                                    ey = pty * TILE + 8;
                                    break;
                                }
                            }
                            const rad = (nextBeat + k) % 3 === 0 ? 58 : 48;
                            victoryCollapseBlast(state, ex, ey, rad);
                        }
                    }
                }
                // Camera smoothly backs out slightly over collapsing map behind ascending chopper
                const targetCamX = clamp(state.evac.x - VIEW_W * 0.68, 0, state.cols * TILE - VIEW_W);
                const targetCamY = clamp(state.evac.currentY - VIEW_H * 0.25, 0, state.rows * TILE - VIEW_H);
                state.camX += (targetCamX - state.camX) * Math.min(1, dt * 3.8);
                state.camY += (targetCamY - state.camY) * Math.min(1, dt * 3.8);
            }
            return;
        }
        state.time += dt;
        state.tick += 1;
        if (state.hitstop > 0) {
            state.hitstop = Math.max(0, state.hitstop - dt);
            return;
        }
        // --- Boss death staggered explosions ---
        if (state.bossDeadTimer > 0 && state.boss) {
            state.bossDeadTimer -= dt;
            const expectedSeq = Math.ceil(state.bossDeadTimer / 0.48);
            if (expectedSeq < state.bossExplodeSeq) {
                state.bossExplodeSeq = expectedSeq;
                explode(state, state.boss.x + (rngNext(state) - 0.5) * 52, state.boss.y - state.boss.h * 0.5 + (rngNext(state) - 0.5) * 28, 42, 6, null, expectedSeq % 2 === 0);
            }
        }
        // Check any unsupported boulders on board
        checkUnsupportedBoulders(state);
        // --- Update Players ---
        for (const p of state.players) {
            if (!p.alive) {
                if (state.lives >= 0 && state.players.some((pl) => pl.alive || state.lives > 0)) {
                    p.respawnTimer -= dt;
                    if (p.respawnTimer <= 0 && (state.lives > 0 || state.players.some((pl) => pl.alive))) {
                        const leader = state.players.find((pl) => pl.alive);
                        const rx = leader ? clamp(leader.x - 18, TILE * 2, (state.cols - 3) * TILE)
                            : (state.activeCheckpoint >= 0 ? state.checkpoints[state.activeCheckpoint].x : state.spawnX);
                        const ry = leader ? leader.y - 24
                            : (state.activeCheckpoint >= 0 ? state.checkpoints[state.activeCheckpoint].y - 10 : state.spawnY);
                        const h = HEROES[p.heroId];
                        p.alive = true;
                        p.x = rx;
                        p.y = ry;
                        p.vx = 0;
                        p.vy = -40;
                        p.hp = h.maxHp;
                        p.invuln = 2.0;
                        p.specialCharges = Math.max(p.specialCharges, 1);
                        emit(state, { type: "vfx", key: "respawn_beam", x: rx, y: ry + 8, flip: false });
                    }
                }
                continue;
            }
            const inp = p.input;
            const h = HEROES[p.heroId];
            const jumpPressed = inp.jump && !p.prevJump;
            const specialPressed = inp.special && !p.prevSpecial;
            const meleePressed = inp.melee && !p.prevMelee;
            p.prevJump = !!inp.jump;
            p.prevSpecial = !!inp.special;
            p.prevMelee = !!inp.melee;
            if (p.invuln > 0)
                p.invuln = Math.max(0, p.invuln - dt);
            if (p.hurtTimer > 0)
                p.hurtTimer = Math.max(0, p.hurtTimer - dt);
            if (p.fireTimer > 0)
                p.fireTimer = Math.max(0, p.fireTimer - dt);
            if (p.specialTimer > 0)
                p.specialTimer = Math.max(0, p.specialTimer - dt);
            if (p.meleeTimer > 0)
                p.meleeTimer = Math.max(0, p.meleeTimer - dt);
            if (p.meleeAnim > 0)
                p.meleeAnim = Math.max(0, p.meleeAnim - dt);
            if (p.dashTimer > 0)
                p.dashTimer = Math.max(0, p.dashTimer - dt);
            if (p.dropTimer > 0)
                p.dropTimer = Math.max(0, p.dropTimer - dt);
            if ((p.ladderCooldown || 0) > 0)
                p.ladderCooldown = Math.max(0, (p.ladderCooldown || 0) - dt);
            if (p.specialCharges < h.maxSpecial) {
                p.specialRefill += dt;
                if (p.specialRefill >= 7.5) {
                    p.specialRefill = 0;
                    p.specialCharges += 1;
                }
            }
            // Horizontal input
            let move = 0;
            if (inp.left)
                move -= 1;
            if (inp.right)
                move += 1;
            if (move !== 0)
                p.dir = move;
            const accel = p.onGround ? 1200 : 820;
            const targetVx = move * h.speed;
            if (p.dashTimer <= 0) {
                if (p.vx < targetVx)
                    p.vx = Math.min(targetVx, p.vx + accel * dt);
                else if (p.vx > targetVx)
                    p.vx = Math.max(targetVx, p.vx - accel * dt);
            }
            // Ladder check & persistent top-rung grip so players can cleanly jump at ladder's peak!
            const centerTx = Math.floor(p.x / TILE);
            const bodyTy = Math.floor((p.y - 6) / TILE);
            const feetTy = Math.floor((p.y - 1) / TILE);
            const onLadBody = getTile(state, centerTx, bodyTy) === T_LADDER;
            const onLadFeet = getTile(state, centerTx, feetTy) === T_LADDER;
            const onAnyLad = onLadBody || onLadFeet;
            const topLadTy = onLadBody ? bodyTy : feetTy;
            const atLadderTop = onAnyLad && getTile(state, centerTx, topLadTy - 1) !== T_LADDER;
            if ((p.ladderCooldown || 0) <= 0 && onAnyLad && (inp.up || inp.down || p.onLadder)) {
                if (p.onGround && inp.down && !onLadFeet)
                    p.onLadder = false;
                else
                    p.onLadder = true;
            }
            else if (!onAnyLad || (p.ladderCooldown || 0) > 0) {
                p.onLadder = false;
            }
            // Coyote Time = 0.1s & Jump Buffer = 0.1s (also valid while holding ladder / atop ladder!)
            if (p.onGround || p.onLadder)
                p.coyote = 0.1;
            else
                p.coyote = Math.max(0, p.coyote - dt);
            if (jumpPressed || inp.jumpPressed)
                p.jumpBuf = 0.1;
            else
                p.jumpBuf = Math.max(0, p.jumpBuf - dt);
            inp.jumpPressed = false;
            // Drop through one-way scaffold or wood bridge with Down + Jump
            if (inp.down && jumpPressed && p.onGround) {
                const below = getTile(state, centerTx, Math.floor((p.y + 2) / TILE));
                if (below === T_SCAFFOLD || below === T_WOOD_BRIDGE) {
                    p.dropTimer = 0.22;
                    p.jumpBuf = 0;
                    p.y += 2;
                }
            }
            // Wall Climb UP when hugging vertical wall + holding Up (so players never get stuck in bombed pits!)
            const wantsWallClimb = !p.onLadder && !p.onGround && p.onWall !== 0 && inp.up && move === p.onWall;
            p.wallClimbing = wantsWallClimb;
            // Jump / Ladder Jump / Wall-jump
            if (p.jumpBuf > 0) {
                if (p.onLadder) {
                    if (inp.jumpSource === "space" || inp.jumpSource === "touch" || atLadderTop) {
                        p.vy = h.jumpVel;
                        p.onLadder = false;
                        p.ladderCooldown = 0.22;
                        p.coyote = 0;
                        p.jumpBuf = 0;
                        p.onGround = false;
                        emit(state, { type: "sfx", name: "jump", x: p.x });
                    }
                }
                else if (p.coyote > 0) {
                    p.vy = h.jumpVel;
                    p.coyote = 0;
                    p.jumpBuf = 0;
                    p.onGround = false;
                    emit(state, { type: "sfx", name: "jump", x: p.x });
                }
                else if (p.onWall !== 0 && (!wantsWallClimb || inp.jumpSource === "space")) {
                    p.wallClimbing = false;
                    p.vy = h.jumpVel * 0.92;
                    p.vx = -p.onWall * 155;
                    p.dir = -p.onWall;
                    p.jumpBuf = 0;
                    emit(state, { type: "sfx", name: "jump", x: p.x });
                }
            }
            // Smooth vault jump when climbing right over the highest rung of a ladder
            if (p.onLadder && inp.up && atLadderTop && p.y <= topLadTy * TILE + 5 && !isSolidTile(getTile(state, centerTx, topLadTy - 1))) {
                p.vy = h.jumpVel * 0.92;
                p.onLadder = false;
                p.ladderCooldown = 0.22;
                p.coyote = 0;
                emit(state, { type: "sfx", name: "jump", x: p.x });
            }
            // Variable jump cut
            if (!inp.jump && !p.wallClimbing && !p.onLadder && p.vy < -100) {
                p.vy *= 0.72;
            }
            // Gravity / Wall climb / Wall slide / Ladder
            if (p.onLadder) {
                p.vy = inp.up ? -96 : (inp.down ? 96 : 0);
            }
            else if (p.wallClimbing) {
                p.vy = -108;
                if (state.tick % 9 === 0) {
                    emit(state, { type: "debris", x: p.x + p.onWall * 6, y: p.y - 6, kind: "dust", count: 1 });
                }
            }
            else {
                p.vy += 710 * dt;
                if (p.onWall !== 0 && p.vy > 0 && (move === p.onWall || inp.down)) {
                    p.vy = inp.down ? Math.min(p.vy, 160) : Math.min(p.vy, 54);
                    if (state.tick % 8 === 0) {
                        emit(state, { type: "debris", x: p.x + p.onWall * 6, y: p.y - 6, kind: "dust", count: 1 });
                    }
                }
                if (p.vy > 340)
                    p.vy = 340;
            }
            const wasWallClimbing = p.wallClimbing;
            const climbWallDir = p.onWall;
            moveAndCollide(state, p, dt, p.dropTimer > 0);
            // Ledge mantle assist at top of vertical wall while climbing
            if (wasWallClimbing && p.onWall === 0 && !p.onGround && p.vy < 0 && climbWallDir !== 0) {
                p.vx = climbWallDir * 85;
                p.vy = -115;
            }
            if (p.onGround && Math.abs(p.vx) > 10)
                p.anim += dt * 11;
            else if (p.wallClimbing)
                p.anim += dt * 9;
            else
                p.anim += dt * 2.4;
            // Hazard tiles (spikes / lava)
            const ft = getTile(state, Math.floor(p.x / TILE), Math.floor((p.y - 2) / TILE));
            if (ft === T_SPIKE || ft === T_LAVA) {
                hurtPlayer(state, p, 1, -p.dir);
                p.vy = -190;
            }
            // Rubber-band rescue if lagging off-screen left in co-op
            if (state.players.length > 1 && p.x < state.camX - 36) {
                const leader = state.players.find((pl) => pl.alive && pl.userId !== p.userId);
                if (leader) {
                    p.x = leader.x - 16;
                    p.y = leader.y - 16;
                    p.vx = 0;
                    p.vy = -40;
                    emit(state, { type: "vfx", key: "respawn_beam", x: p.x, y: p.y + 8, flip: false });
                }
            }
            // Combat actions
            if (inp.fire && p.fireTimer <= 0)
                performPrimary(state, p);
            if ((specialPressed || inp.specialPressed) && p.specialTimer <= 0)
                performSpecial(state, p);
            inp.specialPressed = false;
            if ((meleePressed || inp.meleePressed) && p.meleeTimer <= 0)
                performMelee(state, p);
            inp.meleePressed = false;
            // Activate checkpoint flags & pick up crates
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (pr.type === "flag" && !pr.raised && Math.hypot(p.x - pr.x, p.y - pr.y) < 28) {
                    pr.raised = true;
                    state.activeCheckpoint = Math.max(state.activeCheckpoint, pr.cpIdx || 0);
                    p.hp = p.maxHp;
                    p.specialCharges = HEROES[p.heroId].maxSpecial;
                    state.score += 150;
                    emit(state, { type: "vfx", key: "flare", x: pr.x, y: pr.y - 14, flip: false });
                    emit(state, { type: "sfx", name: "checkpoint", x: pr.x });
                    emit(state, { type: "banner", text: "🚩 检查点已升旗 · 全员补给！", color: "#ffe054" });
                }
                else if (pr.type === "crate" && Math.hypot(p.x - pr.x, p.y - (pr.y - 8)) < 18) {
                    pr.alive = false;
                    p.hp = p.maxHp;
                    p.specialCharges = HEROES[p.heroId].maxSpecial;
                    state.score += 80;
                    emit(state, { type: "vfx", key: "poof", x: pr.x, y: pr.y - 8, flip: false });
                    emit(state, { type: "sfx", name: "pickup", x: pr.x });
                }
                else if (pr.type === "mine" && Math.hypot(p.x - pr.x, p.y - pr.y) < 14) {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.08;
                }
            }
            // Evac Chopper Victory Check
            if (state.evac.active && state.evac.arrived) {
                if (Math.abs(p.x - state.evac.x) < 28 && p.y <= state.evac.targetY + 62 && p.y >= state.evac.targetY - 24) {
                    state.phase = "victory";
                    state.victoryTimer = 0;
                    state.score += 500 + state.lives * 100;
                    emit(state, { type: "sfx", name: "victory", x: p.x });
                    emit(state, { type: "banner", text: "🚁 全员撤离！任务圆满完成！", color: "#ffe054" });
                }
            }
        }
        // --- Update Evac Chopper ---
        if (state.evac.active) {
            if (state.evac.currentY < state.evac.targetY) {
                state.evac.currentY = Math.min(state.evac.targetY, state.evac.currentY + 95 * dt);
            }
            else {
                state.evac.arrived = true;
            }
        }
        // --- Update Dynamic Falling Boulders (Gravity Collapse & Crushing) ---
        for (let i = state.boulders.length - 1; i >= 0; i--) {
            const b = state.boulders[i];
            if (b.rumble > 0) {
                b.rumble -= dt;
                continue;
            }
            b.vy = Math.min(410, b.vy + 760 * dt);
            b.y += b.vy * dt;
            // Crush enemies in path
            for (const e of state.enemies) {
                if (!e.alive || b.hitIds.includes(e.id))
                    continue;
                if (rectsOverlap(b.x - 7, b.y - 14, 14, 14, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    b.hitIds.push(e.id);
                    hurtEnemy(state, e, 12, null, b.x <= e.x ? 1 : -1, 120);
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 8, flip: false });
                    emit(state, { type: "shake", amount: 0.35 });
                }
            }
            // Crush boss if hit
            if (state.boss && state.boss.alive && !b.hitIds.includes(state.boss.id)) {
                const bs = state.boss;
                if (rectsOverlap(b.x - 7, b.y - 14, 14, 14, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    b.hitIds.push(bs.id);
                    hurtBoss(state, 16, null);
                    emit(state, { type: "debris", x: b.x, y: b.y - 7, kind: "stone", count: 8 });
                    state.boulders.splice(i, 1);
                    continue;
                }
            }
            // Smash props (barrels, cages, mines)
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(b.x - 7, b.y - 14, 14, 14, pr.x - 8, pr.y - 16, 16, 16)) {
                    if (pr.type === "barrel" && !pr.lit) {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.02;
                    }
                    else if (pr.type === "cage") {
                        breakCage(state, pr, null);
                    }
                    else if (pr.type === "mine") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.01;
                    }
                }
            }
            // Crush players in path (high damage)
            if (b.vy > 75) {
                for (const p of state.players) {
                    if (!p.alive)
                        continue;
                    const pKey = 10000 + p.slot;
                    if (b.hitIds.includes(pKey))
                        continue;
                    if (rectsOverlap(b.x - 7, b.y - 14, 14, 14, p.x - p.w / 2, p.y - p.h, p.w, p.h)) {
                        b.hitIds.push(pKey);
                        hurtPlayer(state, p, 2, p.x >= b.x ? 1 : -1);
                        emit(state, { type: "vfx", key: "cartoon_pow", x: p.x, y: p.y - 8, flip: false });
                    }
                }
            }
            // Tile ground check & crushing dirt/wood below
            const btx = Math.floor(b.x / TILE);
            const bty = Math.floor(b.y / TILE);
            const below = getTile(state, btx, bty);
            if ((below === T_DIRT || below === T_WOOD || below === T_WOOD_BRIDGE) && b.vy >= 95 && b.crushedTiles < 4) {
                setTile(state, btx, bty, T_EMPTY, 0);
                emit(state, {
                    type: "debris",
                    x: btx * TILE + 8,
                    y: bty * TILE + 8,
                    kind: below === T_DIRT ? "dirt" : "wood",
                    count: 6,
                });
                emit(state, { type: "shake", amount: 0.24 });
                emit(state, { type: "sfx", name: "boulder_crush", x: b.x });
                b.vy *= 0.68;
                b.crushedTiles += 1;
            }
            else if (isSolidTile(below) || below === T_WOOD_BRIDGE || below === T_SCAFFOLD || bty >= state.rows - 2) {
                const landTy = bty - 1;
                if (landTy >= 0 && getTile(state, btx, landTy) === T_EMPTY) {
                    setTile(state, btx, landTy, T_BOULDER, TILE_HP[T_BOULDER]);
                }
                emit(state, { type: "debris", x: b.x, y: bty * TILE, kind: "stone", count: 6 });
                emit(state, { type: "shake", amount: 0.3 });
                emit(state, { type: "sfx", name: "boulder_land", x: b.x });
                state.boulders.splice(i, 1);
            }
        }
        // --- Update Props (barrels, propane rockets, mines) ---
        for (const pr of state.props) {
            if (!pr.alive)
                continue;
            if (pr.type === "barrel" || pr.type === "propane") {
                const beneath = getTile(state, Math.floor(pr.x / TILE), Math.floor((pr.y + 1) / TILE));
                if (!isSupportTile(beneath) && !pr.lit) {
                    pr.vy += 480 * dt;
                    pr.y += pr.vy * dt;
                    const under = getTile(state, Math.floor(pr.x / TILE), Math.floor(pr.y / TILE));
                    if (isSupportTile(under)) {
                        pr.y = Math.floor(pr.y / TILE) * TILE;
                        pr.vy = 0;
                    }
                }
            }
            if (pr.lit) {
                pr.fuse -= dt;
                if (pr.type === "propane") {
                    pr.x += pr.vx * dt;
                    pr.y += pr.vy * dt;
                    pr.vy += 120 * dt;
                    if (isSolidTile(getTile(state, Math.floor(pr.x / TILE), Math.floor((pr.y - 6) / TILE)))) {
                        pr.fuse = 0;
                    }
                }
                else if (pr.type === "barrel") {
                    pr.x += pr.vx * dt;
                    pr.vx *= 0.92;
                }
                if (pr.fuse <= 0) {
                    pr.alive = false;
                    explode(state, pr.x, pr.y - 8, pr.type === "mine" ? 32 : 42, pr.type === "mine" ? 5 : 8, null, pr.type === "barrel");
                }
            }
        }
        // --- Update Grenades / C4 / Molotov ---
        for (let i = state.grenades.length - 1; i >= 0; i--) {
            const gr = state.grenades[i];
            gr.fuse -= dt;
            if (!gr.stuck) {
                gr.vy += 460 * dt;
                const nx = gr.x + gr.vx * dt;
                const ny = gr.y + gr.vy * dt;
                if (isSolidTile(getTile(state, Math.floor(nx / TILE), Math.floor(gr.y / TILE)))) {
                    if (gr.sticky) {
                        gr.stuck = true;
                        gr.vx = 0;
                        gr.vy = 0;
                    }
                    else
                        gr.vx = -gr.vx * 0.55;
                }
                else {
                    gr.x = nx;
                }
                const hitTile = getTile(state, Math.floor(gr.x / TILE), Math.floor(ny / TILE));
                if (isSolidTile(hitTile) || ((hitTile === T_SCAFFOLD || hitTile === T_WOOD_BRIDGE) && gr.vy > 0)) {
                    if (gr.sticky) {
                        gr.stuck = true;
                        gr.vx = 0;
                        gr.vy = 0;
                    }
                    else if (gr.kind === "molotov") {
                        gr.fuse = 0;
                    }
                    else {
                        gr.vy = -gr.vy * 0.48;
                        gr.vx *= 0.72;
                    }
                }
                else {
                    gr.y = ny;
                }
            }
            if (gr.fuse <= 0) {
                state.grenades.splice(i, 1);
                if (gr.kind === "molotov") {
                    explode(state, gr.x, gr.y, 26, 3, gr.ownerId, false);
                    state.firePools.push({ x: gr.x, y: gr.y, life: 3.4, radius: 28, ownerId: gr.ownerId });
                }
                else if (gr.kind === "c4") {
                    explode(state, gr.x, gr.y, 46, 12, gr.ownerId, true);
                }
                else {
                    explode(state, gr.x, gr.y, 38, 8, gr.ownerId, false);
                }
            }
        }
        // --- Update Fire Pools & Spread Surface Fires (3s) ---
        for (let i = state.firePools.length - 1; i >= 0; i--) {
            const fp = state.firePools[i];
            fp.life -= dt;
            if (fp.isSurface && fp.tx !== undefined && fp.ty !== undefined) {
                const surfTile = getTile(state, fp.tx, fp.ty);
                if (!isDestructibleTile(surfTile)) {
                    fp.life = 0;
                }
                else if (fp.life <= 0 && (surfTile === T_WOOD || surfTile === T_WOOD_BRIDGE)) {
                    // Wood surface has a chance to burn away as fire finishes!
                    if (rngNext(state) < 0.35) {
                        damageTile(state, fp.tx, fp.ty, 1, false);
                        checkUnsupportedBoulders(state);
                    }
                }
            }
            if (fp.life > 0 && state.tick % 12 === 0) {
                const owner = fp.ownerId ? state.players.find((p) => p.userId === fp.ownerId) || null : null;
                for (const e of state.enemies) {
                    if (e.alive && Math.abs(e.x - fp.x) <= fp.radius + 6 && Math.abs(e.y - fp.y) <= 20) {
                        e.burnTimer = Math.max(e.burnTimer, 2.4);
                        hurtEnemy(state, e, 1, owner, 0, 0);
                    }
                }
                for (const pr of state.props) {
                    if (pr.alive && Math.abs(pr.x - fp.x) <= fp.radius + 4 && Math.abs(pr.y - fp.y) <= 20) {
                        if (pr.type === "cage")
                            breakCage(state, pr, owner);
                        else if (pr.type === "barrel" && !pr.lit) {
                            pr.lit = true;
                            pr.ignited = true;
                            pr.fuse = 0.12;
                        }
                    }
                }
            }
            if (fp.life <= 0)
                state.firePools.splice(i, 1);
        }
        // --- Update Bullets ---
        for (let i = state.bullets.length - 1; i >= 0; i--) {
            const b = state.bullets[i];
            b.life -= dt;
            // Homing missile tracking (RoboCop special)
            if (b.kind === "homing" && b.fromPlayer) {
                let tgtX = null;
                let tgtY = null;
                let bestD = 260;
                for (const e of state.enemies) {
                    if (!e.alive)
                        continue;
                    const d = Math.hypot(e.x - b.x, (e.y - 8) - b.y);
                    if (d < bestD) {
                        bestD = d;
                        tgtX = e.x;
                        tgtY = e.y - 8;
                    }
                }
                if (state.boss && state.boss.alive && state.boss.active) {
                    const bd = Math.hypot(state.boss.x - b.x, (state.boss.y - state.boss.h * 0.5) - b.y);
                    if (bd < bestD) {
                        tgtX = state.boss.x;
                        tgtY = state.boss.y - state.boss.h * 0.5;
                    }
                }
                if (tgtX !== null && tgtY !== null) {
                    const ang = Math.atan2(tgtY - b.y, tgtX - b.x);
                    const spd = Math.hypot(b.vx, b.vy) || 235;
                    b.vx += (Math.cos(ang) * spd - b.vx) * Math.min(1, dt * 6.5);
                    b.vy += (Math.sin(ang) * spd - b.vy) * Math.min(1, dt * 6.5);
                }
            }
            if (b.gravity)
                b.vy += b.gravity * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (b.life <= 0 || b.x < 0 || b.x > state.cols * TILE || b.y < 0 || b.y > state.rows * TILE) {
                state.bullets.splice(i, 1);
                continue;
            }
            // Terrain collision
            const tx = Math.floor(b.x / TILE);
            const ty = Math.floor(b.y / TILE);
            const tile = getTile(state, tx, ty);
            const hitWoodBridge = tile === T_WOOD_BRIDGE && (b.y - ty * TILE) <= 8;
            if (isSolidTile(tile) || hitWoodBridge) {
                if (b.kind === "rocket" || b.kind === "homing" || b.kind === "highex" || b.kind === "enemy_rocket" || b.kind === "boss_shell") {
                    const erad = b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : (b.kind === "boss_shell" ? 30 : 32));
                    const edmg = b.kind === "highex" ? 11 : (b.kind === "homing" || b.kind === "rocket" ? 7 : 2);
                    explode(state, b.x, b.y, erad, edmg, b.fromPlayer ? b.ownerId : null, b.kind === "highex");
                }
                else if (b.kind === "flame" || b.kind === "incin") {
                    if (tile === T_WOOD || tile === T_WOOD_BRIDGE) {
                        damageTile(state, tx, ty, b.kind === "incin" ? 2 : 1, false);
                        checkUnsupportedBoulders(state);
                    }
                    else if (tile === T_DIRT && getTile(state, tx, ty - 1) === T_EMPTY) {
                        igniteSurfaceFire(state, tx, ty, b.ownerId, 2.5);
                    }
                    else if (b.kind === "incin") {
                        damageTile(state, tx, ty, 1, false);
                        checkUnsupportedBoulders(state);
                    }
                }
                else {
                    damageTile(state, tx, ty, 1, false);
                    checkUnsupportedBoulders(state);
                    emit(state, { type: "vfx", key: "bullet_impact", x: b.x, y: b.y, flip: b.vx < 0 });
                    emit(state, { type: "sparks", x: b.x, y: b.y, count: 4, dirX: b.vx > 0 ? -1 : 1 });
                }
                state.bullets.splice(i, 1);
                continue;
            }
            if (b.fromPlayer) {
                const owner = b.ownerId ? state.players.find((p) => p.userId === b.ownerId) || null : null;
                let consumed = false;
                // Check props
                for (const pr of state.props) {
                    if (!pr.alive)
                        continue;
                    if (pr.type === "flag" || pr.type === "crate")
                        continue;
                    if (Math.abs(b.x - pr.x) < 11 && b.y >= pr.y - 20 && b.y <= pr.y) {
                        if (pr.type === "cage") {
                            pr.hp -= b.dmg;
                            if (pr.hp <= 0)
                                breakCage(state, pr, owner);
                            else
                                emit(state, { type: "vfx", key: "hit_spark", x: b.x, y: b.y, flip: false });
                            consumed = true;
                            break;
                        }
                        else if (pr.type === "barrel" && !pr.lit) {
                            // BARREL HP=1, ignites with exact 0.15s delay on shot
                            pr.hp -= b.dmg;
                            if (pr.hp <= 0) {
                                pr.lit = true;
                                pr.ignited = true;
                                pr.fuse = 0.15;
                                emit(state, { type: "sfx", name: "ignite", x: pr.x });
                                emit(state, { type: "sparks", x: pr.x, y: pr.y - 12, count: 5, dirX: b.vx >= 0 ? 1 : -1 });
                            }
                            consumed = true;
                            break;
                        }
                        else if (pr.type === "propane" && !pr.lit) {
                            pr.lit = true;
                            pr.ignited = true;
                            pr.fuse = 0.75;
                            pr.vx = (b.vx >= 0 ? 1 : -1) * 230;
                            pr.vy = -30;
                            emit(state, { type: "sfx", name: "rpg", x: pr.x });
                            consumed = true;
                            break;
                        }
                        else if (pr.type === "mine") {
                            pr.lit = true;
                            pr.ignited = true;
                            pr.fuse = 0.02;
                            consumed = true;
                            break;
                        }
                    }
                }
                if (consumed) {
                    state.bullets.splice(i, 1);
                    continue;
                }
                // Check enemies
                for (const e of state.enemies) {
                    if (!e.alive)
                        continue;
                    if (b.hitIds && b.hitIds.includes(e.id))
                        continue;
                    if (b.x >= e.x - e.w / 2 - b.radius && b.x <= e.x + e.w / 2 + b.radius && b.y >= e.y - e.h - b.radius && b.y <= e.y + b.radius) {
                        if (b.kind === "rocket" || b.kind === "homing" || b.kind === "highex") {
                            const erad = b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : 32);
                            explode(state, b.x, b.y, erad, b.kind === "highex" ? 11 : 7, b.ownerId, b.kind === "highex");
                            consumed = true;
                            break;
                        }
                        if (e.kind === "shield" && b.kind !== "flame" && b.kind !== "incin" && b.kind !== "kunai" && !b.pierce && (e.dir < 0 ? b.vx > 0 : b.vx < 0)) {
                            emit(state, { type: "vfx", key: "hit_spark", x: b.x, y: b.y, flip: b.vx > 0 });
                            emit(state, { type: "sparks", x: b.x, y: b.y, count: 5, dirX: b.vx > 0 ? -1 : 1 });
                            emit(state, { type: "sfx", name: "ricochet", x: b.x });
                            consumed = true;
                            break;
                        }
                        if (b.kind === "flame" || b.kind === "incin")
                            e.burnTimer = 2.6;
                        hurtEnemy(state, e, b.dmg, owner, b.vx >= 0 ? 1 : -1, b.kind === "pellet" ? 130 : 50);
                        if (b.pierce) {
                            if (!b.hitIds)
                                b.hitIds = [];
                            b.hitIds.push(e.id);
                        }
                        else {
                            consumed = true;
                            break;
                        }
                    }
                }
                if (consumed) {
                    state.bullets.splice(i, 1);
                    continue;
                }
                // Check boss
                if (state.boss && state.boss.alive) {
                    const bs = state.boss;
                    if (b.x >= bs.x - bs.w / 2 && b.x <= bs.x + bs.w / 2 && b.y >= bs.y - bs.h && b.y <= bs.y) {
                        if (b.kind === "rocket" || b.kind === "homing" || b.kind === "highex") {
                            const erad = b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : 32);
                            explode(state, b.x, b.y, erad, b.kind === "highex" ? 11 : 8, b.ownerId, b.kind === "highex");
                        }
                        else {
                            hurtBoss(state, b.dmg, owner);
                        }
                        state.bullets.splice(i, 1);
                        continue;
                    }
                }
            }
            else {
                for (const p of state.players) {
                    if (!p.alive || p.invuln > 0 || p.dashTimer > 0)
                        continue;
                    if (b.x >= p.x - p.w / 2 && b.x <= p.x + p.w / 2 && b.y >= p.y - p.h && b.y <= p.y) {
                        if (b.kind === "enemy_rocket" || b.kind === "boss_shell") {
                            explode(state, b.x, b.y, 26, 2, null, false);
                        }
                        else {
                            hurtPlayer(state, p, b.dmg || 1, b.vx >= 0 ? 1 : -1);
                        }
                        state.bullets.splice(i, 1);
                        break;
                    }
                }
            }
        }
        // --- Update Enemies ---
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            if (e.hurtTimer > 0)
                e.hurtTimer = Math.max(0, e.hurtTimer - dt);
            if (e.alertTimer > 0)
                e.alertTimer = Math.max(0, e.alertTimer - dt);
            if (e.telegraph > 0)
                e.telegraph = Math.max(0, e.telegraph - dt);
            let target = null;
            let bestDist = 9999;
            for (const p of state.players) {
                if (!p.alive)
                    continue;
                const d = Math.hypot(p.x - e.x, p.y - e.y);
                if (d < bestDist) {
                    bestDist = d;
                    target = p;
                }
            }
            if (e.burnTimer > 0) {
                e.burnTimer -= dt;
                if (state.tick % 20 === 0)
                    e.dir = -e.dir;
                if (e.kind !== "turret")
                    e.vx = e.dir * 82;
                if (state.tick % 30 === 0)
                    hurtEnemy(state, e, 1, null, e.dir, 0);
            }
            else if (target && bestDist < 235) {
                if (!e.alert) {
                    e.alert = true;
                    e.alertTimer = 0.7;
                }
                e.dir = target.x < e.x ? -1 : 1;
                if (e.kind === "kamikaze") {
                    e.vx = e.dir * e.speed;
                    if (bestDist < 20) {
                        e.alive = false;
                        explode(state, e.x, e.y - 8, 36, 4, null, false);
                        continue;
                    }
                }
                else if (e.kind === "turret") {
                    e.vx = 0;
                }
                else if (bestDist > 120) {
                    e.vx = e.dir * e.speed * 0.75;
                }
                else {
                    e.vx *= 0.85;
                }
                if (e.kind !== "kamikaze" && Math.abs(target.y - e.y) < 72) {
                    e.fireTimer -= dt;
                    if (e.fireTimer <= 0.42 && e.fireTimer > 0 && e.kind === "rocket") {
                        e.telegraph = 0.42;
                    }
                    if (e.fireTimer <= 0) {
                        e.fireTimer = e.baseFireCd;
                        const mx = e.x + e.dir * 10;
                        const my = e.y - 9;
                        if (e.kind === "rifle" || e.kind === "shield") {
                            spawnBullet(state, { x: mx, y: my, vx: e.dir * 190, vy: 0, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.5, radius: 2 });
                            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: e.dir < 0 });
                            emit(state, { type: "shell", x: e.x - e.dir * 2, y: e.y - 10, dir: -e.dir });
                        }
                        else if (e.kind === "turret") {
                            spawnBullet(state, { x: mx, y: my, vx: e.dir * 215, vy: 0, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.6, radius: 2 });
                            emit(state, { type: "vfx", key: "muzzle_smg", x: mx, y: my, flip: e.dir < 0 });
                            emit(state, { type: "shell", x: e.x, y: e.y - 12, dir: -e.dir });
                        }
                        else if (e.kind === "shotgun") {
                            for (let k = -1; k <= 1; k++) {
                                spawnBullet(state, { x: mx, y: my, vx: e.dir * 175, vy: k * 28, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 0.75, radius: 2 });
                            }
                            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: e.dir < 0 });
                            emit(state, { type: "shell", x: e.x - e.dir * 2, y: e.y - 10, dir: -e.dir });
                        }
                        else if (e.kind === "rocket") {
                            spawnBullet(state, { x: mx, y: my, vx: e.dir * 165, vy: 0, dmg: 2, fromPlayer: false, kind: "enemy_rocket", life: 2.0, radius: 3 });
                            emit(state, { type: "sfx", name: "rpg", x: e.x });
                        }
                    }
                }
            }
            else if (e.kind !== "turret") {
                if (Math.abs(e.x - e.patrolOrigin) > 36)
                    e.dir = e.x > e.patrolOrigin ? -1 : 1;
                e.vx = e.dir * e.speed * 0.45;
            }
            if (e.kind !== "turret") {
                e.vy = Math.min(320, e.vy + 700 * dt);
                moveAndCollide(state, e, dt, false);
                const ft = getTile(state, Math.floor(e.x / TILE), Math.floor((e.y - 2) / TILE));
                if (ft === T_SPIKE || ft === T_LAVA)
                    hurtEnemy(state, e, 5, null, 0, 0);
            }
            e.anim += dt * (Math.abs(e.vx) > 8 ? 8 : 2.5);
        }
        // --- Update Boss (10 Unique Bosses: Gravity + Wall Smash + Multi-Skills + Contact Damage) ---
        if (state.boss && state.boss.alive) {
            const b = state.boss;
            if (b.hurtTimer > 0)
                b.hurtTimer = Math.max(0, b.hurtTimer - dt);
            if (b.telegraph > 0)
                b.telegraph = Math.max(0, b.telegraph - dt);
            if ((b.dashTimer || 0) > 0)
                b.dashTimer = Math.max(0, (b.dashTimer || 0) - dt);
            if ((b.aimTimer || 0) > 0)
                b.aimTimer = Math.max(0, (b.aimTimer || 0) - dt);
            b.anim += dt * 7;
            const nearPlayer = state.players.find((p) => p.alive && p.x > 86 * TILE);
            if (nearPlayer && !b.active) {
                b.active = true;
                emit(state, { type: "banner", text: `🚨 BOSS 出现：${b.name}！`, color: "#ff5c40" });
                emit(state, { type: "sfx", name: "boss_alert", x: b.x });
            }
            const speedMul = b.phase === 2 ? 1.38 : 1.0;
            // Ground bosses obey real gravity & solid tile terrain — never float over bombed craters!
            if (b.type === "gunship" || (b.type === "overlord_boss" && (b.dashTimer || 0) > 0.15)) {
                if (b.active) {
                    b.x += b.vx * speedMul * dt;
                    if (b.x <= b.arenaMinX) {
                        b.x = b.arenaMinX;
                        b.vx = Math.abs(b.vx);
                    }
                    if (b.x >= b.arenaMaxX) {
                        b.x = b.arenaMaxX;
                        b.vx = -Math.abs(b.vx);
                    }
                    const hv = b.hoverY || (state.rows - 14) * TILE;
                    b.y = hv + Math.sin(state.time * 2.1) * 20;
                }
            }
            else {
                const prevVy = b.vy || 0;
                b.vy = Math.min(370, prevVy + 740 * dt);
                const hw = b.w / 2;
                const footHw = Math.max(10, Math.round(b.w * 0.36));
                if (b.active && b.vx !== 0) {
                    const vxMove = (b.dashTimer || 0) > 0 ? b.vx * 1.45 : b.vx * speedMul;
                    b.x += vxMove * dt;
                    const topTy = Math.floor((b.y - b.h + 4) / TILE);
                    const botTy = Math.floor((b.y - 4) / TILE);
                    const edgeTx = vxMove > 0 ? Math.floor((b.x + hw) / TILE) : Math.floor((b.x - hw) / TILE);
                    let blocked = false;
                    for (let ty = topTy; ty <= botTy; ty++) {
                        const t = getTile(state, edgeTx, ty);
                        if (!isSolidTile(t))
                            continue;
                        if (t === T_DIRT || t === T_WOOD || (b.type === "juggernaut_boss" && (b.dashTimer || 0) > 0 && t === T_STONE)) {
                            damageTile(state, edgeTx, ty, 3, false);
                        }
                        if (isSolidTile(getTile(state, edgeTx, ty))) {
                            blocked = true;
                        }
                    }
                    if (blocked) {
                        b.x = vxMove > 0 ? (edgeTx * TILE - hw - 0.05) : ((edgeTx + 1) * TILE + hw + 0.05);
                        b.vx = vxMove > 0 ? -Math.abs(b.vx) : Math.abs(b.vx);
                    }
                    if (b.x <= b.arenaMinX) {
                        b.x = b.arenaMinX;
                        b.vx = Math.abs(b.vx);
                    }
                    if (b.x >= b.arenaMaxX) {
                        b.x = b.arenaMaxX;
                        b.vx = -Math.abs(b.vx);
                    }
                }
                b.y += b.vy * dt;
                const lTx = Math.floor((b.x - footHw) / TILE);
                const rTx = Math.floor((b.x + footHw) / TILE);
                const by = Math.floor(b.y / TILE);
                let landed = false;
                for (let tx = lTx; tx <= rTx; tx++) {
                    const t = getTile(state, tx, by);
                    if (isSolidTile(t)) {
                        b.y = by * TILE;
                        b.vy = 0;
                        landed = true;
                        break;
                    }
                    if (t === T_WOOD_BRIDGE) {
                        damageTile(state, tx, by, 4, false);
                    }
                }
                const maxY = (state.rows - 2) * TILE;
                if (b.y > maxY) {
                    b.y = maxY;
                    b.vy = 0;
                    landed = true;
                }
                if (landed && prevVy > 110) {
                    emit(state, { type: "sfx", name: "boulder_land", x: b.x });
                    emit(state, { type: "debris", x: b.x, y: b.y, kind: "stone", count: 8 });
                    emit(state, { type: "shake", amount: 0.34 });
                    if (b.type === "commando_boss" || b.type === "ninja_boss" || b.type === "juggernaut_boss" || b.type === "overlord_boss") {
                        emit(state, { type: "vfx", key: "ground_slam", x: b.x, y: b.y, flip: false });
                    }
                }
            }
            if (b.active) {
                const target = state.players.find((p) => p.alive) || null;
                if (target && (b.dashTimer || 0) <= 0)
                    b.dir = target.x < b.x ? -1 : 1;
                // Fire sniper lock-on shot right when aimTimer crosses 0
                if (b.type === "sniper_boss" && (b.aimTimer || 0) > 0 && target) {
                    if ((b.aimTimer || 0) > 0.16) {
                        b.aimX = target.x;
                        b.aimY = target.y - 8;
                    }
                    if ((b.aimTimer || 0) - dt <= 0) {
                        const tx = b.aimX || target.x;
                        const ty = b.aimY || (target.y - 8);
                        const ang = Math.atan2(ty - (b.y - 22), tx - b.x);
                        spawnBullet(state, { x: b.x + b.dir * 12, y: b.y - 22, vx: Math.cos(ang) * 430, vy: Math.sin(ang) * 430, dmg: 2, fromPlayer: false, kind: "sniper_round", life: 1.4, radius: 3 });
                        emit(state, { type: "vfx", key: "muzzle_shotgun", x: b.x + b.dir * 14, y: b.y - 22, flip: b.dir < 0 });
                        emit(state, { type: "sfx", name: "shotgun", x: b.x });
                        emit(state, { type: "shake", amount: 0.35 });
                    }
                }
                // Boss Contact Collision Damage + Knockback against overlapping players
                for (const p of state.players) {
                    if (!p.alive || p.invuln > 0 || p.dashTimer > 0)
                        continue;
                    if (rectsOverlap(p.x - p.w / 2, p.y - p.h, p.w, p.h, b.x - b.w * 0.44, b.y - b.h + 2, b.w * 0.88, b.h - 2)) {
                        const kdir = p.x >= b.x ? 1 : -1;
                        const cdmg = ((b.dashTimer || 0) > 0 || b.type === "juggernaut_boss" || b.type === "overlord_boss") ? 2 : 1;
                        hurtPlayer(state, p, cdmg, kdir);
                        p.vx = kdir * 168;
                        p.vy = -148;
                        emit(state, { type: "vfx", key: "cartoon_pow", x: (p.x + b.x) / 2, y: p.y - 8, flip: false });
                    }
                }
                // Rich Boss Skill State Machine (alternating per skillStep)
                b.attackTimer -= dt * speedMul;
                if (b.attackTimer <= 0.4 && b.attackTimer > 0)
                    b.telegraph = 0.4;
                if (b.attackTimer <= 0) {
                    const stepIdx = ((b.skillStep || 0) + 1) % 3;
                    b.skillStep = stepIdx;
                    const baseX = b.x + b.dir * 14;
                    const baseY = b.y - b.h * 0.52;
                    if (b.type === "tank") {
                        b.attackTimer = 2.0;
                        spawnBullet(state, { x: b.x + b.dir * 26, y: b.y - 26, vx: b.dir * 195, vy: -90, dmg: 2, gravity: 210, fromPlayer: false, kind: "boss_shell", life: 2.2, radius: 4 });
                        emit(state, { type: "sfx", name: "rpg", x: b.x });
                        emit(state, { type: "shake", amount: 0.35 });
                    }
                    else if (b.type === "mech") {
                        b.attackTimer = 1.55;
                        if (stepIdx !== 2) {
                            for (let k = -1; k <= 1; k++) {
                                spawnBullet(state, { x: b.x + b.dir * 22, y: b.y - 30, vx: b.dir * 205, vy: k * 24, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.8, radius: 3 });
                            }
                            emit(state, { type: "vfx", key: "muzzle_smg", x: b.x + b.dir * 24, y: b.y - 30, flip: b.dir < 0 });
                        }
                        else {
                            spawnBullet(state, { x: b.x + b.dir * 14, y: b.y - 44, vx: b.dir * 155, vy: -145, dmg: 2, gravity: 240, fromPlayer: false, kind: "boss_shell", life: 2.4, radius: 4 });
                            emit(state, { type: "sfx", name: "rpg", x: b.x });
                        }
                    }
                    else if (b.type === "gunship") {
                        b.attackTimer = 1.25;
                        spawnBullet(state, { x: b.x + b.dir * 16, y: b.y - 4, vx: b.dir * 140, vy: 155, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.6, radius: 3 });
                        spawnBullet(state, { x: b.x, y: b.y - 2, vx: (rngNext(state) - 0.5) * 30, vy: 60, dmg: 2, gravity: 260, fromPlayer: false, kind: "boss_shell", life: 2.2, radius: 4 });
                        emit(state, { type: "vfx", key: "muzzle_smg", x: b.x + b.dir * 18, y: b.y - 6, flip: b.dir < 0 });
                    }
                    else if (b.type === "commando_boss") {
                        b.attackTimer = 1.45;
                        if (stepIdx === 0) {
                            for (let k = -2; k <= 2; k++) {
                                spawnBullet(state, { x: baseX, y: baseY, vx: b.dir * 210, vy: k * 24, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.0, radius: 2 });
                            }
                            emit(state, { type: "vfx", key: "muzzle_shotgun", x: baseX, y: baseY, flip: b.dir < 0 });
                            emit(state, { type: "sfx", name: "shotgun", x: b.x });
                        }
                        else if (stepIdx === 1) {
                            state.grenades.push({ id: state.nextId++, kind: "grenade", x: baseX, y: baseY - 6, vx: b.dir * 145, vy: -185, fuse: 1.15, ownerId: null, sticky: false });
                            emit(state, { type: "sfx", name: "throw", x: b.x });
                        }
                        else {
                            b.vy = -245;
                            b.vx = b.dir * 125;
                            b.dashTimer = 0.45;
                        }
                    }
                    else if (b.type === "pyro_boss") {
                        b.attackTimer = 1.35;
                        if (stepIdx === 0) {
                            for (let k = -2; k <= 2; k++) {
                                spawnBullet(state, { x: baseX, y: baseY, vx: b.dir * (160 + rngNext(state) * 35), vy: k * 26, dmg: 1, fromPlayer: false, kind: "flame", life: 0.65, radius: 4 });
                            }
                            emit(state, { type: "vfx", key: "flamethrower", x: baseX + b.dir * 12, y: baseY, flip: b.dir < 0 });
                            emit(state, { type: "sfx", name: "flame", x: b.x });
                        }
                        else if (stepIdx === 1) {
                            state.grenades.push({ id: state.nextId++, kind: "molotov", x: baseX, y: baseY - 4, vx: b.dir * 155, vy: -170, fuse: 1.1, ownerId: null, sticky: false });
                            state.grenades.push({ id: state.nextId++, kind: "molotov", x: baseX, y: baseY - 4, vx: b.dir * 105, vy: -200, fuse: 1.25, ownerId: null, sticky: false });
                        }
                        else {
                            b.vx = b.dir * 185;
                            b.dashTimer = 0.55;
                            state.firePools.push({ x: b.x, y: b.y - 2, life: 3.0, radius: 24, ownerId: null });
                        }
                    }
                    else if (b.type === "agent_boss") {
                        b.attackTimer = 1.25;
                        if (stepIdx === 0 && target) {
                            emit(state, { type: "vfx", key: "warp_flash", x: b.x, y: b.y, flip: false });
                            const side = target.x > 105 * TILE ? -1 : 1;
                            b.x = clamp(target.x + side * 86, b.arenaMinX, b.arenaMaxX);
                            b.y = target.y;
                            b.vy = 0;
                            emit(state, { type: "vfx", key: "warp_flash", x: b.x, y: b.y, flip: false });
                        }
                        else if (stepIdx === 1) {
                            for (let k = -1; k <= 2; k++) {
                                spawnBullet(state, { x: baseX, y: baseY, vx: b.dir * 265, vy: (k - 0.5) * 20, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.4, radius: 2 });
                            }
                            emit(state, { type: "vfx", key: "muzzle_pistol", x: baseX, y: baseY, flip: b.dir < 0 });
                        }
                        else {
                            b.vx = b.dir * 215;
                            b.dashTimer = 0.42;
                            emit(state, { type: "vfx", key: "emp_blast", x: b.x, y: b.y - 16, flip: false });
                        }
                    }
                    else if (b.type === "sniper_boss") {
                        b.attackTimer = 1.75;
                        if (stepIdx === 0) {
                            b.aimTimer = 0.65;
                            b.vx = 0;
                            if (target) {
                                b.aimX = target.x;
                                b.aimY = target.y - 8;
                            }
                        }
                        else if (stepIdx === 1) {
                            b.vy = -255;
                            b.vx = -b.dir * 120;
                            state.props.push({ id: state.nextId++, type: "mine", x: b.x, y: b.y, vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1 });
                        }
                        else {
                            b.aimTimer = 0.55;
                            if (target) {
                                b.aimX = target.x;
                                b.aimY = target.y - 8;
                            }
                        }
                    }
                    else if (b.type === "ninja_boss") {
                        b.attackTimer = 1.15;
                        if (stepIdx === 0) {
                            for (let k = -2; k <= 2; k++) {
                                spawnBullet(state, { x: baseX, y: baseY, vx: b.dir * 235, vy: k * 34, dmg: 1, fromPlayer: false, kind: "shuriken", life: 1.5, radius: 3 });
                            }
                            emit(state, { type: "sfx", name: "slash", x: b.x });
                        }
                        else if (stepIdx === 1) {
                            b.vx = b.dir * 255;
                            b.dashTimer = 0.36;
                            emit(state, { type: "vfx", key: "sword_slash", x: baseX, y: baseY, flip: b.dir < 0 });
                            emit(state, { type: "sfx", name: "slash", x: b.x });
                        }
                        else {
                            b.vy = -275;
                            b.vx = b.dir * 140;
                        }
                    }
                    else if (b.type === "juggernaut_boss") {
                        b.attackTimer = 1.45;
                        if (stepIdx === 0) {
                            b.vx = b.dir * 190;
                            b.dashTimer = 0.65;
                            emit(state, { type: "shake", amount: 0.42 });
                            emit(state, { type: "sfx", name: "boss_alert", x: b.x });
                        }
                        else if (stepIdx === 1) {
                            spawnBullet(state, { x: baseX, y: baseY, vx: b.dir * 220, vy: -30, dmg: 2, gravity: 110, fromPlayer: false, kind: "sawblade", life: 1.8, radius: 4 });
                            spawnBullet(state, { x: baseX, y: baseY - 8, vx: b.dir * 190, vy: -95, dmg: 2, gravity: 140, fromPlayer: false, kind: "sawblade", life: 1.8, radius: 4 });
                            emit(state, { type: "sfx", name: "slash", x: b.x });
                        }
                        else {
                            b.vy = -225;
                            b.vx = b.dir * 110;
                        }
                    }
                    else if (b.type === "overlord_boss") {
                        b.attackTimer = b.phase === 2 ? 1.05 : 1.3;
                        if (stepIdx === 0) {
                            for (let k = -2; k <= 2; k++) {
                                spawnBullet(state, { x: baseX, y: baseY, vx: b.dir * 215, vy: k * 32, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.7, radius: 3 });
                            }
                            emit(state, { type: "vfx", key: "emp_blast", x: baseX, y: baseY, flip: false });
                        }
                        else if (stepIdx === 1) {
                            b.dashTimer = 1.0;
                            b.hoverY = (state.rows - 13) * TILE;
                            for (let k = -1; k <= 1; k++) {
                                spawnBullet(state, { x: b.x + k * 14, y: b.y - 6, vx: b.dir * 130 + k * 45, vy: -80, dmg: 2, gravity: 240, fromPlayer: false, kind: "boss_shell", life: 2.2, radius: 4 });
                            }
                            emit(state, { type: "sfx", name: "rpg", x: b.x });
                        }
                        else if (target) {
                            emit(state, { type: "vfx", key: "warp_flash", x: b.x, y: b.y, flip: false });
                            b.x = clamp(target.x + (target.x > 105 * TILE ? -84 : 84), b.arenaMinX, b.arenaMaxX);
                            b.y = target.y;
                            b.vy = -120;
                            emit(state, { type: "vfx", key: "ground_slam", x: b.x, y: b.y, flip: false });
                            emit(state, { type: "shake", amount: 0.45 });
                        }
                    }
                }
                b.spawnTimer -= dt;
                if (b.spawnTimer <= 0 && state.enemies.filter((e) => e.alive).length < 5) {
                    b.spawnTimer = b.phase === 2 ? 7.5 : 10.5;
                    const sx = b.arenaMinX + 20 + rngNext(state) * 160;
                    state.enemies.push({
                        id: state.nextId++,
                        kind: rngNext(state) > 0.5 ? "rifle" : "kamikaze",
                        x: sx, y: (state.rows - 10) * TILE, vx: 0, vy: 0, w: 12, h: 15, dir: -1,
                        hp: 2, maxHp: 2, alive: true, alert: true, alertTimer: 0.5,
                        fireTimer: 1.0, telegraph: 0, speed: 54, baseFireCd: 1.5,
                        burnTimer: 0, hurtTimer: 0, patrolOrigin: sx, anim: 0,
                    });
                }
            }
        }
        // --- Smart Shared Camera ---
        const alive = state.players.filter((p) => p.alive);
        if (alive.length > 0) {
            let sumX = 0, maxX = 0, sumY = 0;
            for (const p of alive) {
                sumX += p.x;
                sumY += p.y;
                if (p.x > maxX)
                    maxX = p.x;
            }
            const focusX = (sumX / alive.length) * 0.55 + maxX * 0.45 + 36;
            const focusY = sumY / alive.length - 28;
            const targetCamX = clamp(focusX - VIEW_W / 2, 0, state.cols * TILE - VIEW_W);
            const targetCamY = clamp(focusY - VIEW_H / 2, 0, state.rows * TILE - VIEW_H);
            state.camX += (targetCamX - state.camX) * Math.min(1, dt * 6.5);
            state.camY += (targetCamY - state.camY) * Math.min(1, dt * 5.0);
        }
    }
    function serializeFullState(state) {
        return {
            stageIndex: state.stageIndex,
            cols: state.cols,
            rows: state.rows,
            tiles: Array.from(state.tiles),
            tileHp: Array.from(state.tileHp),
            camX: Math.round(state.camX),
            camY: Math.round(state.camY),
            phase: state.phase,
            lives: state.lives,
            score: state.score,
            kills: state.kills,
            rescues: state.rescues,
            explosions: state.explosions,
            time: Number(state.time.toFixed(2)),
            spawnX: state.spawnX,
            spawnY: state.spawnY,
            activeCheckpoint: state.activeCheckpoint,
            evac: { ...state.evac },
            boss: state.boss ? { ...state.boss } : null,
            players: state.players.map((p) => ({
                slot: p.slot, userId: p.userId, name: p.name, color: p.color, heroId: p.heroId,
                x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
                vx: Math.round(p.vx), vy: Math.round(p.vy),
                dir: p.dir, onGround: p.onGround, onWall: p.onWall, wallClimbing: p.wallClimbing,
                hp: p.hp, maxHp: p.maxHp, alive: p.alive, invuln: Number(p.invuln.toFixed(2)),
                specialCharges: p.specialCharges, specialRefill: Number(p.specialRefill.toFixed(2)),
                meleeAnim: Number(p.meleeAnim.toFixed(2)), hurtTimer: Number(p.hurtTimer.toFixed(2)),
                kills: p.kills, rescues: p.rescues, deaths: p.deaths, anim: Number(p.anim.toFixed(2)),
            })),
            enemies: state.enemies.filter((e) => e.alive).map((e) => ({
                id: e.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), dir: e.dir,
                hp: e.hp, maxHp: e.maxHp, alert: e.alert, alertTimer: Number(e.alertTimer.toFixed(2)),
                telegraph: Number(e.telegraph.toFixed(2)), burnTimer: Number(e.burnTimer.toFixed(2)),
                hurtTimer: Number(e.hurtTimer.toFixed(2)), anim: Number(e.anim.toFixed(2)),
            })),
            props: state.props.filter((pr) => pr.alive).map((pr) => ({
                id: pr.id, type: pr.type, x: Math.round(pr.x), y: Math.round(pr.y),
                lit: pr.lit, ignited: pr.ignited, raised: pr.raised, hp: pr.hp,
            })),
            boulders: state.boulders.map((b) => ({
                id: b.id, x: Math.round(b.x), y: Math.round(b.y), rumble: Number(b.rumble.toFixed(2)),
            })),
            bullets: state.bullets.map((b) => ({
                id: b.id, x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy),
                kind: b.kind, fromPlayer: b.fromPlayer,
            })),
            grenades: state.grenades.map((g) => ({
                id: g.id, kind: g.kind, x: Math.round(g.x), y: Math.round(g.y), fuse: Number(g.fuse.toFixed(2)),
            })),
            firePools: state.firePools.map((f) => ({ x: Math.round(f.x), y: Math.round(f.y), radius: f.radius, life: Number(f.life.toFixed(1)), isSurface: !!f.isSurface })),
        };
    }
    function serializeDelta(state, drainEvents = true) {
        const tileChanges = [];
        for (const [idx, pair] of state.dirtyTiles.entries()) {
            tileChanges.push(idx, pair[0], pair[1]);
        }
        state.dirtyTiles.clear();
        const events = drainEvents ? state.events.splice(0, state.events.length) : [];
        return {
            t: state.tick,
            tm: Number(state.time.toFixed(2)),
            ph: state.phase,
            cx: Math.round(state.camX),
            cy: Math.round(state.camY),
            lv: state.lives,
            sc: state.score,
            kl: state.kills,
            rs: state.rescues,
            ex: state.explosions,
            cp: state.activeCheckpoint,
            ev: { a: state.evac.active, r: state.evac.arrived, y: Math.round(state.evac.currentY) },
            bs: state.boss ? {
                a: state.boss.alive, act: state.boss.active, x: Math.round(state.boss.x), y: Math.round(state.boss.y),
                dir: state.boss.dir, hp: state.boss.hp, mhp: state.boss.maxHp, h: Number(state.boss.hurtTimer.toFixed(2)),
                tl: Number(state.boss.telegraph.toFixed(2)), an: Number(state.boss.anim.toFixed(1)),
                dt: Number((state.boss.dashTimer || 0).toFixed(2)),
                at: Number((state.boss.aimTimer || 0).toFixed(2)),
                ax: state.boss.aimX !== undefined ? Math.round(state.boss.aimX) : undefined,
                ay: state.boss.aimY !== undefined ? Math.round(state.boss.aimY) : undefined,
            } : null,
            pl: state.players.map((p) => [
                p.slot, p.userId, p.name, p.heroId,
                Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10,
                Math.round(p.vx), Math.round(p.vy),
                p.dir, p.onGround ? 1 : 0, p.onWall,
                p.hp, p.alive ? 1 : 0, Number(p.invuln.toFixed(2)),
                p.specialCharges, Number(p.meleeAnim.toFixed(2)),
                Number(p.hurtTimer.toFixed(2)), p.kills, p.rescues, p.deaths,
                Number(p.anim.toFixed(1)), p.wallClimbing ? 1 : 0,
            ]),
            en: state.enemies.filter((e) => e.alive).map((e) => [
                e.id, e.kind, Math.round(e.x), Math.round(e.y), e.dir,
                e.hp, e.alert ? 1 : 0, Number(e.telegraph.toFixed(2)),
                Number(e.burnTimer.toFixed(1)), Number(e.hurtTimer.toFixed(2)),
                Number(e.anim.toFixed(1)),
            ]),
            pr: state.props.filter((pr) => pr.alive).map((pr) => [
                pr.id, pr.type, Math.round(pr.x), Math.round(pr.y),
                pr.lit ? 1 : 0, pr.raised ? 1 : 0, pr.hp,
            ]),
            bl: state.boulders.map((b) => [b.id, Math.round(b.x), Math.round(b.y), Number(b.rumble.toFixed(2))]),
            bu: state.bullets.map((b) => [
                Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy),
                b.kind, b.fromPlayer ? 1 : 0,
            ]),
            gr: state.grenades.map((g) => [
                g.kind, Math.round(g.x), Math.round(g.y), Number(g.fuse.toFixed(2)),
            ]),
            fp: state.firePools.map((f) => [Math.round(f.x), Math.round(f.y), f.radius]),
            tc: tileChanges,
            evts: events,
        };
    }
    return {
        TILE, VIEW_W, VIEW_H, TICK_DT, MAX_PLAYERS,
        T_EMPTY, T_DIRT, T_STONE, T_WOOD, T_STEEL, T_SCAFFOLD, T_LADDER, T_SPIKE, T_LAVA, T_HAZARD,
        T_WOOD_BRIDGE, T_BOULDER, T_BARREL,
        isSolidTile, isDestructibleTile, isSupportTile,
        HERO_ORDER, HEROES, PLAYER_COLORS, STAGE_META,
        createGameState, buildStage, addPlayer, removePlayer, setPlayerHero,
        step, explode, damageTile, getTile, setTile,
        serializeFullState, serializeDelta,
    };
});
