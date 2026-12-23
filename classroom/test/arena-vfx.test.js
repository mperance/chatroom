const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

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
        } else if (force) {
          this.classes.add(name);
        } else {
          this.classes.delete(name);
        }
      },
      add(name) { this.classes.add(name); },
      remove(name) { this.classes.delete(name); }
    },
    children: [],
    appendChild(child) {
      this.children.push(child);
      return child;
    },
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
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 720 };
    },
    contains() {
      return false;
    }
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
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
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
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    fillText() {},
    setLineDash() {},
    drawImage(img, ...rest) { calls.push(["drawImage", img?._src || "", rest.length]); },
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; }
  };
}

test("arena pixelfx sprite sheets match manifest metadata and PNG dimensions on disk", () => {
  const manifestPath = path.join(ROOT, "public", "assets", "vfx", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.generator, "pixelfx");

  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  const keys = Object.keys(manifest.effects);
  assert.equal(keys.length, 14);

  for (const key of keys) {
    const entry = manifest.effects[key];
    const pngPath = path.join(ROOT, "public", entry.file);
    assert.ok(fs.existsSync(pngPath), `missing VFX sheet ${entry.file}`);
    const buf = fs.readFileSync(pngPath);
    assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG header: ${entry.file}`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.deepEqual([width, height], entry.sheetSize, `PNG size mismatch for ${key}`);
    assert.equal(entry.sheetSize[0], entry.columns * entry.frameSize[0]);
    const rows = Math.ceil(entry.frames / entry.columns);
    assert.equal(entry.sheetSize[1], rows * entry.frameSize[1]);
    assert.ok(arenaSrc.includes(`${key}:`), `arena.js missing ARENA_VFX_DEFS key ${key}`);
    assert.ok(arenaSrc.includes(`"${entry.file}"`), `arena.js missing file path ${entry.file}`);
  }
});

test("arena client spawns directional muzzle flashes, casings, wall sparks, landings, blasts, loot bursts, and respawn beams", () => {
  const arenaSrc = fs.readFileSync(path.join(ROOT, "public", "arena.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  assert.match(indexHtml, /src="arena\.js\?v=vfx1"/);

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
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Image: MockImage,
    performance: { now: () => nowCounter },
    sessionStorage: { getItem: () => "", setItem() {} },
    myIdentity: { userId: "p1", username: "Tester" },
    gameConfig: { arenaEnabled: true },
    pendingGameShutdowns: { arena: 0 },
    WebSocket: { OPEN: 1 },
    ws: { readyState: 1, send() {} },
    hasOpenSocket: () => true,
    isArenaUnavailable: () => false,
    sendMessage() { return true; },
    showToast() {},
    sound: { playPop() {} },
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
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    innerWidth: 1280,
    requestAnimationFrame(fn) {
      rafCallback = fn;
      return 1;
    },
    cancelAnimationFrame() { rafCallback = null; },
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 1,
    clearTimeout() {},
    addEventListener() {}
  };
  Object.assign(sandbox, sandbox.window);

  vm.runInNewContext(arenaSrc, sandbox, { filename: "arena.js" });
  const dbg = sandbox.window.__arenaDebug;
  assert.ok(dbg);
  assert.equal(dbg.vfxDefKeys.length, 14);

  sandbox.window.openArenaStage();
  assert.equal(dbg.vfxSheetsLoaded, 14);
  assert.equal(loadedImages.length, 14);

  const platforms = [{ x: 100, y: 500, w: 600, h: 24 }];
  const basePlayer = (id, x, y, alive = true, hp = 100) => ({
    userId: id,
    username: id,
    color: "#34d399",
    x,
    y,
    w: 28,
    h: 36,
    aimX: 1,
    aimY: 0,
    facing: 1,
    hp,
    score: 0,
    deaths: 0,
    alive,
    isInvincible: false,
    weapon: { type: "basic", ammo: -1, maxAmmo: -1, expiresInMs: 0 }
  });

  // 1. Seed initial tick: zero stray burst
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      roomId: "arena_lobby",
      status: "running",
      round: 1,
      seq: 1,
      serverNowMs: 1000,
      world: { width: 1280, height: 720 },
      platforms,
      players: [basePlayer("p1", 200, 464, true, 100), basePlayer("p2", 450, 320, true, 100)],
      bullets: [],
      projectiles: [],
      explosions: [],
      loot: [{ id: "loot_1", x: 320, y: 486, expiresInMs: 20000 }],
      lootEvents: [],
      leaderboard: [],
      killFeed: []
    }
  });
  assert.equal(dbg.vfxCount, 0);

  // 2. Shots fired (basic + machinegun) + platform bullet heading toward platform + player 2 airborne
  nowCounter = 1050;
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      roomId: "arena_lobby",
      status: "running",
      round: 1,
      seq: 2,
      serverNowMs: 1050,
      platforms,
      players: [basePlayer("p1", 200, 464, true, 100), basePlayer("p2", 450, 420, true, 100)],
      bullets: [
        { id: "b1", ownerId: "p1", kind: "basic", x: 250, y: 482 },
        { id: "b2", ownerId: "p1", kind: "machinegun", x: 300, y: 480 }
      ],
      projectiles: [{ id: "pr1", ownerId: "p1", kind: "rocket", x: 260, y: 482, vx: 18, vy: 0, bounces: 0 }],
      explosions: [],
      loot: [{ id: "loot_1", x: 320, y: 486, expiresInMs: 19950 }],
      lootEvents: [],
      leaderboard: [],
      killFeed: []
    }
  });
  assert.ok(dbg.vfxCount >= 3, `expected muzzle flashes + rocket blast launch, got ${dbg.vfxCount}`);
  assert.ok(dbg.vfxKeys.includes("muzzle_basic"), "expected basic muzzle flash");
  assert.ok(dbg.vfxKeys.includes("muzzle_smg"), "expected SMG cyan muzzle flash");
  assert.ok(dbg.particleCount >= 2, `expected shell casings & launch smoke, got ${dbg.particleCount}`);
  nowCounter = 1066;
  rafCallback(nowCounter);
  assert.ok(canvasCtx.calls.some((c) => c[1] === "assets/vfx/rocket_flight.png"), "expected animated rocket_flight sheet render");

  // 3. Move b1 so it strikes platform top next tick, p2 lands onto platform (464), p2 damaged -> explosion & loot pickup
  nowCounter = 1100;
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      roomId: "arena_lobby",
      status: "running",
      round: 1,
      seq: 3,
      serverNowMs: 1100,
      platforms,
      players: [basePlayer("p1", 316, 464, true, 100), basePlayer("p2", 450, 464, true, 65)],
      bullets: [{ id: "b1", ownerId: "p1", kind: "basic", x: 280, y: 492 }],
      projectiles: [],
      explosions: [
        { id: "ex1", ownerId: "p1", kind: "rocket", x: 420, y: 470, radius: 90, ageMs: 0, durationMs: 360 },
        { id: "ex2", ownerId: "p1", kind: "bomb", x: 520, y: 470, radius: 120, ageMs: 0, durationMs: 420 }
      ],
      loot: [],
      lootEvents: [{ id: "le1", userId: "p1", username: "Tester", type: "rocket", at: Date.now() }],
      leaderboard: [],
      killFeed: []
    }
  });
  for (const expectedKey of ["hit_spark", "crit_hit", "landing_dust", "rocket_blast", "bomb_blast", "loot_rocket"]) {
    assert.ok(dbg.vfxKeys.includes(expectedKey), `expected ${expectedKey} in active vfxKeys: ${dbg.vfxKeys.join(",")}`);
  }

  // 4. Advance b1 disappears into platform (wall_impact) + p2 eliminated (death_poof)
  nowCounter = 1150;
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      roomId: "arena_lobby",
      status: "running",
      round: 1,
      seq: 4,
      serverNowMs: 1150,
      platforms,
      players: [basePlayer("p1", 316, 464, true, 100), basePlayer("p2", 450, 464, false, 0)],
      bullets: [],
      projectiles: [],
      explosions: [],
      loot: [],
      lootEvents: [{ id: "le1", userId: "p1", username: "Tester", type: "rocket", at: Date.now() }],
      leaderboard: [],
      killFeed: []
    }
  });
  assert.ok(dbg.vfxKeys.includes("wall_impact"), `expected wall_impact on platform hit, got ${dbg.vfxKeys.join(",")}`);
  assert.ok(dbg.vfxKeys.includes("death_poof"), `expected death_poof on elimination, got ${dbg.vfxKeys.join(",")}`);

  // 5. p2 respawns -> respawn_beam
  nowCounter = 1200;
  sandbox.window.handleArenaMessage({
    type: "arena_tick",
    payload: {
      roomId: "arena_lobby",
      status: "running",
      round: 1,
      seq: 5,
      serverNowMs: 1200,
      platforms,
      players: [basePlayer("p1", 316, 464, true, 100), basePlayer("p2", 180, 464, true, 100)],
      bullets: [],
      projectiles: [],
      explosions: [],
      loot: [],
      lootEvents: [],
      leaderboard: [],
      killFeed: []
    }
  });
  assert.ok(dbg.vfxKeys.includes("respawn_beam"), `expected respawn_beam on respawn, got ${dbg.vfxKeys.join(",")}`);

  assert.ok(dbg.vfxCount >= 5, `expected active combat VFX across events, got ${dbg.vfxCount}`);
  assert.ok(typeof rafCallback === "function");
  nowCounter = 1216;
  rafCallback(nowCounter);
  assert.ok(canvasCtx.calls.length > 0, "expected canvas drawImage calls from VFX sprite sheets and background");

  // Step frame-by-frame past longest one-shot duration (1.4s): all transient one-shot VFX clean up cleanly to 0
  for (let i = 0; i < 45; i++) {
    nowCounter += 40;
    rafCallback(nowCounter);
  }
  assert.equal(dbg.vfxCount, 0);
});
