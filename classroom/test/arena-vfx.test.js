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
    fill() {},
    stroke() {},
    fillText() {},
    drawImage(img, ...rest) { calls.push(["drawImage", img?._src || "", rest.length]); },
    createLinearGradient() { return grad; }
  };
}

test("Gun Mayhem 25 optimized pixelfx sheets match manifest, PNG headers, <=2048px GPU cap, and arena.js defs", () => {
  const manifestPath = path.join(ROOT, "public", "assets", "vfx-gm", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.generator, "pixelfx-gun-mayhem-optimized");

  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  assert.match(indexHtml, /src="gun-mayhem-shared\.js\?v=gm1"/);
  assert.match(indexHtml, /src="arena\.js\?v=gm1"/);

  const keys = Object.keys(manifest.effects);
  assert.equal(keys.length, 25);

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

test("Gun Mayhem shared physics supports coyote jump, double jump, drop-through, bounce pads, ice slide, and 4-edge OOB KO", () => {
  assert.equal(Shared.MAP_ORDER.length, 3);
  assert.equal(Object.keys(Shared.WEAPONS).length, 10);
  assert.equal(Shared.HATS.length, 8);

  const sky = Shared.getMap("sky_island");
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

  // Mech factory bounce pad launches high & restores air jump
  const mech = Shared.getMap("mech_factory");
  const pad = mech.bouncePads[0];
  fighter.x = pad.x + 10;
  fighter.y = pad.y - Shared.PHYSICS.playerH + 2;
  fighter.vy = 60;
  fighter.airJumpsLeft = 0;
  const evBounce = Shared.stepFighterPhysics(fighter, { left: false, right: false, down: false, jump: false }, mech, 1 / 60);
  assert.ok(evBounce.bounced);
  assert.ok(fighter.vy < -800);
  assert.equal(fighter.airJumpsLeft, 1);

  // 4-edge OOB detection
  assert.equal(Shared.detectOutOfBounds({ x: 500, y: 850 }).edge, "bottom");
  assert.equal(Shared.detectOutOfBounds({ x: -160, y: 300 }).edge, "left");
  assert.equal(Shared.detectOutOfBounds({ x: 1450, y: 300 }).edge, "right");
  assert.equal(Shared.detectOutOfBounds({ x: 500, y: -220 }).edge, "top");
  assert.equal(Shared.detectOutOfBounds({ x: 500, y: 300 }), null);
});

test("Gun Mayhem server handles solo AI auto-fill, 5-lives KO elimination, shield blocking, map switching, and clientPos anti-teleport", () => {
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

  const ws1 = makeSocket({ userId: "u1", username: "小明" });
  engine.handleMessage(ws1, { type: "arena_join", payload: { roomId: "arena_lobby", hat: "crown" } });

  const room = engine.getOrCreateRoom("arena_lobby");
  assert.equal(room.status, "running");
  // Solo human gets 3 AI bots automatically -> 4 total fighters!
  assert.equal(room.players.size, 4);
  const human = room.players.get("u1");
  assert.equal(human.lives, 5);
  assert.equal(human.hat, "crown");

  // Map switching rotates cleanly & resets round
  engine.handleMessage(ws1, { type: "arena_select_map", payload: { roomId: "arena_lobby", mapId: "frost_peak" } });
  assert.equal(room.mapId, "frost_peak");

  // Knockback blocked by shield charges, then applies when depleted
  human.spawnShieldUntil = 0;
  human.shieldCharges = 1;
  const blocked = engine._test.applyKnockback(room, human, null, 700, -250, "sniper", human.x, human.y);
  assert.equal(blocked, false);
  assert.equal(human.shieldCharges, 0);
  const hit = engine._test.applyKnockback(room, human, null, 700, -250, "sniper", human.x, human.y);
  assert.equal(hit, true);
  assert.ok(human.kvx >= 600);
  assert.equal(human.knockSeq, 1);

  // Anti-teleport rejects huge jump in clientPos and bumps forcePosSeq
  const seqBefore = human.forcePosSeq;
  engine.handleMessage(ws1, {
    type: "arena_input",
    payload: {
      roomId: "arena_lobby",
      controlToken: human.controlToken,
      seq: 1,
      clientPos: { x: human.x + 800, y: human.y, vx: 0, vy: 0, kvx: 0, forcePosSeq: seqBefore, knockAckSeq: 1 }
    }
  });
  engine._test.updateRoom(room);
  assert.equal(human.forcePosSeq, seqBefore + 1, "impossible client teleport must trigger forcePosSeq resync");

  // 5-lives KO elimination
  human.lives = 1;
  engine._test.handleOutOfBoundsKO(room, human, { edge: "bottom", x: 500, y: 714 });
  assert.equal(human.lives, 0);
  assert.equal(human.eliminated, true);
  assert.ok(room.events.some((e) => e.kind === "ko" && e.edge === "bottom"));

  engine.shutdownAllRooms();
});

test("Gun Mayhem client loads all 25 VFX sheets, runs local prediction, and plays server combat/KO/crate VFX", () => {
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
  class MockImage {
    set src(value) {
      this._src = value;
      loadedImages.push(value);
      if (this.onload) this.onload();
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
    ws: { readyState: 1, send() {} },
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
  assert.equal(dbg.vfxDefKeys.length, 25);

  sandbox.window.openArenaStage();
  // Trigger deferred priority-2 sheet preloader
  for (const fn of scheduledTimeouts.splice(0)) fn();
  assert.equal(dbg.vfxSheetsLoaded, 25);
  assert.equal(loadedImages.length, 25);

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
      projectiles: [{ id: "p1", ownerId: "bot_cowboy", kind: "rocket", weaponId: "rocket", x: 640, y: 525, vx: -700, vy: 0 }],
      crates: [{ id: "c1", crateKind: "weapon", itemId: "nuke", x: 640, targetY: 358, ageMs: 900, fallMs: 730, expiresInMs: 20000 }],
      events: [
        { id: 1, kind: "shot", ownerId: "bot_cowboy", weaponId: "sniper", x: 680, y: 525, dir: -1, endX: 40 },
        { id: 2, kind: "hit", targetId: "bot_cowboy", ownerId: "u1", weaponId: "sniper", x: 710, y: 525, dir: 1, heavy: true, shielded: false },
        { id: 3, kind: "blast", kindTag: "nuke", x: 640, y: 400, radius: 215 },
        { id: 4, kind: "ko", victimId: "bot_cowboy", victimName: "方块牛仔", killerId: "u1", killerName: "小明", edge: "right", x: 1272, y: 360, livesLeft: 3, eliminated: false },
        { id: 5, kind: "respawn", userId: "bot_cowboy", x: 640, y: 300 },
        { id: 6, kind: "crate_pickup", userId: "u1", username: "小明", crateKind: "weapon", itemId: "shotgun", label: "双管霰弹枪", x: 640, y: 358 },
        { id: 7, kind: "doublejump", userId: "bot_cowboy", x: 700, y: 540 }
      ],
      leaderboard: [],
      killFeed: []
    }
  });

  for (const expected of ["beam_sniper", "hit_spark", "hit_knockback", "blast_nuke", "ko_beam", "respawn_beam", "loot_flash", "move_doublejump"]) {
    assert.ok(dbg.vfxKeys.includes(expected), `expected VFX ${expected}, got ${dbg.vfxKeys.join(",")}`);
  }

  // Advance animation frames past hitstop + longest effect duration -> clean up to 0
  nowCounter = 1060;
  rafCallback(nowCounter);
  assert.ok(canvasCtx.calls.length > 0);
  for (let i = 0; i < 120; i++) {
    nowCounter += 33;
    rafCallback(nowCounter);
  }
  assert.equal(dbg.vfxCount, 0);
});
