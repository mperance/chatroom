"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-gm-maps-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";

const { startServer, authStore, gmMapStore, spireRelay } = require("../server.js");
const Shared = require("../public/gun-mayhem-shared.js");

async function requestJson(baseUrl, method, urlPath, body = null, headers = {}) {
  const opts = {
    method,
    headers: { "Content-Type": "application/json", ...headers }
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test("Gun Mayhem v11 /api/gm-maps REST API enforces auth, CRUD, likes, student 403 on feature, and teacher moderation", async (t) => {
  const { server, wss } = startServer(0, 0);
  await new Promise((resolve) => (server.listening ? resolve() : server.once("listening", resolve)));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(() => {
    for (const c of wss.clients) { try { c.terminate(); } catch (_) {} }
    try { wss.close(); } catch (_) {}
    try { server.close(); } catch (_) {}
    spireRelay.shutdown();
    authStore.flushSync();
    gmMapStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. Unauthenticated request rejected with 401
  const unauth = await requestJson(baseUrl, "GET", "/api/gm-maps");
  assert.equal(unauth.status, 401);

  // 2. Teacher host login & create 2 student accounts
  const teacherLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(teacherLogin.status, 200);
  const teacherHeaders = { Authorization: `Bearer ${teacherLogin.data.sessionToken}` };

  await requestJson(baseUrl, "POST", "/api/admin/accounts", { account: "gm_s1", username: "地图师甲", password: "pass1234" }, teacherHeaders);
  await requestJson(baseUrl, "POST", "/api/admin/accounts", { account: "gm_s2", username: "地图师乙", password: "pass1234" }, teacherHeaders);

  const l1 = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "gm_s1", password: "pass1234" });
  const l2 = await requestJson(baseUrl, "POST", "/api/auth/login", { account: "gm_s2", password: "pass1234" });
  const s1Headers = { Authorization: `Bearer ${l1.data.sessionToken}` };
  const s2Headers = { Authorization: `Bearer ${l2.data.sessionToken}` };

  // 3. Student 1 publishes a custom Space Portal map
  const tpl = Shared.MAP_TEMPLATES[0].map;
  const pubRes = await requestJson(baseUrl, "POST", "/api/gm-maps", {
    mapData: { ...tpl, name: "星港虫洞特训场", desc: "学生原创星门对战图" }
  }, s1Headers);
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.data.status, "ok");
  const mapId = pubRes.data.map.id;
  assert.ok(mapId.startsWith("custom_"));

  // 4. Student 2 lists maps and likes Student 1's map
  const listRes = await requestJson(baseUrl, "GET", "/api/gm-maps", null, s2Headers);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.isAdmin, false);
  assert.equal(listRes.data.maps.length, 1);
  assert.equal(listRes.data.maps[0].id, mapId);

  const likeRes = await requestJson(baseUrl, "POST", `/api/gm-maps/${encodeURIComponent(mapId)}/like`, {}, s2Headers);
  assert.equal(likeRes.status, 200);
  assert.equal(likeRes.data.liked, true);
  assert.equal(likeRes.data.likes, 1);

  // 5. Student 2 cannot feature (403) or delete Student 1's map (403)
  const stuFeat = await requestJson(baseUrl, "POST", `/api/gm-maps/${encodeURIComponent(mapId)}/feature`, {}, s2Headers);
  assert.equal(stuFeat.status, 403);
  const stuDel = await requestJson(baseUrl, "DELETE", `/api/gm-maps/${encodeURIComponent(mapId)}`, null, s2Headers);
  assert.equal(stuDel.status, 403);

  // 6. Teacher can feature & delete
  const tList = await requestJson(baseUrl, "GET", "/api/gm-maps", null, teacherHeaders);
  assert.equal(tList.data.isAdmin, true);
  const tFeat = await requestJson(baseUrl, "POST", `/api/gm-maps/${encodeURIComponent(mapId)}/feature`, {}, teacherHeaders);
  assert.equal(tFeat.status, 200);
  assert.equal(tFeat.data.featured, true);

  const tDel = await requestJson(baseUrl, "DELETE", `/api/gm-maps/${encodeURIComponent(mapId)}`, null, teacherHeaders);
  assert.equal(tDel.status, 200);
  assert.equal(tDel.data.status, "ok");

  const afterDel = await requestJson(baseUrl, "GET", "/api/gm-maps", null, teacherHeaders);
  assert.equal(afterDel.data.maps.length, 0);
});
