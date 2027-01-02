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
    const HERO_ORDER = ["rambone", "bazooker", "pyrobro", "falcon"];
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
    };
    const PLAYER_COLORS = ["#ff5252", "#3db4ff", "#49e07d", "#ffba3b"];
    const STAGE_META = [
        { id: "jungle", name: "丛林哨站", subtitle: "第一关 · 摧毁铁血战车", theme: "jungle", bossType: "tank" },
        { id: "canyon", name: "峡谷要塞", subtitle: "第二关 · 击破重装机甲", theme: "canyon", bossType: "mech" },
        { id: "citadel", name: "赤钢基地", subtitle: "第三关 · 决战黑鹰战舰", theme: "citadel", bossType: "gunship" },
        { id: "proving_ground", name: "爆破试验场", subtitle: "测试关 · 掩体爆破·5油桶·巨石坍塌", theme: "bunker", bossType: "tank" },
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
    // Handcrafted Stage Builders (112 cols x 22 rows = 1792 x 352 px)
    // -------------------------------------------------------------------------
    function buildStage(stageIndex) {
        const idx = clamp(stageIndex | 0, 0, STAGE_META.length - 1);
        const cols = 112;
        const rows = 22;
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
                rifle: { hp: 2, w: 12, h: 15, fireCd: 1.45, speed: 32 },
                shotgun: { hp: 4, w: 13, h: 15, fireCd: 1.75, speed: 24 },
                rocket: { hp: 4, w: 13, h: 15, fireCd: 2.35, speed: 20 },
                shield: { hp: 5, w: 14, h: 16, fireCd: 1.9, speed: 22 },
                kamikaze: { hp: 2, w: 12, h: 15, fireCd: 99, speed: 74 },
                turret: { hp: 6, w: 22, h: 16, fireCd: 1.15, speed: 0 },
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
                fireTimer: 0.6 + (nextId % 5) * 0.18,
                telegraph: 0,
                speed: stats.speed,
                baseFireCd: stats.fireCd,
                burnTimer: 0,
                hurtTimer: 0,
                patrolOrigin: tx * TILE + TILE / 2,
                anim: 0,
            }, extra || {}));
        };
        // Indestructible bottom bedrock + outer walls
        fillRect(g, 0, rows - 2, cols, 2, T_STEEL);
        fillRect(g, 0, 0, 1, rows, T_STEEL);
        fillRect(g, cols - 1, 0, 1, rows, T_STEEL);
        let spawnX = 3 * TILE;
        let spawnY = 16 * TILE;
        let boss = null;
        let evacX = (cols - 7) * TILE;
        let evacY = 12 * TILE;
        if (idx === 0) {
            // === Stage 1: Jungle Outpost ===
            fillRect(g, 1, 17, cols - 2, 3, T_DIRT);
            spawnX = 4 * TILE;
            spawnY = 16 * TILE - 8;
            // Opening hill + wooden crate barricade + barrel chain + boulder overhang
            fillRect(g, 10, 15, 5, 2, T_DIRT);
            fillRect(g, 15, 16, 2, 1, T_WOOD);
            addProp("barrel", 14, 14);
            addEnemy("rifle", 13, 14);
            addEnemy("rifle", 19, 16);
            addProp("crate", 17, 16);
            // Watchtower 1 with cage, wood bridge & boulder trap
            fillRect(g, 24, 12, 6, 1, T_WOOD_BRIDGE);
            fillRect(g, 24, 13, 1, 4, T_WOOD);
            fillRect(g, 29, 13, 1, 4, T_WOOD);
            fillRect(g, 21, 14, 3, 1, T_SCAFFOLD);
            fillRect(g, 28, 11, 1, 1, T_BOULDER);
            addProp("cage", 26, 11);
            addProp("barrel", 27, 16);
            addEnemy("rifle", 25, 11);
            addEnemy("shotgun", 28, 16);
            addProp("propane", 32, 16);
            // Destructible dirt arch + subterranean tunnel shortcut
            fillRect(g, 35, 11, 8, 6, T_DIRT);
            fillRect(g, 37, 14, 4, 3, T_EMPTY);
            addProp("barrel", 38, 16);
            addProp("barrel", 40, 10);
            addEnemy("rifle", 39, 10);
            addEnemy("kamikaze", 44, 16);
            fillRect(g, 34, 13, 2, 1, T_SCAFFOLD);
            addProp("flag", 46, 16, { cpIdx: 0 });
            checkpoints.push({ x: 46 * TILE + 8, y: 16 * TILE, raised: false });
            // Camp compound with bunkers, scaffolds & POW cages
            fillRect(g, 50, 14, 1, 3, T_WOOD);
            fillRect(g, 50, 13, 8, 1, T_STONE);
            fillRect(g, 57, 14, 1, 3, T_WOOD);
            addProp("barrel", 53, 16);
            addProp("propane", 55, 16);
            addEnemy("shotgun", 54, 16);
            addEnemy("rocket", 54, 12);
            addProp("cage", 52, 12);
            addProp("crate", 60, 16);
            // Ravine wood bridge over spikes
            fillRect(g, 62, 17, 9, 2, T_EMPTY);
            fillRect(g, 62, 19, 9, 1, T_SPIKE);
            fillRect(g, 62, 16, 9, 1, T_WOOD_BRIDGE);
            addProp("barrel", 66, 15);
            addEnemy("rifle", 65, 15);
            addEnemy("kamikaze", 69, 15);
            // Multi-tier jungle bunker
            fillRect(g, 73, 14, 7, 3, T_DIRT);
            fillRect(g, 74, 11, 5, 1, T_SCAFFOLD);
            addProp("cage", 76, 10);
            addEnemy("shield", 75, 13);
            addEnemy("turret", 78, 13);
            addProp("barrel", 79, 16);
            addProp("flag", 83, 16, { cpIdx: 1 });
            checkpoints.push({ x: 83 * TILE + 8, y: 16 * TILE, raised: false });
            addProp("crate", 85, 16);
            addProp("cage", 86, 16);
            // Boss Arena: Iron Tank!
            fillRect(g, 89, 17, 22, 3, T_STONE);
            fillRect(g, 92, 13, 4, 1, T_SCAFFOLD);
            fillRect(g, 100, 12, 4, 1, T_SCAFFOLD);
            fillRect(g, 96, 10, 4, 1, T_SCAFFOLD);
            fillRect(g, 90, 15, 2, 2, T_DIRT);
            addProp("barrel", 93, 16);
            addProp("barrel", 104, 16);
            addProp("propane", 98, 16);
            addEnemy("rifle", 94, 12);
            // Extraction landing pad
            fillRect(g, 105, 13, 6, 1, T_HAZARD);
            evacX = 107 * TILE + 8;
            evacY = 10 * TILE;
            boss = {
                id: nid(),
                type: "tank",
                name: "铁血战车",
                x: 103 * TILE,
                y: 17 * TILE,
                vx: -28,
                vy: 0,
                w: 50,
                h: 36,
                dir: -1,
                hp: 240,
                maxHp: 240,
                alive: true,
                active: false,
                phase: 1,
                attackTimer: 1.5,
                spawnTimer: 7.5,
                hurtTimer: 0,
                telegraph: 0,
                arenaMinX: 90 * TILE,
                arenaMaxX: 107 * TILE,
                anim: 0,
            };
        }
        else if (idx === 1) {
            // === Stage 2: Canyon Fortress ===
            fillRect(g, 1, 17, cols - 2, 3, T_DIRT);
            fillRect(g, 1, 18, cols - 2, 2, T_STONE);
            spawnX = 4 * TILE;
            spawnY = 16 * TILE - 8;
            // Step cliffs & minefield + overhead boulder
            fillRect(g, 9, 14, 7, 3, T_STONE);
            fillRect(g, 12, 11, 4, 1, T_WOOD_BRIDGE);
            fillRect(g, 14, 10, 1, 1, T_BOULDER);
            addProp("barrel", 11, 13);
            addProp("mine", 18, 16);
            addEnemy("rifle", 13, 13);
            addEnemy("shotgun", 19, 16);
            addProp("propane", 21, 16);
            // Dual-bridge canyon chasm
            fillRect(g, 24, 17, 13, 3, T_EMPTY);
            fillRect(g, 24, 19, 13, 1, T_SPIKE);
            fillRect(g, 24, 16, 13, 1, T_WOOD_BRIDGE);
            fillRect(g, 26, 12, 9, 1, T_SCAFFOLD);
            addProp("ladder", 25, 13);
            fillRect(g, 25, 13, 1, 3, T_LADDER);
            addProp("cage", 30, 11);
            addProp("barrel", 29, 15);
            addEnemy("rocket", 33, 11);
            addEnemy("kamikaze", 35, 15);
            addEnemy("turret", 38, 16);
            // Stone pillbox fortress
            fillRect(g, 41, 11, 10, 1, T_STONE);
            fillRect(g, 41, 12, 1, 5, T_STONE);
            fillRect(g, 50, 12, 1, 5, T_WOOD);
            fillRect(g, 44, 14, 4, 1, T_SCAFFOLD);
            addProp("barrel", 45, 16);
            addProp("propane", 48, 16);
            addEnemy("shield", 43, 16);
            addEnemy("shotgun", 46, 13);
            addEnemy("rifle", 46, 10);
            addProp("cage", 48, 10);
            addProp("flag", 53, 16, { cpIdx: 0 });
            checkpoints.push({ x: 53 * TILE + 8, y: 16 * TILE, raised: false });
            addProp("crate", 55, 16);
            // Explosive vertical canyon tower with boulder collapse
            fillRect(g, 58, 14, 9, 3, T_DIRT);
            fillRect(g, 59, 9, 7, 1, T_WOOD_BRIDGE);
            fillRect(g, 59, 10, 1, 4, T_WOOD);
            fillRect(g, 65, 10, 1, 4, T_WOOD);
            fillRect(g, 61, 8, 1, 1, T_BOULDER);
            addProp("barrel", 62, 13);
            addProp("barrel", 60, 8);
            addProp("mine", 68, 16);
            addProp("mine", 71, 16);
            addEnemy("rocket", 63, 8);
            addEnemy("shield", 61, 13);
            addEnemy("kamikaze", 73, 16);
            addProp("cage", 74, 16);
            // Mortar ridge & checkpoint 2
            fillRect(g, 76, 13, 6, 4, T_STONE);
            fillRect(g, 77, 10, 4, 1, T_SCAFFOLD);
            addEnemy("turret", 79, 12);
            addEnemy("rocket", 78, 9);
            addProp("barrel", 78, 16);
            addProp("flag", 84, 16, { cpIdx: 1 });
            checkpoints.push({ x: 84 * TILE + 8, y: 16 * TILE, raised: false });
            addProp("crate", 86, 16);
            addProp("cage", 86, 13);
            fillRect(g, 85, 14, 3, 1, T_SCAFFOLD);
            // Boss Arena: Heavy War Mech! (destructible temple stone floor + steel hazard pad at evac)
            fillRect(g, 89, 17, 22, 3, T_STONE);
            fillRect(g, 105, 17, 6, 1, T_HAZARD);
            fillRect(g, 91, 13, 4, 1, T_SCAFFOLD);
            fillRect(g, 98, 11, 5, 1, T_SCAFFOLD);
            fillRect(g, 105, 13, 4, 1, T_SCAFFOLD);
            addProp("barrel", 93, 16);
            addProp("propane", 101, 10);
            addProp("barrel", 106, 16);
            evacX = 107 * TILE + 8;
            evacY = 10 * TILE;
            boss = {
                id: nid(),
                type: "mech",
                name: "重装机甲",
                x: 103 * TILE,
                y: 17 * TILE,
                vx: -24,
                vy: 0,
                w: 44,
                h: 52,
                dir: -1,
                hp: 340,
                maxHp: 340,
                alive: true,
                active: false,
                phase: 1,
                attackTimer: 1.4,
                spawnTimer: 9.5,
                hurtTimer: 0,
                telegraph: 0,
                arenaMinX: 90 * TILE,
                arenaMaxX: 108 * TILE,
                anim: 0,
            };
        }
        else if (idx === 2) {
            // === Stage 3: Iron Citadel ===
            fillRect(g, 1, 17, cols - 2, 3, T_STONE);
            fillRect(g, 1, 17, 8, 1, T_HAZARD);
            spawnX = 4 * TILE;
            spawnY = 16 * TILE - 8;
            // Industrial gauntlet + lava pits + wood bridge
            fillRect(g, 12, 17, 6, 2, T_EMPTY);
            fillRect(g, 12, 19, 6, 1, T_LAVA);
            fillRect(g, 12, 15, 6, 1, T_WOOD_BRIDGE);
            addProp("barrel", 15, 14);
            addEnemy("shield", 19, 16);
            addEnemy("turret", 22, 16);
            addProp("propane", 24, 16);
            // Steel hangar deck
            fillRect(g, 26, 12, 11, 1, T_STEEL);
            fillRect(g, 26, 13, 1, 4, T_WOOD);
            fillRect(g, 36, 13, 1, 4, T_WOOD);
            fillRect(g, 29, 15, 5, 1, T_SCAFFOLD);
            addProp("cage", 31, 11);
            addEnemy("shotgun", 29, 16);
            addEnemy("rocket", 34, 11);
            addEnemy("kamikaze", 35, 16);
            addProp("barrel", 32, 16);
            addProp("mine", 39, 16);
            addProp("mine", 42, 16);
            // Double lava forge
            fillRect(g, 44, 17, 9, 2, T_EMPTY);
            fillRect(g, 44, 19, 9, 1, T_LAVA);
            fillRect(g, 45, 14, 3, 1, T_SCAFFOLD);
            fillRect(g, 49, 13, 3, 1, T_SCAFFOLD);
            addEnemy("rocket", 50, 12);
            addProp("flag", 54, 16, { cpIdx: 0 });
            checkpoints.push({ x: 54 * TILE + 8, y: 16 * TILE, raised: false });
            addProp("crate", 56, 16);
            addProp("cage", 56, 13);
            fillRect(g, 55, 14, 3, 1, T_SCAFFOLD);
            // Multi-story citadel tower (destructible mayhem + boulders!)
            fillRect(g, 60, 13, 12, 1, T_WOOD_BRIDGE);
            fillRect(g, 60, 9, 12, 1, T_STONE);
            fillRect(g, 60, 10, 1, 7, T_WOOD);
            fillRect(g, 71, 10, 1, 7, T_WOOD);
            fillRect(g, 65, 12, 2, 1, T_BOULDER);
            addProp("barrel", 64, 16);
            addProp("barrel", 67, 12);
            addProp("propane", 63, 8);
            addProp("cage", 68, 8);
            addEnemy("shield", 63, 16);
            addEnemy("shotgun", 66, 16);
            addEnemy("turret", 69, 12);
            addEnemy("rocket", 66, 8);
            addEnemy("kamikaze", 74, 16);
            addEnemy("kamikaze", 76, 16);
            // Final approach
            fillRect(g, 78, 17, 5, 2, T_EMPTY);
            fillRect(g, 78, 19, 5, 1, T_LAVA);
            fillRect(g, 78, 15, 5, 1, T_SCAFFOLD);
            addProp("flag", 84, 16, { cpIdx: 1 });
            checkpoints.push({ x: 84 * TILE + 8, y: 16 * TILE, raised: false });
            addProp("crate", 86, 16);
            addProp("cage", 86, 13);
            fillRect(g, 85, 14, 3, 1, T_SCAFFOLD);
            // Boss Arena: Blackhawk Gunship!
            fillRect(g, 89, 17, 22, 3, T_STEEL);
            fillRect(g, 89, 17, 22, 1, T_HAZARD);
            fillRect(g, 92, 13, 4, 1, T_SCAFFOLD);
            fillRect(g, 98, 11, 5, 1, T_SCAFFOLD);
            fillRect(g, 104, 13, 4, 1, T_SCAFFOLD);
            addProp("barrel", 92, 16);
            addProp("barrel", 107, 16);
            addProp("propane", 100, 16);
            addEnemy("rifle", 94, 12);
            evacX = 107 * TILE + 8;
            evacY = 10 * TILE;
            boss = {
                id: nid(),
                type: "gunship",
                name: "黑鹰战舰",
                x: 103 * TILE,
                y: 8 * TILE,
                vx: -36,
                vy: 0,
                w: 76,
                h: 34,
                dir: -1,
                hp: 420,
                maxHp: 420,
                alive: true,
                active: false,
                phase: 1,
                attackTimer: 1.3,
                spawnTimer: 10,
                hurtTimer: 0,
                telegraph: 0,
                arenaMinX: 91 * TILE,
                arenaMaxX: 106 * TILE,
                hoverY: 7.5 * TILE,
                anim: 0,
            };
        }
        else {
            // === Stage 4: Proving Ground (Platforms + Underground Bunker + 5 Chain Barrels + Boulders) ===
            fillRect(g, 1, 15, cols - 2, 5, T_DIRT);
            fillRect(g, 1, 19, cols - 2, 1, T_STONE);
            spawnX = 4 * TILE;
            spawnY = 14 * TILE - 8;
            // 1. Spawn pad (steel footing)
            fillRect(g, 2, 15, 6, 1, T_STEEL);
            addProp("crate", 6, 14);
            // 2. Underground Bunker directly beneath destructible DIRT/STONE ceiling (tx=10..26)
            // Hollow out bunker chamber inside dirt (ty=16..18)
            fillRect(g, 10, 16, 16, 3, T_EMPTY);
            // Steel load-bearing outer walls of bunker (indestructible pillars)
            fillRect(g, 9, 15, 1, 5, T_STEEL);
            fillRect(g, 26, 15, 1, 5, T_STEEL);
            // Destructible ceiling above bunker: dirt (HP=1) + stone patches (HP=3) + wood hatch
            fillRect(g, 10, 15, 16, 1, T_DIRT);
            fillRect(g, 12, 15, 3, 1, T_STONE);
            fillRect(g, 18, 15, 2, 1, T_WOOD);
            fillRect(g, 22, 15, 3, 1, T_STONE);
            // Bunker underground ladder & exit tunnel on right
            fillRect(g, 25, 15, 1, 4, T_LADDER);
            fillRect(g, 26, 17, 1, 2, T_WOOD); // Breakable side door out of bunker
            // Bunker garrison + POW cage
            addEnemy("rifle", 14, 18);
            addEnemy("shield", 19, 18);
            addEnemy("shotgun", 23, 18);
            addProp("cage", 16, 18);
            addProp("crate", 21, 18);
            // 3. Elevated platform & WOOD_BRIDGE holding BOULDERS above bunker & 5-barrel chain!
            // 5 chain barrels spaced 3 tiles (48px) apart so blast radius (42+10) triggers wave chain!
            addProp("barrel", 11, 14);
            addProp("barrel", 14, 14);
            addProp("barrel", 17, 14);
            addProp("barrel", 20, 14);
            addProp("barrel", 23, 14);
            // Elevated wood bridges & stone platforms above
            fillRect(g, 10, 10, 4, 1, T_SCAFFOLD);
            fillRect(g, 14, 10, 10, 1, T_WOOD_BRIDGE);
            fillRect(g, 15, 9, 1, 1, T_BOULDER);
            fillRect(g, 18, 9, 1, 1, T_BOULDER);
            fillRect(g, 21, 9, 1, 1, T_BOULDER);
            // Lower wood-bridge boulder positioned within Barrel #5 blast arc so chain triggers collapse too!
            fillRect(g, 22, 12, 2, 1, T_WOOD_BRIDGE);
            fillRect(g, 22, 11, 1, 1, T_BOULDER);
            addEnemy("rifle", 16, 9);
            addEnemy("rifle", 23, 9);
            fillRect(g, 24, 10, 4, 1, T_STONE);
            addProp("cage", 25, 9);
            // 4. Wall-climb / Wall-jump Vertical Pit Challenge (tx=30..36)
            fillRect(g, 29, 11, 2, 4, T_STEEL);
            fillRect(g, 30, 15, 6, 4, T_EMPTY); // Deep crater pit
            fillRect(g, 30, 19, 6, 1, T_DIRT);
            fillRect(g, 36, 10, 2, 9, T_STEEL); // Vertical steel wall to climb/wall-jump out!
            addProp("crate", 32, 18);
            addProp("flag", 39, 14, { cpIdx: 0 });
            checkpoints.push({ x: 39 * TILE + 8, y: 14 * TILE, raised: false });
            // 5. Multi-tier Boulder & Wood Bridge Assault Zone (tx=42..86)
            fillRect(g, 43, 10, 12, 1, T_WOOD_BRIDGE);
            fillRect(g, 45, 9, 1, 1, T_BOULDER);
            fillRect(g, 49, 9, 1, 1, T_BOULDER);
            fillRect(g, 52, 9, 1, 1, T_BOULDER);
            addProp("barrel", 47, 14);
            addProp("barrel", 50, 14);
            addEnemy("shotgun", 46, 14);
            addEnemy("rocket", 53, 14);
            addEnemy("turret", 57, 14);
            addProp("propane", 59, 14);
            // Second Underground Ammo Bunker (tx=62..78)
            fillRect(g, 62, 16, 16, 3, T_EMPTY);
            fillRect(g, 61, 15, 1, 5, T_STONE);
            fillRect(g, 78, 15, 1, 5, T_STONE);
            fillRect(g, 62, 15, 16, 1, T_DIRT);
            fillRect(g, 67, 15, 4, 1, T_WOOD_BRIDGE);
            fillRect(g, 68, 14, 1, 1, T_BOULDER);
            addProp("barrel", 64, 14);
            addProp("barrel", 71, 18);
            addProp("barrel", 74, 18);
            addEnemy("shield", 65, 18);
            addEnemy("kamikaze", 69, 18);
            addEnemy("rocket", 76, 18);
            addProp("cage", 72, 18);
            addProp("flag", 82, 14, { cpIdx: 1 });
            checkpoints.push({ x: 82 * TILE + 8, y: 14 * TILE, raised: false });
            addProp("crate", 84, 14);
            // 6. Test Boss Arena
            fillRect(g, 88, 15, 23, 5, T_STONE);
            fillRect(g, 92, 11, 5, 1, T_WOOD_BRIDGE);
            fillRect(g, 94, 10, 1, 1, T_BOULDER);
            fillRect(g, 100, 10, 5, 1, T_WOOD_BRIDGE);
            fillRect(g, 102, 9, 1, 1, T_BOULDER);
            addProp("barrel", 91, 14);
            addProp("barrel", 94, 14);
            addProp("propane", 98, 14);
            addProp("barrel", 104, 14);
            addEnemy("rifle", 94, 10);
            fillRect(g, 105, 11, 6, 1, T_HAZARD);
            evacX = 107 * TILE + 8;
            evacY = 8 * TILE;
            boss = {
                id: nid(),
                type: "tank",
                name: "试验型重装战车",
                x: 103 * TILE,
                y: 15 * TILE,
                vx: -28,
                vy: 0,
                w: 50,
                h: 36,
                dir: -1,
                hp: 200,
                maxHp: 200,
                alive: true,
                active: false,
                phase: 1,
                attackTimer: 1.5,
                spawnTimer: 8.5,
                hurtTimer: 0,
                telegraph: 0,
                arenaMinX: 90 * TILE,
                arenaMaxX: 107 * TILE,
                anim: 0,
            };
        }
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
            evac: { active: false, x: evacX, y: evacY, targetY: (idx === 3 ? 11.5 : 13.5) * TILE, currentY: -40, arrived: false },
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
            camY: 60,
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
        const reach = p.heroId === "pyrobro" ? 26 : 22;
        const bx = p.dir > 0 ? p.x : p.x - reach;
        const by = p.y - 17;
        emit(state, { type: "vfx", key: "sword_slash", x: p.x + p.dir * 12, y: p.y - 8, flip: p.dir < 0 });
        emit(state, { type: "sfx", name: "slash", x: p.x });
        const tx = Math.floor((p.x + p.dir * 14) / TILE);
        const ty1 = Math.floor((p.y - 4) / TILE);
        const ty2 = Math.floor((p.y - 12) / TILE);
        const tyFoot = Math.floor((p.y + 2) / TILE);
        const cx = Math.floor(p.x / TILE);
        damageTile(state, tx, ty1, p.heroId === "bazooker" ? 2 : 1, false);
        damageTile(state, tx, ty2, p.heroId === "bazooker" ? 2 : 1, false);
        if (getTile(state, cx, tyFoot) === T_WOOD_BRIDGE) {
            damageTile(state, cx, tyFoot, 2, false);
        }
        checkUnsupportedBoulders(state);
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            if (rectsOverlap(bx, by, reach, 18, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                hurtEnemy(state, e, p.heroId === "bazooker" ? 4 : 3, p, p.dir, 170);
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
            if (!b.fromPlayer && rectsOverlap(bx - 4, by - 2, reach + 8, 22, b.x - 4, b.y - 4, 8, 8)) {
                b.fromPlayer = true;
                b.ownerId = p.userId;
                b.vx = -b.vx * 1.3;
                b.vy = -b.vy * 0.5;
                b.dmg = 3;
                emit(state, { type: "vfx", key: "hit_spark", x: b.x, y: b.y, flip: false });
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
                // Authentic Broforce Extraction Cutscene: chopper climbs away with heroes on ladder + celebration blasts
                if (state.victoryTimer >= 0.25 && state.victoryTimer <= 2.65) {
                    state.evac.currentY -= 86 * dt;
                    state.evac.x += 54 * dt;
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
                // Staggered celebration explosions erupting across base below while chopper ascends
                if (state.victoryTimer > 0.15 && state.victoryTimer < 2.2) {
                    const prevBeat = Math.floor(prevVic / 0.26);
                    const nextBeat = Math.floor(state.victoryTimer / 0.26);
                    if (nextBeat > prevBeat) {
                        const ex = Math.max(85 * TILE, Math.min((state.cols - 4) * TILE, state.evac.x - 20 + (rngNext(state) - 0.5) * 140));
                        const ey = state.evac.y + 42 + (rngNext(state) - 0.5) * 44;
                        emit(state, { type: "explode_fx", x: ex, y: ey, radius: 42, count: 16 });
                        emit(state, { type: "sparks", x: ex, y: ey, count: 12, dirX: 0 });
                        emit(state, { type: "sfx", name: nextBeat % 2 === 0 ? "big_boom" : "boom", x: ex });
                        emit(state, { type: "shake", amount: 0.26 });
                    }
                }
                // Keep camera softly trailing climbing extraction chopper
                const targetCamX = clamp(state.evac.x - VIEW_W * 0.55, 0, state.cols * TILE - VIEW_W);
                const targetCamY = clamp(state.evac.currentY - VIEW_H * 0.36, 0, state.rows * TILE - VIEW_H);
                state.camX += (targetCamX - state.camX) * Math.min(1, dt * 4.5);
                state.camY += (targetCamY - state.camY) * Math.min(1, dt * 4.5);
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
            // Ladder check
            const centerTx = Math.floor(p.x / TILE);
            const centerTy = Math.floor((p.y - 6) / TILE);
            const onLadTile = getTile(state, centerTx, centerTy) === T_LADDER;
            p.onLadder = onLadTile && (inp.up || inp.down);
            // Coyote Time = 0.1s & Jump Buffer = 0.1s
            if (p.onGround)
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
            // Jump / Wall-jump
            if (p.jumpBuf > 0) {
                if (p.coyote > 0) {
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
            // Variable jump cut
            if (!inp.jump && !p.wallClimbing && p.vy < -100) {
                p.vy *= 0.72;
            }
            // Gravity / Wall climb / Wall slide / Ladder
            if (p.onLadder) {
                p.vy = inp.up ? -90 : (inp.down ? 95 : 0);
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
                if (b.kind === "rocket" || b.kind === "enemy_rocket" || b.kind === "boss_shell") {
                    explode(state, b.x, b.y, b.kind === "boss_shell" ? 30 : 32, b.kind === "rocket" ? 7 : 2, b.fromPlayer ? b.ownerId : null, false);
                }
                else if (b.kind === "flame") {
                    if (tile === T_WOOD || tile === T_WOOD_BRIDGE) {
                        damageTile(state, tx, ty, 1, false);
                        checkUnsupportedBoulders(state);
                    }
                    else if (tile === T_DIRT && getTile(state, tx, ty - 1) === T_EMPTY) {
                        igniteSurfaceFire(state, tx, ty, b.ownerId, 2.5);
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
                    if (b.x >= e.x - e.w / 2 - b.radius && b.x <= e.x + e.w / 2 + b.radius && b.y >= e.y - e.h - b.radius && b.y <= e.y + b.radius) {
                        if (b.kind === "rocket") {
                            explode(state, b.x, b.y, 32, 7, b.ownerId, false);
                            consumed = true;
                            break;
                        }
                        if (e.kind === "shield" && b.kind !== "flame" && b.kind !== "kunai" && (e.dir < 0 ? b.vx > 0 : b.vx < 0)) {
                            emit(state, { type: "vfx", key: "hit_spark", x: b.x, y: b.y, flip: b.vx > 0 });
                            emit(state, { type: "sparks", x: b.x, y: b.y, count: 5, dirX: b.vx > 0 ? -1 : 1 });
                            emit(state, { type: "sfx", name: "ricochet", x: b.x });
                            consumed = true;
                            break;
                        }
                        if (b.kind === "flame")
                            e.burnTimer = 2.4;
                        hurtEnemy(state, e, b.dmg, owner, b.vx >= 0 ? 1 : -1, b.kind === "pellet" ? 130 : 50);
                        if (!b.pierce) {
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
                        if (b.kind === "rocket")
                            explode(state, b.x, b.y, 32, 8, b.ownerId, false);
                        else
                            hurtBoss(state, b.dmg, owner);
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
                            hurtPlayer(state, p, 1, b.vx >= 0 ? 1 : -1);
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
        // --- Update Boss ---
        if (state.boss && state.boss.alive) {
            const b = state.boss;
            if (b.hurtTimer > 0)
                b.hurtTimer = Math.max(0, b.hurtTimer - dt);
            if (b.telegraph > 0)
                b.telegraph = Math.max(0, b.telegraph - dt);
            b.anim += dt * 7;
            const nearPlayer = state.players.find((p) => p.alive && p.x > 82 * TILE);
            if (nearPlayer && !b.active) {
                b.active = true;
                emit(state, { type: "banner", text: `🚨 BOSS 出现：${b.name}！`, color: "#ff5c40" });
                emit(state, { type: "sfx", name: "boss_alert", x: b.x });
            }
            const speedMul = b.phase === 2 ? 1.38 : 1.0;
            // Ground bosses (tank, mech) obey real gravity & solid tile terrain — never float over bombed craters!
            if (b.type === "gunship") {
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
                    b.y = (b.hoverY || 7.5 * TILE) + Math.sin(state.time * 2.1) * 20;
                }
            }
            else {
                const prevVy = b.vy || 0;
                b.vy = Math.min(360, prevVy + 740 * dt);
                const hw = b.w / 2;
                const footHw = Math.max(10, Math.round(b.w * 0.36));
                if (b.active && b.vx !== 0) {
                    const vxMove = b.vx * speedMul;
                    b.x += vxMove * dt;
                    const topTy = Math.floor((b.y - b.h + 4) / TILE);
                    const botTy = Math.floor((b.y - 4) / TILE);
                    const edgeTx = vxMove > 0 ? Math.floor((b.x + hw) / TILE) : Math.floor((b.x - hw) / TILE);
                    let blocked = false;
                    for (let ty = topTy; ty <= botTy; ty++) {
                        const t = getTile(state, edgeTx, ty);
                        if (!isSolidTile(t))
                            continue;
                        if (t === T_DIRT || t === T_WOOD) {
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
                    emit(state, { type: "shake", amount: 0.32 });
                }
            }
            if (b.active) {
                const target = state.players.find((p) => p.alive) || null;
                if (target)
                    b.dir = target.x < b.x ? -1 : 1;
                b.attackTimer -= dt * speedMul;
                if (b.attackTimer <= 0.4 && b.attackTimer > 0)
                    b.telegraph = 0.4;
                if (b.attackTimer <= 0) {
                    if (b.type === "tank") {
                        b.attackTimer = 2.0;
                        spawnBullet(state, { x: b.x + b.dir * 26, y: b.y - 26, vx: b.dir * 195, vy: -90, dmg: 2, gravity: 210, fromPlayer: false, kind: "boss_shell", life: 2.2, radius: 4 });
                        emit(state, { type: "sfx", name: "rpg", x: b.x });
                        emit(state, { type: "shake", amount: 0.35 });
                    }
                    else if (b.type === "mech") {
                        b.attackTimer = 1.55;
                        if (Math.floor(state.time) % 2 === 0) {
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
                    else {
                        b.attackTimer = 1.25;
                        spawnBullet(state, { x: b.x + b.dir * 16, y: b.y - 4, vx: b.dir * 140, vy: 155, dmg: 1, fromPlayer: false, kind: "enemy_bullet", life: 1.6, radius: 3 });
                        spawnBullet(state, { x: b.x, y: b.y - 2, vx: (rngNext(state) - 0.5) * 30, vy: 60, dmg: 2, gravity: 260, fromPlayer: false, kind: "boss_shell", life: 2.2, radius: 4 });
                        emit(state, { type: "vfx", key: "muzzle_smg", x: b.x + b.dir * 18, y: b.y - 6, flip: b.dir < 0 });
                    }
                }
                b.spawnTimer -= dt;
                if (b.spawnTimer <= 0 && state.enemies.filter((e) => e.alive).length < 5) {
                    b.spawnTimer = b.phase === 2 ? 7.5 : 10.5;
                    const sx = b.arenaMinX + 20 + rngNext(state) * 140;
                    state.enemies.push({
                        id: state.nextId++,
                        kind: rngNext(state) > 0.5 ? "rifle" : "kamikaze",
                        x: sx, y: 12 * TILE, vx: 0, vy: 0, w: 12, h: 15, dir: -1,
                        hp: 2, maxHp: 2, alive: true, alert: true, alertTimer: 0.5,
                        fireTimer: 1.0, telegraph: 0, speed: 52, baseFireCd: 1.5,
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
