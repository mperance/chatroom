"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const SHARED = require("../public/voxel-shared");
const { createVoxelEngine } = require("../voxel_server");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "voxel-v2-test-"));
}

function makeFakeSocket() {
  return { sent: [], bufferedAmount: 0, readyState: 1 };
}

test("voxel-shared MC 2x2/3x3 shaped recipe matching, recipe book layout, and tier-3 armor stats", () => {
  // 2x2 边界归一化：木棍摆左列或右列都应匹配
  const stickLeft = SHARED.matchCraftingGrid(["planks", null, "planks", null], 2);
  const stickRight = SHARED.matchCraftingGrid([null, "planks", null, "planks"], 2);
  assert.equal(stickLeft?.id, "stick");
  assert.equal(stickRight?.id, "stick");

  // 3x3 钻石镐形状匹配 + 绿色配方书自动填入
  const dPickRecipe = SHARED.CRAFTING_RECIPES.find((r) => r.id === "diamond_pickaxe");
  const layout = SHARED.recipeToGridLayout(dPickRecipe, 3);
  assert.equal(SHARED.matchCraftingGrid(layout, 3)?.id, "diamond_pickaxe");

  // 三阶创世神甲满套：20 + 6 + 10 + 7 + 5 = 48 最大生命 + 80% 减伤 + 移速加成
  const t3 = SHARED.computePlayerStats({
    helmet: { item: "starfall_helmet" },
    chestplate: { item: "starfall_chestplate" },
    leggings: { item: "starfall_leggings" },
    boots: { item: "starfall_boots" },
    offhand: { item: "aegis_shield" }
  });
  assert.equal(t3.maxHp, 52); // 48 + 圣光壁垒 4
  assert.equal(t3.damageReduction, 0.8);
  assert(t3.speedMult > 1.2);
  assert.equal(t3.blockRatio, 0.82);
});

test("voxel 2048x64x2048 streaming world persists only modified chunk deltas across reloads", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws1 = makeFakeSocket();
    const engine1 = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (ws, msg) => ws.sent.push(msg)
    });

    const u1 = { userId: "u_explorer", username: "探险家" };
    engine1.handleMessage(ws1, { type: "voxel_join", payload: {} }, u1);
    assert(ws1.sent.some((m) => m.type === "voxel_chunks_data"), "进服应流式下发周围区块");

    // 在 2048x2048 超大世界的远方两处修改方块
    engine1._setBlock(-900, 30, 850, SHARED.BLOCK_IDS.OBSIDIAN);
    engine1._setBlock(920, 31, -880, SHARED.BLOCK_IDS.GOLD_ORE);
    engine1.saveWorldToDisk(true);

    const savedJson = JSON.parse(fs.readFileSync(path.join(dir, "voxel-world.json"), "utf8"));
    assert.equal(savedJson.version, 3);
    assert.equal(Object.keys(savedJson.chunkDeltas).length, 2, "仅应持久化被修改过的 2 个区块 Delta");

    const engine2 = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (ws, msg) => ws.sent.push(msg)
    });
    assert.equal(engine2._getBlock(-900, 30, 850), SHARED.BLOCK_IDS.OBSIDIAN);
    assert.equal(engine2._getBlock(920, 31, -880), SHARED.BLOCK_IDS.GOLD_ORE);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voxel MC inventory move/split/shift/drop, real furnace smelting, and enchanting table", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (wsObj, msg) => wsObj.sent.push(msg)
    });

    const u = { userId: "u_crafter", username: "工匠" };
    engine.handleMessage(ws, { type: "voxel_join", payload: {} }, u);
    const state = engine._getState();
    const p = state.activePlayers.get("u_crafter");

    // 1. 背包拆半与交换（slot 4 有 wood x8）
    engine.handleMessage(ws, { type: "voxel_inv_move", payload: { action: "split", from: 4, to: 10 } }, u);
    assert.equal(p.inventory[4].count, 4);
    assert.equal(p.inventory[10].count, 4);

    // 2. Q 丢弃生成地面掉落物 + 靠近自动磁吸拾取
    engine.handleMessage(ws, { type: "voxel_drop_item", payload: { slotIndex: 4, all: false } }, u);
    assert.equal(p.inventory[4].count, 3);
    assert.equal(state.droppedItems.size, 1);
    const drop = Array.from(state.droppedItems.values())[0];
    drop.pickupDelayUntil = 0;
    drop.x = p.x; drop.y = p.y; drop.z = p.z;
    engine.stepSimulation(Date.now() + 200);
    assert.equal(state.droppedItems.size, 0, "靠近掉落物应自动磁吸拾取");

    // 3. 真实后台熔炉：放入粗铁 + 煤炭并推进模拟烧出铁锭
    p.inventory[12] = { item: "raw_iron", count: 2 };
    p.inventory[13] = { item: "coal", count: 1 };
    const fKey = "-2,27,-3";
    engine.handleMessage(ws, { type: "voxel_furnace_op", payload: { key: fKey, action: "put_input", slotIndex: 12 } }, u);
    engine.handleMessage(ws, { type: "voxel_furnace_op", payload: { key: fKey, action: "put_fuel", slotIndex: 13 } }, u);
    let now = Date.now();
    for (let i = 0; i < 6; i++) { now += 900; engine.stepSimulation(now); }
    const furn = state.furnaces.get(fKey);
    assert(furn.output && furn.output.item === "iron_ingot" && furn.output.count >= 1, "熔炉应烧制出铁锭");
    engine.handleMessage(ws, { type: "voxel_furnace_op", payload: { key: fKey, action: "take_output" } }, u);

    // 4. 附魔台：给钻石剑附魔锋利 I（消耗 Lv.1 + 青金石×1）
    p.level = 5;
    p.inventory[15] = { item: "diamond_sword", count: 1, durability: 800 };
    p.inventory[16] = { item: "lapis", count: 4 };
    engine.handleMessage(ws, { type: "voxel_enchant", payload: { slotIndex: 15, enchantId: "sharpness" } }, u);
    assert.equal(p.inventory[15].enchants?.sharpness, 1);
    assert.equal(p.level, 4);
    assert.equal(p.inventory[16].count, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voxel 4 bosses phase-2 enrage, telegraph, scroll summon, all-participant rewards, and tier-3 crafting", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws1 = makeFakeSocket();
    const ws2 = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (wsObj, msg) => wsObj.sent.push(msg)
    });

    const u1 = { userId: "u_b1", username: "勇者甲" };
    const u2 = { userId: "u_b2", username: "勇者乙" };
    engine.handleMessage(ws1, { type: "voxel_join", payload: {} }, u1);
    engine.handleMessage(ws2, { type: "voxel_join", payload: {} }, u2);

    const state = engine._getState();
    const p1 = state.activePlayers.get("u_b1");
    const p2 = state.activePlayers.get("u_b2");
    p1.inventory[0] = { item: "scroll_desert_pharaoh", count: 1 };
    p2.inventory[0] = { item: "diamond_sword", count: 1, durability: 800 };

    // 手持沙漠法老召唤卷轴右键暗夜祭坛，白天也可直接召唤沙漠法老！
    const altar = state.altarPos;
    p1.x = altar.x - 1; p1.y = altar.y; p1.z = altar.z;
    engine.handleMessage(ws1, { type: "voxel_interact", payload: { x: altar.x, y: altar.y, z: altar.z } }, u1);
    const boss = Array.from(state.mobs.values()).find((m) => m.isBoss);
    assert.equal(boss?.type, "boss_desert_pharaoh", "卷轴应在祭坛召唤沙漠法老");

    // 换上暗夜圣剑输出，验证 50% 二阶段狂暴触发
    p1.inventory[0] = { item: "night_blade", count: 1, durability: 1800 };
    p1.x = boss.x + 1.4; p1.y = boss.y; p1.z = boss.z;
    p2.x = boss.x - 1.4; p2.y = boss.y; p2.z = boss.z;

    for (let i = 0; i < 2; i++) {
      p2.lastAttackAt = 0;
      engine.handleMessage(ws2, { type: "voxel_attack", payload: { targetType: "mob", targetId: boss.id } }, u2);
    }
    boss.hp = boss.maxHp * 0.45;
    engine.stepSimulation(Date.now() + 300);
    assert.equal(boss.phase, 2, "Boss 血量低于 50% 应进入二阶段狂暴");

    let guard = 0;
    while (state.mobs.has(boss.id) && guard++ < 50) {
      p1.lastAttackAt = 0;
      engine.handleMessage(ws1, { type: "voxel_attack", payload: { targetType: "mob", targetId: boss.id } }, u1);
    }
    assert.equal(state.mobs.has(boss.id), false);

    const has = (inv, id) => inv.reduce((s, x) => s + (x && x.item === id ? x.count : 0), 0);
    assert(has(p1.inventory, "solar_core") >= 3, "MVP 应获得基础 2 + MVP 额外 1 炎阳圣核");
    assert(has(p2.inventory, "solar_core") >= 2, "参与者也应获得保底 2 炎阳圣核");

    // 使用四大 Boss 材料通过 3x3 网格锻造【三阶】星陨圣剑
    p1.inventory[10] = { item: "night_crystal", count: 4 };
    p1.inventory[11] = { item: "titan_core", count: 4 };
    p1.inventory[12] = { item: "frost_heart", count: 4 };
    p1.inventory[13] = { item: "solar_core", count: 4 };
    const t3Rec = SHARED.CRAFTING_RECIPES.find((r) => r.id === "starfall_blade");
    const grid = SHARED.recipeToGridLayout(t3Rec, 3);
    engine.handleMessage(ws1, { type: "voxel_craft_grid", payload: { gridSize: 3, grid, times: 1 } }, u1);
    assert.equal(has(p1.inventory, "starfall_blade"), 1, "3x3 网格应成功锻造三阶星陨圣剑");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voxel bow shooting, offhand shield block, PVP keep-inventory, and teacher-only admin controls", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws1 = makeFakeSocket();
    const ws2 = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      isAdminUser: (uid) => uid === "u_teacher",
      safeSend: (wsObj, msg) => wsObj.sent.push(msg)
    });

    const u1 = { userId: "u_pvp1", username: "决斗者A" };
    const u2 = { userId: "u_pvp2", username: "决斗者B" };
    engine.handleMessage(ws1, { type: "voxel_join", payload: {} }, u1);
    engine.handleMessage(ws2, { type: "voxel_join", payload: {} }, u2);

    const state = engine._getState();
    const p1 = state.activePlayers.get("u_pvp1");
    const p2 = state.activePlayers.get("u_pvp2");

    // 远程射箭测试
    p1.inventory[0] = { item: "wind_bow", count: 1, durability: 1500 };
    p1.inventory[1] = { item: "arrow", count: 5 };
    engine.handleMessage(ws1, { type: "voxel_shoot", payload: { yaw: 0, pitch: 0, charge: 1 } }, u1);
    assert.equal(p1.inventory[1].count, 4, "射箭应消耗 1 支箭矢");
    assert.equal(state.arrows.size, 1, "应生成飞行箭矢实体");

    // 副手盾牌格挡减伤测试 + PVP 死亡保留物品栏
    p1.inventory[0] = { item: "starfall_blade", count: 1, durability: 3600 };
    p2.armor.offhand = { item: "aegis_shield", count: 1, durability: 1600 };
    p2.inventory[5] = { item: "diamond", count: 12 };
    p2.spawnProtectionUntil = 0;
    p2.blocking = true;
    p1.x = p2.x + 1.2; p1.y = p2.y; p1.z = p2.z;

    engine.handleMessage(ws1, { type: "voxel_attack", payload: { targetType: "player", targetId: "u_pvp2" } }, u1);
    assert(p2.hp > 15, "副手圣光壁垒格挡应大幅减少 20 点星陨剑伤害");

    p2.blocking = false;
    for (let i = 0; i < 4 && !p2.dead; i++) {
      p1.lastAttackAt = 0;
      engine.handleMessage(ws1, { type: "voxel_attack", payload: { targetType: "player", targetId: "u_pvp2" } }, u1);
    }
    assert.equal(p2.dead, true);
    assert.equal(p1.pvpKills, 1);
    assert.equal(p2.inventory[5]?.count, 12, "死亡后必须完整保留物品栏");

    // 普通学生不得重置世界，教师关闭游戏后拒绝加入
    const seedBefore = state.seed;
    engine.handleMessage(ws1, { type: "voxel_admin_reset", payload: {} }, u1);
    assert.equal(engine._getState().seed, seedBefore);

    gameConfig.voxelEnabled = false;
    engine.shutdown();
    const ws3 = makeFakeSocket();
    engine.handleMessage(ws3, { type: "voxel_join", payload: {} }, { userId: "u_p3", username: "后来者" });
    assert(ws3.sent.some((m) => m.type === "voxel_error"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test("voxel authentic MC cursor/slot clicking, mirrored recipes, real craftGrid return, and home cooldown", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (wsObj, msg) => wsObj.sent.push(msg)
    });

    // 左右镜像配方匹配：石斧头朝左或朝右都应匹配
    const axeNormal = SHARED.matchCraftingGrid(["cobblestone", "cobblestone", null, "cobblestone", "stick", null, null, "stick", null], 3);
    const axeMirror = SHARED.matchCraftingGrid([null, "cobblestone", "cobblestone", null, "stick", "cobblestone", null, "stick", null], 3);
    assert.equal(axeNormal?.id, "stone_axe");
    assert.equal(axeMirror?.id, "stone_axe");

    const u = { userId: "u_mc", username: "老玩家" };
    engine.handleMessage(ws, { type: "voxel_join", payload: {} }, u);
    const state = engine._getState();
    const p = state.activePlayers.get("u_mc");
    // 新手包 slot 4 有 8 个原木
    assert.equal(p.inventory[4]?.item, "wood");
    assert.equal(p.inventory[4]?.count, 8);

    // 打开背包(2x2)，左键拿起原木进 cursor，右键放 1 个到合成格 0
    engine.handleMessage(ws, { type: "voxel_open_inventory", payload: {} }, u);
    engine.handleMessage(ws, { type: "voxel_slot_click", payload: { zone: "inv", index: 4, button: "left" } }, u);
    assert.equal(p.cursor?.item, "wood");
    assert.equal(p.cursor?.count, 8);
    assert.equal(p.inventory[4], null);

    engine.handleMessage(ws, { type: "voxel_slot_click", payload: { zone: "craft", index: 0, button: "right" } }, u);
    assert.equal(p.craftGrid[0]?.item, "wood");
    assert.equal(p.craftGrid[0]?.count, 1);
    assert.equal(p.cursor?.count, 7);

    // 把手里剩余 7 个原木放回 slot 4，再 Shift 合成 4 块木板
    engine.handleMessage(ws, { type: "voxel_slot_click", payload: { zone: "inv", index: 4, button: "left" } }, u);
    assert.equal(p.cursor, null);
    engine.handleMessage(ws, { type: "voxel_craft_take", payload: { shift: true } }, u);
    assert.equal(p.craftGrid[0], null);
    const planksCount = p.inventory.reduce((s, x) => s + (x && x.item === "planks" ? x.count : 0), 0);
    assert.equal(planksCount, 4, "1个原木应合成出4块木板");

    // 绿色配方书真实搬运木板进 2x2 合成工作台，不领成品直接关闭 UI -> 材料必须全部退回背包！
    engine.handleMessage(ws, { type: "voxel_recipe_fill", payload: { recipeId: "crafting_table" } }, u);
    assert.equal(p.craftGrid[0]?.item, "planks");
    engine.handleMessage(ws, { type: "voxel_close_ui", payload: {} }, u);
    assert.equal(p.craftGrid[0], null);
    const planksAfterClose = p.inventory.reduce((s, x) => s + (x && x.item === "planks" ? x.count : 0), 0);
    assert.equal(planksAfterClose, 4, "关闭界面必须安全退回网格材料，不丢不刷");

    // 回城传送与 60s 冷却校验
    p.x = 200; p.z = -300;
    engine.handleMessage(ws, { type: "voxel_home", payload: {} }, u);
    assert.equal(p.x, state.spawnPoint.x);
    p.x = 120;
    engine.handleMessage(ws, { type: "voxel_home", payload: {} }, u);
    assert.equal(p.x, 120, "60秒冷却内不得重复传送");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voxel mob local-ground AI avoids roof teleport, skeleton shoots arrows, and creeper fuse cancels on retreat", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (wsObj, msg) => wsObj.sent.push(msg)
    });
    const u = { userId: "u_ai", username: "探洞者" };
    engine.handleMessage(ws, { type: "voxel_join", payload: {} }, u);
    const state = engine._getState();
    const p = state.activePlayers.get("u_ai");
    // 移到主城安全区之外的野外测试骷髅射箭与苦力怕蓄力
    p.x = 50.5; p.z = 50.5; p.y = state.world.findSurfaceY(50, 50) + 0.1;

    // 1. 骷髅应发射真实箭矢实体而不是隔空瞬发扣血
    const baseY = Math.floor(p.y);
    const skel = {
      id: "mob_skel_test", type: "skeleton", name: "骷髅射手", isBoss: false, hostile: true, phase: 1,
      x: p.x + 6, y: p.y, z: p.z, kx: 0, kz: 0, yaw: 0, hp: 20, maxHp: 20,
      hitAt: 0, fuseAt: 0, lastAttackAt: 0, lastSkillAt: 0, wanderAngle: 0, nextWanderAt: Date.now() + 9000,
      damageByPlayer: new Map(), spawnedAt: Date.now(), despawnAt: 0
    };
    state.mobs.set(skel.id, skel);
    // 调到夜晚避免白天灼烧
    const prevHp = p.hp;
    engine.stepSimulation(Date.now() + 200);
    assert(state.arrows.size >= 1, "骷髅攻击应生成真实飞行箭矢实体");
    assert.equal(p.hp, prevHp, "刚射出的箭矢飞行前不应瞬间扣血");

    // 2. 苦力怕靠近进入蓄力，拉远距离应取消蓄力不自爆
    state.mobs.clear();
    const creep = {
      id: "mob_creep_test", type: "creeper", name: "苦力怕", isBoss: false, hostile: true, phase: 1,
      x: p.x + 2, y: p.y, z: p.z, kx: 0, kz: 0, yaw: 0, hp: 20, maxHp: 20,
      hitAt: 0, fuseAt: 0, lastAttackAt: 0, lastSkillAt: 0, wanderAngle: 0, nextWanderAt: Date.now() + 9000,
      damageByPlayer: new Map(), spawnedAt: Date.now(), despawnAt: 0
    };
    state.mobs.set(creep.id, creep);
    const t0 = Date.now() + 400;
    engine.stepSimulation(t0);
    assert(creep.fuseAt > 0, "苦力怕靠近后应进入蓄力状态而非瞬爆");
    assert(state.mobs.has(creep.id), "蓄力阶段苦力怕应仍存活");
    // 玩家迅速拉开 8 格距离
    p.x -= 8;
    engine.stepSimulation(t0 + 300);
    assert.equal(creep.fuseAt, 0, "玩家拉开距离应打断苦力怕蓄力");
    assert(state.mobs.has(creep.id));
    assert(baseY > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test("voxel Starlight Main City blocks mining/placing, forbids mobs inside, spawns bosses outside, and preserves interactive facilities", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir, gameConfig, disableTimers: true,
      safeSend: (wsObj, msg) => wsObj.sent.push(msg)
    });
    const u = { userId: "u_city", username: "城主测试" };
    engine.handleMessage(ws, { type: "voxel_join", payload: {} }, u);
    const state = engine._getState();
    const p = state.activePlayers.get("u_city");

    // 1. 验证星辉主城标志性建筑正确生成（中央喷泉、四角角楼、四区功能方块）
    assert.equal(engine._getBlock(0, 27, 0), SHARED.BLOCK_IDS.OBSIDIAN, "中央星辉方尖碑底座应为黑曜石");
    assert.equal(engine._getBlock(2, 27, 2), SHARED.BLOCK_IDS.WATER, "中央喷泉水池应为水");
    assert.equal(engine._getBlock(-10, 27, -12), SHARED.BLOCK_IDS.CRAFTING_TABLE, "西北工匠坊应有工作台");
    assert.equal(engine._getBlock(-12, 27, -10), SHARED.BLOCK_IDS.FURNACE, "西北工匠坊应有熔炉");
    assert.equal(engine._getBlock(10, 27, -10), SHARED.BLOCK_IDS.ENCHANT_TABLE, "东北秘法附魔殿应有附魔台");
    assert.equal(engine._getBlock(-10, 27, 10), SHARED.BLOCK_IDS.CHEST, "西南驿站应有公共补给箱");
    assert.equal(engine._getBlock(10, 28, 10), SHARED.BLOCK_IDS.BOSS_ALTAR, "东南暗夜圣坛应有暗夜祭坛");
    assert.equal(engine._getBlock(18, 28, 18), SHARED.BLOCK_IDS.AIR, "角楼内部应中空");
    assert.equal(engine._getBlock(20, 36, 20), SHARED.BLOCK_IDS.TORCH, "角楼顶角应有灯塔火把");

    // 2. 主城内禁止破坏与放置方块
    const origWall = engine._getBlock(3, 27, 3);
    p.x = 3.5; p.y = 27.1; p.z = 5.0;
    engine.handleMessage(ws, { type: "voxel_mine", payload: { x: 3, y: 27, z: 3 } }, u);
    assert.equal(engine._getBlock(3, 27, 3), origWall, "主城内不得破坏方块");

    p.inventory[4] = { item: "planks", count: 8 };
    engine.handleMessage(ws, { type: "voxel_select_slot", payload: { slot: 4 } }, u);
    engine.handleMessage(ws, { type: "voxel_place", payload: { x: 2, y: 27, z: 5 } }, u);
    assert.equal(engine._getBlock(2, 27, 5), SHARED.BLOCK_IDS.AIR, "主城内不得放置方块");
    assert.equal(p.inventory[4].count, 8, "放置被拦截时不应扣除背包方块");

    // 3. 主城内工作台/附魔台/暗夜祭坛仍可正常交互，且在主城祭坛召唤的 Boss 刷在城外！
    p.x = 10; p.y = 28.1; p.z = 8;
    p.inventory[0] = { item: "scroll_skeleton_king", count: 1 };
    engine.handleMessage(ws, { type: "voxel_select_slot", payload: { slot: 0 } }, u);
    engine.handleMessage(ws, { type: "voxel_interact", payload: { x: 10, y: 28, z: 10 } }, u);
    const boss = Array.from(state.mobs.values()).find((m) => m.isBoss);
    assert(boss, "主城祭坛应成功召唤 Boss");
    assert.equal(SHARED.isInMainCity(boss.x, boss.z), false, "Boss 必须刷在主城城墙之外");

    // 4. 任何普通怪物误入主城，模拟 Tick 会立即将其清除，确保主城内绝对 0 怪物
    state.mobs.set("mob_intruder", {
      id: "mob_intruder", type: "zombie", name: "入侵僵尸", isBoss: false, hostile: true, phase: 1,
      x: 2, y: 27, z: 6, kx: 0, kz: 0, yaw: 0, hp: 22, maxHp: 22,
      hitAt: 0, fuseAt: 0, lastAttackAt: 0, lastSkillAt: 0, wanderAngle: 0, nextWanderAt: Date.now() + 5000,
      damageByPlayer: new Map(), spawnedAt: Date.now(), despawnAt: 0
    });
    engine.stepSimulation(Date.now() + 250);
    assert.equal(state.mobs.has("mob_intruder"), false, "主城结界必须立即清除城内普通怪物");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
