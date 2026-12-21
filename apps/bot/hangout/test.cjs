const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { EventEmitter } = require("node:events");
const { Room, down, stereo } = require("./hangout.cjs"),
  { data } = require("./command.cjs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function setup() {
  const client = new EventEmitter(),
    sent = [],
    ch = {
      id: "vc",
      guild: { id: "g" },
      client,
      members: new Map([
        ["1", { displayName: "Veri", user: {} }],
        ["2", { displayName: "Nym", user: {} }],
      ]),
      send: async (m) => sent.push(m),
    };
  const conn = Object.assign(new EventEmitter(), {
    subscribe() {},
    receiver: { speaking: new EventEmitter() },
    state: { status: "ready" },
    destroy() {
      this.state.status = "destroyed";
    },
  });
  return { room: new Room(ch, conn), sent, client };
}
function response(token) {
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content: token } }] }) +
      "\n\ndata: [DONE]\n\n",
  );
}
test("PCM conversion, command registry and Opus", () => {
  assert.equal(data.toJSON().options.length, 8);
  const b = Buffer.alloc(3840);
  for (let i = 0; i < b.length; i += 2) b.writeInt16LE(1234, i);
  assert.equal(down(b).length, 640);
  assert.equal(down(b).readInt16LE(0), 1234);
  assert.deepEqual(stereo(b.subarray(0, 960)), b);
  const Opus = require("opusscript"),
    o = new Opus(48000, 2, Opus.Application.AUDIO);
  assert.equal(o.decode(o.encode(b, 960)).length, 3840);
  o.delete();
});
test("open conversation batches speakers and posts requested text only to VC", async () => {
  const { room, sent } = setup();
  let turns = 0;
  global.fetch = async (_, opts) => {
    turns++;
    const input = JSON.parse(JSON.parse(opts.body).messages.at(-1).content);
    assert.deepEqual(
      input.map((x) => x.speaker),
      ["Veri", "Nym"],
    );
    return response("CHAT @everyone hello");
  };
  room.add("1", "voice", "type it in chat");
  room.add("2", "voice", "the title please");
  await wait(350);
  assert.equal(turns, 1);
  assert.deepEqual(sent, [
    { content: "@everyone hello", allowedMentions: { parse: [] } },
  ]);
  room.close();
});
test("interruption discards a late answer and stops playback", async () => {
  const { room, sent } = setup();
  let resolve,
    stops = 0;
  room.player.stop = () => stops++;
  global.fetch = () => new Promise((r) => (resolve = r));
  room.pending.push({ via: "voice", words: "question" });
  const done = room.answer();
  room.interrupt();
  resolve(response("CHAT stale"));
  await done;
  assert.equal(sent.length, 0);
  assert.ok(stops >= 2);
  room.close();
});
test("chat isolation, pause, silence choice and cleanup", async () => {
  const { room, sent, client } = setup();
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return response("SKIP");
  };
  const msg = { channelId: "vc", author: { id: "1" }, content: "hmm" };
  for (const m of [
    { ...msg, channelId: "other" },
    { ...msg, author: { id: "2", bot: true } },
    { ...msg, author: { id: "3" } },
  ])
    client.emit("messageCreate", m);
  assert.equal(room.pending.length, 0);
  client.emit("messageCreate", msg);
  await wait(320);
  assert.equal(calls, 1);
  assert.equal(sent.length, 0);
  room.pause();
  client.emit("messageCreate", msg);
  assert.equal(room.pending.length, 0);
  assert.equal(room.history.length, 0);
  room.close();
  assert.equal(client.listenerCount("messageCreate"), 0);
});
test("text mode overrides spoken response", async () => {
  const { room, sent } = setup();
  room.textOnly = true;
  global.fetch = async () => response("SAY hello");
  room.add("1", "voice", "hi");
  await wait(320);
  assert.equal(sent[0].content, "hello");
  room.close();
});
test("voice packets cut off playback while two speakers overlap", async () => {
  const { PassThrough } = require("node:stream"),
    Opus = require("opusscript");
  const original = require.cache[require.resolve("ws")].exports,
    sockets = [];
  class FakeSocket extends EventEmitter {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      sockets.push(this);
    }
    send(s) {
      if (JSON.parse(s).commit) this.committed = true;
    }
    terminate() {}
  }
  require.cache[require.resolve("ws")].exports = FakeSocket;
  delete require.cache[require.resolve("./hangout.cjs")];
  const NewRoom = require("./hangout.cjs").Room;
  require.cache[require.resolve("ws")].exports = original;
  const { room: old } = setup();
  old.close();
  const conn = old.conn;
  conn.state.status = "ready";
  const streams = {};
  conn.receiver.subscribe = (id) =>
    (streams[id] = new PassThrough({ objectMode: true }));
  const room = new NewRoom(old.ch, conn);
  let stopped = false;
  room.player.stop = () => (stopped = true);
  const enc = new Opus(48000, 2, Opus.Application.AUDIO),
    b = Buffer.alloc(3840);
  for (let i = 0; i < 960; i++) {
    const sample = Math.round(5000 * Math.sin(i / 10));
    b.writeInt16LE(sample, i * 4);
    b.writeInt16LE(sample, i * 4 + 2);
  }
  for (const id of ["1", "2"]) {
    room.hear(id);
    sockets
      .at(-1)
      .emit("message", JSON.stringify({ message_type: "session_started" }));
    for (let k = 0; k < 6; k++) streams[id].write(enc.encode(b, 960));
  }
  assert.ok(stopped);
  assert.equal(room.feeds.size, 2);
  await wait(350);
  assert.ok(sockets.every((s) => s.committed));
  let turns = 0;
  global.fetch = async () => {
    turns++;
    return response("SKIP");
  };
  sockets[0].emit(
    "message",
    JSON.stringify({
      message_type: "committed_transcript",
      text: "what do you think?",
    }),
  );
  await wait(280);
  assert.equal(turns, 0);
  sockets[1].emit(
    "message",
    JSON.stringify({ message_type: "committed_transcript", text: "yeah?" }),
  );
  await wait(310);
  assert.equal(turns, 1);
  room.hush();
  sockets[0].emit(
    "message",
    JSON.stringify({ message_type: "committed_transcript", text: "delayed" }),
  );
  assert.equal(room.pending.length, 0);
  assert.equal(room.feeds.size, 0);
  room.close();
  enc.delete();
});

test("hush discards uncommitted speech and keeps the next turn available", async () => {
  const { room, sent } = setup();
  let stops = 0;
  room.feeds.set("1", {
    busy: true,
    stop() {
      stops++;
      room.feeds.delete("1");
    },
  });
  room.add("1", "voice", "old");
  room.hush();
  assert.equal(stops, 1);
  assert.equal(room.pending.length, 0);
  global.fetch = async () => response("CHAT new");
  room.add("2", "voice", "new question");
  await wait(350);
  assert.deepEqual(
    sent.map((m) => m.content),
    ["new"],
  );
  room.close();
});

test("test scope rejects other servers and channels before connecting", async () => {
  const { execute } = require("./command.cjs");
  const { ChannelType } = require("discord.js");
  for (const [guild, channel] of [["other", "1350374342940295168"], ["1091629618307551282", "other"], ["1091629618307551282", "1350374342940295168"]]) {
    const ch = { id: channel, type: ChannelType.GuildVoice };
    const result = await execute({
      options: { getSubcommand: () => "join" },
      guild: { id: guild, members: { cache: new Map([["1", { voice: { channel: ch } }]]) } },
      user: { id: "1" }, memberPermissions: { has: () => false },
      reply: ({ content }) => content,
    });
    assert.match(result, guild === "other" || channel === "other" ? /limited/ : /moderator/);
  }
});

const { Diagnostics } = require("./diagnostics.cjs");
const canary = "SYNTHETIC_PRIVATE_MARKER";
function session(t) {
  const s = setup();
  t.after(() => s.room.close());
  return s;
}
function turn(room) {
  room.pending.push({ via: "voice", words: canary });
  return room.answer();
}
function checkPrivate(room, sent) {
  assert.ok(!room.diagnostics.summary().includes(canary));
  assert.equal(sent.length, 0);
}
test("closed vocabulary blocks arbitrary stages, categories and codes", () => {
  const d = new Diagnostics();
  d.record(canary, "http", 401);
  d.record("conversation", canary);
  d.record("playback", "closed", canary);
  d.record("Eren voice", "http", { toString() { throw Error(); } });
  assert.ok(!d.summary().includes(canary));
  assert.equal(d.summary().split("\n").length, 5);
  assert.match(d.summary(), /conversation • failed/);
});
for (const status of [400, 401, 403, 404, 429, 500]) {
  test("HTTP " + status + " stays numeric without reading response body or retrying", async t => {
    const { room, sent } = session(t);
    let calls = 0, reads = 0;
    global.fetch = async () => {
      calls++;
      return { ok: false, status, get body() { reads++; throw Error(canary); } };
    };
    await turn(room);
    assert.equal(calls, 1);
    assert.equal(reads, 0);
    assert.ok(room.diagnostics.summary().includes("conversation • HTTP " + status));
    assert.equal(sent.length, 0);
    checkPrivate(room, sent);
  });
}
test("gateway retry recovers once and repeated unavailability stops after two attempts", async t => {
  const { room, sent } = session(t);
  let calls = 0;
  global.fetch = async () => ++calls === 2 ? response("SKIP") : new Response(canary, {status: 503});
  await turn(room);
  assert.equal(calls, 2);
  assert.equal(sent.length, 0);
  await turn(room);
  assert.equal(calls, 4);
  assert.match(room.diagnostics.summary(), /conversation • HTTP 503/);
  checkPrivate(room, sent);
});
test("interruption cancels retry without false alarm", async t => {
  const { room, sent } = session(t);
  let calls = 0;
  global.fetch = async () => { calls++; return new Response(null, {status: 502}); };
  const running = turn(room);
  await wait(20);
  room.interrupt();
  await running;
  assert.equal(calls, 1);
  assert.equal(sent.length, 0);
});
test("transport error, malformed SSE and provider event remain sanitized", async t => {
  const { room, sent } = session(t);
  let logged = false;
  for (const key of ["log","warn","error","info","debug"])
    t.mock.method(console, key, () => { logged = true; });
  for (const [reason, fn] of [
    ["transport", async () => { throw Error(canary); }],
    ["invalid stream", async () => new Response("data: " + canary + "\n")],
    ["stream error", async () => new Response("data: " + JSON.stringify({error: canary}) + "\n")],
  ]) {
    global.fetch = fn;
    await turn(room);
    assert.ok(room.diagnostics.summary().includes("conversation • " + reason));
    checkPrivate(room, sent);
  }
  assert.equal(logged, false);
  assert.equal(sent.length, 0);
});
test("voice HTTP error is distinct and pause clears all last faults", async t => {
  const { room, sent } = session(t);
  let calls = 0;
  global.fetch = async () => ++calls === 1 ? response("SAY " + canary) : new Response(canary, {status: 403});
  await turn(room);
  room.player.emit("error", Error(canary));
  assert.match(room.diagnostics.summary(), /Eren voice • HTTP 403\nplayback • failed/);
  assert.match(room.diagnostics.summary(), /conversation • none/);
  checkPrivate(room, sent);
  room.pause();
  assert.equal(room.diagnostics.summary(), new Diagnostics().summary());
});
test("conversation timeout cannot be overwritten by abort failure", async t => {
  const { room, sent } = session(t);
  t.mock.timers.enable({apis:["setTimeout"]});
  global.fetch = (_, {signal}) => new Promise((_, reject) =>
    signal.addEventListener("abort", () => reject(Error(canary))));
  const p = turn(room);
  t.mock.timers.tick(20000);
  await p;
  assert.match(room.diagnostics.summary(), /conversation • timeout/);
  checkPrivate(room, sent);
});
function wire(t) {
  const { PassThrough } = require("node:stream");
  const ws = require.cache[require.resolve("ws")];
  const path = require.resolve("./hangout.cjs");
  const original = require.cache[path], saved = ws.exports;
  let socket;
  class Fake extends EventEmitter {
    static OPEN = 1;
    readyState = 1;
    commits = 0;
    sizes = [];
    constructor() { super(); socket = this; }
    send(s) { if (JSON.parse(s).commit) this.commits++; this.sizes.push(Buffer.byteLength(JSON.parse(s).audio_base_64, "base64")); }
    terminate() { this.emit("close", 1006, canary); }
  }
  let NewRoom;
  try {
    ws.exports = Fake;
    delete require.cache[path];
    NewRoom = require(path).Room;
  } finally {
    ws.exports = saved;
    require.cache[path] = original;
  }
  const { room: base, sent } = setup();
  base.close();
  const stream = new PassThrough({objectMode:true});
  base.conn.receiver.subscribe = () => stream;
  const room = new NewRoom(base.ch, base.conn);
  t.after(() => room.close());
  room.hear("1");
  const event = type => socket.emit("message", JSON.stringify({message_type:type, detail:canary}));
  return {room, socket, sent, stream, event};
}
for (const [label, action, expected] of [
  ["idle close", s => s.socket.emit("close",1000,canary), "none"],
  ["abnormal close", s => s.socket.emit("close",1006,canary), "WS 1006"],
  ["handshake", s => s.socket.emit("unexpected-response", {}, {statusCode:401,destroy(){}}), "HTTP 401"],
  ["authentication", s => s.event("auth_error"), "authentication"],
  ["quota", s => s.event("quota_exceeded"), "quota"],
  ["throttling", s => s.event("commit_throttled"), "throttled"],
  ["unrecognized error", s => s.event(canary + "_error"), "provider"],
  ["invalid event", s => s.socket.emit("message",canary), "invalid event"],
  ["socket", s => s.socket.emit("error",Error(canary)), "socket"],
  ["receiver", s => s.stream.emit("error",Error(canary)), "receive"],
  ["intentional teardown", s => s.room.hush(), "none"],
]) {
  test("transcription • " + label, t => {
    const s = wire(t);
    action(s);
    assert.equal(s.room.feeds.size, 0);
    assert.ok(s.room.diagnostics.summary().includes("transcription • " + expected));
    assert.equal(s.sent.length, 0);
    checkPrivate(s.room,s.sent);
  });
}
test("missing session start is bounded", t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const s = wire(t);
  t.mock.timers.tick(10000);
  assert.match(s.room.diagnostics.summary(), /transcription • session timeout/);
  assert.equal(s.room.feeds.size, 0);
});
function syntheticTurn(t) {
  t.mock.timers.enable({apis:["setTimeout"]});
  const s = wire(t);
  const Opus = require("opusscript");
  const codec = new Opus(48000,2,Opus.Application.AUDIO);
  const pcm = Buffer.alloc(3840);
  for (let i=0;i<960;i++) {
    const v = Math.round(5000*Math.sin(i/10));
    pcm.writeInt16LE(v,4*i);
    pcm.writeInt16LE(v,4*i+2);
  }
  for (let i=0;i<3;i++) s.stream.write(codec.encode(pcm,960));
  codec.delete();
  return s;
}
test("commit timeout starts when queue drains, not while connecting", t => {
  const s = syntheticTurn(t);
  t.mock.timers.tick(280);
  t.mock.timers.tick(6100);
  assert.equal(s.sent.length,0);
  assert.equal(s.socket.sizes.length,0);
  s.event("session_started");
  assert.deepEqual(s.socket.sizes,[11520]);
  t.mock.timers.tick(5999);
  assert.equal(s.sent.length,0);
  t.mock.timers.tick(1);
  assert.match(s.room.diagnostics.summary(), /transcription • commit timeout/);
  checkPrivate(s.room,s.sent);
});
test("close during an active turn is visible even with WS 1000", t => {
  const s = syntheticTurn(t);
  s.socket.emit("close",1000,canary);
  assert.match(s.room.diagnostics.summary(), /transcription • WS 1000/);
  checkPrivate(s.room,s.sent);
});
test("quiet frames are bounded and do not extend the speech timer", t => {
  const s = syntheticTurn(t);
  s.event("session_started");
  t.mock.timers.tick(200);
  // A real decoder can ring after a tone. Isolate the post-decode gate.
  t.mock.method(require("opusscript").prototype, "decode", () => Buffer.alloc(3840));
  for (let i=0;i<30;i++) s.stream.write(Buffer.from([0xf8,0xff,0xfe]));
  t.mock.timers.tick(80);
  assert.ok(s.socket.sizes.length > 0);
  const total = s.socket.sizes.reduce((a,b) => a+b,0);
  assert.ok(total > 11520 && total <= 19200);
  s.event("committed_transcript");
  t.mock.timers.tick(6100);
  assert.equal(s.sent.length,0);
});
test("side chat delivery failure never copies exception details", async t => {
  const {room,sent} = session(t);
  const original = room.ch.send;
  room.ch.send = async m => {
    if (typeof m !== "string") throw Error(canary);
    return original(m);
  };
  global.fetch = async () => response("CHAT " + canary);
  await turn(room);
  assert.match(room.diagnostics.summary(), /side chat • failed/);
  checkPrivate(room,sent);
});
test("real Opus transition to silence settles and commits only once", t => {
  const s = syntheticTurn(t);
  s.event("session_started");
  for (let i=0;i<25;i++) {
    t.mock.timers.tick(20);
    s.stream.write(Buffer.from([0xf8,0xff,0xfe]));
  }
  t.mock.timers.tick(280);
  assert.equal(s.socket.commits,1);
  assert.equal(s.sent.length,0);
});
test("voice timeout stays attributed to synthesis", async t => {
  const {room,sent} = session(t);
  t.mock.timers.enable({apis:["setTimeout"]});
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  let calls = 0;
  global.fetch = async (_, {signal}) => {
    if (++calls === 1) return response("SAY " + canary);
    started();
    return new Promise((_,reject) => signal.addEventListener("abort", () => reject(Error(canary))));
  };
  const pending = turn(room);
  await ready;
  t.mock.timers.tick(20000);
  await pending;
  assert.match(room.diagnostics.summary(), /Eren voice • timeout/);
  checkPrivate(room,sent);
});
test("500 faults across cooldown windows and five sessions produce no public posts", t => {
  let now = 100000, posts = 0;
  t.mock.method(Date, "now", () => now);
  for (let j = 0; j < 5; j++) {
    const { room } = session(t);
    room.ch.send = async () => { posts++; };
    for (let i = 0; i < 20; i++) {
      now += 31000;
      room.fault("conversation", "http", 429);
      room.fault("transcription", "closed", 1006);
      room.fault("Eren voice", "http", 403);
      room.player.emit("error", Error(canary));
      room.fault("side chat");
    }
    assert.match(room.diagnostics.summary(), /conversation • HTTP 429/);
    assert.match(room.diagnostics.summary(), /transcription • WS 1006/);
    room.close();
  }
  assert.equal(posts, 0);
});
test("repeated conversation failures stay silent, then requested chat still works", async t => {
  const { room, sent } = session(t);
  global.fetch = async () => new Response(null, {status: 401});
  for (let i = 0; i < 10; i++) await turn(room);
  assert.equal(sent.length, 0);
  global.fetch = async () => response("CHAT recovered");
  await turn(room);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].content, "recovered");
});
