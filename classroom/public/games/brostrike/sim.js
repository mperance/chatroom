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
    function loadDep(nodePath, globalKey) {
        if (typeof module === "object" && module.exports && typeof require === "function") {
            return require(nodePath);
        }
        const g = (typeof globalThis !== "undefined" ? globalThis : {});
        return (rootObj[globalKey] || g[globalKey]);
    }
    const rootObj = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : {});
    const TUNING = loadDep("./tuning", "BroStrikeTuning");
    const STATUS = loadDep("./statusEffects", "BroStrikeStatusEffects");
    const PROJ_EXT = loadDep("./projectileExt", "BroStrikeProjectileExt");
    const IMPULSE = loadDep("./impulsePhysics", "BroStrikeImpulsePhysics");
    const GRAPPLE = loadDep("./grapplePhysics", "BroStrikeGrapple");
    const HIJACK = loadDep("./inputHijack", "BroStrikeInputHijack");
    const LOCKER = loadDep("./targetLocker", "BroStrikeTargetLocker");
    const TILE = TUNING.physics.tileSize;
    const HALF = TILE / 2;
    const VIEW_W = 480;
    const VIEW_H = 270;
    const TICK_DT = 1 / 60;
    const MAX_PLAYERS = 4;
    // Tile types (10x10 destructible voxel grid: 1 tile height = 1/2 character height)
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
    const ramboTune = TUNING.heroes.rambone;
    const bazTune = TUNING.heroes.bazooker;
    const pyroTune = TUNING.heroes.pyrobro;
    const falconTune = TUNING.heroes.falcon;
    const govTune = TUNING.heroes.governator;
    const roboTune = TUNING.heroes.robocop;
    const wickTune = TUNING.heroes.wickbro;
    const indyTune = TUNING.heroes.indiana;
    const judgeTune = TUNING.heroes.judge;
    const HEROES = {
        rambone: {
            id: "rambone",
            name: "蓝波",
            title: "重机枪突击",
            weapon: "M60重机枪",
            specialName: "破片手雷",
            meleeName: "军刀突刺",
            color: "#ff5a4e",
            maxHp: 3,
            speed: ramboTune.speed,
            jumpVel: ramboTune.jumpVel,
            fireCd: ramboTune.fireCd,
            specialCd: ramboTune.specialCd,
            maxSpecial: ramboTune.maxSpecial,
            meleeCd: ramboTune.meleeCd,
            allowWhileWallClimbing: true,
            desc: "M60渐散重机枪压制 + 可捏雷破片手雷×6 + 瞬杀军刀",
        },
        bazooker: {
            id: "bazooker",
            name: "爆破王",
            title: "火箭爆破手",
            weapon: "RPG火箭筒",
            specialName: "火箭齐射",
            meleeName: "野蛮抓摔",
            color: "#ffd145",
            maxHp: 3,
            speed: bazTune.speed,
            jumpVel: bazTune.jumpVel,
            fireCd: bazTune.fireCd,
            specialCd: bazTune.specialCd,
            maxSpecial: bazTune.maxSpecial,
            meleeCd: bazTune.meleeCd,
            allowWhileWallClimbing: true,
            desc: "加速RPG破墙重炮 + 火箭齐射×3 + 野蛮抓摔抛投",
        },
        pyrobro: {
            id: "pyrobro",
            name: "烈焰狂",
            title: "喷火清道夫",
            weapon: "烈焰喷射器",
            specialName: "凝固汽油弹",
            meleeName: "铁拳重击",
            color: "#ff8c2b",
            maxHp: 3,
            speed: pyroTune.speed,
            jumpVel: pyroTune.jumpVel,
            fireCd: pyroTune.fireCd,
            specialCd: pyroTune.specialCd,
            maxSpecial: pyroTune.maxSpecial,
            meleeCd: pyroTune.meleeCd,
            allowWhileWallClimbing: true,
            desc: "扇形烈焰焚烧恐惧敌兵 + 5格蔓延凝固汽油弹 + 超远铁拳投掷",
        },
        falcon: {
            id: "falcon",
            name: "苍鹰",
            title: "近战突击手",
            weapon: "战术霰弹枪",
            specialName: "战术空袭",
            meleeName: "枪托重击",
            color: "#38dfff",
            maxHp: 3,
            speed: falconTune.speed,
            jumpVel: falconTune.jumpVel,
            fireCd: falconTune.fireCd,
            specialCd: falconTune.specialCd,
            maxSpecial: falconTune.maxSpecial,
            meleeCd: falconTune.meleeCd,
            allowWhileWallClimbing: true,
            desc: "7发22°破障散弹轰飞敌兵 + 红烟信号弹呼叫4枚空袭导弹 + 枪托眩晕打断",
        },
        neobro: {
            id: "neobro",
            name: "尼奥",
            title: "救世主矩阵",
            weapon: "格斗与子弹护盾",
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
            allowWhileWallClimbing: true,
            desc: "双枪齐射 + 子弹时间震波反弹全弹幕",
        },
        governator: {
            id: "governator",
            name: "州长",
            title: "T-800终结者",
            weapon: "M134加特林",
            specialName: "T-800金属变身",
            meleeName: "机械重拳",
            color: "#ff4757",
            maxHp: 4,
            speed: govTune.speed,
            jumpVel: govTune.jumpVel,
            fireCd: govTune.fireCd,
            specialCd: govTune.specialCd,
            maxSpecial: govTune.maxSpecial,
            meleeCd: govTune.meleeCd,
            allowWhileWallClimbing: false,
            desc: "0.15s预热20发/秒后坐力滞空加特林 + 6秒T-800无敌骨架×1 + 秒杀击飞重拳",
        },
        robocop: {
            id: "robocop",
            name: "机械战警",
            title: "底特律铁警",
            weapon: "自动九三连发",
            specialName: "多目标锁定",
            meleeName: "机械臂冲击",
            color: "#70a1ff",
            maxHp: 4,
            speed: roboTune.speed,
            jumpVel: roboTune.jumpVel,
            fireCd: roboTune.fireCd,
            specialCd: roboTune.specialCd,
            maxSpecial: roboTune.maxSpecial,
            meleeCd: roboTune.meleeCd,
            allowWhileWallClimbing: false,
            desc: "短按三连发/长按蓄力15发穿甲弹幕 + 扫描锁定5敌追踪点杀×3 + 重甲克星机械拳",
        },
        wickbro: {
            id: "wickbro",
            name: "疾速杀神",
            title: "夜魔刺客",
            weapon: "莫桑比克穿甲",
            specialName: "枪斗术突进",
            meleeName: "铅笔/CQC处决",
            color: "#eccc68",
            maxHp: 3,
            speed: wickTune.speed,
            jumpVel: wickTune.jumpVel,
            fireCd: wickTune.fireCd,
            specialCd: wickTune.specialCd,
            maxSpecial: wickTune.maxSpecial,
            meleeCd: wickTune.meleeCd,
            allowWhileWallClimbing: false,
            desc: "哒哒砰3连爆头穿甲(40ms顿帧) + 无敌翻滚自动甩枪补射×4 + 前摇反杀CQC",
        },
        indiana: {
            id: "indiana",
            name: "夺宝奇兵",
            title: "遗迹冒险家",
            weapon: "探险长鞭",
            specialName: "重型左轮",
            meleeName: "十字镐",
            color: "#ffa502",
            maxHp: 3,
            speed: indyTune.speed,
            jumpVel: indyTune.jumpVel,
            fireCd: indyTune.fireCd,
            specialCd: indyTune.specialCd,
            maxSpecial: indyTune.maxSpecial,
            meleeCd: indyTune.meleeCd,
            allowWhileWallClimbing: { primary: false, special: true, melee: false, fireAwayFromWall: true },
            desc: "8格恐惧贯穿长鞭+空中钩墙摆荡 + 17格扒墙重型左轮×6 + 挖穿脚底十字镐",
        },
        judge: {
            id: "judge",
            name: "特警判官",
            title: "重装执法者",
            weapon: "立法者追踪枪",
            specialName: "遥控导弹",
            meleeName: "高压电击棒",
            color: "#ffd32a",
            maxHp: 4,
            speed: judgeTune.speed,
            jumpVel: judgeTune.jumpVel,
            fireCd: judgeTune.holdFireCd,
            specialCd: judgeTune.specialCd,
            maxSpecial: judgeTune.maxSpecial,
            meleeCd: judgeTune.meleeCd,
            allowWhileWallClimbing: false,
            desc: "锥形追踪+2次硬墙跳弹手枪 + 6秒360°遥控高爆导弹×3 + 4次/秒麻痹电击棒",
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
                x: tx * TILE + HALF,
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
        if (state.tiles[idx] !== val && state.tileChip)
            state.tileChip.delete(idx);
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
    // Handcrafted 10-Stage Campaign Builders (192 cols x 48 rows = 1920 x 480 px)
    // 10x10 voxel grid (1 voxel = 1/2 character height), tall 5-6 story fortresses
    // -------------------------------------------------------------------------
    function buildStage(stageIndex) {
        const idx = clamp(stageIndex | 0, 0, STAGE_META.length - 1);
        const cols = 192;
        const rows = 48;
        const groundY = 42;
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
                x: tx * TILE + HALF,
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
                rifle: { hp: 2 + Math.floor(idx / 4), w: 9, h: 18, fireCd: Math.max(1.05, 1.45 - idx * 0.04), speed: 34 },
                shotgun: { hp: 4 + Math.floor(idx / 4), w: 10, h: 18, fireCd: 1.65, speed: 26 },
                rocket: { hp: 4 + Math.floor(idx / 3), w: 10, h: 18, fireCd: 2.25, speed: 22 },
                shield: { hp: 5 + Math.floor(idx / 3), w: 10, h: 18, fireCd: 1.85, speed: 24 },
                kamikaze: { hp: 2, w: 9, h: 18, fireCd: 99, speed: 78 },
                turret: { hp: 6 + Math.floor(idx / 3), w: 18, h: 14, fireCd: 1.1, speed: 0 },
            }[kind];
            enemies.push(Object.assign({
                id: nid(),
                kind,
                x: tx * TILE + HALF,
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
                fearTimer: 0,
                stunTimer: 0,
                hurtTimer: 0,
                status: STATUS.createEmptyStatus(),
                launched: null,
                patrolOrigin: tx * TILE + HALF,
                anim: 0,
            }, extra || {}));
        };
        // Indestructible bottom bedrock (rows 46..47) + outer world walls
        fillRect(g, 0, rows - 2, cols, 2, T_STEEL);
        fillRect(g, 0, 0, 1, rows, T_STEEL);
        fillRect(g, cols - 1, 0, 1, rows, T_STEEL);
        // Tall Multi-Story Tower Builder (each story 4 voxels = 40px high -> 30px doorway/room clearance for 18px heroes!)
        const addTower = (tx0, baseY, w, stories, wallT, floorT, ladderSide = "right", garrison = ["rifle", "shotgun", "rocket"]) => {
            const storyH = 4;
            const topY = Math.max(4, baseY - stories * storyH);
            const lx = ladderSide === "left" ? tx0 + 1 : (ladderSide === "center" ? tx0 + Math.floor(w / 2) : tx0 + w - 2);
            for (let s = 0; s < stories; s++) {
                const fy = baseY - (s + 1) * storyH;
                const interiorY = baseY - s * storyH - 1;
                // Side pillars (leave ground-level doorway open 3 tiles tall on s === 0)
                if (s > 0) {
                    fillRect(g, tx0, fy + 1, 1, storyH - 1, wallT);
                    fillRect(g, tx0 + w - 1, fy + 1, 1, storyH - 1, wallT);
                }
                else {
                    fillRect(g, tx0, fy + 1, 1, 1, wallT);
                    fillRect(g, tx0 + w - 1, fy + 1, 1, 1, wallT);
                }
                const slab = s === stories - 1 ? floorT : ((s % 2 === 0) ? T_WOOD_BRIDGE : floorT);
                fillRect(g, tx0, fy, w, 1, slab);
                // Enemies & barrels inside floors
                const ek = garrison[(s + idx) % garrison.length];
                addEnemy(ek, tx0 + 3 + ((s * 3) % Math.max(2, w - 6)), interiorY);
                if (s % 2 === 0)
                    addProp("barrel", tx0 + Math.max(3, Math.floor(w / 2) - 1), interiorY);
                if (s === stories - 1) {
                    addEnemy(idx >= 4 ? "rocket" : "rifle", tx0 + 3, fy - 1);
                    addProp("cage", tx0 + Math.max(4, Math.floor(w / 2)), fy - 1);
                    if (w >= 9) {
                        const bx = ladderSide === "left" ? tx0 + 5 : tx0 + 2;
                        fillRect(g, bx, fy, 2, 1, T_WOOD_BRIDGE);
                        fillRect(g, bx, fy - 1, 1, 1, T_BOULDER);
                    }
                }
            }
            // Full-height ladder climbing cleanly to rooftop topY
            for (let ly = topY; ly < baseY; ly++) {
                const cur = getTile({ cols, rows, tiles: g.tiles }, lx, ly);
                if (cur === T_EMPTY || cur === T_WOOD_BRIDGE || cur === T_SCAFFOLD || cur === floorT) {
                    fillRect(g, lx, ly, 1, 1, T_LADDER);
                }
            }
        };
        const addSkyBridge = (tx0, w, by, hazard) => {
            fillRect(g, tx0, groundY, w, 4, T_EMPTY);
            fillRect(g, tx0, groundY + 3, w, 1, hazard);
            fillRect(g, tx0, by, w, 1, T_WOOD_BRIDGE);
            fillRect(g, tx0 + 2, by - 5, Math.max(5, w - 4), 1, T_SCAFFOLD);
            addProp("barrel", tx0 + Math.floor(w / 2), by - 1);
            addEnemy(idx >= 5 ? "rocket" : "rifle", tx0 + Math.floor(w / 2) - 2, by - 6);
        };
        let spawnX = 6 * TILE;
        let spawnY = groundY * TILE;
        const evacX = 184 * TILE + HALF;
        const evacY = (groundY - 11) * TILE;
        const themeFloor = [
            T_DIRT, T_DIRT, T_STONE, T_DIRT, T_STONE,
            T_STONE, T_STONE, T_STONE, T_STEEL, T_STONE,
        ][idx];
        const themeWall = [
            T_WOOD, T_STONE, T_WOOD, T_DIRT, T_STONE,
            T_STONE, T_WOOD, T_STONE, T_STEEL, T_STONE,
        ][idx];
        // Base continuous ground (rows 42..45, thickness = 40px)
        fillRect(g, 1, groundY, cols - 2, 4, themeFloor);
        if (themeFloor === T_DIRT)
            fillRect(g, 1, groundY + 3, cols - 2, 1, T_STONE);
        if (idx === 3) {
            // === Stage 4: Subterranean Proving Bunker + 5-Story Watchtower + 5 Chain Barrels + Boulders ===
            fillRect(g, 2, groundY, 10, 1, T_STEEL);
            addProp("crate", 9, groundY - 1);
            // Underground Bunker Chamber beneath destructible ceiling (tx=15..41, open ty=43..45 = 30px tall)
            fillRect(g, 15, groundY + 1, 26, 3, T_EMPTY);
            fillRect(g, 14, groundY, 1, 4, T_STEEL);
            fillRect(g, 41, groundY, 1, 4, T_STEEL);
            fillRect(g, 15, groundY, 26, 1, T_DIRT);
            fillRect(g, 19, groundY, 4, 1, T_STONE);
            fillRect(g, 28, groundY, 3, 1, T_WOOD);
            fillRect(g, 35, groundY, 4, 1, T_STONE);
            fillRect(g, 40, groundY, 1, 4, T_LADDER);
            fillRect(g, 41, groundY + 1, 1, 3, T_WOOD);
            addEnemy("rifle", 21, groundY + 3);
            addEnemy("shield", 29, groundY + 3);
            addEnemy("shotgun", 36, groundY + 3);
            addProp("cage", 25, groundY + 3);
            addProp("crate", 33, groundY + 3);
            // 5 wave-chain barrels spaced 4 tiles apart (tx=17,21,25,29,33 -> 40px spacing < 42px blast radius)
            for (const bx of [17, 21, 25, 29, 33])
                addProp("barrel", bx, groundY - 1);
            fillRect(g, 16, groundY - 6, 5, 1, T_SCAFFOLD);
            fillRect(g, 21, groundY - 6, 16, 1, T_WOOD_BRIDGE);
            fillRect(g, 25, groundY - 7, 1, 1, T_BOULDER);
            fillRect(g, 29, groundY - 7, 1, 1, T_BOULDER);
            fillRect(g, 33, groundY - 7, 1, 1, T_BOULDER);
            fillRect(g, 34, groundY - 4, 3, 1, T_WOOD_BRIDGE);
            fillRect(g, 35, groundY - 5, 1, 1, T_BOULDER);
            addTower(20, groundY - 6, 16, 5, T_WOOD, T_STONE, "left", ["rifle", "shotgun", "rocket"]);
            // Wall-Climb / Wall-Jump Shaft Pit (tx=47..54, climbable 7-tile steel wall)
            fillRect(g, 45, groundY - 5, 2, 5, T_STEEL);
            fillRect(g, 47, groundY, 8, 4, T_EMPTY);
            fillRect(g, 47, groundY + 3, 8, 1, T_DIRT);
            fillRect(g, 55, groundY - 7, 2, 11, T_STEEL);
            addProp("crate", 50, groundY + 2);
            addProp("flag", 61, groundY - 1, { cpIdx: 0 });
            checkpoints.push({ x: 61 * TILE + HALF, y: groundY * TILE, raised: false });
            // Towering 6-Story Armory & Second Underground Bunker
            addTower(67, groundY, 17, 6, T_STONE, T_STONE, "right", ["shotgun", "shield", "rocket", "turret"]);
            addProp("propane", 86, groundY - 1);
            fillRect(g, 92, groundY + 1, 26, 3, T_EMPTY);
            fillRect(g, 90, groundY, 2, 4, T_STONE);
            fillRect(g, 118, groundY, 2, 4, T_STONE);
            fillRect(g, 92, groundY, 26, 1, T_DIRT);
            fillRect(g, 100, groundY, 6, 1, T_WOOD_BRIDGE);
            fillRect(g, 104, groundY - 1, 1, 1, T_BOULDER);
            addTower(96, groundY, 16, 6, T_WOOD, T_STONE, "left", ["rifle", "kamikaze", "rocket"]);
            addProp("barrel", 95, groundY - 1);
            addProp("barrel", 107, groundY + 3);
            addProp("barrel", 112, groundY + 3);
            addEnemy("shield", 98, groundY + 3);
            addEnemy("rocket", 115, groundY + 3);
            addProp("cage", 110, groundY + 3);
            addProp("flag", 126, groundY - 1, { cpIdx: 1 });
            checkpoints.push({ x: 126 * TILE + HALF, y: groundY * TILE, raised: false });
            addTower(132, groundY, 14, 5, T_STONE, T_WOOD_BRIDGE, "right", ["turret", "shotgun"]);
        }
        else {
            // === Tall Dynamic Multi-Story Fortress Architecture for Stages 1..3, 5..10 ===
            const extraFloor = idx >= 4 ? 1 : 0; // Up to 6-7 stories high at 10px voxel resolution!
            // Zone 1 (tx = 16..54): Outpost Gatehouse + Tall Watchtower (5-6 stories)
            fillRect(g, 14, groundY - 2, 3, 2, themeWall);
            addProp("barrel", 16, groundY - 3);
            addEnemy("rifle", 19, groundY - 1);
            addTower(23, groundY, 16, 5 + extraFloor, themeWall, themeFloor, "right", ["rifle", "shotgun", "kamikaze"]);
            addProp("propane", 41, groundY - 1);
            addProp("mine", 44, groundY - 1);
            addEnemy("turret", 48, groundY - 1);
            // Zone 2 (tx = 52..92): Deep Hazard Chasm + Sky-Bridge + Towering Skyscraper/Citadel (6-7 stories)
            const hazard = idx >= 6 ? T_LAVA : T_SPIKE;
            addSkyBridge(53, 14, groundY - 1, hazard);
            addProp("flag", 70, groundY - 1, { cpIdx: 0 });
            checkpoints.push({ x: 70 * TILE + HALF, y: groundY * TILE, raised: false });
            addProp("crate", 74, groundY - 1);
            addTower(78, groundY, 17, 6 + extraFloor, themeFloor, T_STONE, "left", ["shield", "shotgun", "rocket", "rifle"]);
            addProp("barrel", 81, groundY - 1);
            addProp("barrel", 86, groundY - 1);
            // Zone 3 (tx = 98..148): Subterranean Vault OR Elevated Twin Towers + Checkpoint 2
            if (idx % 2 === 1) {
                fillRect(g, 100, groundY + 1, 22, 3, T_EMPTY);
                fillRect(g, 99, groundY, 1, 4, T_STEEL);
                fillRect(g, 122, groundY, 1, 4, T_STEEL);
                fillRect(g, 100, groundY, 22, 1, T_DIRT);
                fillRect(g, 108, groundY, 6, 1, T_WOOD_BRIDGE);
                fillRect(g, 121, groundY, 1, 4, T_LADDER);
                addEnemy("shotgun", 105, groundY + 3);
                addEnemy("rocket", 114, groundY + 3);
                addProp("barrel", 109, groundY + 3);
                addProp("cage", 117, groundY + 3);
            }
            else {
                addSkyBridge(94, 8, groundY - 1, hazard);
            }
            addTower(102, groundY, 16, 6 + extraFloor, themeWall, themeFloor, "center", ["rocket", "shield", "turret", "shotgun"]);
            addTower(124, groundY, 16, 5 + extraFloor, themeFloor, T_STONE, "right", ["kamikaze", "shotgun", "rocket"]);
            addProp("barrel", 127, groundY - 1);
            addProp("barrel", 132, groundY - 1);
            addProp("propane", 137, groundY - 1);
            addProp("flag", 144, groundY - 1, { cpIdx: 1 });
            checkpoints.push({ x: 144 * TILE + HALF, y: groundY * TILE, raised: false });
            addProp("crate", 147, groundY - 1);
            addProp("cage", 147, groundY - 6);
            fillRect(g, 145, groundY - 5, 5, 1, T_SCAFFOLD);
        }
        // === Boss Arena (tx = 152..190) with Multi-Tier Tall Tactical Catwalks & Rooftop Helipad ===
        fillRect(g, 152, groundY, 39, 4, idx >= 8 ? T_STEEL : T_STONE);
        if (idx === 8 || idx === 9)
            fillRect(g, 152, groundY, 39, 1, T_HAZARD);
        fillRect(g, 156, groundY - 6, 8, 1, T_SCAFFOLD);
        fillRect(g, 169, groundY - 12, 9, 1, T_SCAFFOLD);
        fillRect(g, 158, groundY - 18, 8, 1, T_WOOD_BRIDGE);
        fillRect(g, 171, groundY - 19, 1, 1, T_BOULDER);
        fillRect(g, 169, groundY - 18, 5, 1, T_WOOD_BRIDGE);
        // Tall Boss-arena flanking ladder for aerial dodges & high ground
        fillRect(g, 156, groundY - 18, 1, 18, T_LADDER);
        addProp("barrel", 155, groundY - 1);
        addProp("barrel", 166, groundY - 1);
        addProp("propane", 173, groundY - 13);
        addProp("barrel", 178, groundY - 1);
        // Extraction landing platform + access ladder from arena floor
        fillRect(g, 180, groundY - 6, 11, 1, T_HAZARD);
        fillRect(g, 180, groundY - 6, 1, 6, T_LADDER);
        const bossConfigs = {
            tank: { name: "铁血战车", w: 50, h: 36, hp: 240, vx: -30 },
            commando_boss: { name: "血狼上校", w: 11, h: 21, hp: 310, vx: -48 },
            pyro_boss: { name: "炼狱纵火狂", w: 12, h: 22, hp: 360, vx: -44 },
            mech: { name: "泰坦重装机甲", w: 44, h: 52, hp: 420, vx: -26 },
            agent_boss: { name: "矩阵特工长官", w: 11, h: 21, hp: 460, vx: -54 },
            sniper_boss: { name: "幽灵狙击手", w: 11, h: 21, hp: 480, vx: -38 },
            ninja_boss: { name: "绯红暗影忍者", w: 11, h: 21, hp: 520, vx: -62 },
            juggernaut_boss: { name: "链锯狂徒", w: 13, h: 23, hp: 600, vx: -40 },
            gunship: { name: "黑鹰重型炮舰", w: 76, h: 34, hp: 640, vx: -42, airborne: true },
            overlord_boss: { name: "赤钢大统领", w: 14, h: 24, hp: 780, vx: -50 },
        };
        const bType = STAGE_META[idx].bossType;
        const bCfg = bossConfigs[bType];
        const boss = {
            id: nid(),
            type: bType,
            name: bCfg.name,
            x: 174 * TILE,
            y: bCfg.airborne ? (groundY - 19) * TILE : groundY * TILE,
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
            arenaMinX: 153 * TILE,
            arenaMaxX: 186 * TILE,
            hoverY: bCfg.airborne ? (groundY - 18) * TILE : undefined,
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
            evac: { active: false, x: evacX, y: evacY, targetY: (groundY - 7) * TILE, currentY: -40, arrived: false },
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
            tileChip: new Map(),
            dirtyTiles: level.dirtyTiles,
            spawnX: level.spawnX,
            spawnY: level.spawnY,
            checkpoints: level.checkpoints,
            activeCheckpoint: -1,
            players: [],
            enemies: level.enemies,
            corpses: [],
            props: level.props,
            boulders: [],
            bullets: [],
            grenades: [],
            airstrikes: [],
            firePools: [],
            scorchedTiles: [],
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
            camY: level.rows * TILE - VIEW_H,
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
        const sy = state.activeCheckpoint >= 0 ? state.checkpoints[state.activeCheckpoint].y : state.spawnY;
        const p = {
            slot,
            userId: String(info.userId || `p${slot + 1}`),
            name: String(info.name || `突击手${slot + 1}`),
            color: PLAYER_COLORS[slot % PLAYER_COLORS.length],
            heroId,
            x: sx + (slot % 2) * 12,
            y: sy,
            vx: 0,
            vy: 0,
            w: 8,
            h: 18,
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
            burnTimer: 0,
            status: STATUS.createEmptyStatus(),
            recoilState: null,
            grapple: null,
            releaseMomentumTimer: 0,
            hijack: null,
            restoreInputGrace: 0,
            targetLocks: null,
            weaponBloom: 0,
            cookActive: false,
            cookElapsed: 0,
            salvoRemaining: 0,
            salvoTimer: 0,
            salvoIdx: 0,
            minigunSpin: 0,
            t800Timer: 0,
            auto9Charging: false,
            auto9ChargeTime: 0,
            auto9ChargeSfxTimer: 0,
            auto9BurstRemaining: 0,
            auto9BurstTimer: 0,
            auto9BurstMode: "tap",
            auto9BurstPower: 0,
            lockScanActive: false,
            lockScanElapsed: 0,
            lockScanTargets: [],
            lockSalvoQueue: [],
            lockSalvoTimer: 0,
            mozCount: 0,
            mozWindowTimer: 0,
            wickFollowupPending: false,
            wickTraceFx: [],
            whipFx: null,
            judgeTapTimer: 0,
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
            prevFire: false,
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
        p.grapple = null;
        p.hijack = null;
        p.targetLocks = null;
        p.recoilState = null;
        p.weaponBloom = 0;
        p.cookActive = false;
        p.cookElapsed = 0;
        p.salvoRemaining = 0;
        p.salvoTimer = 0;
        p.salvoIdx = 0;
        p.minigunSpin = 0;
        p.t800Timer = 0;
        p.auto9Charging = false;
        p.auto9ChargeTime = 0;
        p.auto9ChargeSfxTimer = 0;
        p.auto9BurstRemaining = 0;
        p.auto9BurstTimer = 0;
        p.lockScanActive = false;
        p.lockScanElapsed = 0;
        p.lockScanTargets = [];
        p.lockSalvoQueue = [];
        p.lockSalvoTimer = 0;
        p.mozCount = 0;
        p.mozWindowTimer = 0;
        p.wickFollowupPending = false;
        p.wickTraceFx = [];
        p.whipFx = null;
        p.judgeTapTimer = 0;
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
                        x: tx * TILE + HALF,
                        y: (ty + 1) * TILE,
                        vx: 0,
                        vy: 28,
                        w: TILE,
                        h: TILE,
                        rumble: 0.06,
                        crushedTiles: 0,
                        ownerId: null,
                        hitIds: [],
                    });
                    emit(state, { type: "debris", x: tx * TILE + HALF, y: (ty + 1) * TILE, kind: "stone", count: 4 });
                    emit(state, { type: "sfx", name: "boulder_rumble", x: tx * TILE + HALF });
                }
            }
        }
    }
    function damageTile(state, tx, ty, dmg, isExplosion) {
        const t = getTile(state, tx, ty);
        if (!isDestructibleTile(t))
            return false;
        const i = ty * state.cols + tx;
        const curHp = state.tileHp[i] || TILE_HP[t];
        let intDmg = dmg;
        if (dmg > 0 && dmg < 1) {
            if (!state.tileChip)
                state.tileChip = new Map();
            const totalChip = (state.tileChip.get(i) || 0) + dmg;
            intDmg = Math.floor(totalChip + 1e-6);
            const rem = totalChip - intDmg;
            if (intDmg <= 0) {
                state.tileChip.set(i, totalChip);
                if (!isExplosion) {
                    emit(state, {
                        type: t === T_STONE || t === T_BOULDER ? "sparks" : "debris",
                        x: tx * TILE + HALF,
                        y: ty * TILE + HALF,
                        kind: (t === T_WOOD || t === T_WOOD_BRIDGE) ? "wood" : "dirt",
                        count: 2,
                        dirX: 0,
                    });
                }
                return false;
            }
            if (rem > 1e-6)
                state.tileChip.set(i, rem);
            else
                state.tileChip.delete(i);
        }
        else if (state.tileChip) {
            state.tileChip.delete(i);
        }
        const nextHp = curHp - intDmg;
        if (nextHp <= 0) {
            if (state.tileChip)
                state.tileChip.delete(i);
            setTile(state, tx, ty, T_EMPTY, 0);
            const kind = (t === T_WOOD || t === T_WOOD_BRIDGE) ? "wood" : ((t === T_STONE || t === T_BOULDER) ? "stone" : "dirt");
            emit(state, {
                type: "debris",
                x: tx * TILE + HALF,
                y: ty * TILE + HALF,
                kind,
                count: isExplosion ? 4 : 5,
            });
            return true;
        }
        setTile(state, tx, ty, t, nextHp);
        if (!isExplosion && (t === T_STONE || t === T_BOULDER)) {
            emit(state, { type: "sparks", x: tx * TILE + HALF, y: ty * TILE + HALF, count: 3, dirX: 0 });
        }
        return false;
    }
    function igniteSurfaceFire(state, tx, ty, ownerId, life) {
        STATUS.igniteSurfaceFire(state, tx, ty, ownerId, life);
    }
    function craterJitter(state, tx, ty, cx, cy) {
        let h = (Math.imul(tx + 37, 73856093) ^ Math.imul(ty + 91, 19349663) ^ Math.imul(Math.round(cx) + 13, 83492791) ^ Math.round(cy) ^ state.seed) >>> 0;
        h ^= h >>> 16;
        h = Math.imul(h, 0x7feb352d) >>> 0;
        h ^= h >>> 15;
        h = Math.imul(h, 0x846ca68b) >>> 0;
        h ^= h >>> 16;
        return (h % 1000) / 1000;
    }
    function explode(state, cx, cy, radius, dmg, ownerId, isBig, opts) {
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
        emit(state, { type: "shake", amount: big ? 0.85 : (radius >= 30 ? 0.55 : 0.38) });
        // Hitstop: 30-50ms freeze on large explosions
        if (big)
            state.hitstop = Math.max(state.hitstop, 0.048);
        else if (radius >= 25)
            state.hitstop = Math.max(state.hitstop, 0.032);
        // 1. Traverse tile grid inside radius (with optional irregular jagged crater fringe) and damage destructible tiles
        const jagged = opts?.jaggedEdge || 0;
        const coreRatio = opts?.coreClearRatio || 0.62;
        const scanR = radius * (1 + jagged);
        const tx0 = Math.floor((cx - scanR) / TILE);
        const tx1 = Math.floor((cx + scanR) / TILE);
        const ty0 = Math.floor((cy - scanR) / TILE);
        const ty1 = Math.floor((cy + scanR) / TILE);
        const r2 = radius * radius;
        for (let ty = ty0; ty <= ty1; ty++) {
            for (let tx = tx0; tx <= tx1; tx++) {
                const tcX = tx * TILE + HALF;
                const tcY = ty * TILE + HALF;
                const d2 = (tcX - cx) * (tcX - cx) + (tcY - cy) * (tcY - cy);
                if (jagged > 0) {
                    const dist = Math.sqrt(d2);
                    if (dist > radius * coreRatio) {
                        const jVal = (craterJitter(state, tx, ty, cx, cy) * 2 - 1) * jagged;
                        if (dist > radius * (1 + jVal))
                            continue;
                    }
                }
                else if (d2 > r2) {
                    continue;
                }
                const tileDmg = d2 <= r2 * 0.55 ? 8 : Math.max(3, Math.ceil(dmg * 0.6));
                damageTile(state, tx, ty, tileDmg, true);
            }
        }
        // 2. Fire spread on adjacent surviving wood / wood_bridge / dirt / grass surfaces
        STATUS.spreadFromExplosion(state, cx, cy, radius, ownerId || null, {
            getTile,
            rngNext,
            emptyTile: T_EMPTY,
            woodTile: T_WOOD,
            woodBridgeTile: T_WOOD_BRIDGE,
            dirtTile: T_DIRT,
        });
        // Check if any BOULDER lost its support underneath
        checkUnsupportedBoulders(state);
        // 3. Radial knockback, damage & optional airborne cannonball launch on enemies
        const owner = ownerId ? state.players.find((p) => p.userId === ownerId) || null : null;
        const enemyScanRad = radius + (opts?.enemyExtraRadius ?? 12);
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            const dx = e.x - cx;
            const dy = (e.y - e.h / 2) - cy;
            const dist = Math.hypot(dx, dy);
            if (dist <= enemyScanRad) {
                const falloff = clamp(1 - (dist / (enemyScanRad + 16)) * 0.55, 0.25, 1);
                const kbDir = dx >= 0 ? 1 : -1;
                e.vy = Math.min(e.vy, -130 * falloff);
                const hitDmg = dist <= radius + 12 ? Math.max(1, Math.round(dmg * falloff)) : 1;
                hurtEnemy(state, e, hitDmg, owner, kbDir, 195 * falloff);
                if (opts?.launchEnemies && e.alive && e.kind !== "turret") {
                    IMPULSE.launchEnemy(state, e, kbDir * (opts.enemyLaunchSpeed || 245) * (0.65 + falloff * 0.45), (opts.enemyLaunchLiftVy || -165) * (0.7 + falloff * 0.4), { ownerId: ownerId || null, maxSmashTiles: opts.maxSmashTiles ?? 2 });
                }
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
        // 5. Chain-react props & radially fling BARREL + PROPANE outward!
        const bImpulse = opts?.barrelImpulse ?? TUNING.physics.barrelDefaultFlingVx;
        const bLift = opts?.barrelLiftVy ?? TUNING.physics.barrelDefaultFlingVy;
        const barrelScanRad = radius + (opts?.barrelExtraRadius ?? 12);
        for (const pr of state.props) {
            if (!pr.alive)
                continue;
            const dx = pr.x - cx;
            const dy = (pr.y - 8) - cy;
            const dist = Math.hypot(dx, dy);
            const maxCheck = pr.type === "barrel" ? barrelScanRad : radius + 12;
            if (dist <= maxCheck) {
                const force = clamp(1 - dist / (maxCheck + 16), 0.35, 1);
                const dirX = Math.abs(dx) < 2 ? (rngNext(state) > 0.5 ? 1 : -1) : (dx / (dist || 1));
                if (pr.type === "barrel") {
                    pr.vx = dirX * bImpulse * (0.75 + force * 0.55);
                    pr.vy = Math.min(pr.vy, bLift * (0.7 + force * 0.45));
                    pr.vrot = (pr.vx >= 0 ? 1 : -1) * (8 + rngNext(state) * 6);
                    if (!pr.lit) {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = opts?.barrelChainFuse ?? TUNING.status.burning.barrelIgniteFuse;
                        emit(state, { type: "sfx", name: "ignite", x: pr.x });
                        emit(state, { type: "sparks", x: pr.x, y: pr.y - 12, count: 4, dirX: pr.x >= cx ? 1 : -1 });
                    }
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
            if (!p.alive || (p.t800Timer || 0) > 0)
                continue;
            const dx = p.x - cx;
            const dy = (p.y - p.h / 2) - cy;
            const dist = Math.hypot(dx, dy);
            if (dist <= radius + 12) {
                const force = clamp(1 - dist / (radius + 16), 0.18, 1);
                p.vx += (dx >= 0 ? 1 : -1) * 160 * force;
                p.vy = Math.min(p.vy, -145 * force);
                if (opts?.selfDamage && owner && p.userId === owner.userId && dist <= radius * 0.85) {
                    hurtPlayer(state, p, opts.selfDamage, dx >= 0 ? 1 : -1);
                }
                else if (!ownerId && dist <= radius * 0.72) {
                    hurtPlayer(state, p, 1, dx >= 0 ? 1 : -1);
                }
            }
        }
        // 7. Outward radial launch (or obliteration) on enemy corpses in blast zone!
        const cImpulse = opts?.corpseImpulse ?? 195;
        const cLift = opts?.corpseLiftVy ?? -165;
        for (let ci = state.corpses.length - 1; ci >= 0; ci--) {
            const c = state.corpses[ci];
            const dx = c.x - cx;
            const dy = (c.y - 6) - cy;
            const dist = Math.hypot(dx, dy);
            if (dist <= radius + 16) {
                if (opts?.obliterateCorpses && dist <= radius + 10) {
                    emit(state, { type: "debris", x: c.x, y: c.y - 6, kind: "enemy", count: 8 });
                    state.corpses.splice(ci, 1);
                    continue;
                }
                const falloff = clamp(1 - dist / (radius + 20), 0.35, 1);
                const dirX = Math.abs(dx) < 2 ? (rngNext(state) > 0.5 ? 1 : -1) : (dx / (dist || 1));
                c.vx += dirX * cImpulse * falloff;
                c.vy = Math.min(c.vy, cLift * (0.7 + falloff * 0.5));
                c.vrot = (c.vx >= 0 ? 1 : -1) * (10 + rngNext(state) * 8);
                c.onGround = false;
                c.life = Math.max(c.life, 3.0);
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
            fallen.burnTimer = 0;
            fallen.status = STATUS.createEmptyStatus();
            fallen.grapple = null;
            fallen.hijack = null;
            fallen.targetLocks = null;
            fallen.recoilState = null;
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
            else {
                if (state.corpses.length >= TUNING.physics.corpseMaxCount) {
                    state.corpses.shift();
                }
                state.corpses.push({
                    id: state.nextId++,
                    kind: e.kind,
                    x: e.x,
                    y: e.y,
                    vx: clamp(e.vx * 0.45 + (dir || 1) * 44, -220, 220),
                    vy: Math.min(-65, e.vy - 48),
                    dir: e.dir,
                    rot: (dir || 1) * 0.35,
                    vrot: (dir || 1) * 7.5,
                    life: TUNING.physics.corpseLife,
                    onGround: false,
                });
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
    function hurtPlayer(state, p, dmg, knockDir, opts) {
        if (!p.alive)
            return;
        if ((p.t800Timer || 0) > 0 && !opts?.ignoreT800) {
            emit(state, { type: "vfx", key: "hit_spark", x: p.x, y: p.y - 9, flip: (knockDir || 1) < 0 });
            emit(state, { type: "sfx", name: "ricochet", x: p.x });
            return;
        }
        if (!opts?.ignoreT800 && (p.invuln > 0 || p.dashTimer > 0))
            return;
        p.hp -= dmg;
        p.hurtTimer = 0.14;
        p.invuln = 1.05;
        p.vx = (knockDir || -p.dir) * 120;
        p.vy = -120;
        if (p.hijack?.active && p.hijack.abortOnHurt) {
            HIJACK.endHijack(state, p, "hurt");
        }
        emit(state, { type: "sfx", name: "hurt", x: p.x });
        emit(state, { type: "shake", amount: 0.45 });
        if (p.hp <= 0) {
            p.hp = 0;
            p.alive = false;
            p.deaths += 1;
            p.respawnTimer = 1.75;
            p.t800Timer = 0;
            p.minigunSpin = 0;
            p.auto9Charging = false;
            p.auto9BurstRemaining = 0;
            p.lockScanActive = false;
            p.lockScanTargets = [];
            p.lockSalvoQueue = [];
            p.wickFollowupPending = false;
            GRAPPLE.releaseGrapple(state, p, false);
            HIJACK.endHijack(state, p, "dead");
            if (p.cookActive) {
                const sCfg = TUNING.heroes.rambone.special;
                throwRamboneGrenade(state, p, Math.max(sCfg.minReleaseFuse, sCfg.fuseSeconds - p.cookElapsed), true);
            }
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
    function fireBazookerRocket(state, p, effDir, pitchDeg, isSalvo) {
        const bCfg = TUNING.heroes.bazooker.primary;
        const sCfg = TUNING.heroes.bazooker.special;
        const initSpd = isSalvo ? sCfg.initSpeed : bCfg.initSpeed;
        const rad = (pitchDeg * Math.PI) / 180;
        const mx = p.x + effDir * bCfg.muzzleOffsetX;
        const my = p.y + bCfg.muzzleOffsetY - (isSalvo ? 1 : 0);
        const explodeOpts = {
            launchEnemies: bCfg.launchEnemies,
            enemyLaunchSpeed: bCfg.enemyLaunchSpeed,
            enemyLaunchLiftVy: bCfg.enemyLaunchLiftVy,
            enemyExtraRadius: bCfg.enemyExtraRadius,
            barrelExtraRadius: bCfg.barrelExtraRadius,
            barrelImpulse: bCfg.barrelImpulse,
            barrelLiftVy: bCfg.barrelLiftVy,
            barrelChainFuse: bCfg.barrelChainFuse,
            corpseImpulse: bCfg.corpseImpulse,
            corpseLiftVy: bCfg.corpseLiftVy,
        };
        spawnBullet(state, {
            x: mx,
            y: my,
            vx: effDir * initSpd * Math.cos(rad),
            vy: initSpd * Math.sin(rad),
            dmg: isSalvo ? sCfg.blastDamage : bCfg.blastDamage,
            fromPlayer: true,
            ownerId: p.userId,
            kind: "rocket",
            life: isSalvo ? sCfg.life : bCfg.life,
            radius: isSalvo ? sCfg.radius : bCfg.radius,
            accel: isSalvo ? sCfg.accel : bCfg.accel,
            maxSpeed: isSalvo ? sCfg.maxSpeed : bCfg.maxSpeed,
            explodeRadius: (isSalvo ? sCfg.blastRadiusTiles : bCfg.blastRadiusTiles) * TILE,
            explodeDmg: isSalvo ? sCfg.blastDamage : bCfg.blastDamage,
            isBigExplosion: bCfg.isBigExplosion,
            explodeOpts,
        });
        IMPULSE.applyPlayerRecoil(p, -effDir, 0, {
            vxImpulse: isSalvo ? sCfg.recoilVx : bCfg.recoilVx,
            vyImpulse: isSalvo ? 0 : bCfg.recoilVy,
            duration: isSalvo ? sCfg.recoilDuration : bCfg.recoilDuration,
            drag: bCfg.recoilDrag,
            airGravityScale: bCfg.recoilAirGravityScale,
            inputBlend: bCfg.recoilInputBlend,
            replace: isSalvo,
        });
        emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: effDir < 0 });
        emit(state, { type: "sparks", x: p.x - effDir * 4, y: p.y - 9, count: 6, dirX: -effDir });
        emit(state, { type: "sfx", name: "rpg", x: p.x });
        emit(state, { type: "shake", amount: isSalvo ? sCfg.shakeAmount : bCfg.shakeAmount });
    }
    function fireGovernatorMinigun(state, p, effDir) {
        const gCfg = TUNING.heroes.governator.primary;
        const spreadRad = (rngNext(state) * 2 - 1) * ((gCfg.spreadDeg * 0.5) * Math.PI) / 180;
        const mx = p.x + effDir * gCfg.muzzleOffsetX;
        const my = p.y + gCfg.muzzleOffsetY + (rngNext(state) - 0.5) * 4;
        spawnBullet(state, {
            x: mx,
            y: my,
            vx: effDir * gCfg.bulletSpeed * Math.cos(spreadRad),
            vy: gCfg.bulletSpeed * Math.sin(spreadRad),
            dmg: gCfg.bulletDamage,
            fromPlayer: true,
            ownerId: p.userId,
            kind: "bullet",
            life: gCfg.bulletLife,
            radius: gCfg.bulletRadius,
            tileDmg: gCfg.dirtTileDamage,
            tileDmgByType: {
                [T_DIRT]: gCfg.dirtTileDamage,
                [T_WOOD]: gCfg.woodTileDamage,
                [T_WOOD_BRIDGE]: gCfg.woodTileDamage,
                [T_STONE]: gCfg.stoneTileDamage,
                [T_BOULDER]: gCfg.stoneTileDamage,
            },
        });
        IMPULSE.applyPlayerRecoil(p, -effDir, 0, {
            vxImpulse: gCfg.recoilVx,
            vyImpulse: gCfg.recoilVy,
            duration: gCfg.recoilDuration,
            drag: gCfg.recoilDrag,
            airGravityScale: gCfg.recoilAirGravityScale,
            inputBlend: gCfg.recoilInputBlend,
            replace: false,
        });
        emit(state, { type: "vfx", key: "muzzle_smg", x: mx, y: my, flip: effDir < 0 });
        emit(state, { type: "shell", x: p.x - effDir * 3, y: p.y - 11, dir: -effDir });
        emit(state, { type: "shake", amount: gCfg.shakeAmount });
        emit(state, { type: "sfx", name: "minigun", x: p.x });
    }
    function fireRobocopRound(state, p, effDir, mode) {
        const rCfg = TUNING.heroes.robocop.primary;
        const mx = p.x + effDir * 12;
        const my = p.y - 9 + (mode === "ap" ? (rngNext(state) - 0.5) * 2.5 : 0);
        if (mode === "ap") {
            spawnBullet(state, {
                x: mx,
                y: my,
                vx: effDir * rCfg.apBulletSpeed,
                vy: 0,
                dmg: rCfg.apDamage,
                fromPlayer: true,
                ownerId: p.userId,
                kind: "laser_bolt",
                life: rCfg.apLife,
                radius: 3,
                pierce: true,
                hitIds: [],
                tileDmg: rCfg.apTileDmg,
            });
            IMPULSE.applyPlayerRecoil(p, -effDir, 0, {
                vxImpulse: rCfg.apRecoilVx,
                duration: 0.1,
                drag: 6.5,
                airGravityScale: 0.85,
                inputBlend: 0.65,
                replace: true,
            });
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: effDir < 0 });
            emit(state, { type: "shell", x: p.x - effDir * 2, y: p.y - 10, dir: -effDir });
            emit(state, { type: "shake", amount: rCfg.apShake });
            emit(state, { type: "sfx", name: "robocop_ap", x: p.x });
        }
        else {
            spawnBullet(state, {
                x: mx,
                y: my,
                vx: effDir * rCfg.tapBulletSpeed,
                vy: 0,
                dmg: rCfg.tapDamage,
                fromPlayer: true,
                ownerId: p.userId,
                kind: "bullet",
                life: rCfg.tapLife,
                radius: 2,
                tileDmg: rCfg.tapTileDmg,
            });
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: effDir < 0 });
            emit(state, { type: "shell", x: p.x - effDir * 2, y: p.y - 10, dir: -effDir });
            emit(state, { type: "sfx", name: "robocop_burst", x: p.x });
        }
    }
    function fireWickAutoFollowup(state, p) {
        const sCfg = TUNING.heroes.wickbro.special;
        let bestTarget = null;
        let bestDist = sCfg.followupRange;
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            const d = Math.hypot(e.x - p.x, (e.y - e.h * 0.5) - (p.y - 9));
            if (d <= bestDist) {
                bestDist = d;
                bestTarget = { x: e.x, y: e.y - e.h * 0.55, kind: "enemy", enemy: e };
            }
        }
        if (state.boss && state.boss.alive && state.boss.active) {
            const d = Math.hypot(state.boss.x - p.x, (state.boss.y - state.boss.h * 0.5) - (p.y - 9));
            if (d <= bestDist + 24) {
                bestTarget = { x: state.boss.x, y: state.boss.y - state.boss.h * 0.5, kind: "boss" };
            }
        }
        if (!bestTarget)
            return;
        const tx = bestTarget.x;
        const ty = bestTarget.y;
        const hitDir = tx >= p.x ? 1 : -1;
        p.dir = hitDir;
        const mx = p.x + hitDir * 10;
        const my = p.y - 9;
        if (!p.wickTraceFx)
            p.wickTraceFx = [];
        p.wickTraceFx.push({ x0: mx, y0: my, x1: tx, y1: ty, timer: 0.16 });
        if (bestTarget.kind === "enemy" && bestTarget.enemy) {
            hurtEnemy(state, bestTarget.enemy, sCfg.followupDamage, p, hitDir, 150);
        }
        else {
            hurtBoss(state, sCfg.followupDamage, p);
        }
        state.hitstop = Math.max(state.hitstop, sCfg.followupHitstop);
        emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: hitDir < 0 });
        emit(state, { type: "vfx", key: "parry_flash", x: tx, y: ty, flip: false });
        emit(state, { type: "vfx", key: "cartoon_pow", x: tx, y: ty, flip: false });
        emit(state, { type: "shell", x: p.x - hitDir * 2, y: p.y - 10, dir: -hitDir });
        emit(state, { type: "sfx", name: "wick_exec", x: p.x });
        emit(state, { type: "shake", amount: sCfg.followupShake });
    }
    function fireRobocopLockSalvo(state, p, entry) {
        const sCfg = TUNING.heroes.robocop.special;
        const mx = p.x + p.dir * 8;
        const my = p.y - 14;
        const ang = Math.atan2(entry.y - my, entry.x - mx);
        spawnBullet(state, {
            x: mx,
            y: my,
            vx: Math.cos(ang) * sCfg.missileSpeed,
            vy: Math.sin(ang) * sCfg.missileSpeed,
            dmg: sCfg.missileDamage,
            fromPlayer: true,
            ownerId: p.userId,
            kind: "homing",
            life: sCfg.missileLife,
            radius: sCfg.missileRadius,
            explodeRadius: 16,
            explodeDmg: sCfg.missileDamage,
            homing: {
                preset: "swarm_missile",
                maxRange: 420,
                fovCos: -1,
                turnRateRad: sCfg.missileTurnRateRad,
                lockTargetId: entry.targetId,
                lockTargetKind: entry.kind,
                reacquireOnLost: true,
                fallbackSpeed: sCfg.missileSpeed,
            },
        });
        emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
        emit(state, { type: "sfx", name: "robocop_ap", x: p.x });
    }
    function performPrimary(state, p) {
        const h = HEROES[p.heroId];
        if (!GRAPPLE.canUseWallSkill(h, "primary", p))
            return;
        const origDir = p.dir;
        const effDir = GRAPPLE.getWallSkillDir(p, h, "primary");
        p.dir = effDir;
        p.fireTimer = h.fireCd;
        const mx = p.x + effDir * 11;
        const my = p.y - 8;
        if (p.heroId === "rambone") {
            const mCfg = TUNING.heroes.rambone.primary;
            const spreadDeg = mCfg.minSpreadDeg + (mCfg.maxSpreadDeg - mCfg.minSpreadDeg) * clamp(p.weaponBloom, 0, 1);
            const angle = (rngNext(state) * 2 - 1) * ((spreadDeg * Math.PI) / 180);
            const vx = p.dir * mCfg.bulletSpeed * Math.cos(angle);
            const vy = mCfg.bulletSpeed * Math.sin(angle);
            const gunMx = p.x + p.dir * mCfg.muzzleOffsetX;
            const gunMy = p.y + mCfg.muzzleOffsetY;
            spawnBullet(state, {
                x: gunMx,
                y: gunMy,
                vx,
                vy,
                dmg: mCfg.bulletDamage,
                fromPlayer: true,
                ownerId: p.userId,
                kind: "bullet",
                life: mCfg.bulletLife,
                radius: mCfg.bulletRadius,
                tileDmg: mCfg.dirtTileDamage,
                tileDmgByType: {
                    [T_DIRT]: mCfg.dirtTileDamage,
                    [T_WOOD]: mCfg.woodTileDamage,
                    [T_WOOD_BRIDGE]: mCfg.woodTileDamage,
                    [T_STONE]: mCfg.stoneTileDamage,
                    [T_BOULDER]: mCfg.stoneTileDamage,
                },
            });
            p.weaponBloom = clamp(p.weaponBloom + mCfg.bloomPerShot, 0, 1);
            IMPULSE.applyPlayerRecoil(p, -p.dir, 0, {
                vxImpulse: mCfg.recoilVx,
                duration: mCfg.recoilDuration,
                drag: mCfg.recoilDrag,
                airGravityScale: mCfg.recoilAirGravityScale,
                inputBlend: mCfg.recoilInputBlend,
                replace: true,
            });
            emit(state, { type: "vfx", key: "muzzle_smg", x: gunMx, y: gunMy, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x + p.dir * mCfg.shellEjectOffsetX, y: p.y + mCfg.shellEjectOffsetY, dir: -p.dir });
            emit(state, { type: "shake", amount: mCfg.shakeAmount });
            emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
        else if (p.heroId === "bazooker") {
            fireBazookerRocket(state, p, effDir, 0, false);
        }
        else if (p.heroId === "pyrobro") {
            const fCfg = TUNING.heroes.pyrobro.primary;
            const count = fCfg.streamCount;
            const halfConeRad = (fCfg.coneSpreadDeg * Math.PI) / 180;
            for (let i = 0; i < count; i++) {
                const fanBase = count > 1 ? (((i / (count - 1)) - 0.5) * 1.45) : 0;
                const spread = (fanBase + (rngNext(state) - 0.5) * 0.7) * halfConeRad;
                const spd = fCfg.minSpeed + rngNext(state) * (fCfg.maxSpeed - fCfg.minSpeed);
                spawnBullet(state, {
                    x: mx,
                    y: my + (rngNext(state) - 0.5) * 3,
                    vx: p.dir * spd * Math.cos(spread),
                    vy: spd * Math.sin(spread),
                    dmg: fCfg.damage,
                    fromPlayer: true,
                    ownerId: p.userId,
                    kind: "flame",
                    life: fCfg.life + rngNext(state) * fCfg.lifeJitter,
                    radius: fCfg.radius,
                    gravity: fCfg.gravityDrift,
                    drag: fCfg.dragPerSec,
                    flutter: fCfg.flutterYSpeed,
                    pierce: true,
                    hitIds: [],
                    barrelIgniteDelay: fCfg.barrelIgniteDelay,
                });
            }
            if (fCfg.recoilVx > 0)
                p.vx -= p.dir * fCfg.recoilVx;
            if (state.tick % 6 === 0)
                emit(state, { type: "sfx", name: "flame", x: p.x });
            if (state.tick % 4 === 0)
                emit(state, { type: "vfx", key: "flamethrower", x: mx + p.dir * 18, y: my + 2, flip: p.dir < 0 });
        }
        else if (p.heroId === "falcon") {
            const fCfg = TUNING.heroes.falcon.primary;
            const count = fCfg.pelletCount;
            const shotGroupId = state.nextId++;
            const gunMx = p.x + p.dir * fCfg.muzzleOffsetX;
            const gunMy = p.y + fCfg.muzzleOffsetY;
            for (let i = 0; i < count; i++) {
                const u = count > 1 ? (i / (count - 1)) - 0.5 : 0;
                const deg = u * fCfg.coneSpreadDeg + (rngNext(state) - 0.5) * fCfg.jitterDeg;
                const rad = (deg * Math.PI) / 180;
                const spd = fCfg.pelletSpeed - Math.abs(u) * fCfg.speedDropPerEdge;
                spawnBullet(state, {
                    x: gunMx,
                    y: gunMy,
                    vx: p.dir * spd * Math.cos(rad),
                    vy: spd * Math.sin(rad),
                    dmg: fCfg.pelletDamage,
                    tileDmg: fCfg.pelletTileDamage,
                    fromPlayer: true,
                    ownerId: p.userId,
                    kind: "pellet",
                    life: fCfg.pelletLife,
                    radius: fCfg.pelletRadius,
                    shotGroupId,
                    launchEnemyVx: fCfg.launchEnemyVx,
                    launchEnemyVy: fCfg.launchEnemyVy,
                    launchDuration: fCfg.launchDuration,
                    launchMaxSmashTiles: fCfg.launchMaxSmashTiles,
                    launchWallSmashThreshold: fCfg.launchWallSmashThreshold,
                });
            }
            IMPULSE.applyPlayerRecoil(p, -p.dir, 0, {
                vxImpulse: fCfg.recoilVx,
                vyImpulse: fCfg.recoilVy,
                duration: fCfg.recoilDuration,
                drag: fCfg.recoilDrag,
                airGravityScale: fCfg.recoilAirGravityScale,
                inputBlend: fCfg.recoilInputBlend,
                replace: true,
            });
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: gunMx, y: gunMy, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "shotgun", x: p.x });
            emit(state, { type: "shake", amount: fCfg.shakeAmount });
        }
        else if (p.heroId === "neobro") {
            spawnBullet(state, { x: mx, y: my - 2, vx: p.dir * 385, vy: (rngNext(state) - 0.5) * 10, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "laser_bolt", life: 0.72, radius: 2 });
            spawnBullet(state, { x: mx + p.dir * 4, y: my + 2, vx: p.dir * 385, vy: (rngNext(state) - 0.5) * 10, dmg: 1, fromPlayer: true, ownerId: p.userId, kind: "laser_bolt", life: 0.72, radius: 2 });
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
            emit(state, { type: "sfx", name: "hmg", x: p.x });
        }
        else if (p.heroId === "governator") {
            fireGovernatorMinigun(state, p, effDir);
        }
        else if (p.heroId === "robocop") {
            // Primary handled via press/hold/release dual-mode state machine in step()
            fireRobocopRound(state, p, effDir, "tap");
        }
        else if (p.heroId === "wickbro") {
            const wCfg = TUNING.heroes.wickbro.primary;
            const isExec = p.mozCount >= 2 && p.mozWindowTimer > 0;
            const dmg = isExec ? Math.round(wCfg.baseDamage * wCfg.execDamageMult) : wCfg.baseDamage;
            spawnBullet(state, {
                x: mx,
                y: my,
                vx: p.dir * wCfg.bulletSpeed,
                vy: 0,
                dmg,
                fromPlayer: true,
                ownerId: p.userId,
                kind: isExec ? "wick_exec" : "bullet",
                life: wCfg.bulletLife,
                radius: isExec ? 3 : 2,
                pierce: isExec,
                hitIds: isExec ? [] : null,
                pierceCount: isExec ? wCfg.execPierceEnemies : 0,
                wallPierceCount: isExec ? wCfg.execPierceWalls : 0,
                hitStunDuration: isExec ? 0 : wCfg.hitStunSec,
                hitstopOnHit: isExec ? wCfg.execHitstop : 0,
                isExecution: isExec,
                tileDmg: isExec ? 2 : 0.6,
            });
            if (isExec) {
                p.mozCount = 0;
                p.mozWindowTimer = wCfg.windowSec;
                p.fireTimer = TUNING.heroes.wickbro.execRecoveryCd;
                emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: p.dir < 0 });
                emit(state, { type: "shake", amount: wCfg.execShake });
                emit(state, { type: "sfx", name: "wick_exec", x: p.x });
            }
            else {
                p.mozCount += 1;
                p.mozWindowTimer = wCfg.windowSec;
                p.fireTimer = h.fireCd;
                emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
                emit(state, { type: "shake", amount: wCfg.normalShake });
                emit(state, { type: "sfx", name: "wick_shot", x: p.x });
            }
            emit(state, { type: "shell", x: p.x - p.dir * 2, y: p.y - 10, dir: -p.dir });
        }
        else if (p.heroId === "indiana") {
            // Airborne upward whip cast latches onto solid ceiling/ledge for 2D pendulum swing!
            if (!p.onGround && !p.grapple?.active && p.input.up) {
                if (GRAPPLE.castGrapple(state, p, effDir)) {
                    p.dir = origDir;
                    return;
                }
            }
            const iCfg = TUNING.heroes.indiana.primary;
            const reachPx = iCfg.reachTiles * TILE;
            const xMin = p.dir > 0 ? p.x : p.x - reachPx;
            const xMax = p.dir > 0 ? p.x + reachPx : p.x;
            const yTop = p.y - iCfg.hitboxHeight;
            const tipX = p.x + p.dir * reachPx;
            p.whipFx = { x0: p.x + p.dir * 4, y0: p.y - 9, x1: tipX, y1: p.y - 9, dir: p.dir, timer: iCfg.whipFxDuration };
            emit(state, { type: "sfx", name: "whip_crack", x: tipX });
            emit(state, { type: "sparks", x: tipX, y: p.y - 9, count: 4, dirX: p.dir });
            // Pierce ALL enemies along horizontal whip path & ALWAYS inflict Fear (even if lethal)
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(xMin, yTop, reachPx, iCfg.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    const fearDur = iCfg.fearMinDuration + rngNext(state) * (iCfg.fearMaxDuration - iCfg.fearMinDuration);
                    STATUS.applyFear(state, e, { duration: fearDur, sourceX: p.x });
                    hurtEnemy(state, e, iCfg.damage, p, p.dir, iCfg.knockback);
                    emit(state, { type: "vfx", key: "hit_spark", x: e.x, y: e.y - 9, flip: p.dir < 0 });
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(xMin, yTop, reachPx, iCfg.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, iCfg.bossDamage, p);
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(xMin, yTop, reachPx, iCfg.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "cage")
                        breakCage(state, pr, p);
                    else if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                        state.score += 80;
                        emit(state, { type: "debris", x: pr.x, y: pr.y - 8, kind: "wood", count: 8 });
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                    }
                    else if (pr.type === "barrel" && !pr.lit) {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.12;
                        emit(state, { type: "sfx", name: "ignite", x: pr.x });
                    }
                }
            }
            // Chip exposed tip tile slightly for tactile crack feedback
            const tipTx = Math.floor(tipX / TILE);
            const tipTy = Math.floor((p.y - 9) / TILE);
            const tipTile = getTile(state, tipTx, tipTy);
            if (tipTile === T_DIRT || tipTile === T_WOOD) {
                damageTile(state, tipTx, tipTy, 0.5, false);
            }
        }
        else if (p.heroId === "judge") {
            const jCfg = TUNING.heroes.judge.primary;
            const life = (jCfg.rangeTiles * TILE) / jCfg.bulletSpeed;
            spawnBullet(state, {
                x: mx,
                y: my,
                vx: p.dir * jCfg.bulletSpeed,
                vy: 0,
                dmg: jCfg.farDamage,
                fromPlayer: true,
                ownerId: p.userId,
                kind: "laser_bolt",
                life,
                radius: 2,
                originX: mx,
                originY: my,
                falloffNearTiles: jCfg.nearTiles,
                falloffFarTiles: jCfg.nearTiles + 0.01,
                dmgNear: jCfg.nearDamage,
                dmgFar: jCfg.farDamage,
                homing: {
                    preset: "cone_seeker",
                    maxRange: jCfg.homingRange,
                    turnRateRad: jCfg.homingTurnRateRad,
                    fallbackSpeed: jCfg.bulletSpeed,
                },
                bouncesLeft: jCfg.maxBounces,
                ricochet: {
                    bouncesLeft: jCfg.maxBounces,
                    restitution: 0.96,
                    speedDecay: 0.95,
                    bounceTileTypes: [T_STONE, T_STEEL, T_HAZARD, T_BOULDER],
                },
                ricochetLifeBonus: jCfg.ricochetLifeBonus,
                noTileDamageOnBounce: true,
            });
            emit(state, { type: "vfx", key: "muzzle_pistol", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sparks", x: mx, y: my, count: 3, dirX: p.dir });
            emit(state, { type: "shake", amount: jCfg.shake });
            emit(state, { type: "sfx", name: "lawgiver_shot", x: p.x });
        }
        p.dir = origDir;
    }
    function throwRamboneGrenade(state, p, remainingFuse, dropAtFeet) {
        const h = HEROES.rambone;
        const sCfg = TUNING.heroes.rambone.special;
        const origDir = p.dir;
        const effDir = GRAPPLE.getWallSkillDir(p, h, "special");
        const spawnY = p.y - 10;
        let spawnX = dropAtFeet ? p.x : p.x + effDir * 8;
        if (!dropAtFeet && isSolidTile(getTile(state, Math.floor(spawnX / TILE), Math.floor(spawnY / TILE)))) {
            const nearX = p.x + effDir * 3;
            spawnX = isSolidTile(getTile(state, Math.floor(nearX / TILE), Math.floor(spawnY / TILE))) ? p.x : nearX;
        }
        const throwVx = dropAtFeet
            ? (rngNext(state) - 0.5) * 35
            : effDir * sCfg.throwVx + p.vx * sCfg.throwInheritVxFactor;
        const throwVy = dropAtFeet ? -40 : sCfg.throwVy;
        state.grenades.push({
            id: state.nextId++,
            kind: "grenade",
            x: spawnX,
            y: spawnY,
            vx: throwVx,
            vy: throwVy,
            fuse: Math.max(sCfg.minReleaseFuse, remainingFuse),
            ownerId: p.userId,
            sticky: false,
            wallRestitution: sCfg.wallRestitution,
            groundRestitution: sCfg.groundRestitution,
            groundFriction: sCfg.groundFriction,
            blastRadius: sCfg.blastRadiusTiles * TILE,
            blastDmg: sCfg.blastDamage,
            jaggedEdge: sCfg.jaggedEdge,
            corpseImpulse: sCfg.corpseImpulse,
            barrelImpulse: sCfg.barrelImpulse,
            bouncedCount: 0,
        });
        p.cookActive = false;
        p.cookElapsed = 0;
        p.specialTimer = h.specialCd;
        p.dir = origDir;
        if (!dropAtFeet)
            emit(state, { type: "sfx", name: "throw", x: p.x });
    }
    function performSpecial(state, p) {
        const h = HEROES[p.heroId];
        if (!GRAPPLE.canUseWallSkill(h, "special", p))
            return;
        if (p.heroId === "rambone") {
            if (p.specialCharges <= 0 || p.specialTimer > 0 || p.cookActive)
                return;
            p.specialCharges -= 1;
            p.cookActive = true;
            p.cookElapsed = 0;
            emit(state, { type: "sfx", name: "pin_pull", x: p.x });
            return;
        }
        if (p.heroId === "bazooker") {
            if (p.specialCharges <= 0 || p.specialTimer > 0 || p.salvoRemaining > 0)
                return;
            const sCfg = TUNING.heroes.bazooker.special;
            p.specialCharges -= 1;
            p.specialTimer = h.specialCd;
            p.salvoRemaining = sCfg.salvoCount;
            p.salvoTimer = 0;
            p.salvoIdx = 0;
            return;
        }
        if (p.specialCharges <= 0 || p.specialTimer > 0)
            return;
        const origDir = p.dir;
        const effDir = GRAPPLE.getWallSkillDir(p, h, "special");
        p.dir = effDir;
        p.specialCharges -= 1;
        p.specialTimer = h.specialCd;
        const mx = p.x + effDir * 8;
        const my = p.y - 10;
        if (p.heroId === "pyrobro") {
            const nCfg = TUNING.heroes.pyrobro.special;
            state.grenades.push({
                id: state.nextId++,
                kind: "molotov",
                x: mx,
                y: my,
                vx: p.dir * nCfg.throwVx + p.vx * nCfg.throwInheritVx,
                vy: nCfg.throwVy,
                fuse: nCfg.fuse,
                ownerId: p.userId,
                sticky: false,
                blastRadius: nCfg.blastRadiusTiles * TILE,
                blastDmg: nCfg.blastDamage,
                napalmWidthTiles: nCfg.napalmWidthTiles,
                napalmDuration: nCfg.napalmDuration,
                napalmBurnDuration: nCfg.napalmBurnDuration,
                napalmFearDuration: nCfg.napalmFearDuration,
                barrelIgniteDelay: nCfg.barrelIgniteDelay,
            });
            emit(state, { type: "sfx", name: "throw", x: p.x });
        }
        else if (p.heroId === "falcon") {
            const aCfg = TUNING.heroes.falcon.special;
            state.grenades.push({
                id: state.nextId++,
                kind: "flare",
                x: mx,
                y: p.y - 13,
                vx: p.dir * aCfg.flareThrowVx + p.vx * aCfg.flareInheritVx,
                vy: aCfg.flareThrowVy,
                fuse: aCfg.flareAirborneSafetyFuse,
                ownerId: p.userId,
                sticky: true,
                stuck: false,
                landed: false,
                airstrikeDelay: aCfg.airstrikeDelay,
                airstrikeCount: aCfg.missileCount,
                airstrikeInterval: aCfg.missileInterval,
                airDir: p.dir,
            });
            emit(state, { type: "sfx", name: "throw", x: p.x });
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
            const ctyTile = Math.floor((p.y - 9) / TILE);
            const neoTileRad = Math.ceil(32 / TILE);
            for (let ty = ctyTile - neoTileRad; ty <= ctyTile + 1; ty++) {
                for (let tx = ctxTile - neoTileRad; tx <= ctxTile + neoTileRad; tx++) {
                    const tt = getTile(state, tx, ty);
                    if (tt === T_DIRT || tt === T_WOOD)
                        damageTile(state, tx, ty, 2, false);
                }
            }
        }
        else if (p.heroId === "governator") {
            const sCfg = TUNING.heroes.governator.special;
            p.t800Timer = sCfg.t800Duration;
            p.burnTimer = 0;
            p.status = STATUS.createEmptyStatus();
            emit(state, { type: "vfx", key: "emp_blast", x: p.x, y: p.y - 9, flip: false });
            emit(state, { type: "vfx", key: "warp_flash", x: p.x, y: p.y, flip: false });
            emit(state, { type: "sfx", name: "t800_transform", x: p.x });
            emit(state, { type: "shake", amount: sCfg.shakeOnActivate });
            emit(state, { type: "banner", text: "🤖 T-800 合金骨架 · 6秒无敌！", color: "#ff4757" });
        }
        else if (p.heroId === "robocop") {
            const sCfg = TUNING.heroes.robocop.special;
            const viewBounds = { camX: state.camX, camY: state.camY, viewW: VIEW_W, viewH: VIEW_H };
            const scanned = LOCKER.scanTargets(state, p, viewBounds, {
                maxTargets: sCfg.maxTargets,
                maxStacksPerTarget: 1,
                allowRepeat: false,
                includeBoss: true,
                includeProps: [],
            });
            // Immediately clear targetLocks so targets reveal sequentially during the 0.4s red scan sweep
            if (p.targetLocks) {
                p.targetLocks.active = true;
                p.targetLocks.timer = sCfg.scanDuration + 0.08;
                p.targetLocks.targets = [];
            }
            p.lockScanActive = true;
            p.lockScanElapsed = 0;
            p.lockScanTargets = scanned.slice(0, sCfg.maxTargets);
            if (p.lockScanTargets.length > 0 && p.targetLocks) {
                p.targetLocks.targets = [p.lockScanTargets[0]];
            }
            emit(state, { type: "sfx", name: "lock_on", x: p.x });
        }
        else if (p.heroId === "wickbro") {
            const sCfg = TUNING.heroes.wickbro.special;
            p.dashTimer = sCfg.dashDuration;
            p.invuln = Math.max(p.invuln, sCfg.dashDuration + sCfg.invulnPadding);
            p.vx = p.dir * sCfg.dashSpeed;
            p.vy = Math.min(p.vy, 0);
            p.wickFollowupPending = true;
            emit(state, { type: "vfx", key: "poof", x: p.x, y: p.y - 4, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "wick_dash", x: p.x });
        }
        else if (p.heroId === "indiana") {
            const sCfg = TUNING.heroes.indiana.special;
            const life = (sCfg.rangeTiles * TILE) / sCfg.bulletSpeed;
            spawnBullet(state, {
                x: mx,
                y: my,
                vx: p.dir * sCfg.bulletSpeed,
                vy: 0,
                dmg: sCfg.nearDamage,
                fromPlayer: true,
                ownerId: p.userId,
                kind: "sniper_round",
                life,
                radius: 3,
                pierce: true,
                hitIds: [],
                originX: mx,
                originY: my,
                falloffNearTiles: sCfg.nearTiles,
                falloffFarTiles: sCfg.rangeTiles,
                dmgNear: sCfg.nearDamage,
                dmgFar: sCfg.farDamage,
                obliterateCorpses: true,
                tileDmg: 2,
            });
            IMPULSE.applyPlayerRecoil(p, -p.dir, 0, {
                vxImpulse: sCfg.recoilVx,
                duration: 0.12,
                drag: 6.0,
                airGravityScale: 0.85,
                inputBlend: 0.65,
                replace: true,
            });
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sparks", x: mx, y: my, count: 6, dirX: p.dir });
            emit(state, { type: "shake", amount: sCfg.shake });
            emit(state, { type: "sfx", name: "revolver_boom", x: p.x });
        }
        else if (p.heroId === "judge") {
            const sCfg = TUNING.heroes.judge.special;
            const missileId = state.nextId++;
            spawnBullet(state, {
                id: missileId,
                x: mx + p.dir * 4,
                y: my - 1,
                vx: p.dir * sCfg.missileSpeed,
                vy: 0,
                dmg: sCfg.blastDamage,
                fromPlayer: true,
                ownerId: p.userId,
                kind: "highex",
                life: sCfg.maxDuration,
                radius: sCfg.missileRadius,
                explodeRadius: sCfg.blastRadiusPx,
                explodeDmg: sCfg.blastDamage,
                isBigExplosion: true,
                explodeOpts: {
                    obliterateCorpses: true,
                    corpseImpulse: 280,
                    corpseLiftVy: -195,
                    maxSmashTiles: 3,
                },
                controllable: true,
                controllerPlayerId: p.userId,
                turnRateRad: sCfg.turnRateRad,
                boostOnCancel: true,
                boostSpeedMult: sCfg.boostSpeedMult,
            });
            HIJACK.startHijack(state, p, {
                entityKind: "missile",
                entityId: missileId,
                maxDuration: sCfg.maxDuration,
                abortOnHurt: true,
            });
            emit(state, { type: "vfx", key: "muzzle_shotgun", x: mx, y: my, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "rc_launch", x: p.x });
            emit(state, { type: "shake", amount: sCfg.shakeOnLaunch });
        }
        p.dir = origDir;
    }
    function tryPowerThrowMelee(state, p, cfg) {
        const grabReach = p.w * 0.5 + cfg.reachTiles * TILE;
        const gx = p.dir > 0 ? p.x : p.x - grabReach;
        const gy = p.y + cfg.grabTopOffsetY;
        let grabEnemy = null;
        let grabEnemyDist = 9999;
        for (const e of state.enemies) {
            if (!e.alive || e.kind === "turret")
                continue;
            if (rectsOverlap(gx, gy, grabReach, cfg.grabHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                const d = Math.abs(e.x - p.x);
                if (d < grabEnemyDist) {
                    grabEnemyDist = d;
                    grabEnemy = e;
                }
            }
        }
        let grabProp = null;
        let grabPropDist = 9999;
        for (const pr of state.props) {
            if (!pr.alive || (pr.type !== "barrel" && pr.type !== "propane"))
                continue;
            if (rectsOverlap(gx, gy, grabReach, cfg.grabHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                const d = Math.abs(pr.x - p.x);
                if (d < grabPropDist) {
                    grabPropDist = d;
                    grabProp = pr;
                }
            }
        }
        if (grabEnemy && (!grabProp || grabEnemyDist <= grabPropDist)) {
            p.meleeAnim = cfg.meleeAnimDuration;
            grabEnemy.x = clamp(p.x + p.dir * (p.w * 0.5 + 5), TILE + 6, (state.cols - 1) * TILE - 6);
            grabEnemy.y = Math.min(grabEnemy.y, p.y - 3);
            if (cfg.punchDamage > 0 && grabEnemy.hp > cfg.punchDamage) {
                hurtEnemy(state, grabEnemy, cfg.punchDamage, p, p.dir, 0);
            }
            if (grabEnemy.alive) {
                IMPULSE.launchEnemy(state, grabEnemy, p.dir * cfg.throwEnemyVx + p.vx * cfg.throwEnemyInheritVx, cfg.throwEnemyVy, {
                    duration: cfg.throwEnemyDuration,
                    maxSmashTiles: cfg.throwEnemyMaxSmashTiles,
                    wallSmashSpeedThreshold: cfg.throwEnemyWallSmashThreshold,
                    bouncesLeft: cfg.throwEnemyBounces,
                    ownerId: p.userId,
                });
            }
            emit(state, { type: "vfx", key: "cartoon_pow", x: grabEnemy.x, y: grabEnemy.y - 8, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "throw", x: p.x });
            emit(state, { type: "shake", amount: cfg.shake });
            state.hitstop = Math.max(state.hitstop, cfg.hitstop);
            return true;
        }
        if (grabProp) {
            p.meleeAnim = cfg.meleeAnimDuration;
            grabProp.x = clamp(p.x + p.dir * (p.w * 0.5 + 6), TILE + 6, (state.cols - 1) * TILE - 6);
            grabProp.y = Math.min(grabProp.y, p.y - 3);
            grabProp.vx = p.dir * cfg.throwBarrelVx + p.vx * cfg.throwEnemyInheritVx;
            grabProp.vy = cfg.throwBarrelVy;
            grabProp.vrot = p.dir * cfg.throwBarrelSpin;
            grabProp.lit = true;
            grabProp.ignited = true;
            grabProp.fuse = cfg.throwBarrelFuse;
            grabProp.impactDetonate = true;
            grabProp.ownerId = p.userId;
            emit(state, { type: "vfx", key: "cartoon_pow", x: grabProp.x, y: grabProp.y - 8, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "throw", x: p.x });
            emit(state, { type: "shake", amount: cfg.shake });
            state.hitstop = Math.max(state.hitstop, cfg.hitstop);
            return true;
        }
        if (cfg.corpseImpulseMult) {
            let launchedCorpse = false;
            for (const c of state.corpses) {
                if (rectsOverlap(gx, gy, grabReach, cfg.grabHeight, c.x - 6, c.y - 12, 12, 12)) {
                    c.vx = p.dir * cfg.throwEnemyVx;
                    c.vy = cfg.throwEnemyVy;
                    c.vrot = p.dir * 14;
                    c.onGround = false;
                    c.life = Math.max(c.life, 4.0);
                    launchedCorpse = true;
                }
            }
            if (launchedCorpse) {
                p.meleeAnim = cfg.meleeAnimDuration;
                emit(state, { type: "vfx", key: "cartoon_pow", x: p.x + p.dir * 10, y: p.y - 8, flip: p.dir < 0 });
                emit(state, { type: "sfx", name: "throw", x: p.x });
                emit(state, { type: "shake", amount: cfg.shake });
                state.hitstop = Math.max(state.hitstop, cfg.hitstop);
                return true;
            }
        }
        return false;
    }
    function performMelee(state, p) {
        const h = HEROES[p.heroId];
        if (!GRAPPLE.canUseWallSkill(h, "melee", p))
            return;
        const origDir = p.dir;
        p.dir = GRAPPLE.getWallSkillDir(p, h, "melee");
        p.meleeTimer = h.meleeCd;
        p.meleeAnim = 0.22;
        if (p.heroId === "falcon") {
            const fMel = TUNING.heroes.falcon.melee;
            p.meleeAnim = TUNING.heroes.falcon.meleeAnimDuration;
            const reach = p.w * 0.5 + fMel.reachTiles * TILE;
            const bx = p.dir > 0 ? p.x : p.x - reach;
            const by = p.y + fMel.hitboxTopOffsetY;
            let didHit = false;
            emit(state, { type: "vfx", key: "cartoon_pow", x: p.x + p.dir * 12, y: p.y - 9, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            const tx = Math.floor((p.x + p.dir * (HALF + 7)) / TILE);
            const ty1 = Math.floor((p.y - 3) / TILE);
            const ty2 = Math.floor((p.y - p.h + 4) / TILE);
            const tyFoot = Math.floor((p.y + 2) / TILE);
            const cx = Math.floor(p.x / TILE);
            if (damageTile(state, tx, ty1, fMel.tileDamage, false))
                didHit = true;
            if (ty2 !== ty1 && damageTile(state, tx, ty2, fMel.tileDamage, false))
                didHit = true;
            if (getTile(state, cx, tyFoot) === T_WOOD_BRIDGE) {
                if (damageTile(state, cx, tyFoot, fMel.tileDamage, false))
                    didHit = true;
            }
            checkUnsupportedBoulders(state);
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, fMel.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    STATUS.applyStun(state, "enemy", e, { duration: fMel.stunDuration, interruptTelegraph: true });
                    hurtEnemy(state, e, fMel.damage, p, p.dir, fMel.knockback);
                    if (e.alive) {
                        e.vy = Math.min(e.vy, fMel.liftVy);
                    }
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 10, flip: false });
                    didHit = true;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(bx, by, reach, fMel.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, fMel.damage, p);
                    STATUS.applyStun(state, "enemy", bs, { duration: fMel.stunDuration, interruptTelegraph: true });
                    didHit = true;
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, fMel.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "cage") {
                        breakCage(state, pr, p);
                        didHit = true;
                    }
                    else if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                        state.score += 80;
                        emit(state, { type: "debris", x: pr.x, y: pr.y - 8, kind: "wood", count: 8 });
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                        didHit = true;
                    }
                    else if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = fMel.barrelFuse;
                        pr.vx = p.dir * fMel.barrelFlingVx;
                        pr.vy = fMel.barrelFlingVy;
                        pr.vrot = p.dir * 8;
                        didHit = true;
                    }
                    else if (pr.type === "propane") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.8;
                        pr.vx = p.dir * 220;
                        pr.vy = -40;
                        didHit = true;
                    }
                }
            }
            for (const b of state.bullets) {
                if (!b.fromPlayer && rectsOverlap(bx - 4, by - 4, reach + 8, fMel.hitboxHeight + 8, b.x - 4, b.y - 4, 8, 8)) {
                    b.fromPlayer = true;
                    b.ownerId = p.userId;
                    b.vx = -b.vx * 1.35;
                    b.vy = -b.vy * 0.6;
                    b.dmg = 3;
                    emit(state, { type: "vfx", key: "parry_flash", x: b.x, y: b.y, flip: false });
                    didHit = true;
                }
            }
            if (didHit) {
                state.hitstop = Math.max(state.hitstop, fMel.hitstop);
                emit(state, { type: "sfx", name: "boulder_land", x: p.x });
                emit(state, { type: "shake", amount: fMel.shake });
            }
            p.dir = origDir;
            return;
        }
        if (p.heroId === "rambone") {
            const mCfg = TUNING.heroes.rambone.melee;
            p.meleeAnim = TUNING.heroes.rambone.meleeAnimDuration;
            const reach = p.w * 0.5 + mCfg.reachTiles * TILE;
            const bx = p.dir > 0 ? p.x : p.x - reach;
            const by = p.y + mCfg.hitboxTopOffsetY;
            let didHit = false;
            emit(state, { type: "vfx", key: "sword_slash", x: p.x + p.dir * 10, y: p.y - 8, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            const tx = Math.floor((p.x + p.dir * (HALF + 6)) / TILE);
            const ty1 = Math.floor((p.y - 3) / TILE);
            const ty2 = Math.floor((p.y - p.h + 4) / TILE);
            const tyFoot = Math.floor((p.y + 2) / TILE);
            const cx = Math.floor(p.x / TILE);
            if (damageTile(state, tx, ty1, mCfg.tileDamage, false))
                didHit = true;
            if (ty2 !== ty1 && damageTile(state, tx, ty2, mCfg.tileDamage, false))
                didHit = true;
            if (getTile(state, cx, tyFoot) === T_WOOD_BRIDGE) {
                if (damageTile(state, cx, tyFoot, mCfg.tileDamage, false))
                    didHit = true;
            }
            checkUnsupportedBoulders(state);
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, mCfg.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    const strikeDmg = e.kind === "turret" ? mCfg.turretDamage : Math.max(mCfg.gruntDamage, e.hp);
                    hurtEnemy(state, e, strikeDmg, p, p.dir, mCfg.knockback);
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 10, flip: false });
                    didHit = true;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(bx, by, reach, mCfg.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, mCfg.bossDamage, p);
                    didHit = true;
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, mCfg.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + mCfg.crateSpecialBonus);
                        state.score += mCfg.crateScoreBonus;
                        emit(state, { type: "debris", x: pr.x, y: pr.y - 8, kind: "wood", count: 8 });
                        emit(state, { type: "vfx", key: "cartoon_pow", x: pr.x, y: pr.y - 8, flip: false });
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                        didHit = true;
                    }
                    else if (pr.type === "cage") {
                        breakCage(state, pr, p);
                        didHit = true;
                    }
                    else if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.15;
                        pr.vx = p.dir * 140;
                        pr.vy = -80;
                        pr.vrot = p.dir * 8;
                        didHit = true;
                    }
                    else if (pr.type === "propane") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.8;
                        pr.vx = p.dir * 220;
                        pr.vy = -40;
                        didHit = true;
                    }
                }
            }
            for (const b of state.bullets) {
                if (!b.fromPlayer && rectsOverlap(bx - 4, by - 4, reach + 8, mCfg.hitboxHeight + 8, b.x - 4, b.y - 4, 8, 8)) {
                    b.fromPlayer = true;
                    b.ownerId = p.userId;
                    b.vx = -b.vx * 1.35;
                    b.vy = -b.vy * 0.6;
                    b.dmg = 3;
                    emit(state, { type: "vfx", key: "parry_flash", x: b.x, y: b.y, flip: false });
                    didHit = true;
                }
            }
            if (didHit) {
                state.hitstop = Math.max(state.hitstop, mCfg.hitstopDuration);
                emit(state, { type: "shake", amount: mCfg.shakeOnHit });
            }
            p.dir = origDir;
            return;
        }
        if (p.heroId === "bazooker") {
            const bMel = TUNING.heroes.bazooker.melee;
            const threw = tryPowerThrowMelee(state, p, {
                reachTiles: bMel.grabReachTiles,
                grabHeight: bMel.grabHeight,
                grabTopOffsetY: bMel.grabTopOffsetY,
                throwEnemyVx: bMel.throwEnemyVx,
                throwEnemyVy: bMel.throwEnemyVy,
                throwEnemyDuration: bMel.throwEnemyDuration,
                throwEnemyMaxSmashTiles: bMel.throwEnemyMaxSmashTiles,
                throwEnemyWallSmashThreshold: bMel.throwEnemyWallSmashThreshold,
                throwEnemyBounces: bMel.throwEnemyBounces,
                throwEnemyInheritVx: bMel.throwEnemyInheritVx,
                throwBarrelVx: bMel.throwBarrelVx,
                throwBarrelVy: bMel.throwBarrelVy,
                throwBarrelFuse: bMel.throwBarrelFuse,
                throwBarrelSpin: bMel.throwBarrelSpin,
                punchDamage: 0,
                meleeAnimDuration: TUNING.heroes.bazooker.meleeAnimDuration,
                hitstop: bMel.hitstopOnGrab,
                shake: bMel.shakeOnGrab,
            });
            if (threw) {
                p.dir = origDir;
                return;
            }
        }
        else if (p.heroId === "pyrobro") {
            const bBase = TUNING.heroes.bazooker.melee;
            const pMel = TUNING.heroes.pyrobro.melee;
            const mult = pMel.throwVelocityMultiplier;
            const threw = tryPowerThrowMelee(state, p, {
                reachTiles: pMel.reachTiles,
                grabHeight: pMel.hitboxHeight,
                grabTopOffsetY: pMel.hitboxTopOffsetY,
                throwEnemyVx: bBase.throwEnemyVx * mult,
                throwEnemyVy: bBase.throwEnemyVy * 1.15,
                throwEnemyDuration: pMel.throwDuration,
                throwEnemyMaxSmashTiles: pMel.throwMaxSmashTiles,
                throwEnemyWallSmashThreshold: pMel.throwWallSmashThreshold,
                throwEnemyBounces: pMel.throwBounces,
                throwEnemyInheritVx: bBase.throwEnemyInheritVx,
                throwBarrelVx: bBase.throwBarrelVx * mult,
                throwBarrelVy: bBase.throwBarrelVy * 1.15,
                throwBarrelFuse: pMel.throwBarrelFuse,
                throwBarrelSpin: pMel.throwBarrelSpin,
                punchDamage: pMel.punchDamage,
                meleeAnimDuration: TUNING.heroes.pyrobro.meleeAnimDuration,
                hitstop: pMel.hitstopOnHit,
                shake: pMel.shakeOnHit,
                corpseImpulseMult: mult,
            });
            if (threw) {
                p.dir = origDir;
                return;
            }
        }
        else if (p.heroId === "governator") {
            const gMel = TUNING.heroes.governator.melee;
            p.meleeAnim = TUNING.heroes.governator.meleeAnimDuration;
            const reach = p.w * 0.5 + gMel.reachTiles * TILE;
            const bx = p.dir > 0 ? p.x : p.x - reach;
            const by = p.y + gMel.hitboxTopOffsetY;
            let didHit = false;
            emit(state, { type: "vfx", key: "cartoon_pow", x: p.x + p.dir * 12, y: p.y - 9, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "boulder_land", x: p.x });
            const tx = Math.floor((p.x + p.dir * (HALF + 7)) / TILE);
            const ty1 = Math.floor((p.y - 3) / TILE);
            const ty2 = Math.floor((p.y - p.h + 4) / TILE);
            if (damageTile(state, tx, ty1, gMel.tileDamage, false))
                didHit = true;
            if (ty2 !== ty1 && damageTile(state, tx, ty2, gMel.tileDamage, false))
                didHit = true;
            checkUnsupportedBoulders(state);
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, gMel.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    const strikeDmg = e.kind === "turret" ? gMel.turretDamage : Math.max(gMel.gruntDamage, e.hp);
                    if (e.kind !== "turret" && e.hp > strikeDmg) {
                        IMPULSE.launchEnemy(state, e, p.dir * gMel.launchVx, gMel.launchVy, { duration: gMel.launchDuration, ownerId: p.userId });
                    }
                    hurtEnemy(state, e, strikeDmg, p, p.dir, gMel.launchVx);
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 10, flip: false });
                    didHit = true;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(bx, by, reach, gMel.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, gMel.bossDamage, p);
                    didHit = true;
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, gMel.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "cage") {
                        breakCage(state, pr, p);
                        didHit = true;
                    }
                    else if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                        state.score += 80;
                        emit(state, { type: "debris", x: pr.x, y: pr.y - 8, kind: "wood", count: 8 });
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                        didHit = true;
                    }
                    else if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.12;
                        pr.vx = p.dir * 210;
                        pr.vy = -120;
                        didHit = true;
                    }
                    else if (pr.type === "propane") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.65;
                        pr.vx = p.dir * 240;
                        pr.vy = -50;
                        didHit = true;
                    }
                }
            }
            if (didHit) {
                state.hitstop = Math.max(state.hitstop, gMel.hitstop);
                emit(state, { type: "shake", amount: gMel.shake });
            }
            p.dir = origDir;
            return;
        }
        else if (p.heroId === "robocop") {
            const rMel = TUNING.heroes.robocop.melee;
            p.meleeAnim = TUNING.heroes.robocop.meleeAnimDuration;
            const reach = p.w * 0.5 + rMel.reachTiles * TILE;
            const bx = p.dir > 0 ? p.x : p.x - reach;
            const by = p.y + rMel.hitboxTopOffsetY;
            let didHit = false;
            emit(state, { type: "vfx", key: "cartoon_pow", x: p.x + p.dir * 12, y: p.y - 9, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "boulder_crush", x: p.x });
            const tx = Math.floor((p.x + p.dir * (HALF + 7)) / TILE);
            const ty1 = Math.floor((p.y - 3) / TILE);
            const ty2 = Math.floor((p.y - p.h + 4) / TILE);
            if (damageTile(state, tx, ty1, rMel.tileDamage, false))
                didHit = true;
            if (ty2 !== ty1 && damageTile(state, tx, ty2, rMel.tileDamage, false))
                didHit = true;
            checkUnsupportedBoulders(state);
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, rMel.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    const dmg = e.kind === "turret" ? rMel.turretDamage : (e.kind === "shield" ? rMel.armorDamage : rMel.gruntDamage);
                    hurtEnemy(state, e, dmg, p, p.dir, rMel.knockback);
                    emit(state, { type: "vfx", key: "hit_spark", x: e.x, y: e.y - 9, flip: p.dir < 0 });
                    didHit = true;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(bx, by, reach, rMel.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, rMel.bossDamage, p);
                    didHit = true;
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, rMel.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "cage") {
                        breakCage(state, pr, p);
                        didHit = true;
                    }
                    else if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                        state.score += 80;
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                        didHit = true;
                    }
                    else if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.14;
                        pr.vx = p.dir * 180;
                        pr.vy = -100;
                        didHit = true;
                    }
                }
            }
            if (didHit) {
                state.hitstop = Math.max(state.hitstop, rMel.hitstop);
                emit(state, { type: "shake", amount: rMel.shake });
            }
            p.dir = origDir;
            return;
        }
        else if (p.heroId === "wickbro") {
            const wMel = TUNING.heroes.wickbro.melee;
            p.meleeAnim = TUNING.heroes.wickbro.meleeAnimDuration;
            const reach = p.w * 0.5 + wMel.reachTiles * TILE;
            const bx = p.dir > 0 ? p.x : p.x - reach;
            const by = p.y + wMel.hitboxTopOffsetY;
            let didHit = false;
            let didCounter = false;
            emit(state, { type: "vfx", key: "sword_slash", x: p.x + p.dir * 11, y: p.y - 8, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "slash", x: p.x });
            const tx = Math.floor((p.x + p.dir * (HALF + 6)) / TILE);
            const ty1 = Math.floor((p.y - 3) / TILE);
            if (damageTile(state, tx, ty1, wMel.tileDamage, false))
                didHit = true;
            checkUnsupportedBoulders(state);
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, wMel.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    const isCounter = e.telegraph > 0;
                    const strikeDmg = isCounter ? Math.max(wMel.counterDamage, e.hp) : Math.max(wMel.gruntDamage, e.hp);
                    e.telegraph = 0;
                    hurtEnemy(state, e, strikeDmg, p, p.dir, wMel.knockback);
                    if (isCounter) {
                        didCounter = true;
                        emit(state, { type: "vfx", key: "parry_flash", x: e.x, y: e.y - 10, flip: false });
                        emit(state, { type: "sfx", name: "wick_exec", x: e.x });
                    }
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 10, flip: false });
                    didHit = true;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(bx, by, reach, wMel.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, bs.telegraph > 0 ? wMel.bossDamage + 4 : wMel.bossDamage, p);
                    didHit = true;
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, wMel.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "cage") {
                        breakCage(state, pr, p);
                        didHit = true;
                    }
                    else if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                        state.score += 80;
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                        didHit = true;
                    }
                    else if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.14;
                        pr.vx = p.dir * 130;
                        pr.vy = -70;
                        didHit = true;
                    }
                }
            }
            if (didHit) {
                state.hitstop = Math.max(state.hitstop, didCounter ? wMel.counterHitstop : wMel.hitstop);
                emit(state, { type: "shake", amount: didCounter ? 0.28 : wMel.shake });
            }
            p.dir = origDir;
            return;
        }
        else if (p.heroId === "indiana") {
            // Pickaxe: 1 tile reach, hits BOTH in front AND directly underfoot, digs destructible terrain & pops barrels!
            const iMel = TUNING.heroes.indiana.melee;
            p.meleeAnim = TUNING.heroes.indiana.meleeAnimDuration;
            const reach = p.w * 0.5 + iMel.reachTiles * TILE;
            const fx = p.dir > 0 ? p.x : p.x - reach;
            const fy = p.y - 17;
            const ux = p.x - 8;
            const uy = p.y - 2;
            const uw = 16;
            const uh = iMel.underfootDepthPx;
            let didHit = false;
            emit(state, { type: "vfx", key: "sword_slash", x: p.x + p.dir * 8, y: p.y - 4, flip: p.dir < 0 });
            emit(state, { type: "sfx", name: "pickaxe_dig", x: p.x });
            // Dig terrain in front AND directly underneath feet!
            const frontTx = Math.floor((p.x + p.dir * (HALF + 6)) / TILE);
            const midTy = Math.floor((p.y - 6) / TILE);
            const lowTy = Math.floor((p.y - 1) / TILE);
            const footTx = Math.floor(p.x / TILE);
            const footTy = Math.floor((p.y + 2) / TILE);
            if (damageTile(state, frontTx, midTy, iMel.tileDamage, false))
                didHit = true;
            if (lowTy !== midTy && damageTile(state, frontTx, lowTy, iMel.tileDamage, false))
                didHit = true;
            if (damageTile(state, footTx, footTy, iMel.tileDamage, false))
                didHit = true;
            checkUnsupportedBoulders(state);
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                const hitFront = rectsOverlap(fx, fy, reach, 18, e.x - e.w / 2, e.y - e.h, e.w, e.h);
                const hitUnder = rectsOverlap(ux, uy, uw, uh, e.x - e.w / 2, e.y - e.h, e.w, e.h);
                if (hitFront || hitUnder) {
                    hurtEnemy(state, e, iMel.damage, p, p.dir, iMel.knockback);
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 8, flip: false });
                    didHit = true;
                }
            }
            if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(fx, fy, reach, 18, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h) ||
                    rectsOverlap(ux, uy, uw, uh, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, iMel.bossDamage, p);
                    didHit = true;
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                const hitP = rectsOverlap(fx, fy, reach, 18, pr.x - 10, pr.y - 20, 20, 20) || rectsOverlap(ux, uy, uw, uh, pr.x - 10, pr.y - 20, 20, 20);
                if (!hitP)
                    continue;
                if (pr.type === "cage") {
                    breakCage(state, pr, p);
                    didHit = true;
                }
                else if (pr.type === "crate") {
                    pr.alive = false;
                    p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                    state.score += 80;
                    emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                    didHit = true;
                }
                else if (pr.type === "barrel") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.08;
                    emit(state, { type: "sfx", name: "ignite", x: pr.x });
                    didHit = true;
                }
                else if (pr.type === "propane") {
                    pr.lit = true;
                    pr.ignited = true;
                    pr.fuse = 0.55;
                    pr.vx = p.dir * 200;
                    didHit = true;
                }
            }
            if (didHit) {
                state.hitstop = Math.max(state.hitstop, iMel.hitstop);
                emit(state, { type: "shake", amount: iMel.shake });
            }
            p.dir = origDir;
            return;
        }
        else if (p.heroId === "judge") {
            // High-voltage stun baton: 1 tile reach, 4 hits/s, single-target shock + Stun interrupting telegraphs!
            const jMel = TUNING.heroes.judge.melee;
            p.meleeAnim = TUNING.heroes.judge.meleeAnimDuration;
            const reach = p.w * 0.5 + jMel.reachTiles * TILE;
            const bx = p.dir > 0 ? p.x : p.x - reach;
            const by = p.y + jMel.hitboxTopOffsetY;
            emit(state, { type: "sfx", name: "taser_zap", x: p.x });
            emit(state, { type: "vfx", key: "boss_zap", x: p.x + p.dir * 10, y: p.y - 9, flip: p.dir < 0 });
            let closest = null;
            let bestDist = Infinity;
            for (const e of state.enemies) {
                if (!e.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, jMel.hitboxHeight, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    const d = Math.abs(e.x - p.x);
                    if (d < bestDist) {
                        bestDist = d;
                        closest = e;
                    }
                }
            }
            if (closest) {
                STATUS.applyStun(state, "enemy", closest, { duration: jMel.stunDuration, interruptTelegraph: true });
                hurtEnemy(state, closest, jMel.damage, p, p.dir, jMel.knockback);
                emit(state, { type: "vfx", key: "boss_zap", x: closest.x, y: closest.y - 10, flip: false });
                state.hitstop = Math.max(state.hitstop, jMel.hitstop);
                emit(state, { type: "shake", amount: jMel.shake });
            }
            else if (state.boss && state.boss.alive && state.boss.active) {
                const bs = state.boss;
                if (rectsOverlap(bx, by, reach, jMel.hitboxHeight, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    hurtBoss(state, jMel.damage, p);
                    emit(state, { type: "vfx", key: "boss_zap", x: bs.x, y: bs.y - 16, flip: false });
                }
            }
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(bx, by, reach, jMel.hitboxHeight, pr.x - 10, pr.y - 20, 20, 20)) {
                    if (pr.type === "cage")
                        breakCage(state, pr, p);
                    else if (pr.type === "crate") {
                        pr.alive = false;
                        p.specialCharges = Math.min(h.maxSpecial, p.specialCharges + 1);
                        state.score += 80;
                        emit(state, { type: "sfx", name: "crate_smash", x: pr.x });
                    }
                    else if (pr.type === "barrel") {
                        pr.lit = true;
                        pr.ignited = true;
                        pr.fuse = 0.14;
                    }
                }
            }
            p.dir = origDir;
            return;
        }
        const reach = p.heroId === "neobro" ? 30 : (p.heroId === "pyrobro" ? 26 : 22);
        const meleeDmg = p.heroId === "pyrobro" ? TUNING.heroes.pyrobro.melee.turretDamage : (p.heroId === "bazooker" ? TUNING.heroes.bazooker.melee.fallbackDamage : 3);
        const tileDmg = p.heroId === "pyrobro" ? TUNING.heroes.pyrobro.melee.tileDamage : (p.heroId === "bazooker" ? TUNING.heroes.bazooker.melee.fallbackTileDamage : 1);
        const bx = p.dir > 0 ? p.x : p.x - reach;
        const by = p.y - 17;
        emit(state, { type: "vfx", key: p.heroId === "neobro" ? "parry_flash" : "sword_slash", x: p.x + p.dir * 12, y: p.y - 8, flip: p.dir < 0 });
        emit(state, { type: "sfx", name: "slash", x: p.x });
        const tx = Math.floor((p.x + p.dir * (HALF + 7)) / TILE);
        const ty1 = Math.floor((p.y - 3) / TILE);
        const ty2 = Math.floor((p.y - p.h + 4) / TILE);
        const tyFoot = Math.floor((p.y + 2) / TILE);
        const cx = Math.floor(p.x / TILE);
        damageTile(state, tx, ty1, tileDmg, false);
        if (ty2 !== ty1)
            damageTile(state, tx, ty2, tileDmg, false);
        if (getTile(state, cx, tyFoot) === T_WOOD_BRIDGE) {
            damageTile(state, cx, tyFoot, 2, false);
        }
        checkUnsupportedBoulders(state);
        for (const e of state.enemies) {
            if (!e.alive)
                continue;
            if (rectsOverlap(bx, by, reach, 18, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                hurtEnemy(state, e, meleeDmg, p, p.dir, p.heroId === "pyrobro" ? TUNING.heroes.pyrobro.melee.heavyKnockback : 170);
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
        p.dir = origDir;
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
                const d2 = (tx * TILE + HALF - cx) ** 2 + (ty * TILE + HALF - cy) ** 2;
                if (d2 <= r2) {
                    setTile(state, tx, ty, T_EMPTY, 0);
                    if ((tx + ty) % 2 === 0) {
                        emit(state, {
                            type: "debris",
                            x: tx * TILE + HALF,
                            y: ty * TILE + HALF,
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
                        const xMin = Math.max(24 * TILE, Math.round(state.camX) - 24);
                        const xMax = Math.min((state.cols - 2) * TILE, Math.round(state.camX + VIEW_W + 48));
                        const burstCount = nextBeat % 3 === 0 ? 3 : 2;
                        for (let k = 0; k < burstCount; k++) {
                            let ex = xMin + rngNext(state) * Math.max(64, xMax - xMin);
                            let ey = (12 + Math.floor(rngNext(state) * 30)) * TILE;
                            for (let probe = 0; probe < 12; probe++) {
                                const ptx = Math.floor((xMin + rngNext(state) * Math.max(64, xMax - xMin)) / TILE);
                                const pty = 6 + Math.floor(rngNext(state) * (state.rows - 9));
                                if (getTile(state, ptx, pty) !== T_EMPTY) {
                                    ex = ptx * TILE + HALF;
                                    ey = pty * TILE + HALF;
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
            const firePressed = inp.fire && !p.prevFire;
            const fireReleased = !inp.fire && p.prevFire;
            const specialPressed = inp.special && !p.prevSpecial;
            const meleePressed = inp.melee && !p.prevMelee;
            p.prevJump = !!inp.jump;
            p.prevFire = !!inp.fire;
            p.prevSpecial = !!inp.special;
            p.prevMelee = !!inp.melee;
            const wasDashActive = p.dashTimer > 0;
            if (p.invuln > 0)
                p.invuln = Math.max(0, p.invuln - dt);
            if (p.hurtTimer > 0)
                p.hurtTimer = Math.max(0, p.hurtTimer - dt);
            if (p.fireTimer > 0)
                p.fireTimer = Math.max(0, p.fireTimer - dt);
            if (p.judgeTapTimer > 0)
                p.judgeTapTimer = Math.max(0, p.judgeTapTimer - dt);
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
            if (p.releaseMomentumTimer > 0)
                p.releaseMomentumTimer = Math.max(0, p.releaseMomentumTimer - dt);
            if ((p.ladderCooldown || 0) > 0)
                p.ladderCooldown = Math.max(0, (p.ladderCooldown || 0) - dt);
            if (p.t800Timer > 0)
                p.t800Timer = Math.max(0, p.t800Timer - dt);
            if (p.mozWindowTimer > 0) {
                p.mozWindowTimer = Math.max(0, p.mozWindowTimer - dt);
                if (p.mozWindowTimer === 0)
                    p.mozCount = 0;
            }
            if (p.whipFx) {
                p.whipFx.timer -= dt;
                if (p.whipFx.timer <= 0)
                    p.whipFx = null;
            }
            if (p.wickTraceFx && p.wickTraceFx.length > 0) {
                for (let wi = p.wickTraceFx.length - 1; wi >= 0; wi--) {
                    p.wickTraceFx[wi].timer -= dt;
                    if (p.wickTraceFx[wi].timer <= 0)
                        p.wickTraceFx.splice(wi, 1);
                }
            }
            // John Wick Gun-Fu follow-up auto headshot fires the instant roll finishes!
            if (wasDashActive && p.dashTimer <= 0 && p.wickFollowupPending && p.heroId === "wickbro" && p.alive) {
                p.wickFollowupPending = false;
                fireWickAutoFollowup(state, p);
            }
            const physCfg = TUNING.physics;
            if (p.specialCharges < h.maxSpecial) {
                p.specialRefill += dt;
                if (p.specialRefill >= physCfg.specialRefillInterval) {
                    p.specialRefill = 0;
                    p.specialCharges += 1;
                }
            }
            const pStatusRes = STATUS.updatePlayerStatuses(state, p, dt, {
                getTile,
                hurtPlayer,
                emit,
                tileSize: TILE,
                emptyTile: T_EMPTY,
                woodTile: T_WOOD,
                woodBridgeTile: T_WOOD_BRIDGE,
                dirtTile: T_DIRT,
                stoneTile: T_STONE,
            });
            const isHijacked = HIJACK.stepHijack(state, p, dt, { moveAndCollide, emit });
            const lockViewBounds = { camX: state.camX, camY: state.camY, viewW: VIEW_W, viewH: VIEW_H };
            if (!isHijacked) {
                const recoilInfo = IMPULSE.stepPlayerRecoil(p, dt);
                const swinging = !pStatusRes.stunned && GRAPPLE.stepGrapple(state, p, dt, {
                    getTile,
                    isSolidTile,
                    moveAndCollide,
                    emit,
                });
                if (!swinging) {
                    // Horizontal input (disabled briefly while stunned)
                    let move = 0;
                    if (!pStatusRes.stunned) {
                        if (inp.left)
                            move -= 1;
                        if (inp.right)
                            move += 1;
                    }
                    if (move !== 0)
                        p.dir = move;
                    const baseAccel = p.onGround ? physCfg.groundAccel : physCfg.airAccel;
                    const preserveAirInertia = p.releaseMomentumTimer > 0 || recoilInfo.active;
                    const accel = preserveAirInertia ? baseAccel * recoilInfo.inputBlend : baseAccel;
                    const chargeSlow = (p.heroId === "robocop" && p.auto9Charging && p.auto9ChargeTime >= TUNING.heroes.robocop.primary.chargeThreshold)
                        ? TUNING.heroes.robocop.primary.chargeSpeedFactor
                        : 1.0;
                    const targetVx = move * h.speed * chargeSlow;
                    if (p.dashTimer <= 0 && (!preserveAirInertia || move !== 0 || Math.abs(p.vx) <= h.speed)) {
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
                    if (!pStatusRes.stunned && (p.ladderCooldown || 0) <= 0 && onAnyLad && (inp.up || inp.down || p.onLadder)) {
                        if (p.onGround && inp.down && !onLadFeet)
                            p.onLadder = false;
                        else
                            p.onLadder = true;
                    }
                    else if (!onAnyLad || (p.ladderCooldown || 0) > 0) {
                        p.onLadder = false;
                    }
                    // Coyote Time & Jump Buffer (all externalized in TUNING.physics)
                    if (p.onGround || p.onLadder)
                        p.coyote = physCfg.coyoteTime;
                    else
                        p.coyote = Math.max(0, p.coyote - dt);
                    if (!pStatusRes.stunned && p.restoreInputGrace <= 0 && (jumpPressed || inp.jumpPressed))
                        p.jumpBuf = physCfg.jumpBuffer;
                    else
                        p.jumpBuf = Math.max(0, p.jumpBuf - dt);
                    inp.jumpPressed = false;
                    // Drop through one-way scaffold or wood bridge with Down + Jump
                    if (!pStatusRes.stunned && inp.down && jumpPressed && p.onGround) {
                        const below = getTile(state, centerTx, Math.floor((p.y + 2) / TILE));
                        if (below === T_SCAFFOLD || below === T_WOOD_BRIDGE) {
                            p.dropTimer = physCfg.dropThroughTime;
                            p.jumpBuf = 0;
                            p.y += 2;
                        }
                    }
                    // Wall Climb UP when hugging vertical wall + holding Up (so players never get stuck in bombed pits!)
                    const wantsWallClimb = !pStatusRes.stunned && !p.onLadder && !p.onGround && p.onWall !== 0 && inp.up && move === p.onWall;
                    p.wallClimbing = wantsWallClimb;
                    // Jump / Ladder Jump / Wall-jump
                    if (p.jumpBuf > 0 && !pStatusRes.stunned) {
                        if (p.onLadder) {
                            if (inp.jumpSource === "space" || inp.jumpSource === "touch" || atLadderTop) {
                                p.vy = h.jumpVel;
                                p.onLadder = false;
                                p.ladderCooldown = physCfg.ladderJumpCooldown;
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
                            p.vy = h.jumpVel * physCfg.wallJumpFactor;
                            p.vx = -p.onWall * physCfg.wallJumpPushVx;
                            p.dir = -p.onWall;
                            p.jumpBuf = 0;
                            emit(state, { type: "sfx", name: "jump", x: p.x });
                        }
                    }
                    // Smooth vault jump when climbing right over the highest rung of a ladder
                    if (!pStatusRes.stunned && p.onLadder && inp.up && atLadderTop && p.y <= topLadTy * TILE + 5 && !isSolidTile(getTile(state, centerTx, topLadTy - 1))) {
                        p.vy = h.jumpVel * physCfg.ladderVaultFactor;
                        p.onLadder = false;
                        p.ladderCooldown = physCfg.ladderJumpCooldown;
                        p.coyote = 0;
                        emit(state, { type: "sfx", name: "jump", x: p.x });
                    }
                    // Variable jump cut
                    if (!inp.jump && !p.wallClimbing && !p.onLadder && p.vy < physCfg.jumpCutThresholdVy) {
                        p.vy *= physCfg.jumpCutDamping;
                    }
                    // Gravity (scaled by sustained recoil hover) / Wall climb / Wall slide / Ladder
                    if (p.onLadder) {
                        p.vy = inp.up ? -physCfg.ladderSpeed : (inp.down ? physCfg.ladderSpeed : 0);
                    }
                    else if (p.wallClimbing) {
                        p.vy = physCfg.wallClimbSpeed;
                        if (state.tick % 9 === 0) {
                            emit(state, { type: "debris", x: p.x + p.onWall * 6, y: p.y - 6, kind: "dust", count: 1 });
                        }
                    }
                    else {
                        p.vy += physCfg.gravity * recoilInfo.gravityScale * dt;
                        if (p.onWall !== 0 && p.vy > 0 && (move === p.onWall || inp.down)) {
                            p.vy = inp.down ? Math.min(p.vy, physCfg.wallFastSlideMaxVy) : Math.min(p.vy, physCfg.wallSlideMaxVy);
                            if (state.tick % 8 === 0) {
                                emit(state, { type: "debris", x: p.x + p.onWall * 6, y: p.y - 6, kind: "dust", count: 1 });
                            }
                        }
                        if (p.vy > recoilInfo.maxFallSpeed)
                            p.vy = recoilInfo.maxFallSpeed;
                    }
                    const wasWallClimbing = p.wallClimbing;
                    const climbWallDir = p.onWall;
                    moveAndCollide(state, p, dt, p.dropTimer > 0);
                    // Ledge mantle assist at top of vertical wall while climbing
                    if (wasWallClimbing && p.onWall === 0 && !p.onGround && p.vy < 0 && climbWallDir !== 0) {
                        p.vx = climbWallDir * physCfg.ledgeMantleVx;
                        p.vy = physCfg.ledgeMantleVy;
                    }
                    if (p.onGround && Math.abs(p.vx) > 10)
                        p.anim += dt * 11;
                    else if (p.wallClimbing)
                        p.anim += dt * 9;
                    else
                        p.anim += dt * 2.4;
                }
            }
            // Hazard tiles (spikes / lava) & lethal abyss (T-800 ignores lava/spikes, still dies in abyss!)
            const ft = getTile(state, Math.floor(p.x / TILE), Math.floor((p.y - 2) / TILE));
            if (ft === T_SPIKE || ft === T_LAVA) {
                if ((p.t800Timer || 0) <= 0) {
                    hurtPlayer(state, p, 1, -p.dir);
                    p.vy = -190;
                }
            }
            if (p.y > state.rows * TILE + 8) {
                hurtPlayer(state, p, 999, 0, { ignoreT800: true });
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
            // Combat actions & Multi-Target Locker updates (suppressed while stunned, hijacking, or in restore grace)
            if (p.weaponBloom > 0 && (!inp.fire || isHijacked || pStatusRes.stunned)) {
                p.weaponBloom = Math.max(0, p.weaponBloom - TUNING.heroes.rambone.primary.bloomDecayPerSec * dt);
            }
            if (!p.lockScanActive) {
                LOCKER.stepLocks(state, p, dt, lockViewBounds);
            }
            // Robocop 0.4s red scan sweep revealing up to 5 distinct enemies sequentially -> fire homing salvo!
            if (p.heroId === "robocop" && p.lockScanActive) {
                const sCfg = TUNING.heroes.robocop.special;
                p.lockScanElapsed += dt;
                const freshList = LOCKER.scanTargets(state, p, lockViewBounds, {
                    maxTargets: sCfg.maxTargets,
                    maxStacksPerTarget: 1,
                    allowRepeat: false,
                    includeBoss: true,
                    includeProps: [],
                });
                if (freshList.length > 0)
                    p.lockScanTargets = freshList.slice(0, sCfg.maxTargets);
                const revealCount = Math.min(p.lockScanTargets.length, Math.max(1, 1 + Math.floor((p.lockScanElapsed / sCfg.scanDuration) * Math.max(1, p.lockScanTargets.length))));
                if (p.targetLocks) {
                    const prevLen = p.targetLocks.targets.length;
                    p.targetLocks.targets = p.lockScanTargets.slice(0, revealCount);
                    if (p.targetLocks.targets.length > prevLen) {
                        emit(state, { type: "sfx", name: "lock_on", x: p.x });
                    }
                }
                if (p.lockScanElapsed >= sCfg.scanDuration) {
                    p.lockScanActive = false;
                    const queued = LOCKER.consumeLocks(p, true);
                    p.lockSalvoQueue = queued;
                    p.lockSalvoTimer = 0;
                    if (queued.length === 0) {
                        // Fallback single forward seeker if viewport had zero enemies
                        const effDir = GRAPPLE.getWallSkillDir(p, h, "special");
                        spawnBullet(state, {
                            x: p.x + effDir * 10, y: p.y - 12, vx: effDir * sCfg.missileSpeed, vy: -20,
                            dmg: sCfg.missileDamage, fromPlayer: true, ownerId: p.userId, kind: "homing",
                            life: sCfg.missileLife, radius: sCfg.missileRadius, homing: { preset: "swarm_missile" },
                        });
                        emit(state, { type: "sfx", name: "robocop_ap", x: p.x });
                    }
                }
            }
            if (p.heroId === "robocop" && p.lockSalvoQueue && p.lockSalvoQueue.length > 0) {
                if (!p.alive || pStatusRes.stunned) {
                    p.lockSalvoQueue = [];
                }
                else {
                    p.lockSalvoTimer -= dt;
                    while (p.lockSalvoQueue.length > 0 && p.lockSalvoTimer <= 0) {
                        const nextTgt = p.lockSalvoQueue.shift();
                        fireRobocopLockSalvo(state, p, nextTgt);
                        p.lockSalvoTimer += TUNING.heroes.robocop.special.salvoInterval;
                    }
                }
            }
            // Robocop active burst emitter (tap 3-round or charged 4..15 piercing AP rounds)
            if (p.heroId === "robocop" && p.auto9BurstRemaining > 0) {
                if (!p.alive || pStatusRes.stunned) {
                    p.auto9BurstRemaining = 0;
                }
                else {
                    p.auto9BurstTimer -= dt;
                    while (p.auto9BurstRemaining > 0 && p.auto9BurstTimer <= 0) {
                        const effDir = GRAPPLE.getWallSkillDir(p, h, "primary");
                        fireRobocopRound(state, p, effDir, p.auto9BurstMode);
                        p.auto9BurstRemaining -= 1;
                        p.auto9BurstTimer += p.auto9BurstMode === "ap"
                            ? TUNING.heroes.robocop.primary.apBurstInterval
                            : TUNING.heroes.robocop.primary.tapBurstInterval;
                    }
                }
            }
            if (p.heroId === "governator" && (!inp.fire || isHijacked || pStatusRes.stunned || !GRAPPLE.canUseWallSkill(h, "primary", p))) {
                p.minigunSpin = Math.max(0, p.minigunSpin - TUNING.heroes.governator.primary.spinDownRate * dt);
            }
            if (!isHijacked && !pStatusRes.stunned && p.restoreInputGrace <= 0) {
                if (p.heroId === "governator") {
                    const gCfg = TUNING.heroes.governator.primary;
                    if (inp.fire && GRAPPLE.canUseWallSkill(h, "primary", p)) {
                        const prevSpin = p.minigunSpin;
                        p.minigunSpin = Math.min(gCfg.spinUpTime, p.minigunSpin + dt);
                        if (prevSpin === 0 && p.minigunSpin > 0)
                            emit(state, { type: "sfx", name: "minigun_spin", x: p.x });
                        if (p.minigunSpin >= gCfg.spinUpTime && p.fireTimer <= 0) {
                            performPrimary(state, p);
                        }
                    }
                }
                else if (p.heroId === "robocop") {
                    const rCfg = TUNING.heroes.robocop.primary;
                    if (GRAPPLE.canUseWallSkill(h, "primary", p)) {
                        if (firePressed && p.auto9BurstRemaining <= 0) {
                            p.auto9Charging = true;
                            p.auto9ChargeTime = 0;
                            p.auto9ChargeSfxTimer = rCfg.chargeThreshold;
                        }
                        else if (inp.fire && p.auto9Charging) {
                            p.auto9ChargeTime = Math.min(rCfg.maxChargeTime, p.auto9ChargeTime + dt);
                            if (p.auto9ChargeTime >= rCfg.chargeThreshold) {
                                p.auto9ChargeSfxTimer -= dt;
                                if (p.auto9ChargeSfxTimer <= 0) {
                                    p.auto9ChargeSfxTimer = 0.24;
                                    emit(state, { type: "sfx", name: "robocop_charge", x: p.x });
                                    emit(state, { type: "sparks", x: p.x + p.dir * 10, y: p.y - 9, count: 2, dirX: p.dir });
                                }
                            }
                        }
                        if (fireReleased && p.auto9Charging) {
                            p.auto9Charging = false;
                            if (p.auto9ChargeTime < rCfg.chargeThreshold) {
                                p.auto9BurstMode = "tap";
                                p.auto9BurstRemaining = rCfg.tapBurstCount;
                                p.auto9BurstTimer = 0;
                            }
                            else {
                                const ratio = clamp((p.auto9ChargeTime - rCfg.chargeThreshold) / (rCfg.maxChargeTime - rCfg.chargeThreshold), 0, 1);
                                p.auto9BurstMode = "ap";
                                p.auto9BurstRemaining = Math.round(rCfg.apMinCount + ratio * (rCfg.apMaxCount - rCfg.apMinCount));
                                p.auto9BurstTimer = 0;
                            }
                            p.auto9ChargeTime = 0;
                        }
                    }
                    else {
                        p.auto9Charging = false;
                        p.auto9ChargeTime = 0;
                    }
                }
                else if (p.heroId === "judge") {
                    const jCfg = TUNING.heroes.judge;
                    if (firePressed && p.judgeTapTimer <= 0) {
                        performPrimary(state, p);
                        p.judgeTapTimer = jCfg.tapFireCd;
                        p.fireTimer = jCfg.holdFireCd;
                    }
                    else if (inp.fire && p.fireTimer <= 0) {
                        performPrimary(state, p);
                        p.judgeTapTimer = jCfg.tapFireCd;
                    }
                }
                else {
                    if (inp.fire && p.fireTimer <= 0)
                        performPrimary(state, p);
                }
                if ((specialPressed || inp.specialPressed) && p.specialTimer <= 0)
                    performSpecial(state, p);
                if ((meleePressed || inp.meleePressed) && p.meleeTimer <= 0)
                    performMelee(state, p);
            }
            else if (p.heroId === "robocop" && p.auto9Charging) {
                p.auto9Charging = false;
                p.auto9ChargeTime = 0;
            }
            if (p.heroId === "rambone" && p.cookActive) {
                const sCfg = TUNING.heroes.rambone.special;
                p.cookElapsed += dt;
                const cookRemaining = sCfg.fuseSeconds - p.cookElapsed;
                if (!p.alive || pStatusRes.stunned) {
                    throwRamboneGrenade(state, p, Math.max(sCfg.minReleaseFuse, cookRemaining), true);
                }
                else if (cookRemaining <= 0) {
                    p.cookActive = false;
                    p.cookElapsed = 0;
                    p.specialTimer = h.specialCd;
                    explode(state, p.x, p.y - 8, sCfg.blastRadiusTiles * TILE, sCfg.blastDamage, p.userId, false, {
                        jaggedEdge: sCfg.jaggedEdge,
                        coreClearRatio: sCfg.coreClearRatio,
                        corpseImpulse: sCfg.corpseImpulse,
                        corpseLiftVy: sCfg.corpseLiftVy,
                        barrelImpulse: sCfg.barrelImpulse,
                        barrelLiftVy: sCfg.barrelLiftVy,
                        barrelChainFuse: sCfg.barrelChainFuse,
                        selfDamage: sCfg.overcookSelfDamage,
                    });
                }
                else if (!inp.special) {
                    throwRamboneGrenade(state, p, cookRemaining, false);
                }
            }
            if (p.heroId === "bazooker" && p.salvoRemaining > 0) {
                if (!p.alive || pStatusRes.stunned) {
                    p.salvoRemaining = 0;
                    p.salvoTimer = 0;
                }
                else {
                    p.salvoTimer -= dt;
                    if (p.salvoTimer <= 0) {
                        const sCfg = TUNING.heroes.bazooker.special;
                        const effDir = GRAPPLE.getWallSkillDir(p, h, "special");
                        const basePitch = sCfg.pitchAnglesDeg[p.salvoIdx % sCfg.pitchAnglesDeg.length] || 0;
                        const pitch = basePitch + (rngNext(state) - 0.5) * sCfg.pitchJitterDeg;
                        fireBazookerRocket(state, p, effDir, pitch, true);
                        p.salvoRemaining -= 1;
                        p.salvoIdx += 1;
                        p.salvoTimer = p.salvoRemaining > 0 ? sCfg.salvoInterval : 0;
                    }
                }
            }
            inp.specialPressed = false;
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
                if (rectsOverlap(b.x - HALF + 1, b.y - TILE + 1, TILE - 2, TILE - 2, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                    b.hitIds.push(e.id);
                    hurtEnemy(state, e, 12, null, b.x <= e.x ? 1 : -1, 120);
                    emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 8, flip: false });
                    emit(state, { type: "shake", amount: 0.35 });
                }
            }
            // Crush boss if hit
            if (state.boss && state.boss.alive && !b.hitIds.includes(state.boss.id)) {
                const bs = state.boss;
                if (rectsOverlap(b.x - HALF + 1, b.y - TILE + 1, TILE - 2, TILE - 2, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                    b.hitIds.push(bs.id);
                    hurtBoss(state, 16, null);
                    emit(state, { type: "debris", x: b.x, y: b.y - HALF, kind: "stone", count: 8 });
                    state.boulders.splice(i, 1);
                    continue;
                }
            }
            // Smash props (barrels, cages, mines)
            for (const pr of state.props) {
                if (!pr.alive)
                    continue;
                if (rectsOverlap(b.x - HALF, b.y - TILE, TILE, TILE, pr.x - 8, pr.y - 16, 16, 16)) {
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
                    if (rectsOverlap(b.x - HALF + 1, b.y - TILE + 1, TILE - 2, TILE - 2, p.x - p.w / 2, p.y - p.h, p.w, p.h)) {
                        b.hitIds.push(pKey);
                        hurtPlayer(state, p, 2, p.x >= b.x ? 1 : -1, { ignoreT800: true });
                        emit(state, { type: "vfx", key: "cartoon_pow", x: p.x, y: p.y - 8, flip: false });
                    }
                }
            }
            // Tile ground check & crushing dirt/wood below
            const btx = Math.floor(b.x / TILE);
            const bty = Math.floor(b.y / TILE);
            const below = getTile(state, btx, bty);
            if ((below === T_DIRT || below === T_WOOD || below === T_WOOD_BRIDGE) && b.vy >= 95 && b.crushedTiles < 6) {
                setTile(state, btx, bty, T_EMPTY, 0);
                emit(state, {
                    type: "debris",
                    x: btx * TILE + HALF,
                    y: bty * TILE + HALF,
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
                if (pr.type === "propane" && !pr.impactDetonate) {
                    pr.x += pr.vx * dt;
                    pr.y += pr.vy * dt;
                    pr.vy += 120 * dt;
                    if (isSolidTile(getTile(state, Math.floor(pr.x / TILE), Math.floor((pr.y - 6) / TILE)))) {
                        pr.fuse = 0;
                    }
                }
                else if (pr.type === "barrel" || (pr.type === "propane" && pr.impactDetonate)) {
                    const phys = TUNING.physics;
                    pr.vy += phys.barrelGravity * dt;
                    const nx = pr.x + pr.vx * dt;
                    const ny = pr.y + pr.vy * dt;
                    const sideTx = Math.floor((nx + (pr.vx >= 0 ? 5 : -5)) / TILE);
                    const midTy = Math.floor((pr.y - 6) / TILE);
                    if (isSolidTile(getTile(state, sideTx, midTy))) {
                        if (pr.impactDetonate) {
                            pr.x = nx;
                            pr.fuse = 0;
                        }
                        else {
                            pr.vx = -pr.vx * phys.barrelAirBounce;
                        }
                    }
                    else {
                        pr.x = nx;
                    }
                    const footTy = Math.floor(ny / TILE);
                    const headTy = Math.floor((ny - 12) / TILE);
                    const curTx = Math.floor(pr.x / TILE);
                    if (pr.vy >= 0 && isSupportTile(getTile(state, curTx, footTy))) {
                        if (pr.impactDetonate) {
                            pr.y = footTy * TILE;
                            pr.fuse = 0;
                        }
                        else {
                            pr.y = footTy * TILE;
                            if (Math.abs(pr.vy) > phys.grenadeStopSpeedVy) {
                                pr.vy = -pr.vy * phys.barrelAirBounce;
                                pr.vx *= phys.barrelFriction;
                            }
                            else {
                                pr.vy = 0;
                                pr.vx *= phys.barrelFriction;
                                pr.vrot = 0;
                            }
                        }
                    }
                    else if (pr.vy < 0 && isSolidTile(getTile(state, curTx, headTy))) {
                        if (pr.impactDetonate) {
                            pr.y = ny;
                            pr.fuse = 0;
                        }
                        else {
                            pr.y = (headTy + 1) * TILE + 12;
                            pr.vy = -pr.vy * phys.barrelAirBounce;
                        }
                    }
                    else {
                        pr.y = ny;
                    }
                    if (pr.impactDetonate && pr.fuse > 0) {
                        for (const e of state.enemies) {
                            if (!e.alive)
                                continue;
                            if (rectsOverlap(pr.x - 6, pr.y - 14, 12, 14, e.x - e.w / 2, e.y - e.h, e.w, e.h)) {
                                pr.fuse = 0;
                                break;
                            }
                        }
                        if (pr.fuse > 0 && state.boss && state.boss.alive) {
                            const bs = state.boss;
                            if (rectsOverlap(pr.x - 6, pr.y - 14, 12, 14, bs.x - bs.w / 2, bs.y - bs.h, bs.w, bs.h)) {
                                pr.fuse = 0;
                            }
                        }
                        if (pr.fuse > 0) {
                            for (const other of state.props) {
                                if (!other.alive || other.id === pr.id)
                                    continue;
                                if ((other.type === "barrel" || other.type === "propane" || other.type === "mine" || other.type === "cage") && Math.hypot(pr.x - other.x, pr.y - other.y) < 15) {
                                    pr.fuse = 0;
                                    break;
                                }
                            }
                        }
                    }
                    pr.rot = (pr.rot || 0) + (pr.vrot || 0) * dt;
                }
                if (pr.fuse <= 0) {
                    pr.alive = false;
                    const bOpts = pr.impactDetonate
                        ? {
                            launchEnemies: true,
                            enemyLaunchSpeed: TUNING.heroes.bazooker.primary.enemyLaunchSpeed,
                            enemyLaunchLiftVy: TUNING.heroes.bazooker.primary.enemyLaunchLiftVy,
                            barrelImpulse: TUNING.heroes.bazooker.primary.barrelImpulse,
                            barrelLiftVy: TUNING.heroes.bazooker.primary.barrelLiftVy,
                            corpseImpulse: TUNING.heroes.bazooker.primary.corpseImpulse,
                            corpseLiftVy: TUNING.heroes.bazooker.primary.corpseLiftVy,
                        }
                        : undefined;
                    explode(state, pr.x, pr.y - 8, pr.type === "mine" ? 32 : 42, pr.type === "mine" ? 5 : 8, pr.ownerId || null, pr.type === "barrel" || !!pr.impactDetonate, bOpts);
                }
            }
        }
        // --- Update Enemy Corpses (radially launched by explosions, gravity + bouncing) ---
        for (let i = state.corpses.length - 1; i >= 0; i--) {
            const c = state.corpses[i];
            c.life -= dt;
            if (c.life <= 0) {
                state.corpses.splice(i, 1);
                continue;
            }
            const phys = TUNING.physics;
            const supported = isSupportTile(getTile(state, Math.floor(c.x / TILE), Math.floor((c.y + 1) / TILE)));
            if (!supported)
                c.onGround = false;
            if (!c.onGround) {
                c.vy = Math.min(phys.maxFallSpeed, c.vy + phys.corpseGravity * dt);
                c.vx *= Math.pow(phys.corpseAirDrag, dt * 60);
                const nx = c.x + c.vx * dt;
                const ny = c.y + c.vy * dt;
                const sideTx = Math.floor((nx + (c.vx >= 0 ? 4 : -4)) / TILE);
                const sideTy = Math.floor((c.y - 5) / TILE);
                if (isSolidTile(getTile(state, sideTx, sideTy))) {
                    c.vx = -c.vx * phys.corpseWallBounce;
                }
                else {
                    c.x = nx;
                }
                const footTy = Math.floor(ny / TILE);
                const hitFoot = getTile(state, Math.floor(c.x / TILE), footTy);
                if (c.vy >= 0 && (isSolidTile(hitFoot) || hitFoot === T_WOOD_BRIDGE || hitFoot === T_SCAFFOLD)) {
                    c.y = footTy * TILE;
                    if (Math.abs(c.vy) > phys.grenadeStopSpeedVy * 2) {
                        c.vy = -c.vy * phys.corpseGroundBounce;
                        c.vx *= phys.corpseGroundFriction;
                        c.vrot *= 0.65;
                    }
                    else {
                        c.vy = 0;
                        c.vx *= phys.corpseGroundFriction;
                        c.vrot = 0;
                        c.rot = 0;
                        c.onGround = true;
                    }
                }
                else {
                    c.y = ny;
                }
                c.rot += c.vrot * dt;
            }
            else {
                c.vx *= Math.pow(phys.corpseGroundFriction, dt * 15);
                if (Math.abs(c.vx) > 4) {
                    const nx = c.x + c.vx * dt;
                    if (!isSolidTile(getTile(state, Math.floor(nx / TILE), Math.floor((c.y - 5) / TILE)))) {
                        c.x = nx;
                    }
                    else {
                        c.vx = 0;
                    }
                }
                else {
                    c.vx = 0;
                }
            }
        }
        // --- Update Grenades / C4 / Molotov ---
        for (let i = state.grenades.length - 1; i >= 0; i--) {
            const gr = state.grenades[i];
            gr.fuse -= dt;
            if (!gr.stuck) {
                const phys = TUNING.physics;
                const wBounce = gr.wallRestitution ?? phys.grenadeDefaultWallBounce;
                const gBounce = gr.groundRestitution ?? phys.grenadeDefaultGroundBounce;
                const gFric = gr.groundFriction ?? phys.grenadeDefaultFriction;
                gr.vy += phys.grenadeGravity * dt;
                const nx = gr.x + gr.vx * dt;
                const ny = gr.y + gr.vy * dt;
                const sideTx = Math.floor((nx + (gr.vx >= 0 ? 2 : -2)) / TILE);
                const curTy = Math.floor(gr.y / TILE);
                if (isSolidTile(getTile(state, sideTx, curTy))) {
                    if (gr.kind === "flare") {
                        gr.vx = -gr.vx * 0.35;
                        gr.x = (gr.vx < 0 ? sideTx * TILE - 2.1 : (sideTx + 1) * TILE + 2.1);
                    }
                    else if (gr.sticky) {
                        gr.stuck = true;
                        gr.vx = 0;
                        gr.vy = 0;
                    }
                    else if (gr.kind === "molotov") {
                        gr.fuse = 0;
                    }
                    else {
                        gr.vx = -gr.vx * wBounce;
                        gr.x = (gr.vx < 0 ? sideTx * TILE - 2.1 : (sideTx + 1) * TILE + 2.1);
                        if (Math.abs(gr.vx) > 35 && (gr.bouncedCount || 0) < 4) {
                            gr.bouncedCount = (gr.bouncedCount || 0) + 1;
                            emit(state, { type: "sfx", name: "grenade_bounce", x: gr.x });
                            emit(state, { type: "sparks", x: gr.x, y: gr.y, count: 2, dirX: gr.vx >= 0 ? 1 : -1 });
                        }
                    }
                }
                else {
                    gr.x = nx;
                }
                const hitTx = Math.floor(gr.x / TILE);
                const hitTy = Math.floor((ny + (gr.vy >= 0 ? 2 : -2)) / TILE);
                const hitTile = getTile(state, hitTx, hitTy);
                const hitOneWay = (hitTile === T_SCAFFOLD || hitTile === T_WOOD_BRIDGE) && gr.vy > 0 && gr.y <= hitTy * TILE + 3;
                if (isSolidTile(hitTile) || hitOneWay) {
                    if (gr.kind === "flare") {
                        if (gr.vy >= 0 || hitOneWay) {
                            gr.y = hitTy * TILE - 1;
                            gr.stuck = true;
                            gr.vx = 0;
                            gr.vy = 0;
                            if (!gr.landed) {
                                gr.landed = true;
                                gr.fuse = gr.airstrikeDelay ?? TUNING.heroes.falcon.special.airstrikeDelay;
                                emit(state, { type: "sfx", name: "lock_on", x: gr.x });
                            }
                        }
                        else {
                            gr.y = (hitTy + 1) * TILE + 2.1;
                            gr.vy = -gr.vy * 0.3;
                        }
                    }
                    else if (gr.sticky) {
                        gr.stuck = true;
                        gr.vx = 0;
                        gr.vy = 0;
                    }
                    else if (gr.kind === "molotov") {
                        if (hitOneWay || isSolidTile(hitTile))
                            gr.y = Math.min(gr.y, hitTy * TILE);
                        gr.fuse = 0;
                    }
                    else if (gr.vy < 0) {
                        gr.y = (hitTy + 1) * TILE + 2.1;
                        gr.vy = -gr.vy * gBounce;
                    }
                    else {
                        gr.y = hitTy * TILE - 2.1;
                        if (Math.abs(gr.vy) > phys.grenadeStopSpeedVy) {
                            gr.vy = -gr.vy * gBounce;
                            gr.vx *= gFric;
                            if (Math.abs(gr.vy) > 40 && (gr.bouncedCount || 0) < 5) {
                                gr.bouncedCount = (gr.bouncedCount || 0) + 1;
                                emit(state, { type: "sfx", name: "grenade_bounce", x: gr.x });
                            }
                        }
                        else {
                            gr.vy = 0;
                            gr.vx *= gFric;
                            if (Math.abs(gr.vx) < phys.grenadeStopSpeedVx)
                                gr.vx = 0;
                        }
                    }
                }
                else {
                    gr.y = ny;
                }
                if (gr.kind === "molotov" && gr.fuse > 0) {
                    for (const e of state.enemies) {
                        if (e.alive && Math.abs(gr.x - e.x) <= e.w * 0.6 + 4 && gr.y >= e.y - e.h - 3 && gr.y <= e.y + 3) {
                            gr.fuse = 0;
                            break;
                        }
                    }
                    if (gr.fuse > 0) {
                        for (const pr of state.props) {
                            if (pr.alive && (pr.type === "barrel" || pr.type === "propane") && Math.hypot(gr.x - pr.x, gr.y - (pr.y - 7)) < 12) {
                                gr.fuse = 0;
                                break;
                            }
                        }
                    }
                }
            }
            if (gr.fuse <= 0) {
                state.grenades.splice(i, 1);
                if (gr.kind === "molotov") {
                    const nCfg = TUNING.heroes.pyrobro.special;
                    const napalmRad = gr.blastRadius || nCfg.blastRadiusTiles * TILE;
                    const bDelay = gr.barrelIgniteDelay ?? nCfg.barrelIgniteDelay;
                    explode(state, gr.x, gr.y, napalmRad, gr.blastDmg ?? nCfg.blastDamage, gr.ownerId, false, { barrelChainFuse: bDelay });
                    for (const e of state.enemies) {
                        if (!e.alive)
                            continue;
                        if (Math.hypot(e.x - gr.x, (e.y - e.h * 0.5) - gr.y) <= napalmRad + 10) {
                            STATUS.applyBurning(state, "enemy", e, { duration: gr.napalmBurnDuration ?? nCfg.napalmBurnDuration, sourceId: gr.ownerId });
                            STATUS.applyFear(state, e, { duration: gr.napalmFearDuration ?? nCfg.napalmFearDuration, sourceX: gr.x });
                        }
                    }
                    STATUS.spawnNapalmCarpet(state, gr.x, gr.y, gr.ownerId, {
                        widthTiles: gr.napalmWidthTiles ?? nCfg.napalmWidthTiles,
                        scanUpTiles: nCfg.napalmVerticalScanUp,
                        scanDownTiles: nCfg.napalmVerticalScanDown,
                        duration: gr.napalmDuration ?? nCfg.napalmDuration,
                        coreRadius: nCfg.napalmCoreRadius,
                        burnDuration: gr.napalmBurnDuration ?? nCfg.napalmBurnDuration,
                        fearDuration: gr.napalmFearDuration ?? nCfg.napalmFearDuration,
                        dpsDamage: nCfg.napalmDpsDamage,
                        tickInterval: nCfg.napalmTickInterval,
                        barrelIgniteDelay: bDelay,
                    }, {
                        getTile,
                        isSupportTile,
                        isDestructibleTile,
                        emptyTile: T_EMPTY,
                    });
                    emit(state, { type: "vfx", key: "barrel_explosion", x: gr.x, y: gr.y + 4, flip: false });
                    emit(state, { type: "sparks", x: gr.x, y: gr.y - 4, count: 14, dirX: 0 });
                }
                else if (gr.kind === "flare") {
                    const aCfg = TUNING.heroes.falcon.special;
                    state.airstrikes.push({
                        id: state.nextId++,
                        targetX: gr.x,
                        targetY: gr.y,
                        dir: gr.airDir || 1,
                        ownerId: gr.ownerId,
                        remaining: gr.airstrikeCount ?? aCfg.missileCount,
                        timer: 0,
                        idx: 0,
                    });
                    emit(state, { type: "sfx", name: "lock_on", x: gr.x });
                    emit(state, { type: "sparks", x: gr.x, y: gr.y - 4, count: 12, dirX: 0 });
                }
                else if (gr.kind === "c4") {
                    explode(state, gr.x, gr.y, 46, 12, gr.ownerId, true);
                }
                else if (gr.jaggedEdge || gr.corpseImpulse || gr.barrelImpulse) {
                    const sCfg = TUNING.heroes.rambone.special;
                    explode(state, gr.x, gr.y, gr.blastRadius || sCfg.blastRadiusTiles * TILE, gr.blastDmg || sCfg.blastDamage, gr.ownerId, false, {
                        jaggedEdge: gr.jaggedEdge,
                        coreClearRatio: sCfg.coreClearRatio,
                        corpseImpulse: gr.corpseImpulse,
                        corpseLiftVy: sCfg.corpseLiftVy,
                        barrelImpulse: gr.barrelImpulse,
                        barrelLiftVy: sCfg.barrelLiftVy,
                        barrelChainFuse: sCfg.barrelChainFuse,
                    });
                }
                else {
                    explode(state, gr.x, gr.y, gr.blastRadius || 38, gr.blastDmg || 8, gr.ownerId, false);
                }
            }
        }
        // --- Update Tactical Airstrikes (4 descending diagonal high-explosive missiles piercing roofs down!) ---
        for (let i = state.airstrikes.length - 1; i >= 0; i--) {
            const as = state.airstrikes[i];
            const aCfg = TUNING.heroes.falcon.special;
            as.timer -= dt;
            while (as.remaining > 0 && as.timer <= 0) {
                const offX = aCfg.missileOffsetsX[as.idx % aCfg.missileOffsetsX.length] || 0;
                const spawnY = Math.max(6, state.camY - aCfg.missileSpawnPadAboveCam);
                const vx = as.dir * aCfg.missileVx;
                const vy = aCfg.missileVy;
                const flightTime = Math.max(0.05, (as.targetY - spawnY) / vy);
                const spawnX = clamp(as.targetX + offX - vx * flightTime, TILE + 8, (state.cols - 1) * TILE - 8);
                spawnBullet(state, {
                    x: spawnX,
                    y: spawnY,
                    vx,
                    vy,
                    dmg: aCfg.missileBlastDmg,
                    fromPlayer: true,
                    ownerId: as.ownerId,
                    kind: "airstrike_missile",
                    life: aCfg.missileLife,
                    radius: aCfg.missileRadius,
                    explodeRadius: aCfg.missileBlastRadiusTiles * TILE,
                    explodeDmg: aCfg.missileBlastDmg,
                    isBigExplosion: aCfg.missileBigExplosion,
                    breachLeft: aCfg.missileBreachCount,
                    breachRadius: aCfg.missileBreachRadiusTiles * TILE,
                    breachDmg: aCfg.missileBreachDmg,
                    targetY: as.targetY,
                });
                emit(state, { type: "sfx", name: "rpg", x: as.targetX + offX });
                as.idx += 1;
                as.remaining -= 1;
                as.timer += aCfg.missileInterval;
            }
            if (as.remaining <= 0) {
                state.airstrikes.splice(i, 1);
            }
        }
        // --- Update Fire Pools & Spread Surface Fires ---
        STATUS.updateFirePools(state, dt, {
            getTile,
            isDestructibleTile,
            damageTile,
            checkUnsupportedBoulders,
            hurtEnemy,
            breakCage,
            emit,
            rngNext,
            woodTile: T_WOOD,
            woodBridgeTile: T_WOOD_BRIDGE,
        });
        // --- Update Bullets (Freeze/Reflect, Homing, Ricochet & Standard) ---
        for (let i = state.bullets.length - 1; i >= 0; i--) {
            const b = state.bullets[i];
            b.life -= dt;
            const prevBx = b.x;
            const prevBy = b.y;
            const extStep = PROJ_EXT.stepBulletExtensions(state, b, dt);
            if (extStep.frozen) {
                if (b.life <= 0)
                    state.bullets.splice(i, 1);
                continue;
            }
            if (b.accel && b.accel > 0) {
                const curSpd = Math.hypot(b.vx, b.vy);
                const maxSpd = b.maxSpeed || 420;
                if (curSpd > 0.001 && curSpd < maxSpd) {
                    const scale = Math.min(maxSpd, curSpd + b.accel * dt) / curSpd;
                    b.vx *= scale;
                    b.vy *= scale;
                }
            }
            if (b.drag && b.drag > 0) {
                const damp = Math.max(0, 1 - b.drag * dt);
                b.vx *= damp;
                b.vy *= damp;
            }
            if (b.flutter) {
                b.vy += (rngNext(state) - 0.5) * b.flutter * dt * 60;
            }
            if (b.gravity)
                b.vy += b.gravity * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (b.life <= 0 || b.x < 0 || b.x > state.cols * TILE || b.y < 0 || b.y > state.rows * TILE) {
                state.bullets.splice(i, 1);
                continue;
            }
            // Terrain collision (plus ground-surface grass/wood ignition under passing flamethrower spray)
            const tx = Math.floor(b.x / TILE);
            const ty = Math.floor(b.y / TILE);
            const tile = getTile(state, tx, ty);
            if (b.kind === "flame") {
                const underTy = Math.floor((b.y + 6) / TILE);
                const underTile = getTile(state, tx, underTy);
                if ((underTile === T_WOOD || underTile === T_WOOD_BRIDGE || underTile === T_DIRT) && getTile(state, tx, underTy - 1) === T_EMPTY) {
                    igniteSurfaceFire(state, tx, underTy, b.ownerId, TUNING.heroes.pyrobro.primary.surfaceFireLife);
                }
            }
            const hitWoodBridge = tile === T_WOOD_BRIDGE && (b.y - ty * TILE) <= 5;
            if (isSolidTile(tile) || hitWoodBridge) {
                if (b.boostedRunaway) {
                    explode(state, b.x, b.y, b.explodeRadius || 20, b.explodeDmg ?? 12, b.fromPlayer ? b.ownerId : null, true, b.explodeOpts);
                    state.bullets.splice(i, 1);
                    continue;
                }
                if (PROJ_EXT.tryRicochet(state, b, prevBx, prevBy, tx, ty, tile, emit)) {
                    continue;
                }
                if ((b.wallPierceCount || 0) > 0 && (tile === T_DIRT || tile === T_WOOD || tile === T_WOOD_BRIDGE)) {
                    b.wallPierceCount = (b.wallPierceCount || 1) - 1;
                    damageTile(state, tx, ty, 99, false);
                    checkUnsupportedBoulders(state);
                    emit(state, { type: "vfx", key: "bullet_impact", x: b.x, y: b.y, flip: b.vx < 0 });
                    emit(state, { type: "sparks", x: b.x, y: b.y, count: 6, dirX: b.vx >= 0 ? 1 : -1 });
                    continue;
                }
                if (b.kind === "airstrike_missile") {
                    if ((b.breachLeft || 0) > 0 && b.targetY !== undefined && b.y < b.targetY - 12) {
                        b.breachLeft = (b.breachLeft || 1) - 1;
                        explode(state, b.x, b.y, b.breachRadius || 28, b.breachDmg || 9, b.ownerId, true);
                        b.y += 12;
                        continue;
                    }
                    explode(state, b.x, b.y, b.explodeRadius || 36, b.explodeDmg ?? 12, b.ownerId, true);
                }
                else if (b.kind === "rocket" || b.kind === "homing" || b.kind === "highex" || b.kind === "enemy_rocket" || b.kind === "boss_shell") {
                    const erad = b.explodeRadius || (b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : (b.kind === "boss_shell" ? 30 : 32)));
                    const edmg = b.explodeDmg ?? (b.kind === "highex" ? 11 : (b.kind === "homing" || b.kind === "rocket" ? 7 : 2));
                    explode(state, b.x, b.y, erad, edmg, b.fromPlayer ? b.ownerId : null, b.kind === "highex" || !!b.isBigExplosion, b.explodeOpts);
                }
                else if (b.kind === "flame" || b.kind === "incin") {
                    if (tile === T_WOOD || tile === T_WOOD_BRIDGE) {
                        if (b.kind === "flame") {
                            igniteSurfaceFire(state, tx, ty, b.ownerId, TUNING.heroes.pyrobro.primary.surfaceFireLife);
                        }
                        else {
                            damageTile(state, tx, ty, 2, false);
                            checkUnsupportedBoulders(state);
                        }
                    }
                    else if (tile === T_DIRT && getTile(state, tx, ty - 1) === T_EMPTY) {
                        igniteSurfaceFire(state, tx, ty, b.ownerId, b.kind === "flame" ? TUNING.heroes.pyrobro.primary.surfaceFireLife : 2.5);
                    }
                    else if (b.kind === "incin") {
                        damageTile(state, tx, ty, 1, false);
                        checkUnsupportedBoulders(state);
                    }
                }
                else {
                    if (!b.noTileDamageOnBounce || (tile !== T_STONE && tile !== T_STEEL && tile !== T_HAZARD && tile !== T_BOULDER)) {
                        const chipDmg = b.tileDmgByType && b.tileDmgByType[tile] !== undefined
                            ? b.tileDmgByType[tile]
                            : (b.tileDmg !== undefined ? b.tileDmg : 1);
                        damageTile(state, tx, ty, chipDmg, false);
                        checkUnsupportedBoulders(state);
                    }
                    emit(state, { type: "vfx", key: "bullet_impact", x: b.x, y: b.y, flip: b.vx < 0 });
                    emit(state, { type: "sparks", x: b.x, y: b.y, count: 4, dirX: b.vx > 0 ? -1 : 1 });
                }
                state.bullets.splice(i, 1);
                continue;
            }
            if (b.fromPlayer) {
                const owner = b.ownerId ? state.players.find((p) => p.userId === b.ownerId) || null : null;
                let consumed = false;
                // Heavy AP / revolver rounds obliterate corpses in their path
                if (b.obliterateCorpses) {
                    for (let ci = state.corpses.length - 1; ci >= 0; ci--) {
                        const c = state.corpses[ci];
                        if (Math.hypot(b.x - c.x, b.y - (c.y - 6)) <= 12) {
                            emit(state, { type: "debris", x: c.x, y: c.y - 6, kind: "enemy", count: 8 });
                            state.corpses.splice(ci, 1);
                        }
                    }
                }
                // Check props
                for (const pr of state.props) {
                    if (!pr.alive)
                        continue;
                    if (pr.type === "flag" || pr.type === "crate")
                        continue;
                    if (Math.abs(b.x - pr.x) < 11 && b.y >= pr.y - 20 && b.y <= pr.y) {
                        if (b.kind === "rocket" || b.kind === "airstrike_missile" || b.kind === "homing" || b.kind === "highex") {
                            const erad = b.explodeRadius || (b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : 32));
                            const edmg = b.explodeDmg ?? (b.kind === "highex" ? 11 : 7);
                            explode(state, b.x, b.y, erad, edmg, b.ownerId, b.kind === "highex" || b.kind === "airstrike_missile" || !!b.isBigExplosion, b.explodeOpts);
                            consumed = true;
                            break;
                        }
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
                            if (b.kind === "flame") {
                                pr.lit = true;
                                pr.ignited = true;
                                pr.fuse = b.barrelIgniteDelay ?? TUNING.heroes.pyrobro.primary.barrelIgniteDelay;
                                emit(state, { type: "sfx", name: "ignite", x: pr.x });
                                emit(state, { type: "sparks", x: pr.x, y: pr.y - 12, count: 5, dirX: b.vx >= 0 ? 1 : -1 });
                                if (!b.hitIds)
                                    b.hitIds = [];
                                b.hitIds.push(-pr.id);
                            }
                            else {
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
                        if (b.kind === "rocket" || b.kind === "airstrike_missile" || b.kind === "homing" || b.kind === "highex") {
                            const erad = b.explodeRadius || (b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : 32));
                            const edmg = b.explodeDmg ?? (b.kind === "highex" ? 11 : 7);
                            explode(state, b.x, b.y, erad, edmg, b.ownerId, b.kind === "highex" || b.kind === "airstrike_missile" || !!b.isBigExplosion, b.explodeOpts);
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
                        if (b.kind === "flame" || b.kind === "incin") {
                            const burnCfg = TUNING.heroes.pyrobro.primary;
                            const freshFlame = b.kind === "flame" && e.burnTimer <= 0.15;
                            STATUS.applyBurning(state, "enemy", e, {
                                duration: b.kind === "flame" ? burnCfg.burnDuration : TUNING.status.burning.defaultDuration,
                                sourceId: b.ownerId,
                            });
                            if (b.kind === "flame") {
                                const fearDur = burnCfg.fearMinDuration + rngNext(state) * (burnCfg.fearMaxDuration - burnCfg.fearMinDuration);
                                STATUS.applyFear(state, e, { duration: fearDur, sourceX: owner ? owner.x : b.x });
                                if (freshFlame)
                                    hurtEnemy(state, e, b.dmg, owner, b.vx >= 0 ? 1 : -1, 35);
                            }
                            else {
                                hurtEnemy(state, e, b.dmg, owner, b.vx >= 0 ? 1 : -1, 50);
                            }
                        }
                        else if (b.kind === "pellet" && b.launchEnemyVx && e.kind !== "turret") {
                            const hitDir = b.vx >= 0 ? 1 : -1;
                            if (b.shotGroupId && e.lastLaunchShotId === b.shotGroupId) {
                                const chip = Math.min(b.dmg, Math.max(0, e.hp - 1));
                                if (chip > 0)
                                    hurtEnemy(state, e, chip, owner, hitDir, 0);
                                e.vx += hitDir * 20;
                            }
                            else if (b.shotGroupId && e.launched && e.lastLaunchShotId !== b.shotGroupId) {
                                hurtEnemy(state, e, b.dmg, owner, hitDir, 80);
                            }
                            else {
                                const firstDmg = e.hp > b.dmg ? b.dmg : Math.max(0, e.hp - 1);
                                if (firstDmg > 0)
                                    hurtEnemy(state, e, firstDmg, owner, hitDir, 0);
                                if (e.alive) {
                                    e.lastLaunchShotId = b.shotGroupId;
                                    IMPULSE.launchEnemy(state, e, hitDir * b.launchEnemyVx, b.launchEnemyVy || -125, {
                                        duration: b.launchDuration,
                                        maxSmashTiles: b.launchMaxSmashTiles,
                                        wallSmashSpeedThreshold: b.launchWallSmashThreshold,
                                        ownerId: b.ownerId,
                                    });
                                }
                            }
                        }
                        else {
                            let effectiveDmg = b.dmg;
                            if (b.dmgNear !== undefined && b.dmgFar !== undefined && b.originX !== undefined) {
                                const distTiles = Math.hypot(b.x - b.originX, b.y - (b.originY ?? b.y)) / TILE;
                                const nearT = b.falloffNearTiles ?? 3;
                                const farT = Math.max(nearT + 0.01, b.falloffFarTiles ?? 17);
                                const t = clamp((distTiles - nearT) / (farT - nearT), 0, 1);
                                effectiveDmg = Math.round(b.dmgNear + (b.dmgFar - b.dmgNear) * t);
                            }
                            if (b.hitStunDuration && b.hitStunDuration > 0) {
                                STATUS.applyStun(state, "enemy", e, { duration: b.hitStunDuration, interruptTelegraph: true });
                            }
                            if (b.isExecution) {
                                emit(state, { type: "vfx", key: "parry_flash", x: e.x, y: e.y - 10, flip: false });
                                emit(state, { type: "vfx", key: "cartoon_pow", x: e.x, y: e.y - 10, flip: false });
                            }
                            if (b.hitstopOnHit && b.hitstopOnHit > 0) {
                                state.hitstop = Math.max(state.hitstop, b.hitstopOnHit);
                            }
                            const wasAlive = e.alive;
                            hurtEnemy(state, e, effectiveDmg, owner, b.vx >= 0 ? 1 : -1, b.kind === "pellet" ? 130 : (b.isExecution ? 140 : 50));
                            if (wasAlive && !e.alive && b.obliterateCorpses && state.corpses.length > 0) {
                                const lastC = state.corpses[state.corpses.length - 1];
                                if (lastC && Math.hypot(lastC.x - e.x, lastC.y - e.y) < 12) {
                                    emit(state, { type: "debris", x: lastC.x, y: lastC.y - 6, kind: "enemy", count: 8 });
                                    state.corpses.pop();
                                }
                            }
                            if (owner && owner.heroId === "wickbro") {
                                owner.mozWindowTimer = Math.max(owner.mozWindowTimer, TUNING.heroes.wickbro.primary.windowSec);
                            }
                        }
                        if (b.pierce) {
                            if (!b.hitIds)
                                b.hitIds = [];
                            b.hitIds.push(e.id);
                            if (b.pierceCount !== undefined) {
                                if (b.pierceCount <= 0) {
                                    consumed = true;
                                    break;
                                }
                                b.pierceCount -= 1;
                            }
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
                        if (b.kind === "rocket" || b.kind === "airstrike_missile" || b.kind === "homing" || b.kind === "highex") {
                            const erad = b.explodeRadius || (b.kind === "highex" ? 48 : (b.kind === "homing" ? 34 : 32));
                            const edmg = b.explodeDmg ?? (b.kind === "highex" ? 11 : 8);
                            explode(state, b.x, b.y, erad, edmg, b.ownerId, b.kind === "highex" || b.kind === "airstrike_missile" || !!b.isBigExplosion, b.explodeOpts);
                        }
                        else {
                            let bossDmg = b.dmg;
                            if (b.dmgNear !== undefined && b.dmgFar !== undefined && b.originX !== undefined) {
                                const distTiles = Math.hypot(b.x - b.originX, b.y - (b.originY ?? b.y)) / TILE;
                                const nearT = b.falloffNearTiles ?? 3;
                                const farT = Math.max(nearT + 0.01, b.falloffFarTiles ?? 17);
                                const t = clamp((distTiles - nearT) / (farT - nearT), 0, 1);
                                bossDmg = Math.round(b.dmgNear + (b.dmgFar - b.dmgNear) * t);
                            }
                            hurtBoss(state, bossDmg, owner);
                        }
                        state.bullets.splice(i, 1);
                        continue;
                    }
                }
            }
            else {
                for (const p of state.players) {
                    if (!p.alive || p.dashTimer > 0)
                        continue;
                    if ((p.t800Timer || 0) <= 0 && p.invuln > 0)
                        continue;
                    if (b.x >= p.x - p.w / 2 && b.x <= p.x + p.w / 2 && b.y >= p.y - p.h && b.y <= p.y) {
                        if ((p.t800Timer || 0) > 0) {
                            // T-800 endoskeleton shrugs off bullets/rockets with metallic sparks!
                            emit(state, { type: "vfx", key: "hit_spark", x: b.x, y: b.y, flip: b.vx > 0 });
                            emit(state, { type: "sparks", x: b.x, y: b.y, count: 4, dirX: b.vx > 0 ? -1 : 1 });
                            emit(state, { type: "sfx", name: "ricochet", x: b.x });
                        }
                        else if (b.kind === "enemy_rocket" || b.kind === "boss_shell") {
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
            // Priority 1: Human-cannonball Launched physics state (smashes walls & bowls into teammates)
            if (IMPULSE.stepLaunchedEnemy(state, e, dt, {
                getTile,
                isSolidTile,
                isDestructibleTile,
                damageTile,
                checkUnsupportedBoulders,
                hurtEnemy,
                hurtBoss,
                breakCage,
                emit,
                tileSize: TILE,
                woodBridgeTile: T_WOOD_BRIDGE,
            })) {
                const ftL = getTile(state, Math.floor(e.x / TILE), Math.floor((e.y - 2) / TILE));
                if (ftL === T_SPIKE || ftL === T_LAVA)
                    hurtEnemy(state, e, 5, null, 0, 0);
                e.anim += dt * 10;
                continue;
            }
            // Priority 2: Unified StatusEffects (Stun interrupts & locks, Fear runs screaming, Burning panics & spreads)
            const stRes = STATUS.updateEnemyStatuses(state, e, dt, {
                getTile,
                isSolidTile,
                isSupportTile,
                hurtEnemy,
                emit,
                tileSize: TILE,
                emptyTile: T_EMPTY,
                woodTile: T_WOOD,
                woodBridgeTile: T_WOOD_BRIDGE,
                dirtTile: T_DIRT,
                stoneTile: T_STONE,
            });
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
            if (stRes.skipAi) {
                // AI pursuit & weapon firing suppressed by Stun / Fear / Burning panic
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
            const nearPlayer = state.players.find((p) => p.alive && p.x > 138 * TILE);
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
                    const hv = b.hoverY || (state.rows - 18) * TILE;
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
                            const side = target.x > 168 * TILE ? -1 : 1;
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
                            b.hoverY = (state.rows - 17) * TILE;
                            for (let k = -1; k <= 1; k++) {
                                spawnBullet(state, { x: b.x + k * 14, y: b.y - 6, vx: b.dir * 130 + k * 45, vy: -80, dmg: 2, gravity: 240, fromPlayer: false, kind: "boss_shell", life: 2.2, radius: 4 });
                            }
                            emit(state, { type: "sfx", name: "rpg", x: b.x });
                        }
                        else if (target) {
                            emit(state, { type: "vfx", key: "warp_flash", x: b.x, y: b.y, flip: false });
                            b.x = clamp(target.x + (target.x > 168 * TILE ? -84 : 84), b.arenaMinX, b.arenaMaxX);
                            b.y = target.y;
                            b.vy = -120;
                            emit(state, { type: "vfx", key: "ground_slam", x: b.x, y: b.y, flip: false });
                            emit(state, { type: "shake", amount: 0.45 });
                        }
                    }
                }
                b.spawnTimer -= dt;
                let aliveEnemies = 0;
                for (let ei = 0; ei < state.enemies.length; ei++)
                    if (state.enemies[ei].alive)
                        aliveEnemies++;
                if (b.spawnTimer <= 0 && aliveEnemies < 5) {
                    b.spawnTimer = b.phase === 2 ? 7.5 : 10.5;
                    const sx = b.arenaMinX + 20 + rngNext(state) * 160;
                    state.enemies.push({
                        id: state.nextId++,
                        kind: rngNext(state) > 0.5 ? "rifle" : "kamikaze",
                        x: sx, y: (state.rows - 15) * TILE, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
                        hp: 2, maxHp: 2, alive: true, alert: true, alertTimer: 0.5,
                        fireTimer: 1.0, telegraph: 0, speed: 54, baseFireCd: 1.5,
                        burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
                        status: STATUS.createEmptyStatus(), launched: null,
                        patrolOrigin: sx, anim: 0,
                    });
                }
            }
        }
        // --- Smart Shared Camera (tracks hijacked remote entity focus if active!) ---
        let aliveCount = 0;
        let sumX = 0, maxX = -Infinity, sumY = 0;
        let anyHijacked = false;
        for (let pi = 0; pi < state.players.length; pi++) {
            const p = state.players[pi];
            if (!p.alive)
                continue;
            const focus = HIJACK.getPlayerCameraFocus(state, p);
            sumX += focus.x;
            sumY += focus.y;
            if (focus.x > maxX)
                maxX = focus.x;
            if (focus.hijacked)
                anyHijacked = true;
            aliveCount++;
        }
        if (aliveCount > 0) {
            const camCfg = TUNING.camera;
            const wLeader = aliveCount > 1 ? camCfg.coOpLeaderWeight : 0;
            const focusX = (sumX / aliveCount) * (1 - wLeader) + maxX * wLeader + (anyHijacked ? 0 : camCfg.leadOffsetX);
            const focusY = sumY / aliveCount + (anyHijacked ? 0 : camCfg.focusOffsetY);
            const targetCamX = clamp(focusX - VIEW_W / 2, 0, state.cols * TILE - VIEW_W);
            const targetCamY = clamp(focusY - VIEW_H / 2, 0, state.rows * TILE - VIEW_H);
            const lerpX = anyHijacked ? TUNING.inputHijack.cameraLerpX : camCfg.followLerpX;
            const lerpY = anyHijacked ? TUNING.inputHijack.cameraLerpY : camCfg.followLerpY;
            state.camX += (targetCamX - state.camX) * Math.min(1, dt * lerpX);
            state.camY += (targetCamY - state.camY) * Math.min(1, dt * lerpY);
        }
    }
    function getPlayerCameraFocus(state, p) {
        return HIJACK.getPlayerCameraFocus(state, p);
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
                burnTimer: Number(p.burnTimer.toFixed(2)),
                stunTimer: Number((p.status?.stunTimer || 0).toFixed(2)),
                grapple: p.grapple?.active ? { active: true, anchorX: Math.round(p.grapple.anchorX), anchorY: Math.round(p.grapple.anchorY) } : null,
                hijack: p.hijack?.active ? { active: true, entityKind: p.hijack.entityKind, entityId: p.hijack.entityId, timer: Number(p.hijack.timer.toFixed(1)) } : null,
                targetLocks: p.targetLocks?.targets?.length ? {
                    active: p.targetLocks.active,
                    targets: p.targetLocks.targets.map((t) => ({ targetId: t.targetId, kind: t.kind, x: Math.round(t.x), y: Math.round(t.y), stacks: t.stacks })),
                } : null,
                cookActive: p.cookActive,
                cookElapsed: Number(p.cookElapsed.toFixed(2)),
                t800Timer: Number((p.t800Timer || 0).toFixed(2)),
                minigunSpin: Number((p.minigunSpin || 0).toFixed(2)),
                auto9Charging: !!p.auto9Charging,
                auto9ChargePct: p.auto9Charging ? Number(clamp(p.auto9ChargeTime / TUNING.heroes.robocop.primary.maxChargeTime, 0, 1).toFixed(2)) : 0,
                lockScanActive: !!p.lockScanActive,
                mozCount: p.mozCount || 0,
                dashTimer: Number((p.dashTimer || 0).toFixed(2)),
                whipFx: p.whipFx ? { x0: Math.round(p.whipFx.x0), y0: Math.round(p.whipFx.y0), x1: Math.round(p.whipFx.x1), y1: Math.round(p.whipFx.y1), dir: p.whipFx.dir, timer: Number(p.whipFx.timer.toFixed(2)) } : null,
                wickTraceFx: (p.wickTraceFx || []).map((w) => ({ x0: Math.round(w.x0), y0: Math.round(w.y0), x1: Math.round(w.x1), y1: Math.round(w.y1), timer: Number(w.timer.toFixed(2)) })),
                kills: p.kills, rescues: p.rescues, deaths: p.deaths, anim: Number(p.anim.toFixed(2)),
            })),
            enemies: state.enemies.filter((e) => e.alive).map((e) => ({
                id: e.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), dir: e.dir,
                hp: e.hp, maxHp: e.maxHp, alert: e.alert, alertTimer: Number(e.alertTimer.toFixed(2)),
                telegraph: Number(e.telegraph.toFixed(2)), burnTimer: Number(e.burnTimer.toFixed(2)),
                fearTimer: Number((e.fearTimer || 0).toFixed(2)), stunTimer: Number((e.stunTimer || 0).toFixed(2)),
                launched: e.launched ? { spinAngle: Number(e.launched.spinAngle.toFixed(2)) } : null,
                hurtTimer: Number(e.hurtTimer.toFixed(2)), anim: Number(e.anim.toFixed(2)),
            })),
            corpses: state.corpses.map((c) => ({
                id: c.id, kind: c.kind, x: Math.round(c.x), y: Math.round(c.y), dir: c.dir, rot: Number(c.rot.toFixed(2)),
            })),
            props: state.props.filter((pr) => pr.alive).map((pr) => ({
                id: pr.id, type: pr.type, x: Math.round(pr.x), y: Math.round(pr.y),
                lit: pr.lit, ignited: pr.ignited, raised: pr.raised, hp: pr.hp, rot: Number((pr.rot || 0).toFixed(2)),
            })),
            boulders: state.boulders.map((b) => ({
                id: b.id, x: Math.round(b.x), y: Math.round(b.y), rumble: Number(b.rumble.toFixed(2)),
            })),
            bullets: state.bullets.map((b) => ({
                id: b.id, x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy),
                kind: b.kind, fromPlayer: b.fromPlayer,
                frozen: (b.frozenTimer || 0) > 0, reflected: !!b.reflected, controllable: !!b.controllable,
            })),
            grenades: state.grenades.map((g) => ({
                id: g.id, kind: g.kind, x: Math.round(g.x), y: Math.round(g.y), fuse: Number(g.fuse.toFixed(2)), stuck: !!g.stuck,
            })),
            firePools: state.firePools.map((f) => ({ x: Math.round(f.x), y: Math.round(f.y), radius: f.radius, life: Number(f.life.toFixed(1)), isSurface: !!f.isSurface })),
            scorchedTiles: state.scorchedTiles.map((s) => ({ tx: s.tx, ty: s.ty, timer: Number(s.timer.toFixed(1)) })),
        };
    }
    function serializeDelta(state, drainEvents = true) {
        const tileChanges = [];
        for (const [idx, pair] of state.dirtyTiles.entries()) {
            tileChanges.push(idx, pair[0], pair[1]);
        }
        state.dirtyTiles.clear();
        const events = drainEvents ? state.events.splice(0, state.events.length) : [];
        // Interest-management window around shared camera (1000px wide covers 16:9, 21:9 & offscreen alerts)
        const cullMinX = state.camX - 260;
        const cullMaxX = state.camX + VIEW_W + 260;
        const enList = [];
        for (let i = 0; i < state.enemies.length; i++) {
            const e = state.enemies[i];
            if (!e.alive || (!e.alert && (e.x < cullMinX || e.x > cullMaxX)))
                continue;
            enList.push([
                e.id, e.kind, Math.round(e.x), Math.round(e.y), e.dir,
                e.hp, e.alert ? 1 : 0, Number(e.telegraph.toFixed(2)),
                Number(e.burnTimer.toFixed(1)), Number(e.hurtTimer.toFixed(2)),
                Number(e.anim.toFixed(1)),
                Number((e.fearTimer || 0).toFixed(1)), Number((e.stunTimer || 0).toFixed(1)),
                e.launched ? Number(e.launched.spinAngle.toFixed(2)) : null,
            ]);
        }
        const coList = [];
        for (let i = 0; i < state.corpses.length; i++) {
            const c = state.corpses[i];
            if (c.x < cullMinX || c.x > cullMaxX)
                continue;
            coList.push([c.id, c.kind, Math.round(c.x), Math.round(c.y), c.dir, Number(c.rot.toFixed(2))]);
        }
        const prList = [];
        for (let i = 0; i < state.props.length; i++) {
            const pr = state.props[i];
            if (!pr.alive || pr.x < cullMinX || pr.x > cullMaxX)
                continue;
            prList.push([
                pr.id, pr.type, Math.round(pr.x), Math.round(pr.y),
                pr.lit ? 1 : 0, pr.raised ? 1 : 0, pr.hp, Number((pr.rot || 0).toFixed(2)),
            ]);
        }
        const blList = [];
        for (let i = 0; i < state.boulders.length; i++) {
            const b = state.boulders[i];
            if (b.x < cullMinX || b.x > cullMaxX)
                continue;
            blList.push([b.id, Math.round(b.x), Math.round(b.y), Number(b.rumble.toFixed(2))]);
        }
        const buList = [];
        for (let i = 0; i < state.bullets.length; i++) {
            const b = state.bullets[i];
            if (!b.controllable && (b.x < cullMinX - 40 || b.x > cullMaxX + 40))
                continue;
            buList.push([
                Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy),
                b.kind, b.fromPlayer ? 1 : 0,
                (b.frozenTimer || 0) > 0 ? 1 : 0, b.reflected ? 1 : 0, b.controllable ? 1 : 0, b.id,
            ]);
        }
        const fpList = [];
        for (let i = 0; i < state.firePools.length; i++) {
            const f = state.firePools[i];
            if (f.x < cullMinX || f.x > cullMaxX)
                continue;
            fpList.push([Math.round(f.x), Math.round(f.y), f.radius]);
        }
        const scTList = [];
        for (let i = 0; i < state.scorchedTiles.length; i++) {
            const s = state.scorchedTiles[i];
            const wx = s.tx * TILE;
            if (wx < cullMinX || wx > cullMaxX)
                continue;
            scTList.push([s.tx, s.ty, Number(s.timer.toFixed(1))]);
        }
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
                Number(p.burnTimer.toFixed(1)),
                p.grapple?.active ? [Math.round(p.grapple.anchorX), Math.round(p.grapple.anchorY)] : null,
                p.hijack?.active ? [p.hijack.entityId, Number(p.hijack.timer.toFixed(1))] : null,
                p.targetLocks?.targets?.length ? p.targetLocks.targets.map((t) => [Math.round(t.x), Math.round(t.y), t.stacks]) : null,
                p.status.stunTimer > 0 ? 1 : 0,
                p.cookActive ? 1 : 0,
                p.cookActive ? Number(p.cookElapsed.toFixed(2)) : 0,
                Number((p.t800Timer || 0).toFixed(2)),
                Number((p.minigunSpin || 0).toFixed(2)),
                p.auto9Charging ? Number(clamp(p.auto9ChargeTime / TUNING.heroes.robocop.primary.maxChargeTime, 0, 1).toFixed(2)) : 0,
                p.lockScanActive ? 1 : 0,
                p.mozCount || 0,
                Number((p.dashTimer || 0).toFixed(2)),
                p.whipFx ? [Math.round(p.whipFx.x0), Math.round(p.whipFx.y0), Math.round(p.whipFx.x1), Math.round(p.whipFx.y1), p.whipFx.dir, Number(p.whipFx.timer.toFixed(2))] : null,
                p.wickTraceFx?.length ? p.wickTraceFx.map((w) => [Math.round(w.x0), Math.round(w.y0), Math.round(w.x1), Math.round(w.y1), Number(w.timer.toFixed(2))]) : null,
            ]),
            en: enList,
            co: coList,
            pr: prList,
            bl: blList,
            bu: buList,
            gr: state.grenades.map((g) => [
                g.kind, Math.round(g.x), Math.round(g.y), Number(g.fuse.toFixed(2)), g.stuck ? 1 : 0,
            ]),
            fp: fpList,
            scT: scTList,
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
        step, explode, damageTile, getTile, setTile, getPlayerCameraFocus,
        statusEffects: STATUS,
        projectileExt: PROJ_EXT,
        impulsePhysics: IMPULSE,
        grapplePhysics: GRAPPLE,
        inputHijack: HIJACK,
        targetLocker: LOCKER,
        tuning: TUNING,
        serializeFullState, serializeDelta,
    };
});
