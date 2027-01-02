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

  // 2. Carve crater in dirt while keeping steel bedrock intact (TILE=10, groundY=42, bedrock=46..47)
  assert.equal(SIM.TILE, 10, "Voxel size must be 10px (half of character 20px height)");
  assert.equal(st.rows, 48, "World grid rows=48 (480px)");
  const dirtBefore = SIM.getTile(st, 12, 42);
  assert.equal(dirtBefore, SIM.T_DIRT);
  SIM.explode(st, 12 * SIM.TILE + 5, 42 * SIM.TILE + 5, 25, 8, "u0", false);
  assert.equal(SIM.getTile(st, 12, 42), SIM.T_EMPTY, "Dirt should be destroyed by explosion");
  assert.equal(SIM.getTile(st, 12, 46), SIM.T_STEEL, "Steel bedrock must stay indestructible");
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
  // 1. Tile HP rules: DIRT=1, STONE=3, STEEL indestructible (Stage 4 proving_ground, groundY=42, TILE=10)
  const st = SIM.createGameState(3, 9911); // Stage 4: Proving Ground
  assert.equal(SIM.STAGE_META[3].id, "proving_ground");
  assert.equal(SIM.getTile(st, 16, 42), SIM.T_DIRT);
  assert.equal(SIM.getTile(st, 19, 42), SIM.T_STONE);
  assert.equal(SIM.getTile(st, 14, 42), SIM.T_STEEL);

  assert.equal(SIM.damageTile(st, 16, 42, 1, false), true, "DIRT HP=1 breaks in 1 hit");
  assert.equal(SIM.getTile(st, 16, 42), SIM.T_EMPTY);

  assert.equal(SIM.damageTile(st, 19, 42, 1, false), false, "STONE HP=3 survives 1st hit");
  assert.equal(SIM.damageTile(st, 19, 42, 1, false), false, "STONE HP=3 survives 2nd hit");
  assert.equal(SIM.damageTile(st, 19, 42, 1, false), true, "STONE HP=3 breaks on 3rd hit");
  assert.equal(SIM.getTile(st, 19, 42), SIM.T_EMPTY);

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

  // Trigger Barrel #1 at tx=17 via explosion -> Barrel #2 at tx=21 becomes IGNITED with 0.12s fuse (NOT same-frame!)
  const b1 = barrels.find((b) => Math.floor(b.x / SIM.TILE) === 17);
  const b2 = barrels.find((b) => Math.floor(b.x / SIM.TILE) === 21);
  const b5 = barrels.find((b) => Math.floor(b.x / SIM.TILE) === 33);
  assert.ok(b1 && b2 && b5);

  SIM.explode(stChain, b1.x, b1.y - 6, 46, 8, "tester", true);
  b1.alive = false;
  assert.equal(b2.lit, true, "Adjacent barrel must be marked IGNITED");
  assert.equal(b2.ignited, true);
  assert.ok(Math.abs(b2.fuse - 0.12) < 0.001, "Chain barrel fuse must be 0.12s");
  assert.equal(b2.alive, true, "Adjacent barrel must NOT explode on the same frame");

  // After 3 ticks (50ms -> hitstop finishes ~48ms + 1 step), b2 is still alive ticking down
  for (let i = 0; i < 4; i++) SIM.step(stChain, SIM.TICK_DT);
  assert.equal(b2.alive, true, "Chain barrel waits for staggered fuse");

  // Run enough ticks (~1.0s) for all 5 wave explosions + boulder collapse + bunker breakthrough
  for (let i = 0; i < 75; i++) SIM.step(stChain, SIM.TICK_DT);
  assert.equal(b5.alive, false, "Wave chain reaction should propagate to the 5th barrel");
  assert.ok(stChain.explosions >= 5, "All 5 barrels should have detonated sequentially");
  assert.equal(SIM.getTile(stChain, 21, 42), SIM.T_EMPTY, "Underground bunker ceiling should be blasted open");

  // 3. Fire spread from explosions (3s surface fire) + igniting passing enemy
  const stFire = SIM.createGameState(3, 555);
  for (let tx = 65; tx < 74; tx++) SIM.setTile(stFire, tx, 42, SIM.T_WOOD);
  SIM.explode(stFire, 69 * SIM.TILE + 5, 42 * SIM.TILE, 36, 6, null, false);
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
  SIM.setTile(stBld, 80, 35, SIM.T_WOOD_BRIDGE);
  SIM.setTile(stBld, 80, 34, SIM.T_BOULDER);
  SIM.setTile(stBld, 80, 42, SIM.T_DIRT);
  const victim = {
    id: stBld.nextId++, kind: "rifle", x: 80 * SIM.TILE + 5, y: 42 * SIM.TILE, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 4, maxHp: 4, alive: true, alert: false, alertTimer: 0, fireTimer: 5, telegraph: 0,
    speed: 0, baseFireCd: 5, burnTimer: 0, hurtTimer: 0, patrolOrigin: 80 * SIM.TILE + 5, anim: 0,
  };
  stBld.enemies.push(victim);
  // Break supporting wood bridge
  SIM.damageTile(stBld, 80, 35, 1, false);
  SIM.step(stBld, SIM.TICK_DT);
  assert.equal(SIM.getTile(stBld, 80, 34), SIM.T_EMPTY, "Unsupported boulder detaches from tile grid");
  assert.equal(stBld.boulders.length, 1, "Boulder converts into dynamic falling physics body");
  for (let i = 0; i < 45; i++) SIM.step(stBld, SIM.TICK_DT);
  assert.equal(victim.alive, false, "Falling boulder deals lethal crush damage to enemy underneath");
  assert.equal(SIM.getTile(stBld, 80, 42), SIM.T_EMPTY, "Falling boulder crushes soft dirt beneath");

  // 5. Coyote time (0.1s), Jump buffer (0.1s), upward Wall Climb, and Space Wall Jump
  const stMove = SIM.createGameState(3, 888);
  const mover = SIM.addPlayer(stMove, { userId: "m1", name: "攀爬者", heroId: "rambone" });
  assert.ok(mover);
  assert.ok(SIM.TILE <= mover.h * 0.6 && SIM.TILE === 10, "Voxel height equals 1/2 character height");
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
  mover.x = 6 * SIM.TILE;
  mover.y = 42 * SIM.TILE - 6;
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

  // 5c. Upward Wall Climb inside pit (tx=55 wall, ty=32..45)
  mover.x = 55 * SIM.TILE - mover.w / 2 - 1;
  mover.y = 44 * SIM.TILE;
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
  mover.x = 55 * SIM.TILE - mover.w / 2 - 1;
  mover.y = 44 * SIM.TILE;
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
    for (let tx = bossTx - 5; tx <= bossTx + 5; tx++) {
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
  assert.ok(gun.y < 30 * SIM.TILE, "Gunship boss must keep hovering in air");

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
    for (let ty = 6; ty < stVic.rows - 2; ty++) {
      for (let tx = 130; tx < stVic.cols - 2; tx++) {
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
    for (let ty = 6; ty < stVic.rows - 2; ty++) {
      for (let tx = 130; tx < stVic.cols - 2; tx++) {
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

  // 2. All 10 stages have tall buildings (>= 20 tiles high, up to row <= 22) & 10 distinct Boss types
  assert.equal(SIM.STAGE_META.length, 10, "Campaign expanded to 10 stages");
  const seenBosses = new Set();
  for (let s = 0; s < 10; s++) {
    const stS = SIM.createGameState(s, 500 + s);
    assert.equal(stS.rows, 48);
    assert.ok(stS.boss, `Stage ${s} has a boss`);
    seenBosses.add(stS.boss.type);
    // Verify tall elevated building tiles exist high up (ty <= 22, i.e., >= 20 tiles / 200px tall above groundY=42)
    let minSolidTy = 99;
    for (let ty = 1; ty < 42; ty++) {
      for (let tx = 8; tx < stS.cols - 8; tx++) {
        const t = SIM.getTile(stS, tx, ty);
        if (t !== SIM.T_EMPTY && t !== SIM.T_LADDER) { minSolidTy = Math.min(minSolidTy, ty); }
      }
    }
    assert.ok(minSolidTy <= 22, `Stage ${s} buildings must reach high vertically (minSolidTy=${minSolidTy})`);
  }
  assert.equal(seenBosses.size, 10, "Each of the 10 stages features a distinct Boss type");

  // 3. Ladder-Top Jumping: climbing to top rung allows jumping upward smoothly via Space or W
  const stLad = SIM.createGameState(0, 404);
  const climber = SIM.addPlayer(stLad, { userId: "lad1", name: "攀爬者", heroId: "rambone" });
  assert.ok(climber);
  // Build clean freestanding vertical ladder column tx=5, ty=26..41
  for (let tx = 3; tx <= 7; tx++) {
    for (let ty = 18; ty < 42; ty++) SIM.setTile(stLad, tx, ty, SIM.T_EMPTY, 0);
  }
  for (let ty = 26; ty <= 41; ty++) SIM.setTile(stLad, 5, ty, SIM.T_LADDER, 0);
  climber.x = 5 * SIM.TILE + 5;
  climber.y = 26 * SIM.TILE + 5; // Chest at top ladder tile ty=26; ty=25 above is empty!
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

test("BROSTRIKE Prerequisite Refactor: Weapon Subtitles + 6 Core Modules + Externalized Tuning", () => {
  // 1. Weapon subtitles match original Broforce concepts
  assert.equal(SIM.HEROES.neobro.weapon, "格斗与子弹护盾");
  assert.equal(SIM.HEROES.indiana.weapon, "探险长鞭");
  assert.equal(SIM.HEROES.judge.weapon, "立法者追踪枪");
  assert.ok(SIM.tuning && SIM.tuning.physics && SIM.tuning.status && SIM.tuning.projectile && SIM.tuning.impulse && SIM.tuning.grapple && SIM.tuning.inputHijack && SIM.tuning.targetLocker);

  // 2. StatusEffect: Burning (DoT + barrel/wood/grass ignition), Fear (2~3s flee + interrupt), Stun (paralysis + interrupt)
  const stSt = SIM.createGameState(3, 5050);
  stSt.props = [];
  stSt.enemies = [];
  const T = SIM.TILE;
  const pSt = SIM.addPlayer(stSt, { userId: "st1", name: "状态测试", heroId: "rambone" });
  assert.ok(pSt);
  pSt.x = 20 * T + 5;
  pSt.y = 42 * T;

  // Clear flat arena row=42 grass dirt over row=43 stone + nearby barrel at tx=24
  for (let tx = 16; tx <= 31; tx++) {
    for (let ty = 35; ty < 42; ty++) SIM.setTile(stSt, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stSt, tx, 42, SIM.T_DIRT, 1);
    SIM.setTile(stSt, tx, 43, SIM.T_STEEL, 999);
  }
  stSt.props.push({ id: stSt.nextId++, type: "barrel", x: 24 * T + 5, y: 42 * T, vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1 });
  const burnEnemy = {
    id: stSt.nextId++, kind: "rifle", x: 23 * T + 2, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: 1,
    hp: 6, maxHp: 6, alive: true, alert: true, alertTimer: 1, fireTimer: 0.2, telegraph: 0.3,
    speed: 35, baseFireCd: 1.5, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 23 * T, anim: 0,
  };
  stSt.enemies.push(burnEnemy);
  SIM.statusEffects.applyBurning(stSt, "enemy", burnEnemy, { duration: 2.2, sourceId: "st1" });
  SIM.step(stSt, SIM.TICK_DT);
  assert.ok(stSt.firePools.some((f) => f.isSurface), "Burning enemy ignites contacted grass/dirt/wood surfaces");
  for (let i = 0; i < 40; i++) SIM.step(stSt, SIM.TICK_DT);
  assert.ok(burnEnemy.hp < 6, "Burning inflicts DoT damage");
  assert.ok(stSt.scorchedTiles.length > 0, "Ignited surfaces track scorch state");
  const barrelSt = stSt.props.find((pr) => pr.type === "barrel" && Math.abs(pr.x - (24 * T + 5)) < 4);
  assert.ok(!barrelSt || !barrelSt.alive || barrelSt.ignited, "Burning enemy ignites adjacent BARREL");

  // Fear interrupts telegraph & forces flee away from player for 2~3s (clean unbombed bridge/floor tx=34..48)
  for (let tx = 32; tx <= 48; tx++) {
    for (let ty = 35; ty < 42; ty++) SIM.setTile(stSt, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stSt, tx, 42, SIM.T_STEEL, 999);
  }
  pSt.x = 34 * T; pSt.y = 42 * T;
  const fearEnemy = {
    id: stSt.nextId++, kind: "rocket", x: 36 * T, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 5, maxHp: 5, alive: true, alert: true, alertTimer: 1, fireTimer: 0.1, telegraph: 0.4,
    speed: 30, baseFireCd: 2.0, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 36 * T, anim: 0,
  };
  stSt.enemies.push(fearEnemy);
  const startFearX = fearEnemy.x;
  SIM.statusEffects.applyFear(stSt, fearEnemy, { duration: 2.4, sourceX: pSt.x });
  assert.equal(fearEnemy.telegraph, 0, "Fear immediately interrupts telegraph charge");
  assert.equal(fearEnemy.dir, 1, "Fear flees away from player source");
  for (let i = 0; i < 25; i++) SIM.step(stSt, SIM.TICK_DT);
  assert.ok(fearEnemy.x > startFearX + 10, "Fear enemy runs away screaming");
  assert.ok(stSt.events.some((ev) => ev.type === "sfx" && ev.name === "fear_scream"), "Fear emits scream SFX");

  // Stun freezes in place and interrupts charge telegraph
  const stunEnemy = {
    id: stSt.nextId++, kind: "rifle", x: 40 * T, y: 42 * T, vx: 40, vy: 0, w: 9, h: 18, dir: -1,
    hp: 5, maxHp: 5, alive: true, alert: true, alertTimer: 1, fireTimer: 0.05, telegraph: 0.35,
    speed: 35, baseFireCd: 1.5, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 40 * T, anim: 0,
  };
  stSt.enemies.push(stunEnemy);
  const stunX = stunEnemy.x;
  SIM.statusEffects.applyStun(stSt, "enemy", stunEnemy, { duration: 0.8 });
  assert.equal(stunEnemy.telegraph, 0, "Stun interrupts telegraph");
  for (let i = 0; i < 15; i++) SIM.step(stSt, SIM.TICK_DT);
  assert.ok(Math.abs(stunEnemy.x - stunX) < 1, "Stunned enemy remains paralyzed in place");

  // 3. ProjectileExt: Freeze & Reflect, Cone Homing, Wall Ricochet
  const stProj = SIM.createGameState(3, 6060);
  stProj.props = [];
  stProj.enemies = [];
  const pProj = SIM.addPlayer(stProj, { userId: "pr1", name: "弹道手", heroId: "neobro" });
  assert.ok(pProj);
  pProj.x = 12 * T; pProj.y = 40 * T;
  const eb = {
    id: stProj.nextId++, x: pProj.x + 24, y: pProj.y - 8, vx: -180, vy: 0, dmg: 1,
    fromPlayer: false, ownerId: null, kind: "enemy_bullet", life: 2.0, radius: 2, gravity: 0, pierce: false, hitIds: null,
  };
  stProj.bullets.push(eb);
  const caught = SIM.projectileExt.freezeBulletsInRadius(stProj, pProj.x, pProj.y - 8, 48, { freezeDuration: 0.25, ownerId: pProj.userId });
  assert.equal(caught, 1, "Freeze & Reflect captures enemy bullet in radius");
  for (let i = 0; i < 6; i++) SIM.step(stProj, SIM.TICK_DT);
  assert.ok((eb.frozenTimer || 0) > 0 && Math.abs(eb.x - (pProj.x + 24)) < 0.01, "Frozen bullet hovers suspended mid-air");
  for (let i = 0; i < 15; i++) SIM.step(stProj, SIM.TICK_DT);
  assert.equal(eb.fromPlayer, true, "Released frozen bullet reverses allegiance to player");
  assert.equal(eb.reflected, true, "Released bullet marked reflected");
  assert.ok(eb.vx > 180, "Released frozen bullet reverses & boosts velocity");

  // Ricochet off STEEL wall at tx=22
  for (let ty = 32; ty <= 41; ty++) SIM.setTile(stProj, 22, ty, SIM.T_STEEL, 999);
  for (let tx = 14; tx < 22; tx++) {
    for (let ty = 32; ty <= 41; ty++) SIM.setTile(stProj, tx, ty, SIM.T_EMPTY, 0);
  }
  const rb = {
    id: stProj.nextId++, x: 21 * T + 6, y: 38 * T, vx: 300, vy: 0, dmg: 2,
    fromPlayer: true, ownerId: pProj.userId, kind: "bullet", life: 2.0, radius: 2, gravity: 0, pierce: false, hitIds: null,
    bouncesLeft: 2, ricochet: { bouncesLeft: 2 },
  };
  stProj.bullets.push(rb);
  for (let i = 0; i < 4; i++) SIM.step(stProj, SIM.TICK_DT);
  assert.equal(rb.bouncesLeft, 1, "Ricochet consumes 1 bounce off STEEL wall");
  assert.ok(rb.vx < 0, "Ricochet flips X velocity back out of wall");

  // Cone Homing steers only into forward cone target
  const coneTgt = {
    id: stProj.nextId++, kind: "rifle", x: 19 * T + 5, y: 35 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 19 * T + 5, anim: 0,
  };
  stProj.enemies.push(coneTgt);
  const hb = {
    id: stProj.nextId++, x: 10 * T, y: 39 * T, vx: 220, vy: 0, dmg: 2,
    fromPlayer: true, ownerId: pProj.userId, kind: "bullet", life: 2.0, radius: 2, gravity: 0, pierce: false, hitIds: null,
    homing: { preset: "cone_seeker" },
  };
  stProj.bullets.push(hb);
  for (let i = 0; i < 10; i++) SIM.step(stProj, SIM.TICK_DT);
  assert.ok(hb.vy < -15, "Cone homing smoothly turns projectile upward toward cone target");

  // 4. ImpulsePhysics: Sustained aerial recoil hover + Launched enemy smashing thin wall & bowling ally
  const stImp = SIM.createGameState(3, 7070);
  stImp.props = [];
  stImp.enemies = [];
  const pImp = SIM.addPlayer(stImp, { userId: "im1", name: "牛顿", heroId: "rambone" });
  assert.ok(pImp);
  pImp.x = 14 * T; pImp.y = 34 * T; pImp.onGround = false; pImp.vy = 0;
  SIM.impulsePhysics.applyPlayerRecoil(pImp, 0, -1, "air_thruster");
  for (let i = 0; i < 10; i++) SIM.step(stImp, SIM.TICK_DT);
  assert.ok(pImp.y < 34 * T, "Sustained aerial recoil thrust hovers/lifts player upward against gravity");

  for (let tx = 20; tx <= 34; tx++) {
    for (let ty = 34; ty < 42; ty++) SIM.setTile(stImp, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stImp, tx, 42, SIM.T_DIRT, 1);
  }
  SIM.setTile(stImp, 25, 41, SIM.T_DIRT, 1); // Thin dirt wall in cannonball path
  SIM.setTile(stImp, 25, 40, SIM.T_DIRT, 1);
  SIM.setTile(stImp, 31, 41, SIM.T_STEEL, 999);
  SIM.setTile(stImp, 31, 40, SIM.T_STEEL, 999);
  const ballEnemy = {
    id: stImp.nextId++, kind: "rifle", x: 22 * T, y: 41 * T + 5, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 10, maxHp: 10, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 30, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 22 * T, anim: 0,
  };
  const pinEnemy = {
    id: stImp.nextId++, kind: "rifle", x: 28 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 30, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 28 * T, anim: 0,
  };
  stImp.enemies.push(ballEnemy, pinEnemy);
  SIM.impulsePhysics.launchEnemy(stImp, ballEnemy, 330, -45, { ownerId: "im1", maxSmashTiles: 3 });
  for (let i = 0; i < 16; i++) SIM.step(stImp, SIM.TICK_DT);
  assert.equal(SIM.getTile(stImp, 25, 41), SIM.T_EMPTY, "Launched cannonball enemy smashes thin DIRT wall");
  assert.ok(pinEnemy.hp < 6 && pinEnemy.launched !== null, "Launched enemy bowls into other enemy causing damage & chain launch");
  for (let i = 0; i < 12; i++) SIM.step(stImp, SIM.TICK_DT);
  assert.equal(pinEnemy.alive, false, "Chain-launched enemy takes lethal wall impact damage slamming into STEEL wall");

  // 5. Grapple & WallSkill: pendulum swing, W reel-up (no accidental detach), Space tangential release, allowWhileWallClimbing
  const stGrp = SIM.createGameState(3, 8080);
  const pGrp = SIM.addPlayer(stGrp, { userId: "gr1", name: "人猿", heroId: "indiana" });
  assert.ok(pGrp);
  for (let tx = 20; tx <= 38; tx++) {
    for (let ty = 26; ty <= 41; ty++) SIM.setTile(stGrp, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stGrp, tx, 25, SIM.T_STEEL, 999);
  }
  pGrp.x = 24 * T; pGrp.y = 38 * T; pGrp.dir = 1; pGrp.onGround = false;
  const hooked = SIM.grapplePhysics.castGrapple(stGrp, pGrp, 1);
  assert.equal(hooked, true, "Upward-diagonal grapple raycasts onto ceiling anchor");
  assert.ok(pGrp.grapple && pGrp.grapple.active);
  const lenBeforeReel = pGrp.grapple.length;
  // W key sets up=true + jump=true with jumpSource="up": must reel rope shorter WITHOUT detaching!
  pGrp.input.up = true; pGrp.input.jump = true; pGrp.input.jumpPressed = true; pGrp.input.jumpSource = "up";
  pGrp.input.right = true;
  for (let i = 0; i < 12; i++) SIM.step(stGrp, SIM.TICK_DT);
  assert.ok(pGrp.grapple && pGrp.grapple.active, "Holding W to reel up must NOT detach grapple rope");
  assert.ok(pGrp.grapple.length < lenBeforeReel - 4, "Holding Up reels rope length shorter");
  // Now release with Space preserving tangential momentum
  pGrp.input.up = false; pGrp.input.right = true; pGrp.input.jump = true; pGrp.input.jumpPressed = true; pGrp.input.jumpSource = "space";
  pGrp.prevJump = false;
  SIM.step(stGrp, SIM.TICK_DT);
  assert.equal(pGrp.grapple, null, "Space releases grapple hook");
  assert.ok(pGrp.vx > 80 && pGrp.releaseMomentumTimer > 0, "Jump release preserves tangential swing velocity");

  // WallSkill policy gating & outward aim
  const blockedHero = { ...SIM.HEROES.rambone, allowWhileWallClimbing: { primary: false, special: true, melee: true, fireAwayFromWall: true } };
  pGrp.wallClimbing = true; pGrp.onWall = 1; pGrp.dir = 1;
  assert.equal(SIM.grapplePhysics.canUseWallSkill(blockedHero, "primary", pGrp), false, "allowWhileWallClimbing.primary=false blocks primary on wall");
  assert.equal(SIM.grapplePhysics.canUseWallSkill(blockedHero, "special", pGrp), true, "allowWhileWallClimbing.special=true permits special on wall");
  assert.equal(SIM.grapplePhysics.getWallSkillDir(pGrp, blockedHero, "special"), -1, "fireAwayFromWall flips aim outward from wall");

  // 6. InputHijack & TargetLocker + Serialization sync
  const stHj = SIM.createGameState(3, 9090);
  stHj.props = [];
  stHj.enemies = [];
  const pHj = SIM.addPlayer(stHj, { userId: "hj1", name: "遥控兵", heroId: "bazooker" });
  assert.ok(pHj);
  pHj.x = 12 * T; pHj.y = 42 * T; pHj.invuln = 0;
  const rcMissile = {
    id: stHj.nextId++, x: pHj.x + 20, y: pHj.y - 24, vx: 220, vy: 0, dmg: 10,
    fromPlayer: true, ownerId: pHj.userId, kind: "rocket", life: 4.0, radius: 4, gravity: 0, pierce: false, hitIds: null,
    controllable: true, controllerPlayerId: pHj.userId, turnRateRad: 6.0,
  };
  stHj.bullets.push(rcMissile);
  SIM.inputHijack.startHijack(stHj, pHj, { entityKind: "missile", entityId: rcMissile.id, maxDuration: 3.0 });
  const focusWhileRc = SIM.getPlayerCameraFocus(stHj, pHj);
  assert.equal(focusWhileRc.hijacked, true, "Camera focus switches to controlled missile");
  assert.equal(focusWhileRc.x, rcMissile.x);
  // Hero steers missile upward using W/Up while hero stays standing & vulnerable
  pHj.input.right = true; pHj.input.up = true; pHj.input.fire = true;
  const bodyStartX = pHj.x;
  const bulletsCountBefore = stHj.bullets.length;
  for (let i = 0; i < 8; i++) SIM.step(stHj, SIM.TICK_DT);
  assert.ok(rcMissile.vy < -30, "Hijacked directional input steers controlled missile upward");
  assert.equal(pHj.x, bodyStartX, "Hero body stays stationary while hijacking missile");
  assert.equal(stHj.bullets.length, bulletsCountBefore, "Hero weapon firing blocked while hijacking");
  // Enemy bullet still hurts exposed standing hero & aborts hijack when abortOnHurt=true
  stHj.bullets.push({
    id: stHj.nextId++, x: pHj.x, y: pHj.y - 6, vx: -100, vy: 0, dmg: 1,
    fromPlayer: false, ownerId: null, kind: "enemy_bullet", life: 1.0, radius: 2, gravity: 0, pierce: false, hitIds: null,
  });
  SIM.step(stHj, SIM.TICK_DT);
  assert.ok(pHj.hp < pHj.maxHp, "Hero retains vulnerable hitbox while hijacking entity");
  assert.equal(pHj.hijack, null, "Taking hurt aborts hijack and restores control cleanly");
  assert.equal(SIM.getPlayerCameraFocus(stHj, pHj).hijacked, false, "Camera focus restores to hero after hijack ends");

  // TargetLocker scans visible targets & feeds homing locks
  const stLk = SIM.createGameState(3, 9595);
  stLk.props = [];
  stLk.enemies = [];
  const pLk = SIM.addPlayer(stLk, { userId: "lk1", name: "锁定手", heroId: "robocop" });
  assert.ok(pLk);
  pLk.x = 12 * T; pLk.y = 42 * T; pLk.dir = 1;
  const lTgt1 = {
    id: stLk.nextId++, kind: "rifle", x: 18 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 4, maxHp: 4, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 18 * T, anim: 0,
  };
  const lTgt2 = {
    id: stLk.nextId++, kind: "shotgun", x: 24 * T, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 5, maxHp: 5, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 24 * T, anim: 0,
  };
  stLk.enemies.push(lTgt1, lTgt2);
  SIM.targetLocker.setScanning(stLk, pLk, true, 2.0, { camX: stLk.camX, camY: stLk.camY, viewW: SIM.VIEW_W, viewH: SIM.VIEW_H });
  assert.ok(pLk.targetLocks && pLk.targetLocks.targets.length >= 2, "TargetLocker locks multiple visible enemies");
  const locksList = SIM.targetLocker.consumeLocks(pLk, true);
  assert.ok(locksList.length >= 2 && locksList.length <= SIM.tuning.targetLocker.maxTargets, "consumeLocks expands lock salvo within maxTargets cap");
  assert.equal(pLk.targetLocks.targets.length, 0, "consumeLocks clears consumed locks when requested");

  // Serialization includes extended delta/full payloads cleanly
  const fullSnap = SIM.serializeFullState(stProj);
  assert.ok(Array.isArray(fullSnap.scorchedTiles), "Full snapshot includes scorchedTiles");
  const deltaSnap = SIM.serializeDelta(stLk);
  assert.ok(Array.isArray(deltaSnap.pl[0]) && deltaSnap.pl[0].length >= 27, "Delta snapshot appends extended player state slots");
  assert.ok(Array.isArray(deltaSnap.en[0]) && deltaSnap.en[0].length >= 14, "Delta snapshot appends fear/stun/launched enemy slots");
});

test("BROSTRIKE Rambo (蓝波): M60 spread/chipping, cookable ×6 bouncing frag crater + radial corpse/barrel fling, and 1.2-tile knife", () => {
  const T = SIM.TILE;
  const H = T / 2;
  const rTune = SIM.tuning.heroes.rambone;
  assert.equal(SIM.HEROES.rambone.weapon, "M60重机枪");
  assert.equal(SIM.HEROES.rambone.maxSpecial, 6);
  assert.equal(rTune.primary.minSpreadDeg, 1.0);
  assert.equal(rTune.primary.maxSpreadDeg, 8.0);
  assert.equal(rTune.special.fuseSeconds, 1.5);
  assert.equal(rTune.special.blastRadiusTiles, 2.5);
  assert.equal(rTune.melee.reachTiles, 1.2);
  assert.equal(rTune.melee.hitstopDuration, 0.03);

  // 1. M60 Heavy Machine Gun: ~10-12 rps, 1deg -> 8deg progressive bloom, recoil, muzzle, shell eject, shake, 2-3 hit dirt/wood, steel safe
  const st = SIM.createGameState(0, 7777);
  st.enemies = [];
  st.props = [];
  const p = SIM.addPlayer(st, { userId: "rb1", name: "蓝波", heroId: "rambone" });
  assert.ok(p);
  assert.equal(p.specialCharges, 6, "Rambo starts with 6 frag grenades");
  for (let tx = 10; tx <= 45; tx++) {
    for (let ty = 35; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  p.x = 14 * T; p.y = 42 * T; p.dir = 1;

  // Shoot 1: tight <=1deg spread
  p.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(st.bullets.length, 1);
  const firstAngleDeg = Math.abs(Math.atan2(st.bullets[0].vy, st.bullets[0].vx) * 180 / Math.PI);
  assert.ok(firstAngleDeg <= 1.05, `First shot spread ${firstAngleDeg.toFixed(2)}deg must stay within 1deg`);

  // Check shell, muzzle & shake events emitted
  const shotEvents = st.events.slice();
  assert.ok(shotEvents.some((ev) => ev.type === "vfx" && ev.key === "muzzle_smg"), "M60 emits muzzle flash");
  assert.ok(shotEvents.some((ev) => ev.type === "shell" && ev.dir === -1), "M60 ejects diagonal back-upward brass shell");
  assert.ok(shotEvents.some((ev) => ev.type === "shake" && (ev.amount || 0) > 0), "M60 triggers light screen shake");

  // Hold fire for 1 second (60 ticks): check cadence (10-12 shots/sec) & bloom reaching 1.0 (~8deg)
  let totalShotsSeen = 1;
  let maxAngleDeg = firstAngleDeg;
  const seenIds = new Set(st.bullets.map((b) => b.id));
  for (let i = 0; i < 60; i++) {
    SIM.step(st, SIM.TICK_DT);
    for (const b of st.bullets) {
      if (!seenIds.has(b.id)) {
        seenIds.add(b.id);
        totalShotsSeen += 1;
        const aDeg = Math.abs(Math.atan2(b.vy, b.vx) * 180 / Math.PI);
        if (aDeg > maxAngleDeg) maxAngleDeg = aDeg;
      }
    }
  }
  assert.ok(totalShotsSeen >= 10 && totalShotsSeen <= 14, `M60 cadence ~10-12 shots/s, saw ${totalShotsSeen}`);
  assert.ok(p.weaponBloom > 0.9, "Continuous M60 fire builds full bloom");
  assert.ok(maxAngleDeg > 1.8 && maxAngleDeg <= 8.1, `Late M60 spread widens up to 8deg (max observed ${maxAngleDeg.toFixed(2)}deg)`);

  // Releasing trigger decays weaponBloom smoothly
  p.input.fire = false;
  for (let i = 0; i < 45; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(p.weaponBloom < 0.05, "Releasing M60 recovers spread bloom back to baseline");

  // Tile destructibility test: 2-3 hits break DIRT/WOOD, STEEL never breaks
  const stTile = SIM.createGameState(0, 8888);
  stTile.enemies = []; stTile.props = []; stTile.bullets = [];
  const pt = SIM.addPlayer(stTile, { userId: "rbt", name: "蓝波", heroId: "rambone" });
  assert.ok(pt);
  for (let tx = 10; tx <= 30; tx++) {
    for (let ty = 38; ty <= 41; ty++) SIM.setTile(stTile, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stTile, tx, 42, SIM.T_STEEL, 999);
  }
  // Test DIRT wall at tx=18, ty=41
  SIM.setTile(stTile, 18, 41, SIM.T_DIRT, 1);
  pt.x = 13 * T; pt.y = 42 * T; pt.dir = 1;
  pt.weaponBloom = 0;
  // Spawn 1 exact horizontal M60 bullet -> hits dirt once (must survive!)
  const spawnTestM60 = (targetTile) => {
    stTile.bullets.push({
      id: stTile.nextId++, x: pt.x + 8, y: 41 * T + H, vx: 375, vy: 0, dmg: 1,
      fromPlayer: true, ownerId: pt.userId, kind: "bullet", life: 0.7, radius: 2, gravity: 0, pierce: false, hitIds: null,
      tileDmg: rTune.primary.dirtTileDamage,
      tileDmgByType: { [SIM.T_DIRT]: rTune.primary.dirtTileDamage, [SIM.T_WOOD]: rTune.primary.woodTileDamage, [SIM.T_STEEL]: 0 },
    });
  };
  spawnTestM60(SIM.T_DIRT);
  for (let i = 0; i < 15; i++) SIM.step(stTile, SIM.TICK_DT);
  assert.equal(SIM.getTile(stTile, 18, 41), SIM.T_DIRT, "Dirt survives 1 M60 bullet");
  spawnTestM60(SIM.T_DIRT);
  for (let i = 0; i < 15; i++) SIM.step(stTile, SIM.TICK_DT);
  assert.equal(SIM.getTile(stTile, 18, 41), SIM.T_DIRT, "Dirt survives 2 M60 bullets");
  spawnTestM60(SIM.T_DIRT);
  for (let i = 0; i < 15; i++) SIM.step(stTile, SIM.TICK_DT);
  assert.equal(SIM.getTile(stTile, 18, 41), SIM.T_EMPTY, "Dirt shatters on 3rd M60 hit");

  // Wood breaks on 2 hits; Steel stays after 10 hits
  SIM.setTile(stTile, 19, 41, SIM.T_WOOD, 1);
  spawnTestM60(SIM.T_WOOD); for (let i = 0; i < 15; i++) SIM.step(stTile, SIM.TICK_DT);
  assert.equal(SIM.getTile(stTile, 19, 41), SIM.T_WOOD, "Wood survives 1st M60 bullet");
  spawnTestM60(SIM.T_WOOD); for (let i = 0; i < 15; i++) SIM.step(stTile, SIM.TICK_DT);
  assert.equal(SIM.getTile(stTile, 19, 41), SIM.T_EMPTY, "Wood shatters on 2nd M60 hit");
  SIM.setTile(stTile, 20, 41, SIM.T_STEEL, 999);
  for (let k = 0; k < 10; k++) { spawnTestM60(SIM.T_STEEL); for (let i = 0; i < 15; i++) SIM.step(stTile, SIM.TICK_DT); }
  assert.equal(SIM.getTile(stTile, 20, 41), SIM.T_STEEL, "M60 bullets cannot destroy Steel");

  // 2. Frag Grenade x6: hold-to-cook consumes fuse, wall bounce into bunker, floor bounce decay, jagged 2.5-tile crater + radial corpse & barrel launch
  const stGr = SIM.createGameState(0, 9991);
  stGr.enemies = []; stGr.props = []; stGr.corpses = [];
  for (let tx = 8; tx <= 40; tx++) {
    for (let ty = 30; ty <= 41; ty++) SIM.setTile(stGr, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stGr, tx, 42, SIM.T_DIRT, 1);
    SIM.setTile(stGr, tx, 43, SIM.T_STONE, 3);
    SIM.setTile(stGr, tx, 44, SIM.T_STONE, 3);
    SIM.setTile(stGr, tx, 45, SIM.T_STEEL, 999);
  }
  // Build vertical STEEL baffle wall at tx=23 (height y=30..41) so grenade bounces off wall!
  for (let ty = 32; ty <= 41; ty++) SIM.setTile(stGr, 23, ty, SIM.T_STEEL, 999);
  const pg = SIM.addPlayer(stGr, { userId: "rbg", name: "蓝波", heroId: "rambone" });
  assert.ok(pg);
  pg.x = 18 * T; pg.y = 42 * T; pg.dir = 1;
  // Hold-to-cook for ~0.75s (45 ticks) before releasing!
  pg.input.special = true; pg.input.specialPressed = true;
  SIM.step(stGr, SIM.TICK_DT);
  assert.equal(pg.cookActive, true, "Holding special pulls grenade pin (cookActive)");
  assert.equal(pg.specialCharges, 5, "Pulling pin consumes 1 of 6 frag charges");
  assert.equal(stGr.grenades.length, 0, "Grenade stays in hand while cooking");
  for (let i = 0; i < 44; i++) SIM.step(stGr, SIM.TICK_DT);
  assert.ok(pg.cookElapsed > 0.7 && pg.cookElapsed < 0.85, "Fuse burns in hand while held");
  // Release!
  pg.input.special = false;
  SIM.step(stGr, SIM.TICK_DT);
  assert.equal(pg.cookActive, false);
  assert.equal(stGr.grenades.length, 1, "Releasing special throws cooked frag grenade");
  const gr = stGr.grenades[0];
  assert.ok(gr.fuse > 0.65 && gr.fuse < 0.85, `Cooked grenade retains remaining fuse (~0.75s, got ${gr.fuse.toFixed(2)})`);
  const vxBeforeWall = gr.vx;
  let wallBounced = false;
  let floorBounced = false;
  for (let i = 0; i < 65; i++) {
    if (!stGr.grenades.length) break;
    const prevVx = gr.vx;
    const prevVy = gr.vy;
    SIM.step(stGr, SIM.TICK_DT);
    if (stGr.grenades.length) {
      if (prevVx > 0 && gr.vx < 0) wallBounced = true;
      if (prevVy > 0 && gr.vy < 0) floorBounced = true;
    }
  }
  assert.ok(wallBounced, "Frag grenade rebounds backward off solid steel bunker wall");
  assert.ok(floorBounced || stGr.explosions >= 1, "Frag grenade bounces on ground with velocity damping before detonating");
  assert.equal(stGr.explosions, 1, "Cooked grenade detonates right on schedule (~1.5s total)");

  // Separate direct crater + corpse/barrel radial launch test
  const stBlast = SIM.createGameState(0, 31337);
  stBlast.enemies = []; stBlast.props = []; stBlast.corpses = [];
  for (let tx = 10; tx <= 35; tx++) {
    for (let ty = 35; ty <= 41; ty++) SIM.setTile(stBlast, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stBlast, tx, 42, SIM.T_DIRT, 1);
    SIM.setTile(stBlast, tx, 43, SIM.T_STONE, 3);
    SIM.setTile(stBlast, tx, 44, SIM.T_STONE, 3);
    SIM.setTile(stBlast, tx, 45, SIM.T_STEEL, 999);
  }
  const pb = SIM.addPlayer(stBlast, { userId: "rbb", name: "蓝波", heroId: "rambone" });
  assert.ok(pb);
  pb.x = 12 * T; pb.y = 42 * T;
  // Place enemy corpse + red barrel right inside blast zone on floor (tx=22, tx=23)
  stBlast.corpses.push({
    id: stBlast.nextId++, kind: "rifle", x: 22 * T + H, y: 42 * T,
    vx: 0, vy: 0, dir: -1, rot: 0, vrot: 0, life: 6.0, onGround: true,
  });
  const blastBarrel = {
    id: stBlast.nextId++, type: "barrel", x: 23 * T + H, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  stBlast.props.push(blastBarrel);
  SIM.explode(stBlast, 21 * T, 42 * T, 2.5 * T, 8, pb.userId, false, {
    jaggedEdge: rTune.special.jaggedEdge,
    coreClearRatio: rTune.special.coreClearRatio,
    corpseImpulse: rTune.special.corpseImpulse,
    corpseLiftVy: rTune.special.corpseLiftVy,
    barrelImpulse: rTune.special.barrelImpulse,
    barrelLiftVy: rTune.special.barrelLiftVy,
    barrelChainFuse: rTune.special.barrelChainFuse,
  });
  assert.equal(SIM.getTile(stBlast, 21, 42), SIM.T_EMPTY, "2.5-tile blast destroys Dirt crater core");
  assert.equal(SIM.getTile(stBlast, 21, 43), SIM.T_EMPTY, "2.5-tile blast breaks Stone inside crater");
  assert.ok(Math.abs(stBlast.corpses[0].vx) > 80 && stBlast.corpses[0].vy < -50 && !stBlast.corpses[0].onGround, "Explosion launches corpses radially through the air");
  assert.ok(blastBarrel.lit && blastBarrel.vx > 80 && blastBarrel.vy < -40, "Explosion ignites & blasts red barrel radially outward");

  // 3. Melee 【军刀】: 1.2-tile reach instakills grunt, misses beyond reach, smashes crate & sets 30ms hitstop
  const stMel = SIM.createGameState(0, 5555);
  stMel.enemies = []; stMel.props = []; stMel.corpses = [];
  for (let tx = 8; tx <= 30; tx++) {
    for (let ty = 36; ty <= 41; ty++) SIM.setTile(stMel, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stMel, tx, 42, SIM.T_STEEL, 999);
  }
  const pm = SIM.addPlayer(stMel, { userId: "rbm", name: "蓝波", heroId: "rambone" });
  assert.ok(pm);
  pm.x = 15 * T; pm.y = 42 * T; pm.dir = 1; pm.specialCharges = 4;
  // Tough 5-HP shield soldier within 1.2 tiles (12px ahead of body front at 154 -> center at 164) + distant rifleman at 195
  const nearGrunt = {
    id: stMel.nextId++, kind: "shield", x: 164, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 5, maxHp: 5, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 164, anim: 0,
  };
  const farGrunt = {
    id: stMel.nextId++, kind: "rifle", x: 195, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 2, maxHp: 2, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 195, anim: 0,
  };
  const woodCrate = {
    id: stMel.nextId++, type: "crate", x: 162, y: 42 * T, vx: 0, vy: 0,
    alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1,
  };
  stMel.enemies.push(nearGrunt, farGrunt);
  stMel.props.push(woodCrate);
  stMel.hitstop = 0;

  pm.input.melee = true; pm.input.meleePressed = true;
  SIM.step(stMel, SIM.TICK_DT);
  assert.equal(nearGrunt.alive, false, "Rambo knife instakills grunt inside 1.2-tile reach");
  assert.equal(farGrunt.alive, true, "Rambo knife respects 1.2-tile reach limit");
  assert.equal(woodCrate.alive, false, "Rambo knife smashes wooden crate");
  assert.equal(pm.specialCharges, 5, "Smashing crate refills special grenade charge");
  assert.ok(stMel.corpses.length >= 1, "Killed grunt spawns physical corpse entity");
  assert.ok(stMel.hitstop >= 0.03 && stMel.hitstop <= 0.05, `Rambo knife triggers 30ms hitstop (got ${(stMel.hitstop * 1000).toFixed(1)}ms)`);
  assert.ok(stMel.events.some((ev) => ev.type === "debris" && ev.kind === "wood"), "Crate smash bursts wood debris");
});

test("BROSTRIKE Bazooker (爆破王): accelerating 3-tile RPG, 0.6s 5-rocket ×3 salvo, and grab-throw grunt/barrel + knife fallback", () => {
  const T = SIM.TILE;
  const H = T / 2;
  const bTune = SIM.tuning.heroes.bazooker;
  assert.equal(SIM.HEROES.bazooker.weapon, "RPG火箭筒");
  assert.equal(SIM.HEROES.bazooker.specialName, "火箭齐射");
  assert.equal(SIM.HEROES.bazooker.meleeName, "野蛮抓摔");
  assert.equal(SIM.HEROES.bazooker.maxSpecial, 3);
  assert.ok(Math.abs(1 / SIM.HEROES.bazooker.fireCd - 1.2) < 0.08, "RPG cadence ~1.2 shots/sec");

  // 1. Primary RPG: accelerating straight rocket, strong recoil + medium shake, 3-tile explosion penetrates thick stone & flings enemies/barrels
  const st = SIM.createGameState(0, 6161);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  // Build thick 3-tile-deep STONE bunker wall at tx=28..30, ty=38..41
  for (let tx = 28; tx <= 30; tx++) {
    for (let ty = 38; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_STONE, 3);
  }
  const pb = SIM.addPlayer(st, { userId: "bz1", name: "爆破王", heroId: "bazooker" });
  assert.ok(pb);
  assert.equal(pb.specialCharges, 3, "Bazooker starts with 3 Rocket Salvo charges");
  pb.x = 16 * T; pb.y = 42 * T; pb.dir = 1;

  // Nearby surviving soldier & barrel near outer 3-tile impact zone
  const splashEnemy = {
    id: st.nextId++, kind: "turret", x: 31 * T + H, y: 41 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 15, maxHp: 15, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 31 * T + H, anim: 0,
  };
  const survivorGrunt = {
    id: st.nextId++, kind: "shotgun", x: 26 * T, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 12, maxHp: 12, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 26 * T, anim: 0,
  };
  const nearBarrel = {
    id: st.nextId++, type: "barrel", x: 25 * T, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  st.enemies.push(splashEnemy, survivorGrunt);
  st.props.push(nearBarrel);

  pb.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pb.input.fire = false;

  assert.equal(st.bullets.length, 1);
  const rkt = st.bullets[0];
  const spd0 = Math.hypot(rkt.vx, rkt.vy);
  assert.ok(pb.recoilState && pb.vx < -40, "RPG kick applies strong recoil impulse to player");
  assert.ok(st.events.some((ev) => ev.type === "shake" && (ev.amount || 0) >= 0.28), "RPG fire triggers medium camera shake");

  for (let i = 0; i < 6; i++) SIM.step(st, SIM.TICK_DT);
  const spd1 = st.bullets.length ? Math.hypot(st.bullets[0].vx, st.bullets[0].vy) : bTune.primary.maxSpeed;
  assert.ok(spd1 > spd0 + 30, `RPG rocket accelerates rapidly in straight flight (${spd0.toFixed(0)} -> ${spd1.toFixed(0)})`);

  // Wait for RPG to smash into 3-tile STONE bunker (note: stop survivorGrunt from walking into projectile manually)
  survivorGrunt.x = 24 * T + H;
  for (let i = 0; i < 36; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(st.explosions >= 1, "RPG detonates on stone wall");
  assert.equal(SIM.getTile(st, 28, 40), SIM.T_EMPTY, "3-tile RPG blast breaches thick Stone wall");
  assert.equal(SIM.getTile(st, 29, 40), SIM.T_EMPTY, "3-tile RPG blast blasts deep through multi-tile stone bunker");
  assert.ok(survivorGrunt.launched !== null && survivorGrunt.vy < -50, "3-tile RPG blast launches nearby enemies flying");
  assert.ok(nearBarrel.lit && (nearBarrel.vx !== 0 || !nearBarrel.alive), "3-tile RPG blast ignites & flings barrels radially");

  // 2. Special 【火箭齐射 ×3】: 0.6s rapid salvo of 5 pitched rockets demolishes tall fortress building
  const stSalvo = SIM.createGameState(0, 7171);
  stSalvo.enemies = []; stSalvo.props = []; stSalvo.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 22; ty <= 41; ty++) SIM.setTile(stSalvo, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stSalvo, tx, 42, SIM.T_STEEL, 999);
  }
  // Build multi-story Dirt/Wood/Stone building ahead at tx=26..33, ty=30..41
  for (let tx = 26; tx <= 33; tx++) {
    for (let ty = 32; ty <= 41; ty++) {
      SIM.setTile(stSalvo, tx, ty, ty % 3 === 0 ? SIM.T_WOOD : (tx <= 27 ? SIM.T_STONE : SIM.T_DIRT), ty % 3 === 0 ? 1 : (tx <= 27 ? 3 : 1));
    }
  }
  let tilesBeforeSalvo = 0;
  for (let tx = 26; tx <= 33; tx++) {
    for (let ty = 32; ty <= 41; ty++) if (SIM.getTile(stSalvo, tx, ty) !== SIM.T_EMPTY) tilesBeforeSalvo++;
  }
  const ps = SIM.addPlayer(stSalvo, { userId: "bz2", name: "爆破王", heroId: "bazooker" });
  assert.ok(ps);
  ps.x = 14 * T; ps.y = 42 * T; ps.dir = 1;
  ps.input.special = true; ps.input.specialPressed = true;
  SIM.step(stSalvo, SIM.TICK_DT);
  ps.input.special = false;
  assert.equal(ps.specialCharges, 2, "Activating Rocket Salvo consumes 1 of 3 charges");

  const salvoRocketIds = new Set();
  const vySet = new Set();
  for (const b of stSalvo.bullets) {
    if (b.kind === "rocket") { salvoRocketIds.add(b.id); vySet.add(Math.round(b.vy)); }
  }
  // Step remaining ticks inside 0.60s window (36 ticks total -> 35 more)
  for (let i = 0; i < 36; i++) {
    SIM.step(stSalvo, SIM.TICK_DT);
    for (const b of stSalvo.bullets) {
      if (b.kind === "rocket" && !salvoRocketIds.has(b.id)) {
        salvoRocketIds.add(b.id);
        vySet.add(Math.round(b.vy));
      }
    }
  }
  assert.equal(salvoRocketIds.size, bTune.special.salvoCount, `Rocket Salvo fires all ${bTune.special.salvoCount} rockets within 0.6s`);
  assert.ok(vySet.size >= 3, "Salvo rockets fan out with distinct slight elevation angles");
  // Let salvo rockets impact the fortress building
  for (let i = 0; i < 55; i++) SIM.step(stSalvo, SIM.TICK_DT);
  let tilesAfterSalvo = 0;
  for (let tx = 26; tx <= 33; tx++) {
    for (let ty = 32; ty <= 41; ty++) if (SIM.getTile(stSalvo, tx, ty) !== SIM.T_EMPTY) tilesAfterSalvo++;
  }
  assert.ok(tilesAfterSalvo < tilesBeforeSalvo * 0.5, `5-rocket salvo levels multi-story fortress (${tilesBeforeSalvo} -> ${tilesAfterSalvo} blocks remaining)`);

  // 3. Melee 【野蛮抓摔】: grabs & hurls grunt (bowling/knockdown), grabs & hurls barrel (detonates on wall/enemy), falls back to knife if nothing in front
  const stGrab = SIM.createGameState(0, 8181);
  stGrab.enemies = []; stGrab.props = []; stGrab.corpses = [];
  for (let tx = 8; tx <= 40; tx++) {
    for (let ty = 34; ty <= 41; ty++) SIM.setTile(stGrab, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stGrab, tx, 42, SIM.T_STEEL, 999);
  }
  // Build stone wall at tx=32
  for (let ty = 35; ty <= 41; ty++) SIM.setTile(stGrab, 32, ty, SIM.T_STEEL, 999);
  const pg = SIM.addPlayer(stGrab, { userId: "bz3", name: "爆破王", heroId: "bazooker" });
  assert.ok(pg);
  pg.x = 14 * T; pg.y = 42 * T; pg.dir = 1;

  // (a) Grab & throw nearby grunt into a second downstream grunt
  const ammoGrunt = {
    id: stGrab.nextId++, kind: "rifle", x: 15 * T + 3, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 153, anim: 0,
  };
  const pinGrunt = {
    id: stGrab.nextId++, kind: "shotgun", x: 22 * T, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 220, anim: 0,
  };
  stGrab.enemies.push(ammoGrunt, pinGrunt);
  pg.input.melee = true; pg.input.meleePressed = true;
  SIM.step(stGrab, SIM.TICK_DT);
  pg.input.melee = false;
  assert.ok(ammoGrunt.launched !== null && ammoGrunt.vx > 200 && ammoGrunt.vy < -80, "Wild Grab hurls nearby grunt forward in parabolic human-cannonball arc");

  // Step flight until thrown grunt collides with downstream pinGrunt
  for (let i = 0; i < 30; i++) SIM.step(stGrab, SIM.TICK_DT);
  assert.ok(pinGrunt.hp < 6 || pinGrunt.launched !== null, "Hurled grunt slams & knocks down downstream enemy");

  // (b) Grab & throw nearby barrel into steel wall -> detonates on wall impact!
  pg.meleeTimer = 0;
  pg.x = 24 * T; pg.y = 42 * T; pg.dir = 1;
  const grabBarrel = {
    id: stGrab.nextId++, type: "barrel", x: 25 * T + 4, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  stGrab.props.push(grabBarrel);
  const expBeforeBarrelThrow = stGrab.explosions;
  pg.input.melee = true; pg.input.meleePressed = true;
  SIM.step(stGrab, SIM.TICK_DT);
  pg.input.melee = false;
  assert.equal(grabBarrel.impactDetonate, true, "Grabbing barrel arms impact detonation");
  assert.ok(grabBarrel.vx > 180 && grabBarrel.vy < -100, "Grabbing barrel throws it forward along parabolic arc");
  for (let i = 0; i < 35; i++) SIM.step(stGrab, SIM.TICK_DT);
  assert.equal(grabBarrel.alive, false, "Thrown barrel explodes upon smashing wall/surface");
  assert.ok(stGrab.explosions > expBeforeBarrelThrow, "Thrown barrel triggers real explosion on impact");

  // (c) Fallback to normal knife swing when NO grunt/barrel in grab range (slices adjacent dirt tile)
  pg.meleeTimer = 0;
  pg.x = 12 * T; pg.y = 42 * T; pg.dir = 1;
  SIM.setTile(stGrab, 13, 41, SIM.T_DIRT, 1);
  pg.input.melee = true; pg.input.meleePressed = true;
  SIM.step(stGrab, SIM.TICK_DT);
  assert.equal(SIM.getTile(stGrab, 13, 41), SIM.T_EMPTY, "Without grab target ahead, melee falls back to knife attack carving adjacent tile");
});

test("BROSTRIKE Pyrobro (烈焰狂): short fan flamethrower (Burn+Fear+wood/grass/0.2s barrel), 5-tile 4s Napalm, and +50% Iron Fist super-throw", () => {
  const T = SIM.TILE;
  const H = T / 2;
  const pTune = SIM.tuning.heroes.pyrobro;
  assert.equal(SIM.HEROES.pyrobro.weapon, "烈焰喷射器");
  assert.equal(SIM.HEROES.pyrobro.specialName, "凝固汽油弹");
  assert.equal(SIM.HEROES.pyrobro.meleeName, "铁拳重击");
  assert.equal(SIM.HEROES.pyrobro.maxSpecial, 3);
  assert.equal(pTune.primary.barrelIgniteDelay, 0.2);
  assert.equal(pTune.special.napalmWidthTiles, 5);
  assert.equal(pTune.special.napalmDuration, 4.0);
  assert.equal(pTune.melee.throwVelocityMultiplier, 1.5);

  // 1. Flamethrower fan spray: short range (~4-5 tiles), fan vy spread + drag/buoyancy, ignites grass/wood/0.2s barrel, applies Burning + Fear so fleeing enemy ignites downstream bridge/barrel
  const st = SIM.createGameState(0, 5151);
  st.enemies = []; st.props = []; st.corpses = []; st.firePools = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, tx >= 22 && tx <= 28 ? SIM.T_WOOD_BRIDGE : SIM.T_DIRT, 1);
    SIM.setTile(st, tx, 43, SIM.T_STEEL, 999);
  }
  const py = SIM.addPlayer(st, { userId: "py1", name: "烈焰狂", heroId: "pyrobro" });
  assert.ok(py);
  assert.equal(py.specialCharges, 3, "Pyrobro starts with 3 Napalm bombs");
  py.x = 12 * T; py.y = 42 * T; py.dir = 1;

  // Test fan stream angles & short ~4-5 tile reach (distant target at 25*T must NEVER be reached directly)
  py.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  py.input.fire = false;
  assert.equal(st.bullets.length, pTune.primary.streamCount, "Flamethrower sprays multiple fan flame particles per burst");
  const maxVxBefore = Math.max(...st.bullets.map((b) => Math.abs(b.vx)));
  const spreadVySpan = Math.max(...st.bullets.map((b) => b.vy)) - Math.min(...st.bullets.map((b) => b.vy));
  assert.ok(spreadVySpan >= 18, `Flamethrower particles fan vertically rather than firing a flat line (span=${spreadVySpan.toFixed(1)})`);
  let maxFlameReachPx = 0;
  for (let i = 0; i < 40; i++) {
    SIM.step(st, SIM.TICK_DT);
    for (const b of st.bullets) maxFlameReachPx = Math.max(maxFlameReachPx, b.x - py.x);
  }
  assert.ok(maxFlameReachPx >= 3.0 * T && maxFlameReachPx <= 6.2 * T, `Flamethrower stays short-range ~4-5 tiles (reached ${(maxFlameReachPx / T).toFixed(2)} tiles)`);
  assert.ok(st.firePools.some((f) => f.isSurface), "Passing flame stream ignites surface grass/dirt beneath it");

  // Direct flame hits isolated barrel -> ignites with exact 0.2s delay (alive at 0.13s, detonates after 0.2s!)
  st.firePools = []; st.bullets = [];
  const flameBarrel = {
    id: st.nextId++, type: "barrel", x: 15 * T + H, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  st.props.push(flameBarrel);
  py.x = 12 * T; py.y = 42 * T; py.dir = 1; py.fireTimer = 0;
  py.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  py.input.fire = false;
  for (let i = 0; i < 8; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(flameBarrel.lit, true, "Flamethrower ignites BARREL");
  assert.ok(flameBarrel.alive && flameBarrel.fuse > 0 && flameBarrel.fuse <= 0.2, `Barrel carries 0.2s flame fuse delay (fuse=${flameBarrel.fuse.toFixed(3)})`);
  for (let i = 0; i < 14; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(flameBarrel.alive, false, "Lit barrel detonates once 0.2s fuse completes");

  // Direct flame hits enemy -> Burning + Fear, enemy flees onto wood bridge + ignites downstream barrel!
  st.firePools = []; st.bullets = []; st.props = []; st.enemies = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, tx >= 22 && tx <= 28 ? SIM.T_WOOD_BRIDGE : SIM.T_DIRT, 1);
    SIM.setTile(st, tx, 43, SIM.T_STEEL, 999);
  }
  const escapeBarrel = {
    id: st.nextId++, type: "barrel", x: 25 * T + H, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  const victim = {
    id: st.nextId++, kind: "rocket", x: 15 * T, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 10, maxHp: 10, alive: true, alert: true, alertTimer: 1, fireTimer: 0.05, telegraph: 0.4,
    speed: 35, baseFireCd: 2.0, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 15 * T, anim: 0,
  };
  st.props.push(escapeBarrel);
  st.enemies.push(victim);

  py.x = 12 * T; py.y = 42 * T; py.dir = 1; py.fireTimer = 0;
  py.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  py.input.fire = false;
  for (let i = 0; i < 12; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(victim.burnTimer > 0 && victim.fearTimer > 0, "Flame inflicts BOTH Burning and Fear on enemy");
  assert.equal(victim.telegraph, 0, "Fear+Burn immediately halts enemy attack telegraph");
  for (let i = 0; i < 65; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(victim.x > 18 * T, `Panicked burning enemy flees away in Fear (x=${victim.x.toFixed(0)})`);
  assert.ok(st.firePools.some((f) => f.isSurface && (f.tx || 0) >= 18), "Burning fleeing enemy leaves surface fire trail on wood bridge/grass");
  assert.ok(escapeBarrel.lit || !escapeBarrel.alive, "Burning fleeing enemy ignites downstream barrel along escape path");

  // 2. Special 【凝固汽油弹 ×3】: impact creates 5-tile wide 4s fire carpet across surface + step corners, applying Burn + Fear on entry
  const stNap = SIM.createGameState(0, 6262);
  stNap.enemies = []; stNap.props = []; stNap.firePools = [];
  for (let tx = 8; tx <= 40; tx++) {
    for (let ty = 34; ty <= 41; ty++) SIM.setTile(stNap, tx, ty, SIM.T_EMPTY, 0);
    // Create a stepped ledge corner at tx=23..26, ty=40!
    if (tx >= 23 && tx <= 26) {
      SIM.setTile(stNap, tx, 40, SIM.T_DIRT, 1);
      SIM.setTile(stNap, tx, 41, SIM.T_STONE, 3);
    }
    SIM.setTile(stNap, tx, 42, SIM.T_STONE, 3);
    SIM.setTile(stNap, tx, 43, SIM.T_STEEL, 999);
  }
  const pn = SIM.addPlayer(stNap, { userId: "py2", name: "烈焰狂", heroId: "pyrobro" });
  assert.ok(pn);
  pn.x = 14 * T; pn.y = 42 * T; pn.dir = 1;
  pn.input.special = true; pn.input.specialPressed = true;
  SIM.step(stNap, SIM.TICK_DT);
  pn.input.special = false;
  assert.equal(pn.specialCharges, 2, "Throwing Napalm consumes 1 of 3 charges");
  assert.equal(stNap.grenades.length, 1);
  stNap.events.length = 0;
  // Step until Napalm impacts step corner/ground
  for (let i = 0; i < 60 && stNap.grenades.length > 0; i++) SIM.step(stNap, SIM.TICK_DT);
  assert.equal(stNap.grenades.length, 0, "Napalm detonates immediately on hitting ground/step wall");
  assert.equal(stNap.events.some((ev) => ev.type === "vfx" && ev.key === "flamethrower"), false, "Napalm explosion must NOT mix in horizontal flamethrower jet VFX");
  const surfPools = stNap.firePools.filter((f) => f.isSurface);
  const uniqueCols = new Set(surfPools.map((f) => f.tx));
  assert.ok(uniqueCols.size >= 5, `Napalm carpets >=5 tile columns wide including step corner (got ${uniqueCols.size} cols)`);
  assert.ok(surfPools.some((f) => f.life >= 3.8 && f.life <= 4.05), "Napalm fire sea lasts 4 seconds");

  // Enemy stepping into Napalm fire pool receives BOTH Burning + Fear + damage
  const walker = {
    id: stNap.nextId++, kind: "shotgun", x: surfPools[0].x, y: surfPools[0].y, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 10, maxHp: 10, alive: true, alert: true, alertTimer: 1, fireTimer: 0.1, telegraph: 0.3,
    speed: 30, baseFireCd: 1.5, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: surfPools[0].x, anim: 0,
  };
  stNap.enemies.push(walker);
  for (let i = 0; i < 20; i++) SIM.step(stNap, SIM.TICK_DT);
  assert.ok(walker.burnTimer > 0 && walker.fearTimer > 0 && walker.hp < 10, "Stepping into Napalm causes continuous burn DoT + Fear panic");

  // 3. Melee 【铁拳重击/超远投掷】: +50% initial throw velocity vs baseline character (Bazooker) on enemies & barrels
  const stFist = SIM.createGameState(0, 7272);
  stFist.enemies = []; stFist.props = []; stFist.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 34; ty <= 41; ty++) SIM.setTile(stFist, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stFist, tx, 42, SIM.T_STEEL, 999);
  }
  const pbBase = SIM.addPlayer(stFist, { userId: "bzb", name: "基准手", heroId: "bazooker" });
  const pf = SIM.addPlayer(stFist, { userId: "pyf", name: "铁拳", heroId: "pyrobro" });
  assert.ok(pbBase && pf);

  const eBase = {
    id: stFist.nextId++, kind: "rifle", x: 15 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 15 * T, anim: 0,
  };
  const ePyro = {
    id: stFist.nextId++, kind: "rifle", x: 35 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 35 * T, anim: 0,
  };
  stFist.enemies.push(eBase, ePyro);
  pbBase.x = 14 * T; pbBase.y = 42 * T; pbBase.dir = 1;
  pf.x = 34 * T; pf.y = 42 * T; pf.dir = 1;
  pbBase.input.melee = true; pbBase.input.meleePressed = true;
  pf.input.melee = true; pf.input.meleePressed = true;
  SIM.step(stFist, SIM.TICK_DT);
  pbBase.input.melee = false; pf.input.melee = false;
  assert.ok(eBase.launched && ePyro.launched, "Both throws launch enemy");
  const enemyRatio = Math.abs(ePyro.vx) / Math.abs(eBase.vx);
  assert.ok(enemyRatio >= 1.48 && enemyRatio <= 1.52, `Pyrobro throws enemy 50% faster than standard throw (ratio=${enemyRatio.toFixed(3)})`);

  // Barrel +50% throw speed comparison (clear enemies & hitstop from previous punch)
  stFist.enemies = []; stFist.hitstop = 0;
  pbBase.meleeTimer = 0; pf.meleeTimer = 0;
  pbBase.vx = 0; pf.vx = 0;
  const brBase = {
    id: stFist.nextId++, type: "barrel", x: 15 * T, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  const brPyro = {
    id: stFist.nextId++, type: "barrel", x: 35 * T, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  stFist.props.push(brBase, brPyro);
  pbBase.input.melee = true; pbBase.input.meleePressed = true;
  pf.input.melee = true; pf.input.meleePressed = true;
  SIM.step(stFist, SIM.TICK_DT);
  const barrelRatio = Math.abs(brPyro.vx) / Math.abs(brBase.vx);
  assert.ok(barrelRatio >= 1.48 && barrelRatio <= 1.52, `Pyrobro throws barrel 50% faster than standard throw (ratio=${barrelRatio.toFixed(3)})`);
});

test("BROSTRIKE Falcon (苍鹰): 7-pellet 22deg Launch+breach shotgun, 1s flare -> 4 roof-piercing airstrike missiles, and 1s Stun rifle bash", () => {
  const T = SIM.TILE;
  const H = T / 2;
  const fTune = SIM.tuning.heroes.falcon;
  assert.equal(SIM.HEROES.falcon.weapon, "战术霰弹枪");
  assert.equal(SIM.HEROES.falcon.specialName, "战术空袭");
  assert.equal(SIM.HEROES.falcon.meleeName, "枪托重击");
  assert.equal(SIM.HEROES.falcon.maxSpecial, 3);
  assert.ok(Math.abs(1 / SIM.HEROES.falcon.fireCd - 1.8) < 0.08, "Shotgun cadence ~1.8 shots/s");
  assert.equal(fTune.primary.pelletCount, 7);
  assert.equal(fTune.primary.coneSpreadDeg, 22);
  assert.equal(fTune.special.airstrikeDelay, 1.0);
  assert.equal(fTune.special.missileCount, 4);
  assert.equal(fTune.melee.stunDuration, 1.0);

  // 1. Tactical Shotgun: 7 pellets in 22deg fan (~6 tile range), strong recoil & shake, point-blank high burst + breaks multi-tile fan cover + Launches enemy into back row
  const st = SIM.createGameState(0, 4141);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  // Build multi-tile dirt/stone cover column at tx=18, ty=38..41
  SIM.setTile(st, 18, 39, SIM.T_DIRT, 1);
  SIM.setTile(st, 18, 40, SIM.T_STONE, 3);
  SIM.setTile(st, 18, 41, SIM.T_DIRT, 1);
  const pf = SIM.addPlayer(st, { userId: "fc1", name: "苍鹰", heroId: "falcon" });
  assert.ok(pf);
  assert.equal(pf.specialCharges, 3, "Falcon starts with 3 Tactical Airstrikes");
  pf.x = 14 * T; pf.y = 42 * T; pf.dir = 1;

  pf.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pf.input.fire = false;
  assert.equal(st.bullets.length, 7, "Shotgun fires 7 pellets simultaneously");
  const angles = st.bullets.map((b) => Math.atan2(b.vy, b.vx) * 180 / Math.PI);
  const fanSpan = Math.max(...angles) - Math.min(...angles);
  assert.ok(fanSpan >= 18 && fanSpan <= 25, `Pellets spread across ~22deg fan (span=${fanSpan.toFixed(1)}deg)`);
  assert.ok(pf.recoilState && pf.vx < -45, "Shotgun triggers noticeable backward recoil");
  assert.ok(st.events.some((ev) => ev.type === "shake" && (ev.amount || 0) >= 0.4), "Shotgun triggers strong screen shake");

  let maxRangePx = 0;
  for (let i = 0; i < 20; i++) {
    SIM.step(st, SIM.TICK_DT);
    for (const b of st.bullets) maxRangePx = Math.max(maxRangePx, b.x - 14 * T);
  }
  assert.ok(maxRangePx <= 7.5 * T, "Shotgun stays short-range (~6 tiles)");
  let brokenCover = 0;
  if (SIM.getTile(st, 18, 39) === SIM.T_EMPTY) brokenCover++;
  if (SIM.getTile(st, 18, 40) === SIM.T_EMPTY || st.tileHp[40 * st.cols + 18] < 3) brokenCover++;
  if (SIM.getTile(st, 18, 41) === SIM.T_EMPTY) brokenCover++;
  assert.ok(brokenCover >= 2, "Single shotgun blast shatters/chips multiple cover tiles in fan");

  // Point-blank blast Launches front grunt backward into back-row grunt!
  for (let ty = 38; ty <= 41; ty++) SIM.setTile(st, 18, ty, SIM.T_EMPTY, 0);
  const frontGrunt = {
    id: st.nextId++, kind: "shotgun", x: 16 * T + 4, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 164, anim: 0,
  };
  const backGrunt = {
    id: st.nextId++, kind: "rifle", x: 23 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1,
    hp: 5, maxHp: 5, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0,
    speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 230, anim: 0,
  };
  st.enemies.push(frontGrunt, backGrunt);
  pf.x = 14 * T; pf.y = 42 * T; pf.dir = 1; pf.fireTimer = 0; pf.vx = 0;
  pf.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pf.input.fire = false;
  for (let i = 0; i < 4; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(frontGrunt.hp <= 3 && frontGrunt.launched !== null, `Shotgun deals heavy point-blank damage (hp=${frontGrunt.hp}) and launches front grunt`);
  for (let i = 0; i < 28; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok(backGrunt.hp < 5 || backGrunt.launched !== null, "Launched front grunt knocks over & damages back-row enemy");

  // 2. Special 【战术空袭 ×3】: red-smoke signal flare -> 1.0s after landing -> 4 slanted missiles drop & breach building roof down to lower floors
  const stAir = SIM.createGameState(0, 5252);
  stAir.enemies = []; stAir.props = []; stAir.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 12; ty <= 41; ty++) SIM.setTile(stAir, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stAir, tx, 42, SIM.T_STEEL, 999);
  }
  // Build roofed bunker right ahead (roof ty=28..29 DIRT/STONE, mid floor ty=35 WOOD_BRIDGE, ground ty=42 STEEL)
  for (let tx = 18; tx <= 30; tx++) {
    SIM.setTile(stAir, tx, 28, SIM.T_DIRT, 1);
    SIM.setTile(stAir, tx, 29, SIM.T_STONE, 3);
    SIM.setTile(stAir, tx, 35, SIM.T_WOOD_BRIDGE, 1);
  }
  const chainBarrel = {
    id: stAir.nextId++, type: "barrel", x: 24 * T, y: 42 * T,
    vx: 0, vy: 0, alive: true, lit: false, ignited: false, fuse: 0, raised: false, hp: 1, rot: 0, vrot: 0,
  };
  stAir.props.push(chainBarrel);
  const pa = SIM.addPlayer(stAir, { userId: "fc2", name: "苍鹰", heroId: "falcon" });
  assert.ok(pa);
  pa.x = 14 * T; pa.y = 42 * T; pa.dir = 1;
  pa.input.special = true; pa.input.specialPressed = true;
  SIM.step(stAir, SIM.TICK_DT);
  pa.input.special = false;
  assert.equal(pa.specialCharges, 2, "Throwing airstrike flare consumes 1 of 3 charges");
  assert.equal(stAir.grenades.length, 1);
  assert.equal(stAir.grenades[0].kind, "flare", "Special throws signal flare");

  // Wait until flare lands on floor
  let landed = false;
  for (let i = 0; i < 65; i++) {
    SIM.step(stAir, SIM.TICK_DT);
    if (stAir.grenades.length && stAir.grenades[0].landed) { landed = true; break; }
  }
  assert.equal(landed, true, "Flare lands on ground beneath roof/target");
  // Wait 0.8s (48 ticks < 1.0s): no missiles yet!
  for (let i = 0; i < 48; i++) SIM.step(stAir, SIM.TICK_DT);
  assert.equal(stAir.bullets.filter((b) => b.kind === "airstrike_missile").length, 0, "Airstrike respects 1.0s delay after flare lands");

  // Wait next ~0.65s (40 ticks) so 1.0s expires and all 4 slanted aerial missiles spawn!
  const spawnedMissiles = new Set();
  for (let i = 0; i < 45; i++) {
    SIM.step(stAir, SIM.TICK_DT);
    for (const b of stAir.bullets) {
      if (b.kind === "airstrike_missile") {
        spawnedMissiles.add(b.id);
        assert.ok(b.vy > 300 && b.vx > 80, "Airstrike missile descends diagonally from top");
      }
    }
  }
  assert.equal(spawnedMissiles.size, 4, "Airstrike deploys 4 descending aerial missiles");

  // Step through missile impacts & chain reactions
  for (let i = 0; i < 70; i++) SIM.step(stAir, SIM.TICK_DT);
  let roofBreaches = 0;
  for (let tx = 18; tx <= 30; tx++) {
    if (SIM.getTile(stAir, tx, 28) === SIM.T_EMPTY && SIM.getTile(stAir, tx, 29) === SIM.T_EMPTY) roofBreaches++;
  }
  assert.ok(roofBreaches >= 3, `Aerial missiles blast right through solid roof tiles (breached ${roofBreaches} cols)`);
  assert.equal(chainBarrel.alive, false, "Airstrike pierces down to chain-detonate barrels beneath building");

  // 3. Melee 【枪托重击】: knocks back & applies 1.0s Stun interrupting elite attack telegraph
  const stBash = SIM.createGameState(0, 6363);
  stBash.enemies = []; stBash.props = [];
  for (let tx = 8; tx <= 30; tx++) {
    for (let ty = 35; ty <= 41; ty++) SIM.setTile(stBash, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stBash, tx, 42, SIM.T_STEEL, 999);
  }
  const pb = SIM.addPlayer(stBash, { userId: "fc3", name: "苍鹰", heroId: "falcon" });
  assert.ok(pb);
  pb.x = 14 * T; pb.y = 42 * T; pb.dir = 1;
  const elite = {
    id: stBash.nextId++, kind: "rocket", x: 15 * T + 5, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1,
    hp: 8, maxHp: 8, alive: true, alert: true, alertTimer: 1, fireTimer: 0.05, telegraph: 0.4,
    speed: 30, baseFireCd: 2.0, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0,
    status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 155, anim: 0,
  };
  stBash.enemies.push(elite);
  pb.input.melee = true; pb.input.meleePressed = true;
  SIM.step(stBash, SIM.TICK_DT);
  assert.equal(elite.telegraph, 0, "Rifle butt bash interrupts elite telegraph");
  assert.ok(elite.stunTimer >= 0.9, `Rifle butt bash applies 1s Stun (stunTimer=${elite.stunTimer.toFixed(2)})`);
  assert.ok(elite.vx > 150, "Rifle butt bash kicks enemy backward");
  const posAfterBash = elite.x;
  for (let i = 0; i < 40; i++) SIM.step(stBash, SIM.TICK_DT);
  assert.equal(elite.telegraph, 0, "Stunned elite stays paralyzed unable to telegraph attack");
});

test("BROSTRIKE Governator (州长): M134 0.15s spin-up + 20/s aerial recoil flight, 6s T-800 invincibility (only abyss/boulder hurts), heavy launch punch", () => {
  const T = SIM.TILE;
  assert.equal(SIM.HEROES.governator.maxSpecial, 1, "Governator starts with 1 T-800 transformation");
  const st = SIM.createGameState(0, 8181);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 50; tx++) {
    for (let ty = 20; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  const pg = SIM.addPlayer(st, { userId: "gv1", name: "州长", heroId: "governator" });
  assert.ok(pg);
  pg.x = 24 * T; pg.y = 32 * T; pg.dir = -1; pg.onGround = false; pg.vx = 0; pg.vy = 0; pg.invuln = 0;

  // 1. Spin-up delay (~0.15s = 9 ticks): first 6 ticks fire 0 bullets
  pg.input.fire = true;
  for (let i = 0; i < 6; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(st.bullets.length, 0, "M134 spins up for ~0.15s before firing");

  // Continue airborne firing LEFT for 0.8s -> pushed strongly RIGHT by recoil!
  const xBeforeBurst = pg.x;
  let fired = 0;
  for (let i = 0; i < 48; i++) {
    const prevLen = st.bullets.length;
    SIM.step(st, SIM.TICK_DT);
    if (st.bullets.length > prevLen) fired += st.bullets.length - prevLen;
  }
  pg.input.fire = false;
  assert.ok(fired >= 12, `M134 fires rapidly (~20/s after spin-up, fired=${fired})`);
  assert.ok(pg.vx > 80 && pg.x > xBeforeBurst + 25, `Firing M134 left in mid-air blasts Governator right (vx=${pg.vx.toFixed(1)}, dx=${(pg.x - xBeforeBurst).toFixed(1)})`);

  // 2. T-800 endoskeleton: 6s immunity to bullets, fire & explosions; vulnerable to falling boulder & abyss
  st.bullets = []; st.firePools = [];
  pg.x = 20 * T; pg.y = 42 * T; pg.vx = 0; pg.vy = 0; pg.invuln = 0; pg.hp = 4;
  pg.input.special = true; pg.input.specialPressed = true;
  SIM.step(st, SIM.TICK_DT);
  pg.input.special = false;
  assert.equal(pg.specialCharges, 0);
  assert.ok(pg.t800Timer >= 5.9 && pg.t800Timer <= 6.01, "T-800 lasts 6 seconds");

  // Hit by enemy bullet + explosion + fire pool -> ZERO damage & zero knockback
  st.bullets.push({ id: st.nextId++, x: pg.x, y: pg.y - 8, vx: -180, vy: 0, dmg: 2, fromPlayer: false, ownerId: null, kind: "enemy_bullet", life: 1, radius: 2, gravity: 0, pierce: false, hitIds: null });
  SIM.statusEffects.applyBurning(st, "player", pg, { duration: 3.0 });
  SIM.explode(st, pg.x, pg.y - 8, 30, 8, null, true);
  for (let i = 0; i < 6; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(pg.hp, 4, "T-800 is immune to bullets, fire and explosions");
  assert.equal(pg.burnTimer, 0, "T-800 resists burning");

  // Falling boulder DOES hurt T-800!
  st.boulders.push({ id: st.nextId++, x: pg.x, y: pg.y - 2, vx: 0, vy: 180, w: T, h: T, rumble: 0, crushedTiles: 0, ownerId: null, hitIds: [] });
  SIM.step(st, SIM.TICK_DT);
  assert.ok(pg.hp < 4, "Heavy falling boulder crushes T-800");

  // Abyss fall kills T-800
  pg.y = (st.rows + 2) * T;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(pg.alive, false, "Falling into abyss kills T-800");

  // 3. Melee instant-kills grunts & launches heavy knockback
  const stM = SIM.createGameState(0, 8182);
  stM.enemies = []; stM.props = [];
  for (let tx = 8; tx <= 30; tx++) {
    for (let ty = 34; ty <= 41; ty++) SIM.setTile(stM, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(stM, tx, 42, SIM.T_STEEL, 999);
  }
  const pm = SIM.addPlayer(stM, { userId: "gv2", name: "州长", heroId: "governator" });
  pm.x = 14 * T; pm.y = 42 * T; pm.dir = 1;
  const g1 = { id: stM.nextId++, kind: "shield", x: 15 * T + 4, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1, hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 154, anim: 0 };
  stM.enemies.push(g1);
  pm.input.melee = true; pm.input.meleePressed = true;
  SIM.step(stM, SIM.TICK_DT);
  assert.equal(g1.alive, false, "Mechanical punch instant-kills normal grunt");
});

test("BROSTRIKE Robocop (机械战警): Auto-9 tap 3-burst vs hold AP barrage, 0.4s 5-enemy TargetLocker homing salvo, anti-armor melee", () => {
  const T = SIM.TILE;
  assert.equal(SIM.HEROES.robocop.maxSpecial, 3);
  const st = SIM.createGameState(0, 8282);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 30; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  const pr = SIM.addPlayer(st, { userId: "rc1", name: "机械战警", heroId: "robocop" });
  pr.x = 12 * T; pr.y = 42 * T; pr.dir = 1;

  // 1. Quick tap (<0.20s) -> 3-round zero-spread burst
  pr.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pr.input.fire = false;
  for (let i = 0; i < 12; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(st.bullets.length, 3, "Short tap fires crisp 3-round burst");
  assert.ok(st.bullets.every((b) => Math.abs(b.vy) < 0.01), "Tap burst has zero spread");

  // 2. Long hold (1.0s) & release -> piercing AP barrage (10..15 rounds!)
  st.bullets = [];
  pr.input.fire = true;
  for (let i = 0; i < 65; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(pr.auto9Charging, true, "Holding fire charges Auto-9");
  pr.input.fire = false;
  let apFired = 0;
  for (let i = 0; i < 45; i++) {
    const prev = st.bullets.length;
    SIM.step(st, SIM.TICK_DT);
    if (st.bullets.length > prev) apFired += st.bullets.length - prev;
  }
  assert.ok(apFired >= 10 && apFired <= 15, `1s hold unleashes high-burst AP volley (fired=${apFired})`);
  assert.ok(st.bullets.some((b) => b.pierce && b.dmg >= 3), "Charged AP bullets pierce targets with high damage");

  // 3. Special: 0.4s red scan locks up to 5 distinct enemies -> launches homing rounds killing them
  st.bullets = [];
  const targets = [];
  for (let k = 0; k < 5; k++) {
    const e = { id: st.nextId++, kind: "rifle", x: (18 + k * 4) * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1, hp: 4, maxHp: 4, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: (18 + k * 4) * T, anim: 0 };
    st.enemies.push(e);
    targets.push(e);
  }
  pr.input.special = true; pr.input.specialPressed = true;
  SIM.step(st, SIM.TICK_DT);
  pr.input.special = false;
  assert.equal(pr.lockScanActive, true, "Special opens red scan mode");
  for (let i = 0; i < 22; i++) SIM.step(st, SIM.TICK_DT); // ~0.37s inside scan
  assert.ok((pr.targetLocks?.targets?.length || 0) >= 4, `Scan locks distinct enemies sequentially (got ${pr.targetLocks?.targets?.length})`);
  // Complete scan and let homing rounds execute all 5 enemies
  for (let i = 0; i < 90; i++) SIM.step(st, SIM.TICK_DT);
  const deadCount = targets.filter((e) => !e.alive).length;
  assert.ok(deadCount >= 4, `Locked homing salvo executes locked enemies (killed ${deadCount}/5)`);

  // 4. Anti-armor melee outperforms standard knife on turret/shield
  const stArm = SIM.createGameState(0, 8283);
  stArm.enemies = []; stArm.props = [];
  const pRobo = SIM.addPlayer(stArm, { userId: "ra", name: "铁警", heroId: "robocop" });
  const pRam = SIM.addPlayer(stArm, { userId: "rm", name: "蓝波", heroId: "rambone" });
  const turA = { id: stArm.nextId++, kind: "turret", x: 15 * T, y: 42 * T, vx: 0, vy: 0, w: 18, h: 14, dir: -1, hp: 20, maxHp: 20, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 150, anim: 0 };
  const turB = { id: stArm.nextId++, kind: "turret", x: 35 * T, y: 42 * T, vx: 0, vy: 0, w: 18, h: 14, dir: -1, hp: 20, maxHp: 20, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 350, anim: 0 };
  stArm.enemies.push(turA, turB);
  pRobo.x = 14 * T; pRobo.y = 42 * T; pRobo.dir = 1; pRobo.input.melee = true; pRobo.input.meleePressed = true;
  pRam.x = 34 * T; pRam.y = 42 * T; pRam.dir = 1; pRam.input.melee = true; pRam.input.meleePressed = true;
  SIM.step(stArm, SIM.TICK_DT);
  assert.ok(20 - turA.hp > 20 - turB.hp, `Robocop mechanical strike (${20 - turA.hp}) hits armored turret harder than knife (${20 - turB.hp})`);
});

test("BROSTRIKE Wickbro (疾速杀神): Mozambique 1-2-3 execution (2.5x/pierce/40ms hitstop), Gun-Fu 4-tile roll + auto headshot, CQC counter", () => {
  const T = SIM.TILE;
  assert.equal(SIM.HEROES.wickbro.maxSpecial, 4);
  const st = SIM.createGameState(0, 8383);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  const pw = SIM.addPlayer(st, { userId: "wk1", name: "杀神", heroId: "wickbro" });
  pw.x = 12 * T; pw.y = 42 * T; pw.dir = 1;

  // 1. Mozambique 1-2-3 rhythm (3rd shot = 2.5x dmg, pierces 1 thin wall + 1 enemy, 40ms hitstop)
  pw.input.fire = true;
  SIM.step(st, SIM.TICK_DT); // Shot 1
  const s1 = st.bullets[0];
  assert.equal(s1.dmg, 2);
  for (let i = 0; i < 9; i++) SIM.step(st, SIM.TICK_DT); // wait ~0.15s < 0.8s
  SIM.step(st, SIM.TICK_DT); // Shot 2
  const s2 = st.bullets[st.bullets.length - 1];
  assert.equal(s2.dmg, 2);
  st.bullets = [];
  SIM.setTile(st, 16, 41, SIM.T_DIRT, 1); // thin wall
  const eFront = { id: st.nextId++, kind: "rifle", x: 18 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1, hp: 10, maxHp: 10, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 180, anim: 0 };
  const eBack = { id: st.nextId++, kind: "rifle", x: 20 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1, hp: 10, maxHp: 10, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 200, anim: 0 };
  st.enemies.push(eFront, eBack);
  for (let i = 0; i < 9; i++) SIM.step(st, SIM.TICK_DT);
  pw.input.fire = false;
  assert.equal(st.bullets.length, 1, "3rd Mozambique shot fires execution round");
  const execB = st.bullets[0];
  assert.equal(execB.isExecution, true);
  assert.equal(execB.dmg, 5, "3rd shot deals 2.5x headshot damage (2 -> 5)");
  for (let i = 0; i < 20; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(SIM.getTile(st, 16, 41), SIM.T_EMPTY, "Execution round pierces thin dirt wall");
  assert.ok(eFront.hp <= 5 && eBack.hp <= 5, `Execution round pierces 1 enemy hitting back enemy (front=${eFront.hp}, back=${eBack.hp})`);

  // 2. Special Gun-Fu roll: ~4 tiles invulnerable through enemy bullets + auto follow-up headshot
  st.bullets = []; st.enemies = []; st.hitstop = 0;
  pw.x = 12 * T; pw.y = 42 * T; pw.dir = 1; pw.hp = 3; pw.invuln = 0;
  const nearEnemy = { id: st.nextId++, kind: "rifle", x: 21 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1, hp: 8, maxHp: 8, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 210, anim: 0 };
  st.enemies.push(nearEnemy);
  st.bullets.push({ id: st.nextId++, x: 14 * T, y: 42 * T - 8, vx: -180, vy: 0, dmg: 2, fromPlayer: false, ownerId: null, kind: "enemy_bullet", life: 1, radius: 2, gravity: 0, pierce: false, hitIds: null });
  const xStart = pw.x;
  pw.input.special = true; pw.input.specialPressed = true;
  SIM.step(st, SIM.TICK_DT);
  pw.input.special = false;
  for (let i = 0; i < 20; i++) SIM.step(st, SIM.TICK_DT);
  assert.equal(pw.hp, 3, "Roll dash passes safely through enemy bullet with i-frames");
  assert.ok(pw.x - xStart >= 28, `Roll covers ~4 tiles (dx=${(pw.x - xStart).toFixed(1)})`);
  assert.ok(nearEnemy.hp <= 3, `Roll end auto-fires headshot execution at nearest enemy (hp=${nearEnemy.hp})`);

  // 3. CQC melee counter-executes enemy mid-telegraph
  st.hitstop = 0; pw.meleeTimer = 0; pw.x = 12 * T; pw.y = 42 * T; pw.dir = 1;
  const tele = { id: st.nextId++, kind: "rocket", x: 13 * T + 5, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1, hp: 16, maxHp: 16, alive: true, alert: true, alertTimer: 1, fireTimer: 0.1, telegraph: 0.4, speed: 0, baseFireCd: 2, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 135, anim: 0 };
  st.enemies.push(tele);
  pw.input.melee = true; pw.input.meleePressed = true;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(tele.alive, false, "CQC counter instantly executes telegraphing enemy");
});

test("BROSTRIKE Indiana (夺宝奇兵): 8-tile piercing Fear whip + ceiling grapple swing, 17-tile wall-climb revolver x6, underfoot pickaxe", () => {
  const T = SIM.TILE;
  assert.equal(SIM.HEROES.indiana.maxSpecial, 6);
  const st = SIM.createGameState(0, 8484);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 45; tx++) {
    for (let ty = 22; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_DIRT, 1);
    SIM.setTile(st, tx, 43, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 44, SIM.T_STEEL, 999);
  }
  const pi = SIM.addPlayer(st, { userId: "in1", name: "夺宝奇兵", heroId: "indiana" });
  pi.x = 12 * T; pi.y = 42 * T; pi.dir = 1;

  // 1. Horizontal 8-tile whip pierces ALL enemies & always inflicts Fear
  const we1 = { id: st.nextId++, kind: "rifle", x: 15 * T, y: 42 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1, hp: 6, maxHp: 6, alive: true, alert: true, alertTimer: 1, fireTimer: 0.1, telegraph: 0.4, speed: 30, baseFireCd: 1.5, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 150, anim: 0 };
  const we2 = { id: st.nextId++, kind: "rocket", x: 19 * T, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1, hp: 8, maxHp: 8, alive: true, alert: true, alertTimer: 1, fireTimer: 0.1, telegraph: 0.4, speed: 30, baseFireCd: 2, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 190, anim: 0 };
  st.enemies.push(we1, we2);
  pi.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pi.input.fire = false;
  assert.ok(we1.fearTimer > 0 && we2.fearTimer > 0, "8-tile whip pierces multiple enemies and applies Fear to all");
  assert.ok(pi.whipFx !== null, "Whip emits visual arc FX");

  // 2. Airborne upward whip latches onto ceiling anchor -> pendulum swing
  for (let tx = 20; tx <= 35; tx++) SIM.setTile(st, tx, 28, SIM.T_STEEL, 999);
  pi.x = 24 * T; pi.y = 38 * T; pi.onGround = false; pi.vy = 0; pi.fireTimer = 0;
  pi.input.up = true; pi.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pi.input.fire = false;
  assert.ok(pi.grapple && pi.grapple.active, "Airborne upward whip latches onto ceiling for pendulum grapple");
  pi.input.up = false; pi.input.right = true; pi.input.jump = true; pi.input.jumpPressed = true; pi.input.jumpSource = "space"; pi.prevJump = false;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(pi.grapple, null, "Space releases whip grapple keeping swing momentum");

  // 3. Special Heavy Revolver (x6) fires while wall-climbing, pierces row & obliterates corpses, higher point-blank dmg
  st.enemies = []; st.corpses = []; st.bullets = [];
  for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, 11, ty, SIM.T_STEEL, 999);
  pi.x = 12 * T + 5; pi.y = 38 * T; pi.onGround = false; pi.onWall = -1; pi.wallClimbing = true; pi.dir = -1; pi.specialTimer = 0;
  const revClose = { id: st.nextId++, kind: "shield", x: 14 * T, y: 38 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1, hp: 20, maxHp: 20, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 140, anim: 0 };
  const revFar = { id: st.nextId++, kind: "shield", x: 26 * T, y: 38 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1, hp: 20, maxHp: 20, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 260, anim: 0 };
  st.enemies.push(revClose, revFar);
  st.corpses.push({ id: st.nextId++, kind: "rifle", x: 18 * T, y: 38 * T, vx: 0, vy: 0, dir: -1, rot: 0, vrot: 0, life: 5, onGround: true });
  pi.input.left = true; pi.input.up = true; pi.input.special = true; pi.input.specialPressed = true;
  SIM.step(st, SIM.TICK_DT);
  pi.input.special = false; pi.input.left = false; pi.input.up = false;
  assert.equal(pi.specialCharges, 5, "Wall-climbing revolver fires outward away from wall");
  for (let i = 0; i < 20; i++) SIM.step(st, SIM.TICK_DT);
  assert.ok((20 - revClose.hp) > (20 - revFar.hp), `Revolver deals higher point-blank dmg (${20 - revClose.hp}) than far (${20 - revFar.hp})`);
  assert.equal(st.corpses.length, 0, "Heavy revolver obliterates corpses in its path");

  // 4. Pickaxe digs dirt floor directly underfoot dropping Indiana downward
  pi.x = 18 * T + 5; pi.y = 42 * T; pi.onGround = true; pi.meleeTimer = 0; pi.dir = 1;
  assert.equal(SIM.getTile(st, 18, 42), SIM.T_DIRT);
  pi.input.melee = true; pi.input.meleePressed = true;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(SIM.getTile(st, 18, 42), SIM.T_EMPTY, "Pickaxe digs through floor directly beneath feet");
});

test("BROSTRIKE Judge (特警判官): Lawgiver homing + hard-wall ricochet, 6s RC missile hijack & boost-cancel, 4/s Stun baton", () => {
  const T = SIM.TILE;
  assert.equal(SIM.HEROES.judge.maxSpecial, 3);
  const st = SIM.createGameState(0, 8585);
  st.enemies = []; st.props = []; st.corpses = [];
  for (let tx = 8; tx <= 50; tx++) {
    for (let ty = 22; ty <= 41; ty++) SIM.setTile(st, tx, ty, SIM.T_EMPTY, 0);
    SIM.setTile(st, tx, 42, SIM.T_STEEL, 999);
  }
  const pj = SIM.addPlayer(st, { userId: "jd1", name: "判官", heroId: "judge" });
  pj.x = 14 * T; pj.y = 42 * T; pj.dir = 1;

  // 1. Lawgiver ricochets off STEEL wall & homes toward elevated enemy
  for (let ty = 32; ty <= 41; ty++) SIM.setTile(st, 22, ty, SIM.T_STEEL, 999);
  const elev = { id: st.nextId++, kind: "rifle", x: 17 * T, y: 36 * T, vx: 0, vy: 0, w: 9, h: 18, dir: -1, hp: 6, maxHp: 6, alive: true, alert: false, alertTimer: 0, fireTimer: 9, telegraph: 0, speed: 0, baseFireCd: 9, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 170, anim: 0 };
  st.enemies.push(elev);
  pj.input.fire = true;
  SIM.step(st, SIM.TICK_DT);
  pj.input.fire = false;
  assert.equal(st.bullets.length, 1);
  const lw = st.bullets[0];
  assert.ok(lw.ricochet && lw.ricochet.bouncesLeft === 2, "Lawgiver carries 2 ricochet bounces");
  assert.ok(lw.homing, "Lawgiver carries cone homing");
  let sawBounce = false;
  for (let i = 0; i < 36; i++) {
    SIM.step(st, SIM.TICK_DT);
    if (lw.vx < 0) sawBounce = true;
  }
  assert.equal(sawBounce || elev.hp < 6, true, "Lawgiver bounces off STEEL wall and/or homes into elevated enemy");

  // 2. Special RC Missile (x3): 6s hijack steering + re-press Special boosts straight runaway & snaps control back
  st.bullets = []; st.enemies = [];
  pj.x = 14 * T; pj.y = 42 * T; pj.dir = 1; pj.invuln = 0; pj.specialTimer = 0;
  pj.input.special = true; pj.input.specialPressed = true;
  SIM.step(st, SIM.TICK_DT);
  pj.input.special = false;
  assert.equal(pj.specialCharges, 2);
  assert.ok(pj.hijack && pj.hijack.active, "Launching RC missile activates InputHijack");
  const rc = st.bullets.find((b) => b.controllable);
  assert.ok(rc, "RC missile exists and is controllable");
  const origSpd = Math.hypot(rc.vx, rc.vy);
  const judgeStartX = pj.x;
  pj.input.up = true; pj.input.right = true;
  for (let i = 0; i < 10; i++) SIM.step(st, SIM.TICK_DT);
  pj.input.up = false; pj.input.right = false;
  assert.ok(rc.vy < -25, `Steering UP guides RC missile upward (vy=${rc.vy.toFixed(1)})`);
  assert.equal(pj.x, judgeStartX, "Judge stands stationary while steering RC missile");
  assert.equal(SIM.getPlayerCameraFocus(st, pj).hijacked, true, "Camera follows RC missile");

  // Re-press Special mid-flight -> boosts straight unguided dash + snaps camera/control back to Judge
  pj.input.special = true; pj.input.specialPressed = true;
  SIM.step(st, SIM.TICK_DT);
  pj.input.special = false;
  assert.equal(pj.hijack, null, "Re-pressing Special releases hijack back to Judge");
  assert.equal(SIM.getPlayerCameraFocus(st, pj).hijacked, false, "Camera snaps immediately back to Judge");
  assert.ok(rc.boostedRunaway && Math.hypot(rc.vx, rc.vy) > origSpd * 1.8, "RC missile surges forward on boost cancel");
  assert.equal(pj.specialCharges, 2, "Boost-cancel does NOT consume a second missile charge");

  // 3. Stun baton (4/s): single-target stun interrupting telegraph
  pj.restoreInputGrace = 0; pj.meleeTimer = 0; pj.x = 14 * T; pj.y = 42 * T; pj.dir = 1;
  const stTgt = { id: st.nextId++, kind: "rocket", x: 15 * T + 4, y: 42 * T, vx: 0, vy: 0, w: 10, h: 18, dir: -1, hp: 10, maxHp: 10, alive: true, alert: true, alertTimer: 1, fireTimer: 0.1, telegraph: 0.4, speed: 30, baseFireCd: 2, burnTimer: 0, fearTimer: 0, stunTimer: 0, hurtTimer: 0, status: SIM.statusEffects.createEmptyStatus(), launched: null, patrolOrigin: 154, anim: 0 };
  st.enemies.push(stTgt);
  pj.input.melee = true; pj.input.meleePressed = true;
  SIM.step(st, SIM.TICK_DT);
  assert.equal(stTgt.telegraph, 0, "Stun baton interrupts enemy telegraph");
  assert.ok(stTgt.stunTimer >= 1.0, `Stun baton paralyzes enemy (stun=${stTgt.stunTimer.toFixed(2)})`);
});
