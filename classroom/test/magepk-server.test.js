"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createMagePkEngine } = require("../magepk_server");
const SIM = require("../public/games/magepk/battle-sim");

const IDLE = { left: false, right: false, jump: false, down: false, interact: false, dash: false, holdTier2: false, castTier: 0 };

function advance(battle, steps, inp1Fn, inp2Fn, dt = 0.05) {
  const allEvents = [];
  for (let i = 0; i < steps; i++) {
    SIM.stepBattle(
      battle,
      typeof inp1Fn === "function" ? inp1Fn(i) : (inp1Fn || IDLE),
      typeof inp2Fn === "function" ? inp2Fn(i) : (inp2Fn || IDLE),
      dt
    );
    allEvents.push(...battle.events);
    battle.events.length = 0;
  }
  return allEvents;
}

test("magepk: all 25 spell modules and pixelfx-core exist with relative imports", () => {
  const root = path.join(__dirname, "..", "public", "games", "magepk");
  assert.equal(fs.existsSync(path.join(root, "pixelfx-core", "index.js")), true);
  assert.equal(fs.existsSync(path.join(root, "battle-sim.js")), true);
  const spellsDir = path.join(root, "spells");
  const files = fs.readdirSync(spellsDir).filter((f) => f.endsWith(".js"));
  assert.equal(files.length, 25);
  for (const f of files) {
    const code = fs.readFileSync(path.join(spellsDir, f), "utf8");
    assert.equal(code.includes("file:///"), false, `${f} should not have absolute file:// import`);
    assert.equal(code.includes("../pixelfx-core/index.js"), true, `${f} should import relative pixelfx-core`);
  }
});

test("magepk v2: fireball explodes immediately on contact and applies burn DoT", () => {
  const p1 = SIM.createFighter({ userId: "a", username: "火法" }, 1, "fire");
  const p2 = SIM.createFighter({ userId: "b", username: "靶子" }, 2, "ice");
  p1.x = 120;
  p2.x = 260;
  const battle = SIM.createBattleState(p1, p2);

  const events = advance(battle, 36, (i) => (i === 0 ? { ...IDLE, castTier: 1 } : IDLE), IDLE);
  const explode = events.find((e) => e.kind === "proj_explode");
  assert.ok(explode, "fireball should explode");
  assert.equal(explode.hitTarget, true, "fireball should explode immediately upon hitting target");
  assert.ok(explode.x >= 225 && explode.x <= 275, `expected contact explosion near 260, got ${explode.x}`);
  assert.ok(p2.burnStacks >= 1 || events.some((e) => e.kind === "dot_hit"), "fireball should apply burn DoT");
  assert.ok(p2.hp < p2.maxHp - 14, `burn DoT should deal additional damage beyond initial hit, hp=${p2.hp}`);
});

test("magepk v2: lightning tier-1 beam damages anywhere along full path and applies shock", () => {
  const p1 = SIM.createFighter({ userId: "a", username: "雷法" }, 1, "lightning");
  const p2 = SIM.createFighter({ userId: "b", username: "靶子" }, 2, "fire");
  p1.x = 100;
  p2.x = 340; // mid-to-far along 330px beam path
  const battle = SIM.createBattleState(p1, p2);

  const events = advance(battle, 10, (i) => (i === 0 ? { ...IDLE, castTier: 1 } : IDLE), IDLE);
  assert.ok(events.some((e) => e.kind === "beam_cast"), "lightning tier-1 should cast full-path beam");
  assert.ok(events.some((e) => e.kind === "hit"), "target standing along path must take damage");
  assert.ok(p2.shockTimer > 0, "lightning should apply shock mark");
});

test("magepk v2: ice tier-2 frost tornado ticks continuously and freezes target", () => {
  const p1 = SIM.createFighter({ userId: "a", username: "冰法" }, 1, "ice");
  const p2 = SIM.createFighter({ userId: "b", username: "靶子" }, 2, "fire");
  p1.x = 120;
  p2.x = 270;
  const battle = SIM.createBattleState(p1, p2);

  // 短蓄力放出冰霜龙卷（落点约 120+145=265，正好罩住 p2）
  const events = advance(battle, 60, (i) => (i < 6 ? { ...IDLE, holdTier2: true } : IDLE), IDLE);
  const hits = events.filter((e) => e.kind === "hit" || e.kind === "dot_hit");
  assert.ok(hits.length >= 3, `frost tornado should deal continuous multi-tick hits, got ${hits.length}`);
  assert.ok(events.some((e) => e.kind === "status" && String(e.text).includes("冰冻")), "frost tornado should stack frost into freeze");
});

test("magepk v2: tier-2 longer charge increases both range and damage significantly", () => {
  // 短按 vs 满蓄大火球对比
  const runFire2 = (holdSteps) => {
    const p1 = SIM.createFighter({ userId: "a", username: "火法" }, 1, "fire");
    const p2 = SIM.createFighter({ userId: "b", username: "远靶" }, 2, "ice");
    p1.x = 80;
    p2.x = 590; // 放最远处测试最大射程
    const battle = SIM.createBattleState(p1, p2);
    let spawned = null;
    for (let i = 0; i < 65; i++) {
      SIM.stepBattle(battle, i < holdSteps ? { ...IDLE, holdTier2: true } : IDLE, IDLE, 0.05);
      if (!spawned && battle.projectiles.length) spawned = { ...battle.projectiles[0] };
      battle.events.length = 0;
    }
    return spawned;
  };

  const quick = runFire2(5);   // 0.25s 短按
  const full = runFire2(34);   // 1.70s 满蓄自动释放
  assert.ok(quick && full, "both quick and charged tier-2 projectiles should spawn");
  assert.ok(full.maxRange > quick.maxRange + 150, `charged range (${full.maxRange}) should far exceed quick (${quick.maxRange})`);
  assert.ok(full.dmg > quick.dmg + 12, `charged dmg (${full.dmg}) should far exceed quick (${quick.dmg})`);
});

test("magepk v2: shadow applies strong slow & lifesteal; holy purifies debuffs", () => {
  const p1 = SIM.createFighter({ userId: "a", username: "暗影" }, 1, "shadow");
  const p2 = SIM.createFighter({ userId: "b", username: "圣光" }, 2, "holy");
  p1.x = 120;
  p1.hp = 140;
  p2.x = 260;
  const battle = SIM.createBattleState(p1, p2);

  // 暗影 2 阶虚空魔爪命中后减速 + 吸血
  advance(battle, 34, (i) => (i < 6 ? { ...IDLE, holdTier2: true } : IDLE), IDLE);
  assert.ok(p2.slowTimer > 0, "shadow spell should apply slow");
  assert.ok(p1.hp > 140, `shadow tier-2 should lifesteal, hp=${p1.hp}`);

  // 圣光 2 阶圣光裁决净化自身减速并回血
  const hpBefore = p2.hp;
  advance(battle, 14, IDLE, (i) => (i < 6 ? { ...IDLE, holdTier2: true } : IDLE));
  assert.equal(p2.slowTimer, 0, "holy tier-2 should purify debuffs");
  assert.ok(p2.hp > hpBefore, `holy tier-2 should heal caster: ${hpBefore} -> ${p2.hp}`);
});

test("magepk v3: big map platforms, double-jump, drop-through, updraft, portal, pillar cover, and center orb", () => {
  const p1 = SIM.createFighter({ userId: "a", username: "火法" }, 1, "fire");
  const p2 = SIM.createFighter({ userId: "b", username: "冰法" }, 2, "ice");
  const battle = SIM.createBattleState(p1, p2);

  // 1) 二段跳跳上下层浮空台（y=344）并按 S 穿台落回主地面（y=426）
  p1.x = 260; p1.y = SIM.WORLD.groundY;
  const evJump = advance(battle, 30, (i) => {
    if (i === 0 || i === 6) return { ...IDLE, jump: true };
    return IDLE;
  }, IDLE);
  assert.ok(evJump.some((e) => e.kind === "double_jump"), "should emit double_jump event");
  assert.equal(p1.y, 344, `should land cleanly on lower platform y=344, got ${p1.y}`);
  advance(battle, 14, (i) => (i < 2 ? { ...IDLE, down: true } : IDLE), IDLE);
  assert.equal(p1.y, SIM.WORLD.groundY, "pressing S on platform should drop back to main ground");

  // 2) 风语上升气流自动托举飞向高空
  p1.x = 135; p1.y = SIM.WORLD.groundY; p1.vy = 0; p1.onGround = true;
  advance(battle, 12, IDLE, IDLE);
  assert.ok(p1.y < SIM.WORLD.groundY - 60, `updraft should lift fighter high into air, y=${p1.y}`);

  // 3) 双向皇家星界传送阵（底角 x=76,y=426 -> 对角线右上观星台 x=970,y=222）
  p1.x = 76; p1.y = SIM.WORLD.groundY; p1.vy = 0; p1.onGround = true; p1.portalCd = 0;
  const evPortal = advance(battle, 2, (i) => (i === 0 ? { ...IDLE, interact: true } : IDLE), IDLE);
  assert.ok(evPortal.some((e) => e.kind === "portal"), "pressing E on portal should trigger teleport");
  assert.ok(Math.abs(p1.x - 970) <= 20 && p1.y < 240, `portal should warp to top-right platform, got (${p1.x}, ${p1.y})`);

  // 4) 低矮符文石盾掩体（x=426..446）可挡住 1 阶火球
  p1.x = 340; p1.y = SIM.WORLD.groundY; p1.facing = 1; p1.onGround = true; p1.cds[1] = 0; p1.mp = 100;
  p2.x = 560; p2.y = SIM.WORLD.groundY; p2.hp = p2.maxHp;
  const evPillar = advance(battle, 20, (i) => (i === 0 ? { ...IDLE, castTier: 1 } : IDLE), IDLE);
  assert.ok(evPillar.some((e) => e.kind === "proj_explode" && e.hitPillar), "tier-1 projectile should be blocked by stone pillar cover");
  assert.equal(p2.hp, p2.maxHp, "defender behind stone pillar cover should take 0 damage from blocked tier-1 fireball");

  // 5) 中路星辰魔力宝珠定时刷新并可被站上中央高台的法师拾取
  p1.x = 640; p1.y = 304; p1.onGround = true; p1.mp = 20; p1.ult = 0;
  battle.orb = null; battle.orbTimer = 0.05; battle.orbSeed = 0; // 第一颗为魔导蓝晶 (+45MP +25%奥义)
  const evOrb = advance(battle, 6, IDLE, IDLE);
  assert.ok(evOrb.some((e) => e.kind === "orb_spawn"), "center orb should spawn");
  assert.ok(evOrb.some((e) => e.kind === "orb_pickup"), "fighter on center platform should pick up orb");
  assert.ok(p1.mp >= 60 && p1.ult >= 25, `mana orb should restore MP & ult, got mp=${p1.mp}, ult=${p1.ult}`);
});

test("magepk v4: spells fire strictly in facing direction without auto-locking enemy", () => {
  const p1 = SIM.createFighter({ userId: "a", username: "火法" }, 1, "fire");
  const p2 = SIM.createFighter({ userId: "b", username: "右侧对手" }, 2, "ice");
  p1.x = 500; p1.facing = -1; // 故意背对右侧的 p2，面朝左
  p2.x = 760;
  const battle = SIM.createBattleState(p1, p2);

  // 2阶蓄力大火球术必须朝左发射，绝不自动锁向右侧对手！
  let firedProj = null;
  for (let i = 0; i < 16; i++) {
    SIM.stepBattle(battle, i < 6 ? { ...IDLE, holdTier2: true } : IDLE, IDLE, 0.05);
    if (!firedProj && battle.projectiles.length) firedProj = { ...battle.projectiles[0] };
    battle.events.length = 0;
  }
  assert.equal(p1.facing, -1, "caster must keep left facing instead of auto-locking enemy on the right");
  assert.ok(firedProj && firedProj.vx < 0, `tier-2 fireball should fly left (vx<0), got ${firedProj?.vx}`);

  // 3阶炎爆术也必须严格落在面朝方向的左侧
  p1.mp = 100; p1.cds[3] = 0; p1.facing = -1;
  advance(battle, 24, (i) => (i === 0 ? { ...IDLE, castTier: 3 } : IDLE), IDLE);
  assert.equal(p1.facing, -1);
  assert.ok(battle.zones.length > 0 && battle.zones[0].x < p1.x, `tier-3 zone should spawn to the left of p1, got x=${battle.zones[0]?.x}`);
});

test("magepk v4: multiplayer battlefield supports 3+ fighters, free element swap, kill scoring, respawn, and teacher pause", () => {
  let enabled = true;
  const inbox = new Map();
  const safeSend = (ws, msg) => {
    const arr = inbox.get(ws.id) || [];
    arr.push(msg);
    inbox.set(ws.id, arr);
  };
  const engine = createMagePkEngine({ safeSend, isEnabled: () => enabled });
  const ws1 = { id: "b1" }, ws2 = { id: "b2" }, ws3 = { id: "b3" };
  engine.handleMessage(ws1, { userId: "u1", username: "法师甲" }, { type: "magepk_bf_join", payload: { element: "fire" } });
  engine.handleMessage(ws2, { userId: "u2", username: "法师乙" }, { type: "magepk_bf_join", payload: { element: "ice" } });
  engine.handleMessage(ws3, { userId: "u3", username: "法师丙" }, { type: "magepk_bf_join", payload: { element: "shadow" } });

  const snap = engine.getSnapshot();
  assert.equal(snap.battlefield.count, 3, "battlefield should host 3 concurrent players");
  const st = inbox.get("b3").findLast((m) => m.type === "magepk_room_state");
  assert.equal(st.payload.mode, "battlefield");
  assert.equal(st.payload.fighters.length, 3);

  // 幂等校验：重复发送 magepk_bf_join 不应重置玩家位置或产生重复角色
  const posBefore = st.payload.fighters.find((f) => f.userId === "u1").x;
  engine.handleMessage(ws1, { userId: "u1", username: "法师甲" }, { type: "magepk_bf_join", payload: { element: "fire" } });
  const afterDup = inbox.get("b1").findLast((m) => m.type === "magepk_room_state");
  assert.equal(afterDup.payload.fighters.length, 3, "duplicate bf_join must remain idempotent");
  assert.equal(afterDup.payload.fighters.find((f) => f.userId === "u1").x, posBefore, "duplicate bf_join must not reset position");

  // 确认聊天室大厅 CSS 包含 #magepk-game-frame 全屏样式规则
  const mainCss = fs.readFileSync(path.join(__dirname, "../public/style.css"), "utf8");
  assert.ok(mainCss.includes("#magepk-game-frame"), "classroom style.css must style #magepk-game-frame to 100% width/height");

  // v6 流畅度校验：客户端预测物理与服务端步进坐标一致 + jumpTap 边沿锁存 + seq 确认
  const predA = SIM.createFighter({ userId: "pA", username: "甲" }, 1, "fire");
  const authA = SIM.createFighter({ userId: "pA", username: "甲" }, 1, "fire");
  const authBattle = SIM.createBattleState(authA, null);
  for (let i = 0; i < 30; i++) {
    const inp = { right: true, jumpTap: i === 2, jump: i >= 2 && i <= 6 };
    SIM.predictFighterMovement(predA, inp, 1 / 60);
    SIM.stepBattleMany(authBattle, () => inp, 1 / 60);
  }
  assert.ok(Math.abs(predA.x - authA.x) < 0.01 && Math.abs(predA.y - authA.y) < 0.01,
    `client prediction must match server physics exactly: pred=(${predA.x},${predA.y}) auth=(${authA.x},${authA.y})`);

  // 确认主渲染循环已采用纯 GPU drawBackgroundToContext（移除每帧 getImageData 阻塞）
  const mainJs = fs.readFileSync(path.join(__dirname, "../public/games/magepk/main.js"), "utf8");
  assert.ok(mainJs.includes("drawBackgroundToContext") && !mainJs.includes("renderBackgroundForCamera"),
    "main.js must use GPU-native drawBackgroundToContext instead of per-frame getImageData");

  // v7 混合零延迟同步：合法 clientPos 被服务端接收，越界/瞬移作弊被拦截，击退与传送递增 forcePosSeq
  const syncF = SIM.createFighter({ userId: "sync1", username: "测试" }, 1, "fire");
  const syncB = SIM.createBattleState(syncF, null);
  const startX = syncF.x;
  SIM.stepBattleMany(syncB, () => ({ right: true, clientPos: { x: startX + 18, y: syncF.y, vx: 196, vy: 0, facing: 1, onGround: true } }), 0.033);
  assert.equal(syncF.x, startX + 18, "valid clientPos step should be accepted without rubberbanding");
  SIM.stepBattleMany(syncB, () => ({ right: true, clientPos: { x: startX + 600, y: syncF.y, vx: 196, vy: 0, facing: 1, onGround: true } }), 0.033);
  assert.ok(syncF.x < startX + 120, "impossible teleport clientPos must be rejected by server sanity clamp");
  const seqBefore = syncF._forcePosSeq || 0;
  SIM.applyHit(syncB, null, syncF, { dmg: 10, knock: 150, impactX: syncF.x - 20 });
  assert.ok((syncF._forcePosSeq || 0) > seqBefore, "knockback must increment forcePosSeq for client sync");

  // v8 施法手感：全系1阶空中+奔跑瞬间零前摇释放（不打断移动/跳跃）；2阶蓄力中可自由跑动+起跳+二段跳；pixelfx蓄力模块存在且无Math.random
  const chargeFxPath = path.join(__dirname, "../public/games/magepk/staff-charge-fx.js");
  assert.equal(fs.existsSync(chargeFxPath), true, "pixelfx staff-charge-fx.js must exist");
  const chargeFxCode = fs.readFileSync(chargeFxPath, "utf8");
  assert.equal(chargeFxCode.includes("Math.random"), false, "pixelfx charge module must be deterministic (no Math.random)");

  for (const el of Object.keys(SIM.ELEMENT_SPECS)) {
    const airCaster = SIM.createFighter({ userId: `air_${el}`, username: el }, 1, el);
    airCaster.x = 300; airCaster.y = 320; airCaster.vy = -120; airCaster.onGround = false; airCaster.facing = 1;
    const ab = SIM.createBattleState(airCaster, null);
    SIM.stepBattleMany(ab, () => ({ right: true, castTier: 1 }), 0.033);
    assert.notEqual(airCaster.state, "cast", `${el} tier-1 should be instant without locking caster in cast state`);
    assert.ok(airCaster.x > 304, `${el} tier-1 mid-air instant cast must preserve forward movement`);
    assert.ok(ab.projectiles.length > 0 || ab.events.some((e) => e.kind === "beam_cast"),
      `${el} tier-1 must release immediately on tick 0 in mid-air`);
  }

  // 2阶长按蓄力中允许起跳 + 移动
  const chMage = SIM.createFighter({ userId: "ch1", username: "蓄力跳" }, 1, "fire");
  chMage.x = 300; chMage.y = SIM.WORLD.groundY; chMage.onGround = true;
  const chBattle = SIM.createBattleState(chMage, null);
  SIM.stepBattleMany(chBattle, () => ({ right: true, holdTier2: true }), 0.033);
  assert.equal(chMage.castCharging, true, "tier-2 should enter charging state");
  SIM.stepBattleMany(chBattle, () => ({ right: true, holdTier2: true, jumpTap: true, jump: true }), 0.033);
  assert.equal(chMage.castCharging, true, "jumping while holding tier-2 should preserve charging");
  assert.ok(chMage.y < SIM.WORLD.groundY && chMage.vy < 0 && chMage.x > 304, "fighter should jump and move smoothly while charging tier-2");

  // 大战场内支持随时换主属性
  engine.handleMessage(ws3, { userId: "u3", username: "法师丙" }, { type: "magepk_select_element", payload: { element: "holy" } });
  const st2 = inbox.get("b3").findLast((m) => m.type === "magepk_room_state");
  assert.equal(st2.payload.fighters.find((f) => f.userId === "u3").element, "holy");

  // 多人大战场模拟击杀 + 3 秒复活
  const bf = SIM.createBattlefieldState();
  const a = SIM.createFighter({ userId: "a", username: "甲" }, 1, "fire");
  const b = SIM.createFighter({ userId: "b", username: "乙" }, 2, "ice");
  const c = SIM.createFighter({ userId: "c", username: "丙" }, 3, "wind");
  a.x = 300; a.facing = 1; b.x = 420; b.hp = 10; c.x = 450; c.hp = 100;
  bf.fighters.push(a, b, c);
  const evs = [];
  for (let i = 0; i < 80; i++) {
    SIM.stepBattleMany(bf, (f) => (f === a && i === 0 ? { ...IDLE, castTier: 1 } : IDLE), 0.05);
    evs.push(...bf.events); bf.events.length = 0;
  }
  assert.ok(evs.some((e) => e.kind === "bf_kill" && e.killerId === "a"), "killing opponent in battlefield should award kill");
  assert.equal(a.kills, 1);
  assert.ok(evs.some((e) => e.kind === "respawn" && e.targetId === "b"), "ko fighter should respawn after 3s");
  assert.equal(b.hp, b.maxHp);

  // 老师一键热暂停冻结并清空大战场
  enabled = false;
  engine.pauseAll("老师已暂停");
  assert.equal(engine.getSnapshot().battlefield.count, 0);
});

test("magepk: 1v1 room lifecycle, movement, casting, and teacher hot-pause lock", async () => {
  let enabled = true;
  const inbox = new Map();
  const safeSend = (ws, msg) => {
    const arr = inbox.get(ws.id) || [];
    arr.push(msg);
    inbox.set(ws.id, arr);
  };

  const engine = createMagePkEngine({ safeSend, isEnabled: () => enabled });
  const ws1 = { id: "s1" };
  const ws2 = { id: "s2" };
  const u1 = { userId: "u1", username: "烈焰公爵" };
  const u2 = { userId: "u2", username: "霜月伯爵" };

  assert.equal(engine.handleMessage(ws1, u1, { type: "magepk_room_create", payload: { element: "fire" } }), true);
  const createdState = inbox.get("s1").findLast((m) => m.type === "magepk_room_state");
  assert.ok(createdState);
  const roomId = createdState.payload.roomId;
  assert.equal(createdState.payload.p1.element, "fire");

  engine.handleMessage(ws2, u2, { type: "magepk_room_join", payload: { roomId, element: "ice" } });
  engine.handleMessage(ws2, u2, { type: "magepk_select_element", payload: { element: "lightning" } });
  const joined = inbox.get("s2").findLast((m) => m.type === "magepk_room_state");
  assert.equal(joined.payload.p2.element, "lightning");

  engine.handleMessage(ws1, u1, { type: "magepk_ready", payload: { ready: true } });
  engine.handleMessage(ws2, u2, { type: "magepk_ready", payload: { ready: true } });
  const cdState = inbox.get("s1").findLast((m) => m.type === "magepk_room_state");
  assert.equal(cdState.payload.status, "countdown");

  enabled = false;
  engine.pauseAll("老师已暂停");
  const lock1 = inbox.get("s1").findLast((m) => m.type === "magepk_locked");
  const lock2 = inbox.get("s2").findLast((m) => m.type === "magepk_locked");
  assert.equal(lock1?.payload?.locked, true);
  assert.equal(lock2?.payload?.locked, true);
  assert.equal(engine.getSnapshot().rooms.length, 0);

  engine.handleMessage(ws1, u1, { type: "magepk_room_create", payload: { element: "wind" } });
  assert.equal(engine.getSnapshot().rooms.length, 0);

  enabled = true;
  engine.resumeAll();
  engine.handleMessage(ws1, u1, { type: "magepk_room_create", payload: { element: "wind" } });
  assert.equal(engine.getSnapshot().rooms.length, 1);
  engine.pauseAll("cleanup");
});
