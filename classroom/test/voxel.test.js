"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const SHARED = require("../public/voxel-shared");
const { createVoxelEngine } = require("../voxel_server");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "voxel-test-"));
}

function makeFakeSocket() {
  const sent = [];
  return {
    sent,
    bufferedAmount: 0,
    readyState: 1
  };
}

test("voxel-shared RLE codec, mining tiers, and tier-2 twilight armor stats", () => {
  const sample = new Uint8Array([0, 0, 0, 1, 1, 3, 14, 14, 14, 14, 5]);
  const rle = SHARED.encodeBlocksRLE(sample);
  const decoded = SHARED.decodeBlocksRLE(rle, sample.length);
  assert.deepEqual(Array.from(decoded), Array.from(sample));

  // 钻石矿需要铁镐(tier 3)及以上
  assert.equal(SHARED.canHarvestBlock(SHARED.BLOCK_IDS.DIAMOND_ORE, null), false);
  assert.equal(SHARED.canHarvestBlock(SHARED.BLOCK_IDS.DIAMOND_ORE, "wood_pickaxe"), false);
  assert.equal(SHARED.canHarvestBlock(SHARED.BLOCK_IDS.DIAMOND_ORE, "stone_pickaxe"), false);
  assert.equal(SHARED.canHarvestBlock(SHARED.BLOCK_IDS.DIAMOND_ORE, "iron_pickaxe"), true);
  assert.equal(SHARED.canHarvestBlock(SHARED.BLOCK_IDS.DIAMOND_ORE, "titan_pickaxe"), true);

  // 满套二阶暮色神甲：+16 额外生命（总计 36 HP），最高减伤 75%
  const stats = SHARED.computePlayerStats({
    helmet: { item: "twilight_helmet" },
    chestplate: { item: "twilight_chestplate" },
    leggings: { item: "twilight_leggings" },
    boots: { item: "twilight_boots" }
  });
  assert.equal(stats.maxHp, 36);
  assert(stats.damageReduction >= 0.7 && stats.damageReduction <= 0.75);
});

test("voxel shared overworld persists blocks, chests, and player inventories across reloads", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws1 = makeFakeSocket();
    const engine1 = createVoxelEngine({
      dataDir: dir,
      gameConfig,
      disableTimers: true,
      safeSend: (ws, msg) => ws.sent.push(msg)
    });

    const u1 = { userId: "u_alice", username: "爱丽丝" };
    engine1.handleMessage(ws1, { type: "voxel_join", payload: {} }, u1);
    const initMsg = ws1.sent.find((m) => m.type === "voxel_init");
    assert(initMsg, "应收到 voxel_init");

    // 放置一块木板（新手包第 5 格是 planks×12）
    engine1.handleMessage(ws1, { type: "voxel_select_slot", payload: { slot: 4 } }, u1);
    const px = Math.floor(initMsg.payload.self.x) + 2;
    const py = Math.floor(initMsg.payload.self.y);
    const pz = Math.floor(initMsg.payload.self.z);
    engine1._setBlock(px, py, pz, SHARED.BLOCK_IDS.AIR);
    engine1.handleMessage(ws1, { type: "voxel_place", payload: { x: px, y: py, z: pz } }, u1);
    assert.equal(engine1._getBlock(px, py, pz), SHARED.BLOCK_IDS.PLANKS);

    engine1.saveWorldToDisk(true);
    engine1.detachController(ws1);

    // 重新启动引擎读取持久化存档
    const engine2 = createVoxelEngine({
      dataDir: dir,
      gameConfig,
      disableTimers: true,
      safeSend: (ws, msg) => ws.sent.push(msg)
    });
    assert.equal(engine2._getBlock(px, py, pz), SHARED.BLOCK_IDS.PLANKS, "重启后建筑方块必须持久保留");

    const ws2 = makeFakeSocket();
    engine2.handleMessage(ws2, { type: "voxel_join", payload: {} }, u1);
    const init2 = ws2.sent.find((m) => m.type === "voxel_init");
    assert.equal(init2.payload.self.inventory[4].count, 11, "重启后玩家背包消耗必须持久保留");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voxel night boss grants tier-2 materials to all participants and enables tier-2 crafting", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws1 = makeFakeSocket();
    const ws2 = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir,
      gameConfig,
      disableTimers: true,
      safeSend: (ws, msg) => ws.sent.push(msg)
    });

    const u1 = { userId: "u_p1", username: "勇者甲" };
    const u2 = { userId: "u_p2", username: "勇者乙" };
    engine.handleMessage(ws1, { type: "voxel_join", payload: {} }, u1);
    engine.handleMessage(ws2, { type: "voxel_join", payload: {} }, u2);

    const state = engine._getState();
    const p1 = state.activePlayers.get("u_p1");
    const p2 = state.activePlayers.get("u_p2");
    // 两人装备钻石剑
    p1.inventory[0] = { item: "diamond_sword", count: 1, durability: 800 };
    p2.inventory[0] = { item: "diamond_sword", count: 1, durability: 800 };

    const boss = engine.spawnNightBoss({ x: p1.x, z: p1.z });
    assert(boss && boss.isBoss, "应成功刷新夜晚世界 Boss");

    // 将两人移动到 Boss 攻击范围内
    p1.x = boss.x + 1.5; p1.y = boss.y; p1.z = boss.z;
    p2.x = boss.x - 1.5; p2.y = boss.y; p2.z = boss.z;

    // 勇者乙打 2 刀（18 点伤害 >= 10 参与阈值），勇者甲完成剩余输出并击杀
    for (let i = 0; i < 2; i++) {
      p2.lastAttackAt = 0;
      engine.handleMessage(ws2, { type: "voxel_attack", payload: { targetType: "mob", targetId: boss.id } }, u2);
    }
    let guard = 0;
    while (state.mobs.has(boss.id) && guard++ < 60) {
      p1.lastAttackAt = 0;
      engine.handleMessage(ws1, { type: "voxel_attack", payload: { targetType: "mob", targetId: boss.id } }, u1);
    }
    assert.equal(state.mobs.has(boss.id), false, "Boss 应已被击杀");

    // 验证两人都拿到了二阶材料（暗夜结晶 & 深渊精华）
    const hasItem = (inv, id) => inv.reduce((s, x) => s + (x && x.item === id ? x.count : 0), 0);
    assert(hasItem(p1.inventory, "night_crystal") >= 3, "MVP 勇者甲应获得基础 2 + MVP 额外 1 暗夜结晶");
    assert(hasItem(p2.inventory, "night_crystal") >= 2, "参与输出的勇者乙也应获得暗夜结晶");
    assert(hasItem(p1.inventory, "abyss_essence") >= 3, "应获得深渊精华");

    // 使用钻石剑 + Boss 二阶材料锻造【二阶】暗夜圣剑
    engine.handleMessage(ws1, { type: "voxel_craft", payload: { recipeId: "night_blade" } }, u1);
    assert.equal(hasItem(p1.inventory, "night_blade"), 1, "应成功锻造二阶暗夜圣剑");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voxel PVP combat preserves victim inventory on death and enforces teacher-only admin controls", () => {
  const dir = makeTempDir();
  try {
    const gameConfig = { voxelEnabled: true };
    const ws1 = makeFakeSocket();
    const ws2 = makeFakeSocket();
    const engine = createVoxelEngine({
      dataDir: dir,
      gameConfig,
      disableTimers: true,
      isAdminUser: (uid) => uid === "u_teacher",
      safeSend: (ws, msg) => ws.sent.push(msg)
    });

    const u1 = { userId: "u_pvp1", username: "决斗者A" };
    const u2 = { userId: "u_pvp2", username: "决斗者B" };
    engine.handleMessage(ws1, { type: "voxel_join", payload: {} }, u1);
    engine.handleMessage(ws2, { type: "voxel_join", payload: {} }, u2);

    const state = engine._getState();
    const p1 = state.activePlayers.get("u_pvp1");
    const p2 = state.activePlayers.get("u_pvp2");
    p1.inventory[0] = { item: "night_blade", count: 1, durability: 1800 };
    p2.inventory[5] = { item: "diamond", count: 10 };
    p2.spawnProtectionUntil = 0;
    p1.x = p2.x + 1.2; p1.y = p2.y; p1.z = p2.z;

    // 连续攻击直到击败 p2
    for (let i = 0; i < 5 && !p2.dead; i++) {
      p1.lastAttackAt = 0;
      engine.handleMessage(ws1, { type: "voxel_attack", payload: { targetType: "player", targetId: "u_pvp2" } }, u1);
    }
    assert.equal(p2.dead, true, "PVP 应能击败对手");
    assert.equal(p1.pvpKills, 1, "击杀者 PVP 计数应加一");
    assert.equal(p2.inventory[5]?.item, "diamond", "死亡后必须保留物品栏（Keep Inventory）");
    assert.equal(p2.inventory[5]?.count, 10);

    // 普通学生不能越权触发世界重置
    const seedBefore = state.seed;
    engine.handleMessage(ws1, { type: "voxel_admin_reset", payload: {} }, u1);
    assert.equal(engine._getState().seed, seedBefore, "普通学生不得重置共享主世界");

    // 教师关闭游戏后，新玩家不能加入
    gameConfig.voxelEnabled = false;
    engine.shutdown();
    const ws3 = makeFakeSocket();
    engine.handleMessage(ws3, { type: "voxel_join", payload: {} }, { userId: "u_p3", username: "后来者" });
    assert(ws3.sent.some((m) => m.type === "voxel_error"), "教师关闭后应拒绝加入");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
