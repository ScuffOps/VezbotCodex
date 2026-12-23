const {test} = require("node:test");
const assert = require("node:assert/strict");
const {Notes, cue} = require("./notes.cjs");
const {ChannelType} = require("discord.js");

test("standalone spoken controls", () => {
  for (const phrase of ["Take notes!", "summarize", "transcribe", "take notes on this"])
    assert.equal(cue(phrase), "start");
  for (const phrase of ["meeting over.", "Stop taking notes", "finished with the summary"])
    assert.equal(cue(phrase), "stop");
  assert.equal(cue("can someone summarize this?"), undefined);
});

test("consent, membership changes and owner-only finalization", () => {
  const members = new Map();
  members.every = fn => [...members.values()].every(fn);
  const join = id => members.set(id, {id, displayName:id, user:{bot:false}});
  join("v");
  join("m");
  const parent = {type:ChannelType.GuildText, permissionsFor:()=>({has:()=>true})};
  const guild = {members:{}, channels:{cache:{get:()=>parent}}};
  const notes = new Notes({ch:{members,guild,send:async()=>{}}, hush(){}, announce(){}});
  notes.owner = "v";
  const deliveries = [];
  notes.publish = (_, lines) => deliveries.push(lines);
  assert.equal(notes.voice("m","take notes"), false);
  notes.voice("v","take notes");
  notes.voice("v","before consent");
  notes.control("m","consent");
  notes.voice("m","meeting over");
  join("new");
  notes.sync();
  notes.voice("v","during pause");
  notes.control("new","consent");
  notes.voice("m","decision");
  notes.voice("v","meeting over");
  notes.control("v","stop");
  assert.deepEqual(deliveries.map(lines=>lines.map(line=>line.words)), [["meeting over","decision"]]);
  notes.control("v","start");
  notes.control("m","decline");
  assert.equal(notes.session,null);
});