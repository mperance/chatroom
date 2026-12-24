"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { WebSocket } = require("ws");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-card-arena-"));
process.env.CHAT_DATA_DIR = TEST_DATA_DIR;
process.env.CHAT_TEST_MODE = "1";
process.env.CHAT_GAME_GRACE_MS = "0";

const { startServer, authStore, cardArenaStore } = require("../server.js");
const rules = require("../card_arena_rules.js");
const { createCardArenaStore } = require("../card_arena_store.js");

async function requestJson(baseUrl, method, urlPath, body = null, headers = {}) {
  const opts = {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers
    }
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectWsAndAuth(wsUrl, sessionToken, wsOptions = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, wsOptions);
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
        resolve({ ws, authError: msg.payload, messages });
      }
    });
    ws.on("error", (err) => {
      if (!settled) { settled = true; reject(err); }
    });
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "auth", payload: { sessionToken } }));
    });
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

function makeVocabPairs(count, prefix = "word") {
  const arr = [];
  for (let i = 1; i <= count; i++) {
    arr.push({
      term: `${prefix}_${i}`,
      meaning: `释义_${prefix}_${i}`,
      explanation: `${prefix}_${i} 对应释义_${prefix}_${i}。`
    });
  }
  return arr;
}

function makeValidCustomDeck(name = "星辰词刃·英语") {
  return {
    schemaVersion: "1.0",
    deckName: name,
    subject: "英语",
    gradeLevel: "七年级",
    hero: {
      name: "星辰剑客",
      title: "词汇挑战者",
      emoji: "🌟",
      accentColor: "#8b5cf6",
      passiveId: "scholar_shield"
    },
    cards: [
      {
        id: "c1",
        name: "四词轻击",
        cost: 1,
        kind: "attack",
        questionType: "choice",
        damage: 1,
        effects: [],
        vocabPairs: makeVocabPairs(4, "tiny")
      },
      {
        id: "c2",
        name: "词海重斩",
        cost: 3,
        kind: "attack",
        questionType: "choice",
        damage: 12,
        effects: [{ type: "burn", value: 2, turns: 2 }],
        vocabPairs: makeVocabPairs(40, "big")
      },
      {
        id: "c3",
        name: "拼写破盾",
        cost: 3,
        kind: "attack",
        questionType: "input",
        askDirection: "meaning_to_term",
        damage: 12,
        effects: [{ type: "pierce", value: 1 }],
        vocabPairs: makeVocabPairs(28, "spell")
      },
      {
        id: "c4",
        name: "词盾守护",
        cost: 2,
        kind: "support",
        questionType: "choice",
        shield: 8,
        heal: 0,
        effects: [],
        vocabPairs: makeVocabPairs(20, "guard")
      },
      {
        id: "c5",
        name: "词泉回春",
        cost: 2,
        kind: "support",
        questionType: "choice",
        shield: 0,
        heal: 6,
        effects: [],
        vocabPairs: makeVocabPairs(20, "heal")
      },
      {
        id: "c6",
        name: "双连审判",
        cost: 4,
        kind: "attack",
        questionType: "combo",
        comboCount: 2,
        damage: 16,
        effects: [{ type: "freeze", value: 1 }],
        vocabPairs: makeVocabPairs(36, "combo")
      }
    ]
  };
}

test("Knowledge-load rule engine scales budget strictly from unique pool size & format and blocks cheating", () => {
  // 1. 4-word vocab choice card => knowledgeBudget = 1 (1 dmg OK, 10 dmg REJECTED)
  const smallOk = rules.validateCard({
    id: "t1", name: "四词刺", cost: 1, kind: "attack", questionType: "choice",
    damage: 1, effects: [], vocabPairs: makeVocabPairs(4, "s")
  }, 0);
  assert.equal(smallOk.ok, true);
  assert.equal(smallOk.report.knowledgeBudget, 1);
  assert.equal(smallOk.report.allowedBudget, 1);

  const smallCheat = rules.validateCard({
    id: "t2", name: "四词外挂", cost: 3, kind: "attack", questionType: "choice",
    damage: 10, effects: [], vocabPairs: makeVocabPairs(4, "s")
  }, 0);
  assert.equal(smallCheat.ok, false);
  assert.ok(smallCheat.errors.some((e) => e.includes("战力超标")));

  // 2. 40-word vocab choice card => knowledgeBudget = 16 (10 dmg easily OK!)
  const largeOk = rules.validateCard({
    id: "t3", name: "四十词重斩", cost: 3, kind: "attack", questionType: "choice",
    damage: 10, effects: [], vocabPairs: makeVocabPairs(40, "l")
  }, 0);
  assert.equal(largeOk.ok, true);
  assert.equal(largeOk.report.knowledgeBudget, 16);
  assert.equal(largeOk.report.allowedBudget, 16);

  // 3. Duplicate copy-paste padding (40 copies of same word) => deduplicated to 1 => REJECTED
  const dupPairs = Array.from({ length: 40 }, () => ({
    term: "apple", meaning: "苹果", explanation: "apple 是苹果"
  }));
  const dupRes = rules.validateCard({
    id: "t4", name: "凑数卡", cost: 3, kind: "attack", questionType: "choice",
    damage: 10, effects: [], vocabPairs: dupPairs
  }, 0);
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.report.effectivePoolSize, 1);

  // 4. Dangerous JS injection in formulaTemplate => REJECTED safely
  const injRes = rules.validateCard({
    id: "t5", name: "注入卡", cost: 2, kind: "attack", questionType: "input",
    damage: 5, effects: [],
    formulaTemplate: {
      promptTemplate: "{a}",
      vars: { a: { min: 1, max: 10 } },
      expression: "process.exit(1)",
      explanationTemplate: "{ans}"
    }
  }, 0);
  assert.equal(injRes.ok, false);

  // 5. All official starter decks validate cleanly
  for (const seed of rules.OFFICIAL_STARTER_DECKS) {
    const res = rules.validateDeckPackage(seed.deck);
    assert.equal(res.ok, true, `${seed.deckId} failed: ${res.errors.join("; ")}`);
  }
});

test("Card Arena persistence reloads cleanly and cleans up on user deletion", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ca-store-"));
  try {
    const s1 = createCardArenaStore({ dataDir: dir, writeDebounceMs: 0 });
    const sub = s1.submitDeck({ userId: "u1", username: "小明", role: "student" }, makeValidCustomDeck());
    assert.equal(sub.ok, true);
    assert.equal(sub.deck.status, "pending");

    const rev = s1.reviewDeck({ username: "老师" }, sub.deck.deckId, "approve", "很棒");
    assert.equal(rev.ok, true);
    assert.equal(rev.deck.status, "approved");

    const s2 = createCardArenaStore({ dataDir: dir, writeDebounceMs: 0 });
    assert.equal(s2.listApprovedDecks().some((d) => d.deckId === sub.deck.deckId), true);

    s2.deleteUser("u1");
    assert.equal(s2.listUserDecks("u1").length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("End-to-end Card Arena flow: routes, submit -> teacher audit/approve, async battle, live 1v1 PvP, and teacher live pause", async (t) => {
  const { server, wss } = startServer(0, 0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  t.after(() => {
    for (const client of wss.clients) { try { client.terminate(); } catch (_) {} }
    try { wss.close(); } catch (_) {}
    try { server.close(); } catch (_) {}
    authStore.flushSync();
    cardArenaStore.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  // 1. Verify routes & docs serve 200
  for (const p of [
    "/games/card-arena",
    "/card-arena-stage.js",
    "/games/card-arena/index.html",
    "/games/card-arena/style.css",
    "/games/card-arena/app.js",
    "/games/card-arena/docs/student-ai-prompt.md",
    "/games/card-arena/docs/teacher-ai-review-prompt.md"
  ]) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 200, `Expected 200 for ${p}`);
  }

  // 2. Host teacher login + create 2 students
  const hostLogin = await requestJson(baseUrl, "POST", "/api/auth/host-login", {});
  assert.equal(hostLogin.status, 200);
  const teacherToken = hostLogin.data.sessionToken;
  const teacherHeaders = { Authorization: `Bearer ${teacherToken}` };

  const mkStu = async (account, username) => {
    const created = await requestJson(baseUrl, "POST", "/api/admin/accounts", {
      account, username, password: "pass1234"
    }, teacherHeaders);
    assert.equal(created.status, 200);
    const login = await requestJson(baseUrl, "POST", "/api/auth/login", {
      account, password: "pass1234"
    });
    assert.equal(login.status, 200);
    return {
      userId: login.data.self.userId,
      token: login.data.sessionToken,
      headers: { Authorization: `Bearer ${login.data.sessionToken}` }
    };
  };

  const stuA = await mkStu("castu1", "学生甲");
  const stuB = await mkStu("castu2", "学生乙");

  // 3. Student A submits over-budget deck -> rejected (400)
  const badDeck = makeValidCustomDeck("超标卡组");
  badDeck.cards[0].damage = 25;
  const badRes = await requestJson(baseUrl, "POST", "/api/card-arena/decks", { deck: badDeck }, stuA.headers);
  assert.equal(badRes.status, 400);
  assert.equal(badRes.data.code, "VALIDATION_FAILED");

  // 4. Student A submits valid custom deck -> pending (not in approvedDecks)
  const validDeck = makeValidCustomDeck("星辰词刃·英语");
  const subRes = await requestJson(baseUrl, "POST", "/api/card-arena/decks", { deck: validDeck }, stuA.headers);
  assert.equal(subRes.status, 200);
  const deckId = subRes.data.deck.deckId;
  assert.equal(subRes.data.deck.status, "pending");

  const bootBefore = await requestJson(baseUrl, "GET", "/api/card-arena/bootstrap", null, stuA.headers);
  assert.equal(bootBefore.data.approvedDecks.some((d) => d.deckId === deckId), false);

  // Student cannot access teacher review queue
  const stuQueue = await requestJson(baseUrl, "GET", "/api/card-arena/admin/queue", null, stuA.headers);
  assert.equal(stuQueue.status, 403);

  // 5. Teacher fetches audit prompt, rejects, student resubmits, teacher approves
  const promptRes = await requestJson(baseUrl, "GET", `/api/card-arena/admin/decks/${deckId}/audit-prompt`, null, teacherHeaders);
  assert.equal(promptRes.status, 200);
  assert.ok(promptRes.data.prompt.includes("星辰词刃·英语"));

  const rejectRes = await requestJson(baseUrl, "POST", `/api/card-arena/admin/decks/${deckId}/review`, {
    action: "reject",
    feedback: "请检查第 1 张卡文案"
  }, teacherHeaders);
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.deck.status, "rejected");

  const resubRes = await requestJson(baseUrl, "POST", "/api/card-arena/decks", {
    deckId,
    deck: validDeck
  }, stuA.headers);
  assert.equal(resubRes.status, 200);
  assert.equal(resubRes.data.deck.status, "pending");

  const approveRes = await requestJson(baseUrl, "POST", `/api/card-arena/admin/decks/${deckId}/review`, {
    action: "approve",
    feedback: "题库充实，准予登台！"
  }, teacherHeaders);
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.deck.status, "approved");

  // 6. Async battle: Student A uses own approved deck vs Official Math Starter
  const asyncStart = await requestJson(baseUrl, "POST", "/api/card-arena/async/start", {
    myDeckId: deckId,
    targetDeckId: "official_math_starter"
  }, stuA.headers);
  assert.equal(asyncStart.status, 200);
  let bState = asyncStart.data.state;
  assert.equal(bState.mode, "async");
  assert.equal(bState.me.hp, 100);
  assert.equal(bState.me.hand.length, 4);

  // Play an affordable card (if attack vs AI -> instant resolve; if support -> answer own question!)
  const playable = bState.me.hand.find((c) => c.cost <= bState.me.energy);
  assert.ok(playable, "Expected at least one playable card on Turn 1");
  const playRes = await requestJson(baseUrl, "POST", "/api/card-arena/battle/play", {
    matchId: bState.matchId,
    cardUid: playable.uid
  }, stuA.headers);
  assert.equal(playRes.status, 200);
  bState = playRes.data.state;
  if (bState.pendingChallenge) {
    // Support card: ensure answer/explanation NOT leaked
    assert.equal(bState.pendingChallenge.items[0].answer, undefined);
    assert.equal(bState.pendingChallenge.items[0].explanation, undefined);
    const ansRes = await requestJson(baseUrl, "POST", "/api/card-arena/battle/answer", {
      matchId: bState.matchId,
      challengeId: bState.pendingChallenge.challengeId,
      answers: ["__force_wrong_to_check_learning_feedback__"]
    }, stuA.headers);
    assert.equal(ansRes.status, 200);
    bState = ansRes.data.state;
    assert.ok(bState.lastResolution.results[0].explanation, "Wrong answer must include learning explanation");
  }

  // End turn -> AI takes turn & may trigger defense question for Student A
  const endRes = await requestJson(baseUrl, "POST", "/api/card-arena/battle/end-turn", {
    matchId: bState.matchId
  }, stuA.headers);
  assert.equal(endRes.status, 200);
  if (endRes.data.state.pendingChallenge) {
    assert.equal(endRes.data.state.pendingChallenge.isMyAnswer, true);
    assert.equal(endRes.data.state.pendingChallenge.cardKind, "attack");
  }
  await requestJson(baseUrl, "POST", "/api/card-arena/battle/surrender", { matchId: bState.matchId }, stuA.headers);

  // 7. Live 1v1 PvP via WebSocket
  const teacherConn = await connectWsAndAuth(wsUrl, teacherToken, { localAddress: "127.0.0.1" });
  const connA = await connectWsAndAuth(wsUrl, stuA.token, { localAddress: "127.0.0.2" });
  const connB = await connectWsAndAuth(wsUrl, stuB.token, { localAddress: "127.0.0.3" });
  t.after(() => {
    try { teacherConn.ws.close(); } catch (_) {}
    try { connA.ws.close(); } catch (_) {}
    try { connB.ws.close(); } catch (_) {}
  });

  connA.ws.send(JSON.stringify({ type: "card_arena_create_room", payload: { deckId } }));
  const createdRoomMsg = await waitForMsg(connA.messages, (m) => m.type === "card_arena_room_created");
  const roomId = createdRoomMsg.payload.room.roomId;
  assert.ok(roomId);

  connB.ws.send(JSON.stringify({
    type: "card_arena_join_room",
    payload: { roomId, deckId: "official_english_starter" }
  }));
  const pvpStateA = await waitForMsg(connA.messages, (m) => m.type === "card_arena_state" && m.payload.mode === "pvp");
  const pvpStateB = await waitForMsg(connB.messages, (m) => m.type === "card_arena_state" && m.payload.mode === "pvp");
  assert.equal(pvpStateA.payload.isMyTurn, true);
  assert.equal(pvpStateB.payload.isMyTurn, false);

  // 8. Teacher live hot-toggle disables cardArena immediately
  teacherConn.ws.send(JSON.stringify({
    type: "admin_toggle_game",
    payload: { game: "cardArena", enable: false }
  }));
  const cfgUpdate = await waitForMsg(
    connA.messages,
    (m) => m.type === "admin_game_config_update" && m.payload?.game === "cardArena" && m.payload?.gameConfig?.cardArenaEnabled === false
  );
  assert.equal(cfgUpdate.payload.gameConfig.cardArenaEnabled, false);

  // Blocked immediately on REST too
  const blockedStart = await requestJson(baseUrl, "POST", "/api/card-arena/async/start", {
    myDeckId: deckId,
    targetDeckId: "official_math_starter"
  }, stuA.headers);
  assert.equal(blockedStart.status, 403);
  assert.equal(blockedStart.data.code, "GAME_DISABLED");
});
