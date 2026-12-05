"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createSpireRelay } = require("../spire_server");

function profile(id, name = id) {
  return { userId: id, username: name };
}

function socket() {
  return { readyState: 1, out: [] };
}

function harness(options = {}) {
  const sockets = new Set();
  const relay = createSpireRelay({
    ...options,
    safeSend(ws, message) {
      ws.out.push(JSON.parse(JSON.stringify(message)));
    }
  });
  function connect(id) {
    const ws = socket();
    sockets.add(ws);
    return { ws, profile: profile(id), send(type, payload = {}) {
      relay.handleMessage(ws, profile(id), { type, payload });
    } };
  }
  return { relay, connect };
}

function makeState(code, hostId, ids = [hostId], extra = {}) {
  return {
    code,
    hostId,
    mode: "coop",
    phase: "lobby",
    floor: 0,
    players: ids.map((id, seat) => ({ id, name: id, seat })),
    ...extra
  };
}

function publish(client, state, version = 1) {
  client.send("spire_net", {
    channel: "state",
    roomCode: state.code,
    version,
    payload: state
  });
}

function messages(ws, type) {
  return ws.out.filter(message => message.type === type);
}

test("只接受合法房号和完整初始快照，不遗留空房", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const host = connect("host");
  publish(host, makeState("", "host", []));
  publish(host, { code: "1234", hostId: "host", phase: "lobby" });
  publish(host, makeState("1234", "someone-else"));
  assert.equal(relay._getRooms().size, 0);
  assert.ok(messages(host.ws, "spire_warning").length >= 3);
});

test("建房、房间列表、加入和最新快照同步正常", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const host = connect("host");
  const guest = connect("guest");
  publish(host, makeState("4321", "host"));

  guest.send("spire_list", { requestId: "list-1" });
  const list = messages(guest.ws, "spire_room_list")[0];
  assert.equal(list.payload.requestId, "list-1");
  assert.deepEqual(list.payload.rooms.map(room => room.code), ["4321"]);
  assert.equal(list.payload.rooms[0].players, 1);

  guest.send("spire_join", { requestId: "join-1", roomCode: "4321" });
  assert.equal(messages(guest.ws, "spire_join_ack")[0].payload.ok, true);
  assert.equal(messages(guest.ws, "spire_net_in")[0].payload.channel, "state");
  assert.equal(messages(guest.ws, "spire_host_changed")[0].payload.newHostId, "host");

  publish(host, makeState("4321", "host", ["host", "guest"], { floor: 2 }), 2);
  const updates = messages(guest.ws, "spire_net_in").filter(message => message.payload.channel === "state");
  assert.equal(updates.at(-1).payload.version, 2);
  assert.equal(updates.at(-1).payload.payload.floor, 2);
});

test("action 与 event 校验真实账号，非房主不能覆盖快照", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const host = connect("host");
  const guest = connect("guest");
  publish(host, makeState("1111", "host"));
  guest.send("spire_join", { requestId: "j", roomCode: "1111" });

  guest.send("spire_net", { channel: "action", roomCode: "1111", payload: { type: "join", playerId: "host" } });
  assert.equal(messages(host.ws, "spire_net_in").length, 0);
  guest.send("spire_net", { channel: "action", roomCode: "1111", payload: { type: "join", playerId: "guest", heroId: "hunter" } });
  const action = messages(host.ws, "spire_net_in").find(message => message.payload.channel === "action");
  assert.equal(action.payload.payload.playerId, "guest");

  guest.send("spire_net", { channel: "event", roomCode: "1111", payload: { senderId: "host", type: "emote" } });
  assert.equal(messages(host.ws, "spire_net_in").filter(message => message.payload.channel === "event").length, 0);
  guest.send("spire_net", { channel: "event", roomCode: "1111", payload: { senderId: "guest", type: "emote", icon: "ok" } });
  assert.equal(messages(host.ws, "spire_net_in").filter(message => message.payload.channel === "event").length, 1);

  publish(guest, makeState("1111", "guest", ["host", "guest"], { floor: 99 }), 2);
  assert.equal(relay.getRoomSummary("1111").floor, 0);
});

test("四人上限按游戏快照执行，已开始房间拒绝新玩家", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const host = connect("host");
  publish(host, makeState("2222", "host", ["host", "p2", "p3", "p4"]));
  const fifth = connect("p5");
  fifth.send("spire_join", { requestId: "full", roomCode: "2222" });
  assert.equal(messages(fifth.ws, "spire_join_ack")[0].payload.ok, false);
  assert.match(messages(fifth.ws, "spire_join_ack")[0].payload.error, /房间已满/);

  publish(host, makeState("2222", "host", ["host", "p2"], { phase: "combat" }), 2);
  const late = connect("late");
  late.send("spire_join", { requestId: "late", roomCode: "2222" });
  assert.equal(messages(late.ws, "spire_join_ack")[0].payload.ok, false);
  assert.match(messages(late.ws, "spire_join_ack")[0].payload.error, /已开始/);
});

test("房主断线后迁移，旧房主重连不会抢回控制权", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const oldHost = connect("host");
  const nextHost = connect("next");
  publish(oldHost, makeState("3333", "host"));
  nextHost.send("spire_join", { requestId: "j", roomCode: "3333" });
  publish(oldHost, makeState("3333", "host", ["host", "next"]), 2);

  oldHost.ws.readyState = 0;
  relay.disconnect(oldHost.ws);
  assert.equal(messages(nextHost.ws, "spire_host_changed").at(-1).payload.newHostId, "next");
  publish(nextHost, makeState("3333", "next", ["host", "next"], { floor: 3 }), 3);
  assert.equal(relay.getRoomSummary("3333").floor, 3);

  const returning = connect("host");
  returning.send("spire_join", { requestId: "return", roomCode: "3333" });
  assert.equal(messages(returning.ws, "spire_join_ack")[0].payload.ok, true);
  assert.equal(messages(returning.ws, "spire_host_changed")[0].payload.newHostId, "next");
  publish(returning, makeState("3333", "host", ["host", "next"], { floor: 0 }), 4);
  assert.equal(relay.getRoomSummary("3333").floor, 3);
});

test("教师关闭后通知所有在线成员并清理房间", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const host = connect("host");
  const guest = connect("guest");
  publish(host, makeState("4444", "host"));
  guest.send("spire_join", { requestId: "j", roomCode: "4444" });
  relay.shutdown();
  assert.equal(relay._getRooms().size, 0);
  assert.equal(messages(host.ws, "spire_room_closed").length, 1);
  assert.equal(messages(guest.ws, "spire_room_closed").length, 1);
  assert.equal(relay.canPublish("4444", "host"), false);
});

test("中继清洗恶意事件与状态路径，并拦截超过 128KB 的超大快照", t => {
  const { relay, connect } = harness();
  t.after(() => relay.close());
  const host = connect("host");
  const guest = connect("guest");
  publish(host, makeState("5555", "host", ["host", "guest"], {
    bg: 'javascript:alert(1)" onclick="x',
    players: [
      { id: "host", name: "<img src=x onerror=alert(1)>", seat: 0, avatar: 'x" onerror="alert(1)', sprite: "../evil.png", color: 'red;background:url(x)' },
      { id: "guest", name: "guest", seat: 1, avatar: "assets/mp/avatar_hunter.png", sprite: "assets/chars/hero_hunter.png", color: "#4cd137" }
    ]
  }), 1);
  guest.send("spire_join", { requestId: "sec-1", roomCode: "5555" });
  const syncedState = messages(guest.ws, "spire_net_in").find(m => m.payload.channel === "state").payload.payload;
  assert.equal(syncedState.bg, "assets/bg/bg_dungeon.jpg");
  assert.equal(syncedState.players[0].avatar, "assets/mp/avatar_warrior.png");
  assert.equal(syncedState.players[0].sprite, "assets/chars/hero_warrior.png");
  assert.equal(syncedState.players[0].color, "#c9973e");

  guest.send("spire_net", {
    channel: "event",
    roomCode: "5555",
    payload: { senderId: "guest", type: "emote", icon: '" onerror="alert(1)', playerName: "<b>fake</b>", label: "hi" }
  });
  const evMsg = messages(host.ws, "spire_net_in").find(m => m.payload.channel === "event");
  assert.equal(evMsg.payload.payload.icon, "assets/mp/emote_thumbsup.png");
  assert.equal(evMsg.payload.payload.playerName, "guest");

  // Unknown event types are dropped
  guest.send("spire_net", { channel: "event", roomCode: "5555", payload: { senderId: "guest", type: "script_inject" } });
  assert.equal(messages(host.ws, "spire_net_in").filter(m => m.payload.channel === "event").length, 1);

  // Oversized >128KB snapshot rejected
  publish(host, makeState("5555", "host", ["host", "guest"], { junk: "A".repeat(140 * 1024) }), 2);
  assert.ok(messages(host.ws, "spire_warning").some(m => /过大/.test(m.payload.message)));

  // Only host passes hostOnly=true publish check
  assert.equal(relay.canPublish("5555", "host", true), true);
  assert.equal(relay.canPublish("5555", "guest", true), false);
});
