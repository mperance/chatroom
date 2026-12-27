const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const Shared = require(path.join(ROOT, "public", "gun-mayhem-shared.js"));
const { createGunMayhemEngine } = require(path.join(ROOT, "gun_mayhem_server.js"));

function createStubElement(id = "") {
  const listeners = new Map();
  return {
    id,
    style: {},
    dataset: {},
    textContent: "",
    disabled: false,
    isConnected: false,
    classList: {
      classes: new Set(),
      toggle(name, force) {
        if (force === undefined) {
          if (this.classes.has(name)) this.classes.delete(name);
          else this.classes.add(name);
        } else if (force) this.classes.add(name);
        else this.classes.delete(name);
      },
      add(name) { this.classes.add(name); },
      remove(name) { this.classes.delete(name); }
    },
    children: [],
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {},
    remove() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
    focus() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; },
    contains() { return false; }
  };
}

function createCanvas2dStub() {
  const grad = { addColorStop() {} };
  const calls = [];
  return {
    calls,
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    save() {},
    restore() {},
    clearRect() {},
    translate() {},
    rotate() {},
    scale() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    clip() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    fillText() {},
    strokeText() {},
    drawImage(img, ...rest) { calls.push(["drawImage", img?._src || "", rest.length]); },
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; }
  };
}

test("Gun Mayhem v9 49 optimized pixelfx sheets (17 weapons + trap awakening + Final KO + transitions) match manifest, PNG headers, <=2048px GPU cap, and arena.js defs", () => {
  const manifestPath = path.join(ROOT, "public", "assets", "vfx-gm", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.generator, "pixelfx-gun-mayhem-optimized");

  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  assert.match(indexHtml, /href="style\.css\?v=gm13(?:_[^"]*)?"/);
  assert.match(indexHtml, /src="gun-mayhem-shared\.js\?v=gm15"/);
  assert.match(indexHtml, /src="arena\.js\?v=gm15"/);
  assert.match(indexHtml, /src="gm-map-studio\.js\?v=gm15"/);

  const keys = Object.keys(manifest.effects);
  assert.equal(keys.length, 49);

  // Instant muzzle flashes must be snappy and never linger on the battlefield!
  assert.ok(manifest.effects.muzzle_smg.frames / manifest.effects.muzzle_smg.fps <= 0.14, "SMG muzzle flash must vanish within 140ms");
  assert.ok(manifest.effects.muzzle_pistol.frames / manifest.effects.muzzle_pistol.fps <= 0.24, "Pistol muzzle flash must vanish within 240ms");
  assert.ok(manifest.effects.muzzle_shotgun.frames / manifest.effects.muzzle_shotgun.fps <= 0.36, "Shotgun muzzle flash must vanish within 360ms");
  assert.ok(manifest.effects.hit_spark.frames / manifest.effects.hit_spark.fps <= 0.32, "Hit spark must vanish within 320ms");
  assert.ok(manifest.effects.flamer_inferno.frameSize[0] >= 200, "Flamer inferno must be oversized wide cone");
  for (const newKey of [
    "flamer_inferno", "hit_crit", "hit_pow", "hit_zap", "burn_aura", "wall_slam", "shatter_wood", "shatter_ice", "blast_barrel",
    "trans_slash", "trans_shatter",
    "proj_saw", "proj_icelance", "blast_frost", "beam_lightning", "blast_thunder",
    "proj_blackhole", "blast_void", "proj_fireball", "proj_arcane", "blast_arcane",
    "trap_unlock", "trap_emp", "ko_impact"
  ]) {
    assert.ok(manifest.effects[newKey], `missing v8 VFX/transition ${newKey}`);
  }

  for (const key of keys) {
    const entry = manifest.effects[key];
    const pngPath = path.join(ROOT, "public", entry.file);
    assert.ok(fs.existsSync(pngPath), `missing VFX sheet ${entry.file}`);
    const buf = fs.readFileSync(pngPath);
    assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG header: ${entry.file}`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.deepEqual([width, height], entry.sheetSize, `PNG size mismatch for ${key}`);
    assert.ok(width <= 2048 && height <= 2048, `texture exceeds 2048px GPU limit: ${key} ${width}x${height}`);
    assert.equal(entry.sheetSize[0], entry.columns * entry.frameSize[0]);
    const rows = Math.ceil(entry.frames / entry.columns);
    assert.equal(entry.sheetSize[1], rows * entry.frameSize[1]);
    assert.ok(arenaSrc.includes(`${key}:`), `arena.js missing GM_VFX_DEFS key ${key}`);
    assert.ok(arenaSrc.includes(`"${entry.file}"`), `arena.js missing file path ${entry.file}`);
  }
});

test("Gun Mayhem v14 shared physics supports 1920x1080 5 maps, 17 weapons, Smash % knockback curve, buffed pistol, 5s silent crates, 10s traps, 2D recoil, destructible platforms, slam bounce, and 4-edge OOB KO", () => {
  assert.equal(Shared.WORLD.width, 1920);
  assert.equal(Shared.WORLD.height, 1080);
  assert.equal(Shared.PHYSICS.maxLives, 1);
  assert.equal(Shared.PHYSICS.minFighters, 4);
  assert.equal(Shared.PHYSICS.roundIntroMs, 1800);
  assert.equal(Shared.PHYSICS.crateDelayMs, 5000);
  assert.equal(Shared.PHYSICS.trapDelayMs, 10000);
  assert.equal(Shared.PHYSICS.grenadeMax, 0);
  assert.equal(Shared.MAP_ORDER.length, 5);
  assert.equal(Object.keys(Shared.WEAPONS).length, 17);
  assert.ok(Shared.WEAPONS.pistol.knockX >= 600, "pistol knockback must be significantly strengthened");
  assert.ok(Shared.WEAPONS.pistol.knockY <= -250, "pistol upward knockback must be strengthened");
  assert.ok(Shared.computeSmashKnockbackMult(0) < Shared.computeSmashKnockbackMult(50));
  assert.ok(Shared.computeSmashKnockbackMult(50) < Shared.computeSmashKnockbackMult(120));
  assert.ok(Shared.computeSmashKnockbackMult(120) < Shared.computeSmashKnockbackMult(200));
  for (const wid of ["sawgun", "frostgun", "railgun", "blackhole", "meteor", "arcane", "grenade"]) {
    assert.ok(Shared.WEAPONS[wid], `missing v8 weapon ${wid}`);
  }
  assert.equal(Shared.HATS.length, 8);
  assert.equal(Shared.WEAPONS.flamer.muzzleVfx, "flamer_inferno");

  // 2D opposite recoil propulsion: shooting straight down with heavy weapon launches fighter upward off the ground!
  const recoilTester = { kvx: 0, vy: 0, grounded: true, onIce: false, ridingPlatId: "p1", facing: 1 };
  Shared.apply2DRecoil(recoilTester, Math.PI / 2, 420);
  assert.equal(recoilTester.grounded, false, "downward heavy shot must lift fighter off ground");
  assert.ok(recoilTester.vy < -250, `downward shot must impart strong upward velocity, got ${recoilTester.vy}`);
  assert.ok(Math.abs(recoilTester.kvx) < 5, "straight-down shot should not impart horizontal recoil");

  // Every map has destructible platforms, 0 oil barrels (removed to reduce clutter), AND anti-stalemate large contraptions + moving rides!
  for (const mapId of Shared.MAP_ORDER) {
    const m = Shared.getMap(mapId);
    const destPlats = m.platforms.filter((pl) => pl.destructible);
    assert.ok(destPlats.length >= 2, `map ${mapId} must have >=2 destructible platforms`);
    assert.equal((m.barrels || []).length, 0, `map ${mapId} must have 0 TNT oil barrels`);
    const ctDormant = Shared.computeMapContraptions(m, 3000, false);
    assert.equal(ctDormant.trapPhase, "dormant");
    assert.equal(ctDormant.trapsActive, false);
    assert.ok(ctDormant.movingPlats.length >= 1, `map ${mapId} must have >=1 moving shuttle/ferry active at 0s`);
    const ctArming = Shared.computeMapContraptions(m, 8500, false);
    assert.equal(ctArming.trapPhase, "arming");
    assert.equal(ctArming.trapsActive, false);
    const ctActive = Shared.computeMapContraptions(m, 11500, false);
    assert.equal(ctActive.trapPhase, "active");
    assert.equal(ctActive.trapsActive, true);
    const hazardTotal = ctActive.pendulums.length + ctActive.sawblades.length + ctActive.crushers.length + ctActive.geysers.length + ctActive.lasers.length;
    assert.ok(hazardTotal >= 1, `map ${mapId} must have >=1 large signature contraption`);
  }

  // Verify sky_island giant central pendulum stays locked during 0..7s and swings dynamically after 10s, while ferry moves at 0s!
  const sky = Shared.getMap("sky_island");
  const ct0 = Shared.computeMapContraptions(sky, 0, false);
  const ct5 = Shared.computeMapContraptions(sky, 5000, false);
  const ct11 = Shared.computeMapContraptions(sky, 11200, false);
  assert.equal(ct0.pendulums.length, 1);
  assert.equal(Math.round(ct0.pendulums[0].bx), Math.round(ct5.pendulums[0].bx), "pendulum must stay locked during first 7s");
  assert.notEqual(Math.round(ct0.pendulums[0].bx), Math.round(ct11.pendulums[0].bx), "pendulum must swing across center after 10s unlock");
  const ct1 = Shared.computeMapContraptions(sky, 900, false);
  const ferry = ct1.movingPlats[0];
  const rider = {
    x: ferry.x + 20, y: ferry.y - Shared.PHYSICS.playerH, vx: 0, vy: 0, kvx: 0,
    facing: 1, grounded: true, onIce: false, ridingPlatId: ferry.id,
    coyoteMs: 120, jumpBufferMs: 0, dropThroughMs: 0, airJumpsLeft: 1,
    prevJumpHeld: false, prevDownHeld: false, bounceImmune: false, stunMs: 0
  };
  const rxBefore = rider.x;
  Shared.stepFighterPhysics(rider, { left: false, right: false, down: false, jump: false }, sky, 1 / 60, null, ct1);
  assert.ok(Math.abs(rider.x - rxBefore) > 0.5, "moving ferry platform must carry standing rider smoothly");
  const mainPlat = sky.platforms[0];
  const fighter = {
    x: mainPlat.x + 100,
    y: mainPlat.y - Shared.PHYSICS.playerH,
    vx: 0,
    vy: 0,
    kvx: 0,
    facing: 1,
    grounded: true,
    onIce: false,
    coyoteMs: Shared.PHYSICS.coyoteMs,
    jumpBufferMs: 0,
    dropThroughMs: 0,
    airJumpsLeft: 1,
    prevJumpHeld: false,
    prevDownHeld: false,
    bounceImmune: false,
    stunMs: 0
  };

  // Single jump -> double jump -> air ascent
  const ev1 = Shared.stepFighterPhysics(fighter, { left: false, right: true, down: false, jump: true, jumpPressed: true }, sky, 1 / 60);
  assert.equal(ev1.jumped, true);
  assert.ok(fighter.vy < -500);

  // Release jump -> variable jump height cut
  const vyBeforeCut = fighter.vy;
  Shared.stepFighterPhysics(fighter, { left: false, right: true, down: false, jump: false }, sky, 1 / 60);
  assert.ok(fighter.vy > vyBeforeCut, "releasing jump should shorten jump apex");

  // Double jump in mid-air
  const ev2 = Shared.stepFighterPhysics(fighter, { left: false, right: false, down: false, jump: true, jumpPressed: true }, sky, 1 / 60);
  assert.equal(ev2.doubleJumped, true);
  assert.equal(fighter.airJumpsLeft, 0);

  // Drop-through one-way platform
  fighter.y = mainPlat.y - Shared.PHYSICS.playerH;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.prevDownHeld = false;
  const evDrop = Shared.stepFighterPhysics(fighter, { left: false, right: false, down: true, downPressed: true, jump: false }, sky, 1 / 60);
  assert.equal(evDrop.droppedThrough, true);
  assert.equal(fighter.grounded, false);
  assert.ok(fighter.y > mainPlat.y - Shared.PHYSICS.playerH);

  // Broken destructible platform lets fighters fall right through!
  const destPlat = sky.platforms.find((pl) => pl.destructible);
  fighter.x = destPlat.x + 20;
  fighter.y = destPlat.y - Shared.PHYSICS.playerH - 2;
  fighter.vy = 260;
  fighter.grounded = false;
  fighter.dropThroughMs = 0;
  Shared.stepFighterPhysics(fighter, { left: false, right: false, down: false, jump: false }, sky, 1 / 60, new Set([destPlat.id]));
  assert.equal(fighter.grounded, false, "fighter must fall through broken destructible platform");

  // Stick Fight elastic slam bounce when knocked-back fighter slams hard onto a platform!
  fighter.x = destPlat.x + 20;
  fighter.y = destPlat.y - Shared.PHYSICS.playerH - 2;
  fighter.vy = 520;
  fighter.kvx = 760;
  fighter.stunMs = 220;
  fighter.grounded = false;
  const evSlam = Shared.stepFighterPhysics(fighter, { left: false, right: false, down: false, jump: false }, sky, 1 / 60);
  assert.ok(evSlam.slammed, "high-speed knocked-back fighter must trigger Stick Fight slam bounce");
  assert.equal(evSlam.slammed.platId, destPlat.id);
  assert.ok(fighter.vy < -150, "slam bounce must rebound fighter upward");

  // Mech factory bounce pad launches high & restores air jump
  const mech = Shared.getMap("mech_factory");
  const pad = mech.bouncePads[0];
  fighter.x = pad.x + 10;
  fighter.y = pad.y - Shared.PHYSICS.playerH + 2;
  fighter.vy = 60;
  fighter.kvx = 0;
  fighter.stunMs = 0;
  fighter.airJumpsLeft = 0;
  const evBounce = Shared.stepFighterPhysics(fighter, { left: false, right: false, down: false, jump: false }, mech, 1 / 60);
  assert.ok(evBounce.bounced);
  assert.ok(fighter.vy < -800);
  assert.equal(fighter.airJumpsLeft, 1);

  // 4-edge OOB detection for 1920x1080 expanded maps
  assert.equal(Shared.detectOutOfBounds({ x: 960, y: 1250 }).edge, "bottom");
  assert.equal(Shared.detectOutOfBounds({ x: -200, y: 500 }).edge, "left");
  assert.equal(Shared.detectOutOfBounds({ x: 2120, y: 500 }).edge, "right");
  assert.equal(Shared.detectOutOfBounds({ x: 960, y: -270 }).edge, "top");
  assert.equal(Shared.detectOutOfBounds({ x: 1760, y: 520 }), null);
});

test("Gun Mayhem v8 enforces 4-fighter auto-fill (3..0 AI bots), 10s delayed traps, 360 aim pass-through indestructible plats, and 5-round MVP finale", () => {
  const sent = [];
  const wsMap = new Map();
  const makeSocket = (user) => {
    const sock = {
      readyState: 1,
      bufferedAmount: 0,
      send(data, cb) { sent.push(JSON.parse(data)); if (cb) cb(); },
      terminate() {}
    };
    wsMap.set(sock, user);
    return sock;
  };

  const engine = createGunMayhemEngine({
    safeSend(ws, obj) { sent.push(typeof obj === "string" ? JSON.parse(obj) : obj); },
    getSocketUser(ws) { return wsMap.get(ws); },
    getGameConfig() { return { arenaEnabled: true }; }
  });

  // 0. Viewer opens Start Screen (arena_sync only): 0 humans -> game stays waiting & stopped!
  const wsViewer = makeSocket({ userId: "viewer0", username: "观战同学" });
  engine.handleMessage(wsViewer, { type: "arena_sync", payload: { roomId: "arena_lobby" } });
  const room = engine.getOrCreateRoom("arena_lobby");
  assert.equal(room.status, "waiting");
  assert.equal(room.timer, null);
  assert.equal(room.players.size, 0);

  // 1. Solo student clicks Start (arena_join) -> runs with 1 human + 3 AI bots (4 total fighters!)
  const ws1 = makeSocket({ userId: "u1", username: "小明" });
  engine.handleMessage(ws1, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "crown" } });
  assert.equal(room.status, "running");
  assert.ok(room.timer !== null);
  assert.equal(room.round, 1);
  assert.equal(room.totalRounds, 5);
  assert.equal(room.players.size, 4, "1 human should auto-fill 3 AI bots to reach 4 fighters");
  assert.equal(Array.from(room.players.values()).filter((p) => p.isBot).length, 3);
  assert.equal(room.players.get("u1").lives, 1, "Stick Fight mode: 1 life per map!");

  // 2. Second student joins -> 2 humans + 2 AI bots (still 4 fighters!)
  const ws2 = makeSocket({ userId: "u2", username: "小红" });
  engine.handleMessage(ws2, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "ninja" } });
  assert.equal(room.players.size, 4, "2 humans should have 2 AI bots (4 total)");
  assert.equal(Array.from(room.players.values()).filter((p) => p.isBot).length, 2);
  assert.equal(room.round, 1);

  // 3. Third student joins mid-round -> 3 humans + 1 AI bot (u3 enters waitingNextRound until next round)
  const ws3 = makeSocket({ userId: "u3", username: "小刚" });
  engine.handleMessage(ws3, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "viking" } });
  const u3 = room.players.get("u3");
  assert.equal(u3.waitingNextRound, true);
  assert.equal(u3.eliminated, true);
  assert.equal(u3.alive, false);
  assert.equal(Array.from(room.players.values()).filter((p) => p.isBot).length, 1, "3 humans should leave 1 AI bot");

  // 4. Fourth student joins -> 4 humans + 0 AI bots!
  const ws4 = makeSocket({ userId: "u4", username: "小美" });
  engine.handleMessage(ws4, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "tophat" } });
  assert.equal(Array.from(room.players.values()).filter((p) => p.isBot).length, 0, "4 humans must have 0 AI bots");
  // Disconnect u4 & u3 temporarily for focused 1v1 physics tests (restores bots to keep 4 total -> toggle bots off for clean 1v1 deterministic math)
  engine.handleDisconnect(ws4);
  room.botsEnabled = false;
  engine.handleMessage(ws1, { type: "arena_toggle_bots", payload: { roomId: "arena_lobby" } }); // toggles back on -> verify toggle
  assert.equal(room.botsEnabled, true);
  engine.handleMessage(ws1, { type: "arena_toggle_bots", payload: { roomId: "arena_lobby" } }); // off -> 0 bots during deterministic physics checks
  assert.equal(room.botsEnabled, false);
  assert.equal(Array.from(room.players.values()).filter((p) => p.isBot).length, 0);

  // 4b. Verify 1.8s Round Intro lock: pre-aiming works, shooting & AI fire are blocked, then FIGHT! unlocks combat & drops opening crates!
  const u1 = room.players.get("u1");
  const u2 = room.players.get("u2");
  assert.ok(room.introEndsAt > room.logicalNowMs, "new round must begin in 1.8s intro spotlight phase");
  assert.equal(room.crates.length, 0, "crates must wait until FIGHT! so AI cannot steal them during intro");
  u1.input.shoot = true;
  u1.aimAngle = -0.65;
  engine._test.updateRoom(room);
  assert.equal(room.bullets.length, 0, "shooting must be locked during 1.8s intro spotlight");
  assert.equal(room.projectiles.length, 0);
  assert.equal(u1.aimAngle, -0.65, "360° pre-aiming must remain responsive during intro");

  // Advance past 1.8s intro -> emits round_fight, weapon crates stay silent until 5s after FIGHT!
  room.logicalNowMs = room.introEndsAt + 10;
  u1.input.shoot = false;
  engine._test.updateRoom(room);
  assert.ok(room.events.some((ev) => ev.kind === "round_fight"), "must emit round_fight event when 1.8s intro ends");
  assert.equal(room.crates.length, 0, "weapon crates must NOT spawn immediately at FIGHT!; delayed 5s silently");

  // At 3s after FIGHT! -> still 0 crates
  room.logicalNowMs = room.introEndsAt + 3000;
  engine._test.updateRoom(room);
  assert.equal(room.crates.length, 0, "weapon crates must still wait before 5s");

  // At 5.1s after FIGHT! -> opening 2 weapon crates silently drop in!
  room.logicalNowMs = room.introEndsAt + 5100;
  engine._test.updateRoom(room);
  assert.equal(room.crates.length, 2, "must silently drop 2 opening weapon crates at 5s after FIGHT!");

  // 4c. Shield block + knockback + elemental burn/zap + destructible platform + TNT barrel + body-slam domino
  u1.spawnShieldUntil = 0;
  u2.spawnShieldUntil = 0;
  u1.shieldCharges = 1;
  assert.equal(engine._test.applyKnockback(room, u1, u2, 700, -250, "sniper", u1.x, u1.y), false);
  assert.equal(u1.shieldCharges, 0);
  assert.equal(engine._test.applyKnockback(room, u1, u2, 700, -250, "sniper", u1.x, u1.y), true);
  assert.ok(u1.kvx >= 600);

  // 360-degree diagonal shot passes through indestructible platform while still shattering destructible platform!
  room.mapId = "sky_island";
  const skyMap = Shared.getMap("sky_island");
  const solidPlat = skyMap.platforms.find((pl) => !pl.destructible);
  const destPl = skyMap.platforms.find((pl) => pl.destructible);
  assert.ok(solidPlat && destPl);
  room.bullets = [{
    id: "test_solid_pass", ownerId: "u1", weaponId: "pistol", kind: "bullet", color: "#fde68a",
    x: solidPlat.x + solidPlat.w / 2, y: solidPlat.y - 4, vx: 0, vy: 600,
    knockX: 400, knockY: -150, platDmg: 25, expiresAt: room.logicalNowMs + 2000
  }];
  engine._test.updateRoom(room);
  assert.ok(room.bullets.some((b) => b.id === "test_solid_pass"), "360° bullet must pass cleanly through indestructible platform");

  // Elemental hit states: flamer ignites, laser zaps, frostgun freezes
  engine._test.applyKnockback(room, u2, u1, 300, -100, "flamer", u2.x, u2.y);
  assert.ok(u2.burnUntil > room.logicalNowMs, "flamer must ignite victim");
  engine._test.applyKnockback(room, u2, u1, 300, -100, "laser", u2.x, u2.y);
  assert.ok(u2.zapUntil > room.logicalNowMs, "laser must zap victim");
  engine._test.applyKnockback(room, u2, u1, 300, -100, "frostgun", u2.x, u2.y);
  assert.ok(u2.freezeUntil > room.logicalNowMs, "frostgun must freeze victim");

  // Pickupable grenade weapon launches along 360° aimAngle!
  u1.weaponId = "grenade"; u1.ammo = 6; u1.fireCooldownUntil = 0; u1.aimAngle = -Math.PI / 4;
  u1.x = 500; u1.y = 500; u1.input.shoot = true;
  engine._test.updateRoom(room);
  assert.ok(room.projectiles.some((pr) => pr.kind === "grenade"), "pickupable grenade weapon must spawn bouncy grenade projectile");
  u1.input.shoot = false;
  room.projectiles = [];

  // Blackhole suction pull
  u1.weaponId = "blackhole"; u1.ammo = 3; u1.fireCooldownUntil = 0; u1.aimAngle = 0; u1.facing = 1;
  u1.x = 500; u1.y = 500; u1.input.shoot = true;
  u2.x = 680; u2.y = 500; u2.kvx = 0; u2.alive = true; u2.eliminated = false;
  engine._test.updateRoom(room);
  assert.ok(room.projectiles.some((pr) => pr.kind === "blackhole"), "blackhole weapon must spawn singularity projectile");
  const bhKvxBefore = u2.kvx;
  engine._test.updateRoom(room);
  assert.ok(u2.kvx < bhKvxBefore, "blackhole singularity must pull nearby enemy toward its center");
  u1.input.shoot = false;
  room.projectiles = [];

  // Destructible platform damage & shatter
  const brokeFirst = engine._test.damagePlatform(room, destPl, 10, destPl.x + 30, destPl.y);
  assert.equal(brokeFirst, false);
  assert.ok(room.platHp.get(destPl.id) < destPl.maxHp);
  const brokeAll = engine._test.damagePlatform(room, destPl, destPl.maxHp + 50, destPl.x + 30, destPl.y);
  assert.equal(brokeAll, true);
  assert.equal(room.brokenPlatIds.has(destPl.id), true);
  assert.ok(room.events.some((ev) => ev.kind === "plat_break" && ev.platId === destPl.id));

  // Oil barrels removed cleanly across all maps
  assert.equal(room.barrels.length, 0, "room must spawn 0 oil barrels");

  // Stick Fight body-check domino collision
  u1.x = 700; u1.y = 400; u1.kvx = 900; u1.vx = 0; u1.vy = 0; u1.alive = true; u1.eliminated = false;
  u2.x = 706; u2.y = 400; u2.kvx = 0; u2.vx = 0; u2.vy = 0; u2.alive = true; u2.eliminated = false;
  engine._test.updateRoom(room);
  assert.ok(u2.kvx > 400, "flying fighter must domino-slam stationary fighter");

  // 10s Delayed Traps: at 3s (dormant) pendulum deals ZERO knockback; at 10.5s (active) emits traps_activate AND blasts fighter!
  room.trapsActivated = false;
  const ctEarly = Shared.computeMapContraptions(skyMap, 3000, false);
  const pdEarly = ctEarly.pendulums[0];
  u1.x = pdEarly.bx - u1.w / 2;
  u1.y = pdEarly.by - u1.h / 2;
  u1.kvx = 0;
  u1.vy = 0;
  engine._test.updateContraptions(room, ctEarly);
  assert.equal(u1.kvx, 0, "dormant pendulum before 10s must deal zero knockback");
  assert.equal(room.trapsActivated, false);

  const ctPend = Shared.computeMapContraptions(skyMap, 10800, false);
  const pd = ctPend.pendulums[0];
  u1.x = pd.bx - u1.w / 2;
  u1.y = pd.by - u1.h / 2;
  u1.kvx = 0;
  u1.vy = 0;
  engine._test.updateContraptions(room, ctPend);
  assert.equal(room.trapsActivated, true, "first active tick after 10s must unlock traps");
  assert.ok(room.events.some((ev) => ev.kind === "traps_activate"), "must emit traps_activate event at 10s");
  assert.ok(Math.abs(u1.kvx) > 900, "active giant central pendulum after 10s must blast fighter with huge knockback");
  assert.ok(room.events.some((ev) => ev.kind === "hazard_hit" && ev.hazardType === "pendulum"));

  const seqBefore = u1.forcePosSeq;
  engine.handleMessage(ws1, {
    type: "arena_input",
    payload: {
      roomId: "arena_lobby",
      controlToken: u1.controlToken,
      seq: 1,
      clientPos: { x: u1.x + 1000, y: u1.y, vx: 0, vy: 0, kvx: 0, forcePosSeq: seqBefore, knockAckSeq: u1.knockSeq }
    }
  });
  engine._test.updateRoom(room);
  assert.equal(u1.forcePosSeq, seqBefore + 1);

  // 5. Eliminate u2 in Round 1 (1 life -> instant KO round_end + finalKo:true!) and awards u1 +4 pts & 1 win
  u2.lastHitBy = "u1";
  u2.lastHitAt = room.logicalNowMs;
  u2.lives = 1;
  engine._test.handleOutOfBoundsKO(room, u2, { edge: "bottom", x: 800, y: 1030 });
  assert.equal(room.status, "round_end");
  assert.equal(room.roundWinner.userId, "u1");
  assert.ok(room.events.some((ev) => ev.kind === "ko" && ev.finalKo === true), "round-winning KO must set finalKo:true");
  assert.equal(u1.roundWins, 1);
  assert.equal(u1.matchPoints, 4); // +1 KO +3 round win

  // 6. Advance to Round 2 -> u3 automatically leaves waitingNextRound and enters fight!
  room.logicalNowMs = room.restartAt + 10;
  engine._test.updateRoom(room);
  assert.equal(room.status, "running");
  assert.equal(room.round, 2);
  assert.equal(u3.waitingNextRound, false);
  assert.equal(u3.eliminated, false);
  assert.equal(u3.alive, true);

  // 7. Play through Rounds 2..5 -> Round 5 triggers match_end with crowned MVP & awards!
  for (let r = 2; r <= 5; r++) {
    assert.equal(room.round, r);
    engine._test.endRound(room, u1);
    if (r < 5) {
      assert.equal(room.status, "round_end");
      room.logicalNowMs = room.restartAt + 10;
      engine._test.updateRoom(room);
    }
  }
  assert.equal(room.status, "match_end");
  assert.equal(room.mvp.userId, "u1");
  assert.equal(room.mvp.roundWins, 5);
  assert.ok(room.matchAwards.length >= 2);

  // 8. After MVP finale countdown -> resets match stats and starts fresh Round 1/5
  room.logicalNowMs = room.restartAt + 10;
  engine._test.updateRoom(room);
  assert.equal(room.status, "running");
  assert.equal(room.round, 1);
  assert.equal(u1.matchPoints, 0);
  assert.equal(u1.roundWins, 0);

  // 9. When all human players leave/disconnect -> game immediately stops (waiting, timer=null, 0 bots)
  engine.handleDisconnect(ws1);
  engine.handleDisconnect(ws2);
  assert.equal(room.status, "running", "still 1 human (u3) left -> game continues");
  engine.handleDisconnect(ws3);
  assert.equal(room.status, "waiting", "0 humans left -> game immediately stops");
  assert.equal(room.timer, null);
  assert.equal(room.players.size, 0);
  const lastBroadcast = sent.filter((m) => m.type === "arena_tick").pop();
  assert.equal(lastBroadcast?.payload?.status, "waiting");
  assert.equal(lastBroadcast?.payload?.humanCount, 0);

  engine.shutdownAllRooms();
});

test("Gun Mayhem v5 client loads all 34 VFX sheets, runs local prediction, and plays exaggerated Stick Fight/destruction VFX", () => {
  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  const elements = new Map();
  const stageEl = createStubElement("arena-game-stage");
  const canvasCtx = createCanvas2dStub();
  const canvasEl = {
    ...createStubElement("arena-canvas"),
    getContext(kind) { return kind === "2d" ? canvasCtx : null; }
  };
  elements.set("arena-game-stage", stageEl);
  elements.set("arena-canvas", canvasEl);

  let rafCallback = null;
  let nowCounter = 1000;
  const scheduledTimeouts = [];
  const loadedImages = [];
  const pendingImageLoads = [];
  const sentMessages = [];
  class MockImage {
    set src(value) {
      this._src = value;
      loadedImages.push(value);
      pendingImageLoads.push(this);
    }
    get src() { return this._src || ""; }
  }

  const sandbox = {
    console, Math, Date, Number, String, Boolean, Array, Object, Map, Set, JSON,
    Image: MockImage,
    performance: { now: () => nowCounter },
    sessionStorage: { getItem: () => "", setItem() {} },
    localStorage: { getItem: () => "", setItem() {} },
    myIdentity: { userId: "u1", username: "小明" },
    gameConfig: { arenaEnabled: true },
    pendingGameShutdowns: { arena: 0 },
    WebSocket: { OPEN: 1 },
    ws: { readyState: 1, send(raw) { sentMessages.push(JSON.parse(raw)); } },
    showToast() {},
    document: {
      activeElement: null,
      hidden: false,
      body: createStubElement("body"),
      createTextNode(text) { return { textContent: String(text || "") }; },
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, createStubElement(id));
        return elements.get(id);
      },
      querySelector() { return createStubElement("q"); },
      querySelectorAll() { return []; },
      createElement(tag) {
        if (tag === "canvas") {
          const c = createStubElement("canvas");
          c.getContext = () => createCanvas2dStub();
          return c;
        }
        return createStubElement(tag);
      },
      addEventListener() {}
    },
    window: null
  };
  sandbox.window = {
    GunMayhemShared: Shared,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    innerWidth: 1280,
    requestAnimationFrame(fn) { rafCallback = fn; return 1; },
    cancelAnimationFrame() { rafCallback = null; },
    setInterval: () => 1,
    clearInterval() {},
    setTimeout(fn) { scheduledTimeouts.push(fn); return scheduledTimeouts.length; },
    clearTimeout() {},
    addEventListener() {}
  };
  Object.assign(sandbox, sandbox.window);

  vm.runInNewContext(arenaSrc, sandbox, { filename: "arena.js" });
  const dbg = sandbox.window.__arenaDebug;
  assert.equal(dbg.vfxDefKeys.length, 49);

  sandbox.window.openArenaStage();
  // Before assets finish loading: loading screen visible, start screen hidden, NO arena_join sent!
  assert.equal(dbg.assetsReady, false);
  assert.equal(elements.get("arena-entry-overlay").style.display, "flex");
  assert.equal(elements.get("arena-loading-view").style.display, "flex");
  assert.equal(elements.get("arena-start-view").style.display, "none");
  assert.equal(sentMessages.some((m) => m.type === "arena_join"), false);

  // Finish loading all 49 sprite sheets -> flips cleanly to Start button screen!
  for (const img of pendingImageLoads.splice(0)) { if (img.onload) img.onload(); }
  assert.equal(dbg.assetsReady, true);
  assert.equal(dbg.vfxSheetsLoaded, 49);
  assert.equal(loadedImages.length, 49);
  assert.equal(elements.get("arena-loading-view").style.display, "none");
  assert.equal(elements.get("arena-start-view").style.display, "flex");
  assert.equal(sentMessages.some((m) => m.type === "arena_join"), false, "must wait for explicit Start button click");

  // Click Start Play button -> sends arena_join!
  elements.get("arena-start-play-btn").dispatch("click");
  assert.equal(sentMessages.some((m) => m.type === "arena_join"), true);

  sandbox.window.handleArenaMessage({
    type: "arena_joined_ack",
    payload: { roomId: "arena_lobby", selfUserId: "u1", controlToken: "tok" }
  });

  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem",
      roomId: "arena_lobby",
      status: "running",
      round: 1,
      mapId: "sky_island",
      mapName: "天空浮岛",
      seq: 1,
      serverNowMs: 1000,
      timeLeftMs: 179000,
      players: [
        {
          userId: "u1", username: "小明", isBot: false, paletteIdx: 0, color: "#f97316", hat: "cowboy",
          x: 420, y: 508, w: 28, h: 42, vx: 0, vy: 0, kvx: 0, facing: 1, grounded: true, airJumpsLeft: 1,
          lives: 5, maxLives: 5, eliminated: false, alive: true, koCount: 0, deaths: 0,
          weaponId: "sniper", ammo: 5, maxAmmo: 5, grenades: 3, forcePosSeq: 1, knockSeq: 0
        },
        {
          userId: "bot_cowboy", username: "方块牛仔", isBot: true, paletteIdx: 1, color: "#38bdf8", hat: "afro",
          x: 700, y: 508, w: 28, h: 42, vx: 0, vy: 0, kvx: 500, facing: -1, grounded: false, airJumpsLeft: 1,
          lives: 4, maxLives: 5, eliminated: false, alive: true, koCount: 1, deaths: 1,
          weaponId: "rocket", ammo: 4, maxAmmo: 4, grenades: 2, forcePosSeq: 1, knockSeq: 1
        }
      ],
      bullets: [{ id: "b1", ownerId: "u1", weaponId: "laser", kind: "bullet", x: 500, y: 525, vx: 1200, vy: 0 }],
      projectiles: [
        { id: "p1", ownerId: "bot_cowboy", kind: "rocket", weaponId: "rocket", x: 640, y: 525, vx: -700, vy: 0 },
        { id: "p2", ownerId: "u1", kind: "sawdisc", weaponId: "sawgun", x: 760, y: 420, vx: 900, vy: 0 },
        { id: "p3", ownerId: "u1", kind: "frost", weaponId: "frostgun", x: 820, y: 440, vx: 1100, vy: 0 },
        { id: "p4", ownerId: "u1", kind: "blackhole", weaponId: "blackhole", x: 960, y: 460, vx: 340, vy: 0 },
        { id: "p5", ownerId: "u1", kind: "fireball", weaponId: "meteor", x: 520, y: 380, vx: 780, vy: -120 },
        { id: "p6", ownerId: "u1", kind: "arcane", weaponId: "arcane", x: 680, y: 360, vx: 700, vy: 60 }
      ],
      crates: [{ id: "c1", crateKind: "weapon", itemId: "blackhole", x: 640, targetY: 358, ageMs: 900, fallMs: 730, expiresInMs: 20000 }],
      barrels: [{ id: "br1", x: 800, y: 690, hp: 35, maxHp: 35 }],
      brokenPlats: ["sky_mid_l"],
      damagedPlats: [["sky_mid_r", 40]],
      events: [
        { id: 1, kind: "shot", ownerId: "bot_cowboy", weaponId: "sniper", x: 680, y: 525, dir: -1, endX: 40 },
        { id: 2, kind: "hit", targetId: "bot_cowboy", ownerId: "u1", weaponId: "sniper", hitKind: "crit", x: 710, y: 525, dir: 1, heavy: true, mega: true, shielded: false },
        { id: 3, kind: "blast", kindTag: "nuke", x: 640, y: 400, radius: 215 },
        { id: 4, kind: "ko", victimId: "bot_cowboy", victimName: "方块牛仔", killerId: "u1", killerName: "小明", edge: "right", x: 1590, y: 420, livesLeft: 0, eliminated: true },
        { id: 5, kind: "respawn", userId: "bot_cowboy", x: 800, y: 300 },
        { id: 6, kind: "crate_pickup", userId: "u1", username: "小明", crateKind: "weapon", itemId: "shotgun", label: "双管霰弹枪", x: 640, y: 358 },
        { id: 7, kind: "doublejump", userId: "bot_cowboy", x: 700, y: 540 },
        { id: 8, kind: "shot", ownerId: "bot_cowboy", weaponId: "flamer", x: 680, y: 525, dir: -1 },
        { id: 9, kind: "hit", targetId: "u1", ownerId: "bot_cowboy", weaponId: "laser", hitKind: "zap", x: 430, y: 525, dir: -1, heavy: false, shielded: false },
        { id: 10, kind: "hit", targetId: "u1", ownerId: "bot_cowboy", weaponId: "pistol", hitKind: "normal", x: 430, y: 525, dir: -1, heavy: false, shielded: false },
        { id: 11, kind: "body_slam", x: 600, y: 500, dir: 1 },
        { id: 12, kind: "wall_slam", userId: "bot_cowboy", x: 700, y: 690, dir: 1, impact: 600 },
        { id: 13, kind: "plat_break", platId: "sky_mid_l", material: "wood", x: 380, y: 508, w: 220 },
        { id: 14, kind: "blast", kindTag: "barrel", x: 800, y: 680, radius: 205 },
        { id: 15, kind: "shot", ownerId: "bot_cowboy", weaponId: "railgun", x: 680, y: 525, dir: -1, endX: 120 },
        { id: 16, kind: "chain_arc", x1: 680, y1: 525, x2: 520, y2: 460 },
        { id: 17, kind: "blast", kindTag: "frost", x: 820, y: 440, radius: 132 },
        { id: 18, kind: "blast", kindTag: "thunder", x: 520, y: 460, radius: 155 },
        { id: 19, kind: "blast", kindTag: "void", x: 960, y: 460, radius: 248 },
        { id: 20, kind: "blast", kindTag: "arcane", x: 680, y: 360, radius: 112 },
        { id: 21, kind: "traps_activate", mapId: "sky_island", points: [{ x: 800, y: 420, kind: "unlock" }, { x: 400, y: 500, kind: "emp" }] },
        { id: 22, kind: "ko", victimId: "bot_ninja", victimName: "暗影忍者", killerId: "u1", killerName: "小明", edge: "bottom", x: 800, y: 894, livesLeft: 0, eliminated: true, streak: 2, finalKo: true }
      ],
      leaderboard: [],
      killFeed: []
    }
  });

  for (const expected of [
    "beam_sniper", "beam_lightning", "hit_spark", "hit_knockback", "hit_crit", "hit_zap", "hit_pow",
    "flamer_inferno", "wall_slam", "shatter_wood", "blast_barrel",
    "blast_frost", "blast_thunder", "blast_void", "blast_arcane",
    "trap_unlock", "trap_emp",
    "blast_nuke", "ko_beam", "respawn_beam", "loot_flash", "move_doublejump"
  ]) {
    assert.ok(dbg.vfxKeys.includes(expected), `expected VFX ${expected}, got ${dbg.vfxKeys.join(",")}`);
  }
  assert.equal(dbg.slowMoActive, true, "finalKo event must trigger slow-motion window");

  // Mouse pointermove updates 360° aimAngle accurately
  canvasEl.dispatch("pointermove", { pointerType: "mouse", clientX: 640, clientY: 680 });
  assert.ok(dbg.aimAngle > 0.3 && dbg.aimAngle < 2.8, `downward mouse move must aim downward, got ${dbg.aimAngle}`);

  // Advance animation frames past slow-mo + hitstop + longest effect duration -> clean up to 0
  nowCounter = 1060;
  rafCallback(nowCounter);
  assert.ok(canvasCtx.calls.length > 0);
  for (let i = 0; i < 160; i++) {
    nowCounter += 33;
    rafCallback(nowCounter);
  }
  assert.equal(dbg.vfxCount, 0);

  // Round intro spotlight phase renders cleanly & round_fight triggers FIGHT! banner
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem", roomId: "arena_lobby", status: "running", matchNumber: 1, round: 1, totalRounds: 5,
      mapId: "sky_island", mapName: "巨锤浮岛", seq: 10, serverNowMs: nowCounter,
      introRemainingMs: 1200, introTotalMs: 1800, roundElapsedMs: 0, timeLeftMs: 75000,
      players: [
        { userId: "u1", username: "小明", hat: "cowboy", paletteIdx: 0, color: "#f97316", x: 285, y: 652, w: 32, h: 48, facing: 1, aimAngle: -0.4, grounded: true, lives: 1, maxLives: 1, eliminated: false, alive: true, forcePosSeq: 5, knockSeq: 0 }
      ],
      bullets: [], projectiles: [], crates: [], barrels: [], events: [], leaderboard: [], killFeed: []
    }
  });
  nowCounter += 33;
  rafCallback(nowCounter);
  assert.equal(dbg.introActive, true, "client must expose introActive while introRemainingMs > 0");
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem", roomId: "arena_lobby", status: "running", matchNumber: 1, round: 1, totalRounds: 5,
      mapId: "sky_island", mapName: "巨锤浮岛", seq: 11, serverNowMs: nowCounter,
      introRemainingMs: 0, introTotalMs: 1800, roundElapsedMs: 33, timeLeftMs: 74967,
      players: [
        { userId: "u1", username: "小明", hat: "cowboy", paletteIdx: 0, color: "#f97316", x: 285, y: 652, w: 32, h: 48, facing: 1, aimAngle: -0.4, grounded: true, lives: 1, maxLives: 1, eliminated: false, alive: true, forcePosSeq: 5, knockSeq: 0 }
      ],
      bullets: [], projectiles: [], crates: [], barrels: [],
      events: [{ id: 500, kind: "round_fight", round: 1, mapId: "sky_island" }],
      leaderboard: [], killFeed: []
    }
  });
  nowCounter += 33;
  rafCallback(nowCounter);
  assert.equal(dbg.introActive, false);
  assert.equal(dbg.fightBannerActive, true, "round_fight event must trigger FIGHT!! banner");

  // Eliminated player enters spectator mode without respawn modal blocking view
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem", roomId: "arena_lobby", status: "running", matchNumber: 1, round: 2, totalRounds: 5,
      mapId: "sky_island", mapName: "天空浮岛", seq: 2, serverNowMs: 5000, timeLeftMs: 60000,
      players: [
        { userId: "u1", username: "小明", hat: "cowboy", paletteIdx: 0, color: "#f97316", x: 420, y: 508, w: 28, h: 42, lives: 0, maxLives: 3, eliminated: true, waitingNextRound: false, alive: false, matchPoints: 3, roundWins: 1, totalKo: 2, forcePosSeq: 2, knockSeq: 0 },
        { userId: "u2", username: "小红", hat: "crown", paletteIdx: 1, color: "#38bdf8", x: 700, y: 508, w: 28, h: 42, lives: 2, maxLives: 3, eliminated: false, waitingNextRound: false, alive: true, matchPoints: 5, roundWins: 1, totalKo: 3, forcePosSeq: 2, knockSeq: 0 }
      ],
      bullets: [], projectiles: [], crates: [], events: [], leaderboard: [], killFeed: []
    }
  });
  assert.equal(elements.get("arena-spectator-banner").style.display, "inline-flex");
  assert.equal(elements.get("arena-respawn-overlay").style.display, "none");

  // Round 5 match_end renders MVP Hero & Awards podium cleanly
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem", roomId: "arena_lobby", status: "match_end", matchNumber: 1, round: 5, totalRounds: 5,
      mapId: "mech_factory", mapName: "机械跳台", seq: 3, serverNowMs: 6000, restartInMs: 9000,
      players: [], bullets: [], projectiles: [], crates: [],
      events: [{ id: 99, kind: "match_mvp", winnerName: "小红" }],
      mvp: { userId: "u2", username: "小红", hat: "crown", matchPoints: 16, roundWins: 3, totalKo: 7 },
      matchAwards: [{ badge: "👑 全场 MVP", username: "小红", detail: "16 积分 · 3 胜场" }],
      leaderboard: [{ userId: "u2", username: "小红", hat: "crown", matchPoints: 16, roundWins: 3, totalKo: 7 }],
      killFeed: []
    }
  });
  assert.equal(elements.get("arena-round-overlay").style.display, "flex");
  assert.equal(elements.get("arena-mvp-hero").style.display, "flex");
  // Round-end transitions use smooth canvas pixel-art wipe instead of blocking modal!
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem", roomId: "arena_lobby", status: "round_end", matchNumber: 1, round: 1, totalRounds: 5,
      mapId: "sky_island", mapName: "巨锤浮岛", nextMapId: "frost_peak", nextMapName: "冰锯绝壁", nextMapBadge: "❄️ 冰锯绝壁",
      seq: 30, serverNowMs: 8000, restartInMs: 650,
      players: [], bullets: [], projectiles: [], crates: [], events: [], leaderboard: [], killFeed: [],
      winner: { userId: "u2", username: "小红", hat: "crown" }
    }
  });
  nowCounter += 33;
  rafCallback(nowCounter);
  assert.equal(elements.get("arena-round-overlay").style.display, "none", "round_end must NOT show blocking modal");
  assert.equal(dbg.transitionActive, true, "round_end <920ms must launch pixel-art curtain transition");

  // Rapid SMG shots from the same shooter replace the muzzle slot instead of stacking floating flames!
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      mode: "gun_mayhem", roomId: "arena_lobby", status: "running", matchNumber: 1, round: 2, totalRounds: 5,
      mapId: "frost_peak", mapName: "冰锯绝壁", seq: 31, serverNowMs: 9000, timeLeftMs: 74000, roundElapsedMs: 200,
      players: [
        { userId: "u2", username: "小红", hat: "crown", paletteIdx: 1, color: "#38bdf8", x: 500, y: 508, w: 32, h: 48, facing: 1, lives: 1, maxLives: 1, eliminated: false, alive: true, forcePosSeq: 2, knockSeq: 0 }
      ],
      bullets: [], projectiles: [], crates: [],
      events: [
        { id: 201, kind: "shot", ownerId: "u2", weaponId: "smg", x: 530, y: 528, dir: 1 },
        { id: 202, kind: "shot", ownerId: "u2", weaponId: "smg", x: 530, y: 528, dir: 1 },
        { id: 203, kind: "shot", ownerId: "u2", weaponId: "smg", x: 530, y: 528, dir: 1 }
      ],
      leaderboard: [], killFeed: []
    }
  });
  assert.equal(dbg.transitionInfo?.mode, "opening", "new round running must smoothly open the pixel curtain");
  assert.equal(dbg.vfxKeys.filter((k) => k === "muzzle_smg").length, 1, "rapid SMG shots must share 1 attached muzzle slot");
  // Advance 150ms -> SMG muzzle flash is completely gone!
  for (let i = 0; i < 6; i++) { nowCounter += 30; rafCallback(nowCounter); }
  assert.equal(dbg.vfxKeys.filter((k) => k === "muzzle_smg").length, 0, "SMG muzzle flash must disappear immediately after firing stops");
});

test("Gun Mayhem v11 dual-engine map asset library (10 AI pixel BGs + 10 thumbs + 6 pixelfx animated props + 12 platform styles) is complete and valid on disk", () => {
  const aiBgs = Shared.MAP_BACKGROUNDS.filter((b) => b.file);
  assert.equal(aiBgs.length, 10, "must expose 10 AI pixel-art 16:9 backgrounds");
  assert.equal(Shared.MAP_BACKGROUNDS.length, 15, "10 AI backgrounds + 5 procedural themes");
  assert.equal(Shared.PLATFORM_STYLES.length, 12, "must expose 12 modular platform material styles");
  assert.equal(Shared.MAP_TEMPLATES.length, 4, "must expose 4 starter templates incl. trap park");
  assert.equal(Shared.CUSTOM_MAP_LIMITS.maxContraptions, 24, "students must be allowed up to 24 traps/contraptions");
  assert.equal(Shared.CUSTOM_MAP_LIMITS.maxPlatforms, 40, "students must be allowed up to 40 platforms");

  for (const bg of aiBgs) {
    const fullPath = path.join(ROOT, "public", bg.file);
    const thumbPath = path.join(ROOT, "public", bg.thumb);
    assert.ok(fs.existsSync(fullPath), `missing full BG ${bg.file}`);
    assert.ok(fs.existsSync(thumbPath), `missing thumb BG ${bg.thumb}`);
    const fBuf = fs.readFileSync(fullPath);
    const tBuf = fs.readFileSync(thumbPath);
    assert.equal(fBuf[0], 0xff, `invalid JPEG header ${bg.file}`);
    assert.equal(fBuf[1], 0xd8, `invalid JPEG header ${bg.file}`);
    assert.equal(tBuf[0], 0xff, `invalid JPEG thumb header ${bg.thumb}`);
    assert.equal(tBuf[1], 0xd8, `invalid JPEG thumb header ${bg.thumb}`);
    assert.ok(fBuf.length > 15000 && fBuf.length < 250000, `BG ${bg.id} size unexpected: ${fBuf.length}`);
  }

  const propManifestPath = path.join(ROOT, "public", "assets", "gm-maps", "props", "manifest.json");
  assert.ok(fs.existsSync(propManifestPath), "missing gm-maps/props/manifest.json");
  const propManifest = JSON.parse(fs.readFileSync(propManifestPath, "utf8"));
  const propKeys = Object.keys(Shared.MAP_PROP_DEFS);
  assert.equal(propKeys.length, 6, "must define 6 animated pixelfx map props");
  for (const pk of propKeys) {
    const def = Shared.MAP_PROP_DEFS[pk];
    assert.ok(propManifest.props[pk], `props manifest missing ${pk}`);
    const pngPath = path.join(ROOT, "public", def.file);
    assert.ok(fs.existsSync(pngPath), `missing prop sheet ${def.file}`);
    const buf = fs.readFileSync(pngPath);
    assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG header ${def.file}`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.deepEqual([width, height], propManifest.props[pk].sheetSize, `prop PNG size mismatch for ${pk}`);
    assert.equal(width, def.columns * def.frameSize[0]);
    assert.equal(height, Math.ceil(def.frames / def.columns) * def.frameSize[1]);
    assert.ok(width <= 2048 && height <= 2048, `prop sheet exceeds 2048px GPU cap: ${pk}`);
  }
});

test("Gun Mayhem v11 sanitizeCustomMap, buildAiMapPrompt, updraft lift, and paired portal warp physics", () => {
  // Reject 0-platform map
  const emptyRes = Shared.sanitizeCustomMap({ name: "空地图", platforms: [] });
  assert.equal(emptyRes.ok, false);
  assert.ok(emptyRes.errors.length >= 1);

  // Valid custom map gets sanitized, clamped, and auto-filled with spawns & crate anchors
  const built = Shared.sanitizeCustomMap({
    name: "  星际乱斗测试图  ",
    bgId: "bg_space_station",
    platforms: [
      { id: "p1", x: 180, y: 700, w: 460, h: 24, style: "space", destructible: false },
      { id: "p2", x: 960, y: 700, w: 460, h: 24, style: "candy", destructible: true, maxHp: 80 }
    ],
    portals: [
      { id: "pt_a", x: 300, y: 696 },
      { id: "pt_b", x: 1200, y: 696 }
    ],
    updrafts: [
      { id: "up_1", x: 800, y: 780, w: 100, h: 320, power: 1850 }
    ],
    props: [
      { id: "pr_1", propId: "prop_hologram", x: 400, y: 700, scale: 1.1 }
    ]
  }, { forceId: "custom_test_1" });
  assert.equal(built.ok, true);
  assert.equal(built.map.id, "custom_test_1");
  assert.equal(built.map.bgFile, "assets/gm-maps/bg/bg_space_station.jpg");
  assert.ok(built.map.spawns.length >= 4, "must auto-fill >=4 spawn points");
  assert.ok(built.map.crateAnchors.length >= 2, "must auto-fill >=2 crate anchors");
  assert.equal(built.map.portals.length, 2);
  assert.equal(built.map.updrafts.length, 1);

  // AI prompt contains key theme IDs and JSON schema instructions
  const promptText = Shared.buildAiMapPrompt();
  assert.match(promptText, /bg_space_station/);
  assert.match(promptText, /bg_sakura_pagoda/);
  assert.match(promptText, /portals/);
  assert.match(promptText, /updrafts/);

  // Updraft lifts fighter upward & refreshes air jump
  const f = {
    x: 784, y: 620, vx: 0, vy: 120, kvx: 0, facing: 1,
    grounded: false, onIce: false, coyoteMs: 0, jumpBufferMs: 0, dropThroughMs: 0, portalCdMs: 0,
    airJumpsLeft: 0, prevJumpHeld: false, prevDownHeld: false, bounceImmune: false, stunMs: 0
  };
  const evUp = Shared.stepFighterPhysics(f, { left: false, right: false, down: false, jump: false }, built.map, 1 / 30);
  assert.equal(evUp.inUpdraft, true, "fighter inside updraft column must register inUpdraft");
  assert.ok(f.vy < 120, "updraft must accelerate fighter upward");
  assert.equal(f.airJumpsLeft, 1, "updraft must refresh air jump");

  // Portal warps fighter from portal 0 -> portal 1 and sets cooldown preventing instant bounce-back
  f.x = 300 - Shared.PHYSICS.playerW / 2;
  f.y = 696 - 44 - Shared.PHYSICS.playerH / 2;
  f.portalCdMs = 0;
  const evWarp = Shared.stepFighterPhysics(f, { left: false, right: false, down: false, jump: false }, built.map, 1 / 60);
  assert.ok(evWarp.teleported, "touching portal A must warp fighter to portal B");
  assert.ok(Math.abs((f.x + Shared.PHYSICS.playerW / 2) - 1200) < 40, "fighter must emerge near portal B");
  assert.ok(f.portalCdMs >= 900, "portal cooldown must prevent immediate loop-back");
  const evNoRewarp = Shared.stepFighterPhysics(f, { left: false, right: false, down: false, jump: false }, built.map, 1 / 60);
  assert.equal(evNoRewarp.teleported, null, "fighter on portal cooldown must not immediately re-warp");
});

test("Gun Mayhem v11 gm_map_store CRUD, 6-map student quota, likes, teacher feature/delete, persistence, and server custom map multiplayer support", () => {
  const os = require("node:os");
  const { createGmMapStore, MAX_MAPS_PER_STUDENT } = require(path.join(ROOT, "gm_map_store.js"));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gm-store-test-"));
  try {
    const store = createGmMapStore({ dataDir: tmpDir });
    store.loadInitialState();

    const stuA = { userId: "stu_a", username: "同学A" };
    const stuB = { userId: "stu_b", username: "同学B" };
    const sampleMap = Shared.MAP_TEMPLATES[0].map;

    // Student A publishes 6 maps -> 7th blocked by quota
    const createdIds = [];
    for (let i = 0; i < MAX_MAPS_PER_STUDENT; i++) {
      const r = store.saveMap(stuA, { ...sampleMap, name: `星港图${i + 1}` });
      assert.equal(r.ok, true);
      createdIds.push(r.map.id);
    }
    const over = store.saveMap(stuA, { ...sampleMap, name: "超限图" });
    assert.equal(over.ok, false);
    assert.equal(over.code, "MAP_LIMIT_REACHED");

    // Student B cannot overwrite or delete Student A's map
    const hijack = store.saveMap(stuB, { id: createdIds[0], ...sampleMap, name: "篡改" });
    assert.equal(hijack.ok, false);
    assert.equal(hijack.code, "FORBIDDEN");
    const badDel = store.deleteMap(createdIds[0], { userId: "stu_b", isAdmin: false });
    assert.equal(badDel.ok, false);
    assert.equal(badDel.code, "FORBIDDEN");

    // Like & Teacher feature sorts map to the very top
    const liked = store.toggleLike(createdIds[2], "stu_b");
    assert.equal(liked.ok, true);
    assert.equal(liked.liked, true);
    assert.equal(liked.likes, 1);
    const feat = store.toggleFeature(createdIds[4], "teacher");
    assert.equal(feat.ok, true);
    assert.equal(feat.featured, true);

    const listed = store.listMaps("stu_b");
    assert.equal(listed[0].id, createdIds[4], "teacher-featured map must sort first");
    assert.equal(listed[1].id, createdIds[2], "most-liked map must sort second");

    // Persistence across fresh store instance
    store.flushSync();
    const store2 = createGmMapStore({ dataDir: tmpDir });
    store2.loadInitialState();
    assert.equal(store2.listMaps().length, MAX_MAPS_PER_STUDENT);
    assert.equal(store2.getMapData(createdIds[4]).name, "星港图5");

    // Gun Mayhem server selects custom map, embeds customMap in snapshot, and increments playCount
    const wsMap = new Map();
    const sent = [];
    const makeSock = (u) => {
      const s = { readyState: 1, bufferedAmount: 0, send(d, cb) { sent.push(JSON.parse(d)); if (cb) cb(); }, terminate() {} };
      wsMap.set(s, u);
      return s;
    };
    const engine = createGunMayhemEngine({
      safeSend(ws, obj) { sent.push(typeof obj === "string" ? JSON.parse(obj) : obj); },
      getSocketUser(ws) { return wsMap.get(ws); },
      getGameConfig() { return { arenaEnabled: true }; },
      getCustomMap(id) { return store2.getMapData(id); },
      onCustomMapPlay(id) { store2.recordPlay(id); }
    });
    const ws1 = makeSock(stuA);
    engine.handleMessage(ws1, { type: "arena_join", payload: { roomId: "arena_lobby", mapId: createdIds[4] } });
    const room = engine.getOrCreateRoom("arena_lobby");
    assert.equal(room.mapId, createdIds[4], "arena_join with custom mapId must load that custom map");
    const snap = engine._test.buildSnapshot(room, { includeLeaderboard: true, includeKillFeed: true });
    assert.equal(snap.payload.mapId, createdIds[4]);
    assert.ok(snap.payload.customMap && snap.payload.customMap.id === createdIds[4], "snapshot must embed customMap payload");
    assert.equal(store2.listMaps().find((m) => m.id === createdIds[4]).playCount, 1);

    // Teacher admin can delete any student map
    const adminDel = store2.deleteMap(createdIds[0], { userId: "admin_1", isAdmin: true });
    assert.equal(adminDel.ok, true);
    engine.shutdownAllRooms();
    store2.flushSync();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Gun Mayhem v12 expanded traps (spikes, bumper, tesla_coil, flame_vent) stay dormant <10s, support up to 24 traps, and trigger knockback/zap/burn after 10s", () => {
  const trapPark = Shared.MAP_TEMPLATES.find((t) => t.id === "tpl_trap_park");
  assert.ok(trapPark, "must include tpl_trap_park starter template");
  const clean = Shared.sanitizeCustomMap(trapPark.map, { forceId: "custom_trap_park" });
  assert.equal(clean.ok, true);
  assert.ok(clean.map.contraptions.length >= 8);

  // Verify up to 24 traps are accepted by sanitizeCustomMap
  const twentyTraps = Array.from({ length: 20 }, (_, i) => ({
    id: `sp_${i}`, type: "spikes", x: 100 + (i % 10) * 130, y: 680 - Math.floor(i / 10) * 180, w: 100
  }));
  const manyRes = Shared.sanitizeCustomMap({
    name: "二十陷阱阵",
    platforms: [{ id: "p1", x: 120, y: 700, w: 1360, h: 24, style: "hazard" }],
    contraptions: twentyTraps
  }, { forceId: "custom_many_traps" });
  assert.equal(manyRes.ok, true);
  assert.equal(manyRes.map.contraptions.length, 20, "must preserve 20 traps without capping at 8");

  // Dormant at 4s, active at 13.1s (covers spikes, bumper, tesla_coil active pulse, flame_vent active jet!)
  const ctEarly = Shared.computeMapContraptions(clean.map, 4000, false);
  assert.equal(ctEarly.trapsActive, false);
  assert.equal(ctEarly.spikes.every((s) => !s.active), true);
  assert.equal(ctEarly.bumpers.every((b) => !b.active), true);

  const ctLate = Shared.computeMapContraptions(clean.map, 12800, false);
  assert.equal(ctLate.trapsActive, true);
  assert.equal(ctLate.spikes.length, 2);
  assert.equal(ctLate.bumpers.length, 2);
  assert.equal(ctLate.teslaCoils.length, 1);
  assert.equal(ctLate.flameVents.length, 2);
  assert.equal(ctLate.spikes[0].active, true);
  assert.equal(ctLate.bumpers[0].active, true);

  // Authoritative server collision checks for spikes, bumper, tesla_coil, and flame_vent
  const wsMap = new Map();
  const makeSock = (u) => {
    const s = { readyState: 1, bufferedAmount: 0, send(d, cb) { if (cb) cb(); }, terminate() {} };
    wsMap.set(s, u);
    return s;
  };
  const engine = createGunMayhemEngine({
    safeSend() {},
    getSocketUser(ws) { return wsMap.get(ws); },
    getGameConfig() { return { arenaEnabled: true }; },
    getCustomMap(id) { return id === "custom_trap_park" ? clean.map : null; }
  });
  const s1 = makeSock({ userId: "t1", username: "陷阱测试员" });
  engine.handleMessage(s1, { type: "arena_join", payload: { roomId: "arena_lobby", mapId: "custom_trap_park" } });
  const room = engine.getOrCreateRoom("arena_lobby");
  const p = room.players.get("t1");
  p.spawnShieldUntil = 0;

  // Hit spikes -> strong upward launch
  const sp0 = ctLate.spikes[0];
  p.x = sp0.x + 20; p.y = sp0.y - p.h + 10; p.kvx = 0; p.vy = 0;
  engine._test.updateContraptions(room, ctLate);
  assert.ok(p.vy < -500, `spikes must launch fighter skyward, got vy=${p.vy}`);
  assert.ok(room.events.some((ev) => ev.kind === "hazard_hit" && ev.hazardType === "spikes"));

  // Hit bumper -> radial pinball blast
  const bm0 = ctLate.bumpers[0];
  p.x = bm0.x + 12; p.y = bm0.y - p.h / 2; p.kvx = 0; p.vy = 0;
  engine._test.updateContraptions(room, ctLate);
  assert.ok(Math.abs(p.kvx) > 700, `bumper must pinball-blast fighter, got kvx=${p.kvx}`);
  assert.ok(room.events.some((ev) => ev.kind === "hazard_hit" && ev.hazardType === "bumper"));

  // Hit active Tesla coil -> zapUntil + knockback
  const ctTesla = { ...ctLate, teslaCoils: [{ ...ctLate.teslaCoils[0], active: true }] };
  p.x = ctTesla.teslaCoils[0].x + 30; p.y = ctTesla.teslaCoils[0].y - 34; p.kvx = 0; p.zapUntil = 0;
  engine._test.updateContraptions(room, ctTesla);
  assert.ok(p.zapUntil > room.logicalNowMs, "active tesla_coil must apply zap paralysis");
  assert.ok(room.events.some((ev) => ev.kind === "hazard_hit" && ev.hazardType === "tesla"));

  // Hit active Flame vent -> burnUntil + directional knockback
  const ctFlame = { ...ctLate, flameVents: [{ ...ctLate.flameVents[0], active: true, curLen: 200, dir: "right" }] };
  p.x = ctFlame.flameVents[0].x + 80; p.y = ctFlame.flameVents[0].y - p.h / 2; p.kvx = 0; p.burnUntil = 0;
  engine._test.updateContraptions(room, ctFlame);
  assert.ok(p.burnUntil > room.logicalNowMs, "active flame_vent must ignite victim");
  assert.ok(p.kvx > 700, "rightward flame_vent must push fighter right");
  assert.ok(room.events.some((ev) => ev.kind === "hazard_hit" && ev.hazardType === "flame_vent"));

  engine.shutdownAllRooms();
});

test("Gun Mayhem v14 Smash % knockback scaling, dynamic MVP crown handoff, legacy 1600x900 custom map auto-upgrade, and zero trap text prompts", () => {
  // 1. Verify NO trap text prompts remain in arena.js
  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  assert.doesNotMatch(arenaSrc, /大型机关锁定中|大型机关即将全开|大型机关全开|喷发预警|蓄压充能/);
  assert.match(arenaSrc, /function drawMvpCrown\(/);
  assert.match(arenaSrc, /function drawRoundWinnerSpotlight\(/);
  assert.match(arenaSrc, /function drawSmashPctDock\(/);

  // 2. Legacy 1600x900 saved custom map (isCustom:true without coordW) auto-scales 1.2x to 1920x1080!
  const legacyRes = Shared.sanitizeCustomMap({
    name: "旧版1600图",
    isCustom: true,
    platforms: [{ id: "lp1", x: 200, y: 700, w: 500, h: 24, style: "space" }],
    spawns: [{ x: 300, y: 600 }]
  }, { forceId: "custom_legacy_1" });
  assert.equal(legacyRes.ok, true);
  assert.equal(legacyRes.map.coordW, 1920);
  assert.equal(legacyRes.map.coordH, 1080);
  assert.equal(legacyRes.map.platforms[0].x, 240, "legacy x=200 must auto-scale 1.2x to 240");
  assert.equal(legacyRes.map.platforms[0].y, 840, "legacy y=700 must auto-scale 1.2x to 840");
  assert.equal(legacyRes.map.platforms[0].w, 600, "legacy w=500 must auto-scale 1.2x to 600");

  // 3. Server Smash % scaling & dynamic MVP crown leader handoff
  const wsMap = new Map();
  const makeSock = (u) => {
    const s = { readyState: 1, bufferedAmount: 0, send(d, cb) { if (cb) cb(); }, terminate() {} };
    wsMap.set(s, u);
    return s;
  };
  const engine = createGunMayhemEngine({
    safeSend() {},
    getSocketUser(ws) { return wsMap.get(ws); },
    getGameConfig() { return { arenaEnabled: true }; }
  });
  const s1 = makeSock({ userId: "p1", username: "甲同学" });
  const s2 = makeSock({ userId: "p2", username: "乙同学" });
  engine.handleMessage(s1, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "cowboy" } });
  engine.handleMessage(s2, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "ninja" } });
  const room = engine.getOrCreateRoom("arena_lobby");
  room.botsEnabled = false;
  engine._test.syncBots(room);

  // At 0 points / 0 kills -> no MVP crown yet
  const snap0 = engine._test.buildSnapshot(room, { includeLeaderboard: true });
  assert.equal(snap0.payload.currentMvpId, "", "no MVP crown at 0-0-0 start");

  const p1 = room.players.get("p1");
  const p2 = room.players.get("p2");
  p1.spawnShieldUntil = 0;
  p2.spawnShieldUntil = 0;
  p2.damagePct = 0;
  p2.kvx = 0;

  // Pistol hit at 0% -> adds damagePct (+12%) & strong knockback
  engine._test.applyKnockback(room, p2, p1, Shared.WEAPONS.pistol.knockX, Shared.WEAPONS.pistol.knockY, "pistol", p2.x, p2.y);
  const lowPctKvx = p2.kvx;
  assert.equal(p2.damagePct, Shared.WEAPONS.pistol.damagePct);
  assert.ok(lowPctKvx > 550, `buffed pistol knockback at low % must be punchy, got ${lowPctKvx}`);

  // Same pistol hit at 140% -> dramatically larger Smash knockback!
  p2.damagePct = 140;
  p2.kvx = 0;
  engine._test.applyKnockback(room, p2, p1, Shared.WEAPONS.pistol.knockX, Shared.WEAPONS.pistol.knockY, "pistol", p2.x, p2.y);
  const highPctKvx = p2.kvx;
  assert.ok(highPctKvx > lowPctKvx * 2.0, `high-% Smash knockback (${highPctKvx}) must far exceed low-% knockback (${lowPctKvx})`);

  // p1 wins Round 1 -> p1 gets currentMvpId crown AND roundWinner includes avatar portrait metadata
  p2.lastHitBy = "p1";
  p2.lastHitAt = room.logicalNowMs;
  engine._test.handleOutOfBoundsKO(room, p2, { edge: "right", x: 2080, y: 500 });
  const snapR1 = engine._test.buildSnapshot(room, { includeLeaderboard: true });
  assert.equal(snapR1.payload.currentMvpId, "p1", "p1 must wear the MVP crown after taking the lead");
  assert.equal(snapR1.payload.winner.userId, "p1");
  assert.ok(snapR1.payload.winner.weaponId, "roundWinner must include weaponId for enlarged victory avatar");
  assert.equal(snapR1.payload.players.find((x) => x.userId === "p1").isMvp, true);
  assert.equal(snapR1.payload.players.find((x) => x.userId === "p2").isMvp, false);

  // p2 surges ahead in points -> MVP crown dynamically transfers to p2!
  p2.matchPoints = p1.matchPoints + 5;
  p2.roundWins = 2;
  const snapR2 = engine._test.buildSnapshot(room, { includeLeaderboard: true });
  assert.equal(snapR2.payload.currentMvpId, "p2", "MVP crown must dynamically switch when another player takes the lead");
  assert.equal(snapR2.payload.players.find((x) => x.userId === "p2").isMvp, true);
  assert.equal(snapR2.payload.players.find((x) => x.userId === "p1").isMvp, false);

  engine.shutdownAllRooms();
});

test("Gun Mayhem v15 lowered bullet speed, enlarged physical/visual bullet volume, and WebAudio compressor + 17-weapon SFX", () => {
  // 1. Verify lowered readable projectile travel speeds + enlarged collision/visual sizing
  assert.ok(Shared.WEAPONS.pistol.speed <= 900 && Shared.WEAPONS.pistol.speed >= 700, `pistol speed=${Shared.WEAPONS.pistol.speed}`);
  assert.ok(Shared.WEAPONS.smg.speed <= 950, `smg speed=${Shared.WEAPONS.smg.speed}`);
  assert.ok(Shared.WEAPONS.shotgun.speed <= 850, `shotgun speed=${Shared.WEAPONS.shotgun.speed}`);
  assert.ok(Shared.WEAPONS.minigun.speed <= 980, `minigun speed=${Shared.WEAPONS.minigun.speed}`);
  assert.ok(Shared.WEAPONS.laser.speed <= 1150, `laser speed=${Shared.WEAPONS.laser.speed}`);
  assert.ok(Shared.WEAPONS.rocket.speed <= 700, `rocket speed=${Shared.WEAPONS.rocket.speed}`);
  assert.ok((Shared.WEAPONS.pistol.speed * Shared.WEAPONS.pistol.lifetimeMs) / 1000 >= 1900, "pistol range must cover 1920px arena");
  for (const w of Object.values(Shared.WEAPONS)) {
    assert.ok(w.bulletRadius >= 13, `weapon ${w.id} must have enlarged bulletRadius >= 13`);
    assert.ok(w.visualScale >= 1.1, `weapon ${w.id} must have enlarged visualScale >= 1.1`);
  }

  // 2. Verify enlarged server bullet hitbox hits a fighter 11px above head (previously missed with pad=7) & serializes r
  const wsMap = new Map();
  const makeSock = (u) => {
    const s = { readyState: 1, bufferedAmount: 0, send(d, cb) { if (cb) cb(); }, terminate() {} };
    wsMap.set(s, u);
    return s;
  };
  const engine = createGunMayhemEngine({
    safeSend() {},
    getSocketUser(ws) { return wsMap.get(ws); },
    getGameConfig() { return { arenaEnabled: true }; }
  });
  try {
    const s1 = makeSock({ userId: "a1", username: "射手甲" });
    const s2 = makeSock({ userId: "a2", username: "靶子乙" });
    engine.handleMessage(s1, { type: "arena_join", payload: { roomId: "arena_lobby" } });
    engine.handleMessage(s2, { type: "arena_join", payload: { roomId: "arena_lobby" } });
    const room = engine.getOrCreateRoom("arena_lobby");
    room.botsEnabled = false;
    engine._test.syncBots(room);
    const a1 = room.players.get("a1");
    const a2 = room.players.get("a2");
    a1.spawnShieldUntil = 0;
    a2.spawnShieldUntil = 0;
    a2.x = 700;
    a2.y = 400;
    a2.kvx = 0;
    a2.damagePct = 0;

    // Spawn an enlarged pistol bullet passing 11px above a2's head (within bulletRadius=15!)
    room.bullets.push({
      id: "test_b_big",
      ownerId: "a1",
      weaponId: "pistol",
      kind: "bullet",
      color: "#fde68a",
      x: 685,
      y: a2.y - 11,
      vx: Shared.WEAPONS.pistol.speed,
      vy: 0,
      radius: Shared.WEAPONS.pistol.bulletRadius,
      knockX: Shared.WEAPONS.pistol.knockX,
      knockY: Shared.WEAPONS.pistol.knockY,
      platDmg: 22,
      expiresAt: room.logicalNowMs + 2000
    });
    const snapWithBullet = engine._test.buildSnapshot(room, { includeLeaderboard: false });
    assert.equal(snapWithBullet.payload.bullets[0].r, Shared.WEAPONS.pistol.bulletRadius);
    engine._test.updateBullets(room);
    assert.ok(a2.kvx > 500, `enlarged pistol bullet (r=${Shared.WEAPONS.pistol.bulletRadius}) must hit target 11px off edge, got kvx=${a2.kvx}`);
    assert.equal(a2.damagePct, Shared.WEAPONS.pistol.damagePct);
  } finally {
    engine.shutdownAllRooms();
  }

  // 3. Verify upgraded WebAudio master compressor bus & all 17 weapon shooting SFX execute cleanly
  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  const audioStats = { compressors: 0, filters: 0, oscs: 0, noiseSources: 0, gains: 0 };
  const makeParam = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}
  });
  class MockAudioContext {
    constructor() {
      this.state = "running";
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { connect() {} };
    }
    resume() { return Promise.resolve(); }
    createGain() { audioStats.gains += 1; return { gain: makeParam(), connect() {} }; }
    createDynamicsCompressor() {
      audioStats.compressors += 1;
      return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect() {} };
    }
    createBiquadFilter() {
      audioStats.filters += 1;
      return { type: "lowpass", frequency: makeParam(), Q: makeParam(), connect() {} };
    }
    createOscillator() {
      audioStats.oscs += 1;
      return { type: "sine", frequency: makeParam(), connect() {}, start() {}, stop() {} };
    }
    createBuffer(ch, len, sr) {
      const data = new Float32Array(len);
      return { duration: len / sr, getChannelData() { return data; } };
    }
    createBufferSource() {
      audioStats.noiseSources += 1;
      return { buffer: null, connect() {}, start() {}, stop() {} };
    }
  }

  let sfxNow = 5000;
  const elements = new Map();
  const canvasEl = { ...createStubElement("arena-canvas"), getContext: () => createCanvas2dStub() };
  elements.set("arena-game-stage", createStubElement("arena-game-stage"));
  elements.set("arena-canvas", canvasEl);
  const sandbox = {
    console, Math, Date, Number, String, Boolean, Array, Object, Map, Set, JSON, Float32Array,
    performance: { now: () => sfxNow },
    sessionStorage: { getItem: () => "", setItem() {} },
    localStorage: { getItem: () => "", setItem() {} },
    myIdentity: { userId: "u1", username: "音效测试员" },
    gameConfig: { arenaEnabled: true },
    pendingGameShutdowns: { arena: 0 },
    WebSocket: { OPEN: 1 },
    ws: { readyState: 1, send() {} },
    showToast() {},
    document: {
      activeElement: null, hidden: false, body: createStubElement("body"),
      createTextNode(t) { return { textContent: String(t || "") }; },
      getElementById(id) { if (!elements.has(id)) elements.set(id, createStubElement(id)); return elements.get(id); },
      querySelector() { return createStubElement("q"); },
      querySelectorAll() { return []; },
      createElement(tag) {
        const el = createStubElement(tag);
        if (tag === "canvas") el.getContext = () => createCanvas2dStub();
        return el;
      },
      addEventListener() {}
    },
    window: null
  };
  sandbox.window = {
    GunMayhemShared: Shared,
    AudioContext: MockAudioContext,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    innerWidth: 1280,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 1,
    clearTimeout() {},
    addEventListener() {}
  };
  Object.assign(sandbox, sandbox.window);
  vm.runInNewContext(arenaSrc, sandbox, { filename: "arena.js" });

  for (const wid of Object.keys(Shared.WEAPONS)) {
    sfxNow += 120;
    sandbox.window.__arenaDebug.playShotSfx(wid, true);
    sfxNow += 120;
    sandbox.window.__arenaDebug.playShotSfx(wid, false);
  }
  assert.equal(audioStats.compressors, 1, "SFX engine must initialize a master DynamicsCompressorNode");
  assert.ok(audioStats.oscs >= 30, `expected layered oscillator synthesis across 17 weapons, got ${audioStats.oscs}`);
  assert.ok(audioStats.noiseSources >= 30, `expected layered noise transients across 17 weapons, got ${audioStats.noiseSources}`);
  assert.ok(audioStats.filters >= 30, `expected swept filters across 17 weapons, got ${audioStats.filters}`);
});
