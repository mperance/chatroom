"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-perf-test-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_CLOUD_MODE = "1";

const { startServer, authStore, spireRelay } = require("../server");
const { createGunMayhemEngine } = require("../gun_mayhem_server");
const { createMagePkEngine } = require("../magepk_server");

function fetchRaw(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString("utf8")
      }));
    });
    req.on("error", reject);
  });
}

test("Retired games are removed and static cache headers + WS deflate + hidden loop freezes are active", async () => {
  const { server, wss } = startServer(0, 1);
  await new Promise((resolve) => {
    if (server.listening) resolve();
    else server.once("listening", resolve);
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Only active games appear in /api/info.
    const infoRes = await fetchRaw(`${baseUrl}/api/info`);
    assert.equal(infoRes.status, 200);
    const info = JSON.parse(infoRes.body);
    assert.equal(info.clientVersion, "2027-01-02-bs11");
    assert.equal(info.gameConfig.sailEnabled, true);
    assert.equal(info.gameConfig.brostrikeEnabled, true);
    assert.equal("drawEnabled" in info.gameConfig, false);
    assert.equal("draw" in info.gameShutdowns, false);
    assert.equal("draw" in info.liveGames, false);
    assert.equal("drawStatus" in info.liveGames, false);
    assert.equal("drawPlayers" in info.liveGames, false);
    assert.equal("pvzEnabled" in info.gameConfig, false);
    assert.equal("pvz" in info.gameShutdowns, false);
    assert.equal("snakeEnabled" in info.gameConfig, false);
    assert.equal("snake" in info.gameShutdowns, false);
    assert.equal("snake" in info.liveGames, false);

    // 2. Retired routes & files are gone
    for (const url of [
      "/games/snake", "/assets/previews/snake.gif", "/assets/portal-icons/snake.svg",
      "/games/draw", "/assets/previews/draw.gif", "/assets/portal-icons/draw.svg"
    ]) {
      assert.equal((await fetchRaw(baseUrl + url)).status, 404, url);
    }
    assert.equal((await fetchRaw(baseUrl + "/assets/audio/draw.ogg")).status, 200);
    assert.equal((await fetchRaw(baseUrl + "/assets/audio/builtin-sfx.js")).status, 200);
    const pvzApi = await fetchRaw(`${baseUrl}/api/pvz/profile?optional=1`);
    assert.equal(pvzApi.status, 404);
    const pvzStage = await fetchRaw(`${baseUrl}/pvz-stage.js`);
    assert.equal(pvzStage.status, 404);
    assert.equal(fs.existsSync(path.join(__dirname, "../public/games/pvz")), false);
    assert.equal(fs.existsSync(path.join(__dirname, "../pvz_profile_store.js")), false);

    // 3. Static cache headers: HTML is no-cache, versioned JS & /assets & /vendor get long max-age
    const htmlRes = await fetchRaw(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.doesNotMatch(htmlRes.body, /game-hub-card-pvz|pvz-stage\.js|三界昼夜防线/);
    assert.doesNotMatch(htmlRes.body, /game-hub-card-snake|snake-game-stage|贪吃蛇大作战/);
    assert.doesNotMatch(htmlRes.body, /game-hub-card-draw|draw-game-stage|你画我猜/);
    assert.match(String(htmlRes.headers["cache-control"] || ""), /no-cache/i);

    const jsVerRes = await fetchRaw(`${baseUrl}/app.js?v=sail6_bs11`);
    assert.equal(jsVerRes.status, 200);
    assert.match(String(jsVerRes.headers["cache-control"] || ""), /max-age=604800/);

    const vendorRes = await fetchRaw(`${baseUrl}/vendor/three.min.js`);
    assert.equal(vendorRes.status, 200);
    assert.match(String(vendorRes.headers["cache-control"] || ""), /max-age=2592000/);

    const manifestRes = await fetchRaw(`${baseUrl}/assets/vfx-gm/manifest.json`);
    assert.equal(manifestRes.status, 200);
    assert.match(String(manifestRes.headers["cache-control"] || ""), /max-age=604800/);

    const mapPropsManifestRes = await fetchRaw(`${baseUrl}/assets/gm-maps/props/manifest.json`);
    assert.equal(mapPropsManifestRes.status, 200);
    assert.match(String(mapPropsManifestRes.headers["cache-control"] || ""), /max-age=604800/);

    const studioJsRes = await fetchRaw(`${baseUrl}/gm-map-studio.js?v=gm15`);
    assert.equal(studioJsRes.status, 200);
    assert.match(String(studioJsRes.headers["cache-control"] || ""), /max-age=604800/);

    const sailAssetRes = await fetchRaw(`${baseUrl}/games/sail/assets/pxl/out/extras/sprites/title_emblem.png`);
    assert.equal(sailAssetRes.status, 200);
    assert.match(String(sailAssetRes.headers["cache-control"] || ""), /max-age=604800/);

    const styleRes = await fetchRaw(`${baseUrl}/style.css?v=gm13`);
    assert.equal(styleRes.status, 200);
    assert.match(styleRes.body, /\.gm-asset-card/);
    assert.match(styleRes.body, /\.bounty-poster-sheet/);

    // 4. WebSocket server enables lightweight perMessageDeflate
    assert.ok(wss.options.perMessageDeflate, "perMessageDeflate should be enabled");
    assert.equal(wss.options.perMessageDeflate.threshold, 512);
    assert.equal(wss.options.perMessageDeflate.serverNoContextTakeover, true);
  } finally {
    wss.close();
    server.close();
    server.closeAllConnections?.();
    spireRelay.shutdown();
    authStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }
});

test("Client market thundering-herd guard and hidden iframe rAF freezes are wired properly", () => {
  const casesSrc = fs.readFileSync(path.join(__dirname, "../public/cases.js"), "utf8");
  assert.match(casesSrc, /function isMarketTabVisible\(/);
  assert.match(casesSrc, /function scheduleMarketRefresh\(/);
  assert.match(casesSrc, /marketDirty\s*=\s*true/);

  const squireUi = fs.readFileSync(path.join(__dirname, "../public/games/squire/js/ui.js"), "utf8");
  assert.match(squireUi, /function shouldRunLoop\(/);
  assert.match(squireUi, /cancelAnimationFrame\(rafId\)/);
  assert.match(squireUi, /document\.addEventListener\("visibilitychange",\s*syncRenderLoop\)/);

  const magepkMain = fs.readFileSync(path.join(__dirname, "../public/games/magepk/main.js"), "utf8");
  assert.match(magepkMain, /function shouldRunLoop\(/);
  assert.match(magepkMain, /cancelAnimationFrame\(rafId\)/);
  assert.match(magepkMain, /payload\.scores === undefined && onlineRoom\?\.scores/);

  const sailHtml = fs.readFileSync(path.join(__dirname, "../public/games/sail/index.html"), "utf8");
  assert.match(sailHtml, /function shouldRunLoop\(/);
  assert.match(sailHtml, /cancelAnimationFrame\(rafId\)/);
  assert.match(sailHtml, /document\.addEventListener\('visibilitychange',\s*syncRenderLoop\)/);
});

test("Gun Mayhem and MagePK omit redundant leaderboard/scores on routine ticks to save bandwidth", () => {
  const sentGm = [];
  const wsMap = new Map();
  const makeSock = (u) => {
    const s = { readyState: 1, bufferedAmount: 0, send(d, cb) { sentGm.push(JSON.parse(d)); if (cb) cb(); }, terminate() {} };
    wsMap.set(s, u);
    return s;
  };
  const gm = createGunMayhemEngine({
    safeSend(ws, obj) { sentGm.push(typeof obj === "string" ? JSON.parse(obj) : obj); },
    getSocketUser(ws) { return wsMap.get(ws); },
    getGameConfig() { return { arenaEnabled: true }; }
  });
  const s1 = makeSock({ userId: "p1", username: "甲" });
  gm.handleMessage(s1, { type: "arena_join", payload: { roomId: "arena_lobby" } });
  const room = gm.getOrCreateRoom("arena_lobby");
  const fullSnap = gm._test.buildSnapshot(room, { includeLeaderboard: true, includeKillFeed: true });
  const slimSnap = gm._test.buildSnapshot(room, { includeLeaderboard: false, includeKillFeed: false });
  assert.ok(Array.isArray(fullSnap.payload.leaderboard));
  assert.equal(slimSnap.payload.leaderboard, undefined);
  assert.equal(slimSnap.payload.killFeed, undefined);
  assert.ok(JSON.stringify(slimSnap).length < JSON.stringify(fullSnap).length);
  gm.shutdownAllRooms();

  const sentMpk = [];
  const mpk = createMagePkEngine({
    safeSend(ws, data) { sentMpk.push(typeof data === "string" ? JSON.parse(data) : data); },
    isEnabled() { return true; }
  });
  const m1 = { readyState: 1, bufferedAmount: 0 };
  mpk.handleMessage(m1, { userId: "m1", username: "法师A" }, { type: "magepk_bf_join", payload: { element: "fire" } });
  const statePackets = sentMpk.filter((m) => m.type === "magepk_room_state");
  assert.ok(statePackets.length >= 1);
  assert.ok(Array.isArray(statePackets[0].payload.scores));
  mpk.handleDisconnect(m1, "m1");
});
