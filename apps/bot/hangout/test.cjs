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
