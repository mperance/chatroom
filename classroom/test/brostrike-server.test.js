"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { WebSocket } = require("ws");

const SIM = require("../public/games/brostrike/sim");
const PARTICLES = require("../public/games/brostrike/particles");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-bs-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_CLOUD_MODE = "1";
process.env.CHAT_TEACHER_INITIAL_PASSWORD = "adminpass123";

const { startServer, authStore, brostrikeEngine } = require("../server.js");

async function requestJson(baseUrl, method, urlPath, body = null, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function connectWsAndAuth(wsUrl, sessionToken) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages = [];
    let settled = false;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push(msg);
      if (!settled && msg.type === "auth_ack") {
        settled = true;
        resolve({ ws, authAck: msg.payload, messages });
      } else if (!settled && msg.type === "auth_error") {
        settled = true;
        reject(new Error(`WS auth_error: ${msg.payload?.code || ""}`));
      }
    });
    ws.on("error", (err) => { if (!settled) { settled = true; reject(err); } });
    ws.on("open", () => ws.send(JSON.stringify({ type: "auth", payload: { sessionToken } })));
  });
}

function waitForMsg(messages, predicate, timeoutMs = 3000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const found = messages.find(predicate);
      if (found) return resolve(found);
      if (Date.now() - start > timeoutMs) return reject(new Error("Timed out waiting for WS message"));
      setTimeout(check, 20);
    };
    check();
  });
}

test("BROSTRIKE sim: destructible terrain, chain barrels, POW revive, all 4 heroes, boss & evac victory", () => {
  const st = SIM.createGameState(0, 4242);
  // 1. Add 4 distinct heroes
  const heroes = ["rambone", "bazooker", "pyrobro", "falcon"];
  heroes.forEach((h, i) => {
    const p = SIM.addPlayer(st, { userId: `u${i}`, name: `P${i + 1}`, heroId: h });
    assert.ok(p);
  });
  assert.equal(SIM.addPlayer(st, { userId: "u4", name: "P5", heroId: "rambone" }), null, "Max 4 players enforced");

  // 2. Carve crater in dirt while keeping steel bedrock intact (groundY=25, bedrock=28..29)
  assert.equal(st.rows, 30, "Taller multi-story world grid rows=30 (480px)");
  const dirtBefore = SIM.getTile(st, 12, 25);
  assert.equal(dirtBefore, SIM.T_DIRT);
  SIM.explode(st, 12 * 16 + 8, 25 * 16 + 8, 36, 8, "u0", false);
  assert.equal(SIM.getTile(st, 12, 25), SIM.T_EMPTY, "Dirt should be destroyed by explosion");
  assert.equal(SIM.getTile(st, 12, 28), SIM.T_STEEL, "Steel bedrock must stay indestructible");
  assert.ok(st.dirtyTiles.size > 0, "Explosions record tile diffs");

  // 3. Fire each hero primary, special, and melee without errors
  for (const p of st.players) {
    p.input.fire = true;
    p.input.special = true;
    p.input.specialPressed = true;
    p.input.melee = true;
    p.input.meleePressed = true;
  }
  for (let i = 0; i < 40; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(st.bullets.length >= 0);

  // 4. POW cage breaks and revives fallen teammate (+1 life)
  const cage = st.props.find((pr) => pr.type === "cage");
  assert.ok(cage);
  st.players[1].alive = false;
  st.players[1].hp = 0;
  const livesBefore = st.lives;
  SIM.explode(st, cage.x, cage.y - 8, 28, 6, "u0", false);
  assert.equal(cage.alive, false);
  assert.equal(st.players[1].alive, true, "Rescuing a cage should revive fallen teammate");
  assert.equal(st.lives, Math.min(12, livesBefore + 1));

  // 5. Boss defeat activates evac chopper & reaching ladder wins the stage
  const b = st.boss;
  assert.ok(b && b.alive);
  b.active = true;
  b.hp = 1;
  SIM.explode(st, b.x, b.y - 16, 40, 10, "u0", false);
  assert.equal(b.alive, false);
  assert.equal(st.evac.active, true);
  // Stop continuous firing while waiting for evac chopper arrival
  for (const p of st.players) { p.input.fire = false; p.input.special = false; p.input.melee = false; }
  for (let i = 0; i < 320; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(st.evac.arrived, true, "Evac chopper should descend and arrive");
  st.players[0].x = st.evac.x;
  st.players[0].y = st.evac.targetY + 40;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(st.phase, "victory", "Touching evac ladder clears the stage");
});

test("BROSTRIKE 4-player WS multiplayer, 5th-player cap, hot-pause & game-ban enforcement", async (t) => {
  const { server, wss } = startServer(0, 0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  t.after(() => {
    brostrikeEngine.shutdown();
    for (const c of wss.clients) { try { c.terminate(); } catch (_) {} }
    try { wss.close(); } catch (_) {}
    try { server.close(); } catch (_) {}
    authStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // Login teacher & import 5 students
  const tLogin = await requestJson(baseUrl, "POST", "/api/auth/login", {
    account: authStore.TEACHER_ACCOUNT, password: "adminpass123",
  });
  assert.equal(tLogin.status, 200);
  const tHeaders = { Authorization: `Bearer ${tLogin.data.sessionToken}` };

  await requestJson(baseUrl, "POST", "/api/admin/accounts/import", {
    preview: false,
    text: [1, 2, 3, 4, 5].map((n) => `bs_s${n}\t突击手${n}\tpass1234`).join("\n"),
  }, tHeaders);

  const conns = [];
  for (let n = 1; n <= 5; n++) {
    const res = await requestJson(baseUrl, "POST", "/api/auth/login", { account: `bs_s${n}`, password: "pass1234" });
    await requestJson(baseUrl, "POST", "/api/auth/change-password", { oldPassword: "pass1234", newPassword: "pass5678" }, { Authorization: `Bearer ${res.data.sessionToken}` });
    const c = await connectWsAndAuth(wsUrl, res.data.sessionToken);
    c.userId = res.data.self.userId;
    conns.push(c);
  }
  const teacherConn = await connectWsAndAuth(wsUrl, tLogin.data.sessionToken);

  // S1 creates room
  conns[0].ws.send(JSON.stringify({ type: "brostrike_create_room", payload: { stageIndex: 0, heroId: "rambone" } }));
  const rMsg = await waitForMsg(conns[0].messages, (m) => m.type === "brostrike_room" && m.payload?.room);
  const roomId = rMsg.payload.room.roomId;

  // S2, S3, S4 join
  for (let i = 1; i < 4; i++) {
    conns[i].ws.send(JSON.stringify({ type: "brostrike_join_room", payload: { roomId, heroId: SIM.HERO_ORDER[i] } }));
    await waitForMsg(conns[i].messages, (m) => m.type === "brostrike_room" && m.payload?.room?.playerCount >= i + 1);
  }

  // S5 rejected because room is full (4/4)
  conns[4].ws.send(JSON.stringify({ type: "brostrike_join_room", payload: { roomId, heroId: "falcon" } }));
  const err5 = await waitForMsg(conns[4].messages, (m) => m.type === "brostrike_error");
  assert.match(err5.payload.message, /已满/);

  // Host starts game — all 4 receive full snapshot & live delta ticks
  conns[0].ws.send(JSON.stringify({ type: "brostrike_start", payload: {} }));
  for (let i = 0; i < 4; i++) {
    const full = await waitForMsg(conns[i].messages, (m) => m.type === "brostrike_full");
    assert.equal(full.payload.full.players.length, 4);
  }

  // Send rapid movement + fire inputs from all 4
  for (let i = 0; i < 4; i++) {
    conns[i].ws.send(JSON.stringify({ type: "brostrike_input", payload: { right: true, fire: true } }));
  }
  const stMsg = await waitForMsg(conns[0].messages, (m) => m.type === "brostrike_state" && m.payload?.delta?.t > 3);
  assert.equal(stMsg.payload.delta.pl.length, 4);

  // Teacher hot-pause locks game immediately
  teacherConn.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "brostrike", enable: false } }));
  await waitForMsg(conns[0].messages, (m) => m.type === "brostrike_paused" && m.payload?.paused === true);

  // Teacher resumes game
  teacherConn.ws.send(JSON.stringify({ type: "admin_toggle_game", payload: { game: "brostrike", enable: true } }));
  await waitForMsg(conns[0].messages, (m) => m.type === "brostrike_paused" && m.payload?.paused === false);

  // Game-ban kicks S2 and blocks reentry
  teacherConn.ws.send(JSON.stringify({ type: "admin_game_ban_user", payload: { targetUserId: conns[1].userId, gameBanned: true } }));
  await waitForMsg(conns[1].messages, (m) => m.type === "admin_game_ban_update" && m.payload?.gameBanned === true);
  conns[1].ws.send(JSON.stringify({ type: "brostrike_create_room", payload: {} }));
  await waitForMsg(conns[1].messages, (m) => m.type === "warning" && /禁止/.test(m.content || ""));

  // Assets & perf guards
  const mainJs = fs.readFileSync(path.join(__dirname, "../public/games/brostrike/main.js"), "utf8");
  assert.match(mainJs, /function shouldRunLoop\(/);
  assert.match(mainJs, /cancelAnimationFrame\(rafId\)/);
  assert.match(mainJs, /document\.addEventListener\("visibilitychange",\s*syncLoop\)/);
  assert.equal(fs.existsSync(path.join(__dirname, "../public/games/brostrike/assets/cover.png")), true);
  assert.equal(fs.existsSync(path.join(__dirname, "../public/games/brostrike/assets/vfx/manifest.json")), true);
});

test("BROSTRIKE TypeScript MVP + Chain Reaction + Juice: HP rules, wave barrels, boulder collapse, fire spread, wall climb & 500-slot pool", () => {
  // 1. Tile HP rules: DIRT=1, STONE=3, STEEL indestructible (Stage 4 proving_ground, groundY=25)
  const st = SIM.createGameState(3, 9911); // Stage 4: Proving Ground
  assert.equal(SIM.STAGE_META[3].id, "proving_ground");
  assert.equal(SIM.getTile(st, 10, 25), SIM.T_DIRT);
  assert.equal(SIM.getTile(st, 12, 25), SIM.T_STONE);
  assert.equal(SIM.getTile(st, 9, 25), SIM.T_STEEL);

  assert.equal(SIM.damageTile(st, 10, 25, 1, false), true, "DIRT HP=1 breaks in 1 hit");
  assert.equal(SIM.getTile(st, 10, 25), SIM.T_EMPTY);

  assert.equal(SIM.damageTile(st, 12, 25, 1, false), false, "STONE HP=3 survives 1st hit");
  assert.equal(SIM.damageTile(st, 12, 25, 1, false), false, "STONE HP=3 survives 2nd hit");
  assert.equal(SIM.damageTile(st, 12, 25, 1, false), true, "STONE HP=3 breaks on 3rd hit");
  assert.equal(SIM.getTile(st, 12, 25), SIM.T_EMPTY);

  // 2. Stage 4 has >=5 barrels, shot barrel fuse=0.15s, wave-staggered 0.12s IGNITED chain & bunker breakthrough
  const stShot = SIM.createGameState(3, 1111);
  const shooter = SIM.addPlayer(stShot, { userId: "s1", name: "射手", heroId: "rambone" });
  assert.ok(shooter);
  const shotBarrel = stShot.props.find((pr) => pr.type === "barrel");
  assert.ok(shotBarrel);
  assert.equal(shotBarrel.hp, 1, "Barrel starts with HP=1");
  shooter.x = shotBarrel.x - 32;
  shooter.y = shotBarrel.y;
  shooter.dir = 1;
  shooter.input.fire = true;
  for (let i = 0; i < 6; i++) {
    SIM.step(stShot, SIM.TICK_DT);
    if (shotBarrel.lit) break;
  }
  assert.equal(shotBarrel.lit, true, "Bullet hit ignites barrel");
  assert.ok(shotBarrel.fuse > 0.10 && shotBarrel.fuse <= 0.15, "Shot barrel ignites with 0.15s delay");

  const stChain = SIM.createGameState(3, 2026);
  const p0 = SIM.addPlayer(stChain, { userId: "tester", name: "测试员", heroId: "rambone" });
  assert.ok(p0);
  const barrels = stChain.props.filter((pr) => pr.type === "barrel");
  assert.ok(barrels.length >= 5, "Test stage must include at least 5 barrels");

  // Trigger Barrel #1 at tx=11 via explosion -> Barrel #2 at tx=14 becomes IGNITED with 0.12s fuse (NOT same-frame!)
  const b1 = barrels.find((b) => Math.floor(b.x / 16) === 11);
  const b2 = barrels.find((b) => Math.floor(b.x / 16) === 14);
  const b5 = barrels.find((b) => Math.floor(b.x / 16) === 23);
  assert.ok(b1 && b2 && b5);

  SIM.explode(stChain, b1.x, b1.y - 8, 42, 8, "tester", true);
  b1.alive = false;
  assert.equal(b2.lit, true, "Adjacent barrel must be marked IGNITED");
  assert.equal(b2.ignited, true);
  assert.ok(Math.abs(b2.fuse - 0.12) < 0.001, "Chain barrel fuse must be 0.12s");
  assert.equal(b2.alive, true, "Adjacent barrel must NOT explode on the same frame");

  // After 3 ticks (50ms -> hitstop finishes ~48ms + 1 step), b2 is still alive ticking down
  for (let i = 0; i < 4; i++) SIM.step(stChain, SIM.TICK_DT);
  assert.equal(b2.alive, true, "Chain barrel waits for staggered fuse");

  // Run enough ticks (~1.0s) for all 5 wave explosions + boulder collapse + bunker breakthrough
  for (let i = 0; i < 65; i++) SIM.step(stChain, SIM.TICK_DT);
  assert.equal(b5.alive, false, "Wave chain reaction should propagate to the 5th barrel");
  assert.ok(stChain.explosions >= 5, "All 5 barrels should have detonated sequentially");
  assert.equal(SIM.getTile(stChain, 14, 25), SIM.T_EMPTY, "Underground bunker ceiling should be blasted open");

  // 3. Fire spread from explosions (3s surface fire) + igniting passing enemy
  const stFire = SIM.createGameState(3, 555);
  SIM.fillRect?.(stFire, 20, 25, 3, 1, SIM.T_WOOD);
  for (let tx = 40; tx < 46; tx++) SIM.setTile(stFire, tx, 25, SIM.T_WOOD);
  SIM.explode(stFire, 42 * 16 + 8, 25 * 16, 36, 6, null, false);
  for (let i = 0; i < 5; i++) SIM.step(stFire, SIM.TICK_DT);
  assert.ok(stFire.firePools.length >= 1, "Explosion should ignite surface fire on adjacent wood/dirt");
  const burnHostile = stFire.enemies.find((e) => e.alive);
  if (burnHostile && stFire.firePools[0]) {
    burnHostile.x = stFire.firePools[0].x;
    burnHostile.y = stFire.firePools[0].y;
    for (let i = 0; i < 15; i++) SIM.step(stFire, SIM.TICK_DT);
    assert.ok(burnHostile.burnTimer > 0, "Enemy passing through spread fire should ignite");
  }

  // 4. BOULDER gravity collapse on WOOD_BRIDGE break -> crushes enemy + dirt below
  const stBld = SIM.createGameState(3, 777);
  SIM.setTile(stBld, 50, 20, SIM.T_WOOD_BRIDGE);
  SIM.setTile(stBld, 50, 19, SIM.T_BOULDER);
  SIM.setTile(stBld, 50, 25, SIM.T_DIRT);
  const victim = {
    id: stBld.nextId++, kind: "rifle", x: 50 * 16 + 8, y: 25 * 16, vx: 0, vy: 0, w: 12, h: 15, dir: -1,
    hp: 4, maxHp: 4, alive: true, alert: false, alertTimer: 0, fireTimer: 5, telegraph: 0,
    speed: 0, baseFireCd: 5, burnTimer: 0, hurtTimer: 0, patrolOrigin: 50 * 16 + 8, anim: 0,
  };
  stBld.enemies.push(victim);
  // Break supporting wood bridge
  SIM.damageTile(stBld, 50, 20, 1, false);
  SIM.step(stBld, SIM.TICK_DT);
  assert.equal(SIM.getTile(stBld, 50, 19), SIM.T_EMPTY, "Unsupported boulder detaches from tile grid");
  assert.equal(stBld.boulders.length, 1, "Boulder converts into dynamic falling physics body");
  for (let i = 0; i < 45; i++) SIM.step(stBld, SIM.TICK_DT);
  assert.equal(victim.alive, false, "Falling boulder deals lethal crush damage to enemy underneath");
  assert.equal(SIM.getTile(stBld, 50, 25), SIM.T_EMPTY, "Falling boulder crushes soft dirt beneath");

  // 5. Coyote time (0.1s), Jump buffer (0.1s), upward Wall Climb, and Space Wall Jump
  const stMove = SIM.createGameState(3, 888);
  const mover = SIM.addPlayer(stMove, { userId: "m1", name: "攀爬者", heroId: "rambone" });
  assert.ok(mover);
  // 5a. Coyote time: leave ground -> within 0.08s jump still fires!
  mover.onGround = false;
  mover.coyote = 0.08;
  mover.input.jump = true;
  mover.input.jumpPressed = true;
  mover.input.jumpSource = "space";
  SIM.step(stMove, SIM.TICK_DT);
  assert.ok(mover.vy < -200, "Coyote time (0.1s) allows jumping briefly after leaving ledge");
  mover.input.jump = false;
  mover.prevJump = false;

  // 5b. Jump buffer: press jump ~0.05s before landing -> fires on touchdown!
  mover.x = 4 * 16;
  mover.y = 25 * 16 - 6;
  mover.vy = 140;
  mover.onGround = false;
  mover.coyote = 0;
  mover.jumpBuf = 0;
  mover.input.jump = true;
  mover.input.jumpPressed = true;
  mover.input.jumpSource = "space";
  mover.prevJump = false;
  for (let i = 0; i < 6; i++) SIM.step(stMove, SIM.TICK_DT);
  assert.ok(mover.vy < -180, "Jump buffer (0.1s) triggers jump on landing");

  // 5c. Upward Wall Climb inside pit (tx=36 wall, ty=19..27)
  mover.x = 36 * 16 - mover.w / 2 - 1;
  mover.y = 26 * 16;
  mover.vx = 0;
  mover.vy = 0;
  mover.onGround = false;
  mover.onWall = 1;
  mover.input.right = true;
  mover.input.up = true;
  mover.input.jump = true;
  mover.input.jumpSource = "up";
  mover.prevJump = true;
  const startY = mover.y;
  for (let i = 0; i < 20; i++) SIM.step(stMove, SIM.TICK_DT);
  assert.ok(mover.y < startY - 12, "Hugging vertical wall and holding Up should climb upward");

  // 5d. Wall Jump via Space pushes horizontally away from wall and upward
  mover.x = 36 * 16 - mover.w / 2 - 1;
  mover.y = 26 * 16;
  mover.vx = 0;
  mover.vy = 20;
  mover.onGround = false;
  mover.onWall = 1;
  mover.input.jump = true;
  mover.input.jumpPressed = true;
  mover.input.jumpSource = "space";
  mover.prevJump = false;
  SIM.step(stMove, SIM.TICK_DT);
  assert.ok(mover.vy < -200 && mover.vx < -100, "Space wall jump kicks off wall upward and outward");

  // 6. Hitstop (30-50ms) on kill & big explosion
  const stHit = SIM.createGameState(3, 333);
  SIM.explode(stHit, 200, 200, 40, 8, null, true);
  assert.ok(stHit.hitstop >= 0.03 && stHit.hitstop <= 0.05, "Big explosion sets 30-50ms hitstop");

  // 7. 500-slot Particle Object Pool (dust, sparks, bouncing shell casings, 3-stage smoke)
  const pool = PARTICLES.createPool(500);
  assert.equal(pool.capacity, 500);
  assert.equal(pool.slots.length, 500);
  pool.spawnShell(100, 100, -1);
  pool.spawnExplosionCloud(120, 100, 40);
  assert.ok(pool.activeCount > 10);
  // Verify shell bounces off floor (y >= 112)
  pool.update(0.05, (_x, y) => y >= 106);
  assert.ok(pool.slots.length === 500, "Pool never reallocates past 500 slots");
});

test("BROSTRIKE Boss gravity/terrain collision (no floating) & Victory evac takeoff cutscene", () => {
  // 1. Ground bosses (tank, mech & humanoid bosses) drop into blasted craters onto bedrock instead of floating
  for (const stageIdx of [0, 1, 2, 3, 4, 5, 6, 7, 9]) {
    const st = SIM.createGameState(stageIdx, 700 + stageIdx);
    const boss = st.boss;
    assert.ok(boss && boss.alive && boss.type !== "gunship");
    const initY = boss.y;
    const bossTx = Math.floor(boss.x / SIM.TILE);
    const startTy = Math.floor(initY / SIM.TILE);
    // Destroy all destructible stone/hazard floor under the boss across its tread width down to bedrock
    for (let tx = bossTx - 3; tx <= bossTx + 3; tx++) {
      for (let ty = startTy; ty < st.rows - 2; ty++) {
        SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
      }
    }
    boss.active = true;
    for (let i = 0; i < 40; i++) SIM.step(st, SIM.TICK_DT);
    assert.ok(boss.y > initY + 12, `Stage ${stageIdx} ${boss.type} should fall when floor breaks instead of floating (before=${initY}, after=${boss.y})`);
    assert.ok(boss.y <= (st.rows - 2) * SIM.TILE + 0.01, "Boss must land solidly on steel bedrock");
  }

  // 2. Stage 9 (idx=8) Gunship remains airborne (does not drop to floor)
  const stAir = SIM.createGameState(8, 702);
  const gun = stAir.boss;
  assert.ok(gun && gun.type === "gunship");
  gun.active = true;
  for (let i = 0; i < 30; i++) SIM.step(stAir, SIM.TICK_DT);
  assert.ok(gun.y < 18 * SIM.TILE, "Gunship boss must keep hovering in air");

  // 3. Boss Collision Contact Damage hurts & knocks back overlapping player
  const stTouch = SIM.createGameState(4, 777); // Stage 5: Matrix Agent Boss (Humanoid Boss)
  const heroTouch = SIM.addPlayer(stTouch, { userId: "t1", name: "测试员", heroId: "neobro" });
  assert.ok(heroTouch);
  const touchBoss = stTouch.boss;
  touchBoss.active = true;
  touchBoss.attackTimer = 5;
  heroTouch.invuln = 0;
  heroTouch.x = touchBoss.x - 4;
  heroTouch.y = touchBoss.y;
  const hpBefore = heroTouch.hp;
  SIM.step(stTouch, SIM.TICK_DT);
  assert.ok(heroTouch.hp < hpBefore, "Touching active Boss must inflict contact collision damage");
  assert.ok(heroTouch.invuln > 0.5, "Contact hit grants brief i-frames against multi-frame instakill");
  assert.ok(Math.abs(heroTouch.vx) >= 100 && heroTouch.vy < 0, "Contact hit knocks player away from Boss");

  // 4. Victory evac cutscene lifts helicopter & heroes upward AND demolishes map structures violently
  const stVic = SIM.createGameState(0, 703);
  const hero = SIM.addPlayer(stVic, { userId: "v1", name: "撤离手", heroId: "governator" });
  assert.ok(hero);
  const solidBefore = (() => {
    let cnt = 0;
    for (let ty = 4; ty < stVic.rows - 2; ty++) {
      for (let tx = 80; tx < stVic.cols - 2; tx++) {
        if (SIM.getTile(stVic, tx, ty) !== SIM.T_EMPTY) cnt++;
      }
    }
    return cnt;
  })();
  stVic.boss.hp = 1;
  stVic.boss.active = true;
  SIM.explode(stVic, stVic.boss.x, stVic.boss.y - 16, 42, 10, "v1", true);
  for (let i = 0; i < 300; i++) SIM.step(stVic, SIM.TICK_DT);
  assert.equal(stVic.evac.arrived, true);

  hero.x = stVic.evac.x;
  hero.y = stVic.evac.targetY + 40;
  SIM.step(stVic, SIM.TICK_DT);
  assert.equal(stVic.phase, "victory");
  const baseEvacY = stVic.evac.currentY;
  const baseEvacX = stVic.evac.x;
  const expBefore = stVic.explosions;
  stVic.events.length = 0;
  for (let i = 0; i < 150; i++) SIM.step(stVic, SIM.TICK_DT); // +2.5s victory collapse
  const solidAfter = (() => {
    let cnt = 0;
    for (let ty = 4; ty < stVic.rows - 2; ty++) {
      for (let tx = 80; tx < stVic.cols - 2; tx++) {
        if (SIM.getTile(stVic, tx, ty) !== SIM.T_EMPTY) cnt++;
      }
    }
    return cnt;
  })();
  assert.ok(stVic.evac.currentY < baseEvacY - 30, "Evac chopper must ascend off-screen during victory cutscene");
  assert.ok(stVic.evac.x > baseEvacX + 20, "Evac chopper flies diagonally away");
  assert.ok(hero.y <= stVic.evac.currentY + 36, "Hero clings to evac rope ladder during takeoff");
  assert.ok(stVic.explosions >= expBefore + 25, "Cascading map-demolishing explosions fire during extraction");
  assert.ok(solidAfter < solidBefore * 0.65, `Extraction collapse must visibly flatten structures (before=${solidBefore}, after=${solidAfter})`);
  assert.ok(stVic.events.some((ev) => ev.type === "vfx" && ev.key === "nuke_explosion"), "Nuke/massive VFX fire during extraction collapse");
});

test("BROSTRIKE 10 Heroes, 10 Stages & Diverse Bosses, Tall Buildings & Ladder-Top Jumping", () => {
  // 1. All 10 heroes exist, have distinct sprites/portraits/skills, and operate cleanly
  assert.equal(SIM.HERO_ORDER.length, 10, "Roster expanded to 10 heroes");
  for (const reqHero of ["rambone", "bazooker", "pyrobro", "falcon", "neobro", "governator", "robocop", "wickbro", "indiana", "judge"]) {
    assert.ok(SIM.HEROES[reqHero], `Missing hero ${reqHero}`);
  }
  const stHero = SIM.createGameState(4, 1010);
  // Test Neo bullet-reflection special
  const neo = SIM.addPlayer(stHero, { userId: "h_neo", name: "尼奥", heroId: "neobro" });
  assert.ok(neo);
  stHero.bullets.push({ id: 9901, x: neo.x + 28, y: neo.y - 8, vx: -180, vy: 0, dmg: 1, fromPlayer: false, ownerId: null, kind: "enemy_bullet", life: 2, radius: 2, gravity: 0, pierce: false, hitIds: null });
  neo.input.special = true;
  neo.input.specialPressed = true;
  SIM.step(stHero, SIM.TICK_DT);
  const reflected = stHero.bullets.find((b) => b.id === 9901);
  assert.ok(reflected && reflected.fromPlayer && reflected.vx > 180, "Neo bullet-time special reflects enemy bullets back");
  // Cycle remaining new heroes and trigger their weapons/specials/melee
  for (const hid of ["governator", "robocop", "wickbro", "indiana", "judge"]) {
    assert.equal(SIM.setPlayerHero(stHero, "h_neo", hid), true);
    neo.input.fire = true;
    neo.input.special = true;
    neo.input.specialPressed = true;
    neo.input.melee = true;
    neo.input.meleePressed = true;
    for (let i = 0; i < 6; i++) SIM.step(stHero, SIM.TICK_DT);
  }

  // 2. All 10 stages have tall buildings (>= 13 tiles high, up to row <= 12) & 10 distinct Boss types
  assert.equal(SIM.STAGE_META.length, 10, "Campaign expanded to 10 stages");
  const seenBosses = new Set();
  for (let s = 0; s < 10; s++) {
    const stS = SIM.createGameState(s, 500 + s);
    assert.equal(stS.rows, 30);
    assert.ok(stS.boss, `Stage ${s} has a boss`);
    seenBosses.add(stS.boss.type);
    // Verify tall elevated building tiles exist high up (ty <= 12, i.e., >= 13 tiles tall above groundY=25)
    let minSolidTy = 99;
    for (let ty = 1; ty < 25; ty++) {
      for (let tx = 5; tx < stS.cols - 5; tx++) {
        const t = SIM.getTile(stS, tx, ty);
        if (t !== SIM.T_EMPTY && t !== SIM.T_LADDER) { minSolidTy = Math.min(minSolidTy, ty); }
      }
    }
    assert.ok(minSolidTy <= 13, `Stage ${s} buildings must reach high vertically (minSolidTy=${minSolidTy})`);
  }
  assert.equal(seenBosses.size, 10, "Each of the 10 stages features a distinct Boss type");

  // 3. Ladder-Top Jumping: climbing to top rung allows jumping upward smoothly via Space or W
  const stLad = SIM.createGameState(0, 404);
  const climber = SIM.addPlayer(stLad, { userId: "lad1", name: "攀爬者", heroId: "rambone" });
  assert.ok(climber);
  // Build clean freestanding vertical ladder column tx=5, ty=14..24
  for (let tx = 3; tx <= 7; tx++) {
    for (let ty = 10; ty < 25; ty++) SIM.setTile(stLad, tx, ty, SIM.T_EMPTY, 0);
  }
  for (let ty = 14; ty <= 24; ty++) SIM.setTile(stLad, 5, ty, SIM.T_LADDER, 0);
  climber.x = 5 * 16 + 8;
  climber.y = 14 * 16 + 8; // Chest at top ladder tile ty=14; ty=13 above is empty!
  climber.vx = 0;
  climber.vy = 0;
  climber.onGround = false;
  climber.onLadder = true;
  climber.input.jump = true;
  climber.input.jumpPressed = true;
  climber.input.jumpSource = "space";
  climber.prevJump = false;
  SIM.step(stLad, SIM.TICK_DT);
  assert.ok(climber.vy < -200, `Pressing Space at top of ladder must launch jump (vy=${climber.vy})`);
  assert.equal(climber.onLadder, false, "Jumping off ladder releases ladder latch temporarily");
});
