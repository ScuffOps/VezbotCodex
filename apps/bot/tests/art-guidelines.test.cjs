"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
const { readGuidelines } = require("../services/art-guidelines.cjs");

const ids = ["1299501795634053171", "1265483686724501617"];
const guild = "1260811106222608455";
const token = randomBytes(32).toString("hex");
const grant = (ttl = 600) => (Math.floor(Date.now()/1000) + ttl) + ":" +
  createHash("sha256").update(token).digest("hex");
const req = { method: "GET", url: "/api/internal/art-guidelines", headers: { authorization: "Bearer " + token } };
function mock(get, guildId = guild, type = 0) {
  const cache = new Map(ids.map(id => [id, { guildId, type }]));
  return { isReady: () => true, guilds: { cache: new Map([[guild, { channels: { cache } }]]) }, rest: { get } };
}
const row = (channel_id, i) => ({
  id: String(1200000000000000000n - BigInt(i)), channel_id, content: "rule", pinned: true,
  author: { username: "private" }, attachments: [{url:"private"}], message_reference: { id:"private" },
  embeds: [{title:"FAQ", description:"scope", fields:[{name:"Q",value:"A"}],footer:{text:"end"}}],
  components: [{type:17, components:[{type:10,content:"panel"}]}],
});
test("missing, malformed, expired, excessive and incorrect grants never reach Discord", async () => {
  for (const g of ["", "bad", grant(-1), grant(4000), grant().slice(0,11) + "0".repeat(64)])
    assert.equal((await readGuidelines(req, {}, g)).status,404);
  for (const headers of [{}, {authorization:"Bearer " + "a".repeat(64)}, {"x-api-key":token}])
    assert.equal((await readGuidelines({...req, headers}, {}, grant())).status,404);
});
test("no writes or caller-directed reads", async () => {
  for (const method of ["POST","PATCH","PUT","DELETE","HEAD"])
    assert.equal((await readGuidelines({...req,method}, {}, grant())).status,404);
  for (const suffix of ["?channel=other","/other","?guild=other"])
    assert.equal((await readGuidelines({...req,url:req.url+suffix}, {}, grant())).status,404);
});
test("only fixed GET paths, oldest first, with embeds and panels, no author or attachment URLs", async () => {
  const paths = [];
  const client = mock(async (path,{query})=>{
    paths.push(path);
    assert.equal(query.toString(),"limit=100");
    return [row(path.split("/")[2],0),row(path.split("/")[2],1)];
  });
  const result = await readGuidelines(req,client,grant());
  assert.deepEqual(paths,ids.map(id=>"/channels/"+id+"/messages"));
  assert.equal(result.status,200);
  for (const {id,items} of result.body.channels) {
    assert.equal(items[0].text,"rule\nFAQ\nscope\nQ\nA\nend\npanel");
    assert.equal(items[0].source,"https://discord.com/channels/"+guild+"/"+id+"/"+row(id,1).id);
    assert.ok(items[0].pinned && items[0].hasAttachments);
  }
  assert.doesNotMatch(JSON.stringify(result),/private|username/);
});
test("other guilds, threads, voice and missing channels are excluded", async () => {
  let calls=0;
  for (const [g,type] of [["other",0],[guild,11],[guild,2],[guild,12]]) {
    const c=mock(async()=>{calls++;return [];},g,type);
    const r=await readGuidelines(req,c,grant());
    assert.ok(r.body.channels.every(x=>x.error==="channel_unavailable"));
  }
  const c=mock(async()=>{calls++;return [];});
  c.guilds.cache.clear();
  assert.ok((await readGuidelines(req,c,grant())).body.channels.every(x=>x.error==="channel_unavailable"));
  assert.equal(calls,0);
});
test("redacts errors, isolates permission failures and rejects mismatched messages",async()=>{
  const c=mock(async path=>{
    if(path.includes(ids[0])) throw Object.assign(new Error("private"),{status:403});
    return [];
  });
  const r=await readGuidelines(req,c,grant());
  assert.deepEqual(r.body.channels,[{id:ids[0],error:"missing_access"},{id:ids[1],items:[],truncated:false}]);
  const mismatch=await readGuidelines(req,mock(async()=>[row("other",1)]),grant());
  assert.ok(mismatch.body.channels.every(x=>x.error==="read_failed"));
});
test("per-channel pagination stops at 500 and reports possible truncation",async()=>{
  const cursors = [];
  const c=mock(async (path,{query})=>{
    if(path.includes(ids[1])) return [];
    const start=cursors.length*100;
    cursors.push(query.get("before"));
    return Array.from({length:100},(_,i)=>row(ids[0],start+i));
  },guild,5);
  const r=await readGuidelines(req,c,grant());
  assert.deepEqual(cursors,[null,...[99,199,299,399].map(i=>row(ids[0],i).id)]);
  assert.equal(r.body.channels[0].items.length,500);
  assert.equal(r.body.channels[0].truncated,true);
});
test("unready and concurrent reads fail safely",async()=>{
  assert.equal((await readGuidelines(req,{isReady:()=>false},grant())).status,503);
  const c=mock(async()=>[]);
  const a=readGuidelines(req,c,grant());
  assert.equal((await readGuidelines(req,c,grant())).status,429);
  await a;
  assert.equal((await readGuidelines(req,c,grant())).status,200);
});
